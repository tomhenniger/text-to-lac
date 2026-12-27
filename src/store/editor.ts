import { create } from 'zustand';
import { newDoc, newPaper } from '../engine/papers.ts';
import type { Doc, Label, Layer } from '../engine/types.ts';
import { newId } from './ids.ts';
import { saveDoc } from './library.ts';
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
}

/** Name eines neuen Dokuments in der Sprache der Oberfläche. */
export const untitled = (): string => ({ de: 'Ohne Titel', en: 'Untitled' })[settings.getState().lang];

/** Papier, wie es am Ort üblich ist: US Letter in Nordamerika, sonst A4. */
export const usualPaper = (region = typeof navigator === 'undefined' ? '' : navigator.language): string => (/-(US|CA|MX|PH|CL|CO)$/i.test(region) ? 'Letter' : 'A4P');

export const useEditor = create<Editor>(() => ({ doc: newDoc(newId(), untitled(), newPaper(usualPaper())), selection: [], past: [], future: [], saving: 'saved', savedAt: null, saveError: null }));

let lastMerge = { key: '', time: 0 };
let held = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let writing: Promise<void> = Promise.resolve();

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

/** Öffnet ein anderes Dokument; das bisherige wird vorher gespeichert. */
export async function openDoc(doc: Doc): Promise<void> {
  await flush();
  lastMerge = { key: '', time: 0 };
  useEditor.setState({ doc, selection: [], past: [], future: [], saving: 'saved', savedAt: null, saveError: null });
}

function schedule(): void {
  useEditor.setState({ saving: 'pending' });
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), SAVE_MS);
}

/** Speichert sofort, auch beim Verlassen der Seite. Ein Fehler steht danach in `saveError`. */
export function flush(): Promise<void> {
  clearTimeout(timer);
  if (useEditor.getState().saving === 'saved') return writing;
  const { doc } = useEditor.getState();
  // Nacheinander, damit ein langsamer alter Stand nie nach dem neuen ankommt.
  writing = writing.then(() => saveDoc(doc)).then(
    () => {
      if (useEditor.getState().doc === doc) useEditor.setState({ saving: 'saved', savedAt: Date.now(), saveError: null });
    },
    (saveError: unknown) => useEditor.setState({ saving: 'failed', saveError }),
  );
  return writing;
}
