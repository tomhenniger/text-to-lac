import { create } from 'zustand';
import type { Ink } from '../engine/ink.ts';

/** Zwischenablage für „Stift kopieren“: Stift, Strichstärke, Zweitstrich, bei Text die Automatik, beim Ansichtenblatt der Stift der Maße. */
export const useInk = create<{ copied: Partial<Ink> | null }>(() => ({ copied: null }));
