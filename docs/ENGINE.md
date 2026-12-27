# Engine, Ablage und Worker

Was die Oberfläche benutzt, mit je einem Beispiel. Typen: `src/engine/types.ts`. Die Beispiele sind
Ausschnitte; `await` steht für den Aufruf in einer asynchronen Funktion.

**Regeln**

- Alles Schwere geht über den Worker (`drawing`, `tasks`), nie direkt aus `src/engine` in der Oberfläche.
  Leicht und direkt nutzbar sind `edit`, `papers`, `params`, `font/build`, `text/*`, `pens`, `place`, `occasions`,
  `calibration`, `plot/document` (`placeLayers`, `layerSignature`), `plot/timeline`, `output/guard`, `output/tools`, `output/picture` (`toSvg`).
- Fehler sind `EngineError` mit `code` und fertigem Text `label.de` / `label.en`. Zeig `label` an. Ein Abbruch
  ist ein `DOMException` namens `AbortError` und kein Fehler.
- Längen in mm auf dem Blatt (oben links), Glyphen in Font-Einheiten mit y nach oben. `.lac` und Prüfung rechnen
  auf der 300 × 300-Matte; `placeLayers` rechnet um.
- Generatoren, Foto-Stile, Nachzeichnen und SVG beschreiben ihre Regler selbst (`Param[]`).

## Start

```ts
import { keepData, start } from './store/start.ts';

const { taken, skipped } = await start(); // v1 übernehmen, letztes Projekt öffnen; `skipped`: blieb nach einem Absturz zu
if (taken?.failed.length) console.warn(taken.failed);
await keepData();                     // erst nach der ersten eigenen Arbeit: Browser um dauerhafte Ablage bitten
```

`countVisit('/app/')` ist in beiden Einstiegen schon eingebaut, `guard.ts` ebenso.

## Dokument und Verlauf

```ts
import { edit, editLayer, flush, openDoc, redo, select, undo, useEditor } from './store/editor.ts';
import { newDoc, newPaper, PAPERS } from './engine/papers.ts';
import { newId } from './store/ids.ts';

const { doc, selection, past, future, saving, saveError } = useEditor.getState();   // in React: useEditor((s) => s.doc)
const label = { de: 'Papier geändert', en: 'Changed paper' };              // steht im Verlauf, in beiden Sprachen
edit(label, (d) => ({ ...d, paper: { ...d.paper, ruling: 'lined' } }));
editLayer(selection[0]!, { de: 'Größe geändert', en: 'Changed size' }, (l) => (l.type === 'text' ? { ...l, size: 12 } : l), 'size');
undo(); redo(); select([]);
await openDoc(newDoc(newId(), 'Karte', newPaper(PAPERS[0]!.id)));   // speichert das bisherige vorher
await flush();
```

`edit` ist der einzige Weg, das Dokument zu ändern. Gleiches `merge` (viertes Argument) kurz hintereinander wird
ein Schritt im Verlauf; zwischen `holdStep(true)` und `holdStep(false)` auch nach einer Pause. Gespeichert wird von selbst; `saving` und `saveError` gehören in die Statusleiste.

## Bibliothek und Dateien

```ts
import { addAsset, addOutlineFont, changeFont, deleteDoc, exportAll, exportProject, importFile, loadDoc, useLibrary } from './store/library.ts';
import { fileName, fontFile } from './store/files.ts';
import { addImage, addMesh, addAudio, addSpotifyCode, readSvgFile } from './store/imports.ts';

const { fonts, docs } = useLibrary.getState();
const bundle = await importFile(file);              // .handschrift, .handschrift.json, Sicherung, auch aus v1
if (bundle.docs[0]) await openDoc(bundle.docs[0]);
const blob = await exportProject(doc);              // speichern als fileName(doc.name, 'handschrift')
const imageId = await addImage(file);               // Kennung für Nachzeichnen, Foto-Stil, Unterlage
const fontId = await addOutlineFont(file);          // TTF/OTF → „ttf:…“
```

Vor `addSpotifyCode` muss dastehen, dass Spotify den Link erfährt, und es darf nur auf Klick laufen.
`dropUnusedAssets([doc])` räumt Dateien ohne Projekt weg, etwa beim Start.

## Worker

```ts
import { drawing, tasks } from './workers/client.ts';

const stop = new AbortController();
const drawn = await drawing.run('draw', { layer, paper: doc.paper }, { key: layer.id, signal: stop.signal });
const corners = await tasks.run('detectSheet', { imageId }, { onProgress: (done) => console.log(done) });
```

`drawing` antwortet schnell und zeichnet Ebenen, `tasks` macht Langes, damit ein Scan die Vorschau nicht aufhält.
Ein neuer Auftrag mit gleichem `key` verdrängt den wartenden. Abbruch und Zeitgrenze beenden den Worker, der
nächste Auftrag startet ihn neu.

| Auftrag | Eingabe | Ergebnis |
|---|---|---|
| `draw` | Ebene, Papier | Striche je Stift, `missing` (fehlende Zeichen), `unavailable` (Schrift, Bild oder Datei fehlt), bei Text mit Rahmen `frame` (Größe, `overflow`, `cut`) |
| `scan` | Foto einer Vorlage | `ScannedPage` |
| `detectSheet` | Bild | vier Ecken (0..1) oder `null` |
| `plate` | Foto der Platte, auf Wunsch Ecken und Rückseite | `PlateReading`: Lage, Blätter, Plätze, offene Fragen |
| `plateSheet`, `turnSheet` | nachgezogene Blattecken, Vierteldrehung | `PlateSheet`, neu gelesen |
| `plateImage` | Bild, `lens` | Platte entzerrt als PNG für die Unterlage |
| `looseSheet` | Foto nur vom Blatt, Ecken, Papier | `lens` und Blatt mit Plätzen, Lage aus dem Papier |
| `palette` | Bild, Anzahl | Hex-Farben für `ImageStyleLayer.palette` |
| `preview` | Bild, längste Kante | verkleinertes RGBA, richtig gedreht |
| `route` | Gruppen | nach Stift sortiert, das Messer zuletzt, mit kurzen Leerfahrten |
| `lac` | Gruppen, `offset` des Druckers | Bytes |
| `png` | Gruppen | Bytes |
| `template` | `SheetRequest` | PDF |
| `checkMesh` | STL, OBJ oder 3MF, Dateiname | Dreiecke und Schäden im Netz |

## Zeichnen und ausgeben

```ts
import { layerSignature, placeLayers } from './engine/plot/document.ts';
import { timeline } from './engine/plot/timeline.ts';
import { clipToMachine, findViolations, shiftIntoMachine } from './engine/output/guard.ts';
import { toSvg } from './engine/output/picture.ts';
import { toolSteps } from './engine/output/tools.ts';
import { printerOffset } from './store/printers.ts';

const drawings = new Map([[layer.id, drawn]]);      // zwischenspeichern unter layerSignature(layer, doc.paper)
const placed = placeLayers(doc, drawings);          // sichtbare Ebenen, Lage, Kurvenauflösung, Matte
const offset = printerOffset();                      // eingemessener Versatz, gilt für alle vier Aufrufe
const problems = findViolations(placed, offset);    // zum Markieren: layerId, Striche, mögliche Verschiebung
const safe = problems.length ? (shiftIntoMachine(placed, offset) ?? clipToMachine(placed, offset)) : placed;   // nur auf Wunsch
const groups = await tasks.run('route', { groups: safe });
const plan = timeline(groups);                      // duration, lifts, penChanges
const pen = plan.at(12.5);                          // Simulation: Ort, Stift unten, Gruppe, Strich, Punkt
const steps = toolSteps(groups);                    // Stifte in der Reihenfolge, in der man sie einsetzt
const lac = await tasks.run('lac', { groups, offset });     // wirft ExportBlockedError (violations), wenn etwas übersteht
const each = await Promise.all(steps.map((s) => tasks.run('lac', { groups: s.groups, offset })));   // eine Datei je Stift
const svg = toSvg(groups);                          // echte Breiten und Farben, ohne Versatz
```

`toolSteps` gehört vor den Export: `label`, `length` und zwei Hinweise. `exact: false` heißt, dass die Suite nur die
nächstliegende Vorlage kennt. `sameInSuite` heißt, dass ein früherer Stift dieselbe Vorlage und Farbe hat; die Suite hält
beide für einen und fragt nicht nach dem Wechsel. Dann eine Datei je Stift anbieten. `title` taugt für Dateinamen, sobald er
durch `fileName` gegangen ist.

`layerSignature` ändert sich nur, wenn die Ebene neu gezeichnet werden muss; Verschieben und Stiftfarbe gehören nicht
dazu, Drehen, Maßstab und Stiftbreite nur, wenn Strichstärke, Zweitstrich, Rahmen oder `matchPen` davon abhängen. Ändert sich eine
eigene Schrift, musst du die Zeichnungen ihrer Textebenen selbst verwerfen.
Die Dauer ist reine Fahrzeit ohne Aufwärmen und Stiftwechsel.

## Text und Schriften

```ts
import { newTextLayer } from './engine/text/defaults.ts';
import { layoutText } from './engine/text/layout.ts';
import { BUILTIN_FONTS, DEFAULT_FONT_ID } from './engine/font/builtin.ts';
import { loadFont } from './store/fonts.ts';

const face = await loadFont(DEFAULT_FONT_ID);       // eigene, eingebaute oder TTF; null = gibt es nicht
const content = newTextLayer('Hallo', face!, { size: 8, width: 120 });   // Vorgaben aus dem Stilprofil
const layout = layoutText(content, face!);          // Kästen je Zeichen zum Antippen, Zeilen, fehlende Zeichen
```

Zeichen verschieben oder die Variante wechseln: Eintrag in `glyphOverrides` mit `index` und `char` aus
`layout.glyphs`. Ganze Zeilen: `lineOffsets`.

## Stifte

```ts
import { inkOf, PEN_PRESETS, penFrom, penLabel, usedPens } from './engine/pens.ts';
import { markPen, changeText, charIndex, wordAt } from './engine/text/marks.ts';
import { addPen, copyInk, pasteInk, pickInk, replaceEverywhere, setPen, useInk } from './store/pens.ts';

const marker = penFrom(PEN_PRESETS.find((p) => p.id === 'Marker 1.0mm')!, '#F54336');   // Vorlage der Suite
const label: Label = { de: 'Stift', en: 'Pen' };     // Name des Schritts im Verlauf
const mine: Pen = { color: '#123456', width: 0.8, name: 'Lieblingsstift' };             // eigener Stift
addPen(mine, label);                                 // im Projekt; Auswahl = PEN_PRESETS + doc.pens
setPen(selection, marker, label);                    // null statt der Liste = alle Ebenen
copyInk(a); pasteInk([b, c], label);                 // samt Strichstärke, Zweitstrich und Automatik
pickInk(a, [b], label);                              // null = auf alle
replaceEverywhere(marker, mine, label);              // Ebenen, Textstellen, Automatik, Zweitstriche
editLayer(b, label, (l) => ({ ...l, lineWidth: 1.6, second: { kind: 'shadow', pen: mine, dx: 0.8, dy: 0.6, distance: 0 } }));
```

Jeder Aufruf ist ein Schritt im Verlauf; seinen Namen gibt die Oberfläche in beiden Sprachen mit. Gesperrte Ebenen
bleiben, wie sie sind. `lineWidth`, `dx`, `dy` und `distance` sind mm auf dem Papier, egal wie groß die Ebene ist. „Überall
ersetzen“ trifft keine einzeln eingefärbten Pfade und keine Foto-Paletten; die tragen nur eine Farbe, keinen Stift.

Braucht eine Strichstärke zu viele Züge, wirft `draw` einen Fehler `too-many-passes` mit fertigem Text.
Projekte ohne Stiftangaben zeichnen wie bisher; ihr `.lac` trägt jetzt zusätzlich die nächstliegende Vorlage und bei
mehreren Farben deren Reihenfolge.

**Im Text.** Stellen zählen in Zeichen, nicht in UTF-16; `charIndex(text, input.selectionStart)` rechnet um.

```ts
editLayer(id, 'Stift im Text', (l) => (l.type === 'text' ? markPen(l, from, to, marker) : l));   // null nimmt ihn zurück
editLayer(id, 'Text', (l) => (l.type === 'text' ? changeText(l, input.value, input.selectionStart ?? undefined) : l), 'text');
editLayer(id, 'Automatik', (l) => (l.type === 'text' ? { ...l, pens: { marks: l.pens?.marks ?? [], auto: { by: 'word', order: 'cycle', pens: [marker, mine] } } } : l));
```

Text immer über `changeText` ändern, nie direkt über `text`: Nur so bleiben Stellen und verschobene Buchstaben an ihren
Wörtern. Markiertes geht der Automatik vor. „sch“ wird nur dort in Einzelbuchstaben zerlegt, wo eine Stelle mitten
hindurchgeht.

`matchPen` (neu an, in alten Projekten aus) leitet den Abstand von Schraffuren und Flächen aus der Stiftbreite ab.
`isVisible` blendet den eigenen Abstand dann aus.

## Platzieren

```ts
import { alignShift, frameText, layerBox, pageText, placePaper, pointText, snap, snapLines, writableArea } from './engine/place.ts';
import { fillOccasion, letterDate, OCCASIONS, occasionPaper, reachableFields } from './engine/occasions.ts';
import { layoutLayer } from './engine/plot/document.ts';

const page = pageText('Liebe Oma, …', face, doc.paper, offset);        // Blatt wählen, lostippen: Rahmen in den Rändern
const note = pointText('Hallo', face, doc.paper, [40, 80], offset);    // Klick; der Text läuft bis zum rechten Rand
const box = frameText('Alles Gute', face, doc.paper, { minX: 20, minY: 60, maxX: 120, maxY: 90 }, true);   // eingepasst
// Alle drei liefern { content, transform } für eine neue Ebene.
const { glyphs, lines } = layoutLayer(layer, face, doc.paper);         // Satz wie gezeichnet, zum Antippen und Markieren

const area = writableArea(doc.paper, offset);                          // Ränder und was der Stift erreicht
const [dx, dy] = alignShift(layerBox(layer.transform, drawn)!, area, { h: 'center', v: 'start' });   // neun Felder
const hit = snap(moved, snapLines(doc.paper, others), 1.5, baseline);  // Verschiebung und getroffene Linien; `from` sagt, welche

const letter = OCCASIONS.find((o) => o.id === 'letter-din')!;
const paper = occasionPaper(letter);
const parts = fillOccasion(letter, { to: 'Erika Mustermann\n…', date: letterDate(new Date(), 'de') }, face, paper);
```

- **Rahmen** (`TextLayer.frame`): Ursprung ist die linke obere Ecke, Breite ist `width`. Mit `fit` zählt `size` nicht; die
  gesetzte Größe steht in `drawn.frame.size`. Unter 2 mm Versalhöhe (oder der vierfachen Strichbreite) wird nicht verkleinert.
  Passt der Text dann nicht, fehlen ganze Zeilen: `overflow` ist wahr und `cut` zählt die weggelassenen Zeichen.
  Das muss sichtbar gemeldet werden. `keepLines` macht die Schrift lieber kleiner, als geschriebene Zeilen umzubrechen.
- **Anlässe** nennen `label` und `sample` in beiden Sprachen, dazu `folds` für Falzlinien und `region`, um die ortsüblichen
  zuerst zu zeigen. `reachableFields` sagt, welche Plätze der Stift erreicht; bei Etikettenbögen fehlen oben welche.
- **Anlegeecke**: `placePaper(paper, { h: 'start', v: 'end' })` legt das Blatt an eine von neun Stellen der Matte.

## Lage einmessen

```ts
import { calibrationSheet, crossAt, measuredOffset } from './engine/calibration.ts';
import { activePrinter, choosePrinter, printerOffset, putPrinter, usePrinters } from './store/printers.ts';

const sheet = await tasks.run('lac', { groups: calibrationSheet(paper, pen), offset: printerOffset() });
const [x, y] = crossAt(paper);                       // Soll: Abstand der Kreuzmitte zur linken und oberen Blattkante
const next = measuredOffset(paper, { left: 42, top: 59 }, printerOffset());
await putPrinter({ ...activePrinter(), offset: next, measuredAt: now() });
```

Neuer Versatz = bisheriger + Soll − gemessen, positiv nach rechts und unten. Soll (40, 60), gemessen (42, 59), bisher
(0, 0): Das Kreuz sitzt 2 mm zu weit rechts und 1 mm zu hoch, der Versatz wird (−2, +1). Über 20 mm wirft
`measuredOffset` einen Fehler. Der Versatz gilt für alle Projekte an diesem Drucker, steht nicht im Dokument und nicht in der
Gesamtsicherung. Er wirkt nur in `.lac` und in der Sperre, nicht in Vorschau, SVG und PNG.

## Handschrift erfassen

```ts
import { captureGlyph, coverage, dropGlyph, mergeScan, newFont, openTasks, putGlyph, applyStyle } from './engine/font/build.ts';
import { addFont } from './store/library.ts';
import { now } from './store/ids.ts';

let font = newFont(newId(), 'Meine Schrift', 'basic', now());

// Bildschirm: offene Kästchen abarbeiten, Striche in Pixeln
const next = openTasks(font, 'basic', 'de', false)[0]!;
const glyph = captureGlyph({ strokes, baseline: 220, cap: 140, smoothing: 0.3 }, newId(), next.position);
if (glyph) font = putGlyph(font, next.key, glyph, now());

// Papier: Vorlage nur mit dem, was noch fehlt, dann Fotos einlesen
const pdf = await tasks.run('template', { extent: 'basic', lang: 'de', format: 'A4', positions: false, have: coverage(font) });
const page = await tasks.run('scan', { file });     // Fehler je Seite als Text, z. B. „Ecke unten rechts fehlt“
const merged = mergeScan(font, [page], now());      // misst das Stilprofil gleich mit
await addFont(merged.font);
```

`page.cells` trägt für die Prüfansicht je Kästchen `snippet` (Bild, 8 px je mm), `strokes` (mm, passend darüber),
`confidence` und `issues` (`empty`, `faint`, `spills`, `size`, `position`, `messy`). Sätze vom Bildschirm gehen
als `applyStyle(font, [{ text, strokes }], now())` in das Profil, Striche in Font-Einheiten. Eine schon
gespeicherte Schrift änderst du mit `changeFont(id, (f) => …)`.

Die Textprobe (bekannter Text, zugeordnete Striche) steht in `ENGINE-TEXTPROBE.md`, das Prüfblatt samt Auswertung in
`ENGINE-PRUEFBLATT.md`.
Eine kurze Schreibprobe mit einer halbfertigen Schrift, samt Kennzeichnung des Ergänzten, liefert der Auftrag `trial` (`font/trial.ts`).

### Minimum zuerst

```ts
import { nextStep } from './engine/font/next.ts';
import { textTasks } from './engine/font/build.ts';
import { supplements } from './engine/font/supplement.ts';
import { isPrintable } from './engine/template/charset.ts';

const starter = openTasks(font, 'minimum', 'de', false);   // 31 Kästchen, englisch 30; danach ist die Schrift benutzbar
const step = nextStep(font, 'de', 'Liebe Grüße');   // { kind, tasks, seconds, label, duration } oder null: nichts lohnt mehr
const face = (await loadFont(font.id))!;            // eigene Schrift, Lücken schon ergänzt
const added = supplements(face);                    // [{ key: 'ä', source: 'derived' }, { key: '7', source: 'borrowed' }]

const mine = textTasks(font, 'Liebe Grüße');        // „Nur was ich brauche“: Zeichen und Verbindungen dieses Textes
const sheet = await tasks.run('template', { extent: 'text', text: 'Liebe Grüße', lang: 'de', format: 'A4', positions: false });
```

- Stufen: `minimum`, `basic` (Einfach), `detailed`, dazu `text`. Die Vorlage `basic` ist eine Seite: oben das
  Minimum, dann eine Trennlinie. Leere Kästchen sind kein Fehler, `mergeScan` übergeht sie.
- `derived` heißt aus eigenen Zeichen gebaut (ä aus a und Punkten, S aus s), `borrowed` aus der ähnlichsten eingebauten
  Schrift, an Höhe und Neigung angepasst. Beides gibt es nur beim Setzen, nie in der gespeicherten Schrift oder in
  `coverage`. Zeig es in der Übersicht als „ergänzt“ / “filled in”; wer das Zeichen schreibt, ersetzt es.
- Zeichen, die `isPrintable` nicht kennt, kommen nicht auf die Papiervorlage, am Bildschirm gehen sie.

## Platte fotografieren

```ts
import { paperFrom, PLATE_QUESTIONS, placeOn, plateUnderlay, SHEET_DOUBTS, sheetCorners } from './engine/plate/index.ts';

const imageId = await addImage(file);
let r = await tasks.run('plate', { imageId });
if (r.ask.length) r = await tasks.run('plate', { imageId, corners, turn });   // Fragen: PLATE_QUESTIONS[r.ask[0]!]
const sheet = r.sheets[0]!;                         // größtes zuerst; SHEET_DOUBTS[…] für sheet.doubts anzeigen
const png = await tasks.run('plateImage', { imageId, lens: r.lens! });
const underId = await addImage(new File([png], 'platte.png'));
edit({ de: 'Foto der Platte', en: 'Plate photo' }, (d) => {
  const paper = paperFrom(sheet, d.paper);          // Größe, Lage, Drehung und Liniatur des Blatts
  return { ...d, paper, underlay: plateUnderlay(underId, paper) };
});
const place = sheet.places[0]!;                     // angetippt: { kind: 'line' | 'box', x, y, w, h, baseline }
const transform = placeOn(sheet.pose, [place.x, place.baseline ?? place.y], doc.paper);
```

- `ask` leer heißt: Raster und Umriss bestätigen einander. Sonst erst fragen, dann vertrauen. `corners`: vier Punkte
  ziehen, Start `r.corners`. `turn`: Bildkante antippen, an der hinten liegt (0 oben, 1 rechts, 2 unten, 3 links).
  `mat` bleibt auch nach Handarbeit stehen, wenn kein Raster zu sehen ist: Lage nur ungefähr.
- `sheet.error` ist die geschätzte Abweichung in mm und gehört neben das Blatt. Mit Vorbehalt `outline` ist sie keine
  Schätzung: Der Rand wurde nicht gefunden, zeig statt der Zahl den Vorbehalt und biete die Ecken an. Blattecken nachziehen: Start
  `sheetCorners(lens, sheet)`, Ergebnis an `plateSheet`; auf dem Kopf oder quer: `turnSheet` mit 1, 2 oder 3.
- Keine Blätter gefunden (`sheets: []`) ist kein Fehler. Sehr dunkles Papier im Schatten kann fehlen: Ecken anbieten.
- Nur das Blatt im Bild: Ecken aus `detectSheet`, dann `looseSheet` mit dem gewählten Papier. Die Lage bleibt die des
  Papiers (Anlegeecke). Die erste Ecke muss die obere linke des Blatts sein; steht es im Foto auf dem Kopf, die Ecken
  um zwei weiterzählen und neu lesen. `turnSheet` ist hier falsch, es würde die Lage ändern.
- `Paper.rotation` dreht das Blatt im Uhrzeigersinn um seine obere linke Ecke `matX`/`matY`; `placeLayers` rechnet es ein.
  Die Vorschau der Matte muss es ebenso drehen (`sheetToMat` aus `geometry.ts`). `shift` aus `findViolations` gilt auf der Matte:
  Vor dem Verschieben einer Ebene zurückdrehen.
- Blatt mit durchgehender Liniatur: `ruling` ist gesetzt und `places` leer, der Text folgt den Linien des Papiers.
- Genauigkeit und Grenzen: `PRUEFSTAND-PLATTE.md`.

## Nachzeichnen, Foto, SVG, Generatoren

```ts
import { GENERATORS } from './engine/generators/index.ts';
import { defaults, isVisible } from './engine/params.ts';
import { SVG_PARAMS } from './engine/svg/index.ts';
import { TRACE_PARAMS } from './engine/trace/auto.ts';
import { PHOTO_STYLES } from './engine/trace/styles.ts';

const trace: TraceLayer = { type: 'trace', imageId, width: 180, corners, params: defaults(TRACE_PARAMS) };
const photo: ImageStyleLayer = { type: 'image', imageId, width: 120, style: 'hatch', params: defaults(PHOTO_STYLES[0]!.params), palette: [], fontId: null };
const vector: SvgLayer = { type: 'svg', source: await readSvgFile(file), width: 80, params: defaults(SVG_PARAMS) };
const maze: GeneratorLayer = { type: 'generator', generator: 'maze', params: defaults(GENERATORS.find((g) => g.id === 'maze')!.params), assetId: null };
const controls = TRACE_PARAMS.filter((p) => isVisible(p, trace.params));
```

`GENERATORS[…].needs` sagt, ob ein Generator eine Datei braucht (`mesh`, `audio`, `image`, `code`) und welche
Endungen passen. Das 3D-Modell dreht man mit `orbit(view, dx, dy)` aus `model3d/camera.ts`; `preview: true` am Auftrag `draw`
zeichnet solange grob. Mehr in `ENGINE-GENERATOREN.md`.

`GeneratorLayer.fontId` setzt Maße, Anschriften und andere Beschriftungen in einer Handschrift. `startValues` gibt die Werte einer
neuen Zeichnung, auch die Sprache fester Wörter (Wert `lang` des 3D-Modells). `gaps` in `TRACE_PARAMS` verbindet Linien, deren Enden höchstens so weit auseinander liegen. `mirrored`
spiegelt jede Ebene an ihrer senkrechten Mitte; waagerecht gespiegelt heißt zusätzlich um 180° gedreht.

## Von Hand bearbeiten

```ts
import { erase, hitStroke, itemStroke, joinStrokes, smoothStroke, strokesIn, toBezier } from './engine/edit.ts';

const lines = strokes;                              // Punkte im Maß der Ebene
const hit = hitStroke(lines, [40, 60], 1.5);        // Nummer des Strichs oder null
const rest = erase(lines, [[10, 10], [20, 10]], 2); // Radierer mit 2 mm Radius
const soft = smoothStroke(lines[0]!, 0.5);
const curve = toBezier(lines[0]!, null);            // PathItem mit Ankern
```

Eine nachgezeichnete Ebene wird bearbeitbar, indem du ihre Zeichnung als `path`-Ebene ablegst.

## Worauf Abschnitt 2 achten muss

- **CSP und Trusted Types gelten nur im Build.** Prüf neue Bausteine mit `pnpm e2e`, nicht nur im
  Entwicklungsserver. Bausteine, die HTML oder `<style>` über `dangerouslySetInnerHTML` einsetzen (einige von
  Radix und shadcn), scheitern dort.
- Ein neues Netzziel braucht einen Eintrag in `connect-src` (`vite.csp.ts`), ein neuer Generator nur einen in
  `GENERATORS`.
- Dateien für Browser-Tests baut `tests/harness`; `tests/e2e/fixtures.ts` lässt jeden Test an Konsolenfehlern,
  CSP-Verstößen und fehlenden Dateien scheitern.
- `weiter.js` hängt an alte Adressen `?ansicht=erfassen|nachzeichnen|werkzeuge` an und behält `?font=`. Die
  Oberfläche muss beides noch auswerten.
