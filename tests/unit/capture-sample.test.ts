import { expect, test } from 'vitest';
import { Aligner } from '../../src/engine/align/align.ts';
import { START_FONTS } from '../../src/engine/align/types.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { breakLines, lineOf, written } from '../../src/features/capture/lines.ts';
import { crossing, doubt, lacking, moved, nextWords, open, worthSeeing } from '../../src/features/capture/matching.ts';
import { screenLines } from '../support/screen-sample.ts';

const TEXT = 'Gestern war ich mit Jakob auf dem Markt, gleich hinter der alten Brücke. Wir haben Äpfel, Quitten und zwei Gläser Honig gekauft.';

test('Umbruch hält die Breite und verliert kein Wort', () => {
  for (const width of [320, 700, 1100]) {
    const lines = breakLines(TEXT, width);
    expect(lines.join(' ')).toBe(TEXT);
    expect(Math.max(...lines.map((l) => l.length)) * 3.7 * 1.1).toBeLessThan(Math.max(width * 0.2, 60));
  }
});

test('Fortschritt folgt der Tinte: Zeile, Wort, letzte Zeile', () => {
  const { lines, strokes } = screenLines(TEXT, 900);
  const pen = strokes.map((points) => ({ points }));
  expect(new Set(pen.map((s) => lineOf(s, lines.length))).size).toBe(lines.length);
  expect(written(lines, [])).toMatchObject({ last: -1, chars: 0, at: { line: 0, word: 0 } });
  const all = written(lines, pen);
  expect(all.last).toBe(lines.length - 1);
  expect(all.chars).toBeGreaterThan(TEXT.length * 0.85);
  const some = pen.filter((s) => lineOf(s, lines.length) < 2);
  expect(written(lines, some).at).toEqual({ line: 1, word: lines[1]!.split(' ').length - 1 });
});

test('Grenze ziehen: geneigte Linie, Stelle in halber x-Höhe, Eingriff wirkt genau dort', async () => {
  const { lines, strokes } = screenLines('schnell hinter alten Brücken wohnen', 1100, 'EMSAllure', { slantDeg: 14, connect: 1 });
  const start = await Promise.all(START_FONTS.map(async (n) => (await loadBuiltinFont(n))!));
  const a = new Aligner({ text: lines.join(' '), strokes: strokes.map((points) => ({ points })), start });
  const steps = a.run();
  while (!steps.next().done);
  const before = a.result();
  const word = before.words.findIndex((w) => w.letters.some((l) => l.edge && l.pieces.length));
  const w = before.words[word]!;
  const letter = w.letters.findIndex((l) => l.edge);
  const edge = w.letters[letter]!.edge!;
  // Die Linie steht in Schreibneigung, nicht senkrecht.
  expect(edge[0][0]).toBeGreaterThan(edge[1][0]);
  expect(crossing(edge, edge[1][1])).toBeCloseTo(edge[1][0]);
  const to = moved(before, w, letter, 1.2);
  const after = a.edit({ type: 'boundary', word, letter, at: to });
  const now = moved(after, after.words[word]!, letter, 0);
  expect(now[0]).toBeGreaterThan(moved(before, w, letter, 0)[0]);
  expect(Math.abs(now[0] - to[0])).toBeLessThan(1.2);
});

test('Gefragt wird nur nach Wörtern, die fehlende Zeichen bringen', () => {
  const letter = (char: string, status: 'sure' | 'check', confidence = 0.5) => ({ char, status, confidence, position: 'any' as const, pieces: [], joined: false, edge: [[0, 0], [0, 1]] as [[number, number], [number, number]] });
  const r = {
    words: [
      { text: 'ab', line: 0, letters: [letter('a', 'sure'), letter('b', 'check', 0.4)] },
      { text: 'b', line: 0, letters: [letter('b', 'check', 0.7)] },
      { text: 'a', line: 0, letters: [letter('a', 'check', 0.9)] },
    ],
    lines: [{ y: 0, slope: 0 }], xHeight: 3, slantDeg: 0, unused: [],
  };
  expect(lacking(r)).toEqual(['b']);
  expect(worthSeeing(r)).toEqual([1]);
  expect(nextWords(r, new Set([1]), true)).toEqual([0, 2]);
  expect(r.words.map(open)).toEqual([true, true, true]);
  expect(doubt(r.words[0]!)).toEqual({ letter: 1, edge: 0 });
  expect(doubt(r.words[1]!)).toEqual({ letter: 0, edge: null });
});
