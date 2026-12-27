# Prüfstand: Foto der Platte

Stand 27.12.2026. Neu messen mit `pnpm platte` (rund zwei Minuten, Bilder landen in `.pruefstand/`); `pnpm platte 100 60`
lost ab Nummer 100 sechzig Fotos aus.

**Alle Zahlen stammen von nachgebauten Fotos.** Ein eigenes Foto der Platte zum Messen lag nicht vor, nur Produktbilder als
Vorbild; die erste Aufnahme am Gerät entscheidet. Bis dahin gilt „Lage einmessen“ als Gegenprobe.

**Ziel war unter 1 mm im Mittel und unter 2 mm im schlechtesten Fall. Von 90 ausgelosten Fotos wurden 88 ohne Rückfrage
und ohne Vorbehalt gelesen, die schlechteste Ecke lag 0,47 mm daneben. Bei zweien fand die App die Lage der Platte, aber
nicht den Blattrand (bis über 20 mm daneben), und sagte das mit dem Vorbehalt „Umriss unklar“. Keine falsche Lage wurde als
sicher gemeldet, auch nicht auf 30 Fotos mit fremder Matte oder schlechter Aufnahme.**

| Fotos | Anzahl | ohne Rückfrage | Fehler Mittel (mm) | schlechteste Ecke (mm) | sicher gemeldet, aber ≥ 2 mm | Plätze gefunden | Plätze erfunden |
|---|--:|--:|--:|--:|--:|--:|--:|
| Benannte Szenen | 30 | 24 | 0,12 | **0,70** | **0** | 21/21 | 0 |
| Ausgelost 100–159 | 60 | 60 | 0,10 | **0,35** | **0** | 168/169 | 0 |
| Ausgelost 160–189 | 30 | 28 | 0,09 | **0,47** | **0** | 74/74 | 0 |
| Fremde Matte oder schlechte Aufnahme | 30 | 1 | 0,19 | **0,26** | **0** | – | – |

Gemessen wird der Abstand jeder ausgegebenen Blattecke von der wahren. Die ausgelosten Fotos wurden nicht zum Einstellen
benutzt; dafür dienten die benannten Szenen und die Nummern 0 bis 59.
Von diesen 60 blieben drei übrig: zwei mit Vorbehalt „Umriss unklar“ (Papier stößt an die Schriftfelder), eins mit
übersehenem dunkelgrünem Papier im Schatten.

Fremde Matte oder schlechte Aufnahme: Raster 13, 14, 15,24, 16 und 17 mm, 15 mm ohne Schriftfelder, Schriftfelder an allen
vier Seiten, dunkler Tisch, abgeschnittene Plattenecke, je dreimal. 29 fragen nach, eins (Schriftfelder an allen Seiten)
wurde richtig gelesen. Ein erfundener Platz kommt hier nur auf Fotos vor, bei denen die App ohnehin nachfragt.

![Erkannte Blätter und Plätze](pruefstand/platte.png)

Grün: Blatt, blau: Kästchen, orange: Schreiblinie, rot: Umriss der Platte.

## Einzeln

| Szene | Mittel (mm) | schlechteste Ecke (mm) | selbst geschätzt (mm) | Rückfrage oder Vorbehalt | Plätze | wie erwartet |
|---|--:|--:|--:|--:|--:|--:|
| A4 weiß, gerade von oben | 0,07 | 0,07 | 0,20 | – | – | ja |
| A4 um 7° gedreht, Tonne 3 %, Schatten | 0,06 | 0,07 | 0,30 | – | – | ja |
| A4 schräg fotografiert, Kissen 2 %, gewellt 2 mm | 0,50 | 0,70 | 0,90 | – | – | ja |
| Sehr schräg von vorn, 12 % näher | 0,33 | 0,40 | 0,60 | – | – | ja |
| Foto auf dem Kopf | 0,08 | 0,14 | 0,40 | – | – | ja |
| Foto quer | 0,07 | 0,11 | 0,30 | – | – | ja |
| Dunkler Holztisch, Schatten über der Plattenkante | 0,06 | 0,09 | 0,30 | – | – | ja |
| US Letter, 3° gedreht, gelbes Licht | 0,09 | 0,13 | 0,30 | – | – | ja |
| Rotes Papier A5 | 0,06 | 0,09 | 0,20 | – | – | ja |
| Dunkelblaues Papier A5 | 0,05 | 0,08 | 0,30 | – | – | ja |
| Vier Blätter: A5, zwei Postkarten, Umschlag | 0,14 · 0,14 · 0,13 · 0,19 | 0,19 · 0,16 · 0,19 · 0,29 | 0,30 · 0,20 · 0,20 · 0,20 | – | – | ja |
| Lampe spiegelt sich auf der Folie | 0,10 | 0,16 | 0,30 | – | – | ja |
| Dunkel und verrauscht | 0,09 | 0,14 | 0,30 | – | – | ja |
| 12 Megapixel | 0,09 | 0,15 | 0,40 | – | – | ja |
| Formular A4, schief, Lichtverlauf | 0,09 | 0,14 | 0,30 | – | 16/16 | ja |
| Formular US Half Letter, Schatten quer darüber | 0,15 | 0,19 | 0,20 | – | 5/5 | ja |
| Eng bedruckter Brief: Textzeilen sind keine Linien | 0,09 | 0,14 | 0,30 | – | – | ja |
| Liniert 9 mm, gewellt | 0,14 | 0,21 | 0,40 | – | lined 9.01 / 27.9 | ja |
| Liniert, quer auf der Matte | 0,06 | 0,07 | 0,40 | – | lined 8.51 / 24.9 | ja |
| Kariert 5 mm | 0,11 | 0,17 | 0,30 | – | grid 5 / 4.9 | ja |
| Leerer Brief mit zwei Falzen und Schattenkante | 0,10 | 0,16 | 0,40 | – | – | ja |
| Dunkler Tisch, Ecken von Hand (12 px daneben) | 0,12 | 0,19 | 0,40 | – | – | ja |
| Matte ohne Raster und Aufdruck | 2,21 | 3,00 | 6,30 | corners, turn, accuracy | – | ja |
| Fremde Matte, Raster 12,7 mm | 2,51 | 3,68 | 6,30 | corners, turn, accuracy | – | ja |
| Durchgezogenes Raster statt Kreuzen | 0,12 | 0,20 | 0,40 | – | – | ja |
| Ecke der Platte nicht im Bild | – | – | – | corners | – | ja |
| Dunkler Tisch, ohne Hilfe | 0,10 | 0,16 | 0,40 | – | – | ja |
| Nur ein Blatt auf dem Tisch | – | – | – | corners | – | ja |
| Stark verwackelt | 2,66 | 3,72 | 6,30 | corners, turn, accuracy | – | ja |
| Zwei überlappende Blätter | 27,60 · – | 47,79 · – | 5,00 · – | outline | – | ja |

Rechenzeit je Foto (sechs zugleich): 2,8 s.

Die benannten Szenen ohne Raster, mit fremdem Raster, abgeschnittener Ecke, ohne Platte und stark verwackelt müssen
nachfragen; überlappende Blätter müssen einen Vorbehalt tragen. „lined 9.01 / 27.9“ heißt: Liniatur mit 9,01 mm
Abstand, erste Linie bei 27,9 mm.

## Woher das Aussehen der Matte stammt

Umriss und Arbeitsfläche kommen aus der Voreinstellung der Bambu Suite (`src/engine/machine/a2l.json`). Der Aufdruck ist an
Produktfotos abgelesen: [Set mit Matte](https://bambuhub.net/img/v/cutting-upgrade-kit-800.webp),
[Matte im Drucker](https://bambuhub.net/img/a2l-ptc-platform.webp),
[Handyfoto der Matte](https://bambuhub.net/img/a2l-ptc-phone-photo.webp), Artikel
[Print then Cut](https://bambuhub.net/articles/a2l-print-then-cut).

- Schwarze Matte, 21 × 21 helle Kreuze im Abstand von 15 mm, die äußersten auf dem Rand der Arbeitsfläche.
- Schriftfelder hinten, links und rechts, vorn keins. Daran erkennt die App, wo hinten ist.
- **Nicht sicher:** ob der Aufdruck am Gerät auf den Millimeter zur Arbeitsfläche liegt (am Foto geprüft, rund 1 mm) und ob
  spätere Matten gleich aussehen. Darum zählt das Raster nur, wenn Umriss oder Schriftfelder es bestätigen; sonst fragt
  die App nach den Ecken und der Rückseite.

## Grenzen

- Sehr dunkles Papier im Schatten kann übersehen werden. Es erscheint dann kein Blatt, die Ecken setzt man von Hand.
- Stößt ein Blatt an die Schriftfelder, reicht eine Spiegelung bis an sein Papier oder liegt auf dunklem Papier ein Schatten,
  kommt gelegentlich der Vorbehalt „Umriss unklar“. Die Ecken sind dann nur ein Anfang zum Nachziehen.
- Auf dunklem Tisch wird die Platte nicht immer gefunden; dann setzt man ihre Ecken von Hand.
- Selten fehlt ein Kästchen (1 von 243 Plätzen).
- Blasses Karo kann als Liniatur gelesen werden (1 von 90), Abstand und Lage der Linien stimmen auch dann.
- Nachgebaut sind Perspektive, Verzeichnung, Wellen bis 2 mm, Schatten, Lichtverlauf, Spiegelung, Unschärfe und Rauschen.
  Nicht nachgebaut: verschmutzte Matte, Klebereste, Hände oder Werkzeug im Bild, zerknittertes Papier.
