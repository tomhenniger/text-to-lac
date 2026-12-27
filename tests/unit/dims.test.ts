import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { bbox } from '../../src/engine/geometry.ts';
import { generate } from '../../src/engine/generators/index.ts';
import { runSync } from '../../src/engine/job.ts';
import { handLettering, type Lettering, plainLettering } from '../../src/engine/lettering.ts';
import { cuts, cutsRect, write } from '../../src/engine/model3d/annotate.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { measures } from '../../src/engine/model3d/measures.ts';
import { buildMesh, type Mesh, type Soup } from '../../src/engine/model3d/mesh.ts';
import { camsOf, formatOwn, MOST_OWN, ORTHO, type Own, parseOwn, targets } from '../../src/engine/model3d/own.ts';
import { type SheetResult, type TechnicalSheet, technicalSheet } from '../../src/engine/model3d/sheet.ts';
import { newPaper, PAPERS } from '../../src/engine/papers.ts';
import { paperRoom } from '../../src/engine/plot/fill.ts';
import type { HandFont, Point } from '../../src/engine/types.ts';
import { box, sphere, torus, vase } from '../support/models.ts';
import { moulding, oval, plate, shaft, turned } from '../support/solids.ts';

let winkel: Mesh;
beforeAll(async () => {
  winkel = await loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'w.3mf');
});
const mesh = (s: Soup): Mesh => runSync(buildMesh(s));
/** Maße als „Ansicht Text“, sortiert. */
const texts = (m: Mesh): string[] => runSync(measures(m, camsOf('first'))).list.map((d) => `${d.view} ${d.count > 1 ? `${d.count}x` : ''}${d.text}`).sort();

const line = { outline: true, outlineWeight: 1, edges: false, crease: 30, hidden: 'visible', shading: 'none', light: { yaw: -40, pitch: 45 }, contrast: 1, density: 1, shadow: false, angle: -45, seed: 1 } as const;
const base: TechnicalSheet = { w: 259, h: 172, scale: null, method: 'first', dimensions: 'all', frame: true, titleBlock: true, section: null, ortho: line, iso: line, text: { title: 'Teil', author: 'T', date: '27.12.2026' } };
const sheet = (m: Mesh, o: Partial<TechnicalSheet> = {}, pen = 0.4, lettering: Lettering = plainLettering): SheetResult => runSync(technicalSheet(m, { ...base, ...o }, pen, 'de', lettering));
const shown = (r: SheetResult): string[] => r.dims.filter((d) => d.state === 'shown').map((d) => d.text);

describe('Maße ableiten', () => {
  it('Winkel: jedes Maß einmal, in der Ansicht, die es zeigt', () => {
    expect(texts(winkel)).toEqual(['front 26', 'front 30', 'front 31', 'front 36', 'front 52', 'front 8', 'front 80', 'front R14', 'front ⌀20', 'front ⌀34', 'front ⌀9', 'side 50', 'top 10', 'top 12', 'top 12', 'top 2xR8', 'top 2x⌀5.5', 'top 56', 'top 8', 'top ↧4', 'top ⌴⌀10'].sort());
  });
  it('Platte: Bohrungen, Sackloch, Senkung, Langloch, Ecken, Fase', () => {
    expect(texts(mesh(plate()))).toEqual(['front 10', 'front 100', 'side 1×45°', 'side 60', 'top 10', 'top 10', 'top 12', 'top 12', 'top 12', 'top 18', 'top 20', 'top 20', 'top 2xR4', 'top 4xR8', 'top 4x⌀6', 'top 6', 'top 8', 'top 8', 'top ⌀6.6', 'top ⌀8', 'top ↧6', 'top ⌵⌀12 × 90°'].sort());
  });
  it('Welle und Leiste: Durchmesser statt zweier Breiten, Absatz, Viertelrund', () => {
    expect(texts(mesh(shaft()))).toEqual(['front 18', 'front 1×45°', 'front 50', 'front R2', 'front ⌀20', 'front ⌀40'].sort());
    expect(texts(mesh(moulding()))).toEqual(['front 20', 'front 30', 'front 8', 'front R6', 'side 80', 'top 10'].sort());
  });
  it('erfindet bei freien Formen nichts', () => {
    expect(texts(mesh(oval()))).toEqual(['front 12', 'front 80', 'side 44']);
    expect(texts(mesh(box(900, 300, 400)))).toEqual(['front 400', 'front 900', 'side 300']);
    expect(texts(mesh(torus(30, 8, 96, 48))).some((t) => t.endsWith('R8'))).toBe(true);
    expect(texts(mesh(sphere(20, 96))).some((t) => t.includes('SR20'))).toBe(true);
    expect(texts(mesh(vase(120, 80))).filter((t) => t.includes('R'))).toEqual([]);
  });
  it('gekippt: Durchmesser und Radien bleiben genau, dazu der Winkel', () => {
    const t = texts(mesh(turned(plate(), 30)));
    for (const x of ['4x⌀6', '⌀8', '↧6', '⌀6.6', '4xR8', '2xR4', '30°']) expect(t.some((q) => q.endsWith(x)), x).toBe(true);
  });
});

/* --- Nichts liegt übereinander --- */

/** Flächen, wie die App sie füllt: alle Vorgaben, dazu Hochformate, die es dort nicht gibt. */
const ROOMS = [...PAPERS.map((p) => newPaper(p.id)), newPaper('eigen', 420, 297), newPaper('eigen', 105, 148), newPaper('eigen', 279.4, 215.9)].map((p) => {
  const b = paperRoom({}, p);
  return [`${p.w} × ${p.h}`, [b.maxX - b.minX, b.maxY - b.minY]] as const;
});
function clashes(r: SheetResult, w: number, h: number): string[] {
  const out: string[] = [];
  const views = r.views.filter((v) => v.name !== 'iso').map((v) => ({ name: v.name, x: v.x - v.half[0], y: v.y - v.half[1], w: 2 * v.half[0], h: 2 * v.half[1] }));
  const iso = r.views.find((v) => v.name === 'iso')!;
  views.push({ name: 'iso', x: iso.x + iso.box.minX, y: iso.y + iso.box.minY, w: iso.box.maxX - iso.box.minX, h: iso.box.maxY - iso.box.minY });
  const all = ORTHO.flatMap((name) => {
    const v = r.views.find((q) => q.name === name)!;
    const at = ([x, y]: Point): Point => [x + v.x, y + v.y];
    const a = r.annotations[name];
    return { name, texts: a.texts.map((t) => ({ id: t.id, rect: { ...t.rect, x: t.rect.x + v.x, y: t.rect.y + v.y } })), lines: a.lines.map((l) => ({ ...l, seg: [at(l.seg[0]), at(l.seg[1])] as const })) };
  });
  const texts = all.flatMap((a) => a.texts);
  const lines = all.flatMap((a) => a.lines.map((l) => ({ ...l, view: a.name })));
  const meet = (p: { x: number; y: number; w: number; h: number }, q: typeof p): boolean => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
  texts.forEach((t, i) => {
    for (const o of texts.slice(i + 1)) if (meet(t.rect, o.rect)) out.push(`Zahl ${t.id} auf Zahl ${o.id}`);
    for (const v of views) if (meet(t.rect, v)) out.push(`Zahl ${t.id} auf ${v.name}`);
    if (r.title && meet(t.rect, r.title)) out.push(`Zahl ${t.id} im Schriftfeld`);
    for (const l of lines) if (cutsRect(l.seg, t.rect)) out.push(`${l.kind} ${l.id} durch Zahl ${t.id}`);
  });
  lines.forEach((l, i) => {
    // Die eigene Ansicht dürfen Hilfs- und Hinweislinien schneiden, fremde nicht.
    for (const v of views) if ((v.name !== l.view || l.kind === 'dim') && cutsRect(l.seg, v, -0.01)) out.push(`${l.kind} ${l.id} durch ${v.name}`);
    if (r.title && cutsRect(l.seg, r.title)) out.push(`${l.kind} ${l.id} im Schriftfeld`);
    for (const o of lines.slice(i + 1)) if (l.id !== o.id && l.kind !== 'help' && o.kind !== 'help' && cuts(l.seg, o.seg)) out.push(`${l.kind} ${l.id} kreuzt ${o.kind} ${o.id}`);
  });
  views.forEach((v, i) => views.slice(i + 1).forEach((o) => meet(v, o) && out.push(`${v.name} auf ${o.name}`)));
  const ink = bbox([...r.strokes, ...r.dimStrokes])!;
  if (ink.minX < -0.01 || ink.minY < -0.01 || ink.maxX > w + 0.01 || ink.maxY > h + 0.01) out.push('über den Rand');
  return out;
}

/** Schrift mit nur einer 1: groß und breit, alle übrigen Zeichen fehlen ihr. */
const poor = { metrics: { cap: 7 }, spaceWidth: 3, glyphs: [{ key: '1', variants: [{ advance: 6, strokes: [[[1, 0], [4, 7]]] }] }] } as unknown as HandFont;

describe('Maße auf dem Blatt', () => {
  const bodies: Record<string, () => Mesh> = { winkel: () => winkel, platte: () => mesh(plate()), gekippt: () => mesh(turned(plate(), 30)), welle: () => mesh(shaft()), leiste: () => mesh(moulding()), stab: () => mesh(box(200, 12, 12)), hoch: () => mesh(box(30, 40, 180)), klein: () => mesh(box(12.5, 7.25, 3)), kugel: () => mesh(sphere(20, 48)), oval: () => mesh(oval()) };
  it.each(Object.keys(bodies))('%s: kein Schnitt zwischen Zahlen, Maßlinien, Ansichten, Schriftfeld und Rand', { timeout: 60_000 }, (name) => {
    const m = bodies[name]!();
    const found: string[] = [];
    let n = 0;
    for (const [paper, [w, h]] of ROOMS)
      for (const o of [{}, { method: 'third' }, { scale: 0.5 }, { section: 0.4, titleBlock: false }] as Partial<TechnicalSheet>[]) {
        const pen = [0.2, 0.5, 1][n++ % 3]!;
        const r = sheet(m, { w, h, ...o }, pen, pen === 0.5 ? handLettering(poor) : plainLettering);
        for (const c of clashes(r, w, h)) found.push(`${paper} ${pen} ${JSON.stringify(o)}: ${c}`);
        expect(new Set(r.dims.map((d) => d.id)).size).toBe(r.dims.length);
      }
    expect(found).toEqual([]);
  });
  it('auf A4 finden alle Maße Platz', () => {
    for (const m of [winkel, mesh(plate()), mesh(shaft()), mesh(moulding())]) expect(sheet(m).dims.filter((d) => d.state !== 'shown').map((d) => d.text)).toEqual([]);
  });
  it('Keine, Außenmaße, Alle und einzelne aus', () => {
    expect(sheet(winkel, { dimensions: 'none' }).dims).toEqual([]);
    expect(shown(sheet(winkel, { dimensions: 'outer' })).sort()).toEqual(['50', '52', '80']);
    const r = sheet(winkel);
    const hole = r.dims.find((d) => d.text === '⌀34')!;
    const less = sheet(winkel, { off: new Set([hole.id]) });
    expect(less.dims.find((d) => d.id === hole.id)).toMatchObject({ state: 'off', strokes: [] });
    expect(shown(less)).toHaveLength(shown(r).length - 1);
  });
  it('dieselben Kennungen bei anderem Papier, Maßstab und Modus', () => {
    const ids = (r: SheetResult): string[] => r.dims.map((d) => d.id).sort();
    expect(ids(sheet(winkel, { w: 121, h: 183, scale: 0.2 }))).toEqual(ids(sheet(winkel)));
  });
  it('Zeichen, die keine Handschrift hat, werden gezeichnet', () => {
    const asked: string[] = [];
    const spy: Lettering = (t, h) => {
      asked.push(t);
      return plainLettering(t, h);
    };
    const r = write('2× ⌀5,5 ↧4 ⌵⌀10 ⌴⌀12', 3, spy);
    expect(asked.join('')).not.toMatch(/[⌀↧⌵⌴]/);
    expect(bbox(r.strokes)!.maxX).toBeLessThanOrEqual(r.width);
    const mark = plainLettering('?', 3).strokes;
    for (const c of ['×', '°', 'R', ',', '=', '(', ')']) expect(handLettering(poor)(c, 3).strokes, c).not.toEqual(mark);
  });
});

/* --- Eigene Maße --- */

describe('eigene Maße', () => {
  const own = (list: Own[], o: Partial<TechnicalSheet> = {}, m = winkel): SheetResult => sheet(m, { own: list.map(formatOwn).join('\n'), ...o });
  const mine = (r: SheetResult) => r.dims.filter((d) => d.what === 'own');
  const edge = (a: Point3, b: Point3) => ({ kind: 'edge' as const, a, b });
  const point = (a: Point3) => ({ kind: 'point' as const, a });
  type Point3 = readonly [number, number, number];

  it('misst am Modell: ⌀, R, Abstand, Winkel', () => {
    const m = mesh(plate());
    const list: Own[] = [
      { view: 'top', type: 'diameter', c: [30, 30, 10], r: 4 },
      { view: 'top', type: 'radius', c: [30, 30, 10], r: 4 },
      { view: 'top', type: 'between', refs: [point([12, 12, 0]), point([88, 48, 0])] },
      { view: 'front', type: 'between', refs: [edge([8, 1, 10], [92, 1, 10]), edge([8, 0, 0], [92, 0, 0])] },
    ];
    expect(mine(own(list.slice(1), {}, m)).map((d) => d.text)).toEqual(['R4', String(Math.round(Math.hypot(76, 36) * 100) / 100), '10']);
    expect(mine(own(list.slice(0, 1), {}, m)).map((d) => [d.kind, d.text])).toEqual([['diameter', '⌀8']]);
    const tilted = mesh(turned(box(40, 60, 10), 30));
    const all = runSync(targets(tilted, camsOf('first'))).filter((t) => t.view === 'side' && t.kind === 'edge');
    const slope = (t: (typeof all)[number]): number => Math.abs((Math.atan2(t.q[1] - t.p[1], t.q[0] - t.p[0]) * 180) / Math.PI);
    const [a, b] = [all.find((t) => Math.abs(slope(t) - 30) < 0.01)!, all.find((t) => Math.abs(slope(t) - 60) < 0.01)!];
    expect(mine(own([{ view: 'side', type: 'between', refs: [edge(a.a, a.b), edge(b.a, b.b)] }], {}, tilted)).map((d) => [d.kind, d.text])).toEqual([['angle', '90°']]);
  });
  it('rastet auf die wahre Stelle ein und ersetzt das gleiche erkannte Maß', () => {
    const r = own([{ view: 'front', type: 'diameter', c: [26.03, 40, 31.02], r: 10.01 }]);
    expect(mine(r).map((d) => d.text)).toEqual(['⌀20']);
    expect(r.dims.filter((d) => d.text === '⌀20')).toHaveLength(1);
  });
  it('überlebt Papier und Maßstab; was es am Modell nicht mehr gibt, ist verloren statt falsch', () => {
    const list: Own[] = [{ view: 'front', type: 'diameter', c: [26, 40, 31], r: 17 }];
    for (const o of [{}, { w: 165, h: 234 }, { scale: 0.2 }, { method: 'third' }] as Partial<TechnicalSheet>[]) expect(mine(own(list, o)).map((d) => [d.state, d.text])).toEqual([['shown', '⌀34']]);
    expect(mine(own(list, {}, mesh(box(80, 50, 52)))).map((d) => [d.state, d.text])).toEqual([['lost', '']]);
  });
  it('nimmt aus Projektdateien nur gültige Zeilen und höchstens vierzig', () => {
    const good = 'fd 26 40 31 10';
    expect(parseOwn(['quatsch', 'fd 1 2 3', 'xd 1 2 3 4', 'fd NaN 1 2 3', 'fd 99999999 1 2 3', '<b>', `${good} 5`, good, 'fl p 1 2 3 e 1 2 3 4 5'].join('\n')).map((o) => o.line)).toEqual([good]);
    expect(parseOwn(Array.from({ length: 200 }, (_, i) => `fd ${i} 0 0 1`).join('\n'))).toHaveLength(MOST_OWN);
    const o: Own = { view: 'side', type: 'between', refs: [point([1.5, -2.25, 0]), edge([0, 0, 0], [0.125, 1000, -3])] };
    expect(parseOwn(formatOwn(o))[0]!.own).toEqual(o);
    // ⌀ und R derselben Stelle haben dieselbe Kennung: Umschalten verliert die Lage nicht.
    expect(parseOwn('fr 26 40 31 10')[0]!.id).toBe(parseOwn(good)[0]!.id);
  });
  it('von Hand gesetzt: liegt dort, ändert den Maßstab nicht und kommt nie über den Rand', () => {
    const auto = sheet(winkel);
    const width = auto.dims.find((d) => d.text === '80')!;
    const front = auto.views.find((v) => v.name === 'front')!;
    const at = (r: SheetResult): number => r.dims.find((d) => d.id === width.id)!.strokes[0]![0]![1];
    const put = (v: number) => sheet(winkel, { put: new Map([[width.id, [0, v] as const]]) });
    expect(at(put(1.3)) - (front.y + 26)).toBeCloseTo(30, 1);
    expect(put(1.3).scale).toBe(auto.scale);
    const far = put(90);
    expect(clashes(far, base.w, base.h)).toEqual([]);
    expect(far.dims.find((d) => d.id === width.id)!.state).toBe('shown');
  });
  it('alte Projekte: Hauptmaße an werden alle Maße, aus bleibt aus', () => {
    const run = (dimensions: unknown) => generate('model', { layout: 'technical', shading: 'none', dimensions } as never, { input: { kind: 'mesh', mesh: winkel }, penWidth: 0.4 }).sheet!;
    expect(run(true).dims.length).toBeGreaterThan(15);
    expect(run(false).dims).toEqual([]);
    expect(run(undefined).dims.length).toBeGreaterThan(15);
  });
});
