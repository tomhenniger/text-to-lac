import { EngineError } from '../engine/errors.ts';
import { newDoc, newPaper } from '../engine/papers.ts';
import type { Point } from '../engine/types.ts';
import { flush, markCopied, openDoc, untitled, useEditor } from '../store/editor.ts';
import { fileName } from '../store/files.ts';
import { newId } from '../store/ids.ts';
import { exportProject, importFile, loadDoc } from '../store/library.ts';
import type { FileHandler } from './feature.ts';
import { FEATURES } from './features.ts';
import type * as inserts from './insert.ts';
import { notify, report } from './notify.ts';
import { showSheet } from './route.ts';

type Insert = typeof inserts;

/** Dateien hinein und heraus: Öffnen, Ziehen, Einsetzen, Sichern. */

const lazy = (open: (m: Insert) => (file: File, at: Point | null) => Promise<void>): FileHandler['open'] => async (file, at) => open(await import('./insert.ts'))(file, at as Point | null);
const CORE: readonly FileHandler[] = [
  { extensions: ['handschrift', 'json'], open: openProject, order: 100 },
  { extensions: ['svg'], open: lazy((m) => m.insertSvg), order: 100 },
  { extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif'], open: lazy((m) => m.insertImage), order: 100 },
  { extensions: ['ttf', 'otf'], open: lazy((m) => m.addFont), order: 100 },
  { extensions: ['stl', 'obj', '3mf'], open: lazy((m) => m.insertModel), order: 100 },
  { extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'], open: lazy((m) => m.insertAudio), order: 100 },
];
// Erst beim Gebrauch zusammengestellt: Die Ordner dürfen ihrerseits von hier importieren.
export const handlers = (): FileHandler[] => [...FEATURES.flatMap((f) => f.files ?? []), ...CORE].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const extension = (name: string): string => /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
export const handlerFor = (name: string, type = ''): FileHandler | undefined => handlers().find((h) => h.extensions.includes(extension(name))) ?? handlers().find((h) => h.extensions.includes(type.replace(/^image\//, '').replace('svg+xml', 'svg')));

/** Übernimmt Dateien der Reihe nach. Was sich nicht lesen lässt, hält die anderen nicht auf. */
export async function openFiles(files: Iterable<File>, at: Point | null = null): Promise<void> {
  for (const file of files) {
    try {
      const handler = handlerFor(file.name, file.type);
      if (!handler) throw new EngineError('file-unknown', { de: `Mit „${file.name}“ kann Handschrift nichts anfangen. Es gehen Projekte, Bilder, SVG, Schriften, 3D-Modelle und Tonaufnahmen.`, en: `Handschrift cannot use “${file.name}”. It takes projects, images, SVG, fonts, 3D models and audio.` });
      await handler.open(file, at);
    } catch (e) {
      report(e);
    }
  }
}

async function openProject(file: File): Promise<void> {
  const { kind, docs, fonts } = await importFile(file);
  if (kind === 'project' && docs[0]) {
    await openDoc(docs[0]);
    showSheet();
    return;
  }
  const names = fonts.map((f) => f.name).join(', ');
  if (kind === 'font') notify({ tone: 'info', title: { de: `Schrift „${names}“ ist da.`, en: `Style “${names}” is ready.` } });
  else notify({ tone: 'info', title: { de: `Sicherung übernommen: ${docs.length} Projekte, ${fonts.length} Schriften.`, en: `Backup restored: ${docs.length} projects, ${fonts.length} styles.` } });
}

/** Solange eine Ansicht selbst Dateien annimmt (Blätter, Foto der Platte), gehen fallen gelassene an sie statt ans Dokument. */
export const dropTarget: { take: ((files: File[]) => void) | null } = { take: null };

/** Dateiauswahl des Systems. */
export function pickFiles(extensions: readonly string[] = handlers().flatMap((h) => h.extensions), many = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = many;
    input.accept = extensions.map((x) => `.${x}`).join(',');
    input.style.display = 'none';
    // Safari vergisst ein Feld, das nicht in der Seite hängt.
    document.body.append(input);
    const done = (files: File[]): void => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    input.click();
  });
}

export function download(data: Blob, name: string): void {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  Object.assign(a, { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Papier, wie es am Ort üblich ist: US Letter in Nordamerika, sonst A4. */
export const usualPaper = (region = typeof navigator === 'undefined' ? '' : navigator.language): string => (/-(US|CA|MX|PH|CL|CO)$/i.test(region) ? 'Letter' : 'A4P');

export const newDocument = (name = untitled(), preset = usualPaper()): Promise<void> => openDoc(newDoc(newId(), name, newPaper(preset)));

export async function openSaved(id: string): Promise<void> {
  if (useEditor.getState().doc.id === id) return;
  const doc = await loadDoc(id);
  if (!doc) throw new EngineError('doc-missing', { de: 'Dieses Projekt gibt es nicht mehr.', en: 'This project no longer exists.' });
  await openDoc(doc);
}

/** Das offene Projekt als Datei, mit allen Bildern und Schriften. */
export async function saveCopy(): Promise<void> {
  const { doc } = useEditor.getState();
  await flush();
  download(await exportProject(doc), fileName(doc.name, 'handschrift'));
  markCopied(doc);
}
