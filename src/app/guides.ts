import { create } from 'zustand';
import { getMeta, setMeta } from '../store/db.ts';
import { useEditor } from '../store/editor.ts';
import type { Guides } from '../ui/canvas/index.ts';
import { report } from './notify.ts';

/** Hilfslinien gehören zum Blatt, aber nicht in die Projektdatei: Sie liegen je Dokument daneben. */
const NONE: Guides = { x: [], y: [] };
export const useGuides = create<{ guides: Guides }>(() => ({ guides: NONE }));

const key = (id: string): string => `guides:${id}`;
const numbers = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isFinite(n)).slice(0, 200) : []);

async function load(id: string): Promise<void> {
  const saved = (await getMeta(key(id))) as Partial<Guides> | null | undefined;
  if (useEditor.getState().doc.id === id) useGuides.setState({ guides: { x: numbers(saved?.x), y: numbers(saved?.y) } });
}
export function setGuides(guides: Guides, save = true): void {
  useGuides.setState({ guides });
  if (save) void setMeta(key(useEditor.getState().doc.id), guides).catch(report);
}

export function watchGuides(): () => void {
  const fetch = (id: string): void => void load(id).catch(report);
  fetch(useEditor.getState().doc.id);
  return useEditor.subscribe((s, old) => {
    if (s.doc.id === old.doc.id) return;
    useGuides.setState({ guides: NONE });
    fetch(s.doc.id);
  });
}
