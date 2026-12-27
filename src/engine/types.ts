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
  source: 'screen' | 'paper' | 'import' | 'v1';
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
}

export interface Pen {
  color: string;
  width: number;
}

export interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  transform: Transform;
  pen: Pen;
  process: ProcessKind;
}

export interface Variation {
  /** ± Grad. */
  rotation: number;
  /** Relativ zur Buchstabengröße. */
  size: number;
  /** Die folgenden Werte relativ zur Versalhöhe. */
  baseline: number;
  spacing: number;
  wobble: number;
  /** Größte Steigung einer Zeile (0,01 = 1 mm auf 100 mm). */
  drift: number;
  /** ± Grad. */
  slant: number;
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
}

/** Striche mit gemeinsamem Stift, wie sie in den Export gehen. */
export interface StrokeGroup {
  name: string;
  /** Hex-Farbe oder null für den Stift der Ebene. */
  color: string | null;
  strokes: Stroke[];
}

/** Ergebnis jeder Ebene: Striche in mm, Ursprung oben links, y nach unten. */
export interface Drawing {
  groups: StrokeGroup[];
  w: number;
  h: number;
}
