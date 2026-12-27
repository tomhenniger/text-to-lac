import { describe, expect, it } from 'vitest';
import { foldStubs } from '../../src/engine/scan/fold.ts';
import type { Stroke } from '../../src/engine/types.ts';

const fold = (s: Stroke[]): Stroke[] => foldStubs(s, 0.2, 2, 1);
const stem: Stroke = [[0, 0], [0, 5]];

describe('Kurze Ansätze mitschreiben', () => {
  it('hängt eine Serife ans Ende: kurze Seite hin und zurück, dann die lange', () => {
    expect(fold([[[-0.5, 5], [1, 5]], stem])).toEqual([[[0, 0], [0, 5], [0, 5], [-0.5, 5], [0, 5], [1, 5]]]);
  });
  it('fährt einen Ansatz in der Mitte hin und zurück', () => {
    expect(fold([stem, [[0.8, 2], [0, 2]]])).toEqual([[[0, 0], [0, 2], [0, 2], [0.8, 2], [0, 2], [0, 2], [0, 5]]]);
  });
  it('lässt Querstriche, lange Balken, freie Punkte und Ecken in Ruhe', () => {
    for (const other of [[[-1, 2], [1, 2]], [[-2, 5], [2, 5]], [[1, 0], [1.1, 0]], [[0, 5], [1, 5]]] as Stroke[]) expect(fold([stem, other])).toEqual([stem, other]);
  });
});
