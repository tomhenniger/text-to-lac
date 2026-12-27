import { flush, redo, select, undo, useEditor } from '../store/editor.ts';
import { isDark, setSettings } from '../store/settings.ts';
import { copy, paste } from './clipboard.ts';
import type { Command, Context, Feature } from './feature.ts';
import { PANELS, TOOLS } from './features.ts';
import { download, newDocument, openFiles, openSaved, pickFiles, saveCopy } from './files.ts';
import { fileName } from '../store/files.ts';
import { exportAll } from '../store/library.ts';
import { duplicateLayers } from './layers.ts';
import { back, setMode, showSheet, useRoute } from './route.ts';
import { chooseTool } from './tool.ts';
import { openOverlay, sheet } from './ui-state.ts';

/** Befehle, die zur Anwendung selbst gehören. Alles Weitere bringen die Ordner unter `src/features/` mit. */

const pro = (c: Context): boolean => c.mode === 'pro';
const some = (c: Context): boolean => c.selection.length > 0;
/** Die Zeichenfläche ist zu sehen. */
const onSheet = (c: Context): boolean => c.mode === 'pro' || c.view !== '';

const file: Command[] = [
  { id: 'app.new', menu: 'file', group: 0, order: 0, icon: 'datei', label: { de: 'Neu', en: 'New' }, words: 'leer blank dokument document', shortcut: 'Alt+Mod+N', run: async () => { await newDocument(); showSheet(); } },
  { id: 'app.open', menu: 'file', group: 0, order: 10, icon: 'ordner', label: { de: 'Öffnen …', en: 'Open…' }, words: 'datei projekt import laden load file project', shortcut: 'Mod+O', run: async () => openFiles(await pickFiles()) },
  { id: 'app.projects', menu: 'file', group: 0, order: 20, icon: 'kacheln', label: { de: 'Alle Projekte …', en: 'All projects…' }, words: 'liste löschen entfernen alte list delete remove old', enabled: (c) => c.docs.length > 0, run: () => openOverlay('projects') },
  { id: 'app.save', menu: 'file', group: 10, order: 0, icon: 'runterladen', label: { de: 'Sichern', en: 'Save' }, words: 'speichern', shortcut: 'Mod+S', run: async () => { useEditor.setState((s) => (s.saving === 'saved' ? { saving: 'pending' } : {})); await flush(); } },
  { id: 'app.save-copy', menu: 'file', group: 10, order: 10, icon: 'kopie', label: { de: 'Kopie sichern …', en: 'Save a copy…' }, words: 'speichern datei projekt exportieren download file', shortcut: 'Shift+Mod+S', run: saveCopy },
  { id: 'app.place', menu: 'file', group: 20, order: 0, icon: 'bild', label: { de: 'Bild oder SVG einfügen …', en: 'Place image or SVG…' }, words: 'foto import photo picture', shortcut: 'Shift+Mod+I', run: async () => { const files = await pickFiles(['jpg', 'jpeg', 'png', 'webp', 'heic', 'svg']); if (files.length) { showSheet(); await openFiles(files); } } },
  { id: 'app.backup', icon: 'runterladen', label: { de: 'Alles sichern …', en: 'Back up everything…' }, words: 'backup sicherung export projekte schriften', run: async (c) => download(await exportAll(), fileName({ de: 'Handschrift Sicherung', en: 'Handschrift backup' }[c.settings.lang], 'handschrift')) },
];

const recent = (c: Context): Command[] =>
  c.docs.filter((d) => d.id !== c.doc.id).slice(0, 8).map((d, order) => ({ id: `app.recent.${d.id}`, menu: 'file', sub: 'recent', order, icon: 'uhr', label: { de: d.name, en: d.name }, run: async () => { await openSaved(d.id); showSheet(); } }));

const editing: Command[] = [
  { id: 'app.undo', menu: 'edit', group: 0, order: 0, icon: 'zurueck', shortcut: 'Mod+Z', words: 'rückgängig zurück', enabled: (c) => c.past.length > 0, run: undo, label: (c) => { const l = c.past.at(-1)?.label; return { de: `Widerrufen${l ? `: ${l.de}` : ''}`, en: `Undo${l ? `: ${l.en}` : ''}` }; } },
  { id: 'app.redo', menu: 'edit', group: 0, order: 10, icon: 'vor', shortcut: 'Shift+Mod+Z', also: ['Mod+Y'], enabled: (c) => c.future.length > 0, run: redo, label: (c) => { const l = c.future[0]?.label; return { de: `Wiederholen${l ? `: ${l.de}` : ''}`, en: `Redo${l ? `: ${l.en}` : ''}` }; } },
  { id: 'app.cut', menu: 'edit', group: 10, order: 0, icon: 'schere', label: { de: 'Ausschneiden', en: 'Cut' }, shortcut: 'Mod+X', native: true, enabled: some, run: () => copy(true) },
  { id: 'app.copy', menu: 'edit', group: 10, order: 10, icon: 'kopie', label: { de: 'Kopieren', en: 'Copy' }, shortcut: 'Mod+C', native: true, enabled: some, run: () => copy() },
  { id: 'app.paste', menu: 'edit', group: 10, order: 20, icon: 'einfuegen', label: { de: 'Einsetzen', en: 'Paste' }, words: 'einfügen', shortcut: 'Mod+V', native: true, run: paste },
  { id: 'app.duplicate', menu: 'edit', group: 10, order: 30, again: { menu: 'layer', order: 10 }, icon: 'kopie', label: { de: 'Duplizieren', en: 'Duplicate' }, words: 'verdoppeln copy', shortcut: 'Mod+J', enabled: some, run: (c) => duplicateLayers(c.selection) },
  { id: 'app.select-all', menu: 'edit', group: 20, order: 0, label: { de: 'Alles auswählen', en: 'Select all' }, words: 'markieren', shortcut: 'Mod+A', enabled: (c) => c.doc.layers.some((l) => l.visible && !l.locked), run: (c) => select(c.doc.layers.filter((l) => l.visible && !l.locked).map((l) => l.id)) },
  { id: 'app.deselect', menu: 'edit', group: 20, order: 10, label: { de: 'Auswahl aufheben', en: 'Deselect' }, shortcut: 'Mod+D', enabled: some, run: () => select([]) },
];

const view: Command[] = [
  { id: 'app.zoom-in', menu: 'view', group: 0, order: 0, icon: 'lupePlus', label: { de: 'Einzoomen', en: 'Zoom in' }, words: 'vergrößern größer larger', shortcut: 'Mod++', also: ['Mod+='], when: onSheet, run: () => sheet.zoomStep(true) },
  { id: 'app.zoom-out', menu: 'view', group: 0, order: 10, icon: 'lupeMinus', label: { de: 'Auszoomen', en: 'Zoom out' }, words: 'verkleinern kleiner smaller', shortcut: 'Mod+-', when: onSheet, run: () => sheet.zoomStep(false) },
  { id: 'app.fit', menu: 'view', group: 0, order: 20, icon: 'einpassen', label: { de: 'Blatt einpassen', en: 'Fit sheet to window' }, words: 'zoom ganz alles whole', shortcut: 'Mod+0', when: onSheet, run: () => sheet.fit() },
  { id: 'app.actual-size', menu: 'view', group: 0, order: 30, label: { de: 'Tatsächliche Größe', en: 'Actual size' }, words: 'zoom 100 %', shortcut: 'Mod+1', when: onSheet, run: () => sheet.zoomTo(96 / 25.4) },
  { id: 'app.rulers', menu: 'view', group: 10, order: 0, icon: 'lineal', setting: true, label: { de: 'Lineale', en: 'Rulers' }, shortcut: 'Mod+R', when: pro, checked: (c) => c.settings.rulers, run: (c) => setSettings({ rulers: !c.settings.rulers }) },
  { id: 'app.guides', menu: 'view', group: 10, order: 10, setting: true, label: { de: 'Hilfslinien', en: 'Guides' }, shortcut: 'Mod+.', when: pro, checked: (c) => c.settings.guides, run: (c) => setSettings({ guides: !c.settings.guides }) },
  { id: 'app.snap', menu: 'view', group: 10, order: 20, icon: 'gitter', setting: true, label: { de: 'Einrasten', en: 'Snap' }, words: 'magnet ausrichten align', shortcut: 'Shift+Mod+.', also: ['Shift+Mod+:', 'Shift+Mod+>'], when: pro, checked: (c) => c.settings.snap, run: (c) => setSettings({ snap: !c.settings.snap }) },
  { id: 'app.area', menu: 'view', group: 10, order: 30, icon: 'druck', setting: true, label: { de: 'Zeigen, wo der Stift nicht hinkommt', en: 'Show where the pen can’t reach' }, words: 'zeichenbereich maschine drucker rand tote zone schraffur machine drawing area dead', checked: (c) => c.settings.deadZones, run: (c) => setSettings({ deadZones: !c.settings.deadZones }) },
  { id: 'app.theme', menu: 'view', group: 20, order: 10, icon: 'sonne', setting: true, words: 'dunkel hell dark light theme modus', label: (c) => (isDark(c.settings.theme) ? { de: 'Helles Thema', en: 'Light theme' } : { de: 'Dunkles Thema', en: 'Dark theme' }), run: (c) => setSettings({ theme: isDark(c.settings.theme) ? 'hell' : 'dunkel' }) },
  { id: 'app.theme-system', icon: 'sonne', setting: true, words: 'dunkel hell dark light automatisch', label: { de: 'Thema wie im System', en: 'Match system theme' }, checked: (c) => c.settings.theme === 'system', run: () => setSettings({ theme: 'system' }) },
  ...(['de', 'en'] as const).map((lang, order): Command => ({ id: `app.lang-${lang}`, menu: 'view', sub: 'language', order, icon: 'sprache', setting: true, words: 'sprache language deutsch englisch german english', label: { de: { de: 'Deutsch', en: 'English' }[lang], en: { de: 'Deutsch', en: 'English' }[lang] }, checked: (c) => c.settings.lang === lang, run: () => setSettings({ lang }) })),
  { id: 'app.mode-pro', icon: 'regler', setting: true, label: { de: 'Zum Pro-Modus', en: 'Switch to Pro mode' }, words: 'wechseln umschalten', when: (c) => !pro(c), run: () => setMode('pro') },
  { id: 'app.mode-simple', icon: 'blatt', setting: true, label: { de: 'Zum einfachen Modus', en: 'Switch to Simple mode' }, words: 'wechseln umschalten', when: pro, run: () => setMode('simple') },
  { id: 'app.back', icon: 'pfeilL', label: { de: 'Zurück', en: 'Back' }, when: () => useRoute.getState().view !== '', run: back },
];

const help: Command[] = [
  { id: 'app.search', menu: 'help', group: 0, order: 0, icon: 'suche', label: { de: 'Befehl suchen …', en: 'Find a command…' }, shortcut: 'Mod+K', run: () => openOverlay('search') },
  { id: 'app.shortcuts', menu: 'help', group: 0, order: 10, icon: 'hilfe', label: { de: 'Tastenkürzel', en: 'Keyboard shortcuts' }, words: 'tastatur keys', shortcut: '?', run: () => openOverlay('shortcuts') },
  { id: 'app.about', menu: 'help', group: 10, order: 100, icon: 'info', label: { de: 'Über Handschrift', en: 'About Handschrift' }, words: 'lizenzen version licenses', run: () => openOverlay('about') },
];

const tools = (c: Context): Command[] =>
  pro(c) ? TOOLS.map((t) => ({ id: `app.tool-${t.id}`, icon: t.icon, label: t.label, words: 'werkzeug tool', ...(t.shortcut && { shortcut: t.shortcut }), run: () => { if (c.view) showSheet(); chooseTool(t.id); } })) : [];
const panels = (c: Context): Command[] =>
  pro(c)
    ? PANELS.map((p, order) => ({ id: `app.panel-${p.id}`, menu: 'view', sub: 'panels', order, setting: true, words: 'bereich panel', label: p.label, checked: () => !c.settings.hiddenPanels.includes(p.id), run: () => setSettings({ hiddenPanels: c.settings.hiddenPanels.includes(p.id) ? c.settings.hiddenPanels.filter((x) => x !== p.id) : [...c.settings.hiddenPanels, p.id] }) }))
    : [];

export const coreCommands: NonNullable<Feature['commands']> = [...file, recent, ...editing, ...view, ...help, tools, panels];
