import { EngineError } from '../engine/errors.ts';
import { ExportBlockedError, type Violation } from '../engine/output/guard.ts';
import url from './engine.worker.ts?worker&url';
import { type JobKind, type Jobs, type Reply, type Request, TIME_LIMIT } from './jobs.ts';

export interface JobOptions {
  signal?: AbortSignal;
  /** Fortschritt 0..1, soweit der Auftrag ihn kennt. */
  onProgress?: (done: number) => void;
  /** Wartende Aufträge mit demselben Schlüssel entfallen: Beim Ziehen eines Reglers zählt nur der letzte Stand. */
  key?: string;
  /** Höchstdauer in Sekunden, sonst die Vorgabe je Auftrag. */
  limit?: number;
}

interface Task {
  request: Request;
  options: JobOptions;
  resolve(value: unknown): void;
  reject(reason: unknown): void;
}

interface TrustedPolicy {
  createScriptURL(url: string): string;
}
const factory = (globalThis as { trustedTypes?: { createPolicy(name: string, rules: TrustedPolicy): TrustedPolicy } }).trustedTypes;
const policy = factory?.createPolicy('handschrift', {
  createScriptURL(u) {
    if (u !== url) throw new TypeError('Unbekanntes Skript');
    return u;
  },
});

const aborted = (): DOMException => new DOMException('Abgebrochen', 'AbortError');

/** Ein Worker, der Aufträge nacheinander erledigt. Abbruch und Zeitgrenze beenden ihn; der nächste Auftrag startet ihn neu. */
export class Engine {
  private worker: Worker | null = null;
  private readonly waiting: Task[] = [];
  private active: Task | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private count = 0;

  run<K extends JobKind>(kind: K, input: Jobs[K][0], options: JobOptions = {}): Promise<Jobs[K][1]> {
    return new Promise((resolve, reject) => {
      const { signal, key } = options;
      if (signal?.aborted) {
        reject(aborted());
        return;
      }
      if (key !== undefined) for (const t of this.waiting.filter((w) => w.options.key === key)) this.drop(t);
      const task: Task = { request: { id: ++this.count, kind, input } as Request, options, resolve: resolve as (v: unknown) => void, reject };
      signal?.addEventListener('abort', () => this.drop(task), { once: true });
      this.waiting.push(task);
      this.next();
    });
  }

  private drop(task: Task): void {
    if (task === this.active) this.stop(aborted());
    else {
      const i = this.waiting.indexOf(task);
      if (i < 0) return;
      this.waiting.splice(i, 1);
      task.reject(aborted());
    }
  }

  private next(): void {
    if (this.active) return;
    const task = this.waiting.shift();
    if (!task) return;
    this.active = task;
    try {
      this.worker ??= this.launch();
      this.worker.postMessage(task.request);
    } catch (e) {
      this.stop(e);
      return;
    }
    this.timer = setTimeout(() => this.stop(new EngineError('timeout', { de: 'Das hat zu lange gedauert und wurde abgebrochen. Versuche es mit einem kleineren Bild oder gröberen Werten.', en: 'This took too long and was stopped. Try a smaller image or coarser settings.' })), (task.options.limit ?? TIME_LIMIT[task.request.kind]) * 1000);
  }

  private launch(): Worker {
    const w = new Worker((policy?.createScriptURL(url) ?? url) as string, { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      const task = this.active;
      if (!task || data.id !== task.request.id) return;
      if (data.type === 'progress') {
        task.options.onProgress?.(data.done);
        return;
      }
      this.finish();
      if (data.type === 'done') task.resolve(data.result);
      else task.reject(data.violations ? new ExportBlockedError(data.violations as Violation[]) : new EngineError(data.code ?? 'unexpected', data.label));
      this.next();
    };
    w.onerror = () => this.stop(new EngineError('worker', { de: 'Die Berechnung ist abgestürzt. Lade die Seite neu, falls das wieder passiert.', en: 'The calculation crashed. Reload the page if this happens again.' }));
    return w;
  }

  private finish(): void {
    clearTimeout(this.timer);
    this.active = null;
  }

  private stop(reason: unknown): void {
    const task = this.active;
    this.worker?.terminate();
    this.worker = null;
    this.finish();
    task?.reject(reason);
    this.next();
  }
}

/** Zeichnet Ebenen, muss schnell antworten. */
export const drawing = new Engine();
/** Langes: Scan, Export, Vorlage, Wegeplanung. */
export const tasks = new Engine();
/** Textprobe: eigener Worker, weil er zwischen Eingriffen den Stand behält. */
export const sampling = new Engine();
