/** Kürzel als „Mod+Shift+S“. Mod ist ⌘ auf dem Mac, sonst Strg. Tasten heißen wie in `KeyboardEvent.key`. */
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

const MAC: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Enter: '⏎', Backspace: '⌫', Escape: 'esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: '␣' };
const PC = { de: { Mod: 'Strg', Shift: 'Umschalt', Backspace: 'Rück', Space: 'Leertaste' }, en: { Mod: 'Ctrl', Shift: 'Shift', Backspace: 'Backspace', Space: 'Space' } } as const;
/** Das letzte „+“ in „Mod++“ ist selbst die Taste. */
const split = (shortcut: string): string[] => shortcut.split(/\+(?!$)/);
const ORDER = ['Alt', 'Shift', 'Mod'];

export function formatShortcut(shortcut: string, lang: 'de' | 'en', mac = isMac): string {
  const parts = split(shortcut);
  if (!mac) return parts.map((p) => (PC[lang] as Record<string, string>)[p] ?? MAC[p] ?? p).join('+');
  const mods = ORDER.filter((m) => parts.includes(m));
  return [...mods, ...parts.filter((p) => !ORDER.includes(p))].map((p) => MAC[p] ?? p).join('');
}

/** Passt der Tastendruck? Buchstaben gelten nach ihrer Beschriftung, damit QWERTZ und QWERTY stimmen. */
export function matches(shortcut: string, e: KeyboardEvent, mac = isMac): boolean {
  const parts = split(shortcut);
  const key = parts.filter((p) => !['Mod', 'Shift', 'Alt'].includes(p))[0];
  if (!key) return false;
  const mod = mac ? e.metaKey : e.ctrlKey;
  if (parts.includes('Mod') !== mod || (mac ? e.ctrlKey : e.metaKey)) return false;
  // ⌥ macht aus Buchstaben Sonderzeichen, dann zählt die Lage der Taste.
  const typed = e.key === ' ' ? 'Space' : e.altKey && /^(Key|Digit)/.test(e.code) ? e.code.replace(/^(Key|Digit)/, '') : e.key;
  const symbol = key.length === 1 && !/[a-z0-9]/i.test(key);
  // Bei Satzzeichen steckt die Umschalttaste schon im Zeichen („?“); auf QWERTZ braucht ⌘] zusätzlich ⌥.
  if (symbol) return typed === key && (parts.includes('Shift') ? e.shiftKey : true);
  return typed.toLowerCase() === key.toLowerCase() && parts.includes('Shift') === e.shiftKey && parts.includes('Alt') === e.altKey;
}
