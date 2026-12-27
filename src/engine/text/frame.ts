import { bbox } from '../geometry.ts';
import type { TextLayer } from '../types.ts';
import type { RulingContext, TextLayout } from './layout.ts';

/** Platz im Rahmen: Rand links und rechts für den Umbruch, für die Tinte, Oberkante, und wie viele Zeilen gesetzt werden. */
export interface Room {
  side: number;
  edge: number;
  top: number;
  maxLines: number;
}
type Text = Omit<TextLayer, 'type'>;
type SetText = (t: Text, room: Room) => TextLayout;

/** Kleinste Versalhöhe, die sich mit diesem Strich noch lesen lässt. */
export const readableSize = (ink: number): number => Math.max(2, ink * 4);

const EPS = 1e-6;

/** Setzt Text in seinen Rahmen. `ink` ist die Strichbreite: Auch sie bleibt drin. */
export function inFrame(t: Text, frame: NonNullable<TextLayer['frame']>, ruling: RulingContext | null, ink: number, set: SetText): TextLayout {
  const w = t.width!;
  const h = frame.height;
  const lined = t.onRuling && ruling && ruling.spacing > 0 ? ruling.spacing : null;
  const edge = ink / 2;
  // Von Hand Verschobenes darf hinaus und bestimmt weder Größe noch Lage.
  const plain: Text = { ...t, lineOffsets: [], glyphOverrides: t.glyphOverrides.filter((o) => o.variant !== null).map((o) => ({ ...o, dx: 0, dy: 0 })) };
  /** Mehr Zeilen, als der Rahmen hoch ist, müssen beim Suchen nicht gesetzt werden. */
  const enough = (size: number): number => Math.ceil(h / (lined ?? size * t.lineHeight)) + 1;
  const within = (l: TextLayout): boolean => {
    const b = bbox(l.strokes);
    return !b || (b.minX >= edge - EPS && b.maxX <= w - edge + EPS && b.minY >= edge - EPS && b.maxY <= h - edge + EPS);
  };
  /** Setzt in einer Größe und rückt nach unten, bis nichts über den oberen Rand ragt. */
  const settle = (size: number, maxLines = enough(size)): { layout: TextLayout; room: Room; fits: boolean } => {
    const at = (room: Room): { layout: TextLayout; room: Room; fits: boolean } => {
      const layout = set({ ...plain, size }, room);
      return { layout, room, fits: !layout.cut && within(layout) };
    };
    // Oben Platz für Umlautpunkte und Oberlängen. Der Umbruch zählt Vorschübe; ragt Schwung darüber hinaus, wird er enger.
    let first = at({ side: edge + size * 0.04, edge, top: edge + size * 0.3, maxLines });
    for (const more of [0.15, 0.35]) {
      const b = bbox(first.layout.strokes);
      if (b && (b.minX < edge - EPS || b.maxX > w - edge + EPS)) first = at({ ...first.room, side: edge + size * more });
    }
    const high = bbox(first.layout.strokes)?.minY ?? edge;
    return high >= edge ? first : at({ ...first.room, top: first.room.top + (lined ? Math.ceil((edge - high) / lined) * lined : edge - high) });
  };

  let size = t.size;
  let best = settle(size, Infinity);
  if (frame.fit) {
    const least = readableSize(ink);
    const most = Math.max(least, Math.min(frame.maxSize, h, lined ? lined * 0.65 : Infinity));
    const search = (ok: (s: ReturnType<typeof settle>) => boolean): boolean => {
      const small = settle(least);
      if (!ok(small)) return false;
      [size, best] = [least, small];
      for (let [lo, hi, i] = [least, most, 0]; i < 11; i++) {
        const mid = i ? (lo + hi) / 2 : hi;
        const s = settle(mid);
        if (ok(s)) {
          [size, best, lo] = [mid, s, mid];
          if (!i) break;
        } else hi = mid;
      }
      return true;
    };
    // Geschriebene Zeilen bleiben ganz, wenn verlangt, und Wörter immer. Erst wenn das unlesbar klein würde, bricht es um,
    // und auch dann nur die Wörter, die selbst in Mindestgröße nicht in eine Zeile passen.
    const { broken } = settle(least).layout;
    if (!(frame.keepLines && search((s) => s.fits && !s.layout.wraps)) && !search((s) => s.fits && s.layout.broken <= broken)) {
      size = least;
      // Nur ganze Zeilen, die Platz haben; der Rest wird gemeldet.
      const inside = (s: ReturnType<typeof settle>): number => {
        const bad = s.layout.glyphs.filter((g) => g.strokes.some((p) => p.some(([x, y]) => x < edge - EPS || x > w - edge + EPS || y < edge - EPS || y > h - edge + EPS)));
        return Math.min(s.layout.lines.length, ...bad.map((g) => g.line));
      };
      best = settle(least);
      // Verbundene Buchstaben ragen selten, aber doch über ihre Kästen hinaus: dann noch eine Zeile weniger.
      let n = inside(best);
      best = settle(least, n);
      while (n > 0 && !within(best.layout)) best = settle(least, --n);
    }
  }
  const b = bbox(best.layout.strokes);
  let { room } = best;
  if (b && frame.align !== 'top') {
    const free = h - edge - b.maxY - (frame.align === 'middle' ? b.minY - edge : 0);
    const move = Math.max(0, frame.align === 'middle' ? free / 2 : free);
    room = { ...room, top: room.top + (lined ? Math.floor(move / lined + EPS) * lined : move) };
  }
  const layout = set({ ...t, size }, room);
  return { ...layout, w, h, overflow: !best.fits };
}
