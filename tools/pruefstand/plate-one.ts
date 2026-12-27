import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { shrink } from '../../src/engine/imaging/image.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import { imager } from '../../src/engine/plate/lens.ts';
import { type PlateReading, readPlate } from '../../src/engine/plate/index.ts';
import { sheetToMat } from '../../src/engine/geometry.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { drawStrokes } from '../../tests/support/overlay.ts';
import { cornersOf, photographPlate, type SheetPose } from '../../tests/support/plate.ts';
import { boxedScene, handCorners, randomScene, type Scene, SCENES, strangeScene } from '../../tests/support/plate-scenes.ts';

export interface PlateScore {
  id: string;
  title: string;
  asked: string[];
  /** Fehler der Blattecken in mm, je Blatt der größte; null = Blatt nicht gefunden. */
  worst: (number | null)[];
  mean: (number | null)[];
  /** Selbst geschätzter Fehler je Blatt. */
  estimate: (number | null)[];
  doubts: string[];
  /** Blätter, die es nicht gibt. */
  invented: number;
  places: { found: number; expected: number; invented: number; off: number };
  ruling: string;
  ok: boolean;
  ms: number;
}

const far = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function scoreScene(scene: Scene): { score: PlateScore; image: Rgba; reading: PlateReading } {
  const { image, toImage } = photographPlate(scene.shot);
  const t = performance.now();
  const reading = readPlate(image, scene.byHand ? { corners: handCorners(toImage, image.w, image.h, scene.byHand) } : {});
  const ms = performance.now() - t;
  const left = [...reading.sheets];
  const rows = scene.shot.sheets.map((s, i) => {
    const truth = cornersOf(s);
    const at = left.findIndex((f) => far(centre(f.corners), [s.x, s.y]) < 25);
    if (at < 0) return null;
    const found = left.splice(at, 1)[0]!;
    const pose = found.pose;
    // Verglichen wird, was ausgegeben wird: die Ecken aus der Lage, nicht die Messpunkte.
    const map = sheetToMat(pose);
    const mine = ([[0, 0], [pose.w, 0], [pose.w, pose.h], [0, pose.h]] as Point[]).map(map);
    const off = mine.map((p) => Math.min(...truth.map((q) => far(p, q))));
    return { found, off, truth: s, expected: scene.expected?.[i] ?? null, ruling: scene.ruling?.[i] ?? null };
  });
  const places = { found: 0, expected: 0, invented: 0, off: 0 };
  const offs: number[] = [];
  for (const r of rows) {
    if (!r?.expected) continue;
    const open = [...r.found.places];
    // Beide Richtungen führen über die Matte, damit eine andere Zählung der Ecken nichts ausmacht.
    const back = inverse(r.truth);
    const map = sheetToMat(r.found.pose);
    const take = (kind: 'line' | 'box', x: number, y: number, w: number, h: number): void => {
      places.expected++;
      const k = open.findIndex((p) => {
        if (p.kind !== kind) return false;
        const foot = back(map([p.x, p.baseline ?? p.y + p.h]));
        const end = back(map([p.x + p.w, p.baseline ?? p.y + p.h]));
        const inside = kind === 'line' ? Math.abs(foot[1] - y) < 1.5 && Math.abs(foot[0] - x) < 3 && Math.abs(end[0] - x - w) < 3 : foot[0] > x - 1.5 && end[0] < x + w + 1.5 && foot[1] < y + h + 1.5 && foot[1] > y + h - 3 && p.w * p.h > w * h * 0.35;
        if (inside) offs.push(kind === 'line' ? Math.abs(foot[1] - y) : 0);
        return inside;
      });
      if (k >= 0) {
        places.found++;
        open.splice(k, 1);
      }
    };
    for (const [x, y, w, h] of r.expected.boxes) take('box', x, y, w, h);
    for (const [x, y, w] of r.expected.lines) take('line', x, y, w, 0);
    places.invented += open.length;
  }
  places.off = Math.max(0, ...offs);
  const rulings = rows.map((r) => {
    const g = r?.found.ruling;
    if (!r || (!g && !r.ruling)) return true;
    return !!g && !!r.ruling && g.ruling === r.ruling[0] && Math.abs(g.rulingSpacing - r.ruling[1]) < 0.06 && Math.abs(((g.rulingTop - r.ruling[2] + 1.5 * g.rulingSpacing) % g.rulingSpacing) - 0.5 * g.rulingSpacing) < 0.8;
  });
  const worst = rows.map((r) => r && Math.max(...r.off));
  const doubts = reading.sheets.flatMap((s) => s.doubts);
  const placesOk = places.found === places.expected && places.invented === 0 && rulings.every(Boolean);
  const ok = scene.ask
    ? scene.ask.every((q) => reading.ask.includes(q))
    : reading.ask.length === 0 && left.length === 0 && (scene.doubtful ? doubts.some((d) => d === 'outline' || d === 'edge') : worst.every((v) => v !== null && v < 2) && placesOk && doubts.length === 0);
  return {
    image,
    reading,
    score: {
      id: scene.id,
      title: scene.title,
      asked: reading.ask,
      worst,
      mean: rows.map((r) => r && r.off.reduce((a, b) => a + b, 0) / 4),
      estimate: rows.map((r) => r && r.found.error),
      doubts,
      invented: left.length,
      places,
      ruling: rows.map((r) => (r?.found.ruling ? `${r.found.ruling.ruling} ${r.found.ruling.rulingSpacing} / ${r.found.ruling.rulingTop}` : '')).join(' '),
      ok,
      ms: Math.round(ms),
    },
  };
}

const centre = (q: readonly Point[]): Point => [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];
const inverse = (s: SheetPose) => (p: Point): Point => {
  const a = (s.rotation * Math.PI) / 180;
  const [x, y] = [p[0] - s.x, p[1] - s.y];
  return [x * Math.cos(a) + y * Math.sin(a) + s.w / 2, -x * Math.sin(a) + y * Math.cos(a) + s.h / 2];
};

/** Foto mit erkannten Blättern (grün), Plätzen und Plattenecken (rot). */
export function overlay(image: Rgba, r: PlateReading, longest = 1400): Rgba {
  const out = shrink(image, longest);
  const k = out.w / image.w;
  if (r.lens) {
    const at = imager(r.lens);
    const px = (p: Point): Point => at(p).map((v) => v * k) as Point;
    for (const s of r.sheets) {
      const map = sheetToMat(s.pose);
      const box = (x: number, y: number, w: number, h: number): Stroke => ([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]] as Point[]).map(map);
      drawStrokes(out, [box(0, 0, s.pose.w, s.pose.h)], px, 2, [0, 170, 70]);
      for (const p of s.places) drawStrokes(out, [box(p.x + 0.4, p.y + 0.4, p.w - 0.8, p.h - 0.8)], px, 1.6, p.kind === 'box' ? [20, 100, 230] : [220, 110, 0]);
      if (s.ruling) for (let y = s.ruling.rulingTop; y < s.pose.h; y += s.ruling.rulingSpacing) drawStrokes(out, [[map([8, y]), map([22, y])]], px, 2, [220, 30, 160]);
    }
  }
  if (r.corners) drawStrokes(out, [[...r.corners, r.corners[0]].map(([x, y]): Point => [x * out.w, y * out.h])], (p) => p, 1.5, [230, 30, 30]);
  return out;
}

if (process.argv[1] === import.meta.filename) {
  // Zahl unterhalb der Szenenzahl = benannte Szene, darüber eine ausgeloste, negativ eine mit fremder Matte, ab −1000 eine mit großen Kästchen.
  const i = Number(process.argv[2]);
  const { score, image, reading } = scoreScene(i <= -1000 ? boxedScene(-1000 - i) : i < 0 ? strangeScene(-1 - i) : SCENES[i] ?? randomScene(i - SCENES.length));
  const dir = new URL('../../.pruefstand/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`platte-${score.id}.png`, dir), await encodePng(overlay(image, reading)));
  console.log(JSON.stringify(score));
}
