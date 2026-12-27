# Prüfstand Textprobe

Stand 27.12.2026. Gefragt ist zuerst: Wie viele der **automatisch übernommenen** Buchstaben sind richtig? Ziel laut
SPEC: mindestens 98 %, bei Druckschrift und bei verbundener Schrift. Danach: Wie viel wird übernommen?

## Ergebnis (Prüfmenge)

| | Seiten | übernommen | davon richtig | streng gemessen | überhaupt richtig gelegt |
|---|---|---|---|---|---|
| **Druckschrift**, digital, Schriften | 18 | 95,4 % | **99,8 %** | 99,8 % | 98,4 % |
| **Druckschrift**, digital, echte Zeichen | 20 | 96,2 % | **99,8 %** | 99,8 % | 98,9 % |
| **Druckschrift**, Papier, Schriften | 18 | 61,9 % | **99,6 %** | 99,6 % | 91,2 % |
| **Druckschrift**, Papier, echte Zeichen | 20 | 86,7 % | **99,3 %** | 99,3 % | 96,8 % |
| **verbunden**, digital, Schriften | 18 | 40,6 % | **98,2 %** | 97,2 % | 92,7 % |
| **verbunden**, digital, echte Zeichen | 20 | 49,5 % | **99,7 %** | 99,7 % | 98,1 % |
| **verbunden**, Papier, Schriften | 18 | 24,3 % | **98,7 %** | 97,8 % | 89,8 % |
| **verbunden**, Papier, echte Zeichen | 20 | 37,0 % | **99,5 %** | 99,3 % | 95,1 % |

Im Mittel ist das Ziel überall erreicht. Streng gemessen liegt verbundene Schrift aus Schriften knapp darunter, ebenso einzelne Seiten. Die schlechtesten: HersheyScript1 verbunden mit
unpassender Startschrift 93,4 % (digital) und EMSNixish verbunden 93,3 % (Papier).

Nach Startvorlage, nur Schriften, jeweils übernommen / davon richtig:

| Start | Druck digital | Druck Papier | verbunden digital | verbunden Papier |
|---|---|---|---|---|
| ähnlich (gleicher Schrifttyp) | 96,8 / 99,8 % | 55,8 / 99,4 % | 41,2 / 98,2 % | 29,6 / 99,4 % |
| fremd (alle anderen Schriften, wie beim ersten Start) | 97,9 / 100,0 % | 56,3 / 99,8 % | 40,5 / 98,8 % | 21,3 / 98,6 % |
| schlecht (eine unpassende Schrift) | 91,7 / 99,6 % | 73,6 / 99,7 % | 40,2 / 97,8 % | 21,9 / 97,8 % |

Scanner und Telefonfoto (Neigung, 1 mm Wölbung, Schatten) liegen dicht beieinander: Druck 65,6 / 99,7 % und
58,3 / 99,5 %, verbunden 27,0 / 98,4 % und 21,5 / 99,0 %. Der Scan findet 98 bis 99 % der Tinte wieder.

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
- **Übernommen** heißt Sicherheit ab 0,97. Anteile beziehen sich auf alle Zeichen, die wirklich auf dem Blatt stehen.
- Testschrift und Startvorlage stammen nie aus derselben Quelle. „Eigen“ bei echten Zeichen: erste Sitzung als
  Vorlage, zweite auf der Seite.
- Abgestimmt und geeicht wurde auf EMSReadability, EMSTech, EMSElfin, EMSAllure, EMSFelix und den UJI-Schreibern `trn`,
  gemessen auf HersheySans1, EMSNixish, EMSOsmotron, HersheyScript1 und den Schreibern `tst`. Die digitale Prüfmenge
  lief zweimal, weil die Sicherheit für Papier neu geeicht wurde; nach dem zweiten Lauf blieb alles, wie es war.

```sh
node tools/pruefstand/textprobe.ts prüfen --per 2            # Schriften, digital
node tools/pruefstand/textprobe.ts prüfen --per 2 --papier   # Schriften, Papier
UJI=…/ujipenchars2.txt node tools/pruefstand/textprobe.ts prüfen --uji --per 10 [--papier]
```

## Texte

Nachgerechnet mit `coverage()`: Deutsch 1040, Englisch 1046 Zeichen. Alle Buchstaben, Ziffern und die üblichen
Satzzeichen kommen vor, jeder Kleinbuchstabe mindestens dreimal, häufige am Anfang, in der Mitte und am Ende.
