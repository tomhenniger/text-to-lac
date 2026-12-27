import { INKS } from '../../app/pens.ts';
import type { ParamValue, ParamValues } from '../../engine/params.ts';
import type { Label } from '../../engine/types.ts';

/** Die Kacheln der Generatoren: was wohin gehört, wie es heißt und welche Regler zuerst stehen. */

const L = (de: string, en: string): Label => ({ de, en });
export type Group = 'picture' | 'pattern' | 'curve' | 'useful';
export const GROUPS: readonly { id: Group; label: Label }[] = [
  { id: 'picture', label: L('Bild und Modell', 'Picture and model') },
  { id: 'pattern', label: L('Muster', 'Patterns') },
  { id: 'curve', label: L('Schwung', 'Curves') },
  { id: 'useful', label: L('Nützliches', 'Useful') },
];

export interface Tile {
  /** Zugleich `art=` in der Adresse und, wo nichts anderes steht, der Generator dahinter. */
  id: string;
  group: Group;
  label: Label;
  /** Ein Satz dazu; fehlt er, gilt der des Generators. */
  hint?: Label;
  ink: string;
  /** Diese Regler stehen offen da, der Rest unter „Mehr einstellen“. */
  main: readonly string[];
  /** Knopf, der neu würfelt. */
  again?: Label;
  start?: ParamValues;
}
const [BLUE, BLACK, RED, GREEN, TEAL] = INKS.map((i) => i.hex) as [string, string, string, string, string];
const QR = ['type', 'text', 'ssid', 'password', 'encryption', 'hidden', 'name', 'company', 'phone', 'mail', 'website', 'to', 'subject', 'body', 'tel', 'smsTo', 'smsText', 'lat', 'lng'];

export const TILES: readonly Tile[] = [
  { id: 'model', group: 'picture', label: L('3D-Modell', '3D model'), hint: L('Aus einer STL-, OBJ- oder 3MF-Datei wird eine Zeichnung mit Licht und Schraffur, ein Blatt mit Ansichten oder eine Drehfolge.', 'Turns an STL, OBJ or 3MF file into a drawing with light and hatching, a sheet of views or a turnaround.'), ink: BLACK, main: [] },
  { id: 'punkte', group: 'picture', label: L('Punktbild', 'Dotted photo'), hint: L('Ein Foto aus getupften Punkten, Linien oder einem einzigen Strich.', 'A photo made of dots, lines or one single stroke.'), ink: BLACK, main: ['dots', 'points', 'levels', 'amplitude', 'cell', 'threshold', 'spacing', 'contrast', 'brightness'] },
  { id: 'contours', group: 'pattern', label: L('Höhenlinien', 'Contours'), hint: L('Eine erfundene Landschaft als Wanderkarte.', 'An invented landscape, drawn like a hiking map.'), ink: BLACK, main: ['scale', 'levels'], again: L('Andere Landschaft', 'Another landscape') },
  { id: 'flow', group: 'pattern', label: L('Strömung', 'Flow'), ink: TEAL, main: ['scale', 'spacing'], again: L('Andere Strömung', 'Another flow') },
  { id: 'ridges', group: 'pattern', label: L('Gebirge', 'Ridges'), ink: BLACK, main: ['rows', 'height'], again: L('Anderes Gebirge', 'Other ridges') },
  { id: 'truchet', group: 'pattern', label: L('Kacheln', 'Tiles'), ink: BLUE, main: ['size', 'lines'], again: L('Neu legen', 'Lay them again') },
  { id: 'voronoi', group: 'pattern', label: L('Zellen', 'Cells'), ink: GREEN, main: ['cells', 'gradient'], again: L('Andere Zellen', 'Other cells'), start: { style: 'stones' } },
  { id: 'spacefill', group: 'pattern', label: L('Raumfüller', 'Space filler'), ink: TEAL, main: ['type', 'order', 'round'] },
  { id: 'spiro', group: 'curve', label: L('Spirograph', 'Spirograph'), ink: BLUE, main: ['type', 'turns'], again: L('Andere Zahnräder', 'Other gears') },
  { id: 'harmonograph', group: 'curve', label: L('Pendel', 'Pendulum'), ink: BLUE, main: ['ratio', 'turns'], again: L('Neu anstoßen', 'Swing again') },
  { id: 'mandala', group: 'curve', label: L('Mandala', 'Mandala'), ink: RED, main: ['folds', 'rings'], again: L('Anderes Mandala', 'Another mandala') },
  { id: 'plant', group: 'curve', label: L('Zweig', 'Twig'), ink: GREEN, main: ['wild', 'lean', 'count'], again: L('Neu wachsen lassen', 'Grow again'), start: { species: 'branch' } },
  { id: 'shapes', group: 'curve', label: L('Formen', 'Shapes'), ink: RED, main: ['shape', 'corners', 'inner', 'fill', 'spacing'] },
  { id: 'letter', group: 'useful', label: L('Umschlag', 'Envelope'), hint: L('Adresse und Absender in deiner Schrift, dort, wo die Post sie erwartet. Du schreibst direkt auf den Umschlag.', 'Address and return address in your style, right where the post office expects them. You write straight onto the envelope.'), ink: BLUE, main: [] },
  { id: 'paper', group: 'useful', label: L('Papier', 'Paper'), ink: BLACK, main: ['type', 'spacing'] },
  { id: 'qr', group: 'useful', label: L('QR und Spotify', 'QR and Spotify'), ink: BLACK, main: [...QR, 'fill', 'mode', 'logo'] },
  { id: 'maze', group: 'useful', label: L('Labyrinth', 'Maze'), ink: BLACK, main: ['columns', 'solution'], again: L('Anderes Labyrinth', 'Another maze') },
  { id: 'wave', group: 'useful', label: L('Tonspur', 'Sound wave'), ink: RED, main: ['style', 'bars'] },
  { id: 'fxplot', group: 'useful', label: L('Funktion', 'Function'), ink: BLACK, main: ['formula', 'from', 'to', 'numbers'] },
  { id: 'pentest', group: 'useful', label: L('Stifttest', 'Pen test'), ink: BLACK, main: ['square', 'rings'] },
];
export const tileOf = (id: string | undefined): Tile | undefined => TILES.find((t) => t.id === id);

/** Werkzeuge aus Version 1, die anders heißen: `?tool=…`. */
const OLD: Readonly<Record<string, string>> = { spotify: 'qr', tsp: 'punkte' };
export const fromOld = (tool: string): string | undefined => tileOf(OLD[tool] ?? tool)?.id;

const FEW = [L('wenige', 'few'), L('viele', 'many')] as const;
const TIGHT = [L('eng', 'tight'), L('weit', 'wide')] as const;
const SIZE = [L('klein', 'small'), L('groß', 'large')] as const;
/** Worte an den Enden der Regler. */
export const ENDS: Readonly<Record<string, readonly [Label, Label]>> = {
  levels: FEW, rows: FEW, lines: FEW, cells: FEW, rings: FEW, folds: FEW, turns: FEW, count: FEW, bars: FEW, dots: FEW, points: FEW, columns: FEW, corners: FEW,
  spacing: TIGHT, gap: TIGHT,
  scale: SIZE, size: SIZE, cell: SIZE, square: SIZE,
  height: [L('flach', 'low'), L('hoch', 'high')],
  gradient: [L('gleich groß', 'even'), L('gemischt', 'mixed')],
  wild: [L('ordentlich', 'tidy'), L('wild', 'wild')],
  lean: [L('nach links', 'to the left'), L('nach rechts', 'to the right')],
  order: [L('grob', 'coarse'), L('fein', 'fine')],
  inner: [L('spitz', 'pointed'), L('rund', 'round')],
  contrast: [L('weich', 'soft'), L('hart', 'hard')],
  brightness: [L('dunkler', 'darker'), L('heller', 'lighter')],
  amplitude: [L('ruhig', 'calm'), L('kräftig', 'strong')],
};

const whole = (from: number, to: number): number => from + Math.floor(Math.random() * (to - from + 1));
/** Würfelt neu. Beim Spirographen sind es die Zahnräder, sonst der Startwert. */
export function rolled(tile: Tile): Record<string, ParamValue> {
  if (tile.id !== 'spiro') return { seed: whole(1, 9999) };
  const a = whole(60, 120);
  return { a, b: whole(Math.round(a * 0.3), Math.round(a * 0.75)), c: whole(20, 90) };
}
