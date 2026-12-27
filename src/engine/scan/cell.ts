import { components, fillHoles, type Mask } from '../centerline/mask.ts';
import { applyH, type Homography } from '../imaging/homography.ts';
import { drawLine, type Field, field, type Rgba } from '../imaging/raster.ts';
import type { Point } from '../types.ts';
import type { Guide } from '../template/sheet.ts';

/** Farbtreues Bild eines Ausschnitts, je Kanal ein Feld. */
export type Channels = [Field, Field, Field];

/** Entzerrt einen Ausschnitt. `warp` zieht die Wölbung des Papiers ab. */
export function rectify(img: Rgba, h: Homography, warp: (p: Point) => Point, x: number, y: number, wMm: number, hMm: number, scale: number): Channels {
  const w = Math.round(wMm * scale);
  const rows = Math.round(hMm * scale);
  const out: Channels = [field(w, rows), field(w, rows), field(w, rows)];
  // Die Abbildung ist in 1-mm-Kacheln praktisch affin; die teure Rechnung reicht an den Rasterpunkten.
  const grid = Math.max(4, Math.round(scale));
  const gw = Math.ceil(w / grid) + 1;
  const gh = Math.ceil(rows / grid) + 1;
  const gx = new Float64Array(gw * gh);
  const gy = new Float64Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const q = applyH(h, warp([x + (i * grid) / scale, y + (j * grid) / scale]));
      gx[j * gw + i] = q[0];
      gy[j * gw + i] = q[1];
    }
  // Liegt die Quelle feiner auf als das Ziel, mittelt ein 2×2-Muster, sonst entstünde Moiré.
  const probe = Math.hypot(gx[1]! - gx[0]!, gy[1]! - gy[0]!) / grid;
  const sub = probe > 1.15 ? [0.25, 0.75] : [0.5];
  const weight = 1 / (sub.length * sub.length);
  const [r, g, b] = out;
  const d = img.data;
  const stride = img.w * 4;
  for (let py = 0; py < rows; py++)
    for (let px = 0; px < w; px++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (const oy of sub)
        for (const ox of sub) {
          const u = (px + ox) / grid;
          const v = (py + oy) / grid;
          const i = Math.floor(u);
          const j = Math.floor(v);
          const fu = u - i;
          const fv = v - j;
          const at = j * gw + i;
          const w00 = (1 - fu) * (1 - fv);
          const w10 = fu * (1 - fv);
          const w01 = (1 - fu) * fv;
          const w11 = fu * fv;
          const sx = gx[at]! * w00 + gx[at + 1]! * w10 + gx[at + gw]! * w01 + gx[at + gw + 1]! * w11 - 0.5;
          const sy = gy[at]! * w00 + gy[at + 1]! * w10 + gy[at + gw]! * w01 + gy[at + gw + 1]! * w11 - 0.5;
          const cx = sx < 0 ? 0 : sx > img.w - 1.001 ? img.w - 1.001 : sx;
          const cy = sy < 0 ? 0 : sy > img.h - 1.001 ? img.h - 1.001 : sy;
          const x0 = cx | 0;
          const y0 = cy | 0;
          const a = cx - x0;
          const c = cy - y0;
          const k = y0 * stride + x0 * 4;
          const p00 = (1 - a) * (1 - c);
          const p10 = a * (1 - c);
          const p01 = (1 - a) * c;
          const p11 = a * c;
          sr += d[k]! * p00 + d[k + 4]! * p10 + d[k + stride]! * p01 + d[k + stride + 4]! * p11;
          sg += d[k + 1]! * p00 + d[k + 5]! * p10 + d[k + stride + 1]! * p01 + d[k + stride + 5]! * p11;
          sb += d[k + 2]! * p00 + d[k + 6]! * p10 + d[k + stride + 2]! * p01 + d[k + stride + 6]! * p11;
        }
      const o = py * w + px;
      r.data[o] = sr * weight;
      g.data[o] = sg * weight;
      b.data[o] = sb * weight;
    }
  return out;
}

export const quantile = (v: ArrayLike<number>, q: number): number => {
  const s = Float32Array.from(v).sort();
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))]! : 0;
};

/** Papierhelligkeit je Kanal auf einem groben Raster; der helle Teil jeder Kachel ist Papier. */
export function paperLight(ch: Channels, scale: number): (channel: number, x: number, y: number) => number {
  const { w, h } = ch[0];
  const tile = Math.round(scale * 3.4);
  const gw = Math.max(1, Math.round(w / tile));
  const gh = Math.max(1, Math.round(h / tile));
  const maps = ch.map((f) => {
    const raw = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        const px: number[] = [];
        const cx = ((i + 0.5) * w) / gw;
        const cy = ((j + 0.5) * h) / gh;
        for (let y = Math.max(0, Math.floor(cy - tile * 0.8)); y < Math.min(h, cy + tile * 0.8); y += 3) for (let x = Math.max(0, Math.floor(cx - tile * 0.8)); x < Math.min(w, cx + tile * 0.8); x += 3) px.push(f.data[y * w + x]!);
        // Median der hellen Hälfte: unabhängig vom Rauschen und von den Hilfslinien.
        raw[j * gw + i] = quantile(px, 0.72);
      }
    return raw;
  });
  return (c, x, y) => {
    const u = Math.max(0, Math.min(gw - 1, (x * gw) / w - 0.5));
    const v = Math.max(0, Math.min(gh - 1, (y * gh) / h - 0.5));
    const i = Math.min(gw - 1, Math.floor(u));
    const j = Math.min(gh - 1, Math.floor(v));
    const i1 = Math.min(gw - 1, i + 1);
    const j1 = Math.min(gh - 1, j + 1);
    const m = maps[c]!;
    return (m[j * gw + i]! * (1 - u + i) + m[j * gw + i1]! * (u - i)) * (1 - v + j) + (m[j1 * gw + i]! * (1 - u + i) + m[j1 * gw + i1]! * (u - i)) * (v - j);
  };
}

/** Rechnet Helligkeit in Lichtverlust um (0 = Papier, 1 = schwarz): macht Licht und Schatten gleich. */
export function absorb(ch: Channels, scale: number): void {
  const light = paperLight(ch, scale);
  const { w, h } = ch[0];
  const step = 8;
  ch.forEach((f, c) => {
    for (let y = 0; y < h; y++) {
      let left = light(c, 0, y);
      for (let x0 = 0; x0 < w; x0 += step) {
        const right = light(c, x0 + step, y);
        for (let x = x0; x < Math.min(w, x0 + step); x++) {
          const paper = left + ((right - left) * (x - x0)) / step;
          f.data[y * w + x] = 1 - f.data[y * w + x]! / Math.max(8, paper);
        }
        left = right;
      }
    }
  });
}

export function gauss(f: Field, sigma: number): void {
  if (sigma < 0.3) return;
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const { w, h, data } = f;
  const tmp = new Float32Array(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += k[i + r]! * data[y * w + (x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i)]!;
      tmp[y * w + x] = v / sum;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += k[i + r]! * tmp[(y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i) * w + x]!;
      data[y * w + x] = v / sum;
    }
}

/**
 * Nimmt die gedruckten Hilfslinien weg: zeichnet jede dort nach, wo sie liegen muss, schätzt ihre Stärke aus
 * den Stellen ohne Tinte und zieht sie ab. Was darüberliegt, bleibt stehen.
 */
export function removeGuides(ch: Channels, guides: readonly Guide[], origin: Point, scale: number, blurPx: number): void {
  const { w, h } = ch[0];
  const pad = Math.ceil(blurPx * 2.5 + 3);
  for (const g of guides) {
    const a: Point = [(g.a[0] + origin[0]) * scale, (g.a[1] + origin[1]) * scale];
    const b: Point = [(g.b[0] + origin[0]) * scale, (g.b[1] + origin[1]) * scale];
    const half = (g.width * scale) / 2 + pad;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - half));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - half));
    const x1 = Math.min(w, Math.ceil(Math.max(a[0], b[0]) + half));
    const y1 = Math.min(h, Math.ceil(Math.max(a[1], b[1]) + half));
    if (x1 - x0 < 4 || y1 - y0 < 4) continue;
    const cover = field(x1 - x0, y1 - y0);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dash = g.dash ? g.dash * scale : len;
    for (let t = 0; t < len; t += dash * 2) {
      const at = (d: number): Point => [a[0] + ((b[0] - a[0]) * Math.min(d, len)) / len - x0, a[1] + ((b[1] - a[1]) * Math.min(d, len)) / len - y0];
      drawLine(cover, [at(t), at(t + dash)], g.width * scale);
    }
    gauss(cover, blurPx);
    let peak = 0;
    for (const v of cover.data) peak = Math.max(peak, v);
    if (peak <= 0) continue;
    for (const f of ch) {
      const ratio: number[] = [];
      for (let i = 0; i < cover.data.length; i++) {
        const c = cover.data[i]!;
        if (c > peak * 0.7) ratio.push(f.data[(y0 + Math.floor(i / cover.w)) * w + x0 + (i % cover.w)]! / c);
      }
      const amount = Math.max(0, Math.min(1, quantile(ratio, 0.45)));
      if (amount < 0.01) continue;
      for (let i = 0; i < cover.data.length; i++) {
        const c = cover.data[i]! * amount;
        if (c < 0.004) continue;
        const o = (y0 + Math.floor(i / cover.w)) * w + x0 + (i % cover.w);
        f.data[o] = 1 - (1 - f.data[o]!) / (1 - Math.min(0.9, c));
      }
    }
  }
}

/** Gleitendes Maximum über ein Quadrat der Kantenlänge 2r+1. */
export function dilate(f: Field, r: number): Float32Array {
  const { w, h, data } = f;
  const pass = (src: Float32Array, n: number, lines: number, step: number, lineStep: number): Float32Array => {
    const out = new Float32Array(src.length);
    const queue = new Int32Array(n);
    for (let l = 0; l < lines; l++) {
      const base = l * lineStep;
      let head = 0;
      let tail = 0;
      for (let i = 0; i < n + r; i++) {
        if (i < n) {
          const v = src[base + i * step]!;
          while (tail > head && src[base + queue[tail - 1]! * step]! <= v) tail--;
          queue[tail++] = i;
        }
        const c = i - r;
        if (c < 0) continue;
        while (queue[head]! < c - r) head++;
        out[base + c * step] = src[base + queue[head]! * step]!;
      }
    }
    return out;
  };
  return pass(pass(data, w, h, 1, w), h, w, w, 1);
}

export interface InkMask {
  mask: Mask;
  /** Höchste Deckung je übrig gebliebener Komponente, Mittelwert über ihre Fläche gewichtet. */
  strength: number;
}

/**
 * Trennt Tinte vom Papier. Die Schwelle folgt dem örtlichen Höchstwert: dünne, blasse Linien reißen nicht ab,
 * kräftige werden nicht dicker. Einzelne Rauschflecken fallen weg, weil keine Stelle in ihnen kräftig genug ist.
 */
export function inkMask(ink: Field, noise: number, pageInk: number, scale: number): InkMask {
  const { w, h, data } = ink;
  const local = dilate(ink, Math.round(scale * 0.45));
  const floor = Math.max(noise * 3.2, 0.1 * pageInk);
  const mask: Mask = { data: new Uint8Array(w * h), w, h };
  for (let i = 0; i < data.length; i++) if (data[i]! > floor && data[i]! > local[i]! * 0.45) mask.data[i] = 1;
  const need = Math.max(noise * 5.5, 0.3 * pageInk);
  let sum = 0;
  let area = 0;
  for (const c of components(mask)) {
    let peak = 0;
    for (const p of c.pixels) peak = Math.max(peak, data[p]!);
    if (peak < need || c.pixels.length < scale * scale * 0.02) for (const p of c.pixels) mask.data[p] = 0;
    else {
      sum += peak * c.pixels.length;
      area += c.pixels.length;
    }
  }
  fillHoles(mask, scale * scale * 0.012);
  return { mask, strength: area ? sum / area : 0 };
}

/** Behält nur Tinte, deren größerer Teil im Kästchen liegt; Überstand vom Nachbarn fällt weg. */
export function keepOwn(mask: Mask, own: { x0: number; y0: number; x1: number; y1: number }): { spills: boolean } {
  let spills = false;
  for (const c of components(mask)) {
    let inside = 0;
    for (const p of c.pixels) {
      const x = p % mask.w;
      const y = Math.floor(p / mask.w);
      if (x >= own.x0 && x < own.x1 && y >= own.y0 && y < own.y1) inside++;
    }
    const share = inside / c.pixels.length;
    if (share < 0.5) for (const p of c.pixels) mask.data[p] = 0;
    else if (c.minX <= 1 || c.minY <= 1 || c.maxX >= mask.w - 2 || c.maxY >= mask.h - 2) spills = true;
  }
  return { spills };
}
