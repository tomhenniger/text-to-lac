// Einzige Quelle für Farben, Maße, Schrift. Speist die Entwürfe und den @theme-Block in DESIGN.md.
export const farben = {
  // name: [dunkel, hell, Zweck]
  tisch:        ['#191b1a', '#b4bab7', 'Arbeitstisch rund ums Blatt'],
  rahmen:       ['#111312', '#a3aaa6', 'Trennkante zwischen festen Bereichen'],
  flaeche:      ['#2a2d2b', '#eceeed', 'Leisten und Bereiche'],
  'flaeche-hoch': ['#343836', '#f8f9f8', 'Menüs, Dialoge, Bereichskopf aktiv'],
  feld:         ['#1f2120', '#fbfcfb', 'Eingaben, Reglerfelder'],
  fuellung:     ['#3f4441', '#d5dad7', 'Füllstand im Reglerfeld'],
  linie:        ['#3d413f', '#d0d5d2', 'Haarlinie innerhalb eines Bereichs'],
  'linie-stark':  ['#6f7773', '#7d8681', 'Rand von Feldern und Umschaltern'],
  schwebe:      ['#393d3b', '#dfe3e1', 'Zeiger darüber'],
  gedrueckt:    ['#454a47', '#cdd3d0', 'Gedrückt'],
  schrift:      ['#e6e9e7', '#1a1f1c', 'Text'],
  leise:        ['#acb3af', '#505955', 'Beschriftung, Nebentext'],
  aus:          ['#747c78', '#8b938f', 'Deaktiviert (ohne Kontrastpflicht)'],
  akzent:       ['#00ae42', '#00ae42', 'Einziger Akzent: Hauptknopf, aktives Werkzeug, Auswahl'],
  'akzent-hoch':  ['#1cc05a', '#00a03c', 'Hauptknopf, Zeiger darüber'],
  'akzent-tief':  ['#009638', '#009638', 'Hauptknopf gedrückt'],
  'auf-akzent':   ['#04150a', '#04150a', 'Schrift und Symbole auf Grün'],
  'akzent-text':  ['#3fcf74', '#006b29', 'Grün als Schrift, Fokusring'],
  'akzent-sanft': ['#1f3a29', '#cbe6d4', 'Ausgewählte Zeile'],
  warnung:      ['#e6b04a', '#7a5000', 'Zustand: ansehen'],
  fehler:       ['#ff8a7a', '#a8261a', 'Zustand: geht so nicht'],
  'fehler-sanft': ['#43292a', '#f3d9d5', 'Fläche hinter Fehlern'],
  papier:       ['#fcfcfa', '#fcfcfa', 'Blatt, in beiden Themen gleich'],
  'papier-linie': ['#d4e0e8', '#d4e0e8', 'Lineatur auf dem Blatt'],
  'tinte-blau':   ['#23408f', '#23408f', 'Tinte'],
  'tinte-schwarz':['#24272b', '#24272b', 'Tinte'],
  'tinte-rot':    ['#a63a26', '#a63a26', 'Tinte'],
  'tinte-gruen':  ['#2c6a4a', '#2c6a4a', 'Tinte'],
  'tinte-tuerkis':['#1a6d7f', '#1a6d7f', 'Tinte'],
  'tinte-ocker':  ['#93600f', '#93600f', 'Tinte'],
  'tinte-rosa':   ['#b03d66', '#b03d66', 'Tinte'],
  ergaenzt:     ['#8b959c', '#8b959c', 'Ergänzte Zeichen auf dem Blatt, nie als Text der Bedienung'],
  'tisch-einfach':   ['#191b1a', '#d6d9d7', 'Einfacher Modus: Tisch. Ersetzt dort `tisch`'],
  'flaeche-einfach': ['#272a28', '#f5f6f5', 'Einfacher Modus: Leisten und Spalten. Ersetzt dort `flaeche`'],
};
export const schrift = {
  '2xs': [11, 14, 'Lineale, Kürzel, Statusleiste'],
  xs:    [12, 16, 'Beschriftung in Bereichen, Hinweise'],
  sm:    [13, 18, 'Grundgröße im Pro-Modus'],
  base:  [15, 22, 'Grundgröße im einfachen Modus'],
  lg:    [18, 24, 'Bereichstitel im einfachen Modus'],
  xl:    [24, 30, 'Seitentitel'],
  '2xl': [36, 42, 'Startseite'],
};
export const radius = { sm: [2, 'Regler, Vorschaubild'], md: [4, 'Knopf, Feld, Zeile'], lg: [6, 'Menü, Dialog, Hinweis'] };
export const abstand = [2, 4, 6, 8, 12, 16, 24, 32, 48, 72];
export const schatten = {
  menue:  ['0 0 0 1px #111312, 0 10px 28px rgb(0 0 0 / .45)', '0 0 0 1px #a3aaa6, 0 10px 28px rgb(20 30 25 / .20)', 'Menü, Aufklappliste'],
  dialog: ['0 0 0 1px #111312, 0 24px 64px rgb(0 0 0 / .55)', '0 0 0 1px #a3aaa6, 0 24px 64px rgb(20 30 25 / .28)', 'Befehlssuche, Dialog'],
  blatt:  ['0 1px 2px rgb(0 0 0 / .5), 0 8px 24px rgb(0 0 0 / .38)', '0 1px 2px rgb(20 30 25 / .25), 0 8px 24px rgb(20 30 25 / .18)', 'Papier auf dem Tisch'],
  bogen:  ['0 1px 1px rgb(0 0 0 / .5), 0 5px 10px -3px rgb(0 0 0 / .4), 0 26px 40px -18px rgb(0 0 0 / .6)', '0 0 1px rgb(20 25 22 / .3), 0 1px 1px rgb(20 25 22 / .12), 0 5px 10px -3px rgb(20 25 22 / .14), 0 26px 40px -18px rgb(20 25 22 / .34)', 'Papier als Material im einfachen Modus: Auflage und Raum'],
};
export const masse = {
  menueleiste: 36, optionsleiste: 40, werkzeugleiste: 44, bereiche: 288, lineal: 18, statusleiste: 26,
  'kopf-einfach': 60, 'spalte-einfach': 392,
};
/** Bewegung. Federn sind gerechnet (Masse 1), als linear()-Kurve abgetastet. */
export const dauer = { druck: [80, 'Druck auf Knopf, Werkzeug, Schalter'], kurz: [120, 'Farbe, Zeiger darüber, Ausblenden'], mittel: [200, 'Aufklappen, Verschieben, Überblenden'], lang: [240, 'Umbau Einfach/Pro, Bereich öffnen'], feder: [420, 'Ausschwingen nach dem Loslassen, darf jederzeit abgebrochen werden'], buchstabe: [520, 'Ein erfasster Buchstabe schreibt sich nach'], bild: [1600, 'Obergrenze, bis eine Nachzeichnung ganz steht'] };
const feder = (zeta, omega, n = 28) => { const wd = omega * Math.sqrt(1 - zeta * zeta), T = dauer.feder[0] / 1000; return 'linear(' + Array.from({ length: n + 1 }, (_, i) => { const t = i / n * T; return i === n ? '1' : +(1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + zeta * omega / wd * Math.sin(wd * t))).toFixed(3); }).join(', ') + ')'; };
export const kurven = { ruhig: ['cubic-bezier(0.2, 0.7, 0.2, 1)', 'Ankommen: was erscheint oder antwortet'], hin: ['cubic-bezier(0.5, 0, 0.15, 1)', 'Umbau: was von einem Ort zum anderen zieht'], weg: ['cubic-bezier(0.4, 0, 1, 1)', 'Verlassen: was verschwindet'], feder: [feder(.66, 21), 'Loslassen: schwingt einmal rund 6 % über'], 'feder-fest': [feder(.92, 21), 'Nachrücken: sitzt ohne sichtbares Überschwingen'] };
const i = d => Object.entries(farben).map(([k, v]) => `--color-${k}:${v[d]};`).join('') + Object.entries(schatten).map(([k, v]) => `--shadow-${k}:${v[d]};`).join('');
export const css = () => `:root{${i(1)}color-scheme:light;${Object.entries(schrift).map(([k, v]) => `--text-${k}:${v[0]}px;--lh-${k}:${v[1]}px;`).join('')}${Object.entries(radius).map(([k, v]) => `--radius-${k}:${v[0]}px;`).join('')}${Object.entries(masse).map(([k, v]) => `--mass-${k}:${v}px;`).join('')}${Object.entries(kurven).map(([k, v]) => `--ease-${k}:${v[0]};`).join('')}${Object.entries(dauer).map(([k, v]) => `--dauer-${k}:${v[0]}ms;`).join('')}}
:root[data-theme=dunkel]{${i(0)}color-scheme:dark}`;
export const themeBlock = () => {
  const z = d => [...Object.entries(farben).map(([k, v]) => `  --color-${k}: ${v[d]};`), ...Object.entries(schatten).map(([k, v]) => `  --shadow-${k}: ${v[d]};`)].join('\n');
  return `@import "tailwindcss";
@custom-variant dark (&:where([data-theme=dunkel], [data-theme=dunkel] *));

@font-face {
  font-family: "Source Sans 3";
  src: url("./fonts/source-sans-3-latin-wght-normal.woff2") format("woff2");
  font-weight: 200 900;
  font-display: swap;
}

@theme {
  --color-*: initial;
  --radius-*: initial;
  --shadow-*: initial;
  --text-*: initial;

${z(1)}

  --font-sans: "Source Sans 3", ui-sans-serif, system-ui, sans-serif;
${Object.entries(schrift).map(([k, v]) => `  --text-${k}: ${v[0] / 16}rem;\n  --text-${k}--line-height: ${v[1] / 16}rem;`).join('\n')}

  --spacing: 0.25rem;
${Object.entries(radius).map(([k, v]) => `  --radius-${k}: ${v[0]}px;`).join('\n')}

${Object.entries(kurven).map(([k, v]) => `  --ease-${k}: ${v[0]};`).join('\n')}
}

/* feste Bereiche: h-(--mass-menueleiste), w-(--mass-bereiche) … */
:root {
  color-scheme: light;
${Object.entries(masse).map(([k, v]) => `  --mass-${k}: ${v}px;`).join('\n')}
${Object.entries(dauer).map(([k, v]) => `  --dauer-${k}: ${v[0]}ms;`).join('\n')}
}

[data-theme="dunkel"] {
  color-scheme: dark;
${z(0)}
}`;
};
const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
export const kontrast = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
export const paare = [
  ['schrift', 'flaeche', 4.5], ['schrift', 'feld', 4.5], ['schrift', 'fuellung', 4.5], ['schrift', 'flaeche-hoch', 4.5], ['schrift', 'tisch', 4.5], ['schrift', 'akzent-sanft', 4.5], ['schrift', 'gedrueckt', 4.5],
  ['leise', 'flaeche', 4.5], ['leise', 'feld', 4.5], ['leise', 'flaeche-hoch', 4.5], ['leise', 'schwebe', 4.5], ['leise', 'akzent-sanft', 4.5], ['leise', 'fuellung', 4.5],
  ['auf-akzent', 'akzent', 4.5], ['auf-akzent', 'akzent-hoch', 4.5], ['auf-akzent', 'akzent-tief', 4.5], ['akzent-text', 'flaeche', 4.5], ['akzent-text', 'feld', 4.5], ['akzent-text', 'flaeche-hoch', 4.5], ['akzent-text', 'akzent-sanft', 4.5],
  ['warnung', 'flaeche', 4.5], ['warnung', 'feld', 4.5], ['fehler', 'flaeche', 4.5], ['fehler', 'feld', 4.5], ['fehler', 'fehler-sanft', 4.5], ['schrift', 'fehler-sanft', 4.5],
  ['linie-stark', 'flaeche', 3], ['linie-stark', 'feld', 3], ['akzent-text', 'tisch', 3],
  ['schrift', 'tisch-einfach', 4.5], ['leise', 'tisch-einfach', 4.5], ['leise', 'flaeche-einfach', 4.5], ['akzent-text', 'flaeche-einfach', 4.5], ['linie-stark', 'flaeche-einfach', 3], ['fehler', 'flaeche-einfach', 4.5],
  ...['gruen', 'tuerkis', 'ocker', 'rosa'].map(f => ['tinte-' + f, 'papier', 4.5]),
  ['tinte-blau', 'papier', 4.5], ['tinte-schwarz', 'papier', 4.5], ['tinte-rot', 'papier', 4.5],
];
if (process.argv[1]?.endsWith('tokens.mjs')) for (const [a, b, min] of paare) for (const d of [0, 1]) { const k = kontrast(farben[a][d], farben[b][d]); if (k < min) console.log('ZU WENIG', d ? 'hell' : 'dunkel', a, 'auf', b, k.toFixed(2), '<', min); }
