import { type Rng, rngAt, spread } from '../../src/engine/rng.ts';
import { blankRgba, drawLine, field, type Field, fillPolygons, type Rgba } from '../../src/engine/imaging/raster.ts';
import type { PageArt, Rgb } from '../../src/engine/template/sheet.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import type { LegacyFont, LegacyLayout } from './legacy.ts';

export interface Camera {
  /** Auflösung auf dem Blatt. */
  pxPerMm: number;
  rotation: number;
  /** Perspektive: Verkürzung der Gegenseite, 0 = Scanner. */
  tiltX: number;
  tiltY: number;
  /** Wölbung des Papiers in mm. */
  bend: number;
  blurPx: number;
  noise: number;
  /** Helligkeit in den Ecken relativ zur hellsten Stelle. */
  light: [tl: number, tr: number, br: number, bl: number];
  paper: Rgb;
  /** Farbe des Tischs um das Blatt; ohne Angabe setzt sich das Papier fort. */
  table?: Rgb;
}

export const SCANNER: Camera = { pxPerMm: 11.81, rotation: 0.4, tiltX: 0, tiltY: 0, bend: 0, blurPx: 0.5, noise: 2, light: [1, 1, 1, 1], paper: [250, 250, 248] };

export interface Ink {
  rgb: Rgb;
  width: number;
}

/** Abbildung Blatt-mm → Bildpixel samt Bildgröße. */
export function project(cam: Camera, w: number, h: number): { map: (p: Point) => Point; w: number; h: number; scaleAt: (p: Point) => number } {
  const a = (cam.rotation * Math.PI) / 180;
  const raw = ([x, y]: Point): Point => {
    const bx = x + cam.bend * 0.35 * Math.sin((y / h) * Math.PI * 1.3);
    const by = y + cam.bend * Math.sin((x / w) * Math.PI);
    const u = bx - w / 2;
    const v = by - h / 2;
    const z = 1 + (cam.tiltX * u) / w + (cam.tiltY * v) / h;
    const s = cam.pxPerMm / z;
    return [(u * Math.cos(a) - v * Math.sin(a)) * s, (u * Math.sin(a) + v * Math.cos(a)) * s];
  };
  const edge: Point[] = [];
  for (let t = 0; t <= 1; t += 0.05) edge.push(raw([w * t, 0]), raw([w * t, h]), raw([0, h * t]), raw([w, h * t]));
  const margin = cam.tiltX || cam.tiltY || cam.bend ? 60 : 4;
  const minX = Math.min(...edge.map((p) => p[0])) - margin;
  const minY = Math.min(...edge.map((p) => p[1])) - margin;
  const map = (p: Point): Point => {
    const q = raw(p);
    return [q[0] - minX, q[1] - minY];
  };
  return {
    map,
    w: Math.ceil(Math.max(...edge.map((p) => p[0])) - minX + margin),
    h: Math.ceil(Math.max(...edge.map((p) => p[1])) - minY + margin),
    scaleAt: (p) => {
      const q = map(p);
      const r = map([p[0] + 1, p[1]]);
      return Math.hypot(q[0] - r[0], q[1] - r[1]);
    },
  };
}

export function gaussianNoise(r: Rng): () => number {
  let spare = 0;
  let has = false;
  return () => {
    if (has) {
      has = false;
      return spare;
    }
    const m = Math.sqrt(-2 * Math.log(1 - r()));
    const t = 2 * Math.PI * r();
    spare = m * Math.sin(t);
    has = true;
    return m * Math.cos(t);
  };
}

export function blur(f: Field, sigma: number): void {
  if (sigma <= 0) return;
  const r = Math.max(1, Math.ceil(sigma * 2.5));
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const tmp = new Float32Array(Math.max(f.w, f.h));
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += k[i + r]! * f.data[y * f.w + Math.min(f.w - 1, Math.max(0, x + i))]!;
      tmp[x] = v / sum;
    }
    f.data.set(tmp.subarray(0, f.w), y * f.w);
  }
  for (let x = 0; x < f.w; x++) {
    for (let y = 0; y < f.h; y++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += k[i + r]! * f.data[Math.min(f.h - 1, Math.max(0, y + i)) * f.w + x]!;
      tmp[y] = v / sum;
    }
    for (let y = 0; y < f.h; y++) f.data[y * f.w + x] = tmp[y]!;
  }
}

/** Fotografiert ein Blatt: Druck und Tinte dunkeln das Papier multiplikativ ab, dann Unschärfe, Licht, Rauschen. */
export function photograph(art: PageArt, ink: { strokes: Stroke[]; ink: Ink }[], cam: Camera, seed: number, labelFont?: LegacyFont): Rgba {
  const cameraView = project(cam, art.w, art.h);
  const { w, h, map, scaleAt } = cameraView;
  const layers: { cover: Field; rgb: Rgb }[] = [];
  const layerFor = (rgb: Rgb): Field => {
    let l = layers.find((x) => x.rgb.join() === rgb.join());
    if (!l) {
      l = { cover: field(w, h), rgb };
      layers.push(l);
    }
    return l.cover;
  };
  // Lange gerade Linien müssen der Wölbung folgen.
  const bendLine = (a: Point, b: Point): Stroke => {
    const n = cam.bend ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)) : 1;
    return Array.from({ length: n + 1 }, (_, i) => map([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]));
  };
  for (const r of art.rects)
    fillPolygons(layerFor(r.rgb), [
      [...bendLine([r.x, r.y], [r.x + r.w, r.y]), ...bendLine([r.x + r.w, r.y], [r.x + r.w, r.y + r.h]), ...bendLine([r.x + r.w, r.y + r.h], [r.x, r.y + r.h]), ...bendLine([r.x, r.y + r.h], [r.x, r.y])],
    ]);
  for (const l of art.lines) {
    const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    const step = l.dash ? l.dash * 2 : len;
    for (let t = 0; t < len; t += step) {
      const at = (d: number): Point => [l.a[0] + ((l.b[0] - l.a[0]) * d) / len, l.a[1] + ((l.b[1] - l.a[1]) * d) / len];
      const s = bendLine(at(t), at(Math.min(len, t + (l.dash ?? len))));
      drawLine(layerFor(l.rgb), s, l.width * scaleAt(l.a));
    }
  }
  if (labelFont)
    for (const t of art.texts) {
      const mm = (t.size * 0.3528 * 0.72) / labelFont.capheight;
      let x = t.x;
      for (const ch of t.text) {
        const g = labelFont.glyphs[ch];
        if (!g) continue;
        for (const s of g.strokes) drawLine(layerFor(t.rgb), s.map(([gx, gy]) => map([x + gx * mm, t.y - gy * mm])), t.size * 0.03 * scaleAt([t.x, t.y]));
        x += g.adv * mm;
      }
    }
  for (const { strokes, ink: i } of ink) for (const s of strokes) drawLine(layerFor(i.rgb), s.map(map), i.width * scaleAt(s[0]!));

  const channels = [0, 1, 2].map(() => field(w, h, 1));
  for (const l of layers)
    for (let i = 0; i < l.cover.data.length; i++) {
      const c = l.cover.data[i]!;
      if (c) for (let k = 0; k < 3; k++) channels[k]!.data[i]! *= 1 - c * (1 - l.rgb[k]! / 255);
    }
  const out = blankRgba(w, h);
  const inside = field(w, h, cam.table ? 0 : 1);
  if (cam.table) fillPolygons(inside, [[...bendLine([0, 0], [art.w, 0]), ...bendLine([art.w, 0], [art.w, art.h]), ...bendLine([art.w, art.h], [0, art.h]), ...bendLine([0, art.h], [0, 0])]]);
  const noise = gaussianNoise(rngAt(seed, 77));
  const [tl, tr, br, bl] = cam.light;
  for (const c of channels) blur(c, cam.blurPx);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const light = (tl * (1 - u) + tr * u) * (1 - v) + (bl * (1 - u) + br * u) * v;
      const common = noise() * cam.noise;
      const i = y * w + x;
      for (let k = 0; k < 3; k++) out.data[i * 4 + k] = (cam.paper[k]! * channels[k]!.data[i]! * inside.data[i]! + (cam.table?.[k] ?? 0) * (1 - inside.data[i]!)) * light + common + noise() * cam.noise * 0.5;
    }
  return out;
}

/** Druckbild der v1-Vorlage, nachgebaut aus tools/handschrift_vorlage.py. */
export function legacyArt(l: LegacyLayout, page: number): PageArt {
  const g = (v: number): Rgb => [v * 255, v * 255, v * 255];
  const art: PageArt = { w: l.page_w, h: l.page_h, rects: [], lines: [], texts: [] };
  for (const [x, y] of l.marker.positions) art.rects.push({ x, y, w: l.marker.size, h: l.marker.size, rgb: g(0) });
  const id = l.pageid;
  for (let b = 0; b < id.bits; b++) art.rects.push({ x: id.x + b * (id.box + id.gap), y: id.y, w: id.box, h: id.box, rgb: g(((page + 1) >> b) & 1 ? 0 : 0.92) });
  for (const c of l.cells.filter((c) => c.page === page)) {
    const { x, y } = c;
    const x2 = x + c.w;
    const y2 = y + c.h;
    for (const [a, b] of [[[x, y], [x, y2]], [[x2, y], [x2, y2]], [[x, y], [x2, y]], [[x, y2], [x2, y2]]] as [Point, Point][]) art.lines.push({ a, b, width: 0.2, rgb: g(0.85) });
    for (const [dy, gray, width, dash] of [[c.cap_y, 0.8, 0.2, 1], [c.xh_y, 0.8, 0.2, 1], [c.base_y, 0.65, 0.3, 0], [c.desc_y, 0.88, 0.2, 1]] as const)
      art.lines.push({ a: [x + c.x0, y + dy], b: [x2 - 1, y + dy], width, rgb: g(gray), ...(dash ? { dash } : {}) });
    art.texts.push({ x: x + 0.8, y: y + c.base_y, text: c.char, size: 9, rgb: g(0.6) });
  }
  return art;
}

/** Schriftpunkte rund verbinden, Ecken über 50° bleiben Ecken. */
export function roundOff(s: Stroke): Stroke {
  if (s.length < 3) return s;
  const corner = (i: number): boolean => {
    if (i === 0 || i === s.length - 1) return true;
    const [a, b, c] = [s[i - 1]!, s[i]!, s[i + 1]!];
    const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 0.87;
  };
  const out: Stroke = [s[0]!];
  for (let i = 0; i + 1 < s.length; i++) {
    const p1 = s[i]!;
    const p2 = s[i + 1]!;
    const p0 = corner(i) ? p1 : s[i - 1]!;
    const p3 = corner(i + 1) ? p2 : s[i + 2]!;
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      out.push([0, 1].map((d) => 0.5 * (2 * p1[d]! + (p2[d]! - p0[d]!) * t + (2 * p0[d]! - 5 * p1[d]! + 4 * p2[d]! - p3[d]!) * t * t + (3 * p1[d]! - p0[d]! - 3 * p2[d]! + p3[d]!) * t ** 3)) as Point);
    }
  }
  return out;
}

/** „Schreibt“ ein Zeichen: Schriftglyphe mit Neigung, Größen- und Lagestreuung und ruhigem Schwung. mm ab Grundlinie, y nach unten. */
export function handwrite(font: LegacyFont, ch: string, capMm: number, r: Rng, slantDeg = 0): { strokes: Stroke[]; advance: number } | null {
  const g = font.glyphs[ch];
  if (!g?.strokes.length) return null;
  const s = (capMm / font.capheight) * (1 + spread(r) * 0.08);
  const shear = Math.tan(((slantDeg + spread(r) * 3) * Math.PI) / 180);
  const dy = spread(r) * 0.25;
  const ph = [r(), r(), r(), r()].map((v) => v * Math.PI * 2);
  const amp = 0.12;
  const strokes = g.strokes
    .filter((st) => st.length > 1)
    .map((st) =>
      roundOff(st as Stroke).map(([gx, gy]): Point => {
        const x = gx * s;
        const y = -gy * s;
        return [x - y * shear + amp * Math.sin(y * 1.1 + ph[0]!) + amp * 0.5 * Math.sin(x * 1.7 + ph[1]!), y + dy + amp * Math.sin(x * 1.2 + ph[2]!) + amp * 0.5 * Math.sin(y * 1.9 + ph[3]!)];
      }),
    );
  return { strokes, advance: g.adv * s };
}
