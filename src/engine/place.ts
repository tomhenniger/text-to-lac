import type { FontFace } from './font/face.ts';
import { type Box, bbox, clamp, mapStrokes, sheetToMat, transformer } from './geometry.ts';
import { MAT } from './machine/a2l.ts';
import { NO_OFFSET, type Offset, reachable } from './output/guard.ts';
import { newTextLayer } from './text/defaults.ts';
import type { Drawing, Paper, Point, TextFrame, TextLayer, Transform } from './types.ts';

export type Side = 'start' | 'center' | 'end';
/** Eins von neun Feldern, waagerecht und senkrecht. */
export interface Cell {
  h: Side;
  v: Side;
}
const at = (side: Side, lo: number, hi: number, size: number): number => (side === 'start' ? lo : side === 'end' ? hi - size : (lo + hi - size) / 2);

/** Legt das Blatt an eine Ecke, Kante oder die Mitte der Matte (Anlegeecke). Schief liegt es danach nicht mehr. */
export function placePaper(paper: Paper, { h, v }: Cell): Paper {
  const rotation = (((Math.round(paper.rotation / 90) * 90) % 360) + 360) % 360;
  const b = bbox([([[0, 0], [paper.w, 0], [paper.w, paper.h], [0, paper.h]] as Point[]).map(sheetToMat({ matX: 0, matY: 0, rotation }))])!;
  return { ...paper, rotation, matX: at(h, 0, MAT.w, b.maxX - b.minX) - b.minX, matY: at(v, 0, MAT.h, b.maxY - b.minY) - b.minY };
}

export interface Margins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** A4 nach DIN 5008, Letter mit einem Zoll wie dort üblich, alles andere im Verhältnis zur kurzen Seite. */
export function paperMargins(paper: Paper): Margins {
  if (paper.preset === 'A4P') return { left: 25, top: 20, right: 20, bottom: 20 };
  if (paper.preset === 'Letter') return { left: 25.4, top: 25.4, right: 25.4, bottom: 25.4 };
  const m = clamp(Math.min(paper.w, paper.h) * 0.09, 4, 20);
  return { left: m, top: m, right: m, bottom: m };
}

/**
 * Fläche auf dem Blatt, auf der Text stehen soll: innerhalb der Ränder und dort, wo der Stift hinkommt. Der A2L erreicht
 * die obersten 45 mm der Matte nicht, bei A4 hoch fehlt deshalb immer ein Streifen. Liegt das Blatt gedreht, weicht je
 * Grenze die Seite zurück, die weniger Fläche kostet.
 */
export function writableArea(paper: Paper, offset: Offset = NO_OFFSET, margins = paperMargins(paper)): Box {
  const a = reachable('draw', offset);
  const box: Box = { minX: margins.left, minY: margins.top, maxX: paper.w - margins.right, maxY: paper.h - margins.bottom };
  const angle = (paper.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)].map((v) => (Math.abs(v) < 1e-9 ? 0 : v)) as [number, number];
  // Jede Grenze der Maschine als nx·x + ny·y <= limit in Blattmaßen.
  const limits: [number, number, number][] = [[c, -s, a.maxX - paper.matX], [-c, s, paper.matX - a.minX], [s, c, a.maxY - paper.matY], [-s, -c, paper.matY - a.minY]];
  for (const [nx, ny, limit] of limits) {
    const over = nx * (nx > 0 ? box.maxX : box.minX) + ny * (ny > 0 ? box.maxY : box.minY) - limit;
    if (over <= 0) continue;
    if (ny === 0 || (nx !== 0 && (box.maxY - box.minY) * Math.abs(ny) <= (box.maxX - box.minX) * Math.abs(nx))) box[nx > 0 ? 'maxX' : 'minX'] -= over / nx;
    else box[ny > 0 ? 'maxY' : 'minY'] -= over / ny;
  }
  return box;
}

/** Schriftgröße, die auf dieses Blatt passt: auf Linien etwa halbe Zeilenhöhe, sonst nach der Blattbreite. */
export const sizeFor = (paper: Paper): number => (paper.ruling === 'none' ? clamp(paper.w * 0.024, 3, 7) : clamp(paper.rulingSpacing * 0.5, 2, 12));

export interface PlacedText {
  content: TextLayer;
  transform: Transform;
}
/** Freie Zeilen bekommen etwas mehr Luft als 1,5: Sonst stoßen Unterlängen an die Oberlängen darunter. */
const LINE_HEIGHT = 1.8;
const place = (x: number, y: number): Transform => ({ x, y, scale: 1, rotation: 0 });

/** Text, der von selbst in den Rändern läuft und auf den Linien sitzt: Blatt wählen, lostippen. */
export function pageText(text: string, face: FontFace, paper: Paper, offset: Offset = NO_OFFSET): PlacedText {
  return frameText(text, face, paper, writableArea(paper, offset), false);
}

/** Text ab einer angeklickten Stelle. Er läuft bis zum rechten Rand; `point` ist die Oberkante der Versalien. */
export function pointText(text: string, face: FontFace, paper: Paper, [x, y]: Point, offset: Offset = NO_OFFSET): PlacedText {
  const area = writableArea(paper, offset);
  const right = x < area.maxX - 10 ? area.maxX : Math.max(paper.w, x + 10);
  return { content: newTextLayer(text, face, { size: sizeFor(paper), width: right - x, lineHeight: LINE_HEIGHT, onRuling: paper.ruling !== 'none' }), transform: place(x, y) };
}

/** Text in einem aufgezogenen Rahmen, wahlweise eingepasst. */
export function frameText(text: string, face: FontFace, paper: Paper, box: Box, fit: boolean, over: Partial<Omit<TextLayer, 'frame'>> & { frame?: Partial<TextFrame> } = {}): PlacedText {
  const { frame, ...rest } = over;
  const content = newTextLayer(text, face, {
    size: sizeFor(paper),
    width: Math.max(1, box.maxX - box.minX),
    lineHeight: LINE_HEIGHT,
    onRuling: paper.ruling !== 'none',
    ...rest,
    frame: { height: Math.max(1, box.maxY - box.minY), fit, maxSize: 40, align: 'top', ...frame },
  });
  return { content, transform: place(box.minX, box.minY) };
}

/** Rahmen einer Ebene auf dem Blatt: das Gezeichnete, ohne Stiftbreite. */
export const layerBox = (transform: Transform, drawing: Drawing): Box | null => bbox(drawing.groups.flatMap((g) => mapStrokes(g.strokes, transformer(transform))));

/** Verschiebung, mit der `box` in einem der neun Felder von `area` liegt. */
export const alignShift = (box: Box, area: Box, { h, v }: Cell): Point => [at(h, area.minX, area.maxX, box.maxX - box.minX) - box.minX, at(v, area.minY, area.maxY, box.maxY - box.minY) - box.minY];

/** Senkrechte (`x`) und waagerechte (`y`) Linien, an denen etwas einrastet, mit ihrer Herkunft. */
export interface SnapLines {
  x: { at: number; from: SnapSource }[];
  y: { at: number; from: SnapSource }[];
}
export type SnapSource = 'edge' | 'margin' | 'center' | 'ruling' | 'layer';

/** Einrastlinien eines Blatts: Kante, Rand, Mitte, Linien und die anderen Ebenen. */
export function snapLines(paper: Paper, others: readonly Box[]): SnapLines {
  const m = paperMargins(paper);
  const mark = (from: SnapSource) => (value: number) => ({ at: value, from });
  const lines: number[] = [];
  if (paper.ruling !== 'none' && paper.rulingSpacing > 0) for (let y = paper.rulingTop; y < paper.h; y += paper.rulingSpacing) lines.push(y);
  const grid: number[] = [];
  if (paper.ruling === 'grid' || paper.ruling === 'dots') for (let x = paper.rulingSpacing; x < paper.w; x += paper.rulingSpacing) grid.push(x);
  return {
    x: [...[0, paper.w].map(mark('edge')), ...[m.left, paper.w - m.right].map(mark('margin')), mark('center')(paper.w / 2), ...others.flatMap((b) => [b.minX, (b.minX + b.maxX) / 2, b.maxX]).map(mark('layer')), ...grid.map(mark('ruling'))],
    y: [...[0, paper.h].map(mark('edge')), ...[m.top, paper.h - m.bottom].map(mark('margin')), mark('center')(paper.h / 2), ...others.flatMap((b) => [b.minY, (b.minY + b.maxY) / 2, b.maxY]).map(mark('layer')), ...lines.map(mark('ruling'))],
  };
}

export interface Snap {
  dx: number;
  dy: number;
  /** Getroffene Linien, für die kurze Hilfslinie. */
  x: SnapLines['x'][number] | null;
  y: SnapLines['y'][number] | null;
}
/**
 * Rastet eine gezogene Box ein: Anfang, Mitte oder Ende springt je Richtung auf die nächste Linie innerhalb von
 * `tolerance`. `baseline` ist die Grundlinie der ersten Zeile; nur sie rastet auf den Linien des Papiers ein.
 */
export function snap(box: Box, lines: SnapLines, tolerance: number, baseline: number | null = null): Snap {
  const find = (list: SnapLines['x'], lo: number, hi: number, onRuling: number[]): { move: number; line: SnapLines['x'][number] | null } => {
    let best: { move: number; line: SnapLines['x'][number] | null } = { move: 0, line: null };
    for (const line of list) {
      const points = line.from === 'ruling' ? onRuling : line.from === 'center' ? [(lo + hi) / 2] : line.from === 'layer' ? [lo, (lo + hi) / 2, hi] : [lo, hi];
      for (const p of points) {
        const move = line.at - p;
        if (Math.abs(move) <= tolerance && (!best.line || Math.abs(move) < Math.abs(best.move) - 1e-9)) best = { move, line };
      }
    }
    return best;
  };
  const x = find(lines.x, box.minX, box.maxX, [box.minX, box.maxX]);
  const y = find(lines.y, box.minY, box.maxY, [baseline ?? box.maxY]);
  return { dx: x.move, dy: y.move, x: x.line, y: y.line };
}
