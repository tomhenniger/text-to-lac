import type { ParamValues } from './params.ts';

export type Point = [x: number, y: number];
/** Offene oder geschlossene Polylinie, mindestens zwei Punkte. */
export type Stroke = Point[];
export type Lang = 'de' | 'en';
export interface Label {
  de: string;
  en: string;
}

export type GlyphPosition = 'any' | 'initial' | 'medial' | 'final';

/** Eine Variante eines Zeichens, Font-Einheiten, y nach oben. */
export interface Glyph {
  id: string;
  advance: number;
  strokes: Stroke[];
  /** `derived` (aus eigenen Zeichen gebaut) und `borrowed` (aus einer eingebauten Schrift) gibt es nur im Satz, nie gespeichert. */
  source: 'screen' | 'paper' | 'import' | 'v1' | 'derived' | 'borrowed';
  position: GlyphPosition;
  confidence?: number;
}

export interface FontMetrics {
  upem: 1000;
  cap: number;
  xHeight: number;
  ascent: number;
  descent: number;
}

/** Aus echten Sätzen gemessen. Längen in Font-Einheiten, damit das Profil zu jeder Schriftgröße passt. */
export interface StyleProfile {
  measured: boolean;
  /** Zusätzliche Neigung gegenüber den erfassten Glyphen, in Grad, positiv nach rechts. */
  slantDeg: number;
  /** Streuung der Größe, relativ (0,04 = ±4 %). */
  sizeJitter: number;
  baselineJitter: number;
  /** Größter Anstieg oder Abfall einer Zeile, Einheiten je 1000 Einheiten Zeilenlänge. */
  baselineDrift: number;
  letterSpacing: number;
  spacingJitter: number;
  /** Faktor auf die Breite des Leerzeichens. */
  wordSpacing: number;
  /** 0 = Druckschrift, 1 = durchgehend verbunden. */
  connect: number;
}

export interface GlyphEntry {
  /** 1..n Zeichen: „a“, „sch“, „und“. */
  key: string;
  variants: Glyph[];
}

/** Abstand eines Buchstabenpaars in Font-Einheiten, zusätzlich zu den Vorbreiten und `style.letterSpacing`. */
export interface PairSpacing {
  left: string;
  right: string;
  gap: number;
  /** Wie oft das Paar gemessen wurde. */
  count: number;
}

export interface HandFont {
  format: 'handschrift-font';
  version: 2;
  id: string;
  name: string;
  mode: 'basic' | 'detailed';
  createdAt: string;
  updatedAt: string;
  metrics: FontMetrics;
  spaceWidth: number;
  glyphs: GlyphEntry[];
  style: StyleProfile;
  /** Fehlt, solange keine Abstände gemessen sind. */
  pairs?: PairSpacing[];
  /** So groß schreibt die Hand auf Papier: Versalhöhe in mm, am Prüfblatt gemessen. */
  size?: number;
}

export type ProcessKind = 'draw' | 'fill' | 'cut';
export type Resolution = 1 | 2 | 3 | 4 | 5;

export interface Transform {
  /** Lage des Ebenen-Ursprungs auf dem Blatt in mm. */
  x: number;
  y: number;
  scale: number;
  /** Grad im Uhrzeigersinn um den Ebenen-Ursprung. */
  rotation: number;
}

export interface Paper {
  preset: string;
  w: number;
  h: number;
  ruling: 'none' | 'lined' | 'grid' | 'dots';
  /** Linienabstand in mm und Lage der ersten Linie ab Blattoberkante. */
  rulingSpacing: number;
  rulingTop: number;
  /** Lage der oberen linken Blattecke auf der Matte in mm. */
  matX: number;
  matY: number;
  /** Drehung des Blatts auf der Matte um diese Ecke, Grad im Uhrzeigersinn. */
  rotation: number;
}

export type PenKind = 'fine' | 'gel' | 'marker' | 'watercolor';

/** Ein echter Stift. Projekte vor den Stiften kennen nur Farbe und Breite; das ist ein eigener Stift ohne Namen. */
export interface Pen {
  color: string;
  /** Strichbreite auf dem Papier in mm. */
  width: number;
  kind?: PenKind | undefined;
  /** Zeichentempo in mm/s; ohne Angabe gilt das des Maschinen-Presets. */
  speed?: number | undefined;
  /** Name eines eigenen Stifts. */
  name?: string | undefined;
}

/** Zweiter Zug mit eigenem Stift. Maße in mm auf dem Papier, unabhängig von Größe und Drehung der Ebene. */
export interface SecondStroke {
  kind: 'shadow' | 'outline';
  pen: Pen;
  /** Versatz des Schattens nach rechts und unten. */
  dx: number;
  dy: number;
  /** Luft zwischen Strich und Kontur. */
  distance: number;
}

export interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  pen: Pen;
  process: ProcessKind;
  /** Gewünschte Strichstärke in mm. Über der Stiftbreite entsteht sie durch mehrere versetzte Züge. */
  lineWidth?: number | undefined;
  second?: SecondStroke | undefined;
  /** An der senkrechten Mitte der Zeichnung gespiegelt; waagerecht gespiegelt ist dasselbe um 180° gedreht. */
  mirrored?: boolean | undefined;
}

export interface Variation {
  /** ± Grad. */
  rotation: number;
  /** Relativ zur Buchstabengröße. */
  size: number;
  /** Die folgenden Werte relativ zur Versalhöhe. */
  baseline: number;
  spacing: number;
  /** Weiche Verformung ganzer Zeichen. */
  wobble: number;
  /** Größte Steigung einer Zeile (0,01 = 1 mm auf 100 mm). */
  drift: number;
  /** ± Grad. */
  slant: number;
}

/** Stelle mit eigenem Stift: Zeichen `from` bis vor `to`, gezählt wie in `glyphOverrides`. */
export interface PenMark {
  from: number;
  to: number;
  pen: Pen;
}
export interface PenCycle {
  by: 'line' | 'word' | 'letter';
  order: 'cycle' | 'random';
  pens: Pen[];
}
export interface TextPens {
  /** Aufsteigend und ohne Überschneidung. Gehen vor `auto`. */
  marks: PenMark[];
  auto: PenCycle | null;
}

/** Rahmen, in dem der Text umbricht; seine Breite ist `width`, sein Ursprung die linke obere Ecke. */
export interface TextFrame {
  height: number;
  /** Größe so wählen, dass der Rahmen gefüllt ist; `size` zählt dann nicht. */
  fit: boolean;
  /** Größte Versalhöhe beim Einpassen. */
  maxSize: number;
  align: 'top' | 'middle' | 'bottom';
  /** Beim Einpassen lieber kleiner werden als geschriebene Zeilen umzubrechen, etwa bei Anschriften. */
  keepLines?: boolean | undefined;
}

export interface TextLayer {
  type: 'text';
  text: string;
  fontId: string;
  /** Versalhöhe in mm. */
  size: number;
  /** Umbruchbreite in mm, null = nur an Zeilenenden. */
  width: number | null;
  align: 'left' | 'center' | 'right';
  /** Faktor auf die Versalhöhe. */
  lineHeight: number;
  /** Zusatzabstand je Buchstabe, relativ zur Versalhöhe. */
  letterSpacing: number;
  wordSpacing: number;
  /** Feste Neigung in Grad. */
  slant: number;
  connect: number;
  variation: Variation;
  seed: number;
  /** Zeilen auf die Linien des Papiers setzen; dann zählt lineHeight nicht. */
  onRuling: boolean;
  arrange: 'lines' | 'circle';
  circle: { radius: number; inside: boolean; repeat: boolean };
  lineOffsets: { line: number; dx: number; dy: number }[];
  /** index zählt Zeichen im Text; char sichert, dass die Änderung nur gilt, solange dort dasselbe steht. */
  glyphOverrides: { index: number; char: string; dx: number; dy: number; variant: number | null }[];
  pens?: TextPens | undefined;
  frame?: TextFrame | undefined;
}

export interface TraceLayer {
  type: 'trace';
  imageId: string;
  /** Breite des entzerrten Blatts oder Bildes in mm. */
  width: number;
  /** Blattecken im Bild (0..1), Reihenfolge oben links, oben rechts, unten rechts, unten links. */
  corners: [Point, Point, Point, Point] | null;
  params: ParamValues;
}

export interface ImageStyleLayer {
  type: 'image';
  imageId: string;
  width: number;
  style: string;
  params: ParamValues;
  /** Hex-Farben, leer = ein Stift. */
  palette: string[];
  fontId: string | null;
}

export interface BezierAnchor {
  x: number;
  y: number;
  /** Griffe relativ zum Ankerpunkt. */
  in: Point | null;
  out: Point | null;
}
export type PathItem =
  | { kind: 'line'; points: Stroke; color: string | null }
  | { kind: 'bezier'; anchors: BezierAnchor[]; closed: boolean; color: string | null };

export interface PathLayer {
  type: 'path';
  paths: PathItem[];
}

export interface SvgLayer {
  type: 'svg';
  /** Quelltext der SVG-Datei; wird nur gelesen, nie in die Seite eingehängt. */
  source: string;
  width: number;
  params: ParamValues;
}

export interface GeneratorLayer {
  type: 'generator';
  generator: string;
  params: ParamValues;
  assetId: string | null;
  /** Handschrift für Beschriftungen, etwa Maße und Anschriften; ohne Angabe die schlichte Schrift. */
  fontId?: string | undefined;
  /** Eigener Stift der Maße auf dem Ansichtenblatt; ohne Angabe zeichnet sie der Stift der Ebene. */
  dimPen?: Pen | undefined;
  /** Maße ausgeblendet: Sie behalten Auswahl, Lage und Platz, werden aber weder gezeigt noch gezeichnet. */
  dimsHidden?: boolean | undefined;
}

export type LayerContent = TextLayer | TraceLayer | ImageStyleLayer | PathLayer | SvgLayer | GeneratorLayer;
export type Layer = LayerBase & LayerContent;

/** Blasses Bild unter dem Blatt zum Nachziehen von Hand; wird nie ausgegeben. */
export interface Underlay {
  imageId: string;
  x: number;
  y: number;
  width: number;
  rotation: number;
  opacity: number;
  visible: boolean;
}

export interface Doc {
  format: 'handschrift-doc';
  version: 2;
  id: string;
  name: string;
  paper: Paper;
  machine: 'A2L';
  resolution: Resolution;
  /** Unten nach oben. */
  layers: Layer[];
  underlay: Underlay | null;
  /** Eigene Stifte dieses Projekts. */
  pens?: Pen[] | undefined;
}

/** Striche mit gemeinsamem Stift, wie sie in den Export gehen. */
export interface StrokeGroup {
  name: string;
  /** Hex-Farbe oder null für den Stift der Ebene. */
  color: string | null;
  /** Eigener Stift der Gruppe; geht vor `color`. */
  pen?: Pen | undefined;
  /** Maße eines Ansichtenblatts. Stift und Sichtbarkeit bekommen sie erst mit `dimInk`. */
  dims?: true;
  strokes: Stroke[];
}

/** Ergebnis jeder Ebene: Striche in mm, Ursprung oben links, y nach unten. */
export interface Drawing {
  groups: StrokeGroup[];
  w: number;
  h: number;
  /** Feste Lage auf dem Papier; sie geht der gespeicherten Lage der Ebene vor. */
  place?: Transform;
  /** Nur beim Ansichtenblatt. */
  sheet?: SheetInfo;
}
/** Was die Oberfläche über ein Ansichtenblatt wissen muss. */
export interface SheetInfo {
  /** Gezeichneter Maßstab als Faktor. */
  scale: number;
  /** Der gewählte Maßstab passt nicht auf das Papier; gezeichnet ist der größte passende. */
  tooLarge: boolean;
  dims: SheetDim[];
  /** Mitte, halbe Größe und Name der Ansichten mit Maßen, wie `dims` vom Rand der Zeichnung aus. */
  views: { name: 'front' | 'side' | 'top'; x: number; y: number; half: readonly [number, number] }[];
}
/** Ein Maß für die Liste in der Oberfläche. */
export interface SheetDim {
  id: string;
  kind: 'outer' | 'diameter' | 'radius' | 'distance' | 'depth' | 'angle';
  /** Wofür es steht, siehe `What` in `measures.ts`. */
  what: string;
  /** Mit Punkt als Komma. */
  text: string;
  count: number;
  view: 'front' | 'side' | 'top';
  /** Auf dem Blatt, abgeschaltet, ohne Platz, oder am Modell nicht mehr zu finden. */
  state: 'shown' | 'off' | 'crowded' | 'lost';
  /** Zum Greifen und Hervorheben. */
  strokes: Stroke[];
  /** Stelle, die beim Verschieben zählt, und das Maß, dessen Lage gilt: An einer Hinweislinie hängen manchmal mehrere. */
  at: Point;
  leads: string;
}
