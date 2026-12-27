import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Box } from '../../engine/geometry.ts';
import type { Point, Stroke } from '../../engine/types.ts';
import { useLang } from '../../i18n/index.ts';
import { type InkGroup, InkReveal } from '../../ui/ink.tsx';
import type * as art from './art.json';

type Art = typeof art;
type Packed = readonly { ink: number; w: number; s: readonly (readonly number[])[] }[];
/** Echte Tinten wie in `theme.css`; auf dem Papier sehen sie in jedem Thema gleich aus. */
const INKS = ['blau', 'schwarz', 'rot', 'gruen', 'tuerkis', 'ocker', 'rosa'] as const;
const UNIT = 20;

/** Gespeichert ist die erste Stelle in Zwanzigstelmillimetern, danach nur noch die Schritte. */
const unpack = (groups: Packed): InkGroup[] =>
  groups.map(({ ink, w, s }) => ({
    color: getComputedStyle(document.documentElement).getPropertyValue(`--color-tinte-${INKS[ink]!}`).trim(),
    width: w,
    strokes: s.map((flat): Stroke => {
      let [x, y] = [0, 0];
      // Ein Tupfer hat keine Länge; ohne ein Stück Weg zeichnet die Fläche nichts.
      if (flat.slice(2).every((v) => !v)) return [[x = flat[0]! / UNIT, y = flat[1]! / UNIT], [x + 0.02, y]];
      return Array.from({ length: flat.length / 2 }, (_, i): Point => [(x += flat[2 * i]!) / UNIT, (y += flat[2 * i + 1]!) / UNIT]);
    }),
  }));

let loading: Promise<Art> | null = null;
/** Bild aus Strichen, das sich einmal aufzeichnet, wenn man bei ihm ankommt. Bis dahin liegt dort leeres Papier. */
export function Drawing({ box, pick, written, label, className = '', children }: { box: readonly [x: number, y: number, w: number, h: number]; pick: (a: Art, lang: 'de' | 'en') => Packed; /** In Schreibrichtung statt lange Linien zuerst. */ written?: boolean; label: string; className?: string; children?: ReactNode }) {
  const lang = useLang();
  const [seen, setSeen] = useState(false);
  const [data, setData] = useState<Art | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const near = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      near.disconnect();
      (loading ??= import('./art.json')).then(setData, () => void (loading = null));
    }, { rootMargin: '150px' });
    const here = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      here.disconnect();
      setSeen(true);
    }, { threshold: 0.35 });
    near.observe(root.current!);
    here.observe(root.current!);
    return () => [near, here].forEach((o) => o.disconnect());
  }, []);
  const packed = data && pick(data, lang);
  const groups = useMemo(() => packed && unpack(packed), [packed]);
  const [x, y, w, h] = box;
  const area = useMemo((): Box => ({ minX: x, minY: y, maxX: x + w, maxY: y + h }), [x, y, w, h]);
  return (
    <div ref={root} className={`land-art ${className}`} style={{ aspectRatio: w / h }} role="img" aria-label={label}>
      {children}
      {groups && seen && <InkReveal groups={groups} box={area} inOrder={written ?? false} />}
    </div>
  );
}
