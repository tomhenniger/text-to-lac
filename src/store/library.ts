import { create } from 'zustand';
import { EngineError } from '../engine/errors.ts';
import type { Doc, HandFont } from '../engine/types.ts';
import { type Asset, type AssetKind, available, ids, read, readAll, remove, update, write } from './db.ts';
import { backupFile, type Bundle, MAX_ASSET_BYTES, outlineFontId, projectFile, references } from './files.ts';
import { loadFont } from './fonts.ts';
import { contentId, now } from './ids.ts';
import { tasks } from '../workers/client.ts';

export interface DocInfo {
  id: string;
  name: string;
  updatedAt: string;
}
interface Library {
  fonts: HandFont[];
  docs: DocInfo[];
}

/** Eigene Schriften und Projekte, wie sie gespeichert sind. */
export const useLibrary = create<Library>(() => ({ fonts: [], docs: [] }));

/** Andere Fenster erfahren, dass sich Schriften geändert haben. */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('handschrift-schriften');
channel?.addEventListener('message', () => void refresh());
if (channel && 'unref' in channel) (channel as unknown as { unref(): void }).unref();

const byName = <T extends { name: string }>(a: T, b: T): number => a.name.localeCompare(b.name, 'de');

export async function refresh(): Promise<void> {
  const [fonts, docs] = await Promise.all([readAll('fonts'), readAll('docs')]);
  useLibrary.setState({ fonts: fonts.sort(byName), docs: docs.map((d) => ({ id: d.id, name: d.doc.name, updatedAt: d.updatedAt })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
}

const changed = async (): Promise<void> => {
  channel?.postMessage(null);
  await refresh();
};

export async function addFont(font: HandFont): Promise<void> {
  await write({ fonts: [font] });
  await changed();
}

/** Ändert den gespeicherten Stand, nicht eine womöglich veraltete Kopie. `quiet` liest die Übersicht nicht neu, solange jemand schreibt. */
export async function changeFont(id: string, change: (font: HandFont) => HandFont, quiet = false): Promise<HandFont> {
  const next = await update('fonts', id, (old) => {
    if (!old) throw new EngineError('font-missing', { de: 'Diese Schrift wurde inzwischen gelöscht.', en: 'This font has been deleted in the meantime.' });
    return { ...change(old), id, updatedAt: now() };
  });
  if (quiet) channel?.postMessage(null);
  else await changed();
  return next;
}

export async function deleteFont(id: string): Promise<void> {
  await remove('fonts', [id]);
  await changed();
}

/** Fassung, die gerade gespeichert ist; null = gibt es nicht. */
export const docStamp = async (id: string): Promise<string | null> => (await read('docs', id))?.updatedAt ?? null;
export const loadDoc = async (id: string): Promise<Doc | null> => (await read('docs', id))?.doc ?? null;
/** Ein anderes Fenster hat dieses Projekt inzwischen geändert. */
export class ChangedElsewhere extends Error {}
/** Speichert und liefert die neue Fassung. `base` ist die Fassung, auf der `doc` beruht; liegt inzwischen eine andere da, wird nichts überschrieben. */
export async function saveDoc(doc: Doc, base?: string | null): Promise<string> {
  const { updatedAt } = await update('docs', doc.id, (old) => {
    if (base !== undefined && old && old.updatedAt !== base) throw new ChangedElsewhere();
    return { id: doc.id, updatedAt: now(), doc };
  });
  useLibrary.setState((s) => ({ docs: [{ id: doc.id, name: doc.name, updatedAt }, ...s.docs.filter((d) => d.id !== doc.id)] }));
  return updatedAt;
}
export async function deleteDoc(id: string): Promise<void> {
  await remove('docs', [id]);
  await refresh();
}

const tooLarge = (): EngineError => new EngineError('file-too-large', { de: 'Die Datei ist größer als 60 MB.', en: 'The file is larger than 60 MB.' });
/** Legt eine Datei ab und liefert ihre Kennung. */
export async function addAsset(kind: AssetKind, name: string, mime: string, data: ArrayBuffer): Promise<string> {
  if (data.byteLength > MAX_ASSET_BYTES) throw tooLarge();
  const id = await contentId(data);
  await write({ assets: [{ id, kind, name: name.slice(0, 300), mime: mime.slice(0, 100), data }] });
  return id;
}

/** Prüft eine TTF/OTF, legt sie ab und liefert ihre `fontId`. */
export async function addOutlineFont(file: File): Promise<string> {
  if (file.size > MAX_ASSET_BYTES) throw tooLarge();
  const data = await file.arrayBuffer();
  await tasks.run('checkFont', { data, name: file.name });
  return outlineFontId(await addAsset('font', file.name, file.type, data));
}

/** Übernimmt eine Datei. Vorhandenes bleibt, Gleichnamiges kommt daneben. */
export async function importFile(file: Blob): Promise<Bundle> {
  const [fonts, docs, { readFile, resolveConflicts }] = await Promise.all([readAll('fonts'), ids('docs'), import('./read-file.ts')]);
  // Die Tests laufen ohne Worker.
  const read = typeof Worker === 'undefined' ? readFile(file, loadFont) : tasks.run('readFile', { file });
  const b = resolveConflicts(await read, fonts, new Set(docs));
  await store(b);
  return b;
}

export async function store(b: Pick<Bundle, 'fonts' | 'docs' | 'assets'>): Promise<void> {
  const updatedAt = now();
  await write({ fonts: b.fonts, assets: b.assets, docs: b.docs.map((doc) => ({ id: doc.id, updatedAt, doc })) });
  await changed();
}

export async function exportProject(doc: Doc): Promise<Blob> {
  const used = references(doc);
  // Ohne Ablage (privates Fenster) gibt es keine eigenen Schriften und Bilder. Der Rest muss trotzdem hinaus, es ist der einzige Ausweg.
  if (!(await available())) return projectFile(doc, [], []);
  const pick = async (id: string): Promise<Asset[]> => {
    const a = await read('assets', id);
    return a ? [a] : [];
  };
  const fonts = (await readAll('fonts')).filter((f) => used.fonts.has(f.id));
  return projectFile(doc, fonts, (await Promise.all([...used.assets].map(pick))).flat());
}

/** Alles in einer Datei. */
export async function exportAll(): Promise<Blob> {
  const [docs, fonts, assets] = await Promise.all([readAll('docs'), readAll('fonts'), readAll('assets')]);
  return backupFile(docs.map((d) => d.doc), fonts, assets);
}

/** Löscht Dateien, auf die kein Projekt mehr verweist. `keep` schützt, was gerade offen und noch ungespeichert ist. */
export async function dropUnusedAssets(keep: readonly Doc[]): Promise<number> {
  const used = new Set([...(await readAll('docs')).map((d) => d.doc), ...keep].flatMap((d) => [...references(d).assets]));
  const unused = (await ids('assets')).filter((id) => !used.has(id));
  await remove('assets', unused);
  return unused.length;
}
