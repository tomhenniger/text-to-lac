import type { ComponentType } from 'react';
import type { Doc, Label, Layer } from '../engine/types.ts';
import type { Step } from '../store/editor.ts';
import type { DocInfo } from '../store/library.ts';
import type { Mode, Settings } from '../store/settings.ts';
import type { CanvasTool } from '../ui/canvas/index.ts';
import type { IconName } from '../ui/icon.tsx';
import type { MenuId, SubmenuId } from './menus.ts';

/** Stand der Anwendung, wie ihn Befehle sehen. */
export interface Context {
  doc: Doc;
  selection: readonly string[];
  /** Markierte Ebenen, von unten nach oben. */
  layers: readonly Layer[];
  past: readonly Step[];
  future: readonly Step[];
  docs: readonly DocInfo[];
  settings: Settings;
  mode: Mode;
  /** `ansicht` aus der Adresse, leer am Anfang. */
  view: string;
  tool: string;
}

export interface Command {
  /** Eindeutig, mit dem Ordner davor: `studio.align-left`. */
  id: string;
  label: Label | ((c: Context) => Label);
  /** Ort im Menü. Ohne Angabe gibt es den Befehl nur in der Suche und als Kürzel. */
  menu?: MenuId;
  sub?: SubmenuId;
  /** Zweiter Ort, wenn der Befehl in zwei Menüs steht. */
  again?: { menu: MenuId; group?: number; order?: number };
  /** Zwischen den Gruppen eines Menüs steht ein Strich. */
  group?: number;
  order?: number;
  icon?: IconName;
  /** „Mod+Shift+S“, siehe `ui/shortcut.ts`. */
  shortcut?: string;
  /** Weitere Kürzel, die nicht angezeigt werden. */
  also?: readonly string[];
  /** Den Tastendruck behandelt der Browser selbst (Kopieren, Einsetzen). */
  native?: boolean;
  /** Steht in der Suche unter „Einstellungen“. */
  setting?: boolean;
  /** Weitere Suchwörter in beiden Sprachen. */
  words?: string;
  /** Falsch: Der Befehl erscheint nirgends. */
  when?: (c: Context) => boolean;
  /** Falsch: ausgegraut. */
  enabled?: (c: Context) => boolean;
  /** Mit Haken im Menü. */
  checked?: (c: Context) => boolean;
  run: (c: Context) => unknown;
}

/** Ein Bildschirm der Anwendung unter `/app/?ansicht=<id>`. */
export interface View {
  id: string;
  title: Label;
  /** Fehlt es, gilt die Ansicht in beiden Modi. */
  mode?: Mode;
  /** Das Dokument auf der Zeichenfläche liegt darunter. Die Ansicht meldet ihren Platz über `useStage`. */
  canvas?: boolean;
  /** Meist `lazy(() => import('./…'))`. */
  component: ComponentType;
}

export interface Tool {
  id: string;
  label: Label;
  icon: IconName;
  shortcut?: string;
  /** Zwischen den Gruppen der Werkzeugleiste steht ein Strich. */
  group: number;
  order: number;
  /** Zeigt die kleine Ecke für Unterwerkzeuge. */
  more?: boolean;
  /** Wird beim ersten Wählen geladen und danach behalten. */
  load: () => CanvasTool | Promise<CanvasTool>;
  /** Inhalt der Optionsleiste. */
  options?: ComponentType;
}

/** Bereich rechts im Pro-Modus. Gleiches `dock` heißt: Reiter im selben Kasten. */
export interface PanelDef {
  id: string;
  label: Label;
  /** Für die Symbolspalte in schmalen Fenstern. */
  icon: IconName;
  dock: 'top' | 'middle' | 'bottom';
  order: number;
  component: ComponentType;
  /** Rechts im Kopf, etwa eine Anzahl. */
  end?: ComponentType;
  /** Fußleiste mit Knöpfen. */
  foot?: ComponentType;
}

/** Nimmt Dateien an, die hereingezogen, eingesetzt oder geöffnet werden. */
export interface FileHandler {
  /** Endungen ohne Punkt. */
  extensions: readonly string[];
  /** `at`: Stelle auf dem Blatt in mm. Der erste Treffer mit der kleinsten `order` gewinnt. */
  open: (file: File, at: readonly [number, number] | null) => Promise<void>;
  order?: number;
  /** Zeigt selbst, wo es mit der Datei weitergeht. Sonst kommt das Blatt nach vorn. */
  own?: boolean;
}

export interface Feature {
  id: string;
  views?: readonly View[];
  /** Fertige Befehle oder eine Funktion, wenn sie vom Stand abhängen (Zuletzt benutzt). */
  commands?: readonly (Command | ((c: Context) => readonly Command[]))[];
  tools?: readonly Tool[];
  panels?: readonly PanelDef[];
  files?: readonly FileHandler[];
  /** Unten in der Werkzeugleiste, etwa der aktive Stift. */
  toolFoot?: ComponentType;
}

/**
 * Was ein Ordner unter `src/features/` zur Anwendung beiträgt. Die Datei heißt `feature.ts`, exportiert `feature` und
 * wird beim Start geladen: nur Angaben, alles Schwere über `import()` oder `lazy`.
 */
export const defineFeature = (feature: Feature): Feature => feature;
