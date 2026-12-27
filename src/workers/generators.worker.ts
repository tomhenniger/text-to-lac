import { EngineError } from '../engine/errors.ts';
import { generateJob, type GeneratorInput } from '../engine/generators/index.ts';
import { runAsync } from '../engine/job.ts';
import { handLettering, plainLettering } from '../engine/lettering.ts';
import { loadModel } from '../engine/model3d/load.ts';
import type { Mesh } from '../engine/model3d/mesh.ts';
import type { WorkerReply, WorkerRequest } from './generators.ts';

const reply = (m: WorkerReply): void => {
  self.postMessage(m);
};

const running = new Map<number, { aborted: boolean }>();
/** Geladene Modelle bleiben hier, damit jede Drehung nur ein paar Zahlen überträgt. */
const models = new Map<string, Mesh>();

const LOAD_TIMEOUT = 60_000;
const RUN_TIMEOUT = 120_000;

async function handle(m: Exclude<WorkerRequest, { kind: 'cancel' | 'forget' }>): Promise<void> {
  const signal = { aborted: false };
  running.set(m.id, signal);
  const onProgress = (fraction: number): void => reply({ id: m.id, kind: 'progress', fraction });
  try {
    if (m.kind === 'load') {
      const mesh = await loadModel(new Uint8Array(m.bytes), m.name, { signal, onProgress, timeout: LOAD_TIMEOUT });
      models.set(m.asset, mesh);
      const size = [0, 1, 2].map((k) => mesh.max[k]! - mesh.min[k]!) as [number, number, number];
      reply({ id: m.id, kind: 'loaded', report: mesh.report, size });
      return;
    }
    let input: GeneratorInput | null = null;
    if (m.input?.kind === 'mesh') {
      const mesh = models.get(m.input.asset);
      if (mesh) input = { kind: 'mesh', mesh };
    } else input = m.input;
    const drawing = await runAsync(
      generateJob(m.generator, m.params, { penWidth: m.penWidth, lang: m.lang, quality: m.quality, input, lettering: m.font ? handLettering(m.font) : plainLettering }),
      { signal, onProgress, timeout: RUN_TIMEOUT },
    );
    reply({ id: m.id, kind: 'done', drawing });
  } catch (e) {
    const known = e instanceof EngineError;
    if (!known) console.error(e);
    reply({
      id: m.id,
      kind: 'error',
      code: known ? e.code : 'internal',
      label: known ? e.label : { de: 'Beim Zeichnen ist etwas schiefgegangen.', en: 'Something went wrong while drawing.' },
    });
  } finally {
    running.delete(m.id);
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>): void => {
  const m = e.data;
  if (m.kind === 'cancel') {
    const r = running.get(m.id);
    if (r) r.aborted = true;
  } else if (m.kind === 'forget') models.delete(m.asset);
  else void handle(m);
};
