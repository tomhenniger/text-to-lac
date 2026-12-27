import type { Command, Context } from '../../app/feature.ts';
import { align, type Edge, raised, removeLayers, reorder, setLocked, setVisible, turn } from '../../app/layers.ts';
import { useRenaming } from '../../app/ui-state.ts';
import type { Label } from '../../engine/types.ts';
import type { IconName } from '../../ui/icon.tsx';

const some = (c: Context): boolean => c.layers.length > 0;
const free = (c: Context): boolean => c.layers.some((l) => !l.locked);
const pro = (c: Context): boolean => c.mode === 'pro';
const step = (by: 1 | -1) => (c: Context): void => reorder(raised(c.doc.layers.map((l) => l.id), c.selection, by));

const EDGES: readonly [Edge, IconName, Label][] = [
  ['left', 'alLinks', { de: 'Links ausrichten', en: 'Align left' }],
  ['centerX', 'alMitteH', { de: 'Waagerecht mittig ausrichten', en: 'Align horizontal centers' }],
  ['right', 'alRechts', { de: 'Rechts ausrichten', en: 'Align right' }],
  ['top', 'alOben', { de: 'Oben ausrichten', en: 'Align top' }],
  ['centerY', 'alMitteV', { de: 'Senkrecht mittig ausrichten', en: 'Align vertical centers' }],
  ['bottom', 'alUnten', { de: 'Unten ausrichten', en: 'Align bottom' }],
];

/** Menü „Ebene“. Gruppen: 0 anlegen und löschen, 10 Reihenfolge, 20 sperren, 30 je Art der Ebene. */
export const layerCommands: readonly Command[] = [
  { id: 'studio.rename', menu: 'layer', group: 0, order: 20, icon: 'text', label: { de: 'Umbenennen …', en: 'Rename…' }, words: 'name', shortcut: 'Enter', when: pro, enabled: (c) => c.layers.length === 1, run: (c) => useRenaming.setState({ id: c.layers[0]!.id }) },
  { id: 'studio.delete', menu: 'layer', group: 0, order: 30, icon: 'papierkorb', label: { de: 'Löschen', en: 'Delete' }, words: 'entfernen remove', shortcut: 'Backspace', also: ['Delete'], enabled: free, run: (c) => removeLayers(c.selection) },
  { id: 'studio.forward', menu: 'layer', group: 10, order: 0, icon: 'hoch', label: { de: 'Nach vorn', en: 'Bring forward' }, words: 'reihenfolge oben order up', shortcut: 'Mod+]', when: pro, enabled: some, run: step(1) },
  { id: 'studio.backward', menu: 'layer', group: 10, order: 10, icon: 'runter', label: { de: 'Nach hinten', en: 'Send backward' }, words: 'reihenfolge unten order down', shortcut: 'Mod+[', when: pro, enabled: some, run: step(-1) },
  ...EDGES.map(([edge, icon, label], order): Command => ({ id: `studio.align-${edge}`, menu: 'layer', sub: 'align', group: order < 3 ? 0 : 1, order, icon, label, words: 'blatt mitte sheet', when: pro, enabled: free, run: (c) => align(c.selection, edge) })),
  { id: 'studio.turn', icon: 'drehen', label: { de: 'Um 90 Grad drehen', en: 'Rotate 90 degrees' }, menu: 'layer', group: 10, order: 40, when: pro, enabled: free, run: (c) => turn(c.selection, 90) },
  { id: 'studio.lock', menu: 'layer', group: 20, order: 0, icon: 'schloss', label: (c) => (c.layers.length && c.layers.every((l) => l.locked) ? { de: 'Entsperren', en: 'Unlock' } : { de: 'Sperren', en: 'Lock' }), shortcut: 'Mod+L', when: pro, enabled: some, run: (c) => setLocked(c.selection, !c.layers.every((l) => l.locked)) },
  { id: 'studio.hide', menu: 'layer', group: 20, order: 10, icon: 'augeZu', label: (c) => (c.layers.length && c.layers.every((l) => !l.visible) ? { de: 'Einblenden', en: 'Show' } : { de: 'Ausblenden', en: 'Hide' }), shortcut: 'Mod+,', when: pro, enabled: some, run: (c) => setVisible(c.selection, c.layers.every((l) => !l.visible)) },
];
