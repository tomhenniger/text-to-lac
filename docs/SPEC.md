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
  pens?: Pen[];                           // eigene Stifte des Projekts
  underlay: Underlay | null;              // blasses Bild zum Nachziehen, wird nie ausgegeben
}
type Layer = LayerBase & (TextLayer | TraceLayer | ImageStyleLayer | PathLayer | SvgLayer | GeneratorLayer);
interface LayerBase { id: string; name: string; visible: boolean; locked: boolean;
  transform: { x: number; y: number; scale: number; rotation: number };
  pen: Pen; process: 'draw' | 'fill' | 'cut';
  lineWidth?: number;                     // Strichstärke über die Stiftbreite hinaus
  second?: SecondStroke; }                // Schatten oder Kontur mit eigenem Stift
interface Pen { color: string; width: number;
  kind?: 'fine' | 'gel' | 'marker' | 'watercolor'; speed?: number; name?: string }
```

| Ebene | Inhalt neben `LayerBase` |
|---|---|
| `text` | Text, Schrift, Versalhöhe in mm, Umbruch, Abstände, `variation`, `seed`, Kreistext, Verschiebungen je Zeile und Zeichen, `pens` (Stellen und Automatik), `frame` (Rahmen) |
| `trace` | Bild, Breite in mm, vier Ecken (0..1), `params` |
| `image` | Bild, Breite, Foto-Stil, `params`, Farbpalette, Schrift für ASCII |
| `path` | Polylinien und Bézierwege, je mit eigener Farbe oder der des Stifts |
| `svg` | Quelltext, Breite, `params` |
| `generator` | Kennung, `params`, bei Bedarf eine Datei |

- `transform`: Lage des Ebenen-Ursprungs auf dem Blatt in mm, Drehung in Grad im Uhrzeigersinn um diesen
  Ursprung. Bei Text ist das der linke Rand auf Versalhöhe der ersten Zeile, mit Rahmen dessen linke obere Ecke. (v1 drehte um die Mitte; die
  Übernahme rechnet um.)
- Felder mit `?` fehlen in Projekten, die es noch nicht kannten. Die öffnen weiter und zeichnen dasselbe.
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

**Minimum zuerst (rund 2 Minuten).** Tom, 27.12.: Eine ganze A4-Seite ist viel; ein Minimum festlegen, und wer mag,
schreibt mehr für mehr Genauigkeit und Variation. Deshalb kein großer Block, sondern eine Leiter, die man auf jeder
Stufe verlassen kann. Ab dem Minimum ist die Schrift benutzbar.
- *Minimum*: a–z, ß und . , ! ? je einmal, also 31 Kästchen. Ergänzt wird selbst: ä ö ü aus a o u mit Punkten, : ; aus . und ,
  und Großbuchstaben, die wie die kleinen aussehen (C O S U V W X Z), in passender Größe. Was dann noch fehlt, kommt aus der
  eingebauten Schrift, die der eigenen am ähnlichsten ist, angepasst in Neigung und Größe.
- *Einfach (rund 5 Minuten)*: dazu die übrigen Großbuchstaben, Ziffern und Zeichen, häufige Buchstaben ein zweites Mal.
- Ergänztes ist in der Übersicht als solches erkennbar und verschwindet, sobald man das Zeichen selbst schreibt.
- **Nur was ich brauche**: Aus einem schon getippten Text heraus erfasst man genau die Zeichen, die darin vorkommen und
  noch fehlen („Alles Gute, Oma!“ sind 12).
- Papier: eine einzige A4-Seite. Das Minimum steht in den oberen Reihen, darunter eine Linie „Bis hier reicht es, der Rest
  macht die Schrift lebendiger“. Leere Kästchen sind nie ein Fehler.
- Der Gewinn ist sichtbar: Neben dem Schreiben steht ein Probetext, der mit jedem Kästchen besser wird, und der nächste
  lohnende Schritt mit Dauer („Noch 5 Buchstaben, dann wiederholt sich das e nicht mehr“). Nie mahnen.
- Mit nur einer Form je Buchstabe verhindert die Variation beim Schreiben, dass gleiche Buchstaben wie Kopien wirken:
  weiche Verformung des ganzen Strichs, kein Zittern.

**Detailliert (rund 20 bis 30 Minuten).**
- drei bis vier Formen je Buchstabe, erweiterter Zeichensatz
- Verbindungen und häufige Wörter als eigene Glyphen (ch, sch, ck, ei, ie, en, er, st, tt, ll, ff, ss, und,
  der, die, ist, …; Englisch: th, ing, the, and, …), Liste je nach Sprache
- wahlweise Formen für Wortanfang, Wortmitte, Wortende
- drei natürliche Sätze. Daraus misst die Engine das Stilprofil: Neigung, Buchstaben- und Wortabstand,
  Größenschwankung, Grundlinie. Diese Werte sind danach die Vorgaben beim Schreiben.

**Textprobe (Zusatzstufe, rund 10 Minuten, Idee von Tom, 27.12.).** Man schreibt einen vorgegebenen Text so, wie
man eben schreibt. Weil der Text bekannt ist, muss nichts erkannt werden, nur zugeordnet: welcher Strich
gehört zu welchem Buchstaben. Daraus kommen Formen, wie sie im Schreibfluss entstehen, nicht im Kästchen.
- Setzt auf Einfach oder Detailliert auf und ersetzt beides nicht. Die dort erfassten Formen sind die
  Startvorlagen der Zuordnung; ohne sie dienen die eingebauten Schriften als Start.
- Ergebnis: weitere Varianten mit echter Position (Anfang, Mitte, Ende), echte Verbindungen und Wörter als eigene
  Glyphen, Abstände je Buchstabenpaar, Stilprofil. Ersetzt die drei Sätze aus Detailliert, wenn beides gemacht wird.
- Text je Sprache fest eingebaut, etwa eine A4-Seite, natürlich lesbar, so gebaut, dass jeder Buchstabe mehrfach
  und häufige in allen Positionen vorkommen. Eigener Text ist möglich.
- Bildschirm (Striche mit Zeit) und Papier (linierte Vorlage mit Eckmarken, Mittellinien aus dem Scan).
- **Genau vor vollständig**: Jeder Buchstabe kommt oft vor, also nur sichere Treffer übernehmen, Unsicheres zur
  Prüfung anbieten, wo sich Grenzen verschieben lassen. Ausgelassene, doppelte und durchgestrichene Wörter stören nicht.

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
  Perspektive, dünne Tinte bleibt erhalten (Lehre aus v1, siehe `tests/fixtures/v1/scan.js`, `loadGray`).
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

## 5a. Text platzieren

Tom, 27.12.: „Das Platzieren des Textes möglichst einfach machen.“ Grundsatz: Man sagt, wohin der Text soll, nicht in
welchen Millimetern. Zahlen gibt es nur im Pro-Modus und nie als einzigen Weg.

1. **Blatt wählen, lostippen.** Der Text läuft von selbst in sinnvollen Rändern und sitzt auf den Linien, wenn das
   Papier welche hat. Ohne weiteres Zutun ist das Ergebnis brauchbar.
2. **Irgendwo hinklicken und schreiben**, oder einen Rahmen aufziehen: Der Text bricht darin um. „Einpassen“ wählt die
   Größe so, dass er den Rahmen füllt, ohne überzulaufen, in lesbaren Grenzen. Reicht der Platz selbst dann nicht, fehlen
   ganze Zeilen am Ende, und das wird gemeldet. Anschriften werden kleiner, statt umzubrechen.
3. **Anlässe** mit fertigen Feldern: Brief (Absender, Empfänger, Datum, Betreff, Text, Gruß), Umschlag, Postkarte,
   Klappkarte, Etikett. Man füllt Felder aus, die Plätze stimmen (Fensterumschlag nach DIN 5008).
4. **Platte fotografieren** (Hauptweg, sobald das Papier schon etwas trägt oder nicht in der Ecke liegt). Papier auf die
   Matte legen, ein Handyfoto von oben mit allen vier Plattenecken, Bild hineinziehen. Die Ecken geben Maßstab und Lage in
   Maschinenkoordinaten (A2L laut Suite-Preset: Platte x −2,7 bis 332,3 und y −19,3 bis 327,2 mm), das aufgedruckte Raster
   der Matte findet die Platte, bestimmt die Rückseite und gleicht die Linsenverzeichnung aus, das Papier darauf wird als Blatt erkannt, auch gedreht und mehrere
   zugleich. Das Foto liegt maßstäblich unter dem Entwurf; erkannte Linien und Kästchen werden zu Plätzen, auf die man
   tippt. Es wird nie mitgezeichnet und verlässt den Browser nicht. Ecken und Blattrand lassen sich von Hand nachziehen,
   die geschätzte Abweichung in mm steht dabei. Ein gedreht liegendes Blatt behält seine Drehung (`Paper.rotation`).
   Fehlt die Platte im Bild, geht auch nur das Blatt (Lage dann über die Anlegeecke). Ist genau ein Papier sicher erkannt,
   geht es ohne weiteren Klick zurück in den Editor, aus dem man kam; bei mehreren genügt ein Tipp auf das Papier. Direkt im
   Foto zu schreiben bleibt für Formulare und mehrere Papiere. Von Hand gezogen werden die äußeren Ecken der ganzen Platte,
   vorn samt Griffleiste; Raster, Rand der Klebefläche und Stiftlinie liegen dabei live über dem Foto.
   Grund: Der A2L hat keine Kamera von oben (`support_birdseye: false`), und eine Website kommt nicht an die
   Druckerkamera. Das Foto über Bambu Handy landet erst in der Suite, also nach dem Entwurf, und bleibt die Gegenprobe.
5. **Schnell ausrichten**: Neun-Felder-Raster (oben links bis unten rechts) mit Randabstand, Einrasten an Rand, Mitte,
   Linien und anderen Ebenen, Pfeiltasten für feine Schritte.

**Wo der Stift nicht hinkommt**, steht immer auf dem Blatt: Schraffur, Kante und Maß, bei gedrehtem Papier mit gedreht,
Tinte darin rot wie im Export (A4 hoch hat hinten in der Vorgabe 44 mm). Neues landet im erreichbaren Teil. Liegt zu viel
außerhalb, nennt ein Hinweis, wie weit das Papier zu schieben oder dass es zu drehen ist. Einmal abschaltbar.

**Passt es auf dem echten Papier?** Es muss klar sein, wo das Blatt auf der Matte liegt: Anlegeecke wählen, die
Vorschau zeigt Matte und Blatt. „Lage einmessen“ zeichnet ein Kreuz auf ein Probeblatt; man misst zwei Abstände zum
Rand, trägt sie ein, und der Versatz gilt ab dann für alle Projekte an diesem Drucker (nur im `.lac`, die Sperre rechnet mit).

## 5b. Prüfblatt

Tom, 27.12.: eine Vorlage, um zu prüfen, wie gut die kopierte Schrift ist, mit festem Aufbau und vorgegebenem Text.

Ein Klick in der Handschrift-Übersicht erzeugt ein A4-Blatt, immer gleich aufgebaut, damit man Fassungen vergleichen kann:
1. **Vergleich**: drei Sätze, vom Drucker geschrieben, darunter je eine leere Zeile, in die man denselben Satz von Hand
   schreibt. Der erste Satz enthält jeden Buchstaben samt Umlauten und ß.
2. **Alphabet**: alle Zeichen einmal, Ergänztes (§4) mit kleinem Punkt markiert.
3. **Wiederholung**: Wörter mit vielen gleichen Buchstaben („nennen“, „Kaffeesatz“, „Mississippi“), zeigt Kopien.
4. **Verbindungen**: sch, ch, ck, tt, ei, st und Wörter damit.
5. **Alltag**: Datum, Adresse, Uhrzeit, Betrag, Gruß.
6. **Größen**: derselbe kurze Satz in 3, 4, 6 und 9 mm.
7. **Maß**: ein Winkel mit 50 mm Kantenlänge zum Nachmessen und die Stiftangabe.
Fußzeile: Schrift, Datum, Startwert, Einstellungen. Beschriftungen in kleiner Ein-Linien-Schrift, nicht in der eigenen.

**Auswerten.** Das ausgefüllte Blatt fotografieren und hineinziehen: Die Anwendung misst gedruckte gegen eigene Zeilen
(Neigung, Buchstabenhöhe, Buchstaben- und Wortabstand, Grundlinie, Buchstabenform) und nennt die größten Unterschiede in
Worten („Du schreibst 6 % enger und etwas steiler“). „Übernehmen“ passt das Stilprofil an, einzelne Buchstaben mit großer
Abweichung lassen sich gleich aus der eigenen Zeile ersetzen. Frühere Auswertungen bleiben zum Vergleich.

**Auch ohne Drucken**: dieselbe Seite als Vorschau, und ein Ratespiel, das eigene und erzeugte Wörter mischt: „Welches hast du
geschrieben?“ Keine Gesamtnote in Prozent: Eine Zahl für „Ähnlichkeit“ wäre erfunden.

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
  Isometrie, Maße, Schriftfeld, auf Wunsch Schnitt) oder als freies
  Raster (Drehfolge, eigene Ansichten), jede Ansicht mit eigenem Stil
  - Die technische Zeichnung füllt immer den beschreibbaren Bereich des Papiers. Lage, Größe und Drehung liegen fest und
    werden beim Zeichnen aus dem Papier abgeleitet (`src/engine/plot/fill.ts`), nicht gespeichert.
  - Der Maßstab ist der größte genormte, bei dem Ansichten und Außenmaße passen, bis zu zwei Stufen kleiner, wenn dadurch
    mehr Maße Platz finden. Ein zu großer von Hand wird gemeldet und ersetzt.
  - Maße: keine, Außenmaße oder alle (Vorgabe). Durchmesser, Radien, Lagen, Absätze, Tiefen, Senkungen, Fasen und Winkel
    werden am Modell erkannt, gleiche zusammengefasst. Jedes lässt sich ausschalten und an seiner Linie verschieben.
  - Eigene Maße entstehen durch Klicken auf Kreise, Kanten und Ecken. Der Wert wird immer am Modell gemessen, nie getippt.
  - Maße können einen eigenen Stift haben (`dimPen`); ohne bleibt es der der Zeichnung. Es ist weiterhin eine Ebene: Der
    Worker liefert zwei Strichgruppen, Farbe und Sichtbarkeit weist erst `dimInk` zu, darum zeichnet nur eine andere Breite
    neu. Zu den Maßen gehören Maß-, Hilfs- und Hinweislinien, Pfeile und Zahlen; Mittellinien, Rahmen und Schriftfeld zur
    Zeichnung. Das Auge der Maße (`dimsHidden`) behält Auswahl, Lage und Maßstab, „Keine“ ordnet das Blatt ohne Maße neu.
  - Was keinen Platz findet, steht in der Liste mit Hinweis statt übereinander auf dem Blatt.
  - Die Drehfolge füllt das Blatt beim Umschalten und lässt sich danach frei bewegen.
- Beschriftung wahlweise in der eigenen Handschrift

**Bestehende**: QR und Spotify bleiben zuverlässig lesbar (im Test wirklich dekodiert, mit der gewählten
Stiftbreite gezeichnet), QR mit mehreren Füllarten. Papier/Raster, Stift-Test, Formen, Raumfüller, Spirograph,
Labyrinth, Funktionsplotter, Stipple und Waveform bekommen bessere Vorgaben, sinnvolle Grenzen und Voreinstellungen.

**Neue**: Höhenlinien, Strömungsfelder, Joy-Division-Linien, Truchet-Kacheln, Voronoi, Harmonograph, Pflanzen
(L-System), Mandala, Umschläge und Karten mit Adressfeld für die eigene Handschrift. Lieber
weniger, die alle gut sind. Was nicht überzeugt, fliegt raus. Rausgeflogen: das Fadenbild aus einem Foto; auf
220 mm mit 0,4-mm-Stift ist kein Gesicht zu erkennen, auch mit 0,15 mm nicht.

## 6b. Stifte

Tom, 27.12.: mehrfarbige Schrift mit verschiedenen Stärken, Stift je Ebene einstellbar, Einstellungen auf andere
Ebenen übertragbar.

- **Stift** = Art, Breite, Farbe, Tempo. Vorlagen sind die Stifte der Bambu Suite: Fine Point 0,3/0,5/0,7, Gel
  0,5/1,0, Marker 1,0/2,5, Water Color 2,0/2,5, je mit den Farben der Suite. Eigene Stifte (Breite, Farbe, Name)
  gehen auch und werden im Projekt gespeichert.
- **Je Ebene** ein Stift. Übertragen: Stift kopieren und einfügen, Pipette von Ebene zu Ebene, auf alle markierten,
  auf alle Ebenen, „überall ersetzen“ (alle Ebenen und Textstellen mit diesem Stift). Alles in einem Schritt rückgängig.
- **Im Text** ein anderer Stift für markierte Stellen (Buchstabe, Wort, Zeile), dazu Automatik: je Zeile, je Wort,
  je Buchstabe im Wechsel oder zufällig aus einer Auswahl. Ändert man den Text, bleiben die Stellen an ihren Wörtern.
- **Strichstärke** über die Stiftbreite hinaus durch mehrere versetzte Züge mit demselben Stift, passend zur
  Breite. Zweitstrich mit eigenem Stift als Schatten oder Kontur.
- Die Vorschau zeigt echte Breite und Farbe. Flächen und Schraffuren richten sich nach der Breite.
- **Ausgabe**: Die Suite speichert den Stift je Objekt als `toolhead_setting` (Name der Vorlage) neben `color` am
  Objekt in `2D/2dmodel.json` und das Tempo als `KCPenDraw: { speed }` in `object_settings` (so in echten
  Suite-Dateien, FileVersion 01.03.00.00). v1 hat beides nie gesetzt. Eigene Stifte bekommen die nächstliegende
  Vorlage. `drawing_colors` in den `plate_settings` nennt bei mehreren Farben deren Reihenfolge. Je Stift ein Objekt je Ebene, nach Stift sortiert, damit wenig gewechselt wird; vor dem Export steht
  dort, welche Stifte in welcher Reihenfolge gebraucht werden. Wahlweise eine Datei je Stift.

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

**Bewegung.** Tom, 27.12.: moderne UI/UX-Standards, Mikrointeraktionen und Animationen, es soll sich hochwertig anfühlen.
- Jede Bewegung erklärt etwas: woher ein Bereich kommt, was sich geändert hat, dass etwas gespeichert ist. Sie
  antwortet sofort, lässt sich jederzeit unterbrechen und hält nie auf. Rückmeldung auf Druck unter 100 ms, Übergänge
  120 bis 240 ms, Federn nur bei Dingen, die man anfasst.
- Eigene Handschrift der Anwendung ist der Strich: Erfasste Buchstaben schreiben sich nach, nachgezeichnete Bilder ziehen
  sich Strich für Strich auf, der Export fährt den Stiftweg ab, Häkchen und leere Zustände sind gezeichnete Linien.
- Fein ausgearbeitet: Werkzeugwechsel, Ziehen und Umordnen von Ebenen, Einrasten mit kurzer Hilfslinie, Regler mit
  Wertanzeige am Griff und Ziehen auf dem Zahlenfeld, Zoom mit Schwung, Wechsel Einfach/Pro als zusammenhängender Umbau
  derselben Fläche, Rückgängig zeigt, was sich geändert hat.
- Beim Zeichnen und Ziehen hat die Bildrate Vorrang: 60 Bilder je Sekunde (120 auf dem iPad, wo möglich), nur `transform`
  und `opacity`, keine Bewegung in der Fläche unter dem Stift. `prefers-reduced-motion` ersetzt Wege durch
  Überblendungen, ohne dass etwas fehlt.

**Regeln.** Grün (`#00ae42`) bleibt der einzige Akzent der Bedienung; Tinte hat ihre eigenen Farben und
gehört aufs Papier. Keine Emojis als Symbole, keine Verläufe, kein Glas, keine Karten-Raster, keine
Hero-Zahlen. Jede Fläche hat Leer-, Lade- und Fehlerzustand. Tastaturbedienbar, sichtbarer Fokus,
Kontrast AA, `prefers-reduced-motion`. Ab 768 px Breite (iPad) voll bedienbar; auf dem Telefon Startseite,
Papier-Fotos und einfacher Modus. Startseite: Die Bühne ist ein Blatt, auf dem der eigene eingetippte Text
live geplottet wird. Texte schlicht, ohne Werbeton, Deutsch mit echten Umlauten und du-Anrede.

## 8a. Zwei Sprachen

Tom, 27.12.: Alles muss auch auf Englisch existieren, die gesamte Oberfläche und die Prüf- und Probetexte.
- Deutsch und Englisch sind gleichwertig. Vorgabe nach Browsersprache, sonst Englisch; umschaltbar ohne Neuladen und ohne
  Verlust. `lang` am Dokument stimmt.
- **Alles** heißt: Menüs, Hinweise, Fehlermeldungen, Tastenkürzel-Liste, Befehlssuche (findet in beiden Sprachen),
  Vorlesetexte für Screenreader, Startseite samt Titel und Vorschautext, Dateinamen-Vorschläge, Generatoren und ihre
  Regler, Anlässe, Papiervorlagen (PDF), Zeichensätze, Probetexte, Prüfblatt mit Auswertung in Worten, Ratespiel.
- Texte liegen in einem getippten Wörterbuch; ein fehlender Schlüssel ist ein Typfehler, ein fester Text im Code ein
  Lintfehler. Die Engine liefert Fehler und Meldungen als Schlüssel mit Werten oder als `Label`, nie als fertigen Satz in
  einer Sprache.
- Englisch wird geschrieben, nicht übersetzt: eigene Probetexte (jeder Buchstabe, häufige Verbindungen th, ing, ou, ea,
  Wörter the, and, you), Minimum ohne ß (30 Kästchen), Anlässe nach dortigem Brauch.
- Papier und Zahlen je Region: US Letter und Umschlag Nr. 10 neben A4 und DIN lang, Papiervorlagen und Prüfblatt auch in
  Letter; Dezimalzeichen und Datum nach Sprache; Maße bleiben in mm.
- Die Sprache der Oberfläche und die der Handschrift sind zwei Einstellungen: Man kann auf Englisch bedienen und Deutsch
  schreiben.
- Ende-zu-Ende-Tests und Bildschirmfotos laufen in beiden Sprachen; nichts wird abgeschnitten, weder Deutsch noch Englisch.
- README und SECURITY auf Englisch, README zusätzlich auf Deutsch.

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
   Zahlenbereich; endliche Zahlen; Schriften nur als TTF und OTF, Zeichenbereiche vor opentype.js geprüft; Bilder höchstens 50 Megapixel; STL-Dreieckszahl gegen Dateilänge. SVG nur
   lesen, nie in die Seite einhängen, nur erlaubte Elemente. Kein `innerHTML`, kein `eval`.
4. **Hänger**: schwere Arbeit im Worker mit Zeitgrenze und Abbruch, auch das Lesen fremder Dateien. Ein Blatt mit mehr als
   3 Millionen Punkten wird nicht gezeichnet, sondern gemeldet.
5. **Lieferkette**: exakte Versionen, Lockfile, keine Installationsskripte, Actions auf Commit-SHA gepinnt,
   minimale Rechte, Dependabot, CodeQL, `pnpm audit` in der CI, `SECURITY.md`, `THIRD_PARTY.md`.
6. **Daten**: IndexedDB statt localStorage, `navigator.storage.persist()`, Gesamtsicherung als Datei.
   Ausnahme: Bedienungseinstellungen (Thema, Sprache, Modus, Lineale, Bereiche) liegen in `localStorage` unter
   `handschrift-bedienung`, weil sie vor dem ersten Bild gelesen werden müssen. Darin steht nichts vom Inhalt.
   Zweite Ausnahme: Was beim Schließen der Seite noch nicht gespeichert war, liegt bis zum nächsten Start unter
   `handschrift-rest:…`, weil IndexedDB dann nicht mehr fertig wird. Unter `handschrift-offen` steht die Kennung des offenen
   Projekts; steht sie beim Start noch da, ist die Seite abgestürzt, und das Projekt öffnet sich nicht von selbst.
   v1-Daten (`hw_fonts`, Studio-Autospeicher) werden beim ersten Start übernommen und nicht gelöscht;
   alte `.handschrift` und `.handschrift.json` bleiben importierbar.

## 10. Wann es fertig ist

- Scan-Prüfstand: synthetische Seiten aus bekannten Strichen (Stiftbreite, Rauschen, Perspektive,
  Lichtverlauf, blaue und schwarze Tinte). v2 liegt bei mittlerem Abstand zur Wahrheit und bei der
  Strichzahl besser als v1 (`tests/fixtures/v1/scan.js`) auf denselben Seiten; die Zahlen stehen in `docs/PRUEFSTAND.md`.
- Textprobe-Prüfstand (`docs/PRUEFSTAND-TEXTPROBE.md`): Von den automatisch übernommenen Buchstaben sind mindestens
  98 % richtig zugeordnet, bei Druckschrift und bei verbundener Schrift; dazu der Anteil, der übernommen wird.
- `.lac` aus v2 enthält dieselben Dateien und Felder wie die aus v1.
- Ende-zu-Ende: erfassen (Bildschirm, Papier), Text schreiben, Zeichnung nachzeichnen, exportieren, neu
  laden, v1-Daten übernehmen; in Chromium und WebKit.
- Böse Dateien (XSS im Schriftnamen, `__proto__`, `NaN`, riesige Zahlen, SVG mit Skript, gelogene STL) werden
  sauber abgelehnt oder entschärft, je ein Test.
- Keine CSP-Verstöße und keine Konsolenfehler in den Ende-zu-Ende-Läufen.
