import { useMemo } from 'react';
import type { Label, Lang } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { useLibrary } from '../store/library.ts';
import { settings, useSettings } from '../store/settings.ts';
import type { MenuEntry } from '../ui/menu.tsx';
import { matches } from '../ui/shortcut.ts';
import { coreCommands } from './core-commands.ts';
import type { Command, Context, Feature } from './feature.ts';
import { FEATURES } from './features.ts';
import { type MenuId, MENUS, SUBMENUS } from './menus.ts';
import { report } from './notify.ts';
import { useRoute } from './route.ts';
import { useTool } from './tool.ts';
import { useOverlay } from './ui-state.ts';

/** Das Befehlsverzeichnis: Menüs, Kürzel, Befehlssuche und Kürzelliste lesen alle hieraus. */

const build = (parts: { doc: Context['doc']; selection: readonly string[]; past: Context['past']; future: Context['future'] }, docs: Context['docs'], s: Context['settings'], view: string, tool: string): Context => ({
  ...parts,
  layers: parts.doc.layers.filter((l) => parts.selection.includes(l.id)),
  docs,
  settings: s,
  mode: s.mode,
  view,
  tool,
});

export const context = (): Context => build(useEditor.getState(), useLibrary.getState().docs, settings.getState(), useRoute.getState().view, useTool.getState().id);

export function useCommandContext(): Context {
  const doc = useEditor((s) => s.doc);
  const selection = useEditor((s) => s.selection);
  const past = useEditor((s) => s.past);
  const future = useEditor((s) => s.future);
  const docs = useLibrary((s) => s.docs);
  const all = useSettings((s) => s);
  const view = useRoute((s) => s.view);
  const tool = useTool((s) => s.id);
  return useMemo(() => build({ doc, selection, past, future }, docs, all, view, tool), [doc, selection, past, future, docs, all, view, tool]);
}

const place = (x: { group?: number; order?: number }): number => (x.group ?? 0) * 1000 + (x.order ?? 0);

/** Alle Befehle, die es im Moment gibt, in der Reihenfolge der Menüs. */
export function commandsFor(c: Context, features: readonly Pick<Feature, 'commands'>[] = [{ commands: coreCommands }, ...FEATURES]): Command[] {
  const menus = Object.keys(MENUS);
  const at = (x: Command): number => (x.menu ? menus.indexOf(x.menu) : menus.length) * 1e6 + (x.sub ? place(SUBMENUS[x.sub]) + (x.order ?? 0) / 1000 : place(x));
  return features
    .flatMap((f) => f.commands ?? [])
    .flatMap((x) => (typeof x === 'function' ? x(c) : [x]))
    .filter((x) => x.when?.(c) ?? true)
    .sort((a, b) => at(a) - at(b));
}

export const labelOf = (command: Command, c: Context): Label => (typeof command.label === 'function' ? command.label(c) : command.label);

/** Führt aus und meldet Fehler. Gesperrtes tut nichts. */
export function run(command: Command, c: Context = context()): void {
  if (command.enabled && !command.enabled(c)) return;
  try {
    void Promise.resolve(command.run(c)).catch(report);
  } catch (e) {
    report(e);
  }
}
/** Befehl nach Kennung, für Knöpfe außerhalb der Menüs. */
export function runId(id: string): void {
  const c = context();
  const command = commandsFor(c).find((x) => x.id === id);
  if (command) run(command, c);
}

/** Was ein Knopf braucht, der einen Befehl zeigt: Name, Kürzel, gesperrt, eingerastet. */
export function useCommand(id: string): { label: string; shortcut?: string | undefined; disabled: boolean; onClick: () => void } {
  const c = useCommandContext();
  const command = commandsFor(c).find((x) => x.id === id);
  return {
    label: command ? labelOf(command, c)[c.settings.lang] : id,
    shortcut: command?.shortcut,
    disabled: !command || !(command.enabled?.(c) ?? true),
    onClick: () => runId(id),
  };
}

const entry = (x: Command, c: Context, lang: Lang): MenuEntry => ({
  id: x.id,
  label: labelOf(x, c)[lang],
  shortcut: x.shortcut,
  disabled: !(x.enabled?.(c) ?? true),
  checked: x.checked?.(c),
  run: () => run(x),
});

/** Ein Menü mit Strichen zwischen den Gruppen und seinen Untermenüs. */
export function menuEntries(menu: MenuId, commands: readonly Command[], c: Context): MenuEntry[] {
  const { lang } = c.settings;
  const rows: { at: number; group: number; entry: MenuEntry }[] = commands.filter((x) => x.menu === menu && !x.sub).map((x) => ({ at: place(x), group: x.group ?? 0, entry: entry(x, c, lang) }));
  for (const x of commands) if (x.again?.menu === menu) rows.push({ at: place(x.again), group: x.again.group ?? 0, entry: entry(x, c, lang) });
  for (const [id, sub] of Object.entries(SUBMENUS)) {
    const items = commands.filter((x) => x.sub === id);
    if (sub.menu === menu && items.length) rows.push({ at: place(sub), group: sub.group, entry: { id, label: sub.label[lang], items: grouped(items.map((x) => ({ at: place(x), group: x.group ?? 0, entry: entry(x, c, lang) }))) } });
  }
  return grouped(rows);
}
function grouped(rows: { at: number; group: number; entry: MenuEntry }[]): MenuEntry[] {
  return rows.sort((a, b) => a.at - b.at).flatMap((r, i, all) => (i && all[i - 1]!.group !== r.group ? [null, r.entry] : [r.entry]));
}

const typing = (el: Element | null): boolean => el instanceof HTMLElement && (el.matches('input, textarea, select, [role="textbox"]') || el.isContentEditable);
/** Offene Menüs, Dialoge und Auswahllisten behalten ihre Tasten, ein sich schließendes Menü nicht mehr. */
const busy = (el: Element | null): boolean => el?.closest('[role="menu"]:not([data-state="closed"]), [role="dialog"]:not([data-state="closed"])') != null;

/** Findet den Befehl zu einem Tastendruck. In Feldern gelten nur Kürzel mit ⌘, die das Feld nicht selbst braucht. */
export function commandForKey(e: KeyboardEvent, c: Context = context(), commands: readonly Command[] = commandsFor(c)): Command | null {
  const target = e.target instanceof Element ? e.target : null;
  if (e.isComposing || e.defaultPrevented || busy(target)) return null;
  // Nach einem Menü liegt der Fokus auf der Menüleiste: Kürzel mit ⌘ gelten dort weiter.
  const field = typing(target);
  // Was in diesen Feldern steht, steht im Dokument: Widerrufen gilt dem Blatt.
  const written = target?.matches('[data-doc]') ?? false;
  const bar = target?.closest('[role="menubar"]') != null;
  const control = target?.closest('button, a, [role="row"]') != null;
  return (
    commands.find((x) => {
      if (x.native || !(x.enabled?.(c) ?? true)) return false;
      return [x.shortcut, ...(x.also ?? [])].some((k) => k !== undefined && matches(k, e) && !(field && (!k.includes('Mod') || (FIELD_KEYS.has(k) && !(written && UNDO_KEYS.has(k))))) && !(bar && !k.includes('Mod')) && !(control && (k === 'Enter' || k === 'Space')));
    }) ?? null
  );
}
/** Diese Kürzel haben in Textfeldern ihre eigene Bedeutung. */
const FIELD_KEYS = new Set(['Mod+A', 'Mod+Z', 'Shift+Mod+Z', 'Mod+Y', 'Mod+D', 'Mod+Backspace']);

const UNDO_KEYS = new Set(['Mod+Z', 'Shift+Mod+Z', 'Mod+Y']);

export function listenKeys(): () => void {
  const key = (e: KeyboardEvent): void => {
    // Ist ein Dialog offen, aber noch nicht geladen, dürfen Buchstaben keine Werkzeuge wählen.
    if (useOverlay.getState().open || (e.repeat && !REPEAT.test(e.key))) return;
    const command = commandForKey(e);
    if (!command) return;
    e.preventDefault();
    run(command);
  };
  addEventListener('keydown', key);
  return () => removeEventListener('keydown', key);
}
/** Diese Tasten dürfen gehalten werden: mehrfach widerrufen, weiter zoomen. */
const REPEAT = /^[zZ+=-]$/;
