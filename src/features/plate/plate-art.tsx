import type { ReactNode } from 'react';
import { homography } from '../../engine/imaging/homography.ts';
import { AREA, MAT } from '../../engine/machine/a2l.ts';
import { imager, type Lens, toMat } from '../../engine/plate/lens.ts';
import { GRID, LABELS, PLATE } from '../../engine/plate/mat.ts';
import { boxPoly } from '../../engine/reach.ts';
import type { Turn } from '../../engine/plate/index.ts';
import type { Point } from '../../engine/types.ts';
import { useTexts } from '../../i18n/index.ts';
import type { Quad } from '../../ui/parts.tsx';
import { texts } from './texts.ts';

const { minX: L, minY: T, maxX: R, maxY: B } = PLATE;
const pen = AREA.draw.minY;
const crosses = Array.from({ length: (GRID.count + 1) ** 2 }, (_, i): Point => [(i % (GRID.count + 1)) * GRID.pitch, Math.floor(i / (GRID.count + 1)) * GRID.pitch]);
/** Strecken aus [von, nach] als Pfad, mit freier Abbildung. */
const path = (lines: readonly (readonly [Point, Point])[], at: (p: Point) => Point = (p) => p): string =>
  lines.map((l) => `M${l.map((p) => at(p).map((v) => v.toFixed(2)).join(' ')).join('L')}`).join('');
const cross = (arm: number) => ([x, y]: Point): [Point, Point][] => [[[x - arm, y], [x + arm, y]], [[x, y - arm], [x, y + arm]]];
const ring = (p: readonly Point[]): [Point, Point][] => p.map((a, i) => [a, p[(i + 1) % p.length]!]);
const FIELD = ring([[0, 0], [MAT.w, 0], [MAT.w, MAT.h], [0, MAT.h]]);
const PEN: [Point, Point][] = [[[0, pen], [MAT.w, pen]]];
const small = crosses.flatMap(cross(GRID.arm));
const sketched = path(crosses.filter(([x, y]) => x % 30 === 0 && y % 30 === 0).flatMap(cross(4)));

/** Umriss mit den beiden Laschen hinten; vorn schließt die Griffleiste mit ihren zwei Aussparungen an. */
const outline = `M${L} ${T}H${L + 34}l6 5H${R - 40}l6 -5H${R}V${B - 18}H${L}Z`;
const hole = (x: number, d: number): string => `M${x} ${B - 14}h${d * 28}l${-d * 9} 10h${-d * 19}Z`;

const grip = `M${L} ${B - 18}H${R}V${B}H${R - 114}l-6 -4H${L + 120}l-6 4H${L}Z${hole(L + 5, 1)}${hole(R - 5, -1)}`;

/** Skizze der Platte von oben, hinten ist oben. */
export function PlateSketch({ marks, className, children }: { /** Was gemeint ist: die vier Ecken oder die hintere Kante. */ marks?: 'corners' | 'back'; className?: string; children?: ReactNode }) {
  const t = useTexts(texts);
  return (
    <svg className={`plate-sketch ${className ?? ''}`} viewBox={`${L - 13} ${T - (marks ? 27 : 13)} ${R - L + 26} ${B - T + (marks ? 54 : 26)}`} role={marks ? 'img' : undefined} aria-label={marks && t.sketch} aria-hidden={!marks || undefined}>
      <path d={outline} className="plate-sketch-body" />
      <rect x={0} y={0} width={MAT.w} height={MAT.h} className="plate-sketch-mat" />
      <path d={sketched} className="plate-sketch-grid" />
      <path d={path(PEN)} className="plate-sketch-grid" strokeDasharray="5 4" />
      <path d={grip} fillRule="evenodd" className="plate-sketch-grip" />
      {LABELS.map(({ name: b }) => {
        const wide = b.maxX - b.minX > b.maxY - b.minY;
        const [x, y] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
        return (
          <g key={`${x} ${y}`} transform={`translate(${x} ${y})${wide ? '' : ' rotate(-90)'}`} className="plate-sketch-label">
            <rect x={-22} y={-3.2} width={44} height={6.4} />
            <path d={[-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => `M${s * (28 + i * 7) - 2} 3l4 -6`)).join('')} />
          </g>
        );
      })}
      {children}
      {marks === 'back' && <path d={`M${L} ${T}H${R}`} className="plate-sketch-back" />}
      {marks === 'corners' && boxPoly(PLATE).map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={9} className="plate-sketch-dot" />)}
      {marks && (
        <g className="plate-sketch-word">
          <text x={150} y={T - 9}>{t.behind}</text>
          <text x={150} y={B + 21}>{t.front}</text>
        </g>
      )}
    </svg>
  );
}

/** Raster, Rand der Klebefläche und Stiftlinie, wie sie bei diesen Ecken im Foto liegen müssten (0..100 je Seite). */
export function PlateGuide({ at, pen: known }: { at: (p: Point) => Point; /** Die Stiftlinie liegt hinten und zeigt sich erst, wenn das feststeht. */ pen: boolean }) {
  const field = path(FIELD, at);
  const line = known ? path(PEN, at) : '';
  return (
    <g className="plate-guide">
      <path d={path(small, at)} data-kind="grid" />
      <path d={field + line} data-kind="halo" />
      <path d={field} data-kind="field" />
      {line && <path d={line} data-kind="pen" />}
    </g>
  );
}

/** Matten-mm → Hundertstel des Fotos, mit der Verzeichnung der Linse, soweit bekannt; null, wenn die Ecken kein Viereck bilden. */
export function onPhoto(quad: Quad, turn: Turn, lens: Lens | null): ((p: Point) => Point) | null {
  const side = quad.map((p, i) => {
    const [a, b] = [quad[(i + 1) % 4]!, quad[(i + 2) % 4]!];
    return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]);
  });
  if (side.some((s) => s <= 1e-4)) return null;
  const rect = boxPoly(PLATE);
  // Einmal gerade gerückt sind die Ecken ein Bild der Platte; `imager` legt die Verzeichnung wieder darauf.
  const flat = { w: 100, h: 100, k1: 0, k2: 0, ...lens, toMat: [1, 0, 0, 0, 1, 0, 0, 0, 1] as const };
  const { w, h } = flat;
  const map = homography(quad.map(([x, y]) => toMat(flat, [x * w, y * h])), rect.map((_, i) => rect[(i + 4 - turn) % 4]!));
  if (!map) return null;
  const back = imager({ ...flat, toMat: map });
  return (p) => {
    const [x, y] = back(p);
    return [(x / w) * 100, (y / h) * 100];
  };
}
