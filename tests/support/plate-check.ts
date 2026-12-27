import { expect, it } from 'vitest';
import { scoreScene } from '../../tools/pruefstand/plate-one.ts';
import { SCENES } from './plate-scenes.ts';

/** Je Szene ein Test; auf mehrere Dateien verteilt, damit sie nebeneinander laufen. */
export function checkScenes(...ids: string[]): void {
  it.each(ids.map((id) => SCENES.find((s) => s.id === id)!))('$id: $title', (scene) => {
    const { score } = scoreScene(scene);
    expect(score, JSON.stringify(score)).toMatchObject({ ok: true });
  });
}
