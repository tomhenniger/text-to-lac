import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { Lang } from '../engine/types.ts';

export type Theme = 'system' | 'hell' | 'dunkel';
export type Mode = 'simple' | 'pro';

export interface Settings {
  theme: Theme;
  lang: Lang;
  /** Sprache, in der geschrieben und erfasst wird. Unabhängig von der Bedienung. */
  writingLang: Lang;
  mode: Mode;
  snap: boolean;
  guides: boolean;
  rulers: boolean;
  /** Zeigen, wo der Stift auf dem Papier nicht hinkommt. */
  deadZones: boolean;
  penUpMoves: boolean;
  panelWidth: number;
  /** Ausgeblendete Bereiche im Pro-Modus. */
  hiddenPanels: readonly string[];
}

/**
 * Bedienung, keine Arbeit: liegt im localStorage, weil `public/thema.js` Thema und Sprache vor dem ersten Zeichnen
 * braucht und IndexedDB erst danach antwortet. Dokumente und Schriften liegen in IndexedDB.
 */
const KEY = 'handschrift-bedienung';

const browserLang = (): Lang => (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en');
const initial = (): Settings => ({
  theme: 'system',
  lang: browserLang(),
  writingLang: browserLang(),
  mode: 'simple',
  snap: true,
  guides: true,
  rulers: true,
  deadZones: true,
  penUpMoves: false,
  panelWidth: 288,
  hiddenPanels: [],
});

const allowed: { [K in keyof Settings]: (v: unknown) => v is Settings[K] } = {
  theme: (v): v is Theme => v === 'system' || v === 'hell' || v === 'dunkel',
  lang: (v): v is Lang => v === 'de' || v === 'en',
  writingLang: (v): v is Lang => v === 'de' || v === 'en',
  mode: (v): v is Mode => v === 'simple' || v === 'pro',
  snap: (v): v is boolean => typeof v === 'boolean',
  guides: (v): v is boolean => typeof v === 'boolean',
  rulers: (v): v is boolean => typeof v === 'boolean',
  deadZones: (v): v is boolean => typeof v === 'boolean',
  penUpMoves: (v): v is boolean => typeof v === 'boolean',
  panelWidth: (v): v is number => typeof v === 'number' && v >= 256 && v <= 400,
  hiddenPanels: (v): v is readonly string[] => Array.isArray(v) && v.every((x) => typeof x === 'string'),
};

function load(): Settings {
  const start = initial();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return start;
    return Object.fromEntries(Object.entries(start).map(([k, v]) => {
      const value = (saved as Record<string, unknown>)[k];
      return [k, allowed[k as keyof Settings](value) ? value : v];
    })) as unknown as Settings;
  } catch {
    return start;
  }
}

export const settings = createStore<Settings>(load);
export const useSettings = <T>(pick: (s: Settings) => T): T => useStore(settings, pick);
export const setSettings = (change: Partial<Settings>): void => settings.setState(change);

const dark = (): MediaQueryList => matchMedia('(prefers-color-scheme: dark)');
export const isDark = (theme: Theme): boolean => theme === 'dunkel' || (theme === 'system' && dark().matches);

/** Trägt Thema, Sprache und Modus an <html> ein und hält sie dort aktuell. */
export function applySettings(): void {
  const apply = (): void => {
    const s = settings.getState();
    const root = document.documentElement;
    root.dataset.theme = isDark(s.theme) ? 'dunkel' : 'hell';
    root.lang = s.lang;
  };
  apply();
  dark().addEventListener('change', apply);
  settings.subscribe((s) => {
    apply();
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      // Privates Fenster: Dann gilt die Wahl nur bis zum Neuladen.
    }
  });
}
