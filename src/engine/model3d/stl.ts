import { EngineError } from '../errors.ts';
import type { Job } from '../job.ts';
import { floats, isSpace, parseNumber } from './bytes.ts';
import { badNumbers, emptyModel, MAX_TRIANGLES, type Soup, tooManyTriangles } from './mesh.ts';

const truncated = (): EngineError =>
  new EngineError('stl-length', {
    de: 'Die STL-Datei ist unvollständig: Sie nennt mehr Dreiecke, als sie enthält.',
    en: 'The STL file is incomplete: it announces more triangles than it contains.',
  });

const counting = (n: number): Uint32Array => Uint32Array.from({ length: n }, (_, i) => i);
const HEAD = 84;
const RECORD = 50;

export function* parseStl(b: Uint8Array): Job<Soup> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = b.length >= HEAD ? v.getUint32(80, true) : 0;
  // „solid“ am Anfang beweist nichts, auch binäre Dateien beginnen so. Die Länge entscheidet.
  if (b.length < HEAD || (HEAD + n * RECORD !== b.length && looksLikeText(b))) return yield* parseText(b);
  if (HEAD + n * RECORD > b.length) throw truncated();
  if (!n) throw emptyModel();
  if (n > MAX_TRIANGLES) throw tooManyTriangles(n);
  const pos = new Float64Array(n * 9);
  for (let t = 0; t < n; t++) {
    if ((t & 0x3fff) === 0) yield t / n;
    const at = HEAD + t * RECORD + 12;
    for (let k = 0; k < 9; k++) pos[t * 9 + k] = v.getFloat32(at + k * 4, true);
  }
  return { pos, tri: counting(n * 3) };
}

const word = (b: Uint8Array, at: number, w: string): boolean => {
  for (let i = 0; i < w.length; i++) if ((b[at + i]! | 32) !== w.charCodeAt(i)) return false;
  return true;
};

function looksLikeText(b: Uint8Array): boolean {
  let i = 0;
  while (i < b.length && isSpace(b[i]!)) i++;
  if (!word(b, i, 'solid')) return false;
  const until = Math.min(b.length, 2000);
  for (; i < until; i++) if (b[i] === 0) return false;
  return true;
}

function* parseText(b: Uint8Array): Job<Soup> {
  const pos = floats();
  const n = b.length;
  let i = 0;
  let checked = 0;
  while (i < n) {
    if (i - checked > 1 << 19) {
      checked = i;
      yield i / n;
    }
    while (i < n && isSpace(b[i]!)) i++;
    const start = i;
    while (i < n && !isSpace(b[i]!)) i++;
    if (i - start !== 6 || !word(b, start, 'vertex')) continue;
    for (let k = 0; k < 3; k++) {
      while (i < n && isSpace(b[i]!)) i++;
      const from = i;
      while (i < n && !isSpace(b[i]!)) i++;
      const value = parseNumber(b, from, i);
      if (!Number.isFinite(value)) throw badNumbers();
      pos.push(value);
    }
    if (pos.length > MAX_TRIANGLES * 9) throw tooManyTriangles(pos.length / 9);
  }
  if (pos.length < 9) throw emptyModel();
  if (pos.length % 9) throw truncated();
  return { pos: pos.done(), tri: counting(pos.length / 3) };
}
