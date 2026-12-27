import { type CSSProperties, lazy, Suspense, useMemo, useSyncExternalStore } from 'react';
import { bbox, transformer } from '../engine/geometry.ts';
import type { Offset } from '../engine/output/guard.ts';
import { type DeadZone, limits, type Limit, reaches, unreachable } from '../engine/reach.ts';
import type { Paper, Point, Stroke, StrokeGroup, Transform } from '../engine/types.ts';
import { useFormat } from '../i18n/format.ts';
import { defineTexts, useTexts } from '../i18n/index.ts';
import { useEditor } from '../store/editor.ts';
import { activePrinter, printerOffset, usePrinters } from '../store/printers.ts';
import { compose, type Overlay, type SceneItem, sheetBox, type SheetView, useView } from '../ui/canvas/index.ts';
import { useDrawings } from './drawings.ts';
import { inkBox } from './scene.ts';
import './dead.css';

/** Wo der Stift nicht hinkommt: Schraffur und Maß auf dem Papier, rote Tinte. Der Vorschlag für eine bessere Lage kommt aus `dead-hint.tsx`. */

const texts = defineTexts({
  zone: { de: 'Hier kommt der Stift nicht hin', en: 'The pen can’t reach here' },
  upTo: { de: (mm: string) => `bis ${mm}`, en: (mm: string) => `up to ${mm}` },
});

export const useOffset = (): Offset => usePrinters((s) => activePrinter(s).offset);
const line = (strokes: readonly Stroke[]): string => strokes.map((s) => `M${s.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}`).join('');
const MIN = 0.5;

/** Schraffur auf dem Papier. `on` ist weitere Flächen in Blatt-mm, etwa die ganze Platte im Foto. */
export function DeadZones({ paper, on, mm }: { paper: Paper; on?: readonly (readonly Point[])[]; /** Pixel je mm, wo es keine Zeichenfläche gibt. */ mm?: number }) {
  const offset = useOffset();
  const [own, wide] = useMemo(() => [unreachable(paper, offset), (on ?? []).map((a) => unreachable(paper, offset, a))], [paper, offset, on]);
  const frame = useMemo(() => (on ? limits(paper, offset) : null), [on, paper, offset]);
  if (!own.zones.length && !on) return null;
  const hatch = line([...own.hatch, ...wide.flatMap((a) => a.hatch)]);
  const edge = frame ? `${line([quad(frame)])}Z` : line(own.edges);
  const { w, h } = paper;
  return (
    <div className="ui-dead" data-testid="tote-zonen" style={mm ? ({ '--mm': `${mm}px` } as CSSProperties) : undefined}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={hatch} data-saum />
        <path d={hatch} />
        <path d={edge} data-kante data-saum />
        <path d={edge} data-kante />
      </svg>
      {own.zones.filter((z) => z.depth >= MIN).map((z, i) => <Sign key={z.side} zone={z} paper={paper} full={i === 0} mm={mm} />)}
    </div>
  );
}
/** Eckpunkte des Stiftbereichs aus seinen vier Grenzen. */
const quad = (all: readonly Limit[]): Point[] =>
  (['back', 'right', 'front', 'left'] as const).map((side, i, sides) => {
    const [a, b] = [all.find((l) => l.side === side)!, all.find((l) => l.side === sides[(i + 1) % 4])!];
    const det = a.nx * b.ny - b.nx * a.ny;
    return [(a.at * b.ny - b.at * a.ny) / det, (a.nx * b.at - b.nx * a.at) / det];
  });

/** So hoch muss der Streifen auf dem Bildschirm sein, damit das Schild darin Platz hat. */
const ROOM = 26;
const still = () => () => undefined;
function Sign({ zone, paper, full, mm }: { zone: DeadZone; paper: Paper; full: boolean; mm: number | undefined }) {
  const t = useTexts(texts);
  const f = useFormat();
  const view = useView() as SheetView | null;
  const fits = useSyncExternalStore(view?.subscribe ?? still, () => zone.depth * (mm ?? view?.camera.scale ?? 1) >= ROOM);
  const size = f.mm(zone.depth, zone.depth < 10 && zone.depth % 1 > 0.05 ? 1 : 0);
  // Fast gerade steht gerade: Um Bruchteile eines Grads gedreht wäre die Schrift nur unscharf.
  const angle = Math.abs(zone.angle) < 8 ? 0 : Math.abs(Math.abs(zone.angle) - 90) < 8 ? Math.sign(zone.angle) * 90 : zone.angle;
  // Waagerechte Streifen: am rechten Rand, denn Text beginnt links. Unten nah an der Kante, darunter kann der Hinweis stehen.
  const lying = angle === 0;
  const past = fits ? 0 : zone.depth / 2;
  const [x, y] = [lying ? paper.w : zone.at[0] + zone.out[0] * past, zone.at[1] + zone.out[1] * past];
  const [px, py] = fits ? [0, lying && zone.out[1] > 0 ? `calc(var(--mm) * ${-zone.depth / 2} + 14px)` : 0] : [zone.out[0] * 16, zone.out[1] * 16];
  return (
    <span className="ui-dead-sign" style={{ left: `calc(var(--mm) * ${x} + ${lying ? -8 : px}px)`, top: `calc(var(--mm) * ${y} + ${typeof py === 'number' ? `${py}px` : py})`, transform: `translate(${lying ? -100 : -50}%, -50%) rotate(${angle}deg)` }}>
      {full && <span>{t.zone}</span>}
      <strong className="ui-num">{zone.even ? size : t.upTo(size)}</strong>
    </span>
  );
}

/* --- Rote Tinte --- */

const HAIRLINE = 0.75;
const NOTHING: Red['parts'] = [];
type Red = { transform: Transform; limits: readonly Limit[]; parts: { path: Path2D; width: number | null }[] };
const reds = new WeakMap<readonly StrokeGroup[], Red>();
let last: { paper: Paper; offset: Offset; draw: Limit[]; cut: Limit[] } | null = null;
function limitsOf(paper: Paper, cut: boolean): Limit[] {
  const offset = printerOffset();
  if (last?.paper !== paper || last.offset !== offset) last = { paper, offset, draw: limits(paper, offset), cut: limits(paper, offset, 'cut') };
  return cut ? last.cut : last.draw;
}
/** Striche, die der Export sperren würde. Dieselben, solange weder Zeichnung noch Lage sich ändern. */
function redOf(item: SceneItem, transform: Transform, all: readonly Limit[]): Red['parts'] {
  const old = reds.get(item.groups);
  if (old?.transform === transform && old.limits === all) return old.parts;
  const box = sheetBox(item);
  if (!box || reaches(all, box)) return NOTHING;
  const at = transformer(transform);
  const parts = item.groups.flatMap((g) => {
    const out = g.strokes.filter((s) => s.some((p) => {
      const [x, y] = at(p);
      return all.some((l) => l.nx * x + l.ny * y > l.at + 1e-3);
    }));
    if (!out.length) return [];
    const path = new Path2D();
    for (const s of out) {
      path.moveTo(s[0]![0], s[0]![1]);
      if (s.length === 1) path.lineTo(s[0]![0], s[0]![1] + 1e-3);
      for (const [x, y] of s) path.lineTo(x, y);
    }
    return [{ path, width: g.pen?.width ?? null }];
  });
  reds.set(item.groups, { transform, limits: all, parts });
  return parts;
}
/** Färbt Tinte, die der Stift nicht erreicht, wie im Export. Sie liegt über der Zeichnung und folgt jeder Bewegung. */
export const redInk = (p: Parameters<Overlay>[0]): void => {
  const { ctx, view } = p;
  const { items, paper } = view.props!;
  const { scale } = view.camera;
  const now = performance.now();
  const layers = useEditor.getState().doc.layers;
  for (const item of items) {
    const all = limitsOf(paper, layers.find((l) => l.id === item.id)?.process === 'cut');
    const parts = redOf(item, item.transform, all);
    if (!parts.length) continue;
    ctx.save();
    // Nur jenseits der Grenze: die ganze Fläche, aus der der Stiftbereich ausgespart ist.
    ctx.beginPath();
    ctx.rect(0, 0, view.w, view.h);
    quad(all).map(p.px).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip('evenodd');
    const m = compose(view.shown(item.id, now), item.transform);
    const [x, y] = p.px([m.x, m.y]);
    ctx.translate(x, y);
    ctx.rotate((m.rotation * Math.PI) / 180);
    ctx.scale(m.scale * scale, m.scale * scale);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = p.color('tinte-rot');
    for (const { path, width } of parts) {
      // Einen Hauch breiter als die Tinte darunter, sonst bliebe ihr Rand als Saum stehen.
      ctx.lineWidth = (Math.max(width ?? item.width, HAIRLINE / scale) + 0.6 / scale) / m.scale;
      ctx.stroke(path);
    }
    ctx.restore();
  }
};

/** Ab diesem Anteil lohnt ein Hinweis auch ohne Tinte; A4 hoch in der Mitte liegt darunter. */
const MUCH = 0.2;
const Hint = lazy(() => import('./dead-hint.tsx').then((m) => ({ default: m.DeadHint })));
/** Kurzer Hinweis unten über dem Blatt, sobald Tinte oder zu viel vom Papier im toten Bereich liegt. */
export function DeadHint() {
  const offset = useOffset();
  const paper = useEditor((s) => s.doc.paper);
  const layers = useEditor((s) => s.doc.layers);
  const drawn = useDrawings((s) => s.byLayer);
  const ink = useMemo(() => {
    const boxes = layers.flatMap((l) => (l.visible && l.process !== 'cut' ? (inkBox(l, drawn.get(l.id)) ?? []) : []));
    return bbox(boxes.map((b): Stroke => [[b.minX, b.minY], [b.maxX, b.maxY]]));
  }, [layers, drawn]);
  const out = useMemo(() => ink !== null && !reaches(limits(paper, offset), ink), [ink, paper, offset]);
  const much = useMemo(() => unreachable(paper, offset).share > MUCH, [paper, offset]);
  return out || much ? <Suspense fallback={null}><Hint paper={paper} offset={offset} ink={out ? ink : null} /></Suspense> : null;
}
