import { create } from 'zustand';
import { DEFAULT_PEN } from '../../app/layers.ts';
import type { PhotoStyle } from '../../engine/trace/styles.ts';
import type { Pen } from '../../engine/types.ts';

/** Bedienung des Pro-Modus, die nicht ins Dokument gehört. */
interface Studio {
  /** Was das Auswahlwerkzeug greift. */
  pick: 'layer' | 'stroke';
  alignTo: 'sheet' | 'selection';
  keepRatio: boolean;
  /** Mit diesem Stift entsteht Neues. */
  pen: Pen;
  /** Die Pipette wartet auf einen Klick. */
  pipette: boolean;
  /** Ebene, über der die Pipette gerade schwebt. */
  target: string | null;
  /** Ansichtenblatt, von dem gerade nur die Maße gemeint sind; siehe `dims-pen.ts`. */
  dims: string | null;
  /** Größte Abweichung beim Glätten eines Freihandstrichs in mm. */
  smooth: number;
  /** Durchmesser des Radierers in mm. */
  eraser: number;
  /** Was ein Klick im Text greift. */
  grab: 'write' | 'glyph' | 'line';
  /** Schrift für neuen Text; null: die erste eigene, sonst die mitgelieferte. */
  fontId: string | null;
  /** Foto neben dem Ergebnis, Ecken ziehen oder das Blatt. */
  traceView: 'sheet' | 'compare' | 'corners';
  /** Wie das nächste Bild gezeichnet wird: `lines` zieht Linien nach, sonst ein Foto-Stil. */
  photoStyle: 'lines' | PhotoStyle;
  /** Zuletzt gewählter Generator und seine Voreinstellung. */
  generator: { id: string; preset: string };
  /** Übersicht der Generatoren ist offen. */
  gallery: boolean;
}
export const useStudio = create<Studio>(() => ({ pick: 'layer', alignTo: 'sheet', keepRatio: true, pen: DEFAULT_PEN, pipette: false, target: null, dims: null, smooth: 0.3, eraser: 3, grab: 'write', fontId: null, traceView: 'sheet', photoStyle: 'lines', generator: { id: 'contours', preset: '' }, gallery: false }));
export const setStudio = (change: Partial<Studio>): void => useStudio.setState(change);

/** Text, in dem gerade geschrieben wird. Stellen zählen in Zeichen; `head` ist die Schreibmarke. */
interface TextEdit {
  id: string | null;
  anchor: number;
  head: number;
  /** Gegriffenes Zeichen oder gegriffene Zeile, je nach `grab`. */
  held: number | null;
}
const IDLE: TextEdit = { id: null, anchor: 0, head: 0, held: null };
export const useTextEdit = create<TextEdit>(() => IDLE);
export const stopText = (): void => useTextEdit.setState(IDLE);
/** Markierte Stelle in dieser Ebene, sonst null. */
export function markedRange(s: TextEdit, id: string): { from: number; to: number } | null {
  if (s.id !== id || s.anchor === s.head) return null;
  return { from: Math.min(s.anchor, s.head), to: Math.max(s.anchor, s.head) };
}

/** Ausgewählte Striche einer Pfad-Ebene, gezählt wie in `paths`. */
export const useStrokes = create<{ layer: string | null; picked: readonly number[] }>(() => ({ layer: null, picked: [] }));
/** Knotenwerkzeug: der Pfad, an dem gearbeitet wird, und seine gewählten Anker. */
export const useNodes = create<{ layer: string | null; item: number | null; anchors: readonly number[] }>(() => ({ layer: null, item: null, anchors: [] }));
/** Anker des Pfads, der gerade mit der Feder entsteht. */
export const useDraft = create<{ count: number }>(() => ({ count: 0 }));
