import { useCallback, useEffect, useRef, useState } from 'react';
import type { Edit } from '../../engine/align/align.ts';
import { START_FONTS, type AlignResult } from '../../engine/align/types.ts';
import { EngineError } from '../../engine/errors.ts';
import type { HandFont, Label } from '../../engine/types.ts';
import { errorLabel, report } from '../../app/notify.ts';
import { sampling } from '../../workers/client.ts';
import { saveSample, type StoredSample, toMatch } from './sample.ts';

export type MatchState = { kind: 'running'; done: number } | { kind: 'failed'; label: Label } | { kind: 'ready'; result: AlignResult };

const decided = (l: readonly Edit[]): string => JSON.stringify(l.filter((e) => e.type === 'confirm' || e.type === 'reject'));
const ofWord = (l: readonly Edit[], word: number): Edit[] => l.filter((e) => e.word === word);

/**
 * Hält Zuordnung und Eingriffe zusammen. Maßgeblich ist immer die Liste der Eingriffe; der Worker wird ihr nachgeführt,
 * Wort für Wort, und überspringt beim Ziehen, was schon überholt ist.
 */
export function useMatch(sample: StoredSample, font: HandFont | null) {
  const [state, setState] = useState<MatchState>({ kind: 'running', done: 0 });
  const [edits, setEdits] = useState<readonly Edit[]>(sample.edits);
  const [past, setPast] = useState<readonly (readonly Edit[])[]>([]);
  const box = useRef({ want: sample.edits, applied: sample.edits, busy: false, result: null as AlignResult | null, stop: null as AbortController | null });

  const start = useCallback(async (): Promise<void> => {
    const b = box.current;
    b.stop?.abort();
    const stop = (b.stop = new AbortController());
    b.busy = true;
    try {
      const list = b.want;
      const onProgress = (done: number): void => setState({ kind: 'running', done });
      const options = { signal: stop.signal, onProgress };
      let result = await sampling.run('align', { ...toMatch(sample), fonts: [...(font?.glyphs.length ? [font.id] : []), ...START_FONTS], edits: list }, options);
      if (decided(list) !== '[]') result = await sampling.run('alignEdit', { type: 'refine' }, { signal: stop.signal });
      b.applied = list;
      b.result = result;
      setState({ kind: 'ready', result });
    } catch (e) {
      if (!stop.signal.aborted) setState({ kind: 'failed', label: errorLabel(e) });
    } finally {
      if (b.stop === stop) b.busy = false;
    }
  }, [sample, font]);
  useEffect(() => {
    const b = box.current;
    void start();
    return () => b.stop?.abort();
    // Nur einmal: Die Schrift ändert sich beim Übernehmen, die Zuordnung ist dann fertig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const follow = useCallback(async (): Promise<void> => {
    const b = box.current;
    if (b.busy || !b.result) return;
    b.busy = true;
    try {
      while (b.applied !== b.want) {
        const target = b.want;
        const words = [...new Set([...b.applied, ...target].map((e) => e.word))].filter((w) => JSON.stringify(ofWord(b.applied, w)) !== JSON.stringify(ofWord(target, w)));
        for (const word of words) {
          for (let letter = 0; letter < b.result.words[word]!.letters.length; letter++) b.result = await sampling.run('alignEdit', { type: 'reset', word, letter });
          for (const e of ofWord(target, word)) b.result = await sampling.run('alignEdit', e);
        }
        if (decided(b.applied) !== decided(target)) b.result = await sampling.run('alignEdit', { type: 'refine' });
        b.applied = target;
        setState({ kind: 'ready', result: b.result });
      }
      b.busy = false;
    } catch (e) {
      b.busy = false;
      // Der Worker wurde neu gestartet: mit allen Eingriffen von vorn.
      if (e instanceof EngineError && e.code === 'align-gone') await start();
      else report(e);
    }
  }, [start]);

  /** `keep`: Ein Zug an der Grenze ist erst mit dem Loslassen ein Schritt, den Widerrufen kennt. */
  const change = (next: readonly Edit[], keep: 'step' | 'draft' | 'same' = 'step'): void => {
    if (keep === 'step') setPast([...past, edits]);
    if (keep !== 'draft') {
      setEdits(next);
      void saveSample({ ...sample, edits: next }).catch(report);
    }
    box.current.want = next;
    void follow();
  };
  const undo = (): void => {
    const before = past.at(-1);
    if (!before) return;
    setPast(past.slice(0, -1));
    change(before, 'same');
  };
  return { state, edits, change, undo, canUndo: past.length > 0, restart: () => (setState({ kind: 'running', done: 0 }), start()), cancel: () => box.current.stop?.abort() };
}
