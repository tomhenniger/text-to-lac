import { DEFAULT_PEN, newLayer } from '../../app/layers.ts';
import { firstFont } from '../../app/page-text.ts';
import { onPlate } from '../../app/plate.ts';
import { go, OCCASION } from '../../app/route.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { fillOccasion, letterDate, type Occasion, type OccasionField, occasionPaper, OCCASIONS } from '../../engine/occasions.ts';
import { AREA, MAT } from '../../engine/machine/a2l.ts';
import { placePaper } from '../../engine/place.ts';
import { layoutLayer } from '../../engine/plot/document.ts';
import { changeText } from '../../engine/text/marks.ts';
import type { Doc, Paper, Pen, Stroke } from '../../engine/types.ts';
import { edit, useEditor } from '../../store/editor.ts';
import { printerOffset } from '../../store/printers.ts';
import { settings } from '../../store/settings.ts';
import type { Box } from '../../ui/canvas/index.ts';
import { isText, needFace, readyFace, renamed, type Text } from './text-model.ts';

export const KINDS = ['letter', 'envelope', 'postcard', 'card', 'labels'] as const;
export type Kind = (typeof KINDS)[number];
export const kindOf = (o: Occasion): Kind => KINDS.find((k) => o.id.startsWith(`${k}-`))!;
export const occasion = (id: string): Occasion => OCCASIONS.find((o) => o.id === id)!;
const INNER = '-inside';
export const isInner = (o: Occasion): boolean => o.id.endsWith(INNER);
/** Die andere Seite derselben Klappkarte. */
export const otherSide = (o: Occasion): Occasion => occasion(isInner(o) ? o.id.replace(INNER, '-outside') : o.id.replace('-outside', INNER));
/** Formate einer Sorte, das hier übliche zuerst. Klappkarten zählen einmal, mit der Außenseite. */
export const formats = (kind: Kind): Occasion[] => {
  const home = settings.getState().lang === 'de' ? 'din' : 'us';
  return OCCASIONS.filter((o) => kindOf(o) === kind && !isInner(o)).sort((a, b) => Number(b.region === home) - Number(a.region === home));
};

/* --- Felder stehen als Texte im Dokument; ihre Kennung sagt, welches Feld es ist --- */

const layerId = (o: Occasion, field: string): string => `${OCCASION}:${o.id}:${field}`;
const parse = (id: string): { o: string; field: string } | null => {
  const [head, o, field] = id.split(':');
  // Projektdateien kommen auch von anderen: Es zählen nur Felder, die der Anlass hat.
  return head === OCCASION && o && field && OCCASIONS.find((x) => x.id === o)?.fields.some((f) => f.id === field) ? { o, field } : null;
};
export const fieldLayer = (d: Doc, o: Occasion, field: string): Text | undefined => d.layers.filter(isText).find((l) => l.id === layerId(o, field));
export const fieldLayers = (d: Doc): Text[] => d.layers.filter(isText).filter((l) => parse(l.id));

/** Der Anlass auf diesem Blatt: was sichtbar ist, sonst die Wahl aus der Adresse, sonst was zum Papier passt. */
export function currentOccasion(d: Doc, wanted: string | undefined): Occasion | undefined {
  const seen = fieldLayers(d).find((l) => l.visible);
  if (seen) return occasion(parse(seen.id)!.o);
  const same = OCCASIONS.filter((o) => o.paper === d.paper.preset);
  return same.find((o) => o.id === wanted) ?? same[0];
}

/** Mittig und unten angelegt erreicht der Stift am meisten. */
export const LOW = { h: 'center', v: 'end' } as const;
/** Blätter, die hochkant nicht ganz unter den Stift passen, liegen quer auf der Matte. */
export function layPaper(upright: Paper): Paper {
  const reach = AREA.draw;
  if (upright.h <= reach.maxY - reach.minY) return upright;
  const turned = placePaper({ ...upright, rotation: 90 }, LOW);
  return upright.h <= Math.min(MAT.w, reach.maxX - reach.minX) ? turned : upright;
}

/** Schrift und Stift für Felder, die noch leer sind. */
export interface Look {
  face: FontFace;
  pen: Pen;
}
/** Oberkante des Grußes: zwei Zeilen unter dem Text, spätestens auf seinem festen Platz. */
export function closingTop(d: Doc, o: Occasion, face: FontFace): number {
  const f = o.fields.find((x) => x.id === 'closing')!;
  const body = fieldLayer(d, o, 'body');
  const rows = body && layoutLayer(body, readyFace(body.fontId) ?? face, d.paper);
  const last = rows?.lines.findLast((l) => l.width > 0);
  return last ? Math.min(f.y, body!.transform.y + last.baseline + 2 * rows!.size) : f.y;
}
/** Der Gruß folgt dem Text, bis ihn jemand selbst verschiebt. */
export function settle(before: Doc, after: Doc, o: Occasion, face: FontFace): Doc {
  const now = fieldLayer(after, o, 'closing');
  if (!now) return after;
  const old = fieldLayer(before, o, 'closing');
  if (old && Math.abs(old.transform.y - closingTop(before, o, face)) > 0.3) return after;
  const y = closingTop(after, o, face);
  return { ...after, layers: after.layers.map((l) => (l === now ? { ...l, transform: { ...l.transform, y } } : l)) };
}
const put = (d: Doc, o: Occasion, f: OccasionField, text: string, look: Look): Doc => settle(d, write(d, o, f, text, look), o, look.face);
function write(d: Doc, o: Occasion, f: OccasionField, text: string, { face, pen }: Look): Doc {
  const old = fieldLayer(d, o, f.id);
  if (old) return { ...d, layers: text ? d.layers.map((l) => (l === old ? changeText(renamed(old, text), text) : l)) : d.layers.filter((l) => l !== old) };
  // Leerraum allein ergäbe keine Ebene; er zählt beim Tippen trotzdem.
  const [placed] = fillOccasion(o, { [f.id]: text.trim() || '·' }, face, d.paper, printerOffset());
  if (!text || !placed) return d;
  const made = { ...newLayer({ ...placed.content, text }, 'Text', placed.transform, pen), id: layerId(o, f.id) } as Text;
  return { ...d, layers: [...d.layers, renamed(made, text)] };
}
const step = (change: (d: Doc) => Doc, merge = ''): void => edit({ de: 'Text geändert', en: 'Edited text' }, change, merge);
export const setField = (o: Occasion, f: OccasionField, text: string, look: Look): void => step((d) => put(d, o, f, text, look), `anlass/${f.id}`);

/** Geschriebenes, das im neuen Anlass kein Feld hat, wartet hier auf den Rückweg. */
let spare: { doc: string; values: Record<string, string> } = { doc: '', values: {} };

const readAll = (d: Doc): Record<string, string> => Object.fromEntries(fieldLayers(d).map((l) => [parse(l.id)!.field, l.text]));
/** Anderer Anlass oder anderes Format: Was ein Feld desselben Namens hat, zieht mit um. */
export function switchTo(o: Occasion, look: Look): void {
  const { doc } = useEditor.getState();
  if (spare.doc !== doc.id) spare = { doc: doc.id, values: {} };
  const now = readAll(doc);
  const before = currentOccasion(doc, undefined);
  // Ein geleertes Feld soll leer bleiben, nicht mit Altem wiederkommen.
  const known = Object.entries(spare.values).filter(([id]) => !(before && fieldLayers(doc).length && before.fields.some((f) => f.id === id)));
  spare.values = { ...Object.fromEntries(known), ...now };
  edit({ de: 'Anlass gewechselt', en: 'Changed format' }, (d) => {
    const values: Record<string, string> = { ...(kindOf(o) === 'letter' && { date: letterDate(new Date(), settings.getState().writingLang) }), ...spare.values };
    const usual = layPaper(occasionPaper(o));
    // Ein fotografiertes Papier in dieser Größe bleibt, wo es liegt.
    const stays = onPlate(d) && Math.abs(d.paper.w - usual.w) < 4 && Math.abs(d.paper.h - usual.h) < 4;
    const blank: Doc = { ...d, paper: stays ? d.paper : usual, layers: d.layers.filter((l) => !parse(l.id)) };
    // Die Innenseite einer Karte ist erst der zweite Durchgang.
    const back = kindOf(o) === 'card' ? otherSide(o) : null;
    const filled = [...(back ? [back] : []), o].reduce((x, side) => side.fields.reduce((y, f) => put(y, side, f, values[f.id] ?? '', look), x), blank);
    return { ...filled, layers: filled.layers.map((l) => (back && parse(l.id)?.o === back.id ? { ...l, visible: false } : l)) };
  });
  go(OCCASION, { art: o.id }, true);
}
/** Zeigt die andere Seite der Karte. Beide bleiben im Projekt, gezeichnet wird die sichtbare. */
export function flip(o: Occasion): void {
  const to = otherSide(o);
  edit({ de: 'Karte gewendet', en: 'Turned the card over' }, (d) => ({ ...d, layers: d.layers.map((l) => (parse(l.id) ? { ...l, visible: parse(l.id)!.o === to.id } : l)) }));
  go(OCCASION, { art: to.id }, true);
}
export async function startOccasion(kind: Kind = 'letter'): Promise<void> {
  switchTo(formats(kind)[0]!, { face: await needFace(firstFont()), pen: DEFAULT_PEN });
  useEditor.setState({ past: [] });
}

/* --- Etiketten: eine Zeile je Etikett --- */

const number = (field: string): number => Number(field.replace('label-', ''));
export const firstLabel = (d: Doc): number => Math.min(...fieldLayers(d).map((l) => number(parse(l.id)!.field)).filter((n) => n > 0), 1e6) % 1e6 || 1;
/** Zeilen ab dem ersten beschrifteten Etikett. */
export function readLabels(d: Doc, start: number): { lines: string[]; start: number } {
  const used = fieldLayers(d).map((l) => ({ n: number(parse(l.id)!.field), text: l.text })).filter((x) => x.n > 0);
  if (!used.length) return { lines: [], start };
  const first = Math.min(start, ...used.map((u) => u.n));
  const last = Math.max(...used.map((u) => u.n));
  return { start: first, lines: Array.from({ length: last - first + 1 }, (_, i) => used.find((u) => u.n === first + i)?.text ?? '') };
}
export function setLabels(o: Occasion, lines: readonly string[], start: number, look: Look): void {
  step((d) => o.fields.reduce((x, f) => {
    const text = (lines[number(f.id) - start] ?? '').trim();
    return (fieldLayer(x, o, f.id)?.text ?? '') === text ? x : put(x, o, f, text, look);
  }, d), 'anlass/etiketten');
}

/* --- Was gestrichelt auf dem Blatt liegt und nicht gezeichnet wird --- */

export interface Marks {
  lines: Stroke[];
  boxes: Box[];
  /** Sichtfenster des Umschlags. */
  window: Box | null;
}
const at = (x: number, y: number, w: number, h: number): Box => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });
export function marksOf(o: Occasion, p: Pick<Paper, 'w' | 'h'>): Marks {
  const kind = kindOf(o);
  const stamp = at(p.w - 28, 8, 20, 24);
  if (kind === 'envelope') return { lines: [], boxes: [stamp], window: null };
  if (kind === 'postcard') {
    const to = o.fields.find((f) => f.id === 'to')!;
    return { lines: [[[to.x - 5, 10], [to.x - 5, p.h - 10]]], boxes: [stamp], window: null };
  }
  if (kind === 'labels') {
    const [a, b] = [o.fields[0]!, o.fields.at(-1)!];
    const pad = kindPad(o);
    const row = o.fields.find((f) => f.y > a.y)!.y - a.y;
    const xs = [...new Set(o.fields.map((f) => f.x - pad))];
    const ys = Array.from({ length: Math.round((b.y - a.y) / row) + 1 }, (_, i) => a.y - pad + i * row);
    return { lines: [], boxes: xs.flatMap((x) => ys.map((y) => at(x, y, a.w + 2 * pad, a.h + 2 * pad))), window: null };
  }
  const folds = o.folds.map((f): Stroke => (f.x !== undefined ? [[f.x, 0], [f.x, p.h]] : [[0, f.y!], [6, f.y!]]));
  if (o.id !== 'letter-din') return { lines: folds, boxes: [], window: null };
  return { lines: [...folds, [[0, p.h / 2], [8, p.h / 2]]], boxes: [], window: at(20, 45, 90, 45) };
}
/** Rand zwischen Etikett und Schrift, wie ihn `OCCASIONS` abzieht. */
const kindPad = (o: Occasion): number => (o.region === 'din' ? 5 : 3);
