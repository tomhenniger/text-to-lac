/**
 * Der Kern legt beim Laden die Zeichenfläche an und braucht dafür `document`. Wer Befehle oder Suche in Node
 * prüft, importiert diese Attrappe als Erstes. Was wirklich zeichnet, prüft Playwright.
 */
const blank = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank()), set: () => true, apply: () => blank() });
const Nothing = function Nothing() {};
Object.assign(globalThis, { document: blank(), Element: Nothing, HTMLElement: Nothing, matchMedia: () => ({ matches: false, addEventListener: () => undefined }) });
