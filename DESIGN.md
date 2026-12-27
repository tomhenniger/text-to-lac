# DESIGN.md: Handschrift 2.0

Gilt für alles unter `/` und `/app/`. Die Entwürfe liegen in `docs/design/*.html` (Doppelklick genügt, Übersicht in
`docs/design/index.html`), Bilder in `docs/design/bilder/`, Vorbilder in `docs/design/VORBILDER.md`.
Farben, Maße und Schrift stammen aus `docs/design/_bau/tokens.mjs`; dieser Text wird daraus erzeugt
(`node docs/design/_bau/doku.mjs`). Text ändern: `docs/design/_bau/design.vorlage.md`.

## Haltung

Eine Werkbank mit einem Blatt Papier darauf. Alles rund ums Blatt ist Graphit oder helles Grau, dicht, ruhig und
kantig. Farbe gibt es an zwei Stellen: Tinte auf dem Papier und Grün an dem, was gerade gilt.

- **Pro** ordnet wie Photoshop: Menü, Optionsleiste, Werkzeuge links, Bereiche rechts, Zahlen überall lesbar.
- **Einfach** ist ein eigener Ablauf in derselben Sprache: eine Frage pro Bildschirm, große Vorschau, Worte statt
  Fachbegriffe an den Reglern, ein Hauptknopf. Er zeigt keine ausgegrauten Pro-Funktionen.
- **Papier ist das einzige Material.** Im einfachen Modus liegt es mit feinem Korn und weichem Schatten (`shadow-bogen`) auf
  einem hellen, fast neutralen Tisch. Tiefe entsteht nur dort, nie durch Schmuck an Leisten und Spalten.
- Beide Themen sind gleichwertig. Ohne eigene Wahl gilt `prefers-color-scheme`. Das Blatt ist in beiden gleich hell.

## Tokens

Fertiger Block für `src/ui/theme.css`. Das Thema steht als `data-theme="hell"` oder `"dunkel"` an `<html>`. Ein kurzes Skript im `<head>` setzt
es vor dem ersten Zeichnen: gespeicherte Wahl, sonst `prefers-color-scheme`. Die Tokens selbst fragen das System nicht ab.

```css
@import "tailwindcss";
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

  --color-tisch: #b4bab7;
  --color-rahmen: #a3aaa6;
  --color-flaeche: #eceeed;
  --color-flaeche-hoch: #f8f9f8;
  --color-feld: #fbfcfb;
  --color-fuellung: #d5dad7;
  --color-linie: #d0d5d2;
  --color-linie-stark: #7d8681;
  --color-schwebe: #dfe3e1;
  --color-gedrueckt: #cdd3d0;
  --color-schrift: #1a1f1c;
  --color-leise: #505955;
  --color-aus: #8b938f;
  --color-akzent: #00ae42;
  --color-akzent-hoch: #00a03c;
  --color-akzent-tief: #009638;
  --color-auf-akzent: #04150a;
  --color-akzent-text: #006b29;
  --color-akzent-sanft: #cbe6d4;
  --color-warnung: #7a5000;
  --color-fehler: #a8261a;
  --color-fehler-sanft: #f3d9d5;
  --color-papier: #fcfcfa;
  --color-papier-linie: #d4e0e8;
  --color-tinte-blau: #23408f;
  --color-tinte-schwarz: #24272b;
  --color-tinte-rot: #a63a26;
  --color-tinte-gruen: #2c6a4a;
  --color-tinte-tuerkis: #1a6d7f;
  --color-tinte-ocker: #93600f;
  --color-tinte-rosa: #b03d66;
  --color-ergaenzt: #8b959c;
  --color-tisch-einfach: #d6d9d7;
  --color-flaeche-einfach: #f5f6f5;
  --shadow-menue: 0 0 0 1px #a3aaa6, 0 10px 28px rgb(20 30 25 / .20);
  --shadow-dialog: 0 0 0 1px #a3aaa6, 0 24px 64px rgb(20 30 25 / .28);
  --shadow-blatt: 0 1px 2px rgb(20 30 25 / .25), 0 8px 24px rgb(20 30 25 / .18);
  --shadow-bogen: 0 0 1px rgb(20 25 22 / .3), 0 1px 1px rgb(20 25 22 / .12), 0 5px 10px -3px rgb(20 25 22 / .14), 0 26px 40px -18px rgb(20 25 22 / .34);

  --font-sans: "Source Sans 3", ui-sans-serif, system-ui, sans-serif;
  --text-2xs: 0.6875rem;
  --text-2xs--line-height: 0.875rem;
  --text-xs: 0.75rem;
  --text-xs--line-height: 1rem;
  --text-sm: 0.8125rem;
  --text-sm--line-height: 1.125rem;
  --text-base: 0.9375rem;
  --text-base--line-height: 1.375rem;
  --text-lg: 1.125rem;
  --text-lg--line-height: 1.5rem;
  --text-xl: 1.5rem;
  --text-xl--line-height: 1.875rem;
  --text-2xl: 2.25rem;
  --text-2xl--line-height: 2.625rem;

  --spacing: 0.25rem;
  --radius-sm: 2px;
  --radius-md: 4px;
  --radius-lg: 6px;

  --ease-ruhig: cubic-bezier(0.2, 0.7, 0.2, 1);
  --ease-hin: cubic-bezier(0.5, 0, 0.15, 1);
  --ease-weg: cubic-bezier(0.4, 0, 1, 1);
  --ease-feder: linear(0, 0.043, 0.148, 0.287, 0.435, 0.579, 0.707, 0.816, 0.902, 0.967, 1.012, 1.041, 1.057, 1.063, 1.062, 1.056, 1.048, 1.038, 1.029, 1.021, 1.013, 1.008, 1.003, 1, 0.998, 0.997, 0.996, 0.996, 1);
  --ease-feder-fest: linear(0, 0.041, 0.136, 0.253, 0.375, 0.489, 0.592, 0.68, 0.753, 0.812, 0.86, 0.897, 0.925, 0.947, 0.963, 0.974, 0.983, 0.989, 0.993, 0.996, 0.998, 0.999, 1, 1, 1.001, 1.001, 1.001, 1.001, 1);
}

/* feste Bereiche: h-(--mass-menueleiste), w-(--mass-bereiche) … */
:root {
  color-scheme: light;
  --mass-menueleiste: 36px;
  --mass-optionsleiste: 40px;
  --mass-werkzeugleiste: 44px;
  --mass-bereiche: 288px;
  --mass-lineal: 18px;
  --mass-statusleiste: 26px;
  --mass-kopf-einfach: 60px;
  --mass-spalte-einfach: 392px;
  --dauer-druck: 80ms;
  --dauer-kurz: 120ms;
  --dauer-mittel: 200ms;
  --dauer-lang: 240ms;
  --dauer-feder: 420ms;
  --dauer-buchstabe: 520ms;
  --dauer-bild: 1600ms;
}

[data-theme="dunkel"] {
  color-scheme: dark;
  --color-tisch: #191b1a;
  --color-rahmen: #111312;
  --color-flaeche: #2a2d2b;
  --color-flaeche-hoch: #343836;
  --color-feld: #1f2120;
  --color-fuellung: #3f4441;
  --color-linie: #3d413f;
  --color-linie-stark: #6f7773;
  --color-schwebe: #393d3b;
  --color-gedrueckt: #454a47;
  --color-schrift: #e6e9e7;
  --color-leise: #acb3af;
  --color-aus: #747c78;
  --color-akzent: #00ae42;
  --color-akzent-hoch: #1cc05a;
  --color-akzent-tief: #009638;
  --color-auf-akzent: #04150a;
  --color-akzent-text: #3fcf74;
  --color-akzent-sanft: #1f3a29;
  --color-warnung: #e6b04a;
  --color-fehler: #ff8a7a;
  --color-fehler-sanft: #43292a;
  --color-papier: #fcfcfa;
  --color-papier-linie: #d4e0e8;
  --color-tinte-blau: #23408f;
  --color-tinte-schwarz: #24272b;
  --color-tinte-rot: #a63a26;
  --color-tinte-gruen: #2c6a4a;
  --color-tinte-tuerkis: #1a6d7f;
  --color-tinte-ocker: #93600f;
  --color-tinte-rosa: #b03d66;
  --color-ergaenzt: #8b959c;
  --color-tisch-einfach: #191b1a;
  --color-flaeche-einfach: #272a28;
  --shadow-menue: 0 0 0 1px #111312, 0 10px 28px rgb(0 0 0 / .45);
  --shadow-dialog: 0 0 0 1px #111312, 0 24px 64px rgb(0 0 0 / .55);
  --shadow-blatt: 0 1px 2px rgb(0 0 0 / .5), 0 8px 24px rgb(0 0 0 / .38);
  --shadow-bogen: 0 1px 1px rgb(0 0 0 / .5), 0 5px 10px -3px rgb(0 0 0 / .4), 0 26px 40px -18px rgb(0 0 0 / .6);
}
```

**Einfacher Modus.** `body.einfach` (in React: ein Attribut am Rahmen) überschreibt drei Tokens: `flaeche` wird
`flaeche-einfach`, `tisch` wird `tisch-einfach`, `shadow-blatt` wird `shadow-bogen`. Bausteine bleiben dieselben. Das
Papierkorn ist ein Bild von 3 % Stärke (`_bau/korn.png`), nur im einfachen Modus, nie unter Tinte sichtbar.

### Wofür welche Farbe

| Token | Dunkel | Hell | Zweck |
|---|---|---|---|
| `tisch` | `#191b1a` | `#b4bab7` | Arbeitstisch rund ums Blatt |
| `rahmen` | `#111312` | `#a3aaa6` | Trennkante zwischen festen Bereichen |
| `flaeche` | `#2a2d2b` | `#eceeed` | Leisten und Bereiche |
| `flaeche-hoch` | `#343836` | `#f8f9f8` | Menüs, Dialoge, Bereichskopf aktiv |
| `feld` | `#1f2120` | `#fbfcfb` | Eingaben, Reglerfelder |
| `fuellung` | `#3f4441` | `#d5dad7` | Füllstand im Reglerfeld |
| `linie` | `#3d413f` | `#d0d5d2` | Haarlinie innerhalb eines Bereichs |
| `linie-stark` | `#6f7773` | `#7d8681` | Rand von Feldern und Umschaltern |
| `schwebe` | `#393d3b` | `#dfe3e1` | Zeiger darüber |
| `gedrueckt` | `#454a47` | `#cdd3d0` | Gedrückt |
| `schrift` | `#e6e9e7` | `#1a1f1c` | Text |
| `leise` | `#acb3af` | `#505955` | Beschriftung, Nebentext |
| `aus` | `#747c78` | `#8b938f` | Deaktiviert (ohne Kontrastpflicht) |
| `akzent` | `#00ae42` | `#00ae42` | Einziger Akzent: Hauptknopf, aktives Werkzeug, Auswahl |
| `akzent-hoch` | `#1cc05a` | `#00a03c` | Hauptknopf, Zeiger darüber |
| `akzent-tief` | `#009638` | `#009638` | Hauptknopf gedrückt |
| `auf-akzent` | `#04150a` | `#04150a` | Schrift und Symbole auf Grün |
| `akzent-text` | `#3fcf74` | `#006b29` | Grün als Schrift, Fokusring |
| `akzent-sanft` | `#1f3a29` | `#cbe6d4` | Ausgewählte Zeile |
| `warnung` | `#e6b04a` | `#7a5000` | Zustand: ansehen |
| `fehler` | `#ff8a7a` | `#a8261a` | Zustand: geht so nicht |
| `fehler-sanft` | `#43292a` | `#f3d9d5` | Fläche hinter Fehlern |
| `papier` | `#fcfcfa` | `#fcfcfa` | Blatt, in beiden Themen gleich |
| `papier-linie` | `#d4e0e8` | `#d4e0e8` | Lineatur auf dem Blatt |
| `tinte-blau` | `#23408f` | `#23408f` | Tinte |
| `tinte-schwarz` | `#24272b` | `#24272b` | Tinte |
| `tinte-rot` | `#a63a26` | `#a63a26` | Tinte |
| `tinte-gruen` | `#2c6a4a` | `#2c6a4a` | Tinte |
| `tinte-tuerkis` | `#1a6d7f` | `#1a6d7f` | Tinte |
| `tinte-ocker` | `#93600f` | `#93600f` | Tinte |
| `tinte-rosa` | `#b03d66` | `#b03d66` | Tinte |
| `ergaenzt` | `#8b959c` | `#8b959c` | Ergänzte Zeichen auf dem Blatt, nie als Text der Bedienung |
| `tisch-einfach` | `#191b1a` | `#d6d9d7` | Einfacher Modus: Tisch. Ersetzt dort `tisch` |
| `flaeche-einfach` | `#272a28` | `#f5f6f5` | Einfacher Modus: Leisten und Spalten. Ersetzt dort `flaeche` |

Gerechneter Kontrast (Pflicht: Text 4,5, Feldränder und Fokus 3):

| Paar | Dunkel | Hell |
|---|---|---|
| schrift auf flaeche | 11,4 | 14,3 |
| schrift auf feld | 13,2 | 16,2 |
| schrift auf fuellung | 8,1 | 11,8 |
| schrift auf flaeche-hoch | 9,7 | 15,8 |
| schrift auf tisch | 14,2 | 8,5 |
| schrift auf akzent-sanft | 10,1 | 12,6 |
| schrift auf gedrueckt | 7,4 | 11,0 |
| leise auf flaeche | 6,5 | 6,2 |
| leise auf feld | 7,6 | 7,0 |
| leise auf flaeche-hoch | 5,6 | 6,9 |
| leise auf schwebe | 5,2 | 5,6 |
| leise auf akzent-sanft | 5,8 | 5,4 |
| leise auf fuellung | 4,6 | 5,1 |
| auf-akzent auf akzent | 6,4 | 6,4 |
| auf-akzent auf akzent-hoch | 7,8 | 5,5 |
| auf-akzent auf akzent-tief | 4,9 | 4,9 |
| akzent-text auf flaeche | 6,9 | 5,7 |
| akzent-text auf feld | 8,0 | 6,5 |
| akzent-text auf flaeche-hoch | 5,9 | 6,3 |
| akzent-text auf akzent-sanft | 6,1 | 5,0 |
| warnung auf flaeche | 7,1 | 6,1 |
| warnung auf feld | 8,2 | 6,9 |
| fehler auf flaeche | 6,1 | 6,1 |
| fehler auf feld | 7,1 | 6,9 |
| fehler auf fehler-sanft | 5,8 | 5,3 |
| schrift auf fehler-sanft | 10,8 | 12,5 |
| linie-stark auf flaeche | 3,0 | 3,2 |
| linie-stark auf feld | 3,5 | 3,6 |
| akzent-text auf tisch | 8,6 | 3,4 |
| schrift auf tisch-einfach | 14,2 | 11,7 |
| leise auf tisch-einfach | 8,1 | 5,1 |
| leise auf flaeche-einfach | 6,8 | 6,7 |
| akzent-text auf flaeche-einfach | 7,2 | 6,2 |
| linie-stark auf flaeche-einfach | 3,2 | 3,5 |
| fehler auf flaeche-einfach | 6,3 | 6,6 |
| tinte-gruen auf papier | 6,3 | 6,3 |
| tinte-tuerkis auf papier | 5,8 | 5,8 |
| tinte-ocker auf papier | 5,2 | 5,2 |
| tinte-rosa auf papier | 5,5 | 5,5 |
| tinte-blau auf papier | 9,3 | 9,3 |
| tinte-schwarz auf papier | 14,6 | 14,6 |
| tinte-rot auf papier | 6,3 | 6,3 |

**Schrift auf Grün ist dunkel, nie weiß.** Weiß auf `#00ae42` kommt nur auf 2,94 : 1. Grün als Schrift oder
Fokusring ist immer `akzent-text`, nie `akzent`.

### Schrift

Source Sans 3 (SIL OFL, eine variable Datei, 29 KB, selbst ausgeliefert). Schmal genug für deutsche Wörter in
288 px breiten Bereichen, auch bei 12 px gut lesbar. Zahlen immer mit `tabular-nums`.

| Token | Größe / Zeile | Wofür |
|---|---|---|
| `text-2xs` | 11 / 14 | Lineale, Kürzel, Statusleiste |
| `text-xs` | 12 / 16 | Beschriftung in Bereichen, Hinweise |
| `text-sm` | 13 / 18 | Grundgröße im Pro-Modus |
| `text-base` | 15 / 22 | Grundgröße im einfachen Modus |
| `text-lg` | 18 / 24 | Bereichstitel im einfachen Modus |
| `text-xl` | 24 / 30 | Seitentitel |
| `text-2xl` | 36 / 42 | Startseite |

Gewichte: 400 Text, 500 Beschriftung von Feldern und Knöpfen, 600 Titel, Hauptknopf und Aktives. Keine anderen.
Nichts steht komplett in Großbuchstaben. Gruppentitel sind klein, leise und in normaler Schreibung.

**Handschrift auf dem Bildschirm sind immer echte Striche** aus der Engine, nie eine Schreibschrift als Webfont. Das
gilt auch für Schriftauswahl, Vorschaubilder und die Wortmarke (HersheyScript1).

### Abstand, Radius, Schatten

- Raster 4 px, dazu 2, 6 und 10 px innerhalb von Bausteinen. Stufen: 2, 4, 6, 8, 12, 16, 24, 32, 48, 72 px. Pro: 6 zwischen Feldern, 12 am Bereichsrand.
  Einfach: 18 bis 20 zwischen Gruppen, 24 am Rand.
- Radius: 2 (Reglergriff, Vorschaubild), 4 (Knopf, Feld), 6 (Menü, Dialog, Hinweis). Papier hat 0. Rund sind nur
  Auswahlpunkte und Eckpunkte zum Ziehen.
- Schatten bekommen nur Menü, Dialog, Papier und eine Zeile, die gerade gezogen wird. Feste Bereiche trennt eine 1 px breite Fuge in `rahmen`,
  Gruppen innerhalb eines Bereichs eine Haarlinie in `linie`.

## Feste Maße

| Bereich | px | |
|---|---|---|
| Menüleiste | 36 | Wortmarke, Menüs, Dokumentname mittig, Suche, Umschalter, Exportieren |
| Optionsleiste | 40 | erstes Feld so breit wie die Werkzeugleiste |
| Werkzeugleiste | 44 | Knopf 32 × 32, Symbol 18; unten der aktive Stift |
| Lineale | 18 | Teilung 5 mm, Zahl alle 20 mm, ausgewählter Abschnitt in `akzent-sanft` |
| Bereiche rechts | 288 | Kopf 28, Ebenenzeile 31, Fußleiste 32; Breite ziehbar 256 bis 400 |
| Statusleiste | 26 | |
| Kopf, einfacher Modus | 60 | |
| Einstellspalte, einfacher Modus | 392 | immer rechts, Hauptknopf unten in der Spalte; Nachzeichnen 336 |

**Bedienhöhen.** Pro 26, Einfach 36 und 44. Bei `pointer: coarse` ist jedes Ziel mindestens 44 × 44; nur Griffe auf dem
Blatt bleiben 8 × 8 und bekommen 44 als unsichtbare Trefferfläche. Im Pro-Modus heißt das am iPad: Menüleiste 52, Optionsleiste 48,
Werkzeugleiste 52 mit Knöpfen von 44, Ebenenzeile 44, Statusleiste 44. Stifte und Verlauf sind dort bis auf ihre Reiter
zugeklappt, Eigenschaften scrollen in sich.

**Breiten.** Ab 1240 alles wie gezeichnet. 768 bis 1239: Dokumentname und Ausrichten-Ziel entfallen, Eigenschaften
scrollen in sich, unter 1000 klappen die Bereiche zu einer Symbolspalte (44) zusammen, die über das Blatt aufgeht.
Einfacher Modus unter 1000 (iPad hoch): Vorschau oben mit rund 620 Höhe, Einstellungen darunter in zwei Spalten,
Hauptknopf bleibt am unteren Rand stehen. Unter 640 (Telefon): Vorschau 336 hoch, das Blatt füllt die Breite und wird unten
angeschnitten, Papier und Stift stehen als Leiste direkt darunter, dann eine Spalte Einstellungen. Der Umschalter Einfach/Pro
und der Zoom entfallen. Auf dem Telefon gibt es nur Startseite, Papierfotos und einfachen Modus. Gezeichnet für 390 und 820.

## Bausteine und Zustände

Gezeigt in `docs/design/bausteine.html`, beide Themen. Reihenfolge der Zustände: Ruhe, Zeiger darüber, gedrückt, Fokus,
deaktiviert. **Fokus** ist überall gleich: 2 px `akzent-text`, 1 px Abstand, nur bei `:focus-visible`.

| Baustein | Ruhe | Zeiger darüber | Gedrückt, aktiv | Deaktiviert |
|---|---|---|---|---|
| Hauptknopf | `akzent`, Schrift `auf-akzent` 600 | `akzent-hoch` | `akzent-tief` | Fläche `schwebe`, Schrift `aus` |
| Nebenknopf | Rand 1 px `linie-stark` | Fläche `schwebe` | `gedrueckt` | Rand `linie`, Schrift `aus` |
| Knopf ohne Rand, Symbolknopf | nur Schrift oder Symbol | `schwebe` | `gedrueckt`; eingerastet ebenso | Schrift `aus` |
| Werkzeug | Symbol in `schrift` | `schwebe` | aktiv: `akzent`, Symbol `auf-akzent` | `aus` |
| Feld, Auswahlliste | `feld`, Rand `linie` (Einfach: `linie-stark`) | Rand `linie-stark` | Rand `akzent-text` | ohne Fläche, Rand `linie`, `aus` |
| Feld mit Fehler | Rand `fehler`, Satz darunter in `fehler` | | | |
| Reglerfeld (Pro) | Füllung `fuellung`, Griff 2 px `leise` | Griff `schrift` | Rand und Griff `akzent-text` | Füllung `schwebe`, kein Griff |
| Schieberegler (Einfach) | Bahn 4 px, Griff 14 × 20 mit Rand `schrift` | Griff `schwebe` | Wert zieht live mit | Bahn und Griff `aus` |
| Schalter | aus: `feld` mit Rand; an: Fläche `schrift` | | | Rand `linie`, Knopf `aus` |
| Umschalter | Rahmen `feld` | Schrift `schrift` | gewählt: `gedrueckt` | `aus` |
| Auswahlpunkt, Häkchen | Rand 1,5 px `linie-stark` | Zeile `schwebe` | `akzent`, Punkt `auf-akzent`, Zeile `akzent-sanft` | `aus` |
| Auswahl im einfachen Modus | ohne Fläche | `schwebe` | `feld`, Ring 1,5 px `akzent-text` innen, keine grüne Fläche | `aus` |
| Textfeld, mehrzeilig | `feld`, Rand `linie-stark` | | Rand 2 px `akzent-text` | ohne Fläche, `aus` |
| Zeile in Liste (Pro) | | `schwebe` | ausgewählt: `akzent-sanft`, Schrift `schrift` | |
| Menüzeile | 26 hoch, Kürzel rechts in `leise` | `akzent`, alles `auf-akzent` | | `aus`, nicht wählbar |

**Verhalten**

- *Reglerfeld:* Die ganze Zeile ist die Schiene. Klick springt, Ziehen auf der Zahl ändert relativ, Doppelklick oder
  Enter öffnet die Eingabe. Pfeile ein Schritt, mit Umschalt zehn. Steht der Griff unter der Beschriftung, wird er
  ausgeblendet.
- *Ebenen:* Ziehen zeigt eine 2 px breite Einfügestelle in `akzent`, die gezogene Zeile schwebt. Tastatur: Leertaste greift,
  Pfeile verschieben, Esc bricht ab. Die Zeile enthält eigene Knöpfe, also als `treegrid` auszeichnen, nicht als `listbox`.
  Augen sind immer sichtbar, Schlösser nur bei gesperrten, ausgewählten oder überfahrenen Zeilen. Ein Teil einer Ebene
  (Maße) steht als eigene Zeile der zweiten Stufe darunter: Name auf derselben Kante, Auge unter dem Vorschaubild, kein
  Schloss, nicht greifbar. Ist er gewählt, tritt die Zeile der Ebene auf 45 % `akzent-sanft` zurück.
- *Textfeld:* Der Rand sitzt an einer Hülle mit 10 px Luft oben und unten, das Feld darin ist ein Vielfaches der
  Zeilenhöhe (22) hoch. So wird nie eine Zeile angeschnitten.
- *Auswahl auf dem Blatt:* Rahmen 1,5 px `akzent`, acht Griffe 8 × 8 in `papier` mit grünem Rand, Drehen außerhalb der Ecken.
  Griffe skalieren nicht mit dem Zoom.
- *Befehlssuche:* 560 breit, 132 von oben, ohne Abdunklung. Gruppen, erster Treffer vorgewählt, Bereich und Kürzel
  rechts. Findet Befehle, Einstellungen und Ebenen.
- *Vorher/Nachher:* Trennlinie 2 px `akzent`, Griff 28 × 44, Pfeiltasten in Schritten von 2 %.
- *Zeitleiste:* ein Abschnitt je Stift in Tintenfarbe mit hellem Rand, Lücke für den Stiftwechsel, Abspielkopf in `schrift`.
- *Stiftwahl (Pro):* Klappt neben dem Stiftfeld auf, 296 breit. Oben eine Schriftprobe in echter Breite, darunter die Sorten der
  Bambu Suite mit ihren Breiten, Farben, Tempo, dann „Diesen Stift übertragen“. Alles gilt sofort und ist ein Schritt im Verlauf.
- *Pipette:* Die Optionsleiste sagt, was der nächste Klick tut. Am Zeiger steht der Stift, den man bekäme.
- *Stifte im Text:* fünf Verteilungen, jede mit einer echten Vorschau. Der Stift hängt am Wort, nicht an der Position.
- *Stiftreihenfolge beim Ausgeben:* ziehbare Zeilen mit Sorte, Breite und Zeit; daneben steht die Zahl der Wechsel.
- *Neun Felder:* ein kleines Blatt im echten Seitenverhältnis, jedes Feld zeigt Textzeilen an seinem Platz. Daneben steht in
  Worten, was gewählt ist und wie weit es zum Rand ist.
- *Einpassen:* Kanten und Abstände in Millimetern am Rahmen. Unter 2,5 mm Schrifthöhe wird nichts kleiner, dann wächst der Rahmen.
- *Anlässe:* Felder in der Spalte, ihr Platz auf dem Blatt leuchtet mit. Fenster, Marke und Falz sind gestrichelt und werden
  nicht gezeichnet.
- *Plattenfoto:* Erkanntes hat eine durchgezogene grüne Kante, Unsicheres eine gestrichelte in `warnung` und eine Frage mit drei
  Auswegen. Die geschätzte Abweichung in Millimetern steht immer dabei. Beim Nachziehen einer Ecke zeigt eine Lupe fünffach.
- *Buchstabengrenzen (Textprobe):* senkrechte Linien mit Griff unten, benachbarte Buchstaben in zwei Tinten. Unsicheres ist gelb
  hinterlegt. Darunter steht sofort, was übernommen wird. Pfeiltasten 3 px, mit Umschalt 15.
- *Generatoren:* Die Auswahl zeigt echte Ergebnisse in echter Stiftbreite, keine Symbole.
- *3D:* Am Modell ziehen dreht, die Lampe sitzt in einem eigenen Kreis. Das Ansichtenblatt folgt der Projektionsmethode 1.
- *Leiter (Handschrift erfassen):* Minimum (31 Kästchen, etwa 2 Minuten), Einfach, Detailliert, Textprobe. Jede Stufe sagt, was man
  dazubekommt, und zeigt es an derselben Vorschau. Aufhören geht nach jeder Stufe, die Schrift ist dann fertig, nicht halb. Quer dazu
  steht „Nur was ich brauche“: Text eintippen, es bleiben die Zeichen, die darin vorkommen. Kein Fortschrittsbalken über alle Stufen.
- *Übungsblatt:* Der Probetext daneben wächst mit jedem Kästchen und mischt Eigenes mit Ergänztem. Darunter steht genau ein nächster
  lohnender Schritt mit Umfang und Zeit, nie eine Liste.
- *Ergänztes:* Auf dem Bildschirm blass in `ergaenzt` mit gestricheltem Kästchen, Geschriebenes in Tintenblau. Dazu eine Legende
  mit Anzahl für „selbst geschrieben“, „abgeleitet“ und „eingebaut“. Im Prüfblatt ein Punkt unter dem Zeichen, denn dort gibt es nur einen Stift. Ergänztes
  ist kein Fehler und zählt nie zu den Auffälligen.
- *Papiervorlage:* A4, Minimum oben, darunter eine Trennlinie mit „Bis hier reicht es.“ Beide Teile haben dieselben Kästchen. Leere
  Kästchen bleiben leer und werden ergänzt.
- *Prüfblatt:* ein Blatt, ein Stift, sieben Abschnitte. Es muss auch für sich schön sein, darum keine Kopfleiste und keine Kästen um Kästen.
- *Auswertung:* Unterschiede in Worten, jeder mit eigenem Schalter. Eine gemeinsame Vorschau „So schreibt der Stift danach“ folgt jedem
  Schalter sofort. Abweichende Buchstaben stehen als Paar alt und neu. „Übernehmen“ ist aus, solange nichts eingeschaltet ist. Es gibt keine Gesamtnote und keine Prozentzahl für „Ähnlichkeit“.
- *Ratespiel:* je Runde dasselbe Wort zweimal, eine Frage, sofortige Antwort ohne Wertung. Am Ende ein Satz mit dem Ergebnis; woran man es
  erkannt hat, steht in der Auswertung.
- *Einlesen:* Reihenfolge ist Dringlichkeit: „Braucht dich“, „Wird gelesen“, „Fertig“. Ein Fehler hält die anderen Blätter nicht auf.

**Leer, Laden, Fehler**

- *Leer:* ein Satz, was hier entsteht, und ein Knopf, der es tut. Keine Zeichnung, kein „Ups“.
- *Laden:* bis 300 ms nichts, dann Platzhalter in Form des Inhalts ohne Schimmern. Ab 2 s Balken mit Zahl und Abbrechen.
- *Fehler:* was los ist, warum, was hilft, in dieser Reihenfolge, direkt am Ort. Rote Fläche nur, wenn etwas
  blockiert. Die Farbe steht nie allein: Symbol und Text sagen dasselbe.
- *Gesperrter Export:* Überstehendes ist auf dem Blatt rot und schraffiert, der Knopf ist aus und der Grund steht
  darüber. Jeder Ausweg nennt seine Folge in Zahlen.

## Symbole

Lucide (ISC), Raster 24, runde Enden, sichtbare Strichstärke immer 1,5 px, egal wie groß. Größen: 13 bis 16 in Zeilen, 18 bei
Werkzeugen und im einfachen Modus, 20 in Hinweisen. Im einfachen Modus steht neben jedem Symbol ein Wort, außer bei
Widerrufen, Wiederholen, Zoom, Hilfe und Abspielen. Im Pro-Modus hat jedes Symbol einen Hinweistext mit Kürzel (nach 500 ms).

## Bewegung

Zum Ansehen: `docs/design/bewegung.html`, in echtem Tempo, einem Fünftel davon oder von Hand durchgezogen, auch mit weniger
Bewegung. Bildfolgen liegen in `docs/design/bilder/folgen/`.

**Grundsätze**

1. Jede Bewegung erklärt etwas: woher ein Bereich kommt, was sich geändert hat, dass etwas gespeichert ist. Sonst fehlt sie.
2. Druck antwortet in unter 100 ms. Übergänge dauern 120 bis 240 ms. Eingaben warten nie auf eine Bewegung.
3. Was man zieht, folgt der Hand ohne Kurve und ohne Verzögerung. Federn kommen erst beim Loslassen oder Nachrücken.
4. Alles lässt sich unterbrechen. Die neue Bewegung startet dort, wo die alte gerade steht.
5. Menüs und Befehlssuche erscheinen sofort. Was man hundertmal am Tag öffnet, wartet nicht.

**Dauern** (`--dauer-*`)

| Token | ms | Wofür |
|---|---|---|
| `druck` | 80 | Druck auf Knopf, Werkzeug, Schalter |
| `kurz` | 120 | Farbe, Zeiger darüber, Ausblenden |
| `mittel` | 200 | Aufklappen, Verschieben, Überblenden |
| `lang` | 240 | Umbau Einfach/Pro, Bereich öffnen |
| `feder` | 420 | Ausschwingen nach dem Loslassen, darf jederzeit abgebrochen werden |
| `buchstabe` | 520 | Ein erfasster Buchstabe schreibt sich nach |
| `bild` | 1600 | Obergrenze, bis eine Nachzeichnung ganz steht |

**Kurven und Federn** (`--ease-*`, Federn als gerechnete `linear()`-Kurve mit fester Dauer 420 ms)

| Token | Wofür |
|---|---|
| `ruhig` | Ankommen: was erscheint oder antwortet |
| `hin` | Umbau: was von einem Ort zum anderen zieht |
| `weg` | Verlassen: was verschwindet |
| `feder` | Loslassen: schwingt einmal rund 6 % über |
| `feder-fest` | Nachrücken: sitzt ohne sichtbares Überschwingen |

**Je Baustein**

| Baustein | Was sich bewegt | Token | Weniger Bewegung |
|---|---|---|---|
| Knopf, Auswahlzeile | gedrückt auf 97,5 % | druck, ruhig | nur Farbe |
| Zeiger darüber, Schalter, Farben | Farbe, Knopf im Schalter | kurz, ruhig | gleich, Knopf springt |
| Werkzeugwechsel | grüne Marke fährt zum Werkzeug; alte Optionen blenden aus, neue ein | mittel, hin; kurz, weg; mittel, ruhig | Marke blendet am neuen Platz ein |
| Ebene ziehen | Zeile hebt sich (103 %, Schatten) und klebt am Zeiger | kurz, ruhig | gleich, folgt der Hand |
| Ebenen rücken nach | sobald die Mitte überschritten ist | feder, feder-fest | springen mit Überblendung |
| Ebene ablegen | setzt sich mit kleinem Schwung | feder, feder | setzt sich in kurz |
| Einrasten | Rahmen springt auf die Linie, Hilfslinien wachsen aus ihm heraus | mittel, feder-fest und ruhig | Linien blenden ein |
| Hilfslinien nach dem Loslassen | blenden aus | mittel, weg | gleich |
| Regler, Zahlenfeld | Griff, Zahl und Blatt folgen; Wertanzeige blendet am Griff ein | keine Kurve; kurz | gleich |
| Einfach und Pro | dasselbe Blatt rückt an seinen Platz, Spalten gehen und kommen von ihrem Rand | lang, hin | Überblendung |
| Buchstabe erfasst | grüner Strich fährt die erkannte Form nach, Haken wird gezeichnet, Rahmen ist schon weiter | buchstabe; lang, hin | Form blendet grün auf |
| Nachzeichnen | lange Linien zuerst, dann kleine; das Foto tritt zurück | bild als Obergrenze | alle Linien blenden ein |
| Ausgeben (Simulation) | Kopf fährt den Stiftweg und bleibt am Stiftwechsel stehen, damit man die Reihenfolge sieht. Sagt nichts über den Drucker | Zeitleiste; Hinweis mittel | startet nie von selbst |
| Gespeichert | Haken wird gezeichnet, Uhrzeit rückt weiter | lang, ruhig | Haken und Uhrzeit blenden ein |
| Widerrufen | das Geänderte rückt zurück, sein Rahmen leuchtet kurz auf | mittel, hin | Rahmen leuchtet auf |
| Zoom | folgt der Geste, läuft nach dem Loslassen aus | feder, feder-fest | endet sofort |
| Startseite | Stift schreibt nur, was sich geändert hat, holt Rückstand in rund 4 s auf; Ergebnisse zeichnen sich beim ersten Ankommen | bild | alles steht fertig da |

**Technik.** Bewegt werden nur `transform` und `opacity`. Zwei Ausnahmen: Farbe an kleinen Flächen und `stroke-dashoffset`, denn
der gezeichnete Strich ist die eigene Handschrift der Anwendung. Viele Striche laufen auf einem Canvas, nicht als hunderte
SVG-Pfade. Unter dem Stift bewegt sich beim Schreiben nichts. Ziel sind 60 Bilder je Sekunde, auf dem iPad 120.

**Weniger Bewegung** (`prefers-reduced-motion`): Wege werden Überblendungen in `kurz` am neuen Ort. Nichts entfällt, was eine
Auskunft gibt, und das Endbild ist dasselbe. Was der Hand folgt, folgt ihr weiter.

## Sprache

Du-Anrede, kurze Sätze, echte Umlaute, „…“ mit schmalem Abstand davor. Knöpfe sagen, was passiert: „Vorlage drucken“,
nicht „Weiter“. Im einfachen Modus „Linien“ statt „Vektorisierung“, „Kleine Flecken weglassen“ statt „Entstören“.
Zahlen deutsch mit Komma und Einheit, Dauer gerundet mit „etwa“.

**Englisch** ist gleichwertig, keine Übersetzung Wort für Wort: amerikanische Schreibweise, „you“, Kontraktionen sparsam, Satzschreibung
statt Großschreibung jedes Worts („New layer“, nicht „New Layer“), „…“ ohne Abstand. 0.5 mm, 62% ohne Abstand, 2:32 PM, December 27. Maße
bleiben metrisch, denn Stifte und Maschine sind es; US Letter steht neben A4. Nach der Briefanrede geht es groß weiter („Dear Grandma, / Thank you …“). Kürzel
sind in beiden Sprachen dieselben. Der Name „Handschrift“ bleibt.

Knöpfe und Regler brauchen Platz für die längere der beiden Fassungen; Beschriftungen in Reglerfeldern bleiben unter 18 Zeichen.
Kein Satz wird aus Teilen zusammengesetzt, außer Zahl plus Einheit.

| Deutsch | English | Anmerkung |
|---|---|---|
| Einfach, Pro | Simple, Pro | die zwei Modi |
| Blatt | Sheet | nie „page“ oder „canvas“; die Fläche darum: Zeichenfläche, Canvas |
| Ebene, Ebenen | Layer, Layers | |
| Vorlage (Ebene) | Template | das Foto unter der Nachzeichnung |
| Stift | Pen | das Gerät am Halter und die Einstellung der Ebene; nie „brush“ |
| Stifthalter, Stiftwechsel | Pen holder, Pen change | |
| Strich | Stroke | eine Linie von Ansetzen bis Abheben |
| Strichstärke, Zug | Stroke width, Pass | |
| Stiftweg, Leerfahrt | Pen travel, Pen-up move | |
| Schrift | Style | wählbare Schrift; „font“ nur bei Dateien und Lizenzen |
| Schwungvoll, Schreibschrift, Druckschrift | Flowing, Script, Print | Namen der eingebauten Schriften |
| Meine Handschrift | My handwriting | |
| Handschrift erfassen | Capture your handwriting | im Menü kurz: Capture handwriting… |
| Kästchen | Box | Minimum: 31 im Deutschen, 30 im Englischen, dort ohne ß |
| Minimum, Einfach, Detailliert, Textprobe | Minimum, Basic, Detailed, Writing sample | Stufen der Leiter; „Basic“, weil „Simple“ der Modus ist |
| Nur was ich brauche | Only what I need | |
| ergänzt; abgeleitet, eingebaut | filled in; derived, built in | was die Anwendung statt dir liefert |
| Lebendigkeit | Variation | von gleichmäßig, even, bis lebhaft, lively |
| Prüfblatt, Ratespiel | Test sheet, Guessing game | |
| Übernehmen | Apply | |
| Zeichnung nachzeichnen | Trace a drawing | Werkzeug: Trace; Ergebnis: Tracing |
| Empfindlichkeit, Entstören, Glätten, Lücken schließen | Sensitivity, Remove specks, Smooth, Close gaps | |
| Auswahl, Knoten, Radierer, Formen, Pipette | Select, Nodes, Eraser, Shapes, Eyedropper | |
| Einrasten, Hilfslinien, Lineale | Snap, Guides, Rulers | |
| Ausrichten, Spiegeln | Align, Flip | |
| Eigenschaften, Verlauf, Bereiche | Properties, History, Panels | |
| Widerrufen, Wiederholen, Sichern | Undo, Redo, Save | |
| Ausgeben (Einfach), Exportieren (Pro) | Export | Ziel: Export for Bambu Suite |
| Zeichenbereich | Drawing area | was der Stift erreicht |
| Generatoren, Schraffur | Generators, Hatching | |

Vier Seiten liegen auf Englisch vor: `pro-en`, `einfach-start-en`, `einfach-text-en`, `startseite-en`. `node sprachpruefung.mjs` findet, was
dort noch deutsch ist.

## Verboten

- Zweite Akzentfarbe, Violett, Verläufe, Glas, Weichzeichner hinter Flächen, Leuchten
- Raster aus gleichen Karten, Karten in Karten, Streifen am linken Rand, große Zahlen als Blickfang
- Pillenform, Radius über 6, Schatten an festen Bereichen
- Texte in Großbuchstaben, gesperrte Überzeilen, Emojis als Symbole, Werbesprache
- Weiße Schrift auf Grün, Grün für bloße Zierde, Tintenfarben in der Bedienung
- Grau in Grau unter 4,5 : 1, Schrift unter 11 px
- Dialoge für Dinge, die am Ort gehen
- Bewegung, die nichts erklärt: Einblenden beim Scrollen, Schweben, Pulsieren, Federn an Menüs

Ausnahme: Fotos dürfen Licht, Körnung und Verlauf haben. Sie sind Inhalt, keine Oberfläche.
