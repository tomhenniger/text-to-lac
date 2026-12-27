import type { Label } from '../engine/types.ts';

/** Menüs und Untermenüs im Pro-Modus. Was darin steht, sagen die Befehle selbst. */
export const MENUS = {
  file: { de: 'Datei', en: 'File' },
  edit: { de: 'Bearbeiten', en: 'Edit' },
  layer: { de: 'Ebene', en: 'Layer' },
  view: { de: 'Ansicht', en: 'View' },
  help: { de: 'Hilfe', en: 'Help' },
} satisfies Record<string, Label>;
export type MenuId = keyof typeof MENUS;

/** Untermenüs mit ihrem Platz im Menü. Leere erscheinen nicht. */
export const SUBMENUS = {
  recent: { menu: 'file', group: 0, order: 30, label: { de: 'Zuletzt benutzt', en: 'Open recent' } },
  'new-layer': { menu: 'layer', group: 0, order: 0, label: { de: 'Neue Ebene', en: 'New layer' } },
  align: { menu: 'layer', group: 10, order: 30, label: { de: 'Ausrichten', en: 'Align' } },
  panels: { menu: 'view', group: 20, order: 0, label: { de: 'Bereiche', en: 'Panels' } },
  language: { menu: 'view', group: 20, order: 30, label: { de: 'Sprache', en: 'Language' } },
} satisfies Record<string, { menu: MenuId; group: number; order: number; label: Label }>;
export type SubmenuId = keyof typeof SUBMENUS;
