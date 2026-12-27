import './dom.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { align, turn } from '../../src/app/layers.ts';
import { withLayout } from '../../src/app/model-layout.ts';
import { bbox, type Box, mapStrokes, transformer } from '../../src/engine/geometry.ts';
import { runSync } from '../../src/engine/job.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { buildMesh, type Mesh } from '../../src/engine/model3d/mesh.ts';
import { scaleLabel } from '../../src/engine/model3d/sheet.ts';
import { findViolations } from '../../src/engine/output/guard.ts';
import { newDoc, newPaper, PAPERS } from '../../src/engine/papers.ts';
import { writableArea } from '../../src/engine/place.ts';
import { paperRoom } from '../../src/engine/plot/fill.ts';
import { drawLayer, placeLayers } from '../../src/engine/plot/document.ts';
import { layerSignature } from '../../src/engine/plot/signature.ts';
import type { Layer, Paper, Transform } from '../../src/engine/types.ts';
import { fixes } from '../../src/features/export/plan.ts';
import { useEditor } from '../../src/store/editor.ts';
import { box, vase } from '../support/models.ts';

let winkel: Mesh;
beforeAll(async () => {
  winkel = await loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'w.3mf');
});
const bodies = (): Record<string, Mesh> => ({ winkel, stab: runSync(buildMesh(box(200, 12, 12))), hoch: runSync(buildMesh(box(30, 40, 180))), klein: runSync(buildMesh(box(12.5, 7.25, 3))), vase: runSync(buildMesh(vase(40, 24))) });

const HERE: Transform = { x: 40, y: 60, scale: 1, rotation: 0 };
/** So lag Toms Blatt: am Rand vorbei, vergrößert und gedreht. */
const ASTRAY: Transform = { x: -40.7, y: 21, scale: 1.51, rotation: 8 };
const layer = (over: Partial<Layer> = {}, params = {}): Layer =>
  ({ id: 'm', name: 'Modell', visible: true, locked: false, transform: HERE, pen: { color: '#000000', width: 0.4 }, process: 'draw', type: 'generator', generator: 'model', assetId: 'a', params: { layout: 'technical', hidden: 'dashed', shading: 'none', ...params }, ...over }) as Layer;
const draw = (mesh: Mesh, paper: Paper, l = layer(), offset = { dx: 0, dy: 0 }) => drawLayer(l, paper, { font: () => undefined, image: () => undefined, asset: () => ({ kind: 'mesh', mesh }), offset });
/** Ausrichtungen, die es als Vorgabe nicht gibt, entstehen aus eigenen Maßen. */
const PAPER: readonly Paper[] = [...PAPERS.map((p) => newPaper(p.id)), newPaper('eigen', 420, 297), newPaper('eigen', 105, 148), newPaper('eigen', 279.4, 215.9)];
const within = (inner: Box, outer: Box, slack = 0.01): boolean => inner.minX >= outer.minX - slack && inner.minY >= outer.minY - slack && inner.maxX <= outer.maxX + slack && inner.maxY <= outer.maxY + slack;

describe('Ansichtenblatt auf dem Papier', () => {
  it('füllt auf jedem Papier genau den beschreibbaren Bereich, egal wo die Ebene lag', () => {
    for (const mesh of Object.values(bodies()))
      for (const paper of PAPER) {
        const area = paperRoom({}, paper);
        const l = layer({ transform: ASTRAY, mirrored: true });
        const d = draw(mesh, paper, l);
        const groups = placeLayers({ ...newDoc('d', '', paper), layers: [l] }, new Map([['m', d]]));
        expect(findViolations(groups)).toEqual([]);
        const ink = bbox(d.groups.flatMap((g) => mapStrokes(g.strokes, transformer(d.place!))))!;
        expect(within(ink, area), `${paper.preset} ${paper.w}`).toBe(true);
        // Der Rahmen liegt auf der Grenze: nichts bleibt ungenutzt.
        expect(within(area, ink), `${paper.preset} ${paper.w}`).toBe(true);
      }
  });

  it('folgt Papier und Versatz des Druckers, die gespeicherte Lage zählt nicht', () => {
    const [a4, a5] = [newPaper('A4P'), newPaper('A5L')];
    expect(layerSignature(layer(), a4)).not.toBe(layerSignature(layer(), a5));
    expect(layerSignature(layer(), a4)).toBe(layerSignature(layer({ transform: ASTRAY, mirrored: true }), a4));
    expect(layerSignature(layer(), a4)).not.toBe(layerSignature(layer(), a4, { dx: 0, dy: 2 }));
    expect(draw(winkel, a4, layer({ transform: ASTRAY })).groups).toEqual(draw(winkel, a4).groups);
    const off = { dx: 1, dy: 2 };
    const l = layer();
    expect(findViolations(placeLayers({ ...newDoc('d', '', a4), layers: [l] }, new Map([['m', draw(winkel, a4, l, off)]])), off)).toEqual([]);
  });

  it('auch ein zweiter Strich bleibt im Bereich', () => {
    const paper = newPaper('A4P');
    for (const second of [{ kind: 'shadow' as const, pen: { color: '#000000', width: 1 }, dx: -4, dy: -6, distance: 0 }, { kind: 'outline' as const, pen: { color: '#000000', width: 1 }, dx: 0, dy: 0, distance: 2 }]) {
      const l = layer({ second });
      expect(findViolations(placeLayers({ ...newDoc('d', '', paper), layers: [l] }, new Map([['m', draw(winkel, paper, l)]])))).toEqual([]);
    }
  });

  it('nutzt den Platz: der Winkel passt auf A4 in beiden Richtungen in 1:1', () => {
    expect(draw(winkel, newPaper('A4P')).sheet).toMatchObject({ scale: 1, tooLarge: false });
    expect(draw(winkel, newPaper('A4L')).sheet).toMatchObject({ scale: 1, tooLarge: false });
  });

  it('passt der gewählte Maßstab nicht, gilt der größte passende', () => {
    for (const paper of PAPER) {
      const auto = draw(winkel, paper).sheet!;
      const wild = draw(winkel, paper, layer({}, { scale: '10' })).sheet!;
      // Von selbst darf es kleiner werden, damit mehr Maße passen.
      expect(wild.tooLarge).toBe(true);
      expect(wild.scale).toBeGreaterThanOrEqual(auto.scale);
      if (auto.scale >= 0.1) expect(draw(winkel, paper, layer({}, { scale: '0.05' })).sheet).toMatchObject({ scale: 0.05, tooLarge: false });
    }
    expect(scaleLabel(0.5)).toBe('1:2');
  });

  it('kommt mit winzigem Papier und Papier neben der Matte zurecht', () => {
    expect(draw(winkel, newPaper('eigen', 70, 60)).groups.length).toBe(1);
    const beside = { ...newPaper('A4P'), matX: 900, matY: 900 };
    expect(draw(winkel, beside).place).toMatchObject({ x: 10, y: 10 });
  });
});

describe('Aufbau wechseln', () => {
  const paper = newPaper('A4P');
  const single = (transform: Transform): Layer => layer({ transform }, { layout: 'single', size: 120 });

  it('hin und zurück liegt das Modell, wo es war', () => {
    const start = single(HERE);
    expect(withLayout(withLayout(start, 'technical', paper), 'single', paper)).toMatchObject({ transform: HERE, params: { layout: 'single' } });
    expect(withLayout(withLayout(withLayout(start, 'technical', paper), 'grid', paper), 'single', paper).transform).toEqual(HERE);
  });
  it('lag es neben dem Blatt, kommt es in die Mitte', () => {
    const back = withLayout(layer({ transform: { x: 180, y: 250, scale: 1.5, rotation: 0 } }, { size: 120 }), 'single', paper);
    const area = writableArea(paper);
    expect(within({ minX: back.transform.x, minY: back.transform.y, maxX: back.transform.x + 120 * back.transform.scale, maxY: back.transform.y + 120 * back.transform.scale }, area)).toBe(true);
  });
  it('die Drehfolge füllt beim Umschalten das Blatt', () => {
    for (const p of PAPER) {
      const l = withLayout(layer({ transform: ASTRAY }, { layout: 'single' }), 'grid', p);
      const area = writableArea(p);
      const d = draw(winkel, p, l);
      expect(d.w * l.transform.scale).toBeGreaterThan(area.maxX - area.minX - 1.01);
      expect(d.h * l.transform.scale).toBeGreaterThan(area.maxY - area.minY - 1.01);
      expect(within({ minX: l.transform.x, minY: l.transform.y, maxX: l.transform.x + d.w * l.transform.scale, maxY: l.transform.y + d.h * l.transform.scale }, area)).toBe(true);
    }
  });
  it('Ausrichten und Drehen lassen das Ansichtenblatt liegen', () => {
    const path = { ...layer({ id: 'p' }), type: 'path', paths: [{ kind: 'line', points: [[0, 0], [10, 5]], color: null }] } as unknown as Layer;
    useEditor.setState({ doc: { ...newDoc('d', '', paper), layers: [layer(), path] }, selection: ['m', 'p'], past: [] });
    align(['m', 'p'], 'left');
    turn(['m'], 90);
    expect(useEditor.getState().doc.layers[0]!.transform).toEqual(HERE);
  });
  it('der Vorschlag vor dem Export schiebt nur, was sich schieben lässt', () => {
    const path = { ...layer({ id: 'p', transform: { x: 60, y: 5, scale: 1, rotation: 0 } }), type: 'path', paths: [{ kind: 'line', points: [[0, 0], [10, 5]], color: null }] } as unknown as Layer;
    const doc = { ...newDoc('d', '', paper), layers: [layer(), path] };
    const drawn = (d: typeof doc) => new Map(d.layers.map((l) => [l.id, draw(winkel, paper, l)]));
    const groups = placeLayers(doc, drawn(doc));
    expect(findViolations(groups).length).toBeGreaterThan(0);
    const shift = fixes(doc, groups, { dx: 0, dy: 0 }).find((f) => f.kind === 'shift')!;
    const next = shift.apply(doc) as typeof doc;
    expect(next.layers[0]).toBe(doc.layers[0]);
    expect(next.layers[1]!.transform.y).toBeGreaterThan(5);
    expect(findViolations(placeLayers(next, drawn(next)))).toEqual([]);
  });
});
