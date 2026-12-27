# Prüfstand Textprobe

Stand 27.12.2026. Gefragt ist zuerst: Wie viele der **automatisch übernommenen** Buchstaben sind richtig? Ziel laut
SPEC: mindestens 98 %, bei Druckschrift und bei verbundener Schrift. Danach: Wie viel wird übernommen?

## Ergebnis (Prüfmenge)

| | Seiten | übernommen | davon richtig | streng gemessen | überhaupt richtig gelegt |
|---|---|---|---|---|---|
| **Druckschrift**, digital, Schriften | 18 | 96,9 % | **99,6 %** | 99,6 % | 98,4 % |
| **Druckschrift**, digital, echte Zeichen | 20 | 98,1 % | **99,7 %** | 99,7 % | 98,9 % |
| **Druckschrift**, Papier, Schriften | 18 | 63,6 % | **99,7 %** | 99,6 % | 91,2 % |
| **Druckschrift**, Papier, echte Zeichen | 20 | 88,3 % | **99,3 %** | 99,3 % | 96,8 % |
| **verbunden**, digital, Schriften | 18 | 38,4 % | **98,2 %** | 97,4 % | 92,9 % |
| **verbunden**, digital, echte Zeichen | 20 | 47,0 % | **99,6 %** | 99,6 % | 98,2 % |
| **verbunden**, Papier, Schriften | 18 | 23,1 % | **98,5 %** | 97,8 % | 89,8 % |
| **verbunden**, Papier, echte Zeichen | 20 | 34,6 % | **99,4 %** | 99,3 % | 95,1 % |

Im Mittel ist das Ziel überall erreicht. Streng gemessen liegt verbundene Schrift aus Schriften knapp darunter, ebenso einzelne Seiten.

Nach Startvorlage, nur Schriften, jeweils übernommen / davon richtig:

| Start | Druck digital | Druck Papier | verbunden digital | verbunden Papier |
|---|---|---|---|---|
| ähnlich (gleicher Schrifttyp) | 98,3 / 99,6 % | 57,2 / 99,6 % | 38,2 / 97,9 % | 27,6 / 99,5 % |
| fremd (alle anderen Schriften, wie beim ersten Start) | 99,0 / 99,8 % | 58,3 / 99,7 % | 39,8 / 98,5 % | 20,8 / 97,9 % |
| schlecht (eine unpassende Schrift) | 93,6 / 99,4 % | 75,2 / 99,8 % | 37,1 / 98,0 % | 20,7 / 97,7 % |

Scanner und Telefonfoto (Neigung, 1 mm Wölbung, Schatten) liegen dicht beieinander: Druck 67,5 / 99,6 % und
59,6 / 99,7 %, verbunden 25,9 / 98,3 % und 20,2 / 98,7 %. Der Scan findet 98 bis 99 % der Tinte wieder.

## Kurze Texte

Drei bis vier Zeilen sind der Normalfall. Gemessen mit erfasstem Minimum (a bis z aus der ersten Sitzung) als Startvorlage, die Seite
aus der zweiten Sitzung desselben Menschen, je 10 Seiten. „Mit Form“ ist der Anteil der Kleinbuchstaben des Texts, die
mindestens eine sichere neue Form bekommen.

| Text | Druck: übernommen | richtig | mit Form | verbunden: übernommen | richtig | mit Form |
|---|---|---|---|---|---|---|
| 8 Wörter | 58,2 % | 100,0 % | 65,0 % | 16,5 % | 100,0 % | 24,7 % |
| 15 Wörter | 86,3 % | 100,0 % | 89,5 % | 22,6 % | 99,4 % | 42,0 % |
| 25 Wörter | 94,6 % | 99,6 % | 96,7 % | 31,8 % | 99,7 % | 68,1 % |
| 60 Wörter | 97,1 % | 99,7 % | 98,0 % | 41,5 % | 99,9 % | 81,2 % |
| 100 Wörter | 97,6 % | 99,8 % | 99,6 % | 45,8 % | 99,7 % | 92,0 % |
| **Kurztext** (`SHORT_TEXTS`, rund 160 Buchstaben) | 96,8 % | 99,9 % | 97,7 % | 37,5 % | 99,5 % | 73,8 % |
| **Kurztext vom Papier** | 83,1 % | 99,6 % | 91,9 % | 30,2 % | 99,0 % | 63,1 % |

**Ab wann es sich lohnt** (`WORTHWHILE`): in Druckschrift ab rund 70 Buchstaben, das sind etwa 15 Wörter; verbunden ab rund 150
Buchstaben, also drei bis vier Zeilen. Das gilt nur mit erfasstem Minimum. Ohne eigene Vorlage bleibt es bei
0 bis 30 % je kurzer Seite (siehe NIST unten).

## Gewölbtes Papier

Die Seitenkennung wird bei Kästchen- und linierten Seiten bis 4 mm Wölbung gelesen (vorher 1,2 mm). Der Restfehler liegt dann im
Mittel unter 0,1 mm, höchstens bei 0,2 mm.

![Verbundene Schrift vom simulierten Foto, fremde Startschriften](pruefstand/textprobe.png)

Verbundene Schrift vom Foto: kräftig = übernommen, dünn = zur Prüfung, grau = übergangen (Doppeltes, Gestrichenes),
rot = falsch. Bild eines Falls: `node tools/pruefstand/textprobe-bild.ts 25033 bild.svg`.

## Was simuliert ist und was echt

**Fortlaufende verbundene Handschrift eines Menschen ist nicht gemessen.** Es fand sich kein frei lizenzierter
Datensatz mit Strichen und Buchstabengrenzen (IAM-OnDB ist nicht frei, BRUSH nur für nichtkommerzielle Forschung).
Die Zahlen oben stammen aus Seiten, die ein Programm geschrieben hat:

- **Schriften**: Hershey- und EMS-Strichschriften, je Schreiber verformt (Neigung −10 bis 16°, Laufweite,
  Wortabstand, feste Eigenheiten, Schwankung von Mal zu Mal, schiefe Zeilen), mit ausgelassenen, doppelten,
  gestrichenen und getrennten Wörtern, falschen Buchstaben und nachgesetzten Punkten. Die Hälfte der digitalen Seiten
  kommt wie aus einem Scan: Striche geteilt, ohne Reihenfolge und Richtung.
- **Echte Zeichen**: UJIpenchars2 (UCI, CC BY 4.0), einzelne Buchstaben von 10 Menschen mit dem Stift geschrieben.
  Zu Wörtern gesetzt und verbunden hat sie das Programm. Der Datensatz liegt nicht im Repo.
- **Papier**: Dieselben Seiten stehen auf der linierten Vorlage, werden als Bild gerendert und mit der Einlese-Strecke
  der Anwendung gelesen. Ein echtes Foto eines echten Blatts war nicht dabei.

**Echte fortlaufende Schrift, nur angesehen:** zwölf Seiten aus NIST SD19 (gemeinfrei, 300 dpi, der Vorspann der
Verfassung von zwölf Menschen geschrieben; meist Druckschrift, drei Seiten teils verbunden). Grenzen sind dort nicht verzeichnet, also gibt es keine Prozentzahl.
Nach Augenschein stimmen elf Seiten bis auf einzelne Wörter, auch die teils verbundenen. Auf der zwölften hatte der Schreiber nach zwei gestrichenen Zeilen
neu begonnen; dort ist die Zuordnung falsch, übernommen wurde nichts. Weil der Text kurz ist (277 Zeichen),
gelten je Seite 0 bis 30 % der Buchstaben als sicher. Der gedruckte Rahmen wurde vorher entfernt; mit ihm blieb auf
manchen Seiten eine ganze Zeile unzugeordnet.

## Wie gemessen wird

- **Richtig**: Das Stück besteht zu mindestens 90 % aus Tinte genau dieses geschriebenen Zeichens und enthält
  mindestens 85 % davon. Gestrichenes zählt nie als richtig.
- An Verbindungen ist die Grenze Ansichtssache. Bis zu 0,7 x-Höhen auf dem verbindenden Strich zählen deshalb nicht
  mit, „streng“ sind es 0,3.
- **Übernommen** heißt Sicherheit ab 0,96 bei frei stehenden Buchstaben, sonst ab 0,98 (`isSure`). Anteile beziehen sich auf alle Zeichen, die wirklich auf dem Blatt stehen.
- Testschrift und Startvorlage stammen nie aus derselben Quelle. „Eigen“ bei echten Zeichen: erste Sitzung als
  Vorlage, zweite auf der Seite.
- Abgestimmt und geeicht wurde auf EMSReadability, EMSTech, EMSElfin, EMSAllure, EMSFelix und den UJI-Schreibern `trn`,
  gemessen auf HersheySans1, EMSNixish, EMSOsmotron, HersheyScript1 und den Schreibern `tst`. Die Sicherheit ist
  zweimal neu geeicht worden, zuerst für Papier, dann für kurze Texte; die Prüfmenge lief danach jeweils neu. Die geteilte
  Schwelle entstand, weil eine gemeinsame bei 0,96 verbundene Papierschrift auf 97,0 % drückte.

```sh
node tools/pruefstand/textprobe.ts prüfen --per 2            # Schriften, digital
node tools/pruefstand/textprobe.ts prüfen --per 2 --papier   # Schriften, Papier
UJI=…/ujipenchars2.txt node tools/pruefstand/textprobe.ts prüfen --uji --per 10 [--papier]
… --start minimum --länge kurz                               # Kurztext mit Minimum; statt kurz auch eine Wortzahl
```

## Texte

Nachgerechnet mit `coverage()`: Deutsch 1040, Englisch 1046 Zeichen. Alle Buchstaben, Ziffern und die üblichen
Satzzeichen kommen vor, jeder Kleinbuchstabe mindestens dreimal, häufige am Anfang, in der Mitte und am Ende. Die Kurztexte enthalten je rund
160 Buchstaben und alle Kleinbuchstaben.
