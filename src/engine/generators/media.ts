import { shrink, toGray } from '../imaging/image.ts';
import { field } from '../imaging/raster.ts';
import { stipple } from '../imaging/stipple.ts';
import { bool, flag, label as L, num, number, select, str } from '../params.ts';
import { orderStrokes } from '../plot/order.ts';
import { mulberry32 } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';
import { drawing, sizeParam } from './common.ts';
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
  needs: { kind: 'audio', label: L('Audiodatei', 'Audio file'), accept: 'audio/*' },
  params: [
    select('style', L('Stil', 'Style'), [['bars', 'Balken', 'Bars'], ['env', 'Hüllkurve', 'Envelope'], ['line', 'Linie', 'Line']], 'bars', { v1: 'inpWaveStyle' }),
    sizeParam(),
    number('height', L('Höhe', 'Height'), 1, 250, 1, 40, 'mm', { v1: 'inpWaveHeight' }),
    number('bars', L('Auflösung', 'Resolution'), 40, 400, 10, 160, '', { v1: 'inpWaveBars' }),
  ],
  run(p, { penWidth, input }) {
    if (input?.kind !== 'audio' || input.peaks.length < 2) return drawing([], 0, 0);
    const w = num(p, 'size');
    const h = num(p, 'height');
    const n = Math.round(num(p, 'bars'));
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
    const top = half.map((v, i): Point => [x(i), h / 2 - Math.max(v, min)]);
    const bottom = half.map((v, i): Point => [x(i), h / 2 + Math.max(v, min)]).reverse();
    return drawing([[...top, ...bottom, top[0]!]], w, h);
  },
};

export const tsp: Generator = {
  id: 'tsp',
  label: L('Bild in einem Zug', 'One-line image'),
  needs: { kind: 'image', label: L('Bild', 'Image'), accept: 'image/*' },
  params: [
    sizeParam(),
    number('points', L('Punkte', 'Points'), 200, 6000, 100, 1200, '', { v1: 'inpTspPoints' }),
    bool('invert', L('Helle Bereiche füllen', 'Fill light areas'), false, { v1: 'inpTspInvert' }),
  ],
  run(p, { input }) {
    if (input?.kind !== 'image') return drawing([], 0, 0);
    const gray = toGray(shrink(input.image, 360));
    const dark = field(gray.w, gray.h);
    for (let i = 0; i < dark.data.length; i++) {
      const d = flag(p, 'invert') ? gray.data[i]! : 1 - gray.data[i]!;
      dark.data[i] = d < 0.04 ? 0 : d * d;
    }
    const pts = stipple(dark, Math.round(num(p, 'points')), mulberry32(1), 14);
    const k = num(p, 'size') / Math.max(gray.w, gray.h);
    const path = orderStrokes(pts.map((q): Stroke => [q]), [0, 0]).map((s): Point => [s[0]![0] * k, s[0]![1] * k]);
    return drawing(path.length > 1 ? [path] : [], gray.w * k, gray.h * k);
  },
};

/** Ablage der Spitzen in der Datenbank: Float32, 0..1. Fremde Bytes werden auf den Bereich gestutzt. */
export const audioFromBytes = (data: ArrayBuffer): Float32Array => new Float32Array(data.slice(0, data.byteLength - (data.byteLength % 4))).map((v) => (v >= 0 && v <= 1 ? v : 0));
