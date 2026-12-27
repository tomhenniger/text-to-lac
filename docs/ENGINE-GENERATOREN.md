# Generatoren und 3D

Alles hier ist reines TypeScript ohne DOM und läuft im Worker. Maße in mm, y zeigt nach unten.

## Zeichnen

```ts
import { generate, GENERATORS } from 'src/engine/generators/index.ts';

const d = generate('contours', { w: 180, h: 180, seed: 7 }, { penWidth: 0.4, input: null });
// d.w, d.h, d.groups[].strokes; gleiche Werte ergeben immer dieselbe Zeichnung
```

- `GENERATORS` ist das Verzeichnis für die Oberfläche: Name, Hinweis, Gruppe, Parameter, zwei bis vier Voreinstellungen.
- `generateJob` rechnet dasselbe in Scheiben. `runAsync(job, { signal, onProgress, timeout })` meldet Fortschritt, bricht ab und hält die Zeitgrenze ein.
- Werte werden vor dem Zeichnen geprüft und begrenzt. Über 3 Millionen Punkte endet es mit einem `EngineError`.
- Fehlt eine nötige Datei (`needs`), ist die Zeichnung leer.
- `env.lettering` liefert Beschriftungen in der eigenen Handschrift (`handLettering(font)`), sonst gilt die schlichte Schrift. Die Ebene hat dafür noch kein Feld, `drawLayer` reicht deshalb weder Schrift noch Sprache durch.

Im Browser läuft es über den gemeinsamen Worker:

```ts
const id = await addMesh(file);            // prüft STL, OBJ oder 3MF und legt sie ab
await drawing.run('draw', { layer, paper, preview: true }, { key: layer.id, onProgress });   // beim Drehen
await drawing.run('draw', { layer, paper }, { key: layer.id, onProgress });                 // danach
```

`layerSignature` kennt `preview` nicht: Ein Vorschaubild darf nicht als fertige Zeichnung zwischengespeichert werden. Ein Abbruch beendet den Worker, danach wird das Modell neu eingelesen (0,23 s bei 204.800 Dreiecken).

### Einen Generator hinzufügen

Eine Datei unter `src/engine/generators/`, die ein `Generator`-Objekt ausgibt, und ein Eintrag in `index.ts`. Zufall nur über `mulberry32`/`rngAt` mit dem Parameter `seed`. Die Tests laufen dann von selbst über alle Voreinstellungen und Grenzwerte. `node tools/generatoren.ts` zeichnet die Kontaktbögen neu und gibt die Messwerte aus.

## 3D (`src/engine/model3d/`)

`loadModel(bytes, name, optionen)` liest STL (binär und Text), OBJ und 3MF. Der Inhalt entscheidet über die Art, nicht die Endung. Grenzen: 200 MB, 1,5 Millionen Dreiecke, Koordinaten bis 1 km. `mesh.report` nennt weggefallene Dreiecke, offene und mehrfach belegte Kanten.

- **Drehen:** `orbit(ansicht, dx, dy)` liefert neue `yaw`/`pitch`/`roll`, um die Achsen des Bildschirms.
- **Vorschau:** ab 12.000 Dreiecken ein vergröbertes Netz, ohne Punkte und Schatten.
- **Alte Projekte:** `upgrade` übersetzt `rotX/rotY/rotZ` aus v1. Verglichen mit dem aus v1 übertragenen Werkzeug decken sich die Drahtgitter in 12 Ansichten auf 0,4 mm. An unruhigen Netzen fehlen gegenüber früher kurze Einzelstriche; das ist gewollt.
- **Ansichtenblatt:** Projektionsmethode 1 als Vorgabe, umstellbar auf 3. Maße, Schriftfeld, auf Wunsch ein Schnitt.
  - **Fläche:** `drawLayer` gibt dem Generator als `room` den beschreibbaren Bereich des Papiers mit und liefert die Lage in `Drawing.place`. Diese gilt, nicht `layer.transform`. Der gewählte Maßstab steht in `Drawing.sheet`.
  - **Anordnung (`layout.ts`):** Vorder- und Seitenansicht fluchten waagerecht, Vorder- und Draufsicht senkrecht. Reicht die Breite nicht, steht die Seitenansicht frei, mit Pfeil und „A“. Die Raumansicht darf bis zu fünfmal kleiner sein und nennt dann ihren eigenen Maßstab.
  - **Erkennen (`features.ts`):** Ebenen, Zylinder, Kegel, Kugeln und Verrundungen aus dem Netz, einmal je Modell gerechnet. Radien kommen aus den Eckpunkten, nicht aus den Sehnenmitten. Freie Formen bekommen keinen Radius.
  - **Auswählen (`measures.ts`):** macht daraus Maße mit Ansicht, Rang und fester Kennung; gleiche werden zusammengefasst, Lagen gehen von einer Bezugskante aus.
  - **Eintragen (`annotate.ts`):** sucht für jedes Maß die Lage mit den geringsten Kosten. Zahlen, Maßlinien, Ansichten, Schriftfeld und Rahmen schneiden sich nie; `tests/unit/dims.test.ts` prüft das rechnerisch. ⌀, ↧, ⌵ und ⌴ zeichnet `write` selbst.
  - **Eigene (`own.ts`):** `ownDims` hält je Zeile ein Maß in Modellkoordinaten, höchstens 40. Beim Zeichnen wird es am Netz nachgemessen; findet es seine Stelle nicht mehr, meldet es `lost`. `offDims` nennt ausgeschaltete, `dimPlaces` verschobene Maße.
  - **Ergebnis:** `Drawing.sheet.dims` nennt jedes Maß mit Zustand (`shown`, `off`, `crowded`, `lost`), dazu Striche zum Hervorheben.
- **Verdeckte Linien** werden im Bildraum gegen jede Fläche geschnitten, nicht über ein Tiefenbild.

### Gegenprobe mit Strahlen

`tests/unit/hidden-lines.test.ts` schickt durch jede Probe einen Strahl; der Strahltest teilt keinen Code mit der Zeichnung.

| Modell | Proben | falsch | sichtbare Knicke | fehlen | Punkte der Zeichnung | ohne sichtbare Kante |
|---|---|---|---|---|---|---|
| winkel | 1892 | 0 | 74 | 0 | 480 | 0 |
| ineinander | 1937 | 0 | 14 | 0 | 480 | 0 |
| kugel | 1940 | 0 | 0 | 0 | 480 | 0 |
| hund | 1782 | 1 | 0 | 0 | 480 | 0 |
| kaputt | 1794 | 1 | 0 | 0 | 480 | 0 |

Proben genau an der Grenze zwischen sichtbar und verdeckt (unter 0,1 % der Modellgröße) zählen nicht mit.

### Geschwindigkeit

Im Chromium-Worker, Vase mit 204.800 Dreiecken: Einlesen und Ablegen 0,18 s, erste Vorschau 0,24 s, jede weitere 0,02 s, volle Qualität 0,4 s. Eine STL mit 1.014.250 Dreiecken wird unter Node in 0,8 bis 0,96 s eingelesen.

## Codes

- **QR:** Jede Füllart wird mit 0,2, 0,4 und 0,8 mm gerastert, dann wie ein Telefonfoto verzerrt, unscharf und körnig gemacht und mit `jsqr` gelesen, auch in der kleinsten erlaubten Größe. Klappt es in voller Auflösung nicht, probiert der Test wie eine Kamera-App die halbe und die Drittelauflösung. Dieselben Bilder (36 Stück) hat einmalig Apples Vision gelesen, alle richtig. Unter 1,4 Stiftbreiten je Feld gibt es statt eines unlesbaren Codes eine Meldung mit der Mindestgröße.
- **Spotify:** Einen freien Leser gibt es nicht. Der Test misst die 23 Balkenhöhen in der gerasterten Zeichnung nach. Mit der Spotify-App wurde nicht geprüft.

## Alle Generatoren

| Kennung | Name | Gruppe | Datei | Voreinstellungen | Quelltext |
|---|---|---|---|---|---|
| `shapes` | Formen | Papier | – | Etikett, Stern, Herz, schraffiert, Siegel | `shapes.ts` |
| `qr` | QR-Code | Codes | – | Klassisch, Runde Punkte, Schraffiert, Kacheln | `codes.ts` |
| `spotify` | Spotify-Code | Codes | Spotify-Link | Mit Logo, Nur Balken | `codes.ts` |
| `letter` | Umschläge und Karten | Papier | – | Brief, Postkarte, Grußkarte, Tischkarte | `letter.ts` |
| `paper` | Papier und Raster | Papier | – | Bullet Journal, Notenblatt, Schreibübung, Isometrie | `sheets.ts` |
| `model` | 3D-Modell | 3D | 3D-Modell | Schraffierte Zeichnung, Kupferstich, Technische Zeichnung, Drehfolge | `model.ts` |
| `contours` | Höhenlinien | Natur | – | Wanderkarte, Insel, Sanfte Hügel, Holzmaserung | `contours.ts` |
| `plant` | Pflanzen | Natur | – | Farnwedel, Zweig, Wiesenblumen | `plant.ts` |
| `flow` | Strömungsfeld | Muster | – | Wirbel, Wind, Dünen, Planet | `flow.ts` |
| `ridges` | Gebirgslinien | Muster | – | Pulsar, Bergketten, Seegang | `ridges.ts` |
| `truchet` | Truchet-Kacheln | Muster | – | Wellenringe, Bänder, Geflecht, Truchet 1704 | `truchet.ts` |
| `voronoi` | Voronoi-Zellen | Muster | – | Achatscheiben, Kieselstrand, Facetten, Libellenflügel | `voronoi.ts` |
| `mandala` | Mandala | Muster | – | Klassisch, Lotusblüte, Spitzendecke, Zum Ausmalen | `mandala.ts` |
| `harmonograph` | Harmonograph | Muster | – | Quinte, Falter, Umlaufbahn | `harmonograph.ts` |
| `spiro` | Spirograph | Muster | – | Klassisch, Banknoten-Rosette, Lissajous-Netz, Stern | `patterns.ts` |
| `spacefill` | Raumfüllende Kurve | Muster | – | Hilbert, Endlose Schleife, Drache, Peano | `patterns.ts` |
| `maze` | Labyrinth | Muster | – | Für zwischendurch, Für Ausdauernde, Für Kinder | `patterns.ts` |
| `fxplot` | Funktionsgraph | Papier | – | Sinus, Parabel, Gedämpfte Schwingung, Tangens | `fxplot.ts` |
| `wave` | Klangwelle | Bild und Ton | Audiodatei | Balken, In einem Zug, Hüllkurve | `media.ts` |
| `tsp` | Bild in einem Zug | Bild und Ton | Bild | Fein, Luftig | `media.ts` |
| `pentest` | Stifttest | Papier | – | Ausführlich, Klein | `sheets.ts` |

## Messwerte

Stift 0,4 mm, Reihenfolge der Striche geordnet. Bilder: `docs/design/generatoren/`.

| Generator | Voreinstellung | Blatt in mm | Striche | Tinte in m | Leerweg in m | Rechenzeit in ms |
|---|---|---|---|---|---|---|
| Formen | Etikett | 90 × 50 | 1 | 0,3 | 0,0 | 0 |
| Formen | Stern | 76 × 72 | 1 | 0,3 | 0,0 | 0 |
| Formen | Herz, schraffiert | 70 × 64 | 57 | 2,5 | 0,2 | 1 |
| Formen | Siegel | 70 × 70 | 1 | 0,3 | 0,0 | 0 |
| QR-Code | Klassisch | 60 × 60 | 318 | 7,6 | 0,8 | 4 |
| QR-Code | Runde Punkte | 60 × 60 | 614 | 5,4 | 1,0 | 5 |
| QR-Code | Schraffiert | 60 × 60 | 1179 | 4,7 | 1,2 | 2 |
| QR-Code | Kacheln | 60 × 60 | 614 | 5,0 | 1,0 | 3 |
| Spotify-Code | Mit Logo | 120 × 21 | 278 | 3,0 | 0,3 | 9 |
| Spotify-Code | Nur Balken | 100 × 23 | 161 | 2,4 | 0,3 | 3 |
| Umschläge und Karten | Brief | 220 × 110 | 151 | 0,7 | 0,5 | 1 |
| Umschläge und Karten | Postkarte | 148 × 105 | 231 | 1,2 | 0,7 | 0 |
| Umschläge und Karten | Grußkarte | 148 × 105 | 80 | 1,0 | 0,5 | 2 |
| Umschläge und Karten | Tischkarte | 90 × 50 | 69 | 0,5 | 0,2 | 1 |
| Papier und Raster | Bullet Journal | 148 × 210 | 1189 | 0,4 | 5,6 | 0 |
| Papier und Raster | Notenblatt | 180 × 240 | 80 | 14,4 | 0,2 | 0 |
| Papier und Raster | Schreibübung | 180 × 240 | 1100 | 6,5 | 4,5 | 0 |
| Papier und Raster | Isometrie | 180 × 180 | 109 | 16,0 | 0,4 | 0 |
| Höhenlinien | Wanderkarte | 180 × 180 | 147 | 16,7 | 1,5 | 132 |
| Höhenlinien | Insel | 180 × 180 | 59 | 11,1 | 0,4 | 81 |
| Höhenlinien | Sanfte Hügel | 180 × 180 | 46 | 6,8 | 0,7 | 60 |
| Höhenlinien | Holzmaserung | 180 × 180 | 55 | 9,6 | 0,6 | 92 |
| Pflanzen | Farnwedel | 115 × 200 | 936 | 9,8 | 1,8 | 28 |
| Pflanzen | Zweig | 132 × 200 | 62 | 2,2 | 0,7 | 1 |
| Pflanzen | Wiesenblumen | 192 × 200 | 247 | 4,8 | 1,3 | 5 |
| Strömungsfeld | Wirbel | 180 × 180 | 202 | 17,8 | 1,5 | 30 |
| Strömungsfeld | Wind | 180 × 180 | 206 | 12,1 | 1,3 | 19 |
| Strömungsfeld | Dünen | 180 × 180 | 183 | 14,4 | 1,2 | 18 |
| Strömungsfeld | Planet | 180 × 180 | 238 | 12,8 | 1,7 | 36 |
| Gebirgslinien | Pulsar | 150 × 190 | 227 | 7,9 | 1,2 | 7 |
| Gebirgslinien | Bergketten | 190 × 171 | 175 | 6,7 | 1,2 | 6 |
| Gebirgslinien | Seegang | 190 × 170 | 136 | 11,1 | 1,1 | 6 |
| Truchet-Kacheln | Wellenringe | 180 × 180 | 385 | 11,3 | 2,4 | 8 |
| Truchet-Kacheln | Bänder | 180 × 180 | 120 | 13,6 | 0,9 | 7 |
| Truchet-Kacheln | Geflecht | 180 × 180 | 192 | 11,2 | 1,3 | 5 |
| Truchet-Kacheln | Truchet 1704 | 180 × 180 | 914 | 13,7 | 2,4 | 2 |
| Voronoi-Zellen | Achatscheiben | 180 × 180 | 459 | 16,8 | 2,7 | 11 |
| Voronoi-Zellen | Kieselstrand | 180 × 180 | 260 | 8,5 | 2,8 | 8 |
| Voronoi-Zellen | Facetten | 180 × 180 | 70 | 22,8 | 0,9 | 2 |
| Voronoi-Zellen | Libellenflügel | 180 × 180 | 380 | 7,0 | 2,4 | 13 |
| Mandala | Klassisch | 180 × 180 | 362 | 11,3 | 1,8 | 5 |
| Mandala | Lotusblüte | 180 × 180 | 172 | 5,1 | 1,2 | 14 |
| Mandala | Spitzendecke | 180 × 180 | 499 | 11,9 | 2,3 | 4 |
| Mandala | Zum Ausmalen | 180 × 180 | 162 | 8,0 | 1,0 | 2 |
| Harmonograph | Quinte | 170 × 168 | 1 | 17,2 | 0,0 | 9 |
| Harmonograph | Falter | 170 × 160 | 1 | 14,6 | 0,0 | 9 |
| Harmonograph | Umlaufbahn | 157 × 170 | 1 | 24,5 | 0,0 | 17 |
| Spirograph | Klassisch | 160 × 160 | 1 | 16,2 | 0,0 | 3 |
| Spirograph | Banknoten-Rosette | 160 × 160 | 1 | 23,1 | 0,0 | 4 |
| Spirograph | Lissajous-Netz | 150 × 150 | 1 | 5,6 | 0,0 | 2 |
| Spirograph | Stern | 160 × 160 | 1 | 16,0 | 0,0 | 4 |
| Raumfüllende Kurve | Hilbert | 150 × 150 | 1 | 4,2 | 0,0 | 1 |
| Raumfüllende Kurve | Endlose Schleife | 150 × 150 | 1 | 5,0 | 0,0 | 0 |
| Raumfüllende Kurve | Drache | 170 × 140 | 1 | 4,5 | 0,0 | 3 |
| Raumfüllende Kurve | Peano | 150 × 150 | 1 | 3,8 | 0,0 | 1 |
| Labyrinth | Für zwischendurch | 120 × 120 | 81 | 2,6 | 0,9 | 1 |
| Labyrinth | Für Ausdauernde | 180 × 180 | 390 | 8,5 | 2,9 | 2 |
| Labyrinth | Für Kinder | 150 × 105 | 15 | 1,3 | 0,4 | 0 |
| Funktionsgraph | Sinus | 180 × 45 | 79 | 2,6 | 0,5 | 3 |
| Funktionsgraph | Parabel | 130 × 143 | 65 | 3,7 | 0,5 | 2 |
| Funktionsgraph | Gedämpfte Schwingung | 190 × 48 | 48 | 2,8 | 0,4 | 2 |
| Funktionsgraph | Tangens | 130 × 195 | 58 | 4,3 | 0,7 | 2 |
| Klangwelle | Balken | 180 × 45 | 120 | 2,6 | 0,5 | 1 |
| Klangwelle | In einem Zug | 200 × 60 | 1 | 6,8 | 0,0 | 0 |
| Klangwelle | Hüllkurve | 200 × 50 | 1 | 1,1 | 0,0 | 1 |
| Bild in einem Zug | Fein | 169 × 200 | 1 | 15,7 | 0,0 | 364 |
| Bild in einem Zug | Luftig | 127 × 150 | 1 | 6,0 | 0,0 | 172 |
| Stifttest | Ausführlich | 160 × 129 | 157 | 8,7 | 0,9 | 1 |
| Stifttest | Klein | 100 × 102 | 127 | 4,8 | 0,4 | 0 |
| 3D-Modell | Schraffierte Zeichnung | 154 × 120 | 210 | 3,9 | 0,8 | 369 |
| 3D-Modell | Kupferstich | 154 × 120 | 184 | 3,5 | 0,7 | 208 |
| 3D-Modell | Technische Zeichnung | 277 × 190 | 344 | 5,7 | 1,5 | 57 |
| 3D-Modell | Drehfolge | 277 × 190 | 643 | 9,4 | 2,1 | 225 |
| 3D-Modell | Keine, winkel | 120 × 120 | 16 | 1,3 | 0,2 | 3 |
| 3D-Modell | Keine, vase | 120 × 120 | 14 | 0,8 | 0,2 | 14 |
| 3D-Modell | Keine, hund | 120 × 120 | 69 | 0,9 | 0,4 | 62 |
| 3D-Modell | Keine, laterne | 120 × 120 | 179 | 2,1 | 0,9 | 79 |
| 3D-Modell | Keine, kaputt | 120 × 120 | 92 | 1,0 | 0,4 | 44 |
| 3D-Modell | Schraffur, winkel | 154 × 120 | 210 | 3,9 | 0,8 | 169 |
| 3D-Modell | Schraffur, vase | 125 × 120 | 160 | 4,6 | 0,6 | 259 |
| 3D-Modell | Schraffur, hund | 120 × 120 | 218 | 4,0 | 0,7 | 249 |
| 3D-Modell | Schraffur, laterne | 193 × 144 | 461 | 10,3 | 1,2 | 495 |
| 3D-Modell | Schraffur, kaputt | 120 × 120 | 242 | 4,1 | 0,8 | 229 |
| 3D-Modell | Kreuzschraffur, winkel | 154 × 120 | 236 | 4,5 | 0,8 | 182 |
| 3D-Modell | Kreuzschraffur, vase | 125 × 120 | 186 | 5,0 | 0,7 | 211 |
| 3D-Modell | Kreuzschraffur, hund | 120 × 120 | 264 | 4,5 | 0,7 | 201 |
| 3D-Modell | Kreuzschraffur, laterne | 193 × 144 | 553 | 11,2 | 1,5 | 483 |
| 3D-Modell | Kreuzschraffur, kaputt | 120 × 120 | 290 | 4,6 | 0,8 | 214 |
| 3D-Modell | Entlang der Oberfläche, winkel | 154 × 120 | 179 | 3,9 | 0,7 | 215 |
| 3D-Modell | Entlang der Oberfläche, vase | 125 × 120 | 197 | 4,2 | 0,8 | 352 |
| 3D-Modell | Entlang der Oberfläche, hund | 120 × 120 | 289 | 3,8 | 0,8 | 292 |
| 3D-Modell | Entlang der Oberfläche, laterne | 193 × 144 | 545 | 9,6 | 1,6 | 651 |
| 3D-Modell | Entlang der Oberfläche, kaputt | 120 × 120 | 316 | 3,9 | 0,8 | 268 |
| 3D-Modell | Punkte, winkel | 154 × 120 | 9049 | 2,3 | 7,0 | 241 |
| 3D-Modell | Punkte, vase | 125 × 120 | 9049 | 2,3 | 7,7 | 300 |
| 3D-Modell | Punkte, hund | 120 × 120 | 9121 | 2,3 | 6,5 | 231 |
| 3D-Modell | Punkte, laterne | 193 × 144 | 9259 | 5,8 | 10,2 | 500 |
| 3D-Modell | Punkte, kaputt | 120 × 120 | 9144 | 2,4 | 6,5 | 232 |

## Schwächen

- „Punkte“ bei 3D braucht rund 9.000 Stifthübe je Bild.
- „Entlang der Oberfläche“ zeigt an Schattengrenzen sichtbare Tonsprünge.
- Maße auf dem Ansichtenblatt: Gewinde, Toleranzen und Oberflächen stehen nicht im Netz und fehlen deshalb. Auf A6 finden bei vielen Maßen nicht alle Platz.
- „Bild in einem Zug“ zeigt Umrisse, keine Gesichtszüge.

## Quellen der Testdaten

- `tests/fixtures/winkel.3mf`: selbst konstruiert. Vase, Hund, Lochkugel und die kaputten Netze rechnet `tests/support/models.ts`.
- `tests/fixtures/perle.pgm`: Ausschnitt aus Vermeer, „Das Mädchen mit dem Perlenohrgehänge“, gemeinfrei, über Wikimedia Commons.
