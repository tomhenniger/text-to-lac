import './dom.ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insertAudio, insertImage, insertSvg, insertText } from '../../src/app/insert.ts';
import { newLayer } from '../../src/app/layers.ts';
import { centeredBox } from '../../src/app/model-layout.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { GENERATORS } from '../../src/engine/generators/index.ts';
import { sheetToMat } from '../../src/engine/geometry.ts';
import { fillOccasion, OCCASIONS, occasionPaper } from '../../src/engine/occasions.ts';
import { findViolations } from '../../src/engine/output/guard.ts';
import { newDoc, newPaper } from '../../src/engine/papers.ts';
import { pageText, writableArea } from '../../src/engine/place.ts';
import { limits, reaches } from '../../src/engine/reach.ts';
import { drawLayer, placeLayers, type Sources } from '../../src/engine/plot/document.ts';
import type { Layer, Paper } from '../../src/engine/types.ts';
import { generated } from '../../src/features/simple/generator-model.ts';
import { useEditor } from '../../src/store/editor.ts';
import { inputFor, spotifySvg } from '../support/inputs.ts';

/** Was neu aufs Blatt kommt, landet auf jeder Lage des Papiers dort, wo der Stift hinkommt. Maßstab ist die Sperre des Exports. */

const face = await loadBuiltinFont('EMSAllure')!;
const sourcesFor = (kind?: Parameters<typeof inputFor>[0]): Sources => ({ font: () => face, image: () => undefined, asset: () => inputFor(kind) ?? undefined }) as Sources;

vi.mock('../../src/store/fonts.ts', async (load) => ({ ...(await load<object>()), loadFont: () => Promise.resolve(face) }));
vi.mock('../../src/store/imports.ts', async (load) => ({ ...(await load<object>()), addAudio: () => Promise.resolve('ton'), addImage: () => Promise.resolve('bild'), readSvgFile: () => Promise.resolve(spotifySvg()) }));
vi.mock('../../src/workers/client.ts', async (load) => ({
  ...(await load<object>()),
  tasks: { run: (task: string, { layer, paper }: { layer: Layer; paper: Paper }) => Promise.resolve(task === 'preview' ? PHOTO : drawLayer(layer, paper, sourcesFor('audio'))) },
}));

const PHOTO = vi.hoisted(() => ({ w: 48, h: 64 }));
const TEXT = 'Liebe Erika, vielen Dank für die schönen Tage bei euch.';
const LONG = `${TEXT} `.repeat(4);
const at = (preset: string, rotation: number, x: number, y: number): Paper => {
  const p = { ...newPaper(preset), matX: 0, matY: 0, rotation };
  const [mx, my] = sheetToMat(p)([p.w / 2, p.h / 2]);
  return { ...p, matX: x - mx, matY: y - my };
};
/** Toms Blatt, dann hinten und vorn überstehend, gerade, schief und quer. */
const POSES: Paper[] = [
  { ...newPaper('A4P'), matX: 54, matY: 24, rotation: -0.6 },
  newPaper('A4P'),
  ...(['A4P', 'A4L', 'A5P', 'DL'] as const).flatMap((id) => [-0.6, 7, -25, 90, 180].flatMap((r) => [at(id, r, 150, 110), at(id, r, 160, 225)])),
];
const outside = (layers: Layer[], paper: Paper, sources = sourcesFor()): number => {
  const doc = { ...newDoc('d', '', paper), layers };
  const drawings = new Map(layers.map((l) => [l.id, drawLayer(l, paper, sources)]));
  expect([...drawings.values()].some((d) => d.groups.some((g) => g.strokes.length))).toBe(true);
  return findViolations(placeLayers(doc, drawings)).length;
};

describe.each(POSES.map((p, i) => [`${p.preset} ${p.rotation}° bei ${Math.round(p.matX)}/${Math.round(p.matY)}`, p, i] as const))('%s', (_, paper, i) => {
  beforeEach(() => useEditor.setState({ doc: newDoc('d', '', paper), past: [], future: [] }));

  it('Text, eingefügter Text, SVG und Ton', async () => {
    const { content, transform } = pageText(TEXT, face, paper);
    expect(outside([{ ...newLayer(content, 'Text'), transform }], paper)).toBe(0);
    await insertText(TEXT);
    await insertText(LONG);
    await insertSvg({ name: 'logo.svg' } as File, null);
    await insertAudio({ name: 'ton.mp3' } as File, null);
    const { layers } = useEditor.getState().doc;
    expect(layers).toHaveLength(4);
    for (const l of layers) expect(outside([l], paper, sourcesFor('audio')), l.name).toBe(0);
  });

  it('Foto zum Nachzeichnen', async () => {
    await insertImage({ name: 'haus.png' } as File, null);
    const l = useEditor.getState().doc.layers[0] as Layer & { width: number };
    const { x, y } = l.transform;
    const b = { minX: x, minY: y, maxX: x + l.width, maxY: y + (l.width * PHOTO.h) / PHOTO.w };
    expect(reaches(limits(paper), b)).toBe(true);
  });

  // Jede dritte Lage reicht und deckt alle Formate und Drehungen ab; alle zusammen dauern eine Minute.
  it.runIf(i % 3 < 1)('jeder Generator und das Ansichtenblatt', () => {
    for (const g of GENERATORS) {
      const content = generated(g.id, g.needs ? 'a' : null, paper);
      const sources = sourcesFor(g.needs?.kind);
      const drawn = drawLayer(newLayer(content, g.id), paper, sources);
      const l = newLayer(content, g.id, drawn.place ?? centeredBox(paper, drawn));
      expect(outside([l], paper, sources), g.id).toBe(0);
    }
    const sheet = newLayer(generated('model', 'a', paper, { layout: 'technical' }), 'Blatt');
    expect(outside([sheet], paper, sourcesFor('mesh'))).toBe(0);
  }, 60_000);
});

it('Vorlagen: Was der Stift erreichen kann, bleibt auch auf verschobenem Papier im Bereich', () => {
  for (const o of OCCASIONS) {
    const home = occasionPaper(o);
    for (const paper of [home, { ...home, matY: home.matY - 6 }, { ...home, rotation: 2 }]) {
      const area = writableArea(paper);
      const inner = o.fields.filter((f) => f.x >= area.minX && f.y >= area.minY && f.x + f.w <= area.maxX && f.y + f.h <= area.maxY);
      const values = Object.fromEntries(inner.map((f) => [f.id, 'Alles Liebe']));
      if (!inner.length) continue;
      const layers = fillOccasion(o, values, face, paper).map((p, i) => ({ ...newLayer(p.content, `f${i}`), transform: p.transform }));
      expect(outside(layers, paper), o.id).toBe(0);
    }
  }
});
