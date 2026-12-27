# Engine, Ablage und Worker

Was die Oberfläche benutzt, mit je einem Beispiel. Typen: `src/engine/types.ts`. Die Beispiele sind
Ausschnitte; `await` steht für den Aufruf in einer asynchronen Funktion.

**Regeln**

- Alles Schwere geht über den Worker (`drawing`, `tasks`), nie direkt aus `src/engine` in der Oberfläche.
  Leicht und direkt nutzbar sind `edit`, `papers`, `params`, `font/build`, `text/*`, `plot/document`
  (`placeLayers`, `layerSignature`), `plot/timeline`, `output/guard`, `output/picture` (`toSvg`).
- Fehler sind `EngineError` mit `code` und fertigem Text `label.de` / `label.en`. Zeig `label` an. Ein Abbruch
  ist ein `DOMException` namens `AbortError` und kein Fehler.
- Längen in mm auf dem Blatt (oben links), Glyphen in Font-Einheiten mit y nach oben. `.lac` und Prüfung rechnen
  auf der 300 × 300-Matte; `placeLayers` rechnet um.
- Generatoren, Foto-Stile, Nachzeichnen und SVG beschreiben ihre Regler selbst (`Param[]`).

## Start

```ts
import { keepData, start } from './store/start.ts';

const taken = await start();          // v1 übernehmen, letztes Projekt öffnen; null = nichts übernommen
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
edit('Papier', (d) => ({ ...d, paper: { ...d.paper, ruling: 'lined' } }));
editLayer(selection[0]!, 'Größe', (l) => (l.type === 'text' ? { ...l, size: 12 } : l), 'size');
undo(); redo(); select([]);
await openDoc(newDoc(newId(), 'Karte', newPaper(PAPERS[0]!.id)));   // speichert das bisherige vorher
await flush();
```

`edit` ist der einzige Weg, das Dokument zu ändern. Gleiches `merge` (viertes Argument) kurz hintereinander wird
ein Schritt im Verlauf. Gespeichert wird von selbst; `saving` und `saveError` gehören in die Statusleiste.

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
| `draw` | Ebene, Papier | Striche je Farbe, `missing` (fehlende Zeichen), `unavailable` (Schrift, Bild oder Datei fehlt) |
| `scan` | Foto einer Vorlage | `ScannedPage` |
| `detectSheet` | Bild | vier Ecken (0..1) oder `null` |
| `plate` | Foto der Platte, auf Wunsch Ecken und Rückseite | `PlateReading`: Lage, Blätter, Plätze, offene Fragen |
| `plateSheet`, `turnSheet` | nachgezogene Blattecken, Vierteldrehung | `PlateSheet`, neu gelesen |
| `plateImage` | Bild, `lens` | Platte entzerrt als PNG für die Unterlage |
| `looseSheet` | Foto nur vom Blatt, Ecken, Papier | `lens` und Blatt mit Plätzen, Lage aus dem Papier |
| `palette` | Bild, Anzahl | Hex-Farben für `ImageStyleLayer.palette` |
| `preview` | Bild, längste Kante | verkleinertes RGBA, richtig gedreht |
| `route` | Gruppen | Gruppen mit kurzen Leerfahrten |
| `lac`, `png` | Gruppen | Bytes |
| `template` | `SheetRequest` | PDF |
| `checkMesh` | STL, OBJ oder 3MF, Dateiname | Dreiecke und Schäden im Netz |

## Zeichnen und ausgeben

```ts
import { layerSignature, placeLayers } from './engine/plot/document.ts';
import { timeline } from './engine/plot/timeline.ts';
import { clipToMachine, findViolations, shiftIntoMachine } from './engine/output/guard.ts';
import { toSvg } from './engine/output/picture.ts';

const drawings = new Map([[layer.id, drawn]]);      // zwischenspeichern unter layerSignature(layer, doc.paper)
const placed = placeLayers(doc, drawings);          // sichtbare Ebenen, Lage, Kurvenauflösung, Matte
const problems = findViolations(placed);            // zum Markieren: layerId, Striche, mögliche Verschiebung
const safe = problems.length ? (shiftIntoMachine(placed) ?? clipToMachine(placed)) : placed;   // nur auf Wunsch
const groups = await tasks.run('route', { groups: safe });
const plan = timeline(groups);                      // duration, lifts, penChanges
const pen = plan.at(12.5);                          // Simulation: Ort, Stift unten, Gruppe, Strich, Punkt
const lac = await tasks.run('lac', { groups });     // wirft ExportBlockedError (violations), wenn etwas übersteht
const svg = toSvg(groups);
```

`layerSignature` ändert sich nur, wenn die Ebene neu gezeichnet werden muss; Verschieben, Drehen und Stiftfarbe
gehören nicht dazu. Ändert sich eine eigene Schrift, musst du die Zeichnungen ihrer Textebenen selbst verwerfen.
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
edit('Foto der Platte', (d) => {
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
  Die Vorschau der Matte muss es ebenso drehen.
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

## Von Hand bearbeiten

```ts
import { erase, hitStroke, itemStroke, joinStrokes, smoothStroke, strokesIn, toBezier, toLine } from './engine/edit.ts';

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
