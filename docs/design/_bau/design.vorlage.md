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
{{THEME}}
```

### Wofür welche Farbe

| Token | Dunkel | Hell | Zweck |
|---|---|---|---|
{{FARBEN}}

Gerechneter Kontrast (Pflicht: Text 4,5, Feldränder und Fokus 3):

| Paar | Dunkel | Hell |
|---|---|---|
{{KONTRAST}}

**Schrift auf Grün ist dunkel, nie weiß.** Weiß auf `#00ae42` kommt nur auf {{WEISS}}. Grün als Schrift oder
Fokusring ist immer `akzent-text`, nie `akzent`.

### Schrift

Source Sans 3 (SIL OFL, eine variable Datei, 29 KB, selbst ausgeliefert). Schmal genug für deutsche Wörter in
288 px breiten Bereichen, auch bei 12 px gut lesbar. Zahlen immer mit `tabular-nums`.

| Token | Größe / Zeile | Wofür |
|---|---|---|
{{SCHRIFT}}

Gewichte: 400 Text, 500 Beschriftung von Feldern und Knöpfen, 600 Titel, Hauptknopf und Aktives. Keine anderen.
Nichts steht komplett in Großbuchstaben. Gruppentitel sind klein, leise und in normaler Schreibung.

**Handschrift auf dem Bildschirm sind immer echte Striche** aus der Engine, nie eine Schreibschrift als Webfont. Das
gilt auch für Schriftauswahl, Vorschaubilder und die Wortmarke (HersheyScript1).

### Abstand, Radius, Schatten

- Raster 4 px, dazu 2, 6 und 10 px innerhalb von Bausteinen. Stufen: {{ABSTAND}} px. Pro: 6 zwischen Feldern, 12 am Bereichsrand.
  Einfach: 18 bis 20 zwischen Gruppen, 24 am Rand.
- Radius: 2 (Reglergriff, Vorschaubild), 4 (Knopf, Feld), 6 (Menü, Dialog, Hinweis). Papier hat 0. Rund sind nur
  Auswahlpunkte und Eckpunkte zum Ziehen.
- Schatten bekommen nur Menü, Dialog und Papier. Feste Bereiche trennt eine 1 px breite Fuge in `rahmen`,
  Gruppen innerhalb eines Bereichs eine Haarlinie in `linie`.

## Feste Maße

| Bereich | px | |
|---|---|---|
| Menüleiste | {{m.menueleiste}} | Wortmarke, Menüs, Dokumentname mittig, Suche, Umschalter, Exportieren |
| Optionsleiste | {{m.optionsleiste}} | erstes Feld so breit wie die Werkzeugleiste |
| Werkzeugleiste | {{m.werkzeugleiste}} | Knopf 32 × 32, Symbol 18; unten der aktive Stift |
| Lineale | {{m.lineal}} | Teilung 5 mm, Zahl alle 20 mm, ausgewählter Abschnitt in `akzent-sanft` |
| Bereiche rechts | {{m.bereiche}} | Kopf 28, Ebenenzeile 31, Fußleiste 32; Breite ziehbar 256 bis 400 |
| Statusleiste | {{m.statusleiste}} | |
| Kopf, einfacher Modus | {{m.kopf-einfach}} | |
| Einstellspalte, einfacher Modus | {{m.spalte-einfach}} | Text schreiben; Nachzeichnen 336, Ausgeben 368 |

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
