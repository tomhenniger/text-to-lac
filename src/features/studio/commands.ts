import { openFiles, pickFiles } from '../../app/files.ts';
import type { Command, Context } from '../../app/feature.ts';
import { align, type Edge, historyLabel, movable, raised, removeLayers, reorder, setLocked, setVisible, turn } from '../../app/layers.ts';
import { useDims } from '../../app/dims/state.ts';
import { useRenaming } from '../../app/ui-state.ts';
import { chooseTool, SELECT } from '../../app/tool.ts';
import type { Label, Layer } from '../../engine/types.ts';
import { copyInk, pasteInk, useInk } from '../../store/pens.ts';
import { setSettings } from '../../store/settings.ts';
import type { IconName } from '../../ui/icon.tsx';
import { setStudio, useDraft, useNodes, useStrokes, useStudio, useTextEdit } from './state.ts';

const some = (c: Context): boolean => c.layers.length > 0;
const free = (c: Context): boolean => c.layers.some((l) => !l.locked);
/** Ein Blatt, das das Papier füllt, liegt fest. */
const loose = (c: Context): boolean => c.layers.some(movable);
const pro = (c: Context): boolean => c.mode === 'pro';
const alone = (c: Context): boolean => c.layers.length === 1 && !c.layers[0]!.locked;
const only = (...types: Layer['type'][]) => (c: Context): boolean => alone(c) && types.includes(c.layers[0]!.type);
const edits = () => import('./edit.ts');

/** Was die Löschtaste trifft: erst der Anker, dann der Strich, dann die Ebene. */
const inner = (c: Context): (() => unknown) | null => {
  if (c.tool === 'bezier' && useDraft.getState().count) return async () => (await import('./bezier-tool.ts')).stepBack();
  if (c.tool === 'nodes' && useNodes.getState().anchors.length) return async () => (await import('./node-tool.ts')).deleteAnchors();
  if (c.tool === SELECT && useStudio.getState().pick === 'stroke' && useStrokes.getState().picked.length) return async () => (await import('./stroke-tool.ts')).deleteStrokes();
  // Auf dem Ansichtenblatt gilt die Taste dem gewählten Maß und nie dem Blatt, solange eins entsteht.
  if (useDims.getState().picked || useDims.getState().adding) return async () => (await import('./dims-tool.ts')).deletePicked();
  return null;
};
/** Öffnet, was die Ebene ausmacht: Text zum Schreiben, einen Pfad zum Biegen, eine Nachzeichnung neben ihrem Foto. */
function open(c: Context): void {
  const l = c.layers[0]!;
  if (l.type === 'text') {
    chooseTool('text');
    const end = [...l.text].length;
    useTextEdit.setState({ id: l.id, anchor: end, head: end, held: null });
  } else if (l.type === 'path') chooseTool('nodes');
  else if (l.type === 'trace' || l.type === 'image') setStudio({ traceView: 'compare' });
}
const strokes = (c: Context): boolean => c.tool === SELECT && useStudio.getState().pick === 'stroke' && useStrokes.getState().picked.length > 0;

const step = (by: 1 | -1) => (c: Context): void => reorder(raised(c.doc.layers.map((l) => l.id), c.selection, by));

const EDGES: readonly [Edge, IconName, Label][] = [
  ['left', 'alLinks', { de: 'Links ausrichten', en: 'Align left' }],
  ['centerX', 'alMitteH', { de: 'Waagerecht mittig ausrichten', en: 'Align horizontal centers' }],
  ['right', 'alRechts', { de: 'Rechts ausrichten', en: 'Align right' }],
  ['top', 'alOben', { de: 'Oben ausrichten', en: 'Align top' }],
  ['centerY', 'alMitteV', { de: 'Senkrecht mittig ausrichten', en: 'Align vertical centers' }],
  ['bottom', 'alUnten', { de: 'Unten ausrichten', en: 'Align bottom' }],
];

const NEW: readonly [string, IconName, Label][] = [
  ['text', 'text', { de: 'Text', en: 'Text' }],
  ['pen', 'stift', { de: 'Von Hand zeichnen', en: 'Draw by hand' }],
  ['trace', 'nachzeichnen', { de: 'Bild nachzeichnen', en: 'Trace an image' }],
  ['shapes', 'formen', { de: 'Formen und Generatoren', en: 'Shapes and generators' }],
];

/** Menü „Ebene“. Gruppen: 0 anlegen und löschen, 10 Reihenfolge, 20 sperren, 30 je Art der Ebene. */
/** Lage und Spiegel brauchen die Maße der Zeichnung: Rechnet sie noch, folgt der Schritt, sobald sie da ist, statt zu verpuffen. */
const measured = (change: (c: Context) => unknown) => async (c: Context): Promise<void> => {
  await (await edits()).drawnOut(c.selection);
  await change(c);
};
/** Wird die Ebene gerade noch gezeichnet, folgt das Umwandeln, sobald sie fertig ist. */
const convert = async (ids: readonly string[], everyColor: boolean): Promise<void> => {
  const { drawnOut, toStrokes } = await edits();
  await drawnOut(ids);
  toStrokes(ids, everyColor);
};

export const layerCommands: readonly Command[] = [
  ...NEW.map(([tool, icon, label], order): Command => ({ id: `studio.new-${tool}`, menu: 'layer', sub: 'new-layer', order, icon, label, words: 'neu einfügen insert add', when: pro, run: () => chooseTool(tool) })),
  { id: 'studio.new-file', menu: 'layer', sub: 'new-layer', group: 10, order: 0, icon: 'datei', label: { de: 'Aus Datei …', en: 'From file…' }, words: 'import svg bild modell ton image model audio', when: pro, run: async () => openFiles(await pickFiles()) },
  { id: 'studio.rename', menu: 'layer', group: 0, order: 20, icon: 'text', label: { de: 'Umbenennen …', en: 'Rename…' }, words: 'name', shortcut: 'Enter', when: pro, enabled: (c) => c.layers.length === 1 && c.tool === SELECT && !useDims.getState().adding, run: (c) => useRenaming.setState({ id: c.layers[0]!.id }) },
  { id: 'studio.delete', menu: 'layer', group: 0, order: 30, icon: 'papierkorb', label: { de: 'Löschen', en: 'Delete' }, words: 'entfernen remove', shortcut: 'Backspace', also: ['Delete'], enabled: (c) => free(c) || inner(c) !== null, run: (c) => (inner(c) ?? (() => removeLayers(c.selection)))() },
  { id: 'studio.forward', menu: 'layer', group: 10, order: 0, icon: 'hoch', label: { de: 'Nach vorn', en: 'Bring forward' }, words: 'reihenfolge oben order up', shortcut: 'Mod+]', when: pro, enabled: some, run: step(1) },
  { id: 'studio.backward', menu: 'layer', group: 10, order: 10, icon: 'runter', label: { de: 'Nach hinten', en: 'Send backward' }, words: 'reihenfolge unten order down', shortcut: 'Mod+[', when: pro, enabled: some, run: step(-1) },
  ...EDGES.map(([edge, icon, label], order): Command => ({ id: `studio.align-${edge}`, menu: 'layer', sub: 'align', group: order < 3 ? 0 : 1, order, icon, label, words: 'blatt mitte sheet', when: pro, enabled: loose, run: measured((c) => align(c.selection, edge, c.selection.length > 1 ? useStudio.getState().alignTo : 'sheet')) })),
  { id: 'studio.turn', icon: 'drehen', label: { de: 'Um 90 Grad drehen', en: 'Rotate 90 degrees' }, menu: 'layer', group: 10, order: 40, when: pro, enabled: loose, run: measured((c) => turn(c.selection, 90)) },
  { id: 'studio.lock', menu: 'layer', group: 20, order: 0, icon: 'schloss', label: (c) => (c.layers.length && c.layers.every((l) => l.locked) ? { de: 'Entsperren', en: 'Unlock' } : { de: 'Sperren', en: 'Lock' }), shortcut: 'Mod+L', when: pro, enabled: some, run: (c) => setLocked(c.selection, !c.layers.every((l) => l.locked)) },
  { id: 'studio.hide', menu: 'layer', group: 20, order: 10, icon: 'augeZu', label: (c) => (c.layers.length && c.layers.every((l) => !l.visible) ? { de: 'Einblenden', en: 'Show' } : { de: 'Ausblenden', en: 'Hide' }), shortcut: 'Mod+,', when: pro, enabled: some, run: (c) => setVisible(c.selection, c.layers.every((l) => !l.visible)) },
  { id: 'studio.edit', icon: 'stift', label: { de: 'Inhalt bearbeiten', en: 'Edit content' }, words: 'text öffnen open knoten nodes', menu: 'layer', group: 0, order: 10, when: pro, enabled: only('text', 'path', 'trace', 'image'), run: open },
  { id: 'studio.flip-horizontal', menu: 'layer', group: 10, order: 50, icon: 'spiegelV', label: { de: 'Waagerecht spiegeln', en: 'Flip horizontally' }, words: 'mirror links rechts', when: pro, enabled: loose, run: measured(async (c) => (await edits()).flip(c.selection, 'x')) },
  { id: 'studio.flip-vertical', menu: 'layer', group: 10, order: 60, icon: 'spiegelH', label: { de: 'Senkrecht spiegeln', en: 'Flip vertically' }, words: 'mirror oben unten', when: pro, enabled: loose, run: measured(async (c) => (await edits()).flip(c.selection, 'y')) },
  { id: 'studio.trace-again', menu: 'layer', group: 30, order: 0, icon: 'nachzeichnen', label: { de: 'Neu nachzeichnen …', en: 'Trace again…' }, words: 'foto ecken photo corners', when: pro, enabled: only('trace', 'image'), run: () => setStudio({ traceView: 'compare' }) },
  { id: 'studio.to-strokes', menu: 'layer', group: 30, order: 10, icon: 'tausch', label: { de: 'In Striche umwandeln', en: 'Convert to strokes' }, words: 'pfad path outline', shortcut: 'Shift+Mod+O', when: pro, enabled: (c) => c.layers.some((l) => !l.locked && l.type !== 'path'), run: (c) => convert(c.selection, false) },
  { id: 'studio.split-pens', menu: 'layer', group: 30, order: 20, icon: 'palette', label: { de: 'Nach Farben auf Stifte aufteilen', en: 'Split into pens by color' }, words: 'ebenen trennen separate layers', when: pro, enabled: free, run: (c) => convert(c.selection, true) },
  { id: 'studio.smooth-strokes', icon: 'wellen', label: { de: 'Gewählte Striche glätten', en: 'Smooth selected strokes' }, when: pro, enabled: strokes, run: async () => (await import('./stroke-tool.ts')).smoothStrokes() },
  { id: 'studio.join-strokes', icon: 'kette', label: { de: 'Gewählte Striche verbinden', en: 'Join selected strokes' }, when: pro, enabled: strokes, run: async () => (await import('./stroke-tool.ts')).joinPicked() },
  { id: 'studio.pen-copy', menu: 'edit', group: 30, order: 0, icon: 'kopie', label: { de: 'Stift kopieren', en: 'Copy pen' }, words: 'farbe breite color width style', shortcut: 'Alt+Mod+C', when: pro, enabled: some, run: (c) => copyInk(c.selection[0]!) },
  { id: 'studio.pen-paste', menu: 'edit', group: 30, order: 10, icon: 'einfuegen', label: { de: 'Stift einsetzen', en: 'Paste pen' }, words: 'farbe breite color width style', shortcut: 'Alt+Mod+V', when: pro, enabled: (c) => free(c) && useInk.getState().copied !== null, run: (c) => pasteInk(c.selection, historyLabel(c.selection, 'mit kopiertem Stift', 'Pasted pen to')) },
  { id: 'studio.pipette', menu: 'edit', group: 30, order: 20, icon: 'pipette', label: { de: 'Stift aufnehmen', en: 'Pick up a pen' }, words: 'pipette farbe übernehmen eyedropper color', shortcut: 'I', when: pro, enabled: (c) => some(c) && c.doc.layers.length > 1, run: () => { chooseTool(SELECT); setStudio({ pipette: !useStudio.getState().pipette }); } },
  { id: 'studio.pen-up', menu: 'view', group: 10, order: 40, icon: 'ziehen', setting: true, label: { de: 'Leerfahrten zeigen', en: 'Show pen-up moves' }, words: 'weg reihenfolge travel order route', when: pro, checked: (c) => c.settings.penUpMoves, run: (c) => setSettings({ penUpMoves: !c.settings.penUpMoves }) },
];
