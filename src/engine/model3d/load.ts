import { EngineError } from '../errors.ts';
import { type Job, type JobOptions, runAsync } from '../job.ts';
import { buildMesh, type Mesh, type Soup } from './mesh.ts';
import { parseObj } from './obj.ts';
import { parseStl } from './stl.ts';
import { parse3mf } from './threemf.ts';

export const MAX_MODEL_BYTES = 200 * 1024 * 1024;
export type ModelFormat = 'stl' | 'obj' | '3mf';

/** Der Inhalt entscheidet, nicht die Endung; nur OBJ hat keine Kennung. */
export function modelFormat(b: Uint8Array, name: string): ModelFormat {
  if (b[0] === 0x50 && b[1] === 0x4b) return '3mf';
  return /\.obj$/i.test(name) ? 'obj' : 'stl';
}

export async function loadModel(b: Uint8Array, name: string, o: JobOptions = {}): Promise<Mesh> {
  if (b.length > MAX_MODEL_BYTES)
    throw new EngineError('model-file-size', { de: 'Die Modelldatei ist größer als 200 MB.', en: 'The model file is larger than 200 MB.' });
  const phase =
    (from: number, to: number) =>
    <T>(job: Job<T>): Promise<T> =>
      runAsync(job, { ...o, ...(o.onProgress && { onProgress: (f: number) => o.onProgress?.(from + (to - from) * f) }) });
  const read = phase(0, 0.5);
  const format = modelFormat(b, name);
  let soup: Soup;
  if (format === '3mf') soup = await parse3mf(b, read);
  else soup = await read(format === 'obj' ? parseObj(b) : parseStl(b));
  return phase(0.5, 1)(buildMesh(soup));
}
