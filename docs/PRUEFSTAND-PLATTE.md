# Prüfstand: Foto der Platte

Stand 27.12.2026. Neu messen:

- `pnpm platte` – nachgebaute Fotos, Bilder landen in `.pruefstand/`; `pnpm platte 200 90` lost ab Nummer 200 neunzig aus.
- `pnpm platte --fotos <ordner> [bilder-ordner]` – die beiden echten Fotos mit je 39 Fällen (braucht ImageMagick). Die Fotos
  liegen nicht im Repo, im Skript steht nur die gemessene Lage. Bilder entstehen nur, wenn ein Ordner dafür genannt ist.

## Echte Fotos

**Geprüft an genau zwei Aufnahmen** mit dem Handy (5712 × 4284 px), je ein leeres A4-Blatt auf grobem Stoff:

- Foto 1: STRONG-GRIP mit spiegelnder Schutzfolie, zwei Magnete, das Blatt ragt 1 bis 3 mm vorn über die Platte.
- Foto 2: LIGHT-GRIP auf dem Kopf, ohne Folie und Magnete, das Blatt liegt auf der Griffleiste.

Beide liest die App ohne Rückfrage und ohne Vorbehalt, mit richtiger Rückseite und als A4.

| Foto | Ecken ab hinten links (mm) | selbst geschätzt (mm) |
|---|--:|--:|
| 1 | 0,06 · 0,04 · 0,03 · 0,06 | 0,5 |
| 2 | 0,15 · 0,15 · 0,15 · 0,14 | 0,4 |

Dazu beide Fotos in 1500 bis 4000 px, beschnitten, heller, dunkler, flauer, härter, in vier Drehungen, mit 6 und 12 % zusätzlicher
Perspektive, mit Ecken von Hand (genau, 4 und 8 mm daneben, Ecken der Klebefläche) und je zwölf ausgeloste Mischungen:
**78 von 78 richtig, schlechteste Ecke 0,55 mm.** Es bleiben zwei Aufnahmen; die Abwandlungen ersetzen keine weiteren Fotos, und
beide Bilder dienten auch zum Einstellen.

**Woher die Wahrheit kommt:** 15 Kreuze je Foto und drei Punkte an jeder Blattkante in vergrößerten Ausschnitten von Hand
abgelesen, eigene Ausgleichsrechnung außerhalb der App, darüber ein starres A4. Das Papier ist leicht gewölbt; roh abgelesene
Ecken liegen bis 0,54 mm neben dem starren Blatt. Die Wahrheit ist also auf 0,3 bis 0,5 mm genau, kleinere Abweichungen in der
Tabelle sagen nur, dass beide Rechnungen übereinstimmen.

## Nachgebaute Fotos

**Keine falsche Lage wurde als sicher gemeldet**, auch nicht auf 30 Fotos mit fremder Matte oder schlechter Aufnahme.

| Fotos | Anzahl | ohne Rückfrage | Fehler Mittel (mm) | schlechteste Ecke (mm) | sicher gemeldet, aber ≥ 2 mm | Plätze gefunden |
|---|--:|--:|--:|--:|--:|--:|
| Benannte Szenen | 39 | 33 | 0,10 | **0,70** | **0** | 39/39 |
| Ausgelost 200–289 | 90 | 89 | 0,09 | **0,44** | **0** | 230/231 |
| Fremde Matte oder schlechte Aufnahme | 30 | 7 | 0,06 | **0,15** | **0** | – |
| Große Kästchen auf dem Blatt, 200–229 | 30 | 30 | 0,10 | **0,36** | **0** | – |

Fehler gelten für Fotos ohne Rückfrage und Vorbehalt; gemessen wird der Abstand jeder ausgegebenen Blattecke von der wahren.
Der eine Vorbehalt unter den 90 heißt „Umriss unklar“ (Blattrand 16 mm daneben).

**Was zum Einstellen diente:** die benannten Szenen, ausgelost 0 bis 59 und die Kästchen 0 bis 59. Die Nummern 200 bis 289 und die
Kästchen 200 bis 229 wurden erst am Endstand gerechnet, danach änderte sich nichts mehr. Die fremden Matten liefen beim Einstellen mit.

**Vorher und nachher** auf denselben 90 Fotos (100 bis 189, mit Folie, Magneten und Überstand): Die vorige Erkennung las 16 ohne
Rückfrage und fand 134 von 196 Plätzen, die neue las 86 und fand 243 von 243. Diese Reihe lief vor der letzten Änderung. Erst ein
Browsertest zeigte danach, dass ein großes gedrucktes Kästchen als eigenes Blatt galt oder den Blattrand verzog; seither gibt es die
Reihe mit großen Kästchen.

Ausgelost werden Blatt, Lage und Drehung, beide Matten, Schutzfolie mit Falten und Spiegelung, Magnete (auch an Ecken und halb
über dem Rand), Überstand, Untergrund (hell, dunkel, gemustert), Licht, Schatten, Perspektive und Verzeichnung. Fremde Matte oder
schlechte Aufnahme heißt: Raster 13, 14, 15,24, 16 und 17 mm, 15 mm ohne Schriftfelder, Schriftfelder an allen Seiten, dunkler
Tisch, abgeschnittene Plattenecke. Die sieben sicher gelesenen davon sind Matten mit lesbarem 15-mm-Aufdruck.

![Erkannte Blätter und Plätze auf nachgebauten Fotos](pruefstand/platte.png)

Grün: Blatt, blau: Kästchen, orange: Schreiblinie, rot: Umriss der ganzen Platte samt Griffleiste.

| Szene | Mittel (mm) | schlechteste Ecke (mm) | selbst geschätzt (mm) | Rückfrage oder Vorbehalt | Plätze | wie erwartet |
|---|--:|--:|--:|--:|--:|--:|
| A4 weiß, gerade von oben | 0,07 | 0,07 | 0,20 | – | – | ja |
| A4 um 7° gedreht, Tonne 3 %, Schatten | 0,06 | 0,09 | 0,30 | – | – | ja |
| A4 schräg fotografiert, Kissen 2 %, gewellt 2 mm | 0,52 | 0,70 | 0,80 | – | – | ja |
| Sehr schräg von vorn, 12 % näher | 0,28 | 0,34 | 0,50 | – | – | ja |
| Foto auf dem Kopf | 0,08 | 0,14 | 0,40 | – | – | ja |
| Foto quer | 0,07 | 0,12 | 0,30 | – | – | ja |
| Dunkler Holztisch, Schatten über der Plattenkante | 0,06 | 0,09 | 0,30 | – | – | ja |
| US Letter, 3° gedreht, gelbes Licht | 0,09 | 0,14 | 0,30 | – | – | ja |
| Rotes Papier A5 | 0,06 | 0,09 | 0,20 | – | – | ja |
| Dunkelblaues Papier A5 | 0,05 | 0,08 | 0,30 | – | – | ja |
| Vier Blätter: A5, zwei Postkarten, Umschlag | 0,14 · 0,13 · 0,13 · 0,19 | 0,19 · 0,15 · 0,19 · 0,28 | 0,30 · 0,30 · 0,20 · 0,20 | – | – | ja |
| Lampe spiegelt sich auf der Folie | 0,10 | 0,15 | 0,30 | – | – | ja |
| Dunkel und verrauscht | 0,10 | 0,11 | 0,30 | – | – | ja |
| 12 Megapixel | 0,10 | 0,15 | 0,30 | – | – | ja |
| Formular A4, schief, Lichtverlauf | 0,10 | 0,14 | 0,30 | – | 16/16 | ja |
| Paketkarte mit großem Kästchen neben liniertem A5 | 0,01 · 0,00 | 0,01 · 0,00 | 0,20 · 0,20 | – | lined 9.51 / 29.9 | ja |
| Formular US Half Letter, Schatten quer darüber | 0,19 | 0,22 | 0,20 | – | 5/5 | ja |
| Eng bedruckter Brief: Textzeilen sind keine Linien | 0,09 | 0,14 | 0,30 | – | – | ja |
| Liniert 9 mm, gewellt | 0,14 | 0,20 | 0,40 | – | lined 9.01 / 27.9 | ja |
| Liniert, quer auf der Matte | 0,05 | 0,05 | 0,40 | – | lined 8.51 / 24.9 | ja |
| Kariert 5 mm | 0,11 | 0,16 | 0,30 | – | grid 5 / 4.9 | ja |
| Leerer Brief mit zwei Falzen und Schattenkante | 0,10 | 0,16 | 0,40 | – | – | ja |
| Dunkler Tisch, Ecken von Hand (4 mm daneben) | 0,11 | 0,18 | 0,40 | – | – | ja |
| Matte ohne Raster und Aufdruck | 6,65 | 12,80 | 6,30 | corners, turn, accuracy | – | ja |
| Fremde Matte, Raster 12,7 mm | 6,85 | 12,86 | 6,30 | corners, turn, accuracy | – | ja |
| Durchgezogenes Raster statt Kreuzen | 0,11 | 0,18 | 0,40 | – | – | ja |
| Platte und Blatt links abgeschnitten | 16,27 | 31,95 | 5,00 | edge | – | ja |
| Dunkler Tisch, ohne Hilfe | 0,10 | 0,16 | 0,40 | – | – | ja |
| Schutzfolie, zwei Magnete, Blatt ragt vorn über, Stoff | 0,02 | 0,03 | 0,20 | – | – | ja |
| LIGHT-GRIP, auf dem Kopf, Blatt stößt an die Griffleiste | 0,02 | 0,03 | 0,20 | – | – | ja |
| Magnete auf einer Blattecke und halb über dem Rand | 0,05 | 0,07 | 0,20 | – | – | ja |
| Formular unter Folie mit Magneten | 0,06 | 0,09 | 0,30 | – | 16/16 | ja |
| Weißes Blatt ragt vorn 25 mm über, heller Tisch | 0,05 | 0,08 | 0,40 | – | – | ja |
| Blatt ragt links über, kariertes Tuch | 0,20 | 0,30 | 0,50 | – | – | ja |
| Ecken von Hand 8 mm daneben, Folie | 0,05 | 0,09 | 0,30 | – | – | ja |
| Aus Versehen die Ecken der Klebefläche | 0,07 | 0,11 | 0,30 | – | – | ja |
| Nur ein Blatt auf dem Tisch | – | – | – | corners | – | ja |
| Stark verwackelt | 6,19 | 10,36 | 6,30 | corners, turn, accuracy | – | ja |
| Zwei überlappende Blätter | 27,46 · – | 47,49 · – | 5,00 · – | outline | – | ja |

„lined 9.01 / 27.9“ heißt: Liniatur mit 9,01 mm Abstand, erste Linie bei 27,9 mm. Szenen ohne lesbares Raster müssen nachfragen,
überlappende oder abgeschnittene Blätter einen Vorbehalt tragen.

Rechenzeit, allein im selben Prozess gemessen (Prozessorzeit): 1,4 bis 1,8 s je echtem Foto, vorher 2,4 bis 3,0 s. Gerechnet wird
auf 2000 px, nur die Feinmessung liest das Originalbild.

## Wie die App die Platte findet

1. **Raster:** kleine Kreuze, die sich von ihrer Umgebung abheben, egal wie hell Matte oder Tisch sind; daraus wächst ein Gitter.
2. **Zählung und Rückseite** aus dem Aufdruck: Schriftfelder, Schachbrett, Pfeile, Strichlinien, Passmarken. Mindestens zwei
   Merkmale müssen passen und jede andere Zählung deutlich schlagen, sonst entscheidet der Umriss oder die App fragt.
3. **Blätter** im entzerrten Bild, bis 70 mm über die Platte hinaus. Magnete zählen weder zum Umriss noch als Feld.
4. **Ecken von Hand** meinen die ganze Platte. Bis 8 mm daneben oder an den Ecken der Klebefläche richtet es das Raster.

## Maße der Matte

Umriss und Arbeitsfläche stammen aus der Voreinstellung der Bambu Suite (`src/engine/machine/a2l.json`) und stimmen an beiden
echten Matten auf etwa 0,5 mm. Der Aufdruck ist an den echten Fotos auf rund 0,3 mm ausgemessen (`src/engine/plate/mat.ts`), in mm ab der
hinteren linken Ecke der Arbeitsfläche, y nach vorn:

| Teil | Lage |
|---|---|
| Ganze Platte samt Griffleiste | x −17,5 bis 317,5, y −21,7 bis 324,8 |
| Klebefläche | x −5 bis 305, y −4,5 bis 304 |
| Raster | 21 × 21 Kreuze alle 15 mm, Arme 2,1 mm, das äußerste auf dem Rand der Arbeitsfläche |
| Schriftfelder | hinten, links, rechts: 45 × 7 mm mit Schriftzug (STRONG-GRIP gefüllt, LIGHT-GRIP umrandet), beidseits 36 mm Streifen |
| Schachbrett | hinten rechts, 15 × 10,5 mm, Felder 1,5 mm |
| Pfeile | vorn links und rechts, zeigen nach hinten |
| Passmarken | (45|45) (255|45) (45|255) (255|255), Radius 7,3 mm |

## Grenzen

- **Nur zwei echte Fotos**, Folie und Magnete nur auf einem davon. Andere Handys, andere Folien, verschmutzte oder abgenutzte Matten und zerknittertes Papier sind nicht
  geprüft. „Lage einmessen“ bleibt die Gegenprobe.
- Verdeckt das Papier fast das ganze Raster (A3, 300 × 300 mm), fragt die App nach den Ecken.
- Blätter, die an die Schriftfelder stoßen, starke Spiegelungen und dunkles Papier im Schatten führen gelegentlich zum Vorbehalt.
  Die Ecken sind dann nur ein Anfang zum Nachziehen.
- Freie Formate misst die App auf 0,2 bis 0,3 mm genau, genormte rasten ein.
- Karo wird selten übersehen oder als Liniatur gelesen (2 von 240 Fotos), ein Platz fehlte in 1 von 474 Fällen; die Lage stimmt auch dann.
- Ein kleines Blatt, das ganz auf einem größeren liegt, meldet die App nicht: Es ist von einem gedruckten Kästchen nicht zu unterscheiden.
- Nicht nachgebaut: Klebereste, Hände oder Werkzeug im Bild.
