import { TRACE, showSheet, go } from '../../app/route.ts';
import type { Point } from '../../engine/types.ts';
import { settings } from '../../store/settings.ts';

/** Ein Bild von außen: Im einfachen Modus beginnt damit das Nachzeichnen, sonst kommt es aufs Blatt. */
export async function photoIn(file: File, at: readonly [number, number] | null): Promise<void> {
  if (settings.getState().mode === 'simple' && !at) {
    go(TRACE);
    const { takePhoto } = await import('./trace-model.ts');
    await takePhoto(file);
    return;
  }
  if (!at) showSheet();
  await (await import('../../app/insert.ts')).insertImage(file, at as Point | null);
}
