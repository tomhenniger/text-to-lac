import { useSyncExternalStore } from 'react';
import type { HandFont } from '../../engine/types.ts';
import { changeFont, refresh } from '../../store/library.ts';
import { keepData } from '../../store/start.ts';
import { type Choice, createFont, step } from './session.ts';

type Change = (font: HandFont) => HandFont;
const QUIET = 300;
const RETRY = 3000;

/**
 * Speichert, während geschrieben wird: in einer kurzen Pause, nie mitten im Strich. Die Schrift entsteht erst mit der
 * ersten Änderung. Scheitert das Speichern, bleibt alles in der Schlange und wird wiederholt.
 */
export function createSaver(id: string | null, choice: Choice) {
  let font = id;
  let waiting: Change[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> = Promise.resolve();
  let failed = false;
  let first = true;
  const listeners = new Set<() => void>();
  const setFailed = (v: boolean): void => {
    if (failed === v) return;
    failed = v;
    listeners.forEach((f) => f());
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    running = running.then(async () => {
      if (!waiting.length) return;
      const now = waiting;
      waiting = [];
      try {
        if (!font) {
          font = (await createFont(choice)).id;
          step('schreiben', { font }, true);
        }
        await changeFont(font, (old) => now.reduce((f, change) => change(f), old), true);
        setFailed(false);
        if (first) void keepData().catch(() => undefined);
        first = false;
      } catch {
        waiting = [...now, ...waiting];
        setFailed(true);
        timer = setTimeout(() => void flush(), RETRY);
      }
    });
    return running;
  };
  const hidden = (): void => void (document.visibilityState === 'hidden' && flush());
  document.addEventListener('visibilitychange', hidden);
  return {
    push(change: Change): void {
      waiting.push(change);
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), QUIET);
    },
    fontId: () => font,
    useFailed: () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => failed),
    /** Schreibt den Rest und zeigt ihn überall. */
    async close(): Promise<void> {
      document.removeEventListener('visibilitychange', hidden);
      await flush();
      clearTimeout(timer);
      await refresh();
    },
  };
}
export type Saver = ReturnType<typeof createSaver>;
