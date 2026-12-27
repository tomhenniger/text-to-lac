import type { PageArt, Rgb } from '../../engine/template/sheet.ts';

const css = ([r, g, b]: Rgb): string => `rgb(${r} ${g} ${b})`;
const POINT = 0.3528;

/** Druckseite als Bild, aus denselben Angaben wie das PDF. */
export function PageView({ art, label, className = '' }: { art: PageArt; label: string; className?: string }) {
  return (
    <svg className={`ui-paper ${className}`} viewBox={`0 0 ${art.w} ${art.h}`} role="img" aria-label={label}>
      {art.lines.map((l, i) => (
        <path key={i} d={`M${l.a.join(' ')}L${l.b.join(' ')}`} stroke={css(l.rgb)} strokeWidth={l.width} strokeDasharray={l.dash} fill="none" />
      ))}
      {art.rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={css(r.rgb)} />
      ))}
      {art.texts.map((t, i) => (
        <text key={i} x={t.x} y={t.y} fontSize={t.size * POINT} fontFamily="Helvetica, Arial, sans-serif" fill={css(t.rgb)}>
          {t.text}
        </text>
      ))}
    </svg>
  );
}
