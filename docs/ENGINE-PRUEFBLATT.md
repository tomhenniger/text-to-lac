# Engine: Prüfblatt

Schrift, Sprache, Startwert und Stift hinein, fertiges Dokument heraus; ein Foto des ausgefüllten Blatts hinein, Unterschiede
mit Unsicherheit heraus. Reine Rechnung in `src/engine/proof/`. Zahlen: `PRUEFSTAND-PRUEFBLATT.md`.

## Ablauf in der Oberfläche

```ts
import { START_FONTS } from './engine/align/types.ts';
import { pickGuesses, realWords } from './engine/proof/guess.ts';
import { applyReview } from './engine/proof/review.ts';
import { sampling } from './workers/client.ts';

const { doc, plan, missing, readable } = await sampling.run('proofSheet', { fontId, lang, format: 'A4', seed, pen, date: '2026-12-27' });
// doc ist ein gewöhnliches Dokument (Vorschau, Export). plan speichern: Ohne ihn lässt sich das Foto nicht auswerten.

const { plan: which, lines, review } = await sampling.run('proofReview', { file, plans, fonts: START_FONTS }, { onProgress, signal });
review.lines;    // je Satz: scored, partial, empty oder foreign; nur scored zählt
review.changes;  // Neigung, Größe, Weite, Abstände, Steigung: from, to, low, high, sure, suggested, label
review.glyphs;   // andere Formen (replace) und bisher Ergänztes (add), sure = vorab ankreuzen

const next = applyReview(font, review, { changes: ['slant', 'width'], glyphs: ['g'] }, new Date().toISOString());

const rounds = pickGuesses(review.words, face, seed);     // Ratespiel; aus einer Textprobe: realWords(result, strokes, size)
```

- **`plan` und `review` sind reine Daten.** Beide behalten, dann bleiben frühere Auswertungen vergleichbar. Die
  Oberfläche speichert sie je Schrift (`features/capture/test-sheet.tsx`).
- `readable: false` heißt: Der Stift ist zu hell oder zu breit, um das Foto auszuwerten. Vor dem Druck sagen.
- `label` ist der fertige Satz in beiden Sprachen, `UNITS` nennt die Einheit je Wert. Es gibt bewusst keine Gesamtnote.
- Gemessen wird gegen die Schrift von **heute**, nicht gegen den Stand beim Druck. Wer übernimmt und dasselbe Foto noch einmal
  auswertet, sieht deshalb nur noch den Rest.
- `suggested` ist bei steigenden Zeilen immer falsch: Eine schiefe Zeile ist selten gewollt. Übernommen wird sie als Höchstwert
  der zufälligen Steigung (`baselineDrift`), der Textsatz lässt Zeilen dann steigen und fallen.
- `applyReview` ändert eine Kopie. Weite streckt Formen, Laufweite und Paarabstände; Neigung und Abstände gehen ins
  Stilprofil; Größe steht als `size` (Versalhöhe in mm) in der Schrift. Bisher nutzt sie nur das Prüfblatt; die Oberfläche
  soll sie als Vorgabe für neue Texte nehmen.
- Fehler sind `EngineError` mit Text für die Oberfläche: `proof-unknown` (Bauplan fehlt), `proof-no-id`, `proof-no-markers`, dazu
  `scan-blurred`, `scan-corner-missing`, `scan-too-small`, `image-too-large`, `font-missing`.

## Aufbau

- **Querformat** (297 × 210 oder 279,4 × 215,9 mm). A4 hoch passt nicht in den Zeichenbereich von 300 × 255 mm. Quer stehen die
  drei Vergleichssätze in voller Breite, darunter zwei Spalten.
- Alles zeichnet **ein Stift**, auch Eckmarken (5 mm) und Kennung. Die Kennung unten in der Mitte trägt Format, Sprache und einen
  Fingerabdruck von 24 Bit; was auf dem Blatt steht, weiß der Bauplan.
- Vorgabe ist eine Versalhöhe von 3,25 mm oder `font.size`. Stößt etwas zusammen, entfallen erst Wörter in den unteren Abschnitten,
  dann wird die Schrift kleiner. Die Vergleichssätze bleiben immer ganz.
- Gleiche Schrift und gleicher Startwert ergeben genau dasselbe Blatt. Ändert sich der Aufbau, zählt `PROOF_LAYOUT` hoch.

## Wie es rechnet

1. **Lesen** (`scan.ts`): Eckmarken, Kennung (auch bei gewölbtem Papier), dann die Wölbung an den bekannten Strichen des Druckers messen.
   Deren Umgebung wird ausgeschnitten, was bleibt, ist die eigene Schrift. Von der Strichellinie
   bleibt nur stehen, was sichtbar mehr Tinte trägt als ein unberührter Strich.
2. **Beurteilen**: Die Zuordnung der Textprobe prüft je Zeile, ob dort der gedruckte Satz steht. Ist sie unsicher, entscheidet, wie
   gut die Formen zur Schrift passen. Ein ausgelassenes Wort stört nicht, ein halber Satz zählt nicht.
3. **Messen** (`fit.ts`): Eine gemeinsame Verzerrung (Weite, Neigung, Höhe) legt alle Formen der Schrift auf das Geschriebene. Einzelne
   andere Formen zählen dabei kaum. Der Fehlerbereich entsteht aus zufällig neu gezogenen Zeichen.
4. **Formen**: Was danach noch deutlich abweicht und sich in mehreren Belegen gleicht, wird als neue Form vorgeschlagen.
5. **Ratespiel** (`guess.ts`): Wort mit 3 bis 9 Buchstaben, echt und erzeugt in gleicher Größe. Formen aus genau diesem Wort und
   Ergänztes sind gesperrt, sonst zeigten beide Karten dieselbe Tinte. Reicht das Material nicht, kommen weniger Runden; im
   Versuch waren es nach einem ausgefüllten Blatt immer 6. Es braucht echte Wörter aus einer Auswertung (`review.words`) oder
   einer Textprobe (`realWords`), eine nur aus Einzelbuchstaben erfasste Schrift hat keine. „Ohne Drucken“ geht es also über
   die Textprobe. Die Wörter einer Auswertung liegen in der gespeicherten `review`.

## Schwächen

- **Kein echtes Foto und keine echte Hand gemessen.** Alle Zahlen stammen von simulierten Aufnahmen. Vor dem Ausliefern ein
  gedrucktes Blatt ausfüllen und einlesen.
- Verbundene Schrift: Ein verziertes Anfangswort kann die ganze Zeile als fremd erscheinen lassen (im Versuch mit EMSAllure
  3 von 84).
- Fremder Text wird selten für den Satz gehalten (im Versuch 4 von 360 Zeilen,
  alle in Druckschrift).
- **Nur eine ganze Zeile** auf dem Blatt wird in Druckschrift 139-mal von 150 erkannt, verbunden nur 103-mal; sonst heißt sie
  `foreign`. Die Oberfläche sollte dazu „nicht sicher erkannt“ sagen und um alle drei Sätze bitten. Mit einer Zeile werden
  Weite und Abstände erst bei doppelt so großem Unterschied vorgeschlagen. Unter 25 gut lesbaren Buchstaben gibt es
  keine Werte; bei einer Zeile kamen sie auf 123 von 150 Blättern in Druckschrift und auf 69 von 150 verbunden zustande.
- Verbundene Schrift: Halb geschriebene Sätze heißen selten `foreign` statt `partial` (3 von 60), gewertet werden sie nicht. Bei
  derselben Hand wurden in 25 Blättern 3 einzelne Formen zu Unrecht vorgeschlagen, nach dem Übernehmen erneut 3.
- `low` und `high` sind auf 95 % angelegt. Gemessen lag die Wahrheit auf Fotos bei Neigung und Größe in 99 % der Fälle darin, bei
  Weite und Abständen in 92 bis 93 %, bei der Steigung in 86 %.
- Wo Buchstaben die Strichellinie berühren, bleiben vereinzelt Zipfel bis 0,3 mm; ein Satzpunkt genau auf der Linie kann
  verloren gehen.
- Wie unruhig eine Grundlinie ist, wird nicht vorgeschlagen, nur ihre Steigung: Gemessen wurden 47 bis
  66 statt 25 Einheiten.
- Der Buchstabenabstand ist der unsicherste Wert, er teilt sich den Platz mit der Weite. Vorgeschlagen wird er erst ab gut 0,1 mm.
- Schreibt die Hand über den gedruckten Satz, fehlt dort ein Stück. Über den Blattrand hinaus wird nichts gelesen.
