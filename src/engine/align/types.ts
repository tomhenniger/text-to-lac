import type { FontFace } from '../font/face.ts';
import type { GlyphPosition, Point, Stroke } from '../types.ts';

/** Ein geschriebener Strich in mm auf dem Blatt, y nach unten. Zeit (ms) und Druck (0..1) je Punkt, wenn bekannt. */
export interface PenStroke {
  points: Stroke;
  t?: readonly number[];
  pressure?: readonly number[];
}

export type StartFont = Pick<FontFace, 'metrics' | 'glyphs'>;

export interface AlignInput {
  text: string;
  strokes: readonly PenStroke[];
  /** Startvorlagen, eigene zuerst; jede Schrift wird für sich entzerrt. */
  start: readonly StartFont[];
  /** Bekannte Grundlinien (y in mm bei x = 0, Anstieg je mm) einer linierten Vorlage. */
  baselines?: readonly { y: number; slope: number }[];
}

/** Teil eines Eingabestrichs, `from` und `to` als Weglänge in mm ab Strichanfang. */
export interface Piece {
  stroke: number;
  from: number;
  to: number;
}

/**
 * sure: automatisch übernommen. check: zur Prüfung. missing: nicht gefunden.
 * confirmed und rejected: von Hand entschieden.
 */
export type LetterStatus = 'sure' | 'check' | 'missing' | 'confirmed' | 'rejected';

export interface AlignedLetter {
  char: string;
  position: GlyphPosition;
  status: LetterStatus;
  /** Geschätzte Wahrscheinlichkeit 0..1, dass Strich und Buchstabe zusammengehören. */
  confidence: number;
  pieces: Piece[];
  /** Geht der Stift ohne Absetzen zum nächsten Buchstaben weiter? */
  joined: boolean;
  /** Grenze zum nächsten Buchstaben in mm auf dem Blatt, von oben nach unten in Schreibneigung; null am Wortende. */
  edge: [Point, Point] | null;
}

export interface AlignedWord {
  text: string;
  /** Zeile auf dem Blatt, −1 wenn das Wort fehlt. */
  line: number;
  letters: AlignedLetter[];
}

export interface AlignResult {
  words: AlignedWord[];
  /** Grundlinie je Zeile und x-Höhe in mm, Neigung in Grad nach rechts. */
  lines: { y: number; slope: number }[];
  xHeight: number;
  slantDeg: number;
  /** Striche ohne Buchstaben: Streichungen, Doppeltes, Unbekanntes. */
  unused: Piece[];
}

export interface AlignProgress {
  phase: 'lines' | 'match' | 'learn' | 'done';
  /** 0..1 über alle Runden. */
  done: number;
}

/** Eingebaute Schriften, mit denen die Zuordnung ohne eigene Vorlagen startet; eine eigene Schrift gehört davor. */
export const START_FONTS: readonly string[] = ['EMSReadability', 'EMSTech', 'EMSElfin', 'EMSNixish', 'EMSOsmotron', 'HersheySans1', 'EMSAllure', 'EMSFelix', 'HersheyScript1'];
