# Prüfstand: v1 gegen v2

Stand 27.12.2026. Neu messen mit `pnpm pruefstand` (rund 40 Sekunden, Bilder landen in `.pruefstand/`).

**v2 liegt auf jeder Seite näher an der Wahrheit als v1, trifft die Strichzahl besser und findet jedes geschriebene
Zeichen.**

### Handschrift einlesen

| Seite | gefunden v1 | v2 | Abstand v1 (mm) | v2 | 95 % v1 (mm) | v2 | Strichfehler v1 | v2 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Scanner 300 dpi, schwarz 0,5 mm | 96/96 | 96/96 | 0,081 | **0,023** | 0,24 | **0,09** | 0,98 | **0,69** |
| Foto, schwarz 0,5 mm | 93/95 | 95/95 | 0,105 | **0,028** | 0,43 | **0,10** | 1,16 | **0,56** |
| Foto mit Schatten, blau 0,4 mm | 96/96 | 96/96 | 0,078 | **0,025** | 0,23 | **0,10** | 1,01 | **0,72** |
| Fineliner blau 0,25 mm, Raumlicht | 96/96 | 96/96 | 0,098 | **0,013** | 0,40 | **0,04** | 2,64 | **0,60** |
| Foto 24 Megapixel, schwarz 0,4 mm | 43/47 | 47/47 | 0,362 | **0,010** | 1,12 | **0,03** | 0,47 | **0,04** |
| Filzstift 0,8 mm, Schreibschrift | 96/96 | 96/96 | 0,109 | **0,037** | 0,37 | **0,15** | 0,99 | **0,32** |
| Gewölbtes Blatt, blau 0,5 mm | 95/95 | 95/95 | 0,404 | **0,029** | 1,17 | **0,11** | 0,83 | **0,56** |
| Kopfüber, kleine Auflösung | 96/96 | 96/96 | 0,108 | **0,019** | 0,60 | **0,07** | 0,38 | **0,34** |
| **Alle** | 711/717 | 717/717 | 0,168 | **0,023** | 0,57 | **0,09** | 1,06 | **0,48** |

Leere Kästchen mit erfundenem Zeichen: v1 0, v2 0. Rechenzeit je Seite (sechs zugleich): v1 7,9 s, v2 5,8 s.

### Zeichnungen nachzeichnen

| Zeichnung | Striche wahr | v1 | v2 | Abstand v1 (mm) | v2 | 95 % v1 (mm) | v2 | Zittern wahr (°/mm) | v1 | v2 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Kreise, Schlaufen, Kreuzungen (0,5 mm, Scan) | 8 | 22 | **10** | 0,089 | **0,016** | 0,19 | **0,04** | 4 | 31 | 4 |
| Kreuzschraffur im 2-mm-Raster (0,4 mm, Foto) | 136 | 1850 | **220** | 0,095 | **0,022** | 0,24 | **0,07** | 0 | 26 | 4 |
| Dicke und dünne Linien (0,2 bis 1,4 mm, Foto) | 8 | 55 | **11** | 0,145 | **0,019** | 0,35 | **0,04** | 4 | 28 | 4 |
| Drei Stifte: schwarz, rot, blau (Foto) | 8 | 23 | **10** | 0,088 | **0,016** | 0,19 | **0,04** | 4 | 32 | 4 |

## So wird gemessen

- Bekannte Striche (Ein-Linien-Schriften mit Zittern, Neigung und Größenschwankung) werden auf die gedruckte
  v1-Vorlage geschrieben und als Foto berechnet: Stiftbreite, Perspektive, Wölbung, Lichtverlauf, Rauschen,
  Unschärfe, blaue oder schwarze Tinte. Beide Verfahren bekommen dasselbe Bild. v1 läuft unverändert aus
  `tests/fixtures/v1/scan.js`.
- **Abstand**: mittlerer Abstand in mm in beide Richtungen. Fehlendes und Erfundenes zählen gleich. „95 %“ ist
  der Wert, unter dem 95 % der Punkte liegen. v1 rückt Zeichen links bündig, darum wird für beide die beste
  waagerechte Lage gesucht.
- **Strichfehler**: mittlere Abweichung der Strichzahl je Zeichen.
- v1 merkt sich das Kästchen nicht. Je Zeichen zählt die Form, die am besten passt, zugunsten von v1.
- Beim Nachzeichnen bekommt v1 das Bild schon entzerrt, weil es das selbst nicht kann. **Zittern** ist die
  Richtungsänderung je mm; nahe am wahren Wert heißt glatt.

## Kurze Ansätze

Serifen und ähnliche Ansätze schreibt die Hand oft mit, ohne abzusetzen: hin und auf derselben Linie zurück. Im Bild
ist der Rückweg nicht zu sehen, v2 zählte dort zuerst eigene Striche und lag auf der Seite „Foto, schwarz“ mit 1,44
schlechter als v1 (1,16). Jetzt fährt `src/engine/scan/fold.ts` Querstriche bis 0,4 und Ansätze bis 0,2 Versalhöhen
mit. Das spart beim Schreiben auch das Absetzen; dafür liegt auf diesen kurzen Stücken zweimal Tinte.

## Bilder

Je Zeichen: v1, v2, v2 über dem Foto. Grau ist die wahre Tinte, jede Farbe ein Strich.

![Filzstift, Schreibschrift](pruefstand/handschrift.png)

Kreuzschraffur, links v1, rechts v2.

![Kreuzschraffur](pruefstand/schraffur.png)

## Was v2 noch nicht gut kann

- Kreuzen sich drei Linien fast in einem Punkt, kann ein Strich dort in die falsche Richtung weiterlaufen.
- In dichter, spitzwinkliger Kreuzschraffur brechen Linien, vor allem am Rand, wo zwei Enden aufeinandertreffen.
- Sehr kurze echte Verbindungen, etwa der Steg im „K“, können in der Kreuzung aufgehen.
- Alle Seiten sind berechnet. Echte Fotos mit Knicken, Fingern im Bild oder ausgefransten Filzstiften sind nicht
  Teil der Messung.
