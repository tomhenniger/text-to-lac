# Prüfstand Prüfblatt

Stand 27.12.2026. Ein Programm schreibt die „eigenen“ Zeilen mit bekannter Abweichung, die Auswertung muss sie zurückgewinnen.
Danach wird übernommen und dasselbe Blatt noch einmal ausgewertet: Der Unterschied muss kleiner werden, ein zweites Übernehmen
darf kaum noch etwas ändern.

```sh
node tools/pruefstand/pruefblatt.ts              # alles; einzeln: werte, foto, zeilen
node tools/pruefstand/pruefblatt.ts abstimmen    # die Schriften, an denen eingestellt wird
node tools/pruefstand/pruefblatt-bild.ts docs/pruefstand
```

![Blatt aus dem Minimum, Punkte unter Ergänztem](pruefstand/pruefblatt-de.png)

Rot ist, was die Engine auf dem simulierten Foto als eigene Schrift erkannt hat:

![Gelesene eigene Zeilen](pruefstand/pruefblatt-gelesen.png)

## Ergebnis (Prüfmenge)

„Dieselbe Hand“ schreibt mit den Formen der Schrift und natürlicher Schwankung. „Andere Hand“ hat zusätzlich feste Eigenheiten
je Buchstabe; ihre mittlere Neigung, Weite und ihr Abstand weichen dadurch selbst etwas von der vorgegebenen Wahrheit ab. 1000
Einheiten beim Buchstabenabstand sind bei der üblichen Größe rund 3,3 bis 4,6 mm.

### Werte, dieselbe Hand, 25 Blätter; falsche Vorschläge für andere Formen: 0, nach dem Übernehmen 1

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,3 | 1,1 | 25 von 25 | 15 von 17 | 0 von 8 | 4 % | 0 von 15 |
| Größe (mm) | 0,02 | 0,05 | 25 von 25 | 10 von 10 | 0 von 15 | 1 % | 0 von 10 |
| Weite (Faktor) | 0,007 | 0,021 | 25 von 25 | 15 von 15 | 0 von 10 | 5 % | 0 von 15 |
| Buchstabenabstand (Einheiten) | 5 | 11 | 25 von 25 | 7 von 15 | 0 von 10 | 11 % | 0 von 7 |
| Wortabstand (Faktor) | 0,01 | 0,03 | 25 von 25 | 10 von 10 | 0 von 15 | 4 % | 0 von 10 |
| Zeilen steigen (mm auf 1 m) | 0,4 | 2,1 | 25 von 25 | nie, Vorgabe aus | 0 von 8 | – | – |

### Werte, andere Hand, 25 Blätter; falsche Vorschläge für andere Formen: 8, nach dem Übernehmen 1

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,5 | 1,3 | 25 von 25 | 16 von 17 | 0 von 8 | 4 % | 0 von 16 |
| Größe (mm) | 0,03 | 0,12 | 25 von 25 | 10 von 10 | 0 von 15 | 1 % | 0 von 10 |
| Weite (Faktor) | 0,015 | 0,037 | 19 von 25 | 15 von 15 | 3 von 10 | 5 % | 0 von 15 |
| Buchstabenabstand (Einheiten) | 6 | 33 | 21 von 25 | 5 von 15 | 2 von 10 | 9 % | 0 von 5 |
| Wortabstand (Faktor) | 0,03 | 0,07 | 24 von 25 | 10 von 10 | 0 von 15 | 6 % | 0 von 10 |
| Zeilen steigen (mm auf 1 m) | 1,0 | 3,2 | 22 von 25 | nie, Vorgabe aus | 0 von 8 | – | – |

### Foto, 60 Blätter

| Aufnahme | Tinte gelesen | davon echte Handschrift | Lagefehler | Zeilen erkannt | Zeit |
|---|--:|--:|--:|--:|--:|
| flach | 98,6 % | 97,8 % | 0,05 mm | 45 von 45 | 2,8 s |
| 1 mm gewölbt, Schatten | 98,6 % | 97,8 % | 0,05 mm | 45 von 45 | 4,1 s |
| 4 mm gewölbt | 98,3 % | 97,7 % | 0,08 mm | 45 von 45 | 3,4 s |
| dunkel, verwackelt | 98,3 % | 97,8 % | 0,05 mm | 45 von 45 | 2,3 s |

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,4 | 1,2 | 59 von 60 | 60 von 60 | – | 4 % | 0 von 60 |
| Größe (mm) | 0,03 | 0,11 | 60 von 60 | 60 von 60 | – | 2 % | 0 von 60 |
| Weite (Faktor) | 0,012 | 0,033 | 52 von 60 | 58 von 60 | – | 4 % | 0 von 58 |
| Buchstabenabstand (Einheiten) | 9 | 25 | 53 von 60 | – | 5 von 60 | – | – |
| Wortabstand (Faktor) | 0,03 | 0,08 | 55 von 60 | – | 1 von 60 | – | – |
| Zeilen steigen (mm auf 1 m) | 0,5 | 2,6 | 54 von 60 | nie, Vorgabe aus | 0 von 24 | – | – |

### Zeilen, 20 Blätter

| geschrieben | gewertet | angefangen | fremd | leer |
|---|--:|--:|--:|--:|
| ganz | 60 | 0 | 0 | 0 |
| ein Wort fehlt | 60 | 0 | 0 | 0 |
| halb | 0 | 60 | 0 | 0 |
| anderer Text | 2 | 0 | 58 | 0 |
| anderer Text 2 | 0 | 0 | 60 | 0 |
| Sätze vertauscht | 0 | 10 | 50 | 0 |

„Unterschied nach Übernehmen“ ist der Rest gegenüber vorher, nur bei echten, vorgeschlagenen Unterschieden. Auf den Fotos ist
die Wahrheit überall Neigung +6°, Weite 1,08 und Größe 1,10, mit blauem, schwarzem und grauem Stift, Deutsch und Englisch, A4 und
Letter.

## Wie gemessen wird

- Eingestellt auf EMSReadability, EMSTech, EMSElfin, EMSFelix, EMSAllure und den UJI-Schreibern `trn`; gemessen auf EMSNixish,
  EMSOsmotron, HersheySans1 und den Schreibern `tst`. Die geprüfte Schrift steht nie unter den Startvorlagen.
- Die Prüfmenge lief zweimal: Nach dem ersten Lauf waren die Fehlerbereiche zu eng und der Buchstabenabstand wurde zu oft
  vorgeschlagen. Beides wurde an der Abstimmmenge weiter gefasst, die Messung selbst blieb gleich.
- Das Foto ist gerendert: schräg, gedreht, mit Schatten, Rauschen, Unschärfe und Wölbung. Echte Fotos fehlen.
