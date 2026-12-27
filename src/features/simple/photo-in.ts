import { GENERATORS_VIEW, go, showSheet, TRACE, useRoute } from '../../app/route.ts';
import type { Point } from '../../engine/types.ts';
import { settings } from '../../store/settings.ts';

/** Ein Bild von außen: Im einfachen Modus beginnt damit das Nachzeichnen, sonst kommt es aufs Blatt. */
export async function photoIn(file: File, at: readonly [number, number] | null): Promise<void> {
  const { view, params } = useRoute.getState();
  // Wer gerade ein Punktbild einstellt, meint mit dem Foto genau das.
  if (view === GENERATORS_VIEW && params.art === 'punkte') return bringIn('punkte', file, null);
  if (settings.getState().mode === 'simple' && !at) {
    go(TRACE);
    const { takePhoto } = await import('./trace-model.ts');
    await takePhoto(file);
    return;
  }
  if (!at) showSheet();
  await (await import('../../app/insert.ts')).insertImage(file, at as Point | null);
}

/** Modell, Ton oder Foto für einen Generator. */
export async function bringIn(tile: string, file: File, at: readonly [number, number] | null): Promise<void> {
  if (!at && (settings.getState().mode === 'simple' || useRoute.getState().view === GENERATORS_VIEW)) {
    await (await import('./generator-model.ts')).bring(tile, file);
    return;
  }
  if (!at) showSheet();
  const m = await import('../../app/insert.ts');
  await (tile === 'model' ? m.insertModel : tile === 'wave' ? m.insertAudio : m.insertImage)(file, at as Point | null);
}
