import type { Doc } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { settings } from '../store/settings.ts';
import { newDocument } from './files.ts';
import { GENERATORS_VIEW, go, TRACE, useRoute } from './route.ts';

/** Liegt ein Foto der Platte unter dem Entwurf? Dann steht das Papier fest. Das Bild unter einer Nachzeichnung ist keines. */
export const onPlate = ({ underlay, layers }: Doc): boolean => underlay !== null && !layers.some((l) => 'imageId' in l && l.imageId === underlay.imageId);
/** Fotografiertes Papier, auf dem noch nichts ist: Das nächste Stück kommt darauf statt auf ein neues Blatt. */
export const plateWaits = (doc: Doc = useEditor.getState().doc): boolean => onPlate(doc) && !doc.layers.length;

/** Öffnet das Foto der Platte. Wo ein neues Blatt begonnen hätte, bekommt auch das Foto eines. */
export async function openPlate(): Promise<void> {
  const { view, params } = useRoute.getState();
  const generator = view === GENERATORS_VIEW && !params.dazu && !params.ebene;
  const trace = view === TRACE && !params.schritt;
  if (settings.getState().mode === 'simple' && (view === '' || generator || trace)) {
    const { doc } = useEditor.getState();
    if (doc.layers.length || doc.underlay) await newDocument();
    if (generator) go(view, { ...params, dazu: '1' }, true);
  }
  go('platte');
}
