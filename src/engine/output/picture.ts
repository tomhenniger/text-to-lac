import { mapStrokes } from '../geometry.ts';
import { encodePng } from '../imaging/png.ts';
import { blankRgba, drawLine, field, paint, type Rgba } from '../imaging/raster.ts';
import { MAT } from '../machine/a2l.ts';
import type { PlotGroup } from './guard.ts';
import { formatNumber, hexToRgb } from './lac.ts';

const escapeXml = (s: string): string =>
  // Steuerzeichen sind in XML 1.0 auch maskiert verboten.
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const MAT_FRAME: Frame = { x: 0, y: 0, w: MAT.w, h: MAT.h };

/** SVG in mm, eine Gruppe je Ebene und Stift. `frame` ist der Ausschnitt auf der Matte, etwa das Blatt. */
export function toSvg(groups: readonly PlotGroup[], frame: Frame = MAT_FRAME): string {
  const seen = new Map<string, number>();
  const body = groups
    .map((g) => {
      // Eine Ebene mit mehreren Stiften ergibt mehrere Gruppen; eine Kennung darf nur einmal vorkommen.
      const n = (seen.get(g.layerId) ?? 0) + 1;
      seen.set(g.layerId, n);
      const d = g.strokes.map((s) => `M${s.map(([x, y]) => `${formatNumber(x - frame.x)} ${formatNumber(y - frame.y)}`).join('L')}`).join('');
      const color = /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#000000';
      return `  <g id="${escapeXml(n > 1 ? `${g.layerId}-${n}` : g.layerId)}" stroke="${color}" stroke-width="${formatNumber(g.penWidth)}"><title>${escapeXml(g.name)}</title><path d="${d}"/></g>`;
    })
    .join('\n');
  const { w, h } = frame;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${formatNumber(w)}mm" height="${formatNumber(h)}mm" viewBox="0 0 ${formatNumber(w)} ${formatNumber(h)}" fill="none" stroke-linecap="round" stroke-linejoin="round">
${body}
</svg>
`;
}

export function toImage(groups: readonly PlotGroup[], pxPerMm: number, frame: Frame = MAT_FRAME): Rgba {
  const w = Math.max(1, Math.round(frame.w * pxPerMm));
  const h = Math.max(1, Math.round(frame.h * pxPerMm));
  const img = blankRgba(w, h);
  for (const g of groups) {
    const cover = field(w, h);
    for (const s of mapStrokes(g.strokes, ([x, y]) => [(x - frame.x) * pxPerMm, (y - frame.y) * pxPerMm])) drawLine(cover, s, Math.max(1, g.penWidth * pxPerMm));
    paint(img, cover, hexToRgb(g.color));
  }
  return img;
}

export const toPng = (groups: readonly PlotGroup[], pxPerMm: number, frame: Frame = MAT_FRAME): Promise<Uint8Array<ArrayBuffer>> =>
  encodePng(toImage(groups, pxPerMm, frame));

/** Vorschaubild in der `.lac`, 512 px Kantenlänge wie in v1. */
export const thumbnail = (groups: readonly PlotGroup[]): Promise<Uint8Array<ArrayBuffer>> => toPng(groups, 512 / Math.max(MAT.w, MAT.h));
