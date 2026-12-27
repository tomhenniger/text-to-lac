# Engine: Textprobe

Bekannter Text und geschriebene Striche hinein, Zuordnung mit Sicherheit heraus. Reine Rechnung in
`src/engine/align/`, Papier in `src/engine/scan/sample.ts`. Zahlen: `PRUEFSTAND-TEXTPROBE.md`.

## Ablauf in der Oberfläche

```ts
import { harvest } from './engine/align/harvest.ts';
import { coverage, PROBE_TEXTS, SHORT_TEXTS, WORTHWHILE } from './engine/align/texts.ts';
import { START_FONTS } from './engine/align/types.ts';
import { joinSamplePages } from './engine/scan/sample.ts';
import { sampling } from './workers/client.ts';

const text = SHORT_TEXTS.de;                                // drei bis vier Zeilen; PROBE_TEXTS füllt eine Seite
const { missing, rare } = coverage(ownText, 'de');           // Rückmeldung zu eigenem Text

// Papier: Beiblatt mit Text, dann linierte Seiten. Reihenfolge der Fotos ist egal.
const pdf = await sampling.run('sampleTemplate', { text, lang: 'de', format: 'A4' });
const pages = [];
for (const file of files) pages.push(await sampling.run('scanSample', { file }));
const written = joinSamplePages(pages);
// Bildschirm: const written = { strokes: [{ points, t, pressure }] }, in mm, y nach unten.

let result = await sampling.run('align', { text, ...written, fonts: [fontId, ...START_FONTS] }, { onProgress, signal });

// Prüfansicht
result = await sampling.run('alignEdit', { type: 'boundary', word: 3, letter: 1, at: [82.4, 51] });
result = await sampling.run('alignEdit', { type: 'confirm', word: 3, letter: 1 });   // auch 'reject', 'reset'
result = await sampling.run('alignEdit', { type: 'refine' });                        // aus Bestätigtem lernen

const { font, added, without } = harvest(result, written.strokes, base, {
  lang: 'de', source: 'paper', id: 'probe1', now: new Date().toISOString(),
});
```

- `result.words[i].letters[k]` hat `char`, `status`, `confidence`, `joined` und `pieces` (Strich, Anfang, Ende in mm
  Weglänge). `strokesOf(pieces, strokes)` aus `align/pieces.ts` macht daraus Linien zum Zeichnen.
- `status`: `sure` wird übernommen, `check` geht in die Prüfansicht, `missing` fehlt auf dem Blatt, `confirmed` und
  `rejected` hat ein Mensch entschieden. Entschiedenes bleibt bei `refine` unangetastet.
- `letter.edge` ist die Grenze nach dem Buchstaben als Strecke von oben nach unten, in Schreibneigung. So zeichnen, nicht senkrecht.
- `WORTHWHILE` nennt die Buchstabenzahl, ab der sich eine Textprobe lohnt (`print` 70, `joined` 150, mit erfasstem Minimum). Darunter
  ehrlich sagen, dass wenig dazukommt. Das Minimum gehört als `fontId` an die erste Stelle von `fonts`.
- `boundary` setzt die Grenze **nach** dem Buchstaben an die Stelle `at`. Ein Eingriff rechnet nur das Wort neu (rund
  5 ms), `refine` alle Wörter (unter 0,5 s), die erste Zuordnung einer Seite dauert 3 bis 8 s.
- `sampling` behält den Stand im Worker. Nach Abbruch oder Zeitgrenze ist er weg: `alignEdit` meldet dann `align-gone`.
  Merk dir die Eingriffe und gib sie `align` als `edits` mit.
- `harvest` nimmt nur `sure` und `confirmed`, je Buchstabe und Lage höchstens drei gute und möglichst verschiedene
  Formen, dazu Verbindungen und Wörter als eigene Glyphen und den Stil. Dieselbe `id` noch einmal ersetzt die alten Formen.
  Abstände je Buchstabenpaar stehen in `font.pairs` und wirken im Textsatz; bei wenigen Belegen nur zum Teil.
  `without` nennt Zeichen ohne sicheren Treffer.
- Fehler sind `EngineError` mit Text für die Oberfläche: `align-no-text`, `align-no-ink`, `align-too-large`,
  `align-bad-number`, `scan-not-sample`, `scan-sample-empty`; `scan` meldet bei einer Textprobe-Seite `scan-is-sample`.

## Wie es rechnet

Zeilen, x-Höhe und Neigung schätzen; Striche in kleine Stücke teilen; Stücke mit Startvorlagen vergleichen
(Lage und Richtung der Tinte, unabhängig von Schreibreihenfolge); die beste Folge über die ganze Seite suchen, wobei Wörter
fehlen und Tinte übrig bleiben darf. Danach lernt es acht Runden lang die eigenen Formen, immer nur aus anderen Zeilen, damit
sich kein Fehler selbst bestätigt.

## Schwächen

- **Fortlaufende verbundene Handschrift eines Menschen ist nicht gemessen.** Vor dem Ausliefern mit zwei, drei echten
  Blättern prüfen.
- Verbundene Schrift liefert weniger: digital 38 bis 47 %, vom Papier 23 bis 35 % der Buchstaben ohne Nachfrage. In
  Stichproben blieben je Seite 1 bis 10 Kleinbuchstaben ohne sichere Form, meist seltene und Umlaute. Dafür ist die Prüfansicht da.
- Enge, kleine Schrift mit dickem Stift verschmilzt auf dem Papier. Ein feiner Stift hilft; auf dem Bildschirm
  tritt das nicht auf.
- Kurze Texte ohne erfasstes Minimum lernen wenig: Bei 277 Zeichen echter Druckschrift galten je Seite 0 bis 30 % der Buchstaben als
  sicher.
- Der Kurztext (rund 200 Zeichen) lohnt sich nur mit erfasstem Minimum und abgesetzten Buchstaben: digital 95,8 % übernommen,
  davon alle richtig (5 Seiten, echte Zeichen), vom Papier 80,7 / 97,9 % (3 Seiten). Verbunden sind es nur 35 und 27 %, ein Drittel der
  Buchstaben bleibt ohne Form. Nachmessen: `node tools/pruefstand/textprobe.ts prüfen --uji --start minimum --länge kurz [--papier]`.
- Wer große Teile streicht und neu anfängt, bekommt eine falsche Zuordnung mit niedriger Sicherheit. Besser ein neues Blatt.
- Über 4 mm Wölbung ist die Seitenkennung unlesbar. Es kommt eine Fehlermeldung, kein falsches Ergebnis. Das gilt für die
  Kästchenseiten genauso.
- Seitliche Verzerrung misst die linierte Seite nicht, sie hat keine senkrechten Linien.
- Übernommene Buchstaben aus verbundener Schrift tragen manchmal einen Rest der Verbindung oder eine kleine Lücke. In der
  Schriftübersicht aussortieren.
- Eine Seite wird am Stück mit 14 Pixeln je mm gelesen. Speicher und Zeit auf dem iPad sind nicht gemessen.
- Zeit und Druck der Striche werden angenommen, aber nicht ausgewertet.
