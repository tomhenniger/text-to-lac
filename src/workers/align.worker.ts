import { Aligner, type Edit } from '../engine/align/align.ts';
import type { AlignInput, AlignProgress, AlignResult } from '../engine/align/types.ts';
import { EngineError } from '../engine/errors.ts';
import type { Label } from '../engine/types.ts';

export type AlignRequest = { id: number } & ({ type: 'run'; input: AlignInput; edits?: Edit[] } | { type: 'edit'; edit: Edit } | { type: 'refine' });
export type AlignReply = { id: number } & (
  | { type: 'progress'; progress: AlignProgress }
  | { type: 'result'; result: AlignResult }
  | { type: 'error'; code: string; label: Label }
);

let aligner: Aligner | null = null;
const post = (m: AlignReply): void => self.postMessage(m);

function answer(m: AlignRequest): AlignResult {
  if (m.type === 'run') {
    aligner = new Aligner(m.input);
    let shown = 0;
    for (const progress of aligner.run())
      if (progress.done - shown >= 0.01) {
        shown = progress.done;
        post({ id: m.id, type: 'progress', progress });
      }
    for (const e of m.edits ?? []) aligner.edit(e);
    return aligner.result();
  }
  if (!aligner) throw new Error('Zuerst muss ein Lauf fertig sein.');
  return m.type === 'edit' ? aligner.edit(m.edit) : aligner.refine();
}

self.onmessage = ({ data }: MessageEvent<AlignRequest>) => {
  try {
    post({ id: data.id, type: 'result', result: answer(data) });
  } catch (e) {
    const known = e instanceof EngineError;
    post({ id: data.id, type: 'error', code: known ? e.code : 'align-failed', label: known ? e.label : { de: 'Die Zuordnung ist fehlgeschlagen.', en: 'Matching the text failed.' } });
  }
};
