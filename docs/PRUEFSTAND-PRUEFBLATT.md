# Prüfstand Prüfblatt

Stand 27.12.2026. Ein Programm schreibt die „eigenen“ Zeilen mit bekannter Abweichung, die Auswertung muss sie zurückgewinnen.
Danach wird übernommen und dasselbe Blatt noch einmal ausgewertet: Der Unterschied muss kleiner werden, ein zweites Übernehmen
darf kaum noch etwas ändern.

```sh
node tools/pruefstand/pruefblatt.ts              # alles; einzeln: werte, foto, zeilen, gemischt
node tools/pruefstand/pruefblatt.ts verbunden    # eigene Zeilen in verbundener Schrift
node tools/pruefstand/pruefblatt.ts abstimmen    # die Schriften, an denen eingestellt wird
node tools/pruefstand/pruefblatt-bild.ts docs/pruefstand
```

![Blatt aus dem Minimum, Punkte unter Ergänztem](pruefstand/pruefblatt-de.png)

![Dasselbe auf Englisch, US Letter](pruefstand/pruefblatt-en.png)

Rot ist, was die Engine auf dem simulierten Foto als eigene Schrift erkannt hat:

![Gelesene eigene Zeilen](pruefstand/pruefblatt-gelesen.png)

## Ergebnis (Prüfmenge)

„Dieselbe Hand“ schreibt mit den Formen der Schrift und natürlicher Schwankung. „Andere Hand“ hat zusätzlich feste Eigenheiten
je Buchstabe; vermutlich verschieben sie Weite und Abstand auch im Mittel; getrennt gemessen ist das nicht. 100
Einheiten beim Buchstabenabstand sind bei 3,25 mm Versalhöhe knapp 0,5 mm.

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

### Foto, 75 Blätter

| Aufnahme | Tinte gelesen | davon echte Handschrift | Lagefehler | Zeilen erkannt | Zeit |
|---|--:|--:|--:|--:|--:|
| flach | 98,7 % | 99,5 % | 0,05 mm | 45 von 45 | 3,1 s |
| 1 mm gewölbt, Schatten | 98,7 % | 99,6 % | 0,05 mm | 45 von 45 | 2,6 s |
| 4 mm gewölbt | 98,5 % | 98,6 % | 0,08 mm | 45 von 45 | 3,3 s |
| hochkant gehalten | 98,7 % | 99,5 % | 0,05 mm | 45 von 45 | 6,3 s |
| dunkel, verwackelt | 98,6 % | 98,7 % | 0,05 mm | 45 von 45 | 6,9 s |

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,4 | 1,2 | 74 von 75 | 75 von 75 | – | 4 % | 0 von 75 |
| Größe (mm) | 0,04 | 0,12 | 75 von 75 | 75 von 75 | – | 2 % | 0 von 75 |
| Weite (Faktor) | 0,012 | 0,034 | 67 von 75 | 73 von 75 | – | 4 % | 0 von 73 |
| Buchstabenabstand (Einheiten) | 10 | 24 | 66 von 75 | – | 5 von 75 | – | – |
| Wortabstand (Faktor) | 0,03 | 0,07 | 71 von 75 | – | 1 von 75 | – | – |
| Zeilen steigen (mm auf 1 m) | 0,5 | 2,6 | 66 von 75 | nie, Vorgabe aus | 0 von 30 | – | – |

### Zeilen, 20 Blätter

| geschrieben | gewertet | angefangen | fremd | leer |
|---|--:|--:|--:|--:|
| ganz | 60 | 0 | 0 | 0 |
| ein Wort fehlt | 60 | 0 | 0 | 0 |
| halb | 0 | 60 | 0 | 0 |
| anderer Text | 4 | 0 | 56 | 0 |
| anderer Text 2 | 0 | 0 | 60 | 0 |
| Sätze vertauscht | 0 | 10 | 50 | 0 |

### Fotos mit nur einer ganzen Zeile, 200 Blätter

| geschrieben | gewertet | angefangen | fremd | leer |
|---|--:|--:|--:|--:|
| ganz | 139 | 0 | 11 | 0 |
| drei Wörter | 0 | 100 | 0 | 0 |
| anderer Text | 0 | 20 | 30 | 0 |
| leer | 0 | 0 | 0 | 300 |

Ausgewertet 123 von 150 Blättern mit Schrift; Neigung 0,8° daneben (90 %: 2,1°), falsche Vorschläge für andere Werte: 1

„Unterschied nach Übernehmen“ ist der Rest gegenüber vorher, nur bei echten, vorgeschlagenen Unterschieden. Auf den Fotos ist
die Wahrheit überall Neigung +6°, Weite 1,08 und Größe 1,10, mit blauem, schwarzem und grauem Stift, Deutsch und Englisch, A4 und
Letter.

## Verbundene Schrift (Prüfmenge)

Dieselben Prüfungen, die eigenen Zeilen echt verbunden geschrieben.

### Werte, dieselbe Hand, 25 Blätter; falsche Vorschläge für andere Formen: 3, nach dem Übernehmen 3

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,2 | 0,3 | 25 von 25 | 16 von 17 | 0 von 8 | 4 % | 0 von 16 |
| Größe (mm) | 0,01 | 0,04 | 25 von 25 | 10 von 10 | 0 von 15 | 1 % | 0 von 10 |
| Weite (Faktor) | 0,005 | 0,011 | 25 von 25 | 15 von 15 | 0 von 10 | 4 % | 0 von 15 |
| Buchstabenabstand (Einheiten) | 3 | 13 | 25 von 25 | 4 von 15 | 0 von 10 | 10 % | 0 von 4 |
| Wortabstand (Faktor) | 0,04 | 0,11 | 21 von 25 | 10 von 10 | 0 von 15 | 3 % | 0 von 10 |
| Zeilen steigen (mm auf 1 m) | 1,8 | 3,3 | 20 von 25 | nie, Vorgabe aus | 0 von 8 | – | – |

### Werte, andere Hand, 25 Blätter; falsche Vorschläge für andere Formen: 3, nach dem Übernehmen 0

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,4 | 1,1 | 25 von 25 | 15 von 17 | 0 von 8 | 5 % | 0 von 15 |
| Größe (mm) | 0,03 | 0,09 | 25 von 25 | 10 von 10 | 0 von 15 | 2 % | 0 von 10 |
| Weite (Faktor) | 0,014 | 0,033 | 22 von 25 | 15 von 15 | 1 von 10 | 6 % | 0 von 15 |
| Buchstabenabstand (Einheiten) | 8 | 24 | 25 von 25 | 6 von 15 | 0 von 10 | 14 % | 0 von 6 |
| Wortabstand (Faktor) | 0,04 | 0,12 | 22 von 25 | 10 von 10 | 1 von 15 | 5 % | 0 von 10 |
| Zeilen steigen (mm auf 1 m) | 1,1 | 2,2 | 23 von 25 | nie, Vorgabe aus | 0 von 8 | – | – |

### Foto, 75 Blätter

| Aufnahme | Tinte gelesen | davon echte Handschrift | Lagefehler | Zeilen erkannt | Zeit |
|---|--:|--:|--:|--:|--:|
| flach | 98,5 % | 99,6 % | 0,05 mm | 45 von 45 | 2,8 s |
| 1 mm gewölbt, Schatten | 98,4 % | 99,5 % | 0,06 mm | 44 von 45 | 2,4 s |
| 4 mm gewölbt | 98,0 % | 98,7 % | 0,08 mm | 45 von 45 | 2,7 s |
| hochkant gehalten | 98,4 % | 99,5 % | 0,06 mm | 45 von 45 | 3,9 s |
| dunkel, verwackelt | 98,0 % | 99,1 % | 0,06 mm | 45 von 45 | 3,0 s |

| Wert | Fehler, Mitte | 90 % | Wahrheit im Bereich | echter Unterschied vorgeschlagen | falsch vorgeschlagen | Unterschied nach Übernehmen | danach noch ein Vorschlag |
|---|--:|--:|--:|--:|--:|--:|--:|
| Neigung (Grad) | 0,3 | 1,0 | 75 von 75 | 75 von 75 | – | 3 % | 0 von 75 |
| Größe (mm) | 0,05 | 0,13 | 74 von 75 | 75 von 75 | – | 2 % | 0 von 75 |
| Weite (Faktor) | 0,010 | 0,025 | 71 von 75 | 75 von 75 | – | 4 % | 0 von 75 |
| Buchstabenabstand (Einheiten) | 6 | 15 | 74 von 75 | – | 1 von 75 | – | – |
| Wortabstand (Faktor) | 0,04 | 0,09 | 68 von 75 | – | 2 von 75 | – | – |
| Zeilen steigen (mm auf 1 m) | 1,1 | 2,8 | 63 von 75 | nie, Vorgabe aus | 0 von 30 | – | – |

### Zeilen, 20 Blätter

| geschrieben | gewertet | angefangen | fremd | leer |
|---|--:|--:|--:|--:|
| ganz | 60 | 0 | 0 | 0 |
| ein Wort fehlt | 60 | 0 | 0 | 0 |
| halb | 0 | 57 | 3 | 0 |
| anderer Text | 0 | 0 | 60 | 0 |
| anderer Text 2 | 0 | 0 | 60 | 0 |
| Sätze vertauscht | 0 | 10 | 50 | 0 |

### Fotos mit nur einer ganzen Zeile, 200 Blätter

| geschrieben | gewertet | angefangen | fremd | leer |
|---|--:|--:|--:|--:|
| ganz | 103 | 0 | 47 | 0 |
| drei Wörter | 0 | 100 | 0 | 0 |
| anderer Text | 0 | 15 | 35 | 0 |
| leer | 0 | 0 | 0 | 300 |

Ausgewertet 69 von 150 Blättern mit Schrift; Neigung 0,6° daneben (90 %: 1,6°), falsche Vorschläge für andere Werte: 2

## Wie gemessen wird

- Eingestellt auf EMSReadability, EMSTech, EMSElfin, EMSFelix und den UJI-Schreibern `trn`; gemessen auf EMSNixish,
  EMSOsmotron, HersheySans1 und den Schreibern `tst`. Die geprüfte Schrift steht nie unter den Startvorlagen.
- Die Prüfmenge lief viermal. Danach geändert wurden: die Fehlerbereiche (zu eng) und der Buchstabenabstand (zu oft
  vorgeschlagen), das Entfernen der Strichellinie (Reste an Buchstaben, gesehen auch an EMSNixish und zwei `tst`-Schreibern),
  zuletzt Blätter mit nur einer ganzen Zeile (zu oft fremd, Weite und Abstände zu oft vorgeschlagen). Die Schwellen kamen jedes
  Mal aus der Abstimmmenge, ganz unberührt ist die Prüfmenge damit nicht mehr.
- Ein zusätzlicher Versuch außerhalb dieses Programms: Bei der verzierten Schrift EMSAllure galten 3 von 84 richtig
  geschriebenen Zeilen als fremd.
- „Wahrheit im Bereich“ auf den 150 Fotos beider Schriftarten: Neigung und Größe je 149, Weite 138, Buchstabenabstand 140,
  Wortabstand 139, Steigung 129. Der Bereich von 95 % gilt also nur für Neigung und Größe.
- Das Foto ist gerendert: schräg, gedreht, mit Schatten, Rauschen, Unschärfe und Wölbung. Echte Fotos fehlen.
