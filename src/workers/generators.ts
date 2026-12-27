import { EngineError } from '../engine/errors.ts';
import type { GeneratorInput } from '../engine/generators/index.ts';
import type { MeshReport } from '../engine/model3d/mesh.ts';
import type { ParamValues } from '../engine/params.ts';
import type { Drawing, HandFont, Label, Lang } from '../engine/types.ts';

export interface RunRequest {
  generator: string;
  params: ParamValues;
  penWidth: number;
  lang: Lang;
  quality: 'preview' | 'full';
  /** Eingelesene Datei; ein Modell bleibt im Worker und wird nur mit seiner Kennung genannt. */
  input: Exclude<GeneratorInput, { kind: 'mesh' }> | { kind: 'mesh'; asset: string } | null;
  /** Schrift für Beschriftungen, null = schlichte Ein-Linien-Schrift. */
  font: HandFont | null;
}
export type WorkerRequest =
  | ({ id: number; kind: 'run' } & RunRequest)
  | { id: number; kind: 'load'; asset: string; name: string; bytes: ArrayBuffer }
  | { id: number; kind: 'cancel' }
  | { id: number; kind: 'forget'; asset: string };
export type WorkerReply =
  | { id: number; kind: 'progress'; fraction: number }
  | { id: number; kind: 'loaded'; report: MeshReport; size: [number, number, number] }
  | { id: number; kind: 'done'; drawing: Drawing }
  | { id: number; kind: 'error'; code: string; label: Label };

export interface CallOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

type Pending = { done: (r: WorkerReply) => void; fail: (e: Error) => void; onProgress: ((f: number) => void) | undefined };

/** Zugang zum Generatoren-Worker. Abbrechen über `AbortSignal`; das geladene Modell übersteht einen Abbruch. */
export class GeneratorWorker {
  readonly #worker = new Worker(new URL('./generators.worker.ts', import.meta.url), { type: 'module' });
  readonly #pending = new Map<number, Pending>();
  #next = 1;

  constructor() {
    this.#worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      const r = e.data;
      const p = this.#pending.get(r.id);
      if (!p) return;
      if (r.kind === 'progress') {
        p.onProgress?.(r.fraction);
        return;
      }
      this.#pending.delete(r.id);
      if (r.kind === 'error') p.fail(new EngineError(r.code, r.label));
      else p.done(r);
    };
    this.#worker.onerror = () => {
      for (const p of this.#pending.values())
        p.fail(new EngineError('worker', { de: 'Die Berechnung ist abgestürzt.', en: 'The calculation crashed.' }));
      this.#pending.clear();
    };
  }

  #call(m: WorkerRequest, transfer: Transferable[], o: CallOptions): Promise<WorkerReply> {
    return new Promise((done, fail) => {
      const cancel = (): void => this.#worker.postMessage({ id: m.id, kind: 'cancel' } satisfies WorkerRequest);
      if (o.signal?.aborted) {
        fail(new EngineError('aborted', { de: 'Abgebrochen.', en: 'Cancelled.' }));
        return;
      }
      o.signal?.addEventListener('abort', cancel, { once: true });
      const end = (): void => o.signal?.removeEventListener('abort', cancel);
      this.#pending.set(m.id, {
        done: (r) => {
          end();
          done(r);
        },
        fail: (e) => {
          end();
          fail(e);
        },
        onProgress: o.onProgress,
      });
      this.#worker.postMessage(m, transfer);
    });
  }

  /** `bytes` geht in den Worker über und ist danach leer. */
  async load(asset: string, name: string, bytes: ArrayBuffer, o: CallOptions = {}): Promise<{ report: MeshReport; size: [number, number, number] }> {
    const r = await this.#call({ id: this.#next++, kind: 'load', asset, name, bytes }, [bytes], o);
    if (r.kind !== 'loaded') throw new Error('Unerwartete Antwort.');
    return r;
  }

  async run(request: RunRequest, o: CallOptions = {}): Promise<Drawing> {
    const r = await this.#call({ id: this.#next++, kind: 'run', ...request }, [], o);
    if (r.kind !== 'done') throw new Error('Unerwartete Antwort.');
    return r.drawing;
  }

  forget(asset: string): void {
    this.#worker.postMessage({ id: this.#next++, kind: 'forget', asset } satisfies WorkerRequest);
  }

  dispose(): void {
    this.#worker.terminate();
  }
}
