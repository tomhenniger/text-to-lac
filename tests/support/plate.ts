import { blankRgba, drawLine, field, type Field, fillPolygons, type Rgba } from '../../src/engine/imaging/raster.ts';
import { PLATE } from '../../src/engine/plate/mat.ts';
import { plainLettering } from '../../src/engine/lettering.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Rgb } from '../../src/engine/template/sheet.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { gaussianNoise } from './synth.ts';

/**
 * Nachbau der Platte nach Fotos des A2L-Sets (Dezember 2026) in Matten-mm: schwarze Matte, helle Kreuze alle 15 mm,
 * vier Zielscheiben, Schriftfelder am Rand. Bewusst hier und nicht in der Engine, damit der Test nicht sich selbst prüft.
 */
export interface MatLook {
  base: Rgb;
  print: Rgb;
  pitch: number;
  marks: 'crosses' | 'lines' | 'none';
  /** Zielscheiben und Schriftfelder. */
  labels: boolean;
  /** Auch vorn ein Schriftfeld: Dann verrät nichts mehr, wo hinten ist. */
  front?: boolean;
}
export const REAL_MAT: MatLook = { base: [26, 26, 28], print: [205, 205, 208], pitch: 15, marks: 'crosses', labels: true };

export interface PaperPrint {
  lines?: { a: Point; b: Point; width: number; rgb: Rgb; dots?: number }[];
  texts?: { x: number; y: number; size: number; text: string }[];
}
export interface SheetPose {
  w: number;
  h: number;
  /** Mitte auf der Matte und Drehung im Uhrzeigersinn. */
  x: number;
  y: number;
  rotation: number;
  rgb: Rgb;
  /** Höhe der Wellen in mm. */
  wave?: number;
  print?: PaperPrint;
}
export interface PlateShot {
  sheets: SheetPose[];
  look?: Partial<MatLook>;
  /** Bildbreite; das Bild ist 3:4 hochkant. */
  width?: number;
  /** Kamera über der Matte in mm: Standort, Höhe, Blickpunkt, Drehung um die Blickachse. */
  eye?: [number, number, number];
  aim?: Point;
  roll?: number;
  /** Halber Öffnungswinkel als Tangens über die Bildbreite. */
  view?: number;
  /** Radiale Verzeichnung (Brown): Abweichung am Bildrand, −0,02 = 2 % tonnenförmig. */
  k1?: number;
  k2?: number;
  desk?: Rgb;
  light?: [number, number, number, number];
  /** Weicher Schatten als Kreis auf der Platte: Mitte, Radius, Resthelligkeit. */
  shadow?: { x: number; y: number; r: number; dim: number };
  /** Spiegelung einer Lampe auf der Folie. */
  glare?: { x: number; y: number; r: number; add: number };
  blur?: number;
  noise?: number;
  seed?: number;
}

const T = 6;
const ORIGIN: Point = [PLATE.minX - 1, PLATE.minY - 1];

function matTexture(look: MatLook): { ink: Field; plate: Field } {
  const w = Math.ceil((PLATE.maxX - PLATE.minX + 2) * T);
  const h = Math.ceil((PLATE.maxY - PLATE.minY + 2) * T);
  const [ink, plate] = [field(w, h), field(w, h)];
  const m = ([x, y]: Point): Point => [(x - ORIGIN[0]) * T, (y - ORIGIN[1]) * T];
  const area = (f: Field, ...pts: Point[]): void => fillPolygons(f, [pts.map(m)]);
  const box = (f: Field, x: number, y: number, bw: number, bh: number): void => area(f, [x, y], [x + bw, y], [x + bw, y + bh], [x, y + bh]);
  const line = (a: Point, b: Point, width = 0.5): void => drawLine(ink, [m(a), m(b)], width * T);
  const { minX: l, minY: t, maxX: r, maxY: b } = PLATE;
  // Hinten zwei Laschen, vorn eine Griffleiste mit Aussparung.
  area(plate, [l, t], [l + 35, t], [l + 40, t + 5], [r - 40, t + 5], [r - 35, t], [r, t], [r, b - 6], [r - 5, b], [r - 118, b], [r - 126, b - 12], [l + 126, b - 12], [l + 118, b], [l + 5, b], [l, b - 6]);
  const n = Math.round(300 / look.pitch);
  if (look.marks === 'crosses')
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const [x, y] = [i * look.pitch, j * look.pitch];
        const arm = 2.6;
        line([Math.max(0, x - arm), y], [Math.min(300, x + arm), y]);
        line([x, Math.max(0, y - arm)], [x, Math.min(300, y + arm)]);
      }
  if (look.marks === 'lines')
    for (let i = 0; i <= n; i++) {
      line([i * look.pitch, 0], [i * look.pitch, 300], 0.35);
      line([0, i * look.pitch], [300, i * look.pitch], 0.35);
    }
  if (look.labels) {
    const dots = (a: Point, z: Point): void => {
      const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
      for (let d = 0; d < len; d += 1.6) line([a[0] + ((z[0] - a[0]) * d) / len, a[1] + ((z[1] - a[1]) * d) / len], [a[0] + ((z[0] - a[0]) * (d + 0.7)) / len, a[1] + ((z[1] - a[1]) * (d + 0.7)) / len], 0.35);
    };
    dots([0, 15], [300, 15]);
    dots([0, 45], [300, 45]);
    for (const [a, z] of [[[75, 75], [225, 75]], [[225, 75], [225, 225]], [[225, 225], [75, 225]], [[75, 225], [75, 75]]] as [Point, Point][]) dots(a, z);
    for (const cx of [45, 255])
      for (const cy of [45, 255]) {
        const arc = (r0: number, a0: number, a1: number): Point[] => Array.from({ length: 13 }, (_, i) => [cx + r0 * Math.cos(a0 + ((a1 - a0) * i) / 12), cy + r0 * Math.sin(a0 + ((a1 - a0) * i) / 12)]);
        for (const q of [0.5, 1.5]) area(ink, [cx, cy], ...arc(7, q * Math.PI, (q + 0.5) * Math.PI));
        for (let q = 0; q < 24; q++) drawLine(ink, [m([cx + 7 * Math.cos((q * Math.PI) / 12), cy + 7 * Math.sin((q * Math.PI) / 12)]), m([cx + 7 * Math.cos(((q + 1) * Math.PI) / 12), cy + 7 * Math.sin(((q + 1) * Math.PI) / 12)])], 0.5 * T);
      }
    for (const [a, len] of [[89, 36], [128, 44], [175, 35]] as const) {
      box(ink, a, -12, len, 6.5);
      box(ink, -12, a, 6.5, len);
      if (look.front) box(ink, a, 305.5, len, 6.5);
      box(ink, 305.5, a, 6.5, len);
    }
    for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) box(ink, 285 + i * 1.9, -16 + j * 1.9, 1.9, 1.9);
    for (const x of [-8.5, 307]) area(ink, [x - 2.5, 296], [x, 292], [x + 2.5, 296], [x + 2.5, 300], [x - 2.5, 300]);
    box(ink, 35, 315, 60, 6);
    box(ink, 205, 315, 60, 6);
  }
  return { ink, plate };
}

function sheetTexture(s: SheetPose): Rgba {
  const img = blankRgba(Math.ceil(s.w * T), Math.ceil(s.h * T), s.rgb);
  const put = (f: Field, rgb: Rgb): void => {
    f.data.forEach((c, i) => {
      if (c) for (let k = 0; k < 3; k++) img.data[i * 4 + k] = img.data[i * 4 + k]! * (1 - c * (1 - rgb[k]! / 255));
    });
  };
  for (const l of s.print?.lines ?? []) {
    const f = field(img.w, img.h);
    const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    const at = (d: number): Point => [(l.a[0] + ((l.b[0] - l.a[0]) * d) / len) * T, (l.a[1] + ((l.b[1] - l.a[1]) * d) / len) * T];
    if (l.dots) for (let d = 0; d < len; d += l.dots) drawLine(f, [at(d), at(Math.min(len, d + 0.01))], l.width * T);
    else drawLine(f, [at(0), at(len)], l.width * T);
    put(f, l.rgb);
  }
  if (s.print?.texts?.length) {
    const f = field(img.w, img.h);
    for (const t of s.print.texts) for (const st of plainLettering(t.text, t.size).strokes) drawLine(f, st.map(([x, y]): Point => [(x + t.x) * T, (y + t.y - t.size) * T]), Math.max(0.25, t.size * 0.12) * T);
    put(f, [30, 30, 30]);
  }
  return img;
}

/** Ecken eines Blatts in Matten-mm, oben links zuerst. */
export function cornersOf(s: SheetPose): [Point, Point, Point, Point] {
  const a = (s.rotation * Math.PI) / 180;
  const at = (u: number, v: number): Point => [s.x + u * Math.cos(a) - v * Math.sin(a), s.y + u * Math.sin(a) + v * Math.cos(a)];
  return [at(-s.w / 2, -s.h / 2), at(s.w / 2, -s.h / 2), at(s.w / 2, s.h / 2), at(-s.w / 2, s.h / 2)];
}

/** Lochkamera mit Verzeichnung über der Platte, ein Strahl je Bildpunkt. */
export function photographPlate(shot: PlateShot): { image: Rgba; toImage: (p: Point) => Point } {
  const look = { ...REAL_MAT, ...shot.look };
  const w = shot.width ?? 2100;
  const h = Math.round((w * 4) / 3);
  const eye = shot.eye ?? [150, 165, 560];
  const aim = shot.aim ?? [150, 152];
  const roll = ((shot.roll ?? 0) * Math.PI) / 180;
  const view = shot.view ?? 0.36;
  const [k1, k2] = [shot.k1 ?? 0, shot.k2 ?? 0];
  // Blickachse nach unten, Bild-x etwa Matten-x.
  const f = norm([aim[0] - eye[0], aim[1] - eye[1], -eye[2]]);
  const side = norm(cross(f, [0, -1, 0]));
  const right = side[0] < 0 ? side.map((v) => -v) as V3 : side;
  const down = cross(f, right)[1] < 0 ? cross(right, f) : cross(f, right);
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
  const rx = right.map((v, i) => v * cr + down[i]! * sr) as V3;
  const ry = right.map((v, i) => -v * sr + down[i]! * cr) as V3;
  const half = Math.hypot(1, h / w);
  /** Verzeichnet → gerade, durch Festpunktschritte; Radius relativ zur halben Bilddiagonale. */
  const undistort = (x: number, y: number): Point => {
    let [u, v] = [x, y];
    for (let i = 0; i < 6; i++) {
      const r2 = (u * u + v * v) / (half * half);
      const k = 1 + k1 * r2 + k2 * r2 * r2;
      [u, v] = [x / k, y / k];
    }
    return [u, v];
  };
  const mat = matTexture(look);
  const papers = shot.sheets.map((s) => ({ s, tex: sheetTexture(s), a: (s.rotation * Math.PI) / 180 }));
  const desk = shot.desk ?? [196, 197, 200];
  const light = shot.light ?? [1, 0.95, 0.85, 0.92];
  const noise = gaussianNoise(rngAt(shot.seed ?? 1, 5));
  const out = blankRgba(w, h);
  const planes = [0, 1, 2].map(() => new Float32Array(w * h));
  const smooth = (d: number): number => (d <= 0 ? 1 : d >= 1 ? 0 : 1 - d * d * (3 - 2 * d));
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const [u, v] = undistort(((px + 0.5) / w) * 2 - 1, (((py + 0.5) / h) * 2 - 1) * (h / w));
      const dir = [0, 1, 2].map((i) => f[i]! + (rx[i]! * u + ry[i]! * v) * view);
      const hit = (z: number): Point => {
        const t = (z - eye[2]) / dir[2]!;
        return [eye[0] + dir[0]! * t, eye[1] + dir[1]! * t];
      };
      const ground = hit(0);
      let rgb: Rgb = desk;
      let gloss = 0;
      const plate = tap(mat.plate, (ground[0] - ORIGIN[0]) * T, (ground[1] - ORIGIN[1]) * T);
      if (plate > 0) {
        const ink = tap(mat.ink, (ground[0] - ORIGIN[0]) * T, (ground[1] - ORIGIN[1]) * T);
        rgb = [0, 1, 2].map((c) => desk[c]! * (1 - plate) + plate * (look.base[c]! * (1 - ink) + look.print[c]! * ink)) as Rgb;
        gloss = plate;
      }
      for (const { s, tex, a } of papers) {
        const local = (p: Point): Point => [(p[0] - s.x) * Math.cos(a) + (p[1] - s.y) * Math.sin(a) + s.w / 2, -(p[0] - s.x) * Math.sin(a) + (p[1] - s.y) * Math.cos(a) + s.h / 2];
        let q = local(ground);
        if (s.wave) for (let i = 0; i < 3; i++) q = local(hit(s.wave * (0.5 + 0.5 * Math.sin((q[0] / s.w) * 5 + (q[1] / s.h) * 3))));
        if (q[0] < 0 || q[1] < 0 || q[0] >= s.w || q[1] >= s.h) continue;
        rgb = tapRgb(tex, q[0] * T, q[1] * T);
        gloss = 0;
      }
      const [lu, lv] = [px / w, py / h];
      let shade = (light[0] * (1 - lu) + light[1] * lu) * (1 - lv) + (light[3] * (1 - lu) + light[2] * lu) * lv;
      if (shot.shadow) shade *= 1 - (1 - shot.shadow.dim) * smooth((Math.hypot(ground[0] - shot.shadow.x, ground[1] - shot.shadow.y) - shot.shadow.r) / 18 + 0.5);
      const glare = shot.glare ? gloss * shot.glare.add * smooth(Math.hypot(ground[0] - shot.glare.x, ground[1] - shot.glare.y) / shot.glare.r) : 0;
      for (let c = 0; c < 3; c++) planes[c]![py * w + px] = rgb[c]! * shade + glare;
    }
  const sigma = shot.blur ?? 0.9;
  for (const p of planes) fastBlur(p, w, h, sigma);
  const amount = shot.noise ?? 2.5;
  for (let i = 0; i < w * h; i++) {
    const common = noise() * amount;
    for (let c = 0; c < 3; c++) out.data[i * 4 + c] = planes[c]![i]! + common + (c - 1) * 0.3 * common;
  }
  const toImage = (p: Point): Point => {
    const d = [p[0] - eye[0], p[1] - eye[1], -eye[2]];
    const z = d.reduce((s, v, i) => s + v * f[i]!, 0);
    const [u, v] = [rx, ry].map((ax) => d.reduce((s, q, i) => s + q * ax[i]!, 0) / z / view) as [number, number];
    const r2 = (u * u + v * v) / (half * half);
    const k = 1 + k1 * r2 + k2 * r2 * r2;
    return [((u * k + 1) / 2) * w, ((v * k * (w / h) + 1) / 2) * h];
  };
  return { image: out, toImage };
}

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return a.map((v) => v / l) as V3;
};

function tap(f: Field, x: number, y: number): number {
  const u = x - 0.5;
  const v = y - 0.5;
  if (u < 0 || v < 0 || u >= f.w - 1 || v >= f.h - 1) return 0;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const i = y0 * f.w + x0;
  const [a, b] = [u - x0, v - y0];
  return (f.data[i]! * (1 - a) + f.data[i + 1]! * a) * (1 - b) + (f.data[i + f.w]! * (1 - a) + f.data[i + f.w + 1]! * a) * b;
}
function tapRgb(img: Rgba, x: number, y: number): Rgb {
  const u = Math.max(0, Math.min(img.w - 1.001, x - 0.5));
  const v = Math.max(0, Math.min(img.h - 1.001, y - 0.5));
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const i = (y0 * img.w + x0) * 4;
  const s = img.w * 4;
  const [a, b] = [u - x0, v - y0];
  return [0, 1, 2].map((c) => (img.data[i + c]! * (1 - a) + img.data[i + 4 + c]! * a) * (1 - b) + (img.data[i + s + c]! * (1 - a) + img.data[i + s + 4 + c]! * a) * b) as Rgb;
}
/** Zweimal gleitendes Mittel über drei Punkte reicht für die Unschärfe einer Handykamera. */
function fastBlur(d: Float32Array, w: number, h: number, sigma: number): void {
  const k = Math.min(0.33, (sigma * sigma) / 4);
  for (let pass = 0; pass < (sigma > 1.1 ? Math.ceil((sigma * sigma) / 0.66) : 2); pass++) {
    const [n, step, lines] = pass % 2 ? [h, w, w] : [w, 1, h];
    for (let r = 0; r < 2; r++) {
      const [nn, ss, ll] = r ? [step === 1 ? h : w, step === 1 ? w : 1, step === 1 ? w : h] : [n, step, lines];
      for (let l = 0; l < ll; l++) {
        const base = l * (ss === 1 ? w : 1);
        let prev = d[base]!;
        for (let i = 1; i < nn - 1; i++) {
          const at = base + i * ss;
          const cur = d[at]!;
          d[at] = cur + k * (prev + d[at + ss]! - 2 * cur);
          prev = cur;
        }
      }
    }
  }
}

const GREY: Rgb = [70, 70, 70];
const BLUE: Rgb = [150, 185, 220];
export const ruled = (w: number, h: number, spacing: number, top: number): PaperPrint => ({ lines: Array.from({ length: Math.floor((h - top - 6) / spacing) + 1 }, (_, i) => ({ a: [0, top + i * spacing], b: [w, top + i * spacing], width: 0.25, rgb: BLUE })) });
export const squared = (w: number, h: number, spacing: number): PaperPrint => ({
  lines: [
    ...Array.from({ length: Math.floor(h / spacing) }, (_, i): { a: Point; b: Point; width: number; rgb: Rgb } => ({ a: [0, (i + 1) * spacing], b: [w, (i + 1) * spacing], width: 0.2, rgb: BLUE })),
    ...Array.from({ length: Math.floor(w / spacing) }, (_, i): { a: Point; b: Point; width: number; rgb: Rgb } => ({ a: [(i + 1) * spacing, 0], b: [(i + 1) * spacing, h], width: 0.2, rgb: BLUE })),
  ],
});
export const rect = (x: number, y: number, w: number, h: number, width = 0.3): NonNullable<PaperPrint['lines']> =>
  ([[[x, y], [x + w, y]], [[x + w, y], [x + w, y + h]], [[x + w, y + h], [x, y + h]], [[x, y + h], [x, y]]] as [Point, Point][]).map(([a, b]) => ({ a, b, width, rgb: GREY }));
export const rule = (x: number, y: number, w: number, dots?: number): NonNullable<PaperPrint['lines']>[number] => ({ a: [x, y], b: [x + w, y], width: dots ? 0.4 : 0.3, rgb: GREY, ...(dots && { dots }) });
export type { Stroke };
