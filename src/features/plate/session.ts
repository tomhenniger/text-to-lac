import { create } from 'zustand';
import { newLayer } from '../../app/layers.ts';
import { DEFAULT_FONT_ID } from '../../engine/font/builtin.ts';
import { newPaper } from '../../engine/papers.ts';
import { paperFrom, type PlateReading, type PlateSheet, plateUnderlay, sheetCorners } from '../../engine/plate/index.ts';
import type { Doc, Layer, Paper } from '../../engine/types.ts';
import { getMeta, setMeta } from '../../store/db.ts';
import { edit, editLayer, useEditor } from '../../store/editor.ts';
import { loadFont } from '../../store/fonts.ts';
import { addAsset } from '../../store/library.ts';
import { printerOffset } from '../../store/printers.ts';
import { tasks } from '../../workers/client.ts';
import type { Quad } from '../../ui/parts.tsx';
import { carry, fitting, follow, inOrder, onSheet, sized, textOn } from './reading.ts';

/** Was ein Foto der Platte ergeben hat und welche Textebene zu welchem Papier gehört. */
export interface Plate {
  imageId: string;
  reading: PlateReading;
  /** Foto nur vom Blatt: Wo es auf der Matte liegt, weiß es nicht. */
  loose: boolean;
  /** `<Blatt>` oder `<Blatt>:<Platz>` → Ebene. */
  texts: Readonly<Record<string, string>>;
}
interface Session {
  docId: string;
  /** Je Unterlage, damit Widerrufen auch hier das vorige Foto zurückbringt. */
  plates: Readonly<Record<string, Plate>>;
}
const useSession = create<Session>(() => ({ docId: '', plates: {} }));
const name = (doc: string): string => `platte:${doc}`;
const MOST = 6;

export async function loadPlates(): Promise<void> {
  const { id } = useEditor.getState().doc;
  if (useSession.getState().docId === id) return;
  const plates = ((await getMeta(name(id))) ?? {}) as Session['plates'];
  if (useEditor.getState().doc.id === id) useSession.setState({ docId: id, plates });
}
async function keep(underlay: string, plate: Plate): Promise<void> {
  const { docId, plates } = useSession.getState();
  const next = Object.fromEntries([...Object.entries(plates).filter(([k]) => k !== underlay), [underlay, plate] as const].slice(-MOST));
  useSession.setState({ plates: next });
  await setMeta(name(docId), next);
}
const currentId = (doc: Doc = useEditor.getState().doc): string => doc.underlay?.imageId ?? '';
export function usePlate(): Plate | null {
  const id = useEditor((s) => s.doc.underlay?.imageId ?? '');
  const docId = useEditor((s) => s.doc.id);
  return useSession((s) => (s.docId === docId ? (s.plates[id] ?? null) : null));
}
const current = (): Plate => useSession.getState().plates[currentId()]!;

const layersOf = (plate: Plate | undefined, i: number): string[] => Object.entries(plate?.texts ?? {}).flatMap(([k, id]) => (Number(k.split(':')[0]) === i ? [id] : []));

/** Legt das Foto unter den Entwurf. Ein leeres Dokument richtet sich nach dem Foto, sonst rückt das passende Blatt an seine Stelle. */
export async function takePlate(imageId: string, found: PlateReading, loose = false): Promise<void> {
  const reading = { ...found, sheets: found.sheets.map(inOrder) };
  const { lens, sheets } = reading;
  const png = await tasks.run('plateImage', { imageId, lens: lens! });
  const under = await addAsset('image', 'platte.png', 'image/png', png.buffer);
  const { doc } = useEditor.getState();
  const old = useSession.getState().plates[currentId(doc)];
  const now = old ? follow(old.reading.sheets, sheets) : [];
  const known = new Set(Object.values(old?.texts ?? {}));
  const texts: Record<string, string> = {};
  for (const [k, id] of Object.entries(old?.texts ?? {})) {
    const [i, place] = k.split(':');
    const to = now[Number(i)];
    if (to != null) texts[place === undefined ? `${to}` : `${to}:${place}`] = id;
  }
  const own = doc.layers.some((l) => !known.has(l.id));
  const main = old ? old.reading.sheets.findIndex((s) => onSheet(doc.paper, s.pose)) : -1;
  let paper: Paper = doc.paper;
  if (!loose) {
    const to = main >= 0 ? now[main] : own ? fitting(sheets, doc.paper) : sheets.length === 1 && !sheets[0]!.doubts.length ? 0 : null;
    if (to != null) paper = paperFrom(sheets[to]!, doc.paper);
    else if (!own) paper = newPaper('none');
  }
  edit({ de: 'Foto der Platte übernommen', en: 'Used plate photo' }, (d) => ({
    ...d,
    paper,
    underlay: { ...plateUnderlay(under, loose ? { ...paper, matX: 0, matY: 0, rotation: 0 } : paper), opacity: 1 },
    layers: d.layers.map((l) => {
      const i = old?.reading.sheets.findIndex((_, n) => layersOf(old, n).includes(l.id)) ?? -1;
      const to = now[i];
      return to == null ? l : { ...l, transform: carry(carry(l.transform, d.paper, old!.reading.sheets[i]!.pose), sheets[to]!.pose, paper) };
    }),
  }));
  await keep(under, { imageId, reading, loose, texts });
}

/** Ersetzt ein Blatt; was darauf steht, wandert mit. */
async function changeSheet(i: number, next: PlateSheet | null): Promise<void> {
  const plate = current();
  const { sheets } = plate.reading;
  const was = sheets[i]!;
  if (next) {
    const mine = layersOf(plate, i);
    edit({ de: 'Papier nachgezogen', en: 'Adjusted sheet' }, (d) => {
      const paper = onSheet(d.paper, was.pose) ? paperFrom(next, d.paper) : d.paper;
      return {
        ...d,
        paper,
        underlay: d.underlay && { ...plateUnderlay(d.underlay.imageId, paper), opacity: d.underlay.opacity },
        layers: d.layers.map((l) => ({ ...l, transform: mine.includes(l.id) ? carry(carry(l.transform, d.paper, was.pose), next.pose, paper) : l.transform })),
      };
    });
  }
  // Nach dem Entfernen rücken die Nummern der folgenden Blätter auf.
  const texts = next ? plate.texts : Object.fromEntries(Object.entries(plate.texts).flatMap(([k, id]) => {
    const [n, place] = k.split(':');
    const at = Number(n);
    return at === i ? [] : [[[at > i ? at - 1 : at, ...(place === undefined ? [] : [place])].join(':'), id]];
  }));
  await keep(currentId(), { ...plate, texts, reading: { ...plate.reading, sheets: next ? sheets.with(i, next) : sheets.toSpliced(i, 1) } });
}
/** Ecken eines Blatts im Foto (0..1), wie von Hand gezogen. Findet sich der Rand auch damit nicht, gilt die Hand. */
export async function dragSheet(i: number, corners: Quad): Promise<void> {
  const { imageId, reading } = current();
  const read = async (snap: boolean): Promise<PlateSheet> => inOrder(await tasks.run('plateSheet', { imageId, lens: reading.lens!, corners, snap }));
  const found = await read(true);
  const next = found.doubts.length ? await read(false) : found;
  if (i < reading.sheets.length) return changeSheet(i, next);
  // Ein Papier, das die Erkennung übersehen hat, etwa ein dunkles auf der dunklen Matte.
  const plate = current();
  await keep(currentId(), { ...plate, reading: { ...plate.reading, sheets: [...plate.reading.sheets, next] } });
}
export async function sizeSheet(i: number, w: number, h: number): Promise<void> {
  const { reading } = current();
  const sheet = reading.sheets[i]!;
  await dragSheet(i, sheetCorners(reading.lens!, { ...sheet, corners: sized(sheet, w, h) }));
}
export async function turnSheet(i: number): Promise<void> {
  const { imageId, reading } = current();
  await changeSheet(i, inOrder(await tasks.run('turnSheet', { imageId, lens: reading.lens!, sheet: reading.sheets[i]!, quarter: 1 })));
}
export const dropSheet = (i: number): Promise<void> => changeSheet(i, null);

/** Der Entwurf gehört auf dieses Blatt: Das Dokument übernimmt seine Lage. */
export function moveOnto(i: number): void {
  const plate = current();
  const next = plate.reading.sheets[i]!;
  const mine = new Set(Object.values(plate.texts));
  edit({ de: 'Entwurf auf das Papier gelegt', en: 'Placed design on the sheet' }, (d) => {
    const paper = paperFrom(next, d.paper);
    return { ...d, paper, underlay: d.underlay && { ...plateUnderlay(d.underlay.imageId, paper), opacity: d.underlay.opacity }, layers: d.layers.map((l) => (mine.has(l.id) ? { ...l, transform: carry(l.transform, d.paper, paper) } : l)) };
  });
}

let making: { key: string; text: string } | null = null;
/** Schreibt auf ein Blatt oder in einen Platz. Die Ebene entsteht mit dem ersten Zeichen. */
export async function writeOn(key: string, title: string, text: string): Promise<void> {
  const layer = layerFor(current(), key, useEditor.getState().doc.layers);
  if (layer) {
    editLayer(layer.id, { de: 'Text geändert', en: 'Edited text' }, (l) => ({ ...l, text }) as Layer, 'text');
    return;
  }
  if (making?.key === key) {
    making.text = text;
    return;
  }
  making = { key, text };
  try {
    const last = useEditor.getState().doc.layers.findLast((l) => l.type === 'text');
    const face = (await loadFont(last?.type === 'text' ? last.fontId : DEFAULT_FONT_ID)) ?? (await loadFont(DEFAULT_FONT_ID))!;
    const plate = current();
    const [i, place] = key.split(':');
    const sheet = plate.reading.sheets[Number(i)]!;
    const { content, transform } = textOn(sheet, place === undefined ? null : sheet.places[Number(place)]!, making.text, face, useEditor.getState().doc.paper, printerOffset());
    const added = newLayer(content, title, transform, last?.pen);
    edit({ de: 'Text geschrieben', en: 'Wrote text' }, (d) => ({ ...d, layers: [...d.layers, added] }), 'text');
    await keep(currentId(), { ...plate, texts: { ...plate.texts, [key]: added.id } });
  } finally {
    making = null;
  }
}
export const layerFor = (plate: Plate, key: string, layers: readonly Layer[]): (Layer & { type: 'text' }) | null => (layers.find((l) => l.id === plate.texts[key] && l.type === 'text') as (Layer & { type: 'text' }) | undefined) ?? null;
