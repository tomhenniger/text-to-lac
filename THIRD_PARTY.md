# Fremde Bestandteile

Die vollständigen Lizenztexte liegen in [`public/lizenzen.txt`](public/lizenzen.txt) und werden unter
`/lizenzen.txt` mit ausgeliefert.

## Im ausgelieferten Programm

| Bestandteil | Fassung | Lizenz | Urheber |
|---|---|---|---|
| React, React DOM, Scheduler | 19.3.1 / 0.28.0 | MIT | Meta Platforms, Inc. and affiliates |
| Zustand | 5.1.1 | MIT | Paul Henschel |
| Radix UI (`radix-ui` und Unterpakete) | 1.10.0 | MIT | WorkOS |
| Floating UI (über Radix) | 1.8.1 | MIT | Floating UI contributors |
| react-remove-scroll, react-remove-scroll-bar, react-style-singleton, use-callback-ref, use-sidecar, get-nonce (über Radix) | – | MIT | Anton Korzunov |
| tslib (über Radix) | 2.9.1 | 0BSD | Microsoft Corporation |
| Lucide, einzelne Symbole in `src/ui/icons.json` | – | ISC | Lucide Contributors, Cole Bemis (Feather) |
| opentype.js | 2.0.2 | MIT | Frederik De Bleser |
| tiny-inflate (in opentype.js) | – | MIT | Devon Govett |
| qrcode-generator | 2.0.4 | MIT | Kazuhiko Arase |

„QR Code“ ist eine Marke der Denso Wave Incorporated.

## Schriften

**Source Sans 3** (Oberfläche), SIL Open Font License 1.1, Adobe. Ausgeliefert ist der lateinische Teil als variable WOFF2.

Quelle ist [techninja/hersheytextjs](https://github.com/techninja/hersheytextjs), die SVG-Fassungen stammen
von Windell H. Oskay. `tools/schriften.ts` hat sie auf 700 Einheiten Versalhöhe umgerechnet und auf ganze Einheiten gerundet; sonst
sind die Formen unverändert.

**EMS-Schriften** von Sheldon B. Michaels, SIL Open Font License 1.1, abgeleitet von:

| Schrift | Vorlage | Gestaltung |
|---|---|---|
| EMS Allure | Allura | Rob Leuschke, TypeSETit |
| EMS Elfin | Mountains of Christmas | Crystal Kluge, Tart Workshop |
| EMS Felix | Felipa | Fontstage |
| EMS Nixish | Nixie One | Jovanny Lemonad |
| EMS Nixish Italic | Nixie One | Jovanny Lemonad |
| EMS Osmotron | Orbitron (Regular) | Matt McInerney, the League of Moveable Type |
| EMS Readability | Source Sans Pro-Light | Paul D. Hunt, Adobe |
| EMS Readability Italic | Source Sans Pro-Light | Paul D. Hunt, Adobe |
| EMS Tech | Architects Daughter | Kimberly Geswein, Kimberly Geswein Fonts |

**Hershey-Schriften** (Gothic English, Sans, Script, Serif): ursprünglich geschaffen von Dr. A. V. Hershey am
U. S. National Bureau of Standards; Datenformat von James Hurt, Cognition, Inc. Frei nutzbar mit diesem Hinweis.

## Maschinendaten

`src/engine/machine/a2l.json` enthält die Presets, die die Bambu Suite selbst in jede `.lac`-Datei schreibt
(Bambu Lab A2L). Handschrift ist ein unabhängiges Projekt und steht in keiner Verbindung zu Bambu Lab.

## Nur beim Bauen und Testen

Vite, Vitest, Playwright, TypeScript, ESLint mit typescript-eslint, Tailwind CSS, fake-indexeddb, jsqr (Apache-2.0) und axe-core (MPL-2.0). Sie
gehören nicht zum ausgelieferten Programm; Tailwind erzeugt nur das Stylesheet.
