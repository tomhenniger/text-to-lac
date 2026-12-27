import { EngineError } from './errors.ts';

/**
 * Lange Rechnung als Generator: Jedes `yield` meldet den Fortschritt (0..1) und ist eine Stelle, an der
 * abgebrochen werden kann. So läuft derselbe Code im Test am Stück und im Worker in Scheiben, zwischen
 * denen Nachrichten (etwa „Abbruch“) ankommen.
 */
export type Job<T> = Generator<number, T, void>;

export function runSync<T>(job: Job<T>, onProgress?: (fraction: number) => void): T {
  for (let told = 0; ; ) {
    const r = job.next();
    if (r.done) return r.value;
    // Nur ganze Prozente melden; manche Rechnung hält tausendfach an.
    if (r.value >= told + 0.01) onProgress?.((told = r.value));
  }
}

export interface JobOptions {
  onProgress?: (fraction: number) => void;
  signal?: { readonly aborted: boolean };
  /** Zeitgrenze in ms. */
  timeout?: number;
  /** So lange am Stück rechnen, bevor Nachrichten verarbeitet werden. */
  slice?: number;
}

export const aborted = (): EngineError => new EngineError('aborted', { de: 'Abgebrochen.', en: 'Cancelled.' });
const timedOut = (): EngineError =>
  new EngineError('timeout', {
    de: 'Das dauert zu lange. Nimm ein kleineres Modell oder weniger Dichte.',
    en: 'This takes too long. Try a smaller model or less density.',
  });

const breathe = (): Promise<void> =>
  new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });

export async function runAsync<T>(job: Job<T>, o: JobOptions = {}): Promise<T> {
  const started = Date.now();
  let slice = started;
  for (;;) {
    if (o.signal?.aborted) throw aborted();
    const r = job.next();
    if (r.done) return r.value;
    const now = Date.now();
    if (o.timeout && now - started > o.timeout) throw timedOut();
    if (now - slice >= (o.slice ?? 16)) {
      o.onProgress?.(Math.min(1, Math.max(0, r.value)));
      await breathe();
      slice = Date.now();
    }
  }
}

/** Fortschritt eines Teilschritts auf den Abschnitt [from, to] des Ganzen abbilden. */
export function* part<T>(job: Job<T>, from: number, to: number): Job<T> {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    yield from + (to - from) * r.value;
  }
}
