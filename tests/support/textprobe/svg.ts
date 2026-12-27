import type { Stroke } from '../../../src/engine/types.ts';
import { fontScript } from './scripts.ts';

export interface Colored {
  points: Stroke;
  color: string;
  width?: number;
}
export interface Note {
  x: number;
  y: number;
  text: string;
  color: string;
}

export function svgPage(lines: Colored[], notes: Note[], w = 210, h = 297): string {
  // Beschriftung als Strichschrift, damit das Bild ohne Systemschrift auskommt.
  const small = fontScript('HersheySans1');
  const text = notes.flatMap((n) => {
    let x = n.x;
    return [...n.text].flatMap((c) => {
      const g = small.glyphs.get(c)?.[0];
      const from = x;
      x += (g?.advance ?? 0.5) * 1.1;
      return (g?.strokes ?? []).map((s): Colored => ({ points: s.map(([a, b]) => [from + a * 1.1, n.y - b * 1.1]), color: n.color, width: 0.18 }));
    });
  });
  const p = [...lines, ...text].map((l) => `<polyline fill="none" stroke-linecap="round" stroke="${l.color}" stroke-width="${l.width ?? 0.35}" points="${l.points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 8}" height="${h * 8}"><rect width="100%" height="100%" fill="white"/>${p.join('')}</svg>`;
}
