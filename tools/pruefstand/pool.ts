import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const one = async <T>(script: string, ...args: (string | number)[]): Promise<T> => JSON.parse((await run(process.execPath, [`${import.meta.dirname}/${script}`, ...args.map(String)], { maxBuffer: 1e8 })).stdout) as T;

/** Jede Seite in einem eigenen Prozess, höchstens sechs zugleich, damit die Zeiten vergleichbar bleiben. */
export async function pool<T>(jobs: (() => Promise<T>)[], width = 6): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]!();
    }
  }));
  return out;
}

export const n = (v: number, d: number): string => v.toFixed(d).replace('.', ',');
export const head = (cols: string[]): string[] => [`| ${cols.join(' | ')} |`, `|${cols.map((_, i) => (i ? '--:' : '---')).join('|')}|`];
export const line = (cells: string[]): string => `| ${cells.join(' | ')} |`;
