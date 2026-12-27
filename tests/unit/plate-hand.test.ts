import { describe, expect, it } from 'vitest';
import { scoreScene } from '../../tools/pruefstand/plate-one.ts';
import { checkScenes } from '../support/plate-check.ts';
import { strangeScene } from '../support/plate-scenes.ts';

describe('Ungenaue Ecken von Hand richtet das Raster', () => checkScenes('hand', 'hand-8', 'hand-klebeflaeche'));

describe('Fremde Matte: fragen, auch wenn das Raster fast passt', () => {
  it.each([[0, '13 mm'], [2, '15,24 mm'], [5, '15 mm ohne Aufdruck']])('%i: %s', (i) => {
    expect(scoreScene(strangeScene(i)).score.asked).not.toEqual([]);
  });
});
