import { shrink, toGray } from '../imaging/image.ts';
import { field } from '../imaging/raster.ts';
import { stipple } from '../imaging/stipple.ts';
import { bool, flag, label as L, num, number, select, str } from '../params.ts';
import { orderPoints } from '../plot/order.ts';
import { mulberry32 } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';
import { chaikin, drawing, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

/** Verdichtet eine Tonspur auf ihre Spitzen, auf 0..1 gebracht. */
export function audioPeaks(samples: Float32Array, count = 4000): Float32Array {
  const n = Math.min(count, samples.length);
  const out = new Float32Array(n);
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]!);
    if (!Number.isFinite(v)) continue;
    const b = Math.floor((i / samples.length) * n);
    if (v > out[b]!) out[b] = v;
    if (v > max) max = v;
  }
  return max > 0 ? out.map((v) => v / max) : out;
}

export const wave: Generator = {
  id: 'wave',
  label: L('Klangwelle', 'Sound wave'),
  hint: L('Ein Lied, eine Sprachnachricht oder ein Lachen als Linie.', 'A song, a voice message or a laugh as a line.'),
  category: 'picture',
  needs: { kind: 'audio', label: L('Audiodatei', 'Audio file'), accept: 'audio/*' },
  params: [
    select('style', L('Stil', 'Style'), [['bars', 'Balken', 'Bars'], ['strand', 'In einem Zug', 'One stroke'], ['env', 'Hüllkurve', 'Envelope'], ['line', 'Linie', 'Line']], 'bars', { v1: 'inpWaveStyle' }),
    sizeParam(),
    number('height', L('Höhe', 'Height'), 1, 250, 1, 40, 'mm', { v1: 'inpWaveHeight' }),
    number('bars', L('Auflösung', 'Resolution'), 40, 400, 10, 160, '', { v1: 'inpWaveBars' }),
  ],
  presets: [
    { id: 'bars', label: L('Balken', 'Bars'), values: { style: 'bars', size: 180, height: 45, bars: 120 } },
    { id: 'strand', label: L('In einem Zug', 'One stroke'), values: { style: 'strand', size: 200, height: 60, bars: 260 } },
    { id: 'outline', label: L('Hüllkurve', 'Envelope'), values: { style: 'env', size: 200, height: 50, bars: 200 } },
  ],
  run(p, { penWidth, input }) {
    if (input?.kind !== 'audio' || input.peaks.length < 2) return drawing([], 0, 0);
    const w = num(p, 'size');
    const h = num(p, 'height');
    // Dichter als der Stift breit ist, würde es nur schwarz.
    const n = Math.max(2, Math.min(Math.round(num(p, 'bars')), Math.floor(w / (penWidth * 1.3))));
    const { peaks } = input;
    const half = Array.from({ length: n }, (_, i) => {
      const from = Math.floor((i / n) * peaks.length);
      const to = Math.max(from + 1, Math.floor(((i + 1) / n) * peaks.length));
      return (Math.max(...peaks.subarray(from, to)) * h) / 2;
    });
    const x = (i: number): number => (i / (n - 1)) * w;
    const min = Math.min(penWidth, h) / 2;
    const style = str(p, 'style');
    if (style === 'line') return drawing([half.map((v, i): Point => [x(i), h / 2 - v])], w, h);
    if (style === 'bars') return drawing(half.map((v, i): Stroke => [[x(i), h / 2 - Math.max(v, min)], [x(i), h / 2 + Math.max(v, min)]]), w, h);
    if (style === 'strand') return drawing([[[0, h / 2], ...half.map((v, i): Point => [x(i), h / 2 + (i % 2 ? v : -v)]), [w, h / 2]]], w, h);
    const top = half.map((v, i): Point => [x(i), h / 2 - Math.max(v, min)]);
    const bottom = half.map((v, i): Point => [x(i), h / 2 + Math.max(v, min)]).reverse();
    return drawing([[...top, ...bottom, top[0]!]], w, h);
  },
};

export const tsp: Generator = {
  id: 'tsp',
  label: L('Bild in einem Zug', 'One-line image'),
  hint: L('Ein Foto aus einer einzigen Linie, die im Dunklen dichter wandert. Gut für klare Umrisse und große Hell-Dunkel-Flächen, nicht für feine Gesichtszüge.', 'A photo made of one line that wanders more densely in the dark. Good for clear silhouettes and large areas of light and dark, not for fine facial features.'),
  category: 'picture',
  needs: { kind: 'image', label: L('Bild', 'Image'), accept: 'image/*' },
  params: [
    sizeParam(),
    number('points', L('Punkte', 'Points'), 200, 12000, 100, 4000, '', { v1: 'inpTspPoints' }),
    bool('invert', L('Helle Bereiche füllen', 'Fill light areas'), false, { v1: 'inpTspInvert' }),
  ],
  presets: [
    { id: 'fine', label: L('Fein', 'Fine'), values: { points: 12000, size: 200 } },
    { id: 'airy', label: L('Luftig', 'Airy'), values: { points: 3000, size: 150 } },
  ],
  run(p, { input }) {
    if (input?.kind !== 'image') return drawing([], 0, 0);
    const gray = toGray(shrink(input.image, 360));
    const dark = field(gray.w, gray.h);
    // Auf den vollen Tonumfang strecken; flaue Fotos würden sonst zu einem gleichmäßigen Teppich.
    const sorted = Float32Array.from(gray.data).sort();
    const [lo, hi] = [sorted[Math.floor(sorted.length * 0.05)]!, sorted[Math.floor(sorted.length * 0.95)]!];
    for (let i = 0; i < dark.data.length; i++) {
      const v = Math.max(0, Math.min(1, (gray.data[i]! - lo) / Math.max(0.1, hi - lo)));
      const d = flag(p, 'invert') ? v : 1 - v;
      // Ganz ohne Punkte müsste die Linie helle Stellen in einem geraden Sprung überqueren.
      dark.data[i] = 0.015 + d ** 2.2;
    }
    const pts = stipple(dark, Math.round(num(p, 'points')), mulberry32(1), 14);
    const k = num(p, 'size') / Math.max(gray.w, gray.h);
    const path = orderPoints(pts, 4e8).map((q): Point => [q[0] * k, q[1] * k]);
    // Einmal abgerundet sieht die Linie gezeichnet aus statt gerechnet.
    return drawing(path.length > 1 ? [chaikin(path, 2, false)] : [], gray.w * k, gray.h * k);
  },
};

/** Ablage der Spitzen in der Datenbank: Float32, 0..1. Fremde Bytes werden auf den Bereich gestutzt. */
export const audioFromBytes = (data: ArrayBuffer): Float32Array => new Float32Array(data.slice(0, data.byteLength - (data.byteLength % 4))).map((v) => (v >= 0 && v <= 1 ? v : 0));
