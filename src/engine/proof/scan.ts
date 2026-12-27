import { centerlines } from '../centerline/index.ts';
import { EngineError } from '../errors.ts';
import { resample } from '../geometry.ts';
import { applyH } from '../imaging/homography.ts';
import { drawLine, type Field, field, type Rgba } from '../imaging/raster.ts';
import { absorb, type Channels, gauss, inkMask, quantile, rectify } from '../scan/cell.ts';
import { blurError, blurred, type Bow, checkPhoto, inkColor, lumaAt, project, readCode, type ScanOptions, spreadOf } from '../scan/index.ts';
import { type Alignment, findPlacements, fitSurface, refine, sampleLuma } from '../scan/markers.ts';
import type { PaperFormat } from '../template/sheet.ts';
import type { Point, Stroke } from '../types.ts';
import { CODE, codeOrigin, decodeProof, type ProofCode } from './code.ts';
import { type ProofPlan, proofMarks, proofSize } from './sheet.ts';

export interface ScannedProof {
  /** Welcher der übergebenen Baupläne zum Blatt gehört. */
  plan: ProofPlan;
  /** Eigene Striche je Zeile, mm auf dem Blatt; der Druck ist weg. */
  lines: Stroke[][];
}

const SCALE = 14;
/** So weit um die Linie des Druckers gilt Tinte noch als gedruckt, in mm: Restfehler der Wölbung und Unschärfe. */
const HALO = 0.28;
const FORMATS: PaperFormat[] = ['A4', 'Letter'];

/** Liest das Foto eines ausgefüllten Prüfblatts. `plans` sind die gespeicherten Baupläne, die Kennung sucht den richtigen heraus. */
export function scanProof(img: Rgba, plans: readonly ProofPlan[], { onProgress }: ScanOptions = {}): ScannedProof {
  const { code, align, bow } = locateProof(img);
  const plan = plans.find((p) => p.stamp === code.stamp && p.format === code.format);
  if (!plan) throw new EngineError('proof-unknown', { de: 'Dieses Prüfblatt ist hier nicht gespeichert. Lies es auf dem Gerät ein, auf dem du es erstellt hast.', en: 'This test sheet is not stored here. Import it on the device where you created it.' });
  const warp = flattenProof(img, plan, align, bow);
  onProgress?.(0.3);

  const x0 = 3;
  const y0 = plan.lines[0]!.printed - 1;
  const w = plan.w - 2 * x0;
  const h = plan.lines.at(-1)!.baseline + 6.5 - y0;
  const ch = rectify(img, align.toImage, warp, x0, y0, w, h, SCALE);
  absorb(ch, SCALE);
  onProgress?.(0.5);
  const near = (strokes: readonly Stroke[]): Stroke[] => strokes.filter((s) => s.some(([, y]) => y > y0 - 2 && y < y0 + h + 2)).map((s) => s.map(([x, y]): Point => [(x - x0) * SCALE, (y - y0) * SCALE]));
  // Der Druck wird ausgeschnitten, nicht abgezogen: Beide Stifte können dieselbe Farbe haben.
  const printed = field(ch[0].w, ch[0].h);
  for (const s of near(plan.ink)) drawLine(printed, s, (plan.penWidth + 2 * HALO) * SCALE);
  for (const f of ch) for (let i = 0; i < f.data.length; i++) if (printed.data[i]! > 0.3) f.data[i] = 0;
  const color = inkColor([{ ch: withoutDashes(ch, near(plan.dashes), plan.penWidth), cell: { inkX: 0, inkY: 0 } }], 0, SCALE);
  const ink = project(ch, color.rgb);
  gauss(ink, Math.min(1.1, 0.35 * (SCALE / align.pxPerMm) + 0.3));
  const noise = spreadOf(ink);
  // Gemessen wird die Stärke der Tinte ohne den Druck; ein leeres Blatt soll nicht aus Rauschen Striche machen.
  const peak = Math.max(0.12, quantile(ink.data, 0.99));
  clearDashes(ink, near(plan.dashes), plan.penWidth, Math.max(noise * 5, peak * 0.3));
  const { mask } = inkMask(ink, noise, peak, SCALE);
  onProgress?.(0.8);
  const strokes = centerlines(ink, mask, { tolerance: 0.35, minLength: 0.3 * SCALE, keepDots: true }).map((t) => t.points);
  const own = strokes.filter((s) => !isDash(s, near(plan.dashes)) && resample(s, 2).filter(([x, y]) => nearPrint(printed, x, y)).length < 0.85 * resample(s, 2).length);
  const lines = plan.lines.map((l): Stroke[] =>
    own
      .map((s) => s.map(([x, y]): Point => [x / SCALE + x0, y / SCALE + y0]))
      .filter((s) => {
        const y = s.reduce((sum, p) => sum + p[1], 0) / s.length - l.baseline;
        return y > -7 && y < 4.5;
      }),
  );
  onProgress?.(1);
  return { plan, lines };
}

function locateProof(img: Rgba): { code: ProofCode; align: Alignment; bow: Bow } {
  checkPhoto(img);
  const pages = FORMATS.map((f) => {
    const { w, h } = proofSize(f);
    return { w, h, ...proofMarks(w, h) };
  });
  let blurry = false;
  let found: ReturnType<typeof findPlacements>;
  try {
    found = findPlacements(img, pages);
  } catch (e) {
    if (!(e instanceof EngineError) || e.code !== 'scan-no-markers') throw e;
    throw new EngineError('proof-no-markers', { de: 'Die vier schwarzen Eckquadrate sind nicht zu finden. Ist das ein Prüfblatt, und ist das ganze Blatt im Bild?', en: 'The four black corner squares were not found. Is this a test sheet, and is the whole sheet in the picture?' });
  }
  for (const p of found)
    for (const page of pages) {
      const align = refine(img, p.toImage, page);
      if (!align) continue;
      if (blurred(align)) {
        blurry = true;
        continue;
      }
      const at = lumaAt(img, align.toImage);
      const [low, left] = [page.h - 8.5, 8.5];
      const [x, y] = codeOrigin(page.w, page.h);
      const code = readCode(at, { x, y, ...CODE }, left, page.w - left, Math.max(at(left, low), at(page.w - left, low)), decodeProof);
      // Die Kennung nennt das Format selbst; ein zufällig passendes anderes Rechteck fällt damit auf.
      if (code && proofSize(code.found.format).w === page.w) return { code: code.found, align, bow: code.bow };
    }
  if (blurry) throw blurError();
  throw new EngineError('proof-no-id', { de: 'Die Kennung unten in der Mitte des Prüfblatts ist nicht lesbar. Ist sie verdeckt, oder ist das ein anderes Blatt?', en: 'The code at the bottom centre of the test sheet cannot be read. Is it covered, or is this a different sheet?' });
}

/** Misst an den bekannten Strichen des Druckers, wie weit das Papier von der Ebene abweicht. */
function flattenProof(img: Rgba, plan: ProofPlan, align: Alignment, bow: Bow): (p: Point) => Point {
  const [tw, th] = [22, 13];
  const tiles = new Map<number, Point[]>();
  for (const s of [...plan.ink, ...plan.dashes])
    for (const p of resample(s, 0.35)) {
      const key = Math.floor(p[0] / tw) * 100 + Math.floor(p[1] / th);
      (tiles.get(key) ?? tiles.set(key, []).get(key)!).push(p);
    }
  const dx: { x: number; y: number; v: number }[] = [];
  const dy: typeof dx = [];
  for (const all of tiles.values()) {
    if (all.length < 45) continue;
    const every = Math.max(1, Math.floor(all.length / 160));
    const p = all.filter((_, i) => i % every === 0);
    const luma = (u: number, v: number): number => p.reduce((s, [x, y]) => s + sampleLuma(img, ...applyH(align.toImage, [x + u, y + bow(x) + v])), 0) / p.length;
    let best = { u: 0, v: 0, l: Infinity };
    const seen: number[] = [];
    const search = (cu: number, cv: number, reach: number, step: number): void => {
      for (let u = cu - reach; u <= cu + reach + 1e-9; u += step)
        for (let v = cv - reach; v <= cv + reach + 1e-9; v += step) {
          const l = luma(u, v);
          if (step > 0.2) seen.push(l);
          if (l < best.l) best = { u, v, l };
        }
    };
    search(0, 0, 1.32, 0.22);
    const usual = quantile(seen, 0.5);
    if (Math.max(Math.abs(best.u), Math.abs(best.v)) > 1.25) continue;
    search(best.u, best.v, 0.15, 0.05);
    if (usual - best.l < Math.max(6, 5 * (quantile(seen, 0.5) - quantile(seen, 0.25)))) continue;
    const x = p.reduce((s, q) => s + q[0], 0) / p.length;
    const y = p.reduce((s, q) => s + q[1], 0) / p.length;
    dx.push({ x, y, v: best.u });
    dy.push({ x, y, v: best.v + bow(x) });
  }
  const { positions, size } = proofMarks(plan.w, plan.h);
  for (const [x, y] of positions)
    for (let i = 0; i < 3; i++) {
      dx.push({ x: x + size / 2, y: y + size / 2, v: 0 });
      dy.push({ x: x + size / 2, y: y + size / 2, v: 0 });
    }
  const fx = fitSurface(dx, plan.w, plan.h);
  const fy = fitSurface(dy, plan.w, plan.h);
  return ([x, y]) => [x + fx(x, y), y + fy(x, y)];
}

/** Liegt die Stelle am Rand des ausgeschnittenen Drucks? Dort bleiben manchmal Krümel und Säume stehen. */
function nearPrint(printed: Field, x: number, y: number): boolean {
  const r = Math.round(0.35 * SCALE);
  for (const [u, v] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const) {
    const px = Math.round(x) + u;
    const py = Math.round(y) + v;
    if (px >= 0 && py >= 0 && px < printed.w && py < printed.h && printed.data[py * printed.w + px]! > 0.3) return true;
  }
  return false;
}

const band = (s: Stroke, pen: number, f: Field): { x0: number; x1: number; y0: number; y1: number } => {
  const half = (pen / 2 + HALO) * SCALE;
  return { x0: Math.max(1, Math.floor(s[0]![0] - half)), x1: Math.min(f.w - 2, Math.ceil(s[1]![0] + half)), y0: Math.max(1, Math.floor(s[0]![1] - half)), y1: Math.min(f.h - 2, Math.ceil(s[0]![1] + half)) };
};

/** Kopie ohne die Schreiblinien; nur um die Farbe des eigenen Stifts zu finden. */
function withoutDashes(ch: Channels, dashes: readonly Stroke[], pen: number): Channels {
  return ch.map((f) => {
    const out = { ...f, data: f.data.slice() };
    for (const s of dashes) {
      const b = band(s, pen, f);
      for (let y = b.y0; y <= b.y1; y++) out.data.fill(0, y * f.w + b.x0, y * f.w + b.x1 + 1);
    }
    return out;
  }) as Channels;
}

/**
 * Löscht die Strichellinie, lässt sie aber dort stehen, wo die eigene Schrift über sie läuft oder auf ihr liegt. Wie viel
 * Tinte ein bloßer Strich je Spalte hat, zeigen die Striche ohne Schrift; nur wo deutlich mehr steht, war die Hand.
 */
function clearDashes(ink: Field, dashes: readonly Stroke[], pen: number, level: number): void {
  const { w, h, data } = ink;
  const side = Math.round(0.2 * SCALE);
  const column = (x: number, from: number, to: number): { sum: number; mid: number } => {
    let sum = 0;
    let mid = 0;
    for (let y = Math.max(0, from); y <= Math.min(h - 1, to); y++) {
      const v = Math.max(0, data[y * w + x]!);
      sum += v;
      mid += v * y;
    }
    return { sum, mid: sum ? mid / sum : 0 };
  };
  const all = dashes.map((s) => {
    const b = band(s, pen, ink);
    const inner = Array.from({ length: b.x1 - b.x0 + 1 }, (_, i) => column(b.x0 + i, b.y0, b.y1));
    const outer = inner.some((_, i) => column(b.x0 + i, b.y0 - side, b.y0 - 1).sum > level || column(b.x0 + i, b.y1 + 1, b.y1 + side).sum > level) || [1, 2, 3].some((d) => column(Math.max(0, b.x0 - d), b.y0, b.y1).sum > level || column(Math.min(w - 1, b.x1 + d), b.y0, b.y1).sum > level);
    return { b, inner, alone: !outer };
  });
  const bare = all.filter((d) => d.alone);
  const width = Math.max(0, ...all.map((d) => d.inner.length));
  /** Übliche Tinte und Höhenlage je Spalte eines Strichs. */
  const usual = Array.from({ length: width }, (_, i) => {
    const seen = bare.flatMap((d) => d.inner[i] ?? []);
    return { sum: quantile(seen.map((c) => c.sum), 0.6), mid: quantile(bare.flatMap((d) => (d.inner[i] ? [d.inner[i].mid - d.b.y0] : [])), 0.5) };
  });
  const full = quantile(usual.map((u) => u.sum), 0.7);
  for (const { b, inner, alone } of all) {
    const hand = inner.map((c, i) => !alone && c.sum > usual[i]!.sum + Math.max(level, 0.3 * full) ||
      (!alone && bare.length > 4 && c.sum > 0.7 * full && usual[i]!.sum > 0.7 * full && Math.abs(c.mid - b.y0 - usual[i]!.mid) > 0.08 * SCALE));
    // Kleine Lücken schließen: Ein Bogen, der genau auf dem Strich liegt, unterscheidet sich dort kaum von ihm.
    let last = -1;
    hand.forEach((on, i) => {
      if (!on) return;
      if (last >= 0 && i - last <= 0.3 * SCALE) hand.fill(true, last, i);
      last = i;
    });
    hand.forEach((on, i) => {
      if (!on) for (let y = b.y0; y <= b.y1; y++) data[y * w + b.x0 + i] = 0;
    });
  }
}

/** Ein Strich, der ganz in einem Schreibstrich liegt, ist dessen Rest. */
const isDash = (s: Stroke, dashes: readonly Stroke[]): boolean =>
  dashes.some(([a, b]) => s.every(([x, y]) => x > a![0] - 0.3 * SCALE && x < b![0] + 0.3 * SCALE && Math.abs(y - a![1]) < 0.35 * SCALE));
