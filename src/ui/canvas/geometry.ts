import { bbox, type Box, transformer } from '../../engine/geometry.ts';
import type { Point, Stroke, Transform } from '../../engine/types.ts';

export type { Box } from '../../engine/geometry.ts';

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1, rotation: 0 };

/** Erst `b`, dann `a`. Verschieben, Drehen und gleichmäßiges Skalieren bleiben unter sich, darum genügt `Transform`. */
export function compose(a: Transform, b: Transform): Transform {
  const [x, y] = transformer(a)([b.x, b.y]);
  return { x, y, scale: a.scale * b.scale, rotation: a.rotation + b.rotation };
}
export function invert(t: Transform): Transform {
  const back = { x: 0, y: 0, scale: 1 / t.scale, rotation: -t.rotation };
  const [x, y] = transformer(back)([-t.x, -t.y]);
  return { ...back, x, y };
}
export const near = (a: Transform, b: Transform, eps = 1e-6): boolean => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.scale - b.scale) < eps * 1e-2 && Math.abs(a.rotation - b.rotation) < eps;
/** Skaliert und dreht um einen festen Punkt. */
export function around(p: Point, scale: number, rotation: number): Transform {
  const [x, y] = transformer({ x: 0, y: 0, scale, rotation })(p);
  return { x: p[0] - x, y: p[1] - y, scale, rotation };
}
export const css = (t: Transform): string => {
  const a = (t.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(a) * t.scale, Math.sin(a) * t.scale];
  return `matrix(${c}, ${s}, ${-s}, ${c}, ${t.x}, ${t.y})`;
};

export const corners = (b: Box): [Point, Point, Point, Point] => [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
export const boxOf = (points: readonly Point[]): Box => bbox([points as Stroke])!;
export const transformBox = (b: Box, t: Transform): Box => boxOf(corners(b).map(transformer(t)));
export const union = (boxes: readonly Box[]): Box | null => (boxes.length ? boxOf(boxes.flatMap(corners)) : null);
export const grow = (b: Box, by: number): Box => ({ minX: b.minX - by, minY: b.minY - by, maxX: b.maxX + by, maxY: b.maxY + by });
export const overlaps = (a: Box, b: Box): boolean => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
export const contains = (a: Box, b: Box): boolean => a.minX <= b.minX && a.maxX >= b.maxX && a.minY <= b.minY && a.maxY >= b.maxY;
export const intersect = (a: Box, b: Box): Box | null => (overlaps(a, b) ? { minX: Math.max(a.minX, b.minX), minY: Math.max(a.minY, b.minY), maxX: Math.min(a.maxX, b.maxX), maxY: Math.min(a.maxY, b.maxY) } : null);
export const inside = (b: Box, [x, y]: Point): boolean => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
export const center = (b: Box): Point => [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
