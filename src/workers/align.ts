import type { Edit } from '../engine/align/align.ts';
import type { AlignInput, AlignProgress, AlignResult } from '../engine/align/types.ts';
import { EngineError } from '../engine/errors.ts';
import type { AlignReply, AlignRequest } from './align.worker.ts';

type Body<T> = T extends { id: number } ? Omit<T, 'id'> : never;

/** Eine Textprobe im Worker. Der Worker behält den Stand, damit Eingriffe in Millisekunden durch sind. */
export class AlignSession {
  private readonly worker = new Worker(new URL('./align.worker.ts', import.meta.url), { type: 'module' });
  private readonly open = new Map<number, { ok: (r: AlignResult) => void; fail: (e: Error) => void; progress?: (p: AlignProgress) => void }>();
  private next = 0;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<AlignReply>) => {
      const call = this.open.get(data.id);
      if (!call) return;
      if (data.type === 'progress') {
        call.progress?.(data.progress);
        return;
      }
      this.open.delete(data.id);
      if (data.type === 'result') call.ok(data.result);
      else call.fail(new EngineError(data.code, data.label));
    };
    this.worker.onerror = () => this.stop(new EngineError('align-failed', { de: 'Die Zuordnung ist abgebrochen.', en: 'Matching the text stopped unexpectedly.' }));
  }

  /** `signal` bricht ab, indem es den Worker beendet; danach ist die Sitzung verbraucht. */
  run(input: AlignInput, opts: { edits?: Edit[]; progress?: (p: AlignProgress) => void; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<AlignResult> {
    const { edits, progress, signal, timeoutMs = 120_000 } = opts;
    const abort = (): void => this.stop(new DOMException('Abgebrochen', 'AbortError'));
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => this.stop(new EngineError('align-timeout', { de: 'Die Zuordnung dauert zu lange.', en: 'Matching the text takes too long.' })), timeoutMs);
    return this.call({ type: 'run', input, ...(edits && { edits }) }, progress).finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    });
  }
  edit = (edit: Edit): Promise<AlignResult> => this.call({ type: 'edit', edit });
  refine = (): Promise<AlignResult> => this.call({ type: 'refine' });
  close = (): void => this.stop(new DOMException('Geschlossen', 'AbortError'));

  private stopped: Error | null = null;
  private call(body: Body<AlignRequest>, progress?: (p: AlignProgress) => void): Promise<AlignResult> {
    if (this.stopped) return Promise.reject(this.stopped);
    const id = this.next++;
    return new Promise((ok, fail) => {
      this.open.set(id, { ok, fail, ...(progress && { progress }) });
      this.worker.postMessage({ id, ...body } satisfies AlignRequest);
    });
  }
  private stop(e: Error): void {
    this.stopped = e;
    this.worker.terminate();
    for (const c of this.open.values()) c.fail(e);
    this.open.clear();
  }
}
