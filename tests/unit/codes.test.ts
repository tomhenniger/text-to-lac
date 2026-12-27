import jsqr from 'jsqr';
import { describe, expect, it } from 'vitest';
import { generate } from '../../src/engine/generators/index.ts';
import { drawLine, field } from '../../src/engine/imaging/raster.ts';
import { gauss } from '../../src/engine/scan/cell.ts';
import type { ParamValues } from '../../src/engine/params.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Drawing, Point } from '../../src/engine/types.ts';
import { SPOTIFY_LEVELS, spotifySvg } from '../support/inputs.ts';

// jsqr liefert CommonJS; je nach Lader steckt die Funktion eine Ebene tiefer.
const decode = ((jsqr as unknown as { default?: typeof jsqr }).default ?? jsqr) as unknown as (data: Uint8ClampedArray, w: number, h: number) => { data: string } | null;

/** Mit echter Stiftbreite gezeichnet und wie mit dem Telefon fotografiert: schief, körnig, graue Tinte, wenig Auflösung. */
function photo(d: Drawing, pen: number, pxPerMm: number, angle: number): { w: number; h: number; data: Uint8ClampedArray } {
  const margin = Math.max(6, d.w * 0.14);
  const side = Math.ceil((Math.hypot(d.w, d.h) + 2 * margin) * pxPerMm);
  const ink = field(side, side);
  const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const place = ([x, y]: Point): Point => {
    const [u, v] = [x - d.w / 2, y - d.h / 2];
    // Leicht schräg von der Seite aufgenommen.
    const far = 1 + u * 0.0008;
    return [side / 2 + ((u * c - v * s) / far) * pxPerMm, side / 2 + ((u * s + v * c) / far) * pxPerMm];
  };
  for (const g of d.groups) for (const q of g.strokes) drawLine(ink, q.map(place), pen * pxPerMm);
  // Unschärfe des Objektivs: rund ein Pixel bei der Auflösung, mit der ein Telefon den Code beim Suchen sieht.
  gauss(ink, 0.2 * pxPerMm);
  const r = rngAt(3, 3);
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let i = 0; i < side * side; i++) {
    const paper = 215 + (25 * (i % side)) / side;
    const v = paper - ink.data[i]! * (paper - 55) + (r() - 0.5) * 24;
    data.fill(v, i * 4, i * 4 + 3);
  }
  return { w: side, h: side, data };
}
/** Verkleinert um einen ganzen Faktor, gemittelt. */
function smaller(p: ReturnType<typeof photo>, k: number): ReturnType<typeof photo> {
  const w = Math.floor(p.w / k);
  const data = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += p.data[((y * k + j) * p.w + x * k + i) * 4]!;
      data.fill(sum / (k * k), (y * w + x) * 4, (y * w + x) * 4 + 3);
    }
  return { w, h: w, data };
}
/** Liest wie eine Kamera-App: erst in voller Auflösung, dann verkleinert. jsqr allein stolpert über Bildrauschen in großen Feldern. */
const read = (d: Drawing, pen: number, pxPerMm: number, angle = 0): string | undefined => {
  const p = photo(d, pen, pxPerMm, angle);
  for (const k of [1, 2, 3]) {
    const q = k === 1 ? p : smaller(p, k);
    const got = decode(q.data, q.w, q.h);
    if (got) return got.data;
  }
  return undefined;
};
const qr = (values: ParamValues, penWidth: number): Drawing => generate('qr', values, { penWidth, input: null });

describe('QR-Code, gezeichnet und wieder gelesen', () => {
  const FILLS = ['lines', 'diagonal', 'dots', 'tiles'];
  it.each(FILLS.flatMap((fill) => [0.2, 0.4, 0.8].map((pen) => [fill, pen] as const)))('%s mit %s mm', (fill, pen) => {
    const link = 'https://handschrift.art';
    const d = qr({ text: link, fill, size: 60 }, pen);
    expect(read(d, pen, 8)).toBe(link);
    expect(read(d, pen, 5, 12)).toBe(link);
  });
  it.each(FILLS)('%s auch bei der kleinsten erlaubten Größe', (fill) => {
    const pen = 0.4;
    const n = 25;
    const d = qr({ text: 'https://handschrift.art', fill, size: Math.ceil(n * pen * 1.4) }, pen);
    expect(read(d, pen, 16)).toBe('https://handschrift.art');
  });
  it('langer Inhalt mit Umlauten', () => {
    const text = 'Grüße aus Köln: '.repeat(12);
    for (const fill of FILLS) expect(read(qr({ text, fill, size: 100, correction: 'Q' }, 0.4), 0.4, 8, 4), fill).toBe(text);
  });
  it('WLAN-Zugang mit Sonderzeichen', () => {
    expect(read(qr({ type: 'wifi', ssid: 'Zuhause;ä', password: 'a:b,c' }, 0.4), 0.4, 8)).toBe('WIFI:T:WPA;S:Zuhause\\;ä;P:a\\:b\\,c;;');
  });
  it('sagt, wie groß er mindestens sein muss, statt unlesbar zu werden', () => {
    expect(() => qr({ text: 'https://handschrift.art', size: 20 }, 0.8)).toThrow(/mindestens 28 mm/);
  });
});

describe('Spotify-Code, gezeichnet und wieder gemessen', () => {
  // Einen frei lizenzierten Leser gibt es nicht. Der Code steckt allein in den acht möglichen Höhen der 23 Balken.
  function heights(d: Drawing, pen: number): number[] {
    const px = 12;
    const f = field(Math.ceil(d.w * px), Math.ceil(d.h * px));
    for (const g of d.groups) for (const s of g.strokes) drawLine(f, s.map(([x, y]): Point => [x * px, y * px]), pen * px);
    const tall = Array.from({ length: f.w }, (_, x) => {
      let n = 0;
      for (let y = 0; y < f.h; y++) if (f.data[y * f.w + x]! > 0.5) n++;
      return n / px;
    });
    const out: number[] = [];
    for (let x = 0; x < f.w; x++) {
      if (!tall[x]) continue;
      let top = 0;
      while (x < f.w && tall[x]! > 0) top = Math.max(top, tall[x++]!);
      out.push(top);
    }
    return out;
  }
  it.each([
    ['multi', 0.2],
    ['multi', 0.4],
    ['multi', 0.6],
    ['single', 0.4],
    ['single', 1],
  ])('%s mit %s mm: alle Balken getrennt und in der richtigen Höhe', (mode, pen) => {
    const other = SPOTIFY_LEVELS.map((l, i) => (i % 22 === 0 ? 0 : i === 11 ? 7 : (l * 3 + i) % 8));
    for (const levels of [SPOTIFY_LEVELS, other]) {
      const d = generate('spotify', { mode, logo: false, size: 100 }, { penWidth: pen, input: { kind: 'code', svg: spotifySvg(levels) } });
      const h = heights(d, pen);
      expect(h).toHaveLength(23);
      const full = Math.max(...h);
      expect(h.map((v) => Math.round((v / full) * 8) - 1)).toEqual(levels);
    }
  });
});
