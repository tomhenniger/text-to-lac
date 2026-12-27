import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sheetToMat } from '../../src/engine/geometry.ts';
import { applyH, type Homography, homography, invertH } from '../../src/engine/imaging/homography.ts';
import { shrink } from '../../src/engine/imaging/image.ts';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { blankRgba, type Rgba } from '../../src/engine/imaging/raster.ts';
import { readPlate } from '../../src/engine/plate/index.ts';
import { imager } from '../../src/engine/plate/lens.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Quad } from '../../src/engine/trace/sheet.ts';
import type { Point } from '../../src/engine/types.ts';
import { overlay } from './plate-one.ts';

/**
 * Echte Fotos der Platte. Sie liegen nicht im Repo; hier steht nur, was sie zeigen: Blattecken in Matten-mm ab hinten links
 * und die Bildkante der Rückseite. Bestimmt ohne die Erkennung: Kreuze und je drei Punkte an jeder Blattkante in vergrößerten
 * Ausschnitten von Hand abgelesen, eigene Ausgleichsrechnung, zuletzt ein starres A4 darüber (Unsicherheit 0,3 bis 0,5 mm).
 */
export const PHOTOS: readonly { file: string; turn: number; paper: string; corners: Quad }[] = [
  { file: 'IMG_8902.jpeg', turn: 0, paper: 'A4P', corners: [[39.81, 30.55], [249.8, 28.71], [252.39, 325.7], [42.4, 327.53]] },
  { file: 'IMG_8903.jpeg', turn: 2, paper: 'A4P', corners: [[53.64, 23.88], [263.63, 21.41], [267.12, 318.39], [57.13, 320.86]] },
];

interface Variant {
  name: string;
  /** Breite des hochkant liegenden Fotos in Pixeln. */
  width?: number;
  /** Abgeschnittener Anteil links, oben, rechts, unten. */
  crop?: [number, number, number, number];
  gain?: number;
  gamma?: number;
  quarter?: number;
  /** Zusätzliche Perspektive: Verschiebung der vier Bildecken als Anteil der Bildseiten. */
  warp?: number[];
  /** Ecken von Hand: der ganzen Platte mit einem Fehler in mm oder die der Klebefläche. */
  hand?: number | 'adhesive';
}

const tilt = (k: number): number[][] => [
  [k, 0, -k, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, -k, 0, k, 0],
  [0, k, 0, 0, 0, 0, 0, -k],
  [0, 0, 0, k, 0, -k, 0, 0],
];
export const VARIANTS: readonly Variant[] = [
  { name: 'Original' },
  ...[1125, 1500, 2000, 3000].map((width) => ({ name: `${Math.round((width * 4) / 3)} px lang`, width })),
  { name: 'beschnitten', width: 2400, crop: [0.04, 0.12, 0.03, 0.08] },
  { name: 'heller', width: 2400, gain: 1.3 },
  { name: 'viel heller', width: 2400, gain: 1.6 },
  { name: 'dunkler', width: 2400, gain: 0.6 },
  { name: 'viel dunkler', width: 2400, gain: 0.35 },
  { name: 'flauer', width: 2400, gamma: 0.6 },
  { name: 'härter', width: 2400, gamma: 1.6 },
  ...[1, 2, 3].map((quarter) => ({ name: `um ${quarter * 90}° gedreht`, width: 2400, quarter })),
  ...[0.06, 0.12].flatMap((k) => tilt(k).map((warp, i) => ({ name: `Perspektive ${['vorn', 'hinten', 'links', 'rechts'][i]} ${k * 100} %`, width: 2400, warp }))),
  ...[0, 4, 8].map((hand) => ({ name: `Ecken von Hand, ${hand} mm daneben`, width: 2400, hand })),
  { name: 'Ecken der Klebefläche', width: 2400, hand: 'adhesive' },
  ...Array.from({ length: 12 }, (_, i): Variant => {
    const rng = rngAt(4711, i);
    const span = (a: number, b: number): number => a + (b - a) * rng();
    return { name: `ausgelost ${i}`, width: Math.round(span(1125, 3400)), crop: [span(0, 0.04), span(0, 0.12), span(0, 0.03), span(0, 0.08)], gain: span(0.45, 1.4), gamma: span(0.7, 1.4), quarter: Math.floor(rng() * 4), warp: Array.from({ length: 8 }, () => span(-0.05, 0.05)) };
  }),
];

export interface PhotoScore {
  file: string;
  name: string;
  asked: string[];
  doubts: string[];
  turnOk: boolean;
  sheets: number;
  /** Abstand jeder Blattecke von der wahren in mm, ab hinten links. */
  off: number[] | null;
  estimate: number | null;
  ok: boolean;
  ms: number;
}

/** Entpackt mit ImageMagick, gedreht nach EXIF. PAM stellt Breite und Höhe in den Kopf. */
export function decode(path: string): Rgba {
  const raw = execFileSync('magick', [path, '-auto-orient', '-depth', '8', '-alpha', 'on', 'pam:-'], { maxBuffer: 2 ** 30 });
  const start = raw.indexOf('ENDHDR\n') + 7;
  const header = raw.subarray(0, start).toString();
  const size = (key: string): number => Number(new RegExp(`${key} (\\d+)`).exec(header)![1]);
  return { w: size('WIDTH'), h: size('HEIGHT'), data: new Uint8ClampedArray(raw.buffer, raw.byteOffset + start, size('WIDTH') * size('HEIGHT') * 4) };
}

/** Bild neu abgetastet: `back` bildet Pixel des Ergebnisses auf das Foto ab. */
function resample(img: Rgba, w: number, h: number, back: (x: number, y: number) => Point): Rgba {
  const out = blankRgba(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [a, b] = back(x + 0.5, y + 0.5);
      const u = Math.max(0, Math.min(img.w - 1.001, a - 0.5));
      const v = Math.max(0, Math.min(img.h - 1.001, b - 0.5));
      const [x0, y0] = [Math.floor(u), Math.floor(v)];
      const i = (y0 * img.w + x0) * 4;
      const r = img.w * 4;
      for (let c = 0; c < 3; c++) out.data[(y * w + x) * 4 + c] = (img.data[i + c]! * (1 - u + x0) + img.data[i + 4 + c]! * (u - x0)) * (1 - v + y0) + (img.data[i + r + c]! * (1 - u + x0) + img.data[i + r + 4 + c]! * (u - x0)) * (v - y0);
    }
  return out;
}

function vary(photo: Rgba, v: Variant): Rgba {
  let img = photo;
  if (v.warp) {
    const { w, h } = img;
    const rect: Point[] = [[0, 0], [w, 0], [w, h], [0, h]];
    // Die Ecken wandern nach innen oder außen; was dadurch leer bliebe, wiederholt den Bildrand.
    const m = invertH(homography(rect, rect.map(([x, y], i): Point => [x + v.warp![i * 2]! * w, y + v.warp![i * 2 + 1]! * h])) as Homography);
    img = resample(img, w, h, (x, y) => applyH(m, [x, y]));
  }
  if (v.crop) {
    const [l, t, r, b] = v.crop;
    const src = img;
    img = resample(src, Math.round(src.w * (1 - l - r)), Math.round(src.h * (1 - t - b)), (x, y) => [x + Math.round(src.w * l), y + Math.round(src.h * t)]);
  }
  if (v.quarter) {
    const src = img;
    const [w, h] = v.quarter % 2 ? [src.h, src.w] : [src.w, src.h];
    img = resample(src, w, h, (x, y) => (v.quarter === 1 ? [y, src.h - x] : v.quarter === 2 ? [src.w - x, src.h - y] : [src.w - y, x]));
  }
  if (v.gain || v.gamma) {
    const curve = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255) ** (v.gamma ?? 1) * (v.gain ?? 1));
    img = { ...img, data: img.data.map((c, i) => (i % 4 === 3 ? c : curve[c]!)) };
  }
  return img;
}

export async function scorePhoto(full: Rgba, photo: (typeof PHOTOS)[number], v: Variant, out?: URL): Promise<PhotoScore> {
  const img = vary(v.width ? shrink(full, Math.round((v.width * full.h) / full.w)) : full, v);
  let corners: Quad | undefined;
  if (v.hand !== undefined) {
    // Für die Handecken genügt die Linse der automatischen Lesung; ihre Lage ist im selben Lauf gegen die Wahrheit geprüft.
    const lens = readPlate(img).lens;
    if (lens) {
      const rng = rngAt(99, photo.turn);
      const rect: Point[] = v.hand === 'adhesive' ? [[-5, -4.5], [305, -4.5], [305, 304], [-5, 304]] : [[-17.5, -21.7], [317.5, -21.7], [317.5, 324.8], [-17.5, 324.8]];
      corners = rect.map((p): Point => {
        const a = rng() * 2 * Math.PI;
        const d = v.hand === 'adhesive' ? 0 : (v.hand as number);
        const [x, y] = imager(lens)([p[0] + d * Math.cos(a), p[1] + d * Math.sin(a)]);
        return [x / img.w, y / img.h];
      }) as Quad;
    }
  }
  const t = process.cpuUsage().user;
  const r = readPlate(img, { corners });
  const ms = Math.round((process.cpuUsage().user - t) / 1000);
  const sheet = r.sheets[0];
  const mine = sheet && ([[0, 0], [sheet.pose.w, 0], [sheet.pose.w, sheet.pose.h], [0, sheet.pose.h]] as Point[]).map(sheetToMat(sheet.pose));
  const off = mine ? photo.corners.map((c) => Math.min(...mine.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))) : null;
  const doubts = r.sheets.flatMap((s) => s.doubts);
  const turnOk = r.turn === (photo.turn + (v.quarter ?? 0)) % 4;
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(new URL(`${photo.file.replace(/\.\w+$/, '')}-${v.name.replace(/\W+/g, '-')}.png`, out), await encodePng(overlay(img, r)));
  }
  return { file: photo.file, name: v.name, asked: r.ask, doubts, turnOk, sheets: r.sheets.length, off, estimate: sheet?.error ?? null, ms, ok: !r.ask.length && !doubts.length && turnOk && r.sheets.length === 1 && sheet!.pose.preset === photo.paper && Math.max(...off!) < 1 };
}

/** So viele Prozesse teilen sich die Abwandlungen eines Fotos; jeder entpackt es nur einmal. */
export const PARTS = 3;
if (process.argv[1] === import.meta.filename) {
  const [dir, i, out] = [process.argv[2]!, Number(process.argv[3]), process.argv[4]];
  const photo = PHOTOS[Math.floor(i / PARTS)]!;
  const path = join(dir, photo.file);
  const full = existsSync(path) ? decode(path) : null;
  const rows: PhotoScore[] = [];
  for (const [k, v] of VARIANTS.entries()) if (full && k % PARTS === i % PARTS) rows.push(await scorePhoto(full, photo, v, out ? new URL(out) : undefined));
  console.log(JSON.stringify(rows));
}
