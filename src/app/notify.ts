import { create } from 'zustand';
import { EngineError } from '../engine/errors.ts';
import type { Label } from '../engine/types.ts';

export interface Notice {
  tone: 'error' | 'warning' | 'info';
  title: Label;
  text?: Label;
  actions?: readonly { label: Label; run: () => void }[];
  /** So lange steht ein Hinweis. Mit Knopf bleibt er sonst, bis ihn jemand schließt. */
  seconds?: number;
}
/** Meldungen ohne eigenen Ort: abgewiesene Datei, übernommene Daten. Alles andere steht dort, wo es passiert. */
export const useNotice = create<{ notice: Notice | null; id: number }>(() => ({ notice: null, id: 0 }));
export const notify = (notice: Notice | null): void => useNotice.setState((s) => ({ notice, id: s.id + 1 }));

const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';
const UNEXPECTED: Label = { de: 'Dabei ist etwas schiefgegangen.', en: 'Something went wrong.' };
export const errorLabel = (e: unknown): Label => (e instanceof EngineError ? e.label : UNEXPECTED);

/** Meldet einen Fehler. Abgebrochenes ist keiner. */
export function report(e: unknown): void {
  if (isAbort(e)) return;
  if (!(e instanceof EngineError)) console.error(e);
  // Wer hier nicht weiterkommt, braucht den Ausweg gleich daneben.
  const rescue = e instanceof EngineError && e.code === 'unsaved' && { actions: [{ label: { de: 'Als Datei sichern', en: 'Save as a file' }, run: () => void import('./files.ts').then((m) => m.saveCopy()).catch(report) }] };
  notify({ tone: 'error', title: errorLabel(e), ...rescue });
}
