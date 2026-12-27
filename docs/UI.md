# Oberfläche

Aussehen und Bewegung stehen in `DESIGN.md` und `docs/design/bilder/`, das Was in `docs/SPEC.md`. Hier steht, was es
schon gibt und wie man darauf baut.

`pnpm dev` öffnet `/app/`, `/` und die Bausteinseite `/bausteine.html` (nur beim Entwickeln und im Prüfaufbau, nie im
Build): jeder Baustein in allen Zuständen, `?thema=dunkel`, `?punkte=50000` für die Zeichenfläche.

## Wem was gehört

| Ordner | Inhalt | Wer |
|---|---|---|
| `src/features/studio` | Werkzeuge, Bereiche, Optionen, Menü „Ebene“ im Pro-Modus | Lauf Pro |
| `src/features/simple`, `export`, `landing` | Start, Text, Nachzeichnen, Generatoren, Export, Startseite | Lauf Einfach |
| `src/features/capture`, `plate` | Handschrift erfassen, Plattenfoto | Lauf Erfassen |
| `src/app` | Rahmen, Befehle, Adressen, Zeichnungen, Dateien, Zwischenablage | gemeinsam |
| `src/ui`, `src/ui/canvas` | Bausteine, Bewegung, Zeichenfläche. Kennt weder Store noch Anwendung | gemeinsam |

Jeder Lauf ändert nur seine Ordner. In den gemeinsamen sind kleine Ergänzungen erlaubt (ein Baustein bekommt eine
Eigenschaft, `MENUS`/`SUBMENUS` einen Eintrag), Umbauten nicht. Kein Ordner unter `features` importiert aus einem anderen;
was zwei brauchen, wandert nach `src/app` oder `src/ui`.

## Einen Bildschirm, Befehl oder ein Werkzeug anmelden

Jeder Ordner hat eine `feature.ts`. `src/app/features.ts` sammelt sie von selbst ein, es gibt keine gemeinsame Liste.

```ts
export const feature = defineFeature({
  id: 'export',
  views: [{ id: 'export', title: { de: 'Exportieren', en: 'Export' }, component: lazy(() => import('./export.tsx')) }],
  commands: [{ id: 'export.open', menu: 'file', group: 30, label: { … }, shortcut: 'Mod+E', enabled: (c) => c.doc.layers.length > 0, run: () => go('export') }],
  tools: [], panels: [], files: [],
});
```

- **`feature.ts` lädt beim Start.** Nur Angaben hinein, alles Schwere über `lazy` oder `import()`. Ein Kaltstart muss samt
  Startansicht unter 230 KB gzip bleiben (Skripte und Stile), `pages.spec.ts` misst das in beiden Modi. Falle: Wer aus `engine/plot/document.ts` oder `engine/generators`
  fest importiert und beim Start geladen wird, zieht alle Generatoren mit.
- **Ansicht**: Adresse `/app/?ansicht=<id>&…`, wechseln mit `go(id, params)`, zurück mit `back()`. Ohne `mode` gilt sie in
  beiden Modi.
- **Befehl**: eine Quelle für Menü, Kürzel, ⌘K und Kürzelliste. Kennung mit Ordner davor. `when` blendet aus, `enabled` graut
  aus, `again` stellt ihn in ein zweites Menü, `words` sind Suchwörter in beiden Sprachen. Knöpfe holen Name, Kürzel und
  Sperre mit `useCommand(id)`. `app.test.ts` meldet doppelte Kennungen und Kürzel.
- **Werkzeug**: `load` liefert ein `CanvasTool`, `options` füllt die Optionsleiste. Plätze (Gruppe/Rang): Text 10/0, Stift 10/10,
  Bézier 10/20, Knoten 10/30, Radierer 10/40, Nachzeichnen 20/0, Formen 20/10. Der aktive Stift unten ist `toolFoot`.
- **Bereich**: gleiches `dock` heißt Reiter im selben Kasten. Breite und Ausblenden gehen, Umordnen noch nicht.
  `icon` ist Pflicht: Unter 1000 px bleibt vom Bereich nur dieses Symbol.
- **Doppelklick** auf eine Ebene führt den Befehl `studio.edit` aus.
- **Datei**: `files: [{ extensions, open }]` gilt für Ziehen, Einsetzen und Öffnen zugleich.

## Gerüst einer Ansicht

`SimpleFrame` trägt den einfachen Modus: `back`, `middle`, `end`, `side` mit festem `foot`, `lead` für den ersten Block (auf dem iPad hochkant links daneben), `below` über dem unteren Rand,
`bar` darunter. Mit `stage` liegt die Zeichenfläche dahinter, ohne füllt `children` die Seite. Muster: `simple/text.tsx`,
`simple/start.tsx`.

Es gibt **eine** Zeichenfläche (`sheet`), sie bleibt beim Wechsel der Ansicht stehen. Eine Ansicht bestellt mit `stage`
(oder `useStage`), was sie zeigen soll: Werkzeug (`null` = nur ansehen), Lineale, `overlays`, `under` (Foto auf
dem Papier), `over` (HTML an einer Blattstelle mit `Anchored`), `hide` und `frame`. Für Leisten, die beim Umbau von ihrem Rand
kommen sollen, reicht `className="ui-edge" data-side="top|right|bottom|left"`. `useStage` braucht feste Bezüge: Listen und
Knoten mit `useMemo` halten.

Im Pro-Modus bestellt der Rahmen die Zeichenfläche. Ein Ordner legt mit `useStageParts` etwas dazu (`tool`, `overlays`,
`hide`, `under`, `over`) und ersetzt mit `useOptionsBar` die Optionsleiste, solange etwas auf eine Antwort wartet. Muster:
`studio/stage.tsx`. Bis 640 px Breite gilt immer der einfache Modus.

## Pro-Modus (`features/studio`)

| Datei | Inhalt |
|---|---|
| `stage.tsx` | was auf dem Blatt liegt: Schreibmarke, Vorlage, Pipette, Vergleich; lädt Werkzeuge bei der ersten Bewegung vor |
| `text-tool.ts`, `text-editor.tsx`, `text-layout.ts`, `text-pens.ts` | Schreiben auf dem Blatt; ein unsichtbares Textfeld nimmt Tasten und Diktat an. Am Rand des Rahmens, mit ⌘ und an anderem Text verschiebt das Ziehen |
| `pen-tool.ts`, `bezier-tool.ts`, `node-tool.ts`, `stroke-tool.ts`, `nodes.ts` | Pfade von Hand |
| `place-tool.ts`, `gallery.tsx`, `previews.ts` | Generatoren wählen und platzieren |
| `trace-stage.tsx` | Foto und Zeichnung nebeneinander, Blattecken |
| `properties.tsx`, `layer-props.tsx`, `generator-props.tsx` | Eigenschaften: Papier beim Start, der Rest erst mit einer Auswahl |
| `pen-picker.tsx`, `pen-choice.tsx`, `pipette.ts` | Stiftwahl und Übertragen |

- **Startpaket:** Der Pro-Modus liegt nur gut 1 KB unter der Grenze. Was erst nach einem Klick gebraucht wird, kommt über `lazy` oder
  `import()`; Texte dafür in `layer-texts.ts`, Stile in `layers.css`, nicht in `texts.ts` und `panels.css`.
- **Vorschauen** der Generatoren liegen nur in `previews.ts`, nie bei den Zeichnungen (`app/drawings.ts`).
- **Umwandeln** und alles andere, was eine fertige Zeichnung braucht, wartet mit `drawnOut(ids)`.
- **Ebenen ziehen** auch andere Werkzeuge nur über `createSelectTool`: `down`, `move`, `up`, `cancel` und `draw` durchreichen, mit `grab` gilt der Zug genau
  einer Ebene. Muster: `text-tool.ts`, `stroke-tool.ts`. Erst in `up` das Werkzeug wechseln, mittendrin bricht die Geste ab.
- **Bereiche** dürfen nie seitlich rollen: Spalten mit `minmax(0, 1fr)`, Zeilen umbrechen lassen. `panels.spec.ts` misst jeden Ebenentyp ab 256 px.
- `data-tool` an der Zeichenfläche nennt das geladene Werkzeug; Browsertests warten darauf, bevor sie aufs Blatt klicken.

`WizardFrame` (`src/app/wizard-frame.tsx`) trägt geführte Abläufe wie Erfassen und Plattenfoto: `start`, `middle` (Schritte), `end`,
`leave` (Abbrechen oder „Später weiter“), `foot` mit den Knöpfen.

## Fotos

`PhotoDrop` ist die Fläche zum Aufnehmen, Auswählen und Hineinziehen. `photo.ts` öffnet die
Kamera, nimmt Hineingezogenes an und gibt Adressen für `<img>`; gelesen wird das Bild im Worker. `photo-view.ts` zeigt Abgelegtes verkleinert und gerade gerückt. `doc.underlay` legt ein Foto unter das Blatt (`underlay.tsx`, in beiden Modi), genau unter die Nachzeichnung, zu der es gehört. Fotos verlassen den Browser nie; das steht an jeder Stelle, an
der man eines gibt.

## Handschrift erfassen und Platte

`?ansicht=erfassen&schritt=…&font=<id>`: `wahl`, `schreiben`, `papier`, `pruefen`, `textprobe`, `zuordnen` (`quelle=screen|paper`),
`pruefblatt` (`teil=auswertung|raten`), `schriften`. Den Umfang trägt `umfang=minimum|basic|detailed|sample|text`; ohne ihn schlägt
die Auswahl die erste Stufe vor, auf der etwas fehlt. Dazu `?ansicht=platte` und `?ansicht=einmessen`.

- **Der Stand steckt in der Schrift**, nicht in der Ansicht: Jeder Strich wird gesichert, aufhören geht jederzeit. Die Textprobe liegt bis zur
  Übernahme unter `textprobe:screen|paper`, Prüfblätter mit Auswertungen unter `pruefblatt:<Schrift>`.
- **Schreiben** (`pen.ts`, `pad.tsx`) zeichnet im selben Zeigerereignis, ohne React. Nach dem ersten Stift zählen Finger und Ballen nicht mehr.
  `capture.spec.ts` misst die Verzögerung; nach Änderungen dort laufen lassen.
- **Textprobe:** Kurz (rund 200 Zeichen) nur, wenn das Minimum schon erfasst ist, sonst lang (rund 1.000 Zeichen). Warum, steht in
  `ENGINE-TEXTPROBE.md`. Zum Ansehen kommen höchstens zehn Wörter, und nur solche mit einem Zeichen ohne sichere Form.
- **Zuordnen:** Maßgeblich ist die Liste der Eingriffe (`match-state.ts`). Der Worker wird nachgeführt und rechnet neu, wenn er den Stand
  verloren hat.
- **Prüfblatt:** Übernommene Vorschläge sind gesperrt, sonst wirkten sie doppelt. Widerrufen gibt sie wieder frei.

- **Vom Foto in den Editor** (`plate/arrive.ts`): `settled()` geht nach einem sicheren Papier gleich zurück, `toEditor(i)` nach der Wahl. `openPlate()`
  (`app/plate.ts`, Befehl `plate.photo`) öffnet das Foto, `backToSheet()` führt in die Ansicht zurück, aus der man kam, samt Aufgabe. Foto, Klärung und
  Auswahl sind zusammen ein Schritt im Verlauf. `view.fit('whole')` zeigt das ganze Papier auch auf dem Telefon.
- **Ecken der Platte** (`plate/plate-art.tsx`): `PlateSketch` ist die Skizze, `PlateGuide` das Raster, das über `over` auch in der Lupe von `Corners` liegt.

## Wo der Stift nicht hinkommt

- Gerechnet wird in `engine/reach.ts`: `limits` (Grenzen in Blatt-mm), `unreachable` (Schraffur, Kanten, Maße), `reachableBox` (größtes aufrechtes Rechteck).
  Es sind dieselben Grenzen wie in der Sperre vor dem Export; `reach.test.ts` hält beide zusammen.
- `app/dead.tsx` zeichnet: `DeadZones` unter der Tinte, `redInk` als `overlay`, `DeadHint` mit dem Vorschlag aus `engine/better.ts`. Geladen über
  `useDead()`, abschaltbar mit `app.area` (Einstellung `deadZones`).
- **Neues gehört in `writableArea(paper, printerOffset())`**, nie an eine feste Stelle. `new-content.test.ts` prüft das auf vielen Papierlagen.

## Dokument und Zeichnung

- Ändern nur über `edit`/`editLayer` (`store/editor.ts`) oder die fertigen Wege in `app/layers.ts`. Das legt den Schritt im Verlauf an
  (`label` in beiden Sprachen) und sichert. Gleiches `merge` macht aus vielen kleinen Änderungen eine.
- Regler, Zahlenfelder und die Zeichenfläche melden Gesten selbst (`GestureProvider`): Ein Zug ist ein Schritt, 3D-Modelle
  zeichnen solange grob. `dropStep()` nimmt eine abgebrochene Geste spurlos zurück.
- Zeichnungen: `useDrawings((s) => s.byLayer.get(id))` mit `drawing`, `state`, `progress`, `error`. Neu gezeichnet wird von
  selbst, nur bei geändertem Inhalt; Fertiges liegt im Zwischenspeicher. `redraw(id)`, `cancelDrawing(id)`.
- Zahlen zum Blatt (Weg, Dauer, Stifte, Überstehendes): `useSummary()`.
- Neue Ebenen aus Text oder Dateien: `app/insert.ts`, immer mit `import()`.
- Fehler: `report(e)` zeigt einen Hinweis in beiden Sprachen, `notify({ … })` alles andere.

## Zeichenfläche

`SheetCanvas` mit Schichten: Blatt, Tinte (zwischengespeichert), Bedienung. Ein Werkzeug ist ein `CanvasTool` mit `down`, `move`, `up`,
`cancel`, `key`, `draw` und `cursor`; Punkte kommen in Blatt-mm (`e.point`), gezeichnet wird mit `p.px(...)` und Farben aus
`p.color('akzent')`. Schwenken, Zoomen, zwei Finger, Leertaste und Escape macht die Fläche. Muster: `canvas/select.ts`.
`pnpm bildrate` misst die Bildrate (50.000 Punkte, DPR 2); nach Änderungen an der Fläche laufen lassen.

## Texte

Jeder Ordner hat seine `texts.ts` mit `defineTexts({ save: { de: 'Sichern', en: 'Save' } })`, gelesen mit `useTexts(texts)`, außerhalb von React
mit `textsOf(texts)`. Eine fehlende Sprache ist ein Typfehler, sichtbarer Text direkt im JSX ein Lintfehler (`texte/fest`).
`Label`-Werte der Engine übersetzt `useLabel()`. Zahlen, Maße, Zeiten nur über `useFormat()`. Wortliste in `DESIGN.md`.

## Bausteine und Bewegung

`DensityProvider` bestimmt die Dichte (`pro`/`simple`), `pointer: coarse` macht Ziele 44 px groß. Farben, Maße, Dauern und Kurven
sind Tokens in `ui/theme.css`, nie eigene Werte. Bewegt werden nur `transform` und `opacity`, über CSS-Übergänge (die kehren von
selbst um) oder `animate`, `glide`, `drawPath`, `Spring` aus `ui/motion.ts`. `prefers-reduced-motion` ist darin schon behandelt.

Verschiedenes, das man sonst sucht: `ParamControls` baut Regler aus den `params` der Engine (Worte an den Enden über `ends`), `Select` und Menüs liegen in `ui/menu.tsx`,
`Corners`, `Compare`, `Timeline`, `Steps`, `Zoomer` in `ui/parts.tsx`, `NineGrid` in `ui/nine-grid.tsx`, Handschriftliches in `ui/ink.tsx`.

`Busy` nimmt in einer Fläche Platz ein, `Busy inline` steht in einer festen Zeile. Über Reglern immer `inline`, sonst rutschen sie beim
Zeichnen unter dem Zeiger weg. Eine Taste zwischen zwei Klicks aufs Blatt beendet den Doppelklick.

**Trusted Types** verbieten `innerHTML` im Build, auch in Paketen. Radix-Teile deshalb nur aus `src/ui` nehmen; `Select` von
Radix scheitert daran.

## Prüfen

`pnpm typecheck`, `lint`, `test`, `e2e`. Die Browsertests laufen gegen den Build mit CSP und scheitern an jedem Konsolenfehler und jedem
Verstoß. Neue Ansichten bekommen eine eigene Datei `tests/e2e/<ordner>.spec.ts` und einen axe-Durchgang in beiden Themen;
`tabThrough` aus `keyboard.ts` geht sie mit Tab durch. Muster und Hilfen in `app.spec.ts`, ein volles Projekt liegt in `tests/fixtures/brief.handschrift`. Wer in Vitest etwas aus `src/app`
lädt, importiert zuerst `tests/unit/dom.ts`.

Die Bilder der Generatorkacheln (`src/app/tiles.json`, `tile-art.tsx`) gelten in beiden Modi; neu rechnen mit `pnpm kacheln`.
