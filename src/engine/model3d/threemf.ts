import { EngineError } from '../errors.ts';
import type { Job } from '../job.ts';
import { floats, type Grow, ints } from './bytes.ts';
import { badNumbers, emptyModel, MAX_TRIANGLES, type Soup, tooManyTriangles } from './mesh.ts';
import { Unzipper } from './unzip.ts';
import { type Element, scanXml } from './xml.ts';

const broken = (): EngineError =>
  new EngineError('3mf-broken', { de: 'Die 3MF-Datei ist in sich widersprüchlich.', en: 'The 3MF file is inconsistent.' });

/** Zeilenvektor · Matrix, wie 3MF es schreibt: zwölf Zahlen, die letzten drei sind die Verschiebung. */
type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const multiply = (a: Matrix, b: Matrix): Matrix => {
  const out: number[] = [];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 3; c++) out.push(a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]! + (r === 3 ? b[9 + c]! : 0));
  return out;
};
const UNIT: Readonly<Record<string, number>> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

interface Reference {
  path: string | null;
  id: string;
  matrix: Matrix;
}
interface Part {
  pos: Grow<Float64Array>;
  tri: Grow<Uint32Array>;
  components: Reference[];
  solid: boolean;
}
interface ModelFile {
  unit: number;
  objects: Map<string, Part>;
  items: (Reference & { printable: boolean })[];
}

function matrixOf(e: Element): Matrix {
  const t = e.text('transform');
  if (t === null) return IDENTITY;
  const m = t.trim().split(/\s+/).map(Number);
  if (m.length !== 12 || !m.every(Number.isFinite)) throw badNumbers();
  return m;
}

const MAX_OBJECTS = 10_000;

/** Zählt über alle Dateien des Archivs, sonst ließen sich die Grenzen mit vielen kleinen Objekten umgehen. */
interface Totals {
  corners: number;
  triangles: number;
  nodes: number;
}

function* parseModel(b: Uint8Array, total: Totals): Job<ModelFile> {
  const node = (): void => {
    if (++total.nodes > MAX_OBJECTS) throw broken();
  };
  const file: ModelFile = { unit: 1, objects: new Map(), items: [] };
  let part: Part | null = null;
  const reference = (e: Element): Reference => ({ path: e.text('p:path'), id: e.text('objectid') ?? '', matrix: matrixOf(e) });
  yield* scanXml(
    b,
    (e) => {
      switch (e.name) {
        case 'model':
          file.unit = UNIT[e.text('unit') ?? 'millimeter'] ?? 1;
          break;
        case 'object': {
          node();
          const type = e.text('type');
          part = { pos: floats(), tri: ints(), components: [], solid: type === null || type === 'model' || type === 'surface' };
          file.objects.set(e.text('id') ?? '', part);
          break;
        }
        case 'vertex':
          if (!part) return;
          for (const a of ['x', 'y', 'z']) {
            const v = e.num(a);
            if (!Number.isFinite(v)) throw badNumbers();
            part.pos.push(v);
          }
          if (++total.corners > MAX_TRIANGLES * 3) throw tooManyTriangles(total.corners / 3);
          break;
        case 'triangle':
          if (!part) return;
          for (const a of ['v1', 'v2', 'v3']) {
            const v = e.num(a);
            if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) throw broken();
            part.tri.push(v);
          }
          if (++total.triangles > MAX_TRIANGLES) throw tooManyTriangles(total.triangles);
          break;
        case 'component':
          node();
          part?.components.push(reference(e));
          break;
        case 'item':
          node();
          file.items.push({ ...reference(e), printable: e.text('printable') !== '0' });
          break;
      }
    },
    (name) => {
      if (name === 'object') part = null;
    },
  );
  return file;
}

/** Bambu und Orca führen Hilfskörper (Stützen-Sperren, Modifikatoren) als eigene Teile; die gehören nicht aufs Blatt. */
function* helperParts(b: Uint8Array): Job<Set<string>> {
  const skip = new Set<string>();
  yield* scanXml(
    b,
    (e) => {
      const subtype = e.name === 'part' ? e.text('subtype') : null;
      if (subtype !== null && subtype !== 'normal_part') skip.add(e.text('id') ?? '');
    },
    () => undefined,
  );
  return skip;
}

const MAX_NESTING = 16;
const MAX_INSTANCES = 10_000;

/** `run` führt die Teilschritte aus, im Worker in Scheiben, im Test am Stück. */
export async function parse3mf(b: Uint8Array, run: <T>(job: Job<T>) => Promise<T>): Promise<Soup> {
  const zip = new Unzipper(b);
  const files = new Map<string, ModelFile>();
  const total: Totals = { corners: 0, triangles: 0, nodes: 0 };
  const load = async (path: string): Promise<ModelFile> => {
    const key = path.replace(/^\/+/, '').toLowerCase();
    const known = files.get(key);
    if (known) return known;
    const data = await zip.read(key);
    if (!data) throw broken();
    const file = await run(parseModel(data, total));
    files.set(key, file);
    return file;
  };
  const rels = await zip.read('_rels/.rels');
  let root = '3d/3dmodel.model';
  if (rels)
    await run(
      scanXml(
        rels,
        (e) => {
          if (e.name === 'Relationship' && e.text('Type')?.endsWith('/3dmodel')) root = e.text('Target') ?? root;
        },
        () => undefined,
      ),
    );
  const main = await load(root);
  const settings = await zip.read('metadata/model_settings.config');
  const helpers = settings ? await run(helperParts(settings)).catch(() => new Set<string>()) : new Set<string>();

  const pos = floats();
  const tri = ints();
  let instances = 0;
  const place = async (path: string, id: string, m: Matrix, depth: number, component: boolean): Promise<void> => {
    if (depth > MAX_NESTING || ++instances > MAX_INSTANCES) throw broken();
    const file = await load(path);
    const part = file.objects.get(id);
    if (!part) throw broken();
    if (!part.solid || (component && helpers.has(id))) return;
    const base = pos.length / 3;
    const corners = part.pos.length / 3;
    if (tri.length + part.tri.length > MAX_TRIANGLES * 3) throw tooManyTriangles((tri.length + part.tri.length) / 3);
    if (pos.length + part.pos.length > MAX_TRIANGLES * 9) throw tooManyTriangles((pos.length + part.pos.length) / 9);
    const u = file.unit;
    for (let i = 0; i < corners; i++) {
      const x = part.pos.data[i * 3]!;
      const y = part.pos.data[i * 3 + 1]!;
      const z = part.pos.data[i * 3 + 2]!;
      for (let c = 0; c < 3; c++) pos.push((x * m[c]! + y * m[3 + c]! + z * m[6 + c]! + m[9 + c]!) * u);
    }
    for (let i = 0; i < part.tri.length; i++) {
      const v = part.tri.data[i]!;
      if (v >= corners) throw broken();
      tri.push(base + v);
    }
    for (const c of part.components) await place(c.path ?? path, c.id, multiply(c.matrix, m), depth + 1, true);
  };
  const printable = main.items.filter((i) => i.printable);
  for (const i of printable.length ? printable : main.items) await place(i.path ?? root, i.id, i.matrix, 0, false);
  if (!tri.length) throw emptyModel();
  return { pos: pos.done(), tri: tri.done() };
}
