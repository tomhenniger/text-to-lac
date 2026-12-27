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
  --shadow-menue: 0 0 0 1px #a3aaa6, 0 10px 28px rgb(20 30 25 / .20);
  --shadow-dialog: 0 0 0 1px #a3aaa6, 0 24px 64px rgb(20 30 25 / .28);
  --shadow-blatt: 0 1px 2px rgb(20 30 25 / .25), 0 8px 24px rgb(20 30 25 / .18);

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
  --dauer-kurz: 120ms;
  --dauer-mittel: 200ms;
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
  --shadow-menue: 0 0 0 1px #111312, 0 10px 28px rgb(0 0 0 / .45);
  --shadow-dialog: 0 0 0 1px #111312, 0 24px 64px rgb(0 0 0 / .55);
  --shadow-blatt: 0 1px 2px rgb(0 0 0 / .5), 0 8px 24px rgb(0 0 0 / .38);
}
```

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
- Schatten bekommen nur Menü, Dialog und Papier. Feste Bereiche trennt eine 1 px breite Fuge in `rahmen`,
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
| Einstellspalte, einfacher Modus | 392 | Text schreiben; Nachzeichnen 336, Ausgeben 368 |

**Bedienhöhen.** Pro 26, Einfach 36 und 44. Bei `pointer: coarse` ist jedes Ziel mindestens 44 × 44; nur Griffe auf dem
Blatt bleiben 8 × 8 und bekommen 44 als unsichtbare Trefferfläche. Im Pro-Modus heißt das am iPad: Menüleiste 52, Optionsleiste 48,
Werkzeugleiste 52 mit Knöpfen von 44, Ebenenzeile 44, Statusleiste 44. Stifte und Verlauf sind dort bis auf ihre Reiter
zugeklappt, Eigenschaften scrollen in sich.

**Breiten.** Ab 1240 alles wie gezeichnet. 768 bis 1239: Dokumentname und Ausrichten-Ziel entfallen, Eigenschaften
scrollen in sich, unter 1000 klappen die Bereiche zu einer Symbolspalte (44) zusammen, die über das Blatt aufgeht.
Unter 768 gibt es nur Startseite, Papierfotos und einfachen Modus: Vorschau oben, Einstellungen darunter,
Hauptknopf fest am unteren Rand.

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
| Zeile in Liste | | `schwebe` | ausgewählt: `akzent-sanft`, Schrift `schrift` | |
| Menüzeile | 26 hoch, Kürzel rechts in `leise` | `akzent`, alles `auf-akzent` | | `aus`, nicht wählbar |

**Verhalten**

- *Reglerfeld:* Die ganze Zeile ist die Schiene. Klick springt, Ziehen auf der Zahl ändert relativ, Doppelklick oder
  Enter öffnet die Eingabe. Pfeile ein Schritt, mit Umschalt zehn. Steht der Griff unter der Beschriftung, wird er
  ausgeblendet.
- *Ebenen:* Ziehen zeigt eine 2 px breite Einfügestelle in `akzent`, die gezogene Zeile schwebt. Tastatur: Leertaste greift,
  Pfeile verschieben, Esc bricht ab. Die Zeile enthält eigene Knöpfe, also als `treegrid` auszeichnen, nicht als `listbox`.
  Augen sind immer sichtbar, Schlösser nur bei gesperrten, ausgewählten oder überfahrenen Zeilen.
- *Auswahl auf dem Blatt:* Rahmen 1,5 px `akzent`, acht Griffe 8 × 8 in `papier` mit grünem Rand, Drehen außerhalb der Ecken.
  Griffe skalieren nicht mit dem Zoom.
- *Befehlssuche:* 560 breit, 132 von oben, ohne Abdunklung. Gruppen, erster Treffer vorgewählt, Bereich und Kürzel
  rechts. Findet Befehle, Einstellungen und Ebenen.
- *Vorher/Nachher:* Trennlinie 2 px `akzent`, Griff 28 × 44, Pfeiltasten in Schritten von 2 %.
- *Zeitleiste:* ein Abschnitt je Stift in Tintenfarbe mit hellem Rand, Lücke für den Stiftwechsel, Abspielkopf in `schrift`.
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

- 120 ms für Farbe, 200 ms für Aufklappen und Verschieben, Kurve `--ease-ruhig`. Bewegt werden nur `transform` und
  `opacity`, nie Breite oder Höhe.
- Menüs und Befehlssuche erscheinen sofort. Was man hundertmal am Tag öffnet, wartet nicht.
- Die eine große Bewegung ist der Stift: Startseite, Simulation, Probetext. Er fährt gleichmäßig, hebt zwischen Strichen ab
  und schreibt nur, was sich geändert hat. Rückstand holt er in höchstens 3,5 s auf.
- `prefers-reduced-motion`: Text steht sofort fertig da, Übergänge entfallen, die Simulation startet nie von selbst.

## Sprache

Du-Anrede, kurze Sätze, echte Umlaute, „…“ mit schmalem Abstand davor. Knöpfe sagen, was passiert: „Vorlage drucken“,
nicht „Weiter“. Im einfachen Modus „Linien“ statt „Vektorisierung“, „Kleine Flecken weglassen“ statt „Entstören“.
Zahlen deutsch mit Komma und Einheit, Dauer gerundet mit „etwa“.

## Verboten

- Zweite Akzentfarbe, Violett, Verläufe, Glas, Weichzeichner hinter Flächen, Leuchten
- Raster aus gleichen Karten, Karten in Karten, Streifen am linken Rand, große Zahlen als Blickfang
- Pillenform, Radius über 6, Schatten an festen Bereichen
- Texte in Großbuchstaben, gesperrte Überzeilen, Emojis als Symbole, Werbesprache
- Weiße Schrift auf Grün, Grün für bloße Zierde, Tintenfarben in der Bedienung
- Grau in Grau unter 4,5 : 1, Schrift unter 11 px
- Dialoge für Dinge, die am Ort gehen

Ausnahme: Fotos dürfen Licht, Körnung und Verlauf haben. Sie sind Inhalt, keine Oberfläche.
