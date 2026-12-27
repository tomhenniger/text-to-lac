import { inverseTransformer } from '../../engine/geometry.ts';
import { toSvg } from '../../engine/output/picture.ts';
import { makeZip } from '../../engine/output/zip.ts';
import type { Offset, PlotGroup } from '../../engine/output/guard.ts';
import type { Paper } from '../../engine/types.ts';
import { fileName } from '../../store/files.ts';
import { tasks } from '../../workers/client.ts';
import type { Format } from './job.ts';
import { move } from './plan.ts';

const DPI = 300;
const TYPES = { lac: 'application/octet-stream', svg: 'image/svg+xml', png: 'image/png' } as const;

export interface Part {
  /** Name des Stifts, für die Datei. */
  name: string;
  groups: PlotGroup[];
}

/**
 * Baut die Datei zum Herunterladen. Mehrere Dateien kommen als ein ZIP: Browser fragen beim zweiten Download aus einem
 * Klick nach oder verwerfen ihn. Die Nummern im Namen halten die Reihenfolge fest.
 */
export async function build(format: Exclude<Format, 'handschrift'>, title: string, parts: readonly Part[], paper: Paper, offset: Offset, signal: AbortSignal): Promise<{ blob: Blob; name: string }> {
  const flat = inverseTransformer({ x: paper.matX, y: paper.matY, scale: 1, rotation: paper.rotation });
  const frame = { x: 0, y: 0, w: paper.w, h: paper.h };
  const make = async (groups: PlotGroup[]): Promise<Uint8Array<ArrayBuffer>> => {
    if (format === 'lac') return tasks.run('lac', { groups, offset }, { signal });
    if (format === 'svg') return new TextEncoder().encode(toSvg(move(groups, flat), frame));
    return tasks.run('png', { groups: move(groups, flat), pxPerMm: DPI / 25.4, frame }, { signal });
  };
  if (parts.length === 1) return { blob: new Blob([await make(parts[0]!.groups)], { type: TYPES[format] }), name: fileName(title, format) };
  const files = [];
  for (const [i, p] of parts.entries()) files.push({ name: fileName(`${title} ${i + 1} ${p.name}`, format), data: await make(p.groups) });
  return { blob: new Blob([makeZip(files)], { type: 'application/zip' }), name: fileName(title, 'zip') };
}
