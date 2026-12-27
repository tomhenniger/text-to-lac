import { create } from 'zustand';
import type { Doc } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { type Drawn, gesturing, useDrawings } from './drawings.ts';
import { report } from './notify.ts';
import type { Summary } from './summarize.ts';

const store = create<{ summary: Summary | null }>(() => ({ summary: null }));
/** Zahlen zum ganzen Blatt: Striche, Weg, Dauer, Stifte, Zeichenbereich. Folgen, sobald die Hand ruht. */
export const useSummary = (): Summary | null => store((s) => s.summary);

export function watchSummary(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: [Doc, ReadonlyMap<string, Drawn>] | null = null;
  const work = (): void => {
    if (gesturing()) {
      plan();
      return;
    }
    const [doc, drawn] = [useEditor.getState().doc, useDrawings.getState().byLayer];
    if (last?.[0] === doc && last[1] === drawn) return;
    last = [doc, drawn];
    if (!doc.layers.length) store.setState({ summary: null });
    else void import('./summarize.ts').then((m) => store.setState({ summary: m.summarize(doc, drawn) }), report);
  };
  const plan = (): void => {
    clearTimeout(timer);
    timer = setTimeout(work, 200);
  };
  plan();
  const a = useEditor.subscribe((s, old) => s.doc !== old.doc && plan());
  const b = useDrawings.subscribe(plan);
  return () => {
    clearTimeout(timer);
    a();
    b();
  };
}
