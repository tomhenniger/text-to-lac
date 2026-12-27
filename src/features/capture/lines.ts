import type { PenStroke } from '../../engine/align/types.ts';

/** Maße einer Zeile am Bildschirm in px bei Maßstab 1: Vorgabe oben, darunter Mittel- und Grundlinie. */
export const ROW = 109;
export const BASE = 80;
export const MID = 16;
/** Ein px entspricht auf dem iPad rund 0,2 mm; genau muss es nicht sein, die Zuordnung misst die Schriftgröße selbst. */
export const MM = 0.2;
/** Übliche Breite eines geschriebenen Zeichens samt Abstand in mm, bis die eigene bekannt ist. */
const CHAR = 3.7;

/** Bricht den Text in Zeilen, die auch weit geschrieben auf die Breite passen. Der Umbruch gilt danach fest. */
export function breakLines(text: string, width: number): string[] {
  const most = Math.max(12, Math.floor((width * MM) / (CHAR * 1.15)));
  const out: string[] = [];
  for (const part of text.split('\n')) {
    let line = '';
    for (const word of part.split(/\s+/u).filter(Boolean)) {
      if (line && line.length + 1 + word.length > most) {
        out.push(line);
        line = word;
      } else line += (line && ' ') + word;
    }
    if (line) out.push(line);
  }
  return out;
}

/** Zeile, in der ein Strich steht. */
export function lineOf({ points }: PenStroke, count: number): number {
  const ys = points.map((p) => p[1]);
  const mid = (Math.min(...ys) + Math.max(...ys)) / 2 / MM;
  return Math.max(0, Math.min(count - 1, Math.round((mid - (BASE - MID / 2)) / ROW)));
}

export interface Written {
  /** Rechter Rand der Tinte je Zeile in mm, 0 ohne Tinte. */
  reach: readonly number[];
  /** Letzte Zeile mit Tinte, −1 ohne. */
  last: number;
  /** Geschriebene Zeichen des Texts, geschätzt aus der eigenen Weite. */
  chars: number;
  /** Zeile und Wort, an denen gerade geschrieben wird; das Wort ist geschätzt. */
  at: { line: number; word: number };
}

/** Wie weit der Text geschrieben ist. */
export function written(lines: readonly string[], strokes: readonly PenStroke[]): Written {
  const reach = lines.map(() => 0);
  for (const s of strokes) {
    const l = lineOf(s, lines.length);
    for (const [x] of s.points) if (x > reach[l]!) reach[l] = x;
  }
  const last = reach.findLastIndex((x) => x > 0);
  const line = strokes.length ? lineOf(strokes.at(-1)!, lines.length) : 0;
  const widths = lines.flatMap((l, i) => (reach[i] && i !== line && i < last ? [reach[i]! / l.length] : [])).sort((a, b) => a - b);
  const wide = widths[widths.length >> 1] ?? CHAR;
  const share = lines.map((l, i) => Math.min(l.length, i < last ? l.length : reach[i]! / wide));
  let word = 0;
  let end = -1;
  const words = lines[line]?.split(' ') ?? [];
  const pos = reach[line]! / wide;
  while (word < words.length - 1 && pos > (end += words[word]!.length + 1) + 0.5) word++;
  return { reach, last, chars: Math.round(share.reduce((a, b) => a + b, 0)), at: { line, word } };
}
