import { createContext, type RefObject, type ReactNode, use, useLayoutEffect, useState } from 'react';
import { create } from 'zustand';
import type { Box, CanvasTool, Overlay } from '../ui/canvas/index.ts';
import type { IconName } from '../ui/icon.tsx';

export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Was eine Ansicht von der gemeinsamen Zeichenfläche will. Fehlt etwas, gelten Werkzeug und Einstellungen. */
export interface Stage {
  /** Platz, den Leisten und Spalten verdecken. */
  insets: Insets;
  fillWidth?: boolean;
  /** Festes Werkzeug statt des gewählten; `null` heißt nur ansehen. */
  tool?: CanvasTool | null;
  rulers?: boolean;
  guides?: boolean;
  /** Zeichenbereich der Maschine zeigen. */
  area?: boolean;
  overlays?: readonly Overlay[];
  /** Diese Ebenen nicht zeigen, weil die Ansicht sie selbst zeichnet. */
  hide?: readonly string[] | 'all';
  /** Auf dem Papier unter der Tinte, etwa das Foto. */
  under?: ReactNode;
  /** Über der Tinte, meist `Anchored`. */
  over?: ReactNode;
  onActivate?: (id: string) => void;
  /** Größerer Ausschnitt als das Blatt, etwa der ganze Zeichenbereich. */
  frame?: Box;
}

/** Was ein Ordner aus `src/features/` im Pro-Modus auf das Blatt legt, etwa ein Texteditor. Leer heißt: nichts Besonderes. */
export const useStageParts = create<Partial<Pick<Stage, 'tool' | 'overlays' | 'hide' | 'under' | 'over'>>>(() => ({}));
/** Ersetzt die Optionsleiste, solange etwas auf eine Antwort wartet, etwa die Pipette. */
export const useOptionsBar = create<{ bar: { icon: IconName; label: string; content: ReactNode } | null }>(() => ({ bar: null }));

export const useStageStore = create<{ stage: Stage | null }>(() => ({ stage: null }));

/** Falsch, sobald ein Bildschirm geht: Dann redet er bei der Zeichenfläche nicht mehr mit. */
export const LiveContext = createContext(true);

const same = (a: Stage | null, b: Stage): boolean => {
  if (!a) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Stage>;
  return [...keys].every((k) => a[k] === b[k] || (k === 'insets' && (['left', 'top', 'right', 'bottom'] as const).every((s) => a.insets[s] === b.insets[s])));
};

/** Bestellt die Zeichenfläche für diese Ansicht. `null`: Der Platz ist noch nicht vermessen. */
export function useStage(stage: Stage | null): void {
  const live = use(LiveContext);
  useLayoutEffect(() => {
    if (live && stage && !same(useStageStore.getState().stage, stage)) useStageStore.setState({ stage });
  });
}

/** Misst den freien Platz: Das Element liegt dort, wo das Blatt zu sehen sein soll. */
export function useFreeArea(ref: RefObject<HTMLElement | null>): Insets | null {
  const [insets, setInsets] = useState<Insets | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const screen = el.closest<HTMLElement>('.ui-screen')!;
    const measure = (): void => {
      // offsetLeft statt getBoundingClientRect: Ein laufender Umbau darf die Messung nicht verschieben.
      let [left, top] = [0, 0];
      for (let at: HTMLElement | null = el; at !== screen; at = at.offsetParent as HTMLElement | null) {
        if (!at) return;
        left += at.offsetLeft;
        top += at.offsetTop;
      }
      const next = { left, top, right: screen.clientWidth - left - el.offsetWidth, bottom: screen.clientHeight - top - el.offsetHeight };
      setInsets((old) => (old && (['left', 'top', 'right', 'bottom'] as const).every((k) => old[k] === next[k]) ? old : next));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    watch.observe(screen);
    measure();
    return () => watch.disconnect();
  }, [ref]);
  return insets;
}
