import { create } from 'zustand';
import { EngineError } from '../engine/errors.ts';
import { newDoc, newPaper } from '../engine/papers.ts';
import type { Doc, Label, Layer } from '../engine/types.ts';
import { newId } from './ids.ts';
import { ChangedElsewhere, docStamp, loadDoc, saveDoc } from './library.ts';
import { settings } from './settings.ts';

const STEPS = 100;
const MERGE_MS = 1000;
const SAVE_MS = 600;

/** Ein Schritt im Verlauf: der Stand davor (`past`) oder danach (`future`), was geschah und wann. */
export interface Step {
  doc: Doc;
  label: Label;
  time: number;
}

interface Editor {
  doc: Doc;
  selection: string[];
  past: Step[];
  future: Step[];
  saving: 'saved' | 'pending' | 'failed';
  /** Wann zuletzt gespeichert wurde, seit das Dokument offen ist. */
  savedAt: number | null;
  /** Letzter Fehler beim Speichern, für die Statusleiste. */
  saveError: unknown;
  /** Zuletzt als eigenes Projekt abgezweigt, weil ein anderes Fenster dasselbe geändert hatte: der neue Name. */
  branched: string | null;
}

/** Name eines neuen Dokuments in der Sprache der Oberfläche. */
export const untitled = (): string => ({ de: 'Ohne Titel', en: 'Untitled' })[settings.getState().lang];

/** Papier, wie es am Ort üblich ist: US Letter in Nordamerika, sonst A4. */
export const usualPaper = (region = typeof navigator === 'undefined' ? '' : navigator.language): string => (/-(US|CA|MX|PH|CL|CO)$/i.test(region) ? 'Letter' : 'A4P');

export const useEditor = create<Editor>(() => ({ doc: newDoc(newId(), untitled(), newPaper(usualPaper())), selection: [], past: [], future: [], saving: 'saved', savedAt: null, saveError: null, branched: null }));

let lastMerge = { key: '', time: 0 };
let held = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let writing: Promise<void> = Promise.resolve();
/** Gespeicherte Fassung, auf der das offene Dokument beruht. */
let base: string | null = null;
/** Stand, der als Datei hinausging; er darf auch ungesichert ersetzt werden. */
let copied: Doc | null = null;

const existing = (doc: Doc, selection: string[]): string[] => selection.filter((id) => doc.layers.some((l) => l.id === id));

/** Solange eine Geste läuft (Regler, Ziehen auf dem Blatt), bleibt alles mit gleichem `merge` ein Schritt, auch nach einer Pause. */
export function holdStep(active: boolean): void {
  held = active;
  lastMerge = { key: '', time: 0 };
}

/**
 * Einziger Weg, das Dokument zu ändern. `label` steht im Verlauf. Änderungen mit gleichem `merge` kurz
 * hintereinander (Regler ziehen, tippen) werden ein Schritt.
 */
export function edit(label: Label, change: (doc: Doc) => Doc, merge = ''): void {
  const s = useEditor.getState();
  const doc = change(s.doc);
  if (doc === s.doc) return;
  const time = Date.now();
  const joined = merge !== '' && merge === lastMerge.key && (held || time - lastMerge.time < MERGE_MS) && s.past.length > 0 && !s.future.length;
  lastMerge = { key: merge, time };
  useEditor.setState({ doc, selection: existing(doc, s.selection), past: joined ? s.past : [...s.past, { doc: s.doc, label, time }].slice(-STEPS), future: [] });
  schedule();
}

export const editLayer = (id: string, label: Label, change: (layer: Layer) => Layer, merge = ''): void =>
  edit(label, (d) => ({ ...d, layers: d.layers.map((l) => (l.id === id && !l.locked ? change(l) : l)) }), merge && `${id}/${merge}`);

export function undo(): void {
  const { past, future, doc, selection } = useEditor.getState();
  const step = past[past.length - 1];
  if (!step) return;
  lastMerge = { key: '', time: 0 };
  useEditor.setState({ doc: step.doc, past: past.slice(0, -1), future: [{ ...step, doc }, ...future], selection: existing(step.doc, selection) });
  schedule();
}

export function redo(): void {
  const { past, future, doc, selection } = useEditor.getState();
  const step = future[0];
  if (!step) return;
  lastMerge = { key: '', time: 0 };
  useEditor.setState({ doc: step.doc, past: [...past, { ...step, doc }], future: future.slice(1), selection: existing(step.doc, selection) });
  schedule();
}

/** Nimmt den letzten Schritt zurück, als hätte es ihn nie gegeben: abgebrochene Geste. */
export function dropStep(): void {
  const { past } = useEditor.getState();
  undo();
  if (past.length) useEditor.setState((s) => ({ future: s.future.slice(1) }));
}

/** Springt im Verlauf: -2 nimmt zwei Schritte zurück, 1 stellt einen wieder her. */
export function travel(steps: number): void {
  for (let i = 0; i < Math.abs(steps); i++) (steps < 0 ? undo : redo)();
}

export const select = (selection: string[]): void => useEditor.setState((s) => ({ selection: existing(s.doc, selection) }));

/** Merkt sich, dass dieser Stand als Datei gesichert ist. */
export const markCopied = (doc: Doc): void => void (copied = doc);

/** Speichert, bis nichts mehr aussteht: Während des Wartens kann noch eine Änderung kommen. */
async function settle(): Promise<void> {
  do await flush();
  while (useEditor.getState().saving === 'pending');
}

/** Öffnet ein anderes Dokument; das bisherige wird vorher gespeichert. Geht das nicht, bleibt es offen. */
export async function openDoc(doc: Doc, wanted: () => boolean = () => true): Promise<void> {
  const stamp = await docStamp(doc.id).catch(() => null);
  await settle();
  if (!wanted()) return;
  const now = useEditor.getState();
  if (now.saving === 'failed' && now.doc !== copied && now.doc.layers.length)
    throw new EngineError('unsaved', { de: 'Dein Blatt lässt sich gerade nicht speichern. Sichere es erst als Datei, sonst wäre es weg.', en: 'Your sheet cannot be saved right now. Save it as a file first, or it would be lost.' });
  show(doc, stamp);
}
function show(doc: Doc, stamp: string | null): void {
  base = stamp;
  lastMerge = { key: '', time: 0 };
  useEditor.setState({ doc, selection: [], past: [], future: [], saving: 'saved', savedAt: null, saveError: null, branched: null });
}

/** Holt den Stand eines anderen Fensters, solange hier nichts Ungesichertes liegt. */
export async function catchUp(): Promise<void> {
  const { doc, saving } = useEditor.getState();
  if (saving !== 'saved' || base === null) return;
  const stamp = await docStamp(doc.id);
  if (stamp === null || stamp === base) return;
  const next = await loadDoc(doc.id);
  if (next && useEditor.getState().doc === doc) show(next, stamp);
}

function schedule(): void {
  useEditor.setState({ saving: 'pending' });
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), SAVE_MS);
}

/** Speichert sofort, auch beim Verlassen der Seite. Ein Fehler steht danach in `saveError`. */
export function flush(): Promise<void> {
  clearTimeout(timer);
  // Nacheinander, damit ein langsamer alter Stand nie nach dem neuen ankommt.
  writing = writing.then(persist).catch((saveError: unknown) => useEditor.setState({ saving: 'failed', saveError }));
  return writing;
}

async function persist(): Promise<void> {
  const { doc, saving } = useEditor.getState();
  if (saving === 'saved') return;
  let kept = doc;
  try {
    sending = doc;
    base = await saveDoc(doc, base);
  } catch (e) {
    if (!(e instanceof ChangedElsewhere)) throw e;
    kept = copyOf(doc);
    base = await saveDoc(kept, null);
    branch(doc, kept);
  }
  if (left) {
    // Die Seite kam aus dem Zwischenspeicher zurück.
    left = false;
    localStorage.removeItem(rest);
  }
  if (useEditor.getState().doc === kept) useEditor.setState({ saving: 'saved', savedAt: Date.now(), saveError: null });
}

const copyOf = (doc: Doc): Doc => ({ ...doc, id: newId(), name: `${doc.name} (2)` });

const REST = 'handschrift-rest:';
const rest = REST + newId();
let left = false;
/** Zuletzt an die Ablage übergebener Stand. Ob er beim Schließen noch ankam, zeigt sich erst beim nächsten Start. */
let sending: Doc | null = null;
/**
 * Die Seite geht zu, und IndexedDB wird nicht mehr fertig (in Chromium und WebKit nachgemessen). `localStorage` schreibt sofort;
 * `bringBack` trägt den Rest beim nächsten Start ein. Sehr große Blätter passen nicht hinein, dort bleibt der Stand von eben.
 */
export function leave(): void {
  const { doc, saving } = useEditor.getState();
  if (saving === 'saved') return;
  try {
    localStorage.setItem(rest, JSON.stringify({ doc, base, sent: sending?.id === doc.id && sending !== doc ? sending : null } satisfies Rest));
    left = true;
  } catch {
    // Voll oder gesperrt
  }
}
interface Rest {
  doc: Doc;
  base: string | null;
  sent: Doc | null;
}
export async function bringBack(): Promise<void> {
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage).filter((k) => k.startsWith(REST));
  } catch {
    // Gesperrt
  }
  for (const key of keys) {
    let left: Rest;
    try {
      left = JSON.parse(localStorage.getItem(key)!) as Rest;
      if (typeof left.doc.id !== 'string') throw new Error();
    } catch {
      localStorage.removeItem(key);
      continue;
    }
    const { doc, sent } = left;
    try {
      const there = JSON.stringify(await loadDoc(doc.id));
      // Kam der Stand davor noch an, beruht der Rest auf ihm und nicht auf einem fremden Fenster.
      const from = sent && there === JSON.stringify(sent) ? await docStamp(doc.id) : left.base;
      if (there !== JSON.stringify(doc))
        await saveDoc(doc, from).catch((e: unknown) => {
          if (e instanceof ChangedElsewhere) return saveDoc(copyOf(doc), null);
          throw e;
        });
      localStorage.removeItem(key);
    } catch {
      // Speicher voll: Der Start geht trotzdem weiter, der Rest bleibt für das nächste Mal liegen.
    }
  }
}

/** Führt die Arbeit unter eigener Kennung weiter, auch im Verlauf; sonst zielte Rückgängig wieder auf das fremde Projekt. */
function branch(from: Doc, to: Doc): void {
  const moved = (d: Doc): Doc => (d === from ? to : { ...d, id: to.id, name: d.name === from.name ? to.name : d.name });
  const steps = (l: Step[]): Step[] => l.map((s) => ({ ...s, doc: moved(s.doc) }));
  useEditor.setState((s) => ({ doc: moved(s.doc), past: steps(s.past), future: steps(s.future), branched: to.name }));
}
