/** Verteilt die Ansichten auf das Blatt: alles in mm, Ursprung oben links im Rahmen. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Platz einer Ansicht um ihre Mitte, samt allem, was um sie herum steht. */
export interface Extent {
  l: number;
  t: number;
  r: number;
  b: number;
}
export type Ortho = 'front' | 'side' | 'top';

export interface Spots {
  front: readonly [number, number];
  side: readonly [number, number];
  top: readonly [number, number];
  /** Mitte des Feldes der Raumansicht. */
  iso: readonly [number, number];
  /** Welche der angebotenen Größen die Raumansicht bekommt. */
  isoSize: number;
  /** Die Seitenansicht steht nicht neben der Vorderansicht und braucht deshalb Pfeil und Buchstaben. */
  loose: boolean;
}

/** Luft zwischen Rahmen und Inhalt. */
const EDGE = 4;
/** Kleinster Abstand zwischen zwei Ansichten samt Maßen. */
const GAP = 5;
const TITLE_GAP = 3;
/** So weit rücken Ansichten höchstens auseinander, wenn Platz ist. */
const WIDE = 14;

const hit = (p: Rect, q: Rect, pad: number): boolean => p.x < q.x + q.w + pad - 1e-6 && q.x < p.x + p.w + pad - 1e-6 && p.y < q.y + q.h + pad - 1e-6 && q.y < p.y + p.h + pad - 1e-6;
const around = ([x, y]: readonly [number, number], e: Extent): Rect => ({ x: x - e.l, y: y - e.t, w: e.l + e.r, h: e.t + e.b });

export interface Request {
  w: number;
  h: number;
  /** Schriftfeld unten rechts. */
  title: Rect | null;
  /** Europa: Draufsicht unten; USA: oben. */
  first: boolean;
  /** Seitenansicht neben der Vorderansicht. */
  row: Record<Ortho, Extent>;
  /** Dieselben Ansichten, wenn die Seitenansicht frei steht; null = nicht erlaubt. */
  free: Record<Ortho, Extent> | null;
  /** Mögliche Größen der Raumansicht, die größte zuerst. */
  iso: readonly { w: number; h: number }[];
}

/**
 * Vorder- und Seitenansicht teilen sich die Höhe, Vorder- und Draufsicht die Breite: So fluchten sie. Reicht die Breite
 * dafür nicht, steht die Seitenansicht frei. Die Raumansicht nimmt die größte Größe, für die irgendwo Platz ist.
 */
export function pack(q: Request): Spots | null {
  const found: { spots: Spots; at: Rect[]; loose: boolean; tight: number }[] = [];
  const room: Rect = { x: EDGE, y: EDGE, w: q.w - 2 * EDGE, h: q.h - 2 * EDGE };
  const clear = (r: Rect, others: readonly Rect[]): boolean =>
    r.x >= room.x - 1e-6 && r.y >= room.y - 1e-6 && r.x + r.w <= room.x + room.w + 1e-6 && r.y + r.h <= room.y + room.h + 1e-6 && !(q.title && hit(r, q.title, TITLE_GAP)) && others.every((o) => !hit(r, o, GAP));
  /** Alle Ecken, an denen ein Feld dieser Größe anliegen kann. Mehr freier Platz rundherum ist besser. */
  const spot = (w: number, h: number, others: readonly Rect[]): Rect | null => {
    const solid = q.title ? [...others, q.title] : others;
    const xs = [room.x, room.x + room.w - w, ...solid.flatMap((o) => [o.x, o.x + o.w - w, o.x + o.w + GAP, o.x - GAP - w])];
    const ys = [room.y, room.y + room.h - h, ...solid.flatMap((o) => [o.y, o.y + o.h - h, o.y + o.h + GAP, o.y - GAP - h])];
    let best: Rect | null = null;
    let most = -1;
    for (const x of xs)
      for (const y of ys) {
        const r = { x, y, w, h };
        if (!clear(r, others)) continue;
        const loose = relax(r, others);
        const slack = Math.min(loose.w, 40) + Math.min(loose.h, 40);
        if (slack > most) [best, most] = [loose.at, slack];
      }
    return best;
  };
  /** Rückt ein Feld in die Mitte des Platzes, der ihm nach beiden Seiten bleibt. */
  const relax = (r: Rect, others: readonly Rect[]): { at: Rect; w: number; h: number } => {
    const solid = [...others.map((o) => ({ ...o, pad: GAP })), ...(q.title ? [{ ...q.title, pad: TITLE_GAP }] : [])];
    const slide = (axis: 'x' | 'y', at: Rect): [number, number] => {
      const [size, side, across] = axis === 'x' ? (['w', 'y', 'h'] as const) : (['h', 'x', 'w'] as const);
      let lo = room[axis];
      let hi = room[axis] + room[size];
      for (const o of solid) {
        if (o[side] >= at[side] + at[across] + o.pad - 1e-6 || at[side] >= o[side] + o[across] + o.pad - 1e-6) continue;
        if (o[axis] + o[size] <= at[axis] + 1e-6) lo = Math.max(lo, o[axis] + o[size] + o.pad);
        else hi = Math.min(hi, o[axis] - o.pad);
      }
      return [lo, hi];
    };
    const [x0, x1] = slide('x', r);
    const wide = { ...r, x: (x0 + x1 - r.w) / 2 };
    const [y0, y1] = slide('y', wide);
    return { at: { ...wide, y: (y0 + y1 - r.h) / 2 }, w: x1 - x0 - r.w, h: y1 - y0 - r.h };
  };

  const settle = (v: Record<Ortho, Extent>, beside: boolean, air: readonly [number, number]): void => {
    const [gx, gy] = [GAP + air[0], GAP + air[1]];
    const x = Math.max(v.front.l, v.top.l);
    const upper = q.first ? (beside ? { t: Math.max(v.front.t, v.side.t), b: Math.max(v.front.b, v.side.b) } : v.front) : v.top;
    const lower = q.first ? v.top : beside ? { t: Math.max(v.front.t, v.side.t), b: Math.max(v.front.b, v.side.b) } : v.front;
    const [yUp, yLow] = [upper.t, upper.t + upper.b + gy + lower.t];
    const front = [x, q.first ? yUp : yLow] as const;
    const top = [x, q.first ? yLow : yUp] as const;
    // Neben der Vorderansicht muss die Seitenansicht auch an der Draufsicht vorbei, falls deren Maße weiter reichen.
    const side = [x + Math.max(v.front.r, v.top.r) + gx + v.side.l, front[1]] as const;
    const parts = [around(front, v.front), around(top, v.top), ...(beside ? [around(side, v.side)] : [])];
    const right = Math.max(...parts.map((p) => p.x + p.w));
    const low = Math.max(...parts.map((p) => p.y + p.h));
    const [freeX, freeY] = [room.w - right, room.h - low];
    if (freeX < -1e-6 || freeY < -1e-6) return;
    const under = q.title ? Math.max(0, q.title.y - TITLE_GAP - room.y - low) : freeY;
    const shifts = new Set([Math.min(air[0], freeX / 2), freeX / 2, 0]);
    for (const dx of shifts)
      for (const dy of new Set([Math.min(freeY / 2, under), Math.min(air[1], freeY / 2), 0])) {
        const move = (p: readonly [number, number]): readonly [number, number] => [p[0] + room.x + dx, p[1] + room.y + dy];
        const placed = parts.map((p) => ({ ...p, x: p.x + room.x + dx, y: p.y + room.y + dy }));
        if (!placed.every((p) => clear(p, []))) continue;
        let where = move(side);
        if (!beside) {
          const s = spot(v.side.l + v.side.r, v.side.t + v.side.b, placed);
          if (!s) continue;
          placed.push(s);
          where = [s.x + v.side.l, s.y + v.side.t];
        }
        for (let i = 0; i < q.iso.length; i++) {
          const s = spot(q.iso[i]!.w, q.iso[i]!.h, placed);
          if (!s) continue;
          found.push({ spots: { front: move(front), top: move(top), side: where, iso: [s.x + s.w / 2, s.y + s.h / 2], isoSize: i, loose: !beside }, at: [...placed, s], loose: !beside, tight: 1 - air[0] / WIDE });
          break;
        }
      }
  };
  for (const air of [[WIDE, 12], [8, 8], [4, 4], [0, 0]] as const) {
    settle(q.row, true, air);
    if (q.free) settle(q.free, false, air);
  }
  if (!found.length) return null;
  // Fluchtende Ansichten sind mehr wert als eine Stufe der Raumansicht. Bei Gleichstand sitzt das Ganze möglichst mittig.
  const off = (rects: readonly Rect[]): number => {
    const x = (Math.min(...rects.map((r) => r.x)) + Math.max(...rects.map((r) => r.x + r.w))) / 2;
    const y = (Math.min(...rects.map((r) => r.y)) + Math.max(...rects.map((r) => r.y + r.h))) / 2;
    return (Math.abs(x - q.w / 2) / q.w + Math.abs(y - (q.title?.y ?? q.h) / 2) / q.h) / 2;
  };
  // Üblich steht die Raumansicht im freien Viertel: neben der Draufsicht, unter der Seitenansicht.
  const stray = ({ iso, side, top }: Spots): number => Math.hypot(iso[0] - Math.max(side[0], top[0]), iso[1] - top[1]) / Math.hypot(q.w, q.h);
  const cost = (f: (typeof found)[number]): number => f.spots.isoSize + (f.loose ? 1.5 : 0) + off(f.at) * 2 + stray(f.spots) + f.tight * 0.25;
  return found.reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a)).spots;
}
