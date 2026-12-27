# Handschrift 2.0 — Spezifikation

Stand 27.12.2026. Diese Datei ist der Vertrag zwischen allen Bauabschnitten. Wer davon abweicht,
ändert sie im selben Commit und schreibt den Grund dazu.

## 1. Worum es geht

Mit einem Bambu-Lab-Drucker (A2L, Stifthalter) echte Stiftstriche aufs Papier bringen:

1. **Eigene Handschrift** erfassen (einfach oder detailliert) und beliebigen Text damit schreiben.
2. **Zeichnungen** abfotografieren oder scannen und als Mittellinien nachzeichnen, oder selbst auf einer
   Vorlage nachziehen.
3. Alles auf einem Blatt anordnen und als `.lac` für die Bambu Suite ausgeben.

Alles andere (QR, Spirograph, 3D, …) ist Zugabe und darf diese drei Wege nie verstellen.

Bleibt aus v1: alles läuft im Browser, kein Server, kein Konto, Deutsch und Englisch, hell und dunkel,
Marke „Handschrift“ mit der Ein-Linien-Wortmarke, gehostet auf GitHub Pages unter handschrift.art.
Fällt weg: iframes als Ebenen, globale Skripte ohne Module, CDN-Nachladen, Öffnen per Doppelklick (file://).

## 2. Technik

- Vite, React, TypeScript (`strict`, `noUncheckedIndexedAccess`), Tailwind v4, Radix/shadcn-Bausteine,
  Zustand mit eigener Undo-Historie, Vitest, Playwright, pnpm mit Lockfile und exakten Versionen.
- So wenig Abhängigkeiten wie möglich. Jede neue braucht einen Grund in `docs/ABHAENGIGKEITEN.md`.
- `src/engine/`: reines TypeScript ohne DOM, React und globale Zustände, in Node testbar.
  `src/workers/`: Scan, Nachzeichnen, schwere Generatoren; abbrechbar, mit Fortschritt und Zeitgrenze.
  `src/store/`: Dokument, Schriften, IndexedDB, Übernahme aus v1.
  `src/features/{studio,simple,capture,trace,generators,export,landing}/` und `src/ui/` für Bausteine.
- Schwere Teile (3D, Generatoren, TTF) erst bei Bedarf laden. Startseite und Studio-Gerüst bleiben klein.
- Adressen: `/` Startseite, `/app/` Anwendung. Alte Adressen (`/app/studio.html`, `/app/index.html`,
  `/app/handschrift.html`, `/app/bild.html`, `/app/misc.html`, `/vorlage.pdf`) leiten sinnvoll weiter und
  verlieren keine Parameter (`?font=`).
- Koordinaten überall in Millimetern, Ursprung oben links, y nach unten. Glyphen in Font-Einheiten
  (Geviert 1000, Versal 700, x-Höhe 480), y nach oben, wie in v1.

## 3. Datenmodell

Verbindlich ist `src/engine/types.ts`; hier steht das Gerüst.

```ts
type Point = [x: number, y: number];
type Stroke = Point[];                    // offene oder geschlossene Polylinie, mind. 2 Punkte
interface Glyph {                         // eine Variante
  id: string; advance: number; strokes: Stroke[];
  source: 'screen' | 'paper' | 'import' | 'v1';
  position: 'any' | 'initial' | 'medial' | 'final';
  confidence?: number;                    // 0..1 aus dem Scan
}
interface HandFont {
  format: 'handschrift-font'; version: 2;
  id: string; name: string; mode: 'basic' | 'detailed';
  createdAt: string; updatedAt: string;
  metrics: { upem: 1000; cap: number; xHeight: number; ascent: number; descent: number };
  spaceWidth: number;
  glyphs: { key: string; variants: Glyph[] }[];  // key: 1..n Zeichen („a“, „sch“, „und“)
  style: StyleProfile;
}
interface StyleProfile {                  // aus echten Sätzen gemessen, sonst Vorgabewerte
  measured: boolean;                      // Längen in Font-Einheiten, sizeJitter relativ
  slantDeg: number; sizeJitter: number; baselineJitter: number; baselineDrift: number;
  letterSpacing: number; spacingJitter: number; wordSpacing: number; connect: number; // 0..1
}
interface Doc {
  format: 'handschrift-doc'; version: 2; id: string; name: string;
  paper: { preset: string; w: number; h: number; ruling: 'none' | 'lined' | 'grid' | 'dots';
    rulingSpacing: number; rulingTop: number;   // Linienabstand, erste Linie ab Blattkante
    matX: number; matY: number };               // Lage des Blatts auf der 300 × 300-mm-Matte
  machine: 'A2L'; resolution: 1 | 2 | 3 | 4 | 5;
  layers: Layer[];                        // unten nach oben
  underlay: Underlay | null;              // blasses Bild zum Nachziehen, wird nie ausgegeben
}
type Layer = LayerBase & (TextLayer | TraceLayer | ImageStyleLayer | PathLayer | SvgLayer | GeneratorLayer);
interface LayerBase { id: string; name: string; visible: boolean; locked: boolean;
  transform: { x: number; y: number; scale: number; rotation: number };
  pen: { color: string; width: number }; process: 'draw' | 'fill' | 'cut'; }
```

| Ebene | Inhalt neben `LayerBase` |
|---|---|
| `text` | Text, Schrift, Versalhöhe in mm, Umbruch, Abstände, `variation`, `seed`, Kreistext, Verschiebungen je Zeile und Zeichen |
| `trace` | Bild, Breite in mm, vier Ecken (0..1), `params` |
| `image` | Bild, Breite, Foto-Stil, `params`, Farbpalette, Schrift für ASCII |
| `path` | Polylinien und Bézierwege, je mit eigener Farbe oder der des Stifts |
| `svg` | Quelltext, Breite, `params` |
| `generator` | Kennung, `params`, bei Bedarf eine Datei |

- `transform`: Lage des Ebenen-Ursprungs auf dem Blatt in mm, Drehung in Grad im Uhrzeigersinn um diesen
  Ursprung. Bei Text ist das der linke Rand auf Versalhöhe der ersten Zeile. (v1 drehte um die Mitte; die
  Übernahme rechnet um.)
- `params` sind einfache Werte. Ihre Beschreibung (`Param[]`: Art, Grenzen, Vorgabe, Bezeichnung) liefert die
  Engine, die Oberfläche baut daraus die Regler.
- Bilder, Schriftdateien, Modelle und Töne heißen nach dem SHA-256 ihres Inhalts und liegen getrennt vom
  Dokument. Eine TTF-Schrift hat die Kennung `ttf:<Datei>`.

**Dateien.** `.handschrift.json` ist eine Schrift (`handschrift-font`). `.handschrift` ist ein Projekt
(`handschrift-project`: Dokument, benutzte eigene Schriften, Dateien) oder die Gesamtsicherung
(`handschrift-backup`). Beim Import entstehen neue Kennungen, nichts Vorhandenes wird überschrieben.

Jede Ebene ist rein: Parameter hinein, Striche heraus, Zufall nur über einen Startwert. Gleiche Eingabe
ergibt gleiche Ausgabe. Glyphen-Schlüssel nie als Eigenschaft eines normalen Objekts (`__proto__`).

## 4. Handschrift erfassen (Kern)

Ein Assistent, zwei Umfänge, zwei Wege. Umfang und Weg sind frei kombinierbar, jederzeit unterbrechbar,
und Einfach lässt sich später zu Detailliert ausbauen, ohne etwas zu verlieren.

**Einfach (rund 5 Minuten).** a–z, A–Z, 0–9, äöüÄÖÜß und die üblichen Satzzeichen, je eine Form, für
häufige Kleinbuchstaben zwei. Auf Papier genau eine A4-Seite.

**Detailliert (rund 20 bis 30 Minuten).**
- drei bis vier Formen je Buchstabe, erweiterter Zeichensatz
- Verbindungen und häufige Wörter als eigene Glyphen (ch, sch, ck, ei, ie, en, er, st, tt, ll, ff, ss, und,
  der, die, ist, …; Englisch: th, ing, the, and, …), Liste je nach Sprache
- wahlweise Formen für Wortanfang, Wortmitte, Wortende
- drei natürliche Sätze. Daraus misst die Engine das Stilprofil: Neigung, Buchstaben- und Wortabstand,
  Größenschwankung, Grundlinie. Diese Werte sind danach die Vorgaben beim Schreiben.

**Weg Bildschirm (iPad mit Stift, Tablet, Maus).** Mit Stift ein Übungsblatt mit ganzen Reihen von
Kästchen: einfach durchschreiben, nichts bestätigen, jedes Kästchen speichert nach kurzer Pause selbst.
Mit Maus ein großes Kästchen mit automatischem Weitersprung. `getCoalescedEvents`, Handballen ignorieren,
sobald ein Stift erkannt ist, Verzögerung so gering wie möglich, Rückgängig je Kästchen. Vom iPad zum
Rechner kommt die Schrift per Teilen (`navigator.share` mit Datei) oder Download.

**Weg Papier.** Vorlage als PDF im Browser erzeugen (passend zu Umfang, Sprache und schon Erfasstem),
drucken, ausfüllen, fotografieren, Bilder hineinziehen.
- Hilfslinien in hellem Blau, das beim Einlesen herausgefiltert wird, vier Eckmarken, Seitenkennung mit
  Prüfsumme und Vorlagen-Version.
- Einlesen: ungleichmäßiges Licht ausgleichen, Marken genauer als ein Pixel, alle vier Drehungen,
  Perspektive, dünne Tinte bleibt erhalten (Lehre aus v1, siehe `app/scan.js`, `loadGray`).
- Verständliche Fehler je Seite („Ecke unten rechts fehlt“, „zu unscharf“, „HEIC kann dieser Browser nicht“).
- Ausgefüllte v1-Vorlagen (`vorlage_layout.json`) lassen sich weiter einlesen.

**Prüfen.** Nach jedem Weg eine Übersicht aller Zeichen, Auffälliges zuerst, Scan-Ausschnitt unter dem
erkannten Strich, einzeln neu schreiben, verwerfen oder im Editor korrigieren (Punkte, Radierer, Vorlauf).
Daneben ein Probetext, der sofort in der eigenen Schrift erscheint.

## 5. Schreiben

Längster passender Schlüssel zuerst („sch“ vor „s“, Wörter nur an Wortgrenzen), nie zweimal dieselbe
Variante hintereinander, wenn es eine andere gibt. Variation aus dem Stilprofil. Bei `connect` > 0
werden Ausgang und Eingang benachbarter Glyphen mit einer weichen Kurve verbunden, wo beide nahe genug
liegen. Umbruch nach Breite, Ausrichtung, Zeilenabstand, Papier mit Linien (Text sitzt auf den Linien),
Kreistext wie in v1. Einzelne Buchstaben und Zeilen lassen sich von Hand verschieben und die Variante
wechseln, wie in v1. Fehlende Zeichen werden gemeldet, nicht still weggelassen. 18 eingebaute
Ein-Linien-Schriften bleiben, TTF/OTF als Umriss auch.

## 6. Nachzeichnen

- **Automatisch**: Foto oder Scan einer Zeichnung, Blatt erkennen oder vier Ecken ziehen, Hintergrund
  entfernen, Empfindlichkeit, Entstören, Mittellinie. Kreuzungen werden nach Richtung aufgelöst, damit
  Striche durchlaufen statt an jeder Kreuzung zu brechen. Farben auf mehrere Stifte aufteilen.
- **Von Hand**: Bild als blasse Vorlage unter das Blatt legen und mit Stift oder Bézier nachziehen.
- **Bearbeiten**: Striche auswählen, löschen, radieren, glätten, verbinden.
- **Foto-Stile** aus v1: Linien, Kreuzschraffur, Wellen, Spirale, ASCII, Konturen, Flächen füllen, Stipple.
- **SVG**: Umrisse, Mittellinie, Füllen.

## 6a. Generatoren

Tom, 27.12.: die übrigen Werkzeuge (QR, 3D, …) ebenfalls überarbeiten, dazu weitere Zeichnungs-Generatoren, etwa
mehrere Ansichten eines 3D-Modells gleichzeitig und Schattierung. Maßstab ist das Blatt aus dem Drucker: Jeder
Generator kennt die Stiftbreite, erzeugt lange durchgehende Striche statt vieler kurzer und sieht mit seinen
Vorgabewerten schon gut aus.

**3D-Modell** (STL, OBJ, 3MF, denn 3MF ist das Format der Bambu-Nutzer)
- *Ansicht*: frei drehen, Voreinstellungen, parallel oder perspektivisch, verdeckte Kanten weglassen oder stricheln
- *Schattierung*: Licht von wählbarer Seite, Schraffur, Kreuzschraffur in Tonstufen, Schraffur entlang der
  Oberfläche, Punktieren; Schlagschatten wahlweise; immer kombinierbar mit Kanten und Umriss
- *Ansichtenblatt*: mehrere Ansichten auf einem Blatt, als technische Zeichnung (Vorne, Seite, Oben,
  Isometrie in richtiger Anordnung und gleichem Maßstab, Hauptmaße, Schriftfeld, auf Wunsch Schnitt) oder als freies
  Raster (Drehfolge, eigene Ansichten), jede Ansicht mit eigenem Stil
- Beschriftung wahlweise in der eigenen Handschrift

**Bestehende**: QR und Spotify bleiben zuverlässig lesbar (im Test wirklich dekodiert, mit der gewählten
Stiftbreite gezeichnet), QR mit mehreren Füllarten. Papier/Raster, Stift-Test, Formen, Raumfüller, Spirograph,
Labyrinth, Funktionsplotter, Stipple und Waveform bekommen bessere Vorgaben, sinnvolle Grenzen und Voreinstellungen.

**Neue**: Höhenlinien, Strömungsfelder, Joy-Division-Linien, Truchet-Kacheln, Voronoi, Harmonograph, Pflanzen
(L-System), Mandala, Umschläge und Karten mit Adressfeld für die eigene Handschrift. Lieber
weniger, die alle gut sind. Was nicht überzeugt, fliegt raus. Rausgeflogen: das Fadenbild aus einem Foto; auf
220 mm mit 0,4-mm-Stift ist kein Gesicht zu erkennen, auch mit 0,15 mm nicht.

## 7. Ausgabe

- Stiftwege ordnen (kurze Leerfahrten, Striche umkehrbar), Dauer schätzen, Abspielen als Simulation mit
  Zeitleiste, bevor man druckt.
- **Sperre vor dem Export**: nur endliche Zahlen, nichts außerhalb des Zeichenbereichs der Maschine
  (A2L zeichnen 300 × 255 mm, schneiden 300 × 285 mm, unten links verankert wie in v1). Überstehendes
  wird markiert; man kann es abschneiden oder verschieben, aber nicht versehentlich exportieren.
- `.lac` strukturgleich zu v1 (Referenzdateien aus v1 erzeugen und gegenprüfen), dazu SVG und PNG.
- Die Maschinen-Configs enthalten Start-G-Code. Sie sind fest eingebaut, per SHA-256 im Test gesichert und
  nie über eine importierte Datei veränderbar.

## 8. Oberfläche

Tom, 27.12.: „Design wise soll es an ein Photoshop erinnern, schön modernes und professionelles UI, es
soll aber auch einen simplen Modus geben.“

**Pro-Modus.** Die Ordnung eines Photoshop, gebaut wie eine aktuelle Anwendung:
- Menüleiste (Datei, Bearbeiten, Ebene, Ansicht, Hilfe) mit echten Tastenkürzeln, darunter die
  Optionsleiste, die zum aktiven Werkzeug wechselt
- schmale Werkzeugleiste links: Auswahl, Text, Stift, Bézier, Knoten, Radierer, Nachzeichnen, Formen, Hand,
  Zoom, jeweils mit Kürzel wie in Photoshop (V, T, B, P, A, E, H, Z)
- Blatt in der Mitte auf dunklem Tisch, mit Linealen in mm, Hilfslinien, Einrasten, Zoom zum Zeiger
- rechts anordenbare Bereiche: Eigenschaften, Ebenen (Vorschaubild, Sichtbarkeit, Sperre, Umordnen per
  Ziehen, Mehrfachauswahl), Stifte, Verlauf
- Statusleiste: Zoom, Maße, Strichzahl, geschätzte Dauer. Befehlssuche mit ⌘K.
- Grundton Graphit, dicht, scharfe Kanten, 12–13 px Schrift; das helle Thema ist gleichwertig.

**Einfacher Modus (Vorgabe beim ersten Besuch).** Dasselbe Dokument, aber ein Weg nach dem anderen:
Start mit drei Aufgaben (Text schreiben, Zeichnung nachzeichnen, Handschrift erfassen), dann große
Vorschau, wenige beschriftete Regler, ein deutlicher Knopf zum Exportieren. Keine Ebenen, keine Kürzel
nötig. Umschalten geht jederzeit in beide Richtungen und verliert nichts.

**Regeln.** Grün (`#00ae42`) bleibt der einzige Akzent der Bedienung; Tinte hat ihre eigenen Farben und
gehört aufs Papier. Keine Emojis als Symbole, keine Verläufe, kein Glas, keine Karten-Raster, keine
Hero-Zahlen. Jede Fläche hat Leer-, Lade- und Fehlerzustand. Tastaturbedienbar, sichtbarer Fokus,
Kontrast AA, `prefers-reduced-motion`. Ab 768 px Breite (iPad) voll bedienbar; auf dem Telefon Startseite,
Papier-Fotos und einfacher Modus. Startseite: Die Bühne ist ein Blatt, auf dem der eigene eingetippte Text
live geplottet wird. Texte schlicht, ohne Werbeton, Deutsch mit echten Umlauten und du-Anrede.

## 9. Absicherung

Angreifbar sind hier fremde Dateien (geteilte Schriften, Projekte, SVG, STL, Bilder), fremder Code
(Pakete, Drittskripte) und die Maschine selbst.

1. **CSP** als Meta-Tag (GitHub Pages kann keine Header): `default-src 'none'`, Skripte nur `'self'`, kein
   `unsafe-inline`/`unsafe-eval` für Skripte, `object-src`/`base-uri`/`form-action 'none'`, `connect-src` nur
   die wirklich genutzten Ziele. Trusted Types sind an, erlaubt ist nur die Policy `handschrift` für die
   Adresse des Workers. Für Stile bleibt `'unsafe-inline'`, weil React und Radix Maße über `style` setzen.
   Einrahmen durch fremde Seiten per Skript abwehren.
2. **Kein Drittskript.** GoatCounter nur als eigener kleiner Zählaufruf ohne Datei- oder Schriftnamen, aus bei
   DNT/GPC. opentype.js gebündelt. Spotify-Abruf nur auf Klick mit Hinweis.
3. **Eingaben prüfen**: jede importierte Datei gegen ein Schema, mit Grenzen für Größe, Tiefe, Anzahl und
   Zahlenbereich; endliche Zahlen; Bilder höchstens 50 Megapixel; STL-Dreieckszahl gegen Dateilänge. SVG nur
   lesen, nie in die Seite einhängen, nur erlaubte Elemente. Kein `innerHTML`, kein `eval`.
4. **Hänger**: schwere Arbeit im Worker mit Zeitgrenze und Abbruch.
5. **Lieferkette**: exakte Versionen, Lockfile, keine Installationsskripte, Actions auf Commit-SHA gepinnt,
   minimale Rechte, Dependabot, CodeQL, `pnpm audit` in der CI, `SECURITY.md`, `THIRD_PARTY.md`.
6. **Daten**: IndexedDB statt localStorage, `navigator.storage.persist()`, Gesamtsicherung als Datei.
   v1-Daten (`hw_fonts`, Studio-Autospeicher) werden beim ersten Start übernommen und nicht gelöscht;
   alte `.handschrift` und `.handschrift.json` bleiben importierbar.

## 10. Wann es fertig ist

- Scan-Prüfstand: synthetische Seiten aus bekannten Strichen (Stiftbreite, Rauschen, Perspektive,
  Lichtverlauf, blaue und schwarze Tinte). v2 liegt bei mittlerem Abstand zur Wahrheit und bei der
  Strichzahl besser als `app/scan.js` auf denselben Seiten; die Zahlen stehen in `docs/PRUEFSTAND.md`.
  Verglichen werden die auf dem Papier unterscheidbaren Striche: Wo die Vorlage eine Linie ohne Absetzen
  zurückfährt, ist der Rückweg aus keinem Bild zu erkennen. Die ungefilterten Zahlen stehen daneben.
- `.lac` aus v2 enthält dieselben Dateien und Felder wie die aus v1.
- Ende-zu-Ende: erfassen (Bildschirm, Papier), Text schreiben, Zeichnung nachzeichnen, exportieren, neu
  laden, v1-Daten übernehmen; in Chromium und WebKit.
- Böse Dateien (XSS im Schriftnamen, `__proto__`, `NaN`, riesige Zahlen, SVG mit Skript, gelogene STL) werden
  sauber abgelehnt oder entschärft, je ein Test.
- Keine CSP-Verstöße und keine Konsolenfehler in den Ende-zu-Ende-Läufen.
