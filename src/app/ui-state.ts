import { create } from 'zustand';
import { SheetView } from '../ui/canvas/index.ts';

/** Die eine Zeichenfläche. Einfach und Pro benutzen dieselbe, darum gibt es beim Umschalten keinen Sprung. */
export const sheet = new SheetView();

/** Was über der Anwendung liegt. */
export const useOverlay = create<{ open: 'search' | 'shortcuts' | 'about' | 'projects' | null }>(() => ({ open: null }));
export const openOverlay = (open: 'search' | 'shortcuts' | 'about' | 'projects' | null): void => useOverlay.setState({ open });

/** Ebene, deren Name gerade in der Liste bearbeitet wird. */
export const useRenaming = create<{ id: string | null }>(() => ({ id: null }));

