import { model, formatPlaces, parsePlaces } from '../../engine/generators/model.ts';
import { toPut } from '../../engine/model3d/annotate.ts';
import { localText } from '../../engine/model3d/measures.ts';
import { camsOf, formatOwn, measureOwn, MOST_OWN, type Own, ownId, parseOwn, type Ref, type Target } from '../../engine/model3d/own.ts';
import { type ParamValues, resolveParams } from '../../engine/params.ts';
import type { Lang, Point, SheetDim, SheetInfo, Stroke } from '../../engine/types.ts';
import { tasks } from '../../workers/client.ts';
import { report } from '../notify.ts';
import { useDims } from './state.ts';

/** Ein Ansichtenblatt, an dessen Maßen jemand arbeitet: Ebene im Pro-Modus oder Entwurf im einfachen. */
export interface Host {
  key: string;
  assetId: string;
  params: ParamValues;
  sheet: SheetInfo;
  /** Ecke der Zeichnung auf dem Papier. */
  place: { x: number; y: number };
  set(values: ParamValues): void;
}
export const dimParams = (raw: ParamValues): ParamValues => resolveParams(model.params, model.upgrade!(raw));

/* --- Ändern --- */

const words = (h: Host): string[] => String(h.params.offDims).split(' ').filter(Boolean);
export const setOff = (h: Host, ids: readonly string[], off: boolean): void => {
  const rest = words(h).filter((id) => !ids.includes(id));
  h.set({ offDims: (off ? [...rest, ...ids] : rest).join(' ') });
};
export const isOwn = (d: SheetDim): boolean => d.what === 'own';
export const ownOf = (h: Host, id: string): Own | undefined => parseOwn(String(h.params.ownDims)).find((o) => o.id === id)?.own;
const without = (h: Host, id: string): string => formatPlaces(new Map([...parsePlaces(String(h.params.dimPlaces))].filter(([key]) => key !== id)));
/** Eigene Maße verschwinden, erkannte sind danach ausgeschaltet. */
export function removeDim(h: Host, d: SheetDim): void {
  if (isOwn(d)) h.set({ ownDims: parseOwn(String(h.params.ownDims)).filter((o) => o.id !== d.id).map((o) => o.line).join('\n'), dimPlaces: without(h, d.id) });
  else setOff(h, [d.id], true);
  useDims.setState({ picked: null, lit: null });
}
export function switchOwn(h: Host, id: string, type: 'diameter' | 'radius'): void {
  h.set({ ownDims: parseOwn(String(h.params.ownDims)).map((o) => (o.id === id && o.own.type !== 'between' ? formatOwn({ ...o.own, type }) : o.line)).join('\n') });
}
/** `false`, wenn die Liste voll ist. */
function addOwn(h: Host, own: Own): boolean {
  const list = parseOwn(String(h.params.ownDims));
  const line = formatOwn(own);
  const id = ownId(line);
  if (!list.some((o) => o.id === id)) {
    if (list.length >= MOST_OWN) return false;
    h.set({ ownDims: [...list.map((o) => o.line), line].join('\n') });
  } else if (words(h).includes(id)) setOff(h, [id], false);
  useDims.setState({ picked: id, first: null, hover: null });
  return true;
}
const viewOf = (h: Host, view: string) => h.sheet.views.find((v) => v.name === view)!;
export const dimOf = (h: Host, id: string | null): SheetDim | undefined => h.sheet.dims.find((d) => d.id === id);
export const isPlaced = (h: Host, d: SheetDim): boolean => parsePlaces(String(h.params.dimPlaces)).has(d.leads);
/** Zurück an die Stelle, die das Blatt selbst wählt. */
export const autoPlace = (h: Host, d: SheetDim): void => h.set({ dimPlaces: without(h, d.leads) });
function moveDim(h: Host, d: SheetDim, to: Point): void {
  const v = viewOf(h, d.view);
  const places = parsePlaces(String(h.params.dimPlaces));
  places.set(d.leads, [toPut(to[0] - h.place.x - v.x, v.half[0]), toPut(to[1] - h.place.y - v.y, v.half[1])]);
  h.set({ dimPlaces: formatPlaces(places) });
}
export function nudge(h: Host, id: string, dx: number, dy: number): void {
  const d = dimOf(h, id);
  if (!d || d.state !== 'shown') return;
  moveDim(h, d, [h.place.x + d.at[0] + dx, h.place.y + d.at[1] + dy]);
}

/* --- Fangziele --- */

const found = new Map<string, readonly Target[]>();
const asked = new Set<string>();
const keyOf = (h: Host): string => `${h.assetId} ${h.params.zUp} ${h.params.method}`;
export function targetsOf(h: Host): readonly Target[] | null {
  const key = keyOf(h);
  const known = found.get(key);
  if (known || asked.has(key)) return known ?? null;
  asked.add(key);
  void tasks.run('dimTargets', { assetId: h.assetId, zUp: h.params.zUp === true, method: h.params.method as 'first' | 'third' }).then(
    (list) => {
      if (found.size > 3) found.clear();
      found.set(key, list);
      useDims.setState({});
    },
    report,
  ).finally(() => asked.delete(key));
  return null;
}

const onSheet = (h: Host, t: Target, [x, y]: readonly [number, number]): Point => {
  const v = viewOf(h, t.view);
  return [h.place.x + v.x + x * h.sheet.scale, h.place.y + v.y + y * h.sheet.scale];
};
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
}
/** Bogen auf dem Papier: Mitte, Halbmesser und Winkel. */
function arcOf(h: Host, t: Target): { c: Point; r: number; from: number; to: number } {
  const cam = camsOf(h.params.method as 'first' | 'third')[t.view];
  const { mid, half, r } = t.spot!;
  const at = mid ? Math.atan2(-(mid[0] * cam.up[0] + mid[1] * cam.up[1] + mid[2] * cam.up[2]), mid[0] * cam.right[0] + mid[1] * cam.right[1] + mid[2] * cam.right[2]) : 0;
  const wide = mid ? (half * Math.PI) / 180 : Math.PI;
  return { c: onSheet(h, t, t.p), r: r * h.sheet.scale, from: at - wide, to: at + wide };
}
const shapeOf = (h: Host, t: Target): Stroke => {
  if (t.kind === 'edge') return [onSheet(h, t, t.p), onSheet(h, t, t.q)];
  const { c, r, from, to } = t.kind === 'circle' ? arcOf(h, t) : { c: onSheet(h, t, t.p), r: 0, from: 0, to: 0 };
  return r ? Array.from({ length: 49 }, (_, i): Point => [c[0] + Math.cos(from + ((to - from) * i) / 48) * r, c[1] + Math.sin(from + ((to - from) * i) / 48) * r]) : [c];
};
/** Als zweites Ende zählt ein Kreis mit seiner Mitte. */
const second = (t: Target): Target => (t.kind === 'circle' ? { ...t, kind: 'point' } : t);

export function targetAt(h: Host, p: Point, reach: number): Target | null {
  const { first } = useDims.getState();
  let [best, least]: [Target | null, number] = [null, 1];
  for (const t of targetsOf(h) ?? []) {
    if (first && (t.view !== first.view || (t.kind === first.kind && t.a === first.a && t.b === first.b))) continue;
    let far: number;
    if (t.kind === 'point') far = Math.hypot(...sub(p, onSheet(h, t, t.p))) / reach - 0.45;
    else if (t.kind === 'edge') far = toSegment(p, onSheet(h, t, t.p), onSheet(h, t, t.q)) / reach;
    else {
      const { c, r, from, to } = arcOf(h, t);
      const d = sub(p, c);
      const turn = Math.atan2(d[1], d[0]) - (from + to) / 2;
      const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      if (off > (to - from) / 2 + 0.1) continue;
      far = Math.abs(Math.hypot(...d) - r) / reach - 0.1;
    }
    if (far < least) [best, least] = [t, far];
  }
  return best && first ? second(best) : best;
}
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];

const refOf = (t: Target): Ref => (t.kind === 'edge' ? { kind: 'edge', a: t.a, b: t.b } : { kind: 'point', a: t.a });
const ownFrom = (first: Target | null, t: Target): Own | null =>
  first ? { view: t.view, type: 'between', refs: [refOf(first), refOf(t)] } : t.kind === 'circle' ? { view: t.view, type: t.spot!.mid ? 'radius' : 'diameter', c: t.a, r: t.spot!.r } : null;
const sizeOf = (list: readonly Target[]): number => list.reduce((m, t) => Math.max(m, Math.abs(t.p[0]), Math.abs(t.p[1]), Math.abs(t.q[0]), Math.abs(t.q[1])), 1) * 2;
/** Was der nächste Klick ergäbe. */
function outcome(h: Host): { own: Own; text: string } | null {
  const { first, hover } = useDims.getState();
  const list = found.get(keyOf(h));
  const own = hover && ownFrom(first, hover);
  const m = own && list && measureOwn(own, list, camsOf(h.params.method as 'first' | 'third'), sizeOf(list));
  return m ? { own, text: m.text } : null;
}
/** Übernimmt das Ziel unter dem Zeiger. `full`: Mehr eigene Maße gehen nicht. */
export function pickTarget(h: Host): 'full' | undefined {
  const { hover, first } = useDims.getState();
  if (!hover) return undefined;
  const next = outcome(h);
  if (next) return addOwn(h, next.own) ? undefined : 'full';
  if (!first) useDims.setState({ first: hover, hover: null });
  return undefined;
}
/** Mit den Pfeiltasten zum nächsten Ziel in dieser Richtung. */
export function stepTarget(h: Host, dx: number, dy: number): void {
  const { hover, first } = useDims.getState();
  const list = (targetsOf(h) ?? []).filter((t) => !first || t.view === first.view);
  const at = (t: Target): Point => (t.kind === 'edge' ? onSheet(h, t, [(t.p[0] + t.q[0]) / 2, (t.p[1] + t.q[1]) / 2]) : t.kind === 'circle' ? shapeOf(h, t)[24]! : onSheet(h, t, t.p));
  const from = hover ?? first;
  const here: Point = from ? at(from) : [h.place.x, h.place.y];
  let [best, least]: [Target | null, number] = [null, Infinity];
  for (const t of list) {
    const d = sub(at(t), here);
    const ahead = d[0] * dx + d[1] * dy;
    const aside = Math.abs(d[0] * dy - d[1] * dx);
    if (ahead < 0.3 || (from && aside > ahead * 1.5)) continue;
    const cost = ahead + aside * 2;
    if (cost < least) [best, least] = [t, cost];
  }
  if (best) useDims.setState({ hover: first ? second(best) : best });
}
export function escapeDims(): boolean {
  const s = useDims.getState();
  if (s.first) useDims.setState({ first: null });
  else if (s.adding) useDims.setState({ adding: null, hover: null });
  else if (s.picked) useDims.setState({ picked: null });
  else return false;
  return true;
}

/* --- Greifen und Verschieben --- */

export function dimAt(h: Host, p: Point, reach: number): SheetDim | null {
  let [best, least]: [SheetDim | null, number] = [null, reach];
  const q = sub(p, [h.place.x, h.place.y]);
  for (const d of h.sheet.dims)
    for (const s of d.strokes)
      for (let i = 1; i < s.length; i++) {
        const far = toSegment(q, s[i - 1]!, s[i]!);
        if (far < least) [best, least] = [d, far];
      }
  return best;
}
let held: { id: string; from: Point; middle: Point; moved: boolean } | null = null;
export const holding = (): boolean => held !== null;
/** Greift ein Maß; `false`, wenn dort keins liegt. */
export function grab(h: Host, p: Point, reach: number): boolean {
  const d = dimAt(h, p, reach);
  if (!d) return false;
  held = { id: d.id, from: p, middle: [h.place.x + d.at[0], h.place.y + d.at[1]], moved: false };
  useDims.setState({ picked: d.id });
  return true;
}
export function drag(h: Host, p: Point, least: number): void {
  const d = held && dimOf(h, held.id);
  if (!held || !d) return;
  const by = sub(p, held.from);
  if (!held.moved && Math.hypot(...by) < least) return;
  held.moved = true;
  moveDim(h, d, [held.middle[0] + by[0], held.middle[1] + by[1]]);
}
export const drop = (): void => void (held = null);

/** Tasten auf dem Blatt; `true`, wenn verbraucht. */
export function dimKey(h: Host, e: { key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }): boolean {
  const s = useDims.getState();
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (e.metaKey || e.ctrlKey) return false;
  if (e.key === 'Escape') return escapeDims();
  if (s.adding === h.key) {
    if (arrow) stepTarget(h, arrow[0]!, arrow[1]!);
    else if (e.key === 'Enter' || e.key === ' ') pickTarget(h);
    else return false;
    return true;
  }
  const d = dimOf(h, s.picked);
  if (!d) return false;
  if (arrow) nudge(h, d.id, arrow[0]! * (e.shiftKey ? 5 : 1), arrow[1]! * (e.shiftKey ? 5 : 1));
  else if (e.key === 'Delete' || e.key === 'Backspace') removeDim(h, d);
  else return false;
  return true;
}

/* --- Zeigen --- */

export interface Mark {
  strokes: readonly Stroke[];
  tone: 'lit' | 'first' | 'hover';
  /** Punkt statt Linie. */
  dot?: Point;
}
/** Was über der Zeichnung hervorgehoben ist, in Blatt-mm, und die Zahl am Zeiger. */
export function marksOf(h: Host, lang: Lang): { marks: Mark[]; label: { text: string; at: Point } | null } {
  const { adding, first, hover, lit, picked } = useDims.getState();
  const marks: Mark[] = [];
  for (const id of new Set([lit, picked])) {
    const d = dimOf(h, id);
    if (d) marks.push({ tone: 'lit', strokes: d.strokes.map((s) => s.map(([x, y]): Point => [x + h.place.x, y + h.place.y])) });
  }
  if (adding !== h.key) return { marks, label: null };
  const show = (t: Target, tone: 'first' | 'hover'): void => {
    const s = shapeOf(h, t);
    marks.push(s.length > 1 ? { tone, strokes: [s] } : { tone, strokes: [], dot: s[0]! });
  };
  if (first) show(first, 'first');
  if (hover) show(hover, 'hover');
  const next = outcome(h);
  if (!next || !hover) return { marks, label: null };
  const s = shapeOf(h, hover);
  return { marks, label: { text: localText(next.text, lang), at: s[s.length >> 1]! } };
}
