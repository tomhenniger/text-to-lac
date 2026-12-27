import { Aligner } from '../engine/align/align.ts';
import { EngineError } from '../engine/errors.ts';
import type { FontFace } from '../engine/font/face.ts';
import { trialOf } from '../engine/font/trial.ts';
import { audioFromBytes } from '../engine/generators/media.ts';
import type { GeneratorInput } from '../engine/generators/index.ts';
import { runSync } from '../engine/job.ts';
import { loadModel } from '../engine/model3d/load.ts';
import { yUpToZUp } from '../engine/model3d/mesh.ts';
import { camsOf, targets } from '../engine/model3d/own.ts';
import { shrink } from '../engine/imaging/image.ts';
import { extractPalette } from '../engine/imaging/palette.ts';
import { encodePng } from '../engine/imaging/png.ts';
import type { Rgba } from '../engine/imaging/raster.ts';
import { buildLac } from '../engine/output/lac.ts';
import { ExportBlockedError, NO_OFFSET } from '../engine/output/guard.ts';
import { thumbnail, toPng } from '../engine/output/picture.ts';
import { drawLayer, planRoute } from '../engine/plot/document.ts';
import { plateImage, readLooseSheet, readPlate, sheetFromCorners, turnSheet } from '../engine/plate/index.ts';
import { reviewLines } from '../engine/proof/review.ts';
import { scanProof } from '../engine/proof/scan.ts';
import { createProofSheet } from '../engine/proof/sheet.ts';
import { loadOutlineFont } from '../engine/font/outline.ts';
import { readSvg } from '../engine/svg/shapes.ts';
import { scanPage } from '../engine/scan/index.ts';
import { scanSamplePage } from '../engine/scan/sample.ts';
import { createSamplePdf, createTemplatePdf } from '../engine/template/pdf.ts';
import { detectSheet } from '../engine/trace/sheet.ts';
import type { Layer } from '../engine/types.ts';
import { read } from '../store/db.ts';
import { MAX_ASSET_BYTES } from '../store/files.ts';
import { readFile } from '../store/read-file.ts';
import { helperFaces, loadFont } from '../store/fonts.ts';
import { decodeImage } from './decode.ts';
import type { JobKind, Jobs, Reply, Request } from './jobs.ts';

/** Zuletzt gebrauchte Quellen; sie heißen nach ihrem Inhalt und veralten deshalb nie. */
class Recent<T> {
  private readonly items = new Map<string, T>();
  private readonly max: number;
  constructor(max: number) {
    this.max = max;
  }
  async get(key: string, load: () => Promise<T | undefined>): Promise<T | undefined> {
    const hit = this.items.get(key) ?? (await load());
    if (hit === undefined) return undefined;
    this.items.delete(key);
    this.items.set(key, hit);
    for (const k of this.items.keys()) if (this.items.size > this.max) this.items.delete(k);
    return hit;
  }
}
const images = new Recent<Rgba>(2);
const inputs = new Recent<GeneratorInput>(4);

const image = (id: string): Promise<Rgba | undefined> =>
  images.get(id, async () => {
    const a = await read('assets', id);
    return a?.kind === 'image' ? decodeImage(a.data) : undefined;
  });
/** Ein Foto, das nicht über die Ablage kommt. Größe wie dort, egal auf welchem Weg es hereinkam. */
async function photo(file: Blob): Promise<Rgba> {
  if (file.size > MAX_ASSET_BYTES) throw new EngineError('file-too-large', { de: 'Die Datei ist größer als 60 MB.', en: 'The file is larger than 60 MB.' });
  return decodeImage(await file.arrayBuffer());
}
async function needImage(id: string): Promise<Rgba> {
  const img = await image(id);
  if (!img) throw new EngineError('image-missing', { de: 'Das Bild ist nicht mehr da.', en: 'The image is no longer available.' });
  return img;
}

async function needFont(id: string): Promise<FontFace> {
  const face = await loadFont(id);
  if (!face) throw new EngineError('font-missing', { de: 'Diese Schrift gibt es nicht mehr.', en: 'This font no longer exists.' });
  return face;
}
const startFonts = async (ids: readonly string[]): Promise<FontFace[]> => (await Promise.all(ids.map((id) => loadFont(id)))).filter((f) => f !== null);

const generatorInput = (id: string): Promise<GeneratorInput | undefined> =>
  inputs.get(id, async (): Promise<GeneratorInput | undefined> => {
    const a = await read('assets', id);
    switch (a?.kind) {
      case 'mesh':
        return { kind: 'mesh', mesh: await loadModel(new Uint8Array(a.data), a.name) };
      case 'audio':
        return { kind: 'audio', peaks: audioFromBytes(a.data) };
      case 'code':
        return { kind: 'code', svg: new TextDecoder().decode(a.data) };
      case 'image':
        return { kind: 'image', image: await decodeImage(a.data) };
      default:
        return undefined;
    }
  });

/** Stand der Textprobe; ein Abbruch beendet den Worker und damit auch ihn. */
let aligner: Aligner | null = null;

type Handlers = { [K in JobKind]: (input: Jobs[K][0], progress: (done: number) => void) => Jobs[K][1] | Promise<Jobs[K][1]> };
const handlers: Handlers = {
  async draw({ layer, paper, preview = false, offset = NO_OFFSET }, progress) {
    const need = needs(layer);
    const [font, img, asset]: [FontFace | null, Rgba | undefined, GeneratorInput | undefined] = await Promise.all([
      need.font === null ? null : loadFont(need.font),
      need.image === null ? undefined : image(need.image),
      need.asset === null ? undefined : generatorInput(need.asset),
    ]);
    return drawLayer(layer, paper, { font: () => font ?? undefined, image: () => img, asset: () => asset, preview, offset }, progress);
  },
  scan: async ({ file }, onProgress) => scanPage(await photo(file), { onProgress }),
  trial: async (request) => trialOf(request, await helperFaces()),
  detectSheet: async ({ imageId }) => detectSheet(await needImage(imageId)),
  plate: async ({ imageId, corners, turn }, onProgress) => readPlate(await needImage(imageId), { corners, turn, onProgress }),
  plateSheet: async ({ imageId, lens, corners, snap }) => sheetFromCorners(await needImage(imageId), lens, corners, snap),
  turnSheet: async ({ imageId, lens, sheet, quarter }) => turnSheet(await needImage(imageId), lens, sheet, quarter),
  plateImage: async ({ imageId, lens }) => encodePng(plateImage(await needImage(imageId), lens)),
  looseSheet: async ({ imageId, corners, paper }) => readLooseSheet(await needImage(imageId), corners, paper),
  palette: async ({ imageId, count }) => extractPalette(shrink(await needImage(imageId), 300), count),
  preview: async ({ imageId, longest }) => {
    const img = await needImage(imageId);
    return { ...shrink(img, longest), full: [img.w, img.h] };
  },
  route: ({ groups }) => planRoute(groups),
  lac: async ({ groups, offset }) => buildLac(groups, await thumbnail(groups), offset),
  png: ({ groups, pxPerMm, frame }) => toPng(groups, pxPerMm, frame),
  template: (request) => createTemplatePdf(request),
  sampleTemplate: (request) => createSamplePdf(request),
  scanSample: async ({ file }, onProgress) => scanSamplePage(await photo(file), { onProgress }),
  async align({ fonts, edits, ...input }, progress) {
    aligner = new Aligner({ ...input, start: await startFonts(fonts) });
    for (const p of aligner.run()) progress(p.done);
    for (const e of edits ?? []) aligner.edit(e);
    return aligner.result();
  },
  alignEdit(edit) {
    if (!aligner) throw new EngineError('align-gone', { de: 'Die Zuordnung muss neu gerechnet werden.', en: 'The matching has to be calculated again.' });
    return edit.type === 'refine' ? aligner.refine() : aligner.edit(edit);
  },
  proofSheet: async ({ fontId, ...request }) => createProofSheet({ ...request, face: await needFont(fontId) }),
  async proofReview({ file, plans, fonts }, progress) {
    const { plan, lines } = scanProof(await photo(file), plans, { onProgress: (d) => progress(d * 0.5) });
    const [face, start] = await Promise.all([needFont(plan.fontId), startFonts(fonts.filter((id) => id !== plan.fontId))]);
    return { plan, lines, review: reviewLines(plan, face, lines, start) };
  },
  async readFile({ file }) {
    const b = await readFile(file, loadFont);
    // Die Oberfläche lädt Schriften später selbst, ohne Zeitgrenze. Unlesbare und bremsende bleiben deshalb hier zurück.
    // Übliche brauchen um 0,1 s. Gezählt wird nur, was darüber hinausgeht, sonst verlöre eine große Sicherung gute Schriften.
    let extra = 0;
    const usable = async (a: (typeof b.assets)[number]): Promise<boolean> => {
      if (a.kind !== 'font') return true;
      const start = performance.now();
      const readable = await loadOutlineFont(a.data, 'probe', a.name).then(() => true, () => false);
      extra += Math.max(0, performance.now() - start - 500);
      return readable && extra < 2000;
    };
    const assets: typeof b.assets = [];
    for (const a of b.assets) if (await usable(a)) assets.push(a);
    return { ...b, assets };
  },
  checkSvg({ source }) {
    readSvg(source);
    return null;
  },
  async checkFont({ data, name }) {
    await loadOutlineFont(data, 'probe', name);
    return null;
  },
  async dimTargets({ assetId, zUp, method }) {
    const input = await generatorInput(assetId);
    if (input?.kind !== 'mesh') return [];
    return runSync(targets(zUp ? input.mesh : yUpToZUp(input.mesh), camsOf(method)));
  },
  checkMesh: async ({ data, name }, onProgress) => (await loadModel(new Uint8Array(data), name, { onProgress })).report,
};

const needs = (l: Layer): { font: string | null; image: string | null; asset: string | null } => ({
  font: l.type === 'text' || l.type === 'image' || l.type === 'generator' ? (l.fontId ?? null) : null,
  image: l.type === 'trace' || l.type === 'image' ? l.imageId : null,
  asset: l.type === 'generator' ? l.assetId : null,
});

const reply = (r: Reply): void => postMessage(r);

onmessage = async ({ data: { id, kind, input } }: MessageEvent<Request>) => {
  try {
    const run = handlers[kind] as (input: unknown, progress: (done: number) => void) => unknown;
    reply({ id, type: 'done', result: await run(input, (done) => reply({ id, type: 'progress', done })) });
  } catch (e) {
    if (!(e instanceof EngineError)) console.error(e);
    reply({
      id,
      type: 'failed',
      code: e instanceof EngineError ? e.code : null,
      label: e instanceof EngineError ? e.label : { de: 'Dabei ist etwas schiefgegangen.', en: 'Something went wrong.' },
      ...(e instanceof ExportBlockedError && { violations: e.violations }),
    });
  }
};
