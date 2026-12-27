# PRODUCT.md: Handschrift 2.0

Der Vertrag für Verhalten und Technik ist `docs/SPEC.md`, der für das Aussehen `DESIGN.md`. Hier steht, für wen das
Ganze ist und woran man eine Entscheidung misst.

## Zweck

Mit dem Stifthalter eines Bambu-Lab-Druckers (A2L) echte Striche aufs Papier bringen. Drei Wege führen dorthin:

1. **Text schreiben**, in einer eingebauten Ein-Linien-Schrift oder in der eigenen Handschrift
2. **Zeichnung nachzeichnen**, aus Foto oder Scan oder von Hand auf einer blassen Vorlage
3. **Handschrift erfassen**, einfach in rund 5 Minuten oder detailliert in 20 bis 30

Alles landet auf einem Blatt und geht als `.lac` in die Bambu Suite, dazu SVG und PNG. Weitere Werkzeuge (QR, Spirograph,
3D, Foto-Stile) sind Zugabe und liegen nie im Weg dieser drei.

Alles läuft im Browser: kein Server, kein Konto, Deutsch und Englisch.

## Register

- Startseite `/`: Marke. Sie zeigt das Ergebnis, statt es zu beschreiben: ein Blatt, auf dem der eigene Text geschrieben wird.
- Anwendung `/app/`: Werkzeug, in zwei Modi auf demselben Dokument.

## Wer es benutzt

- **Gelegentlich:** will heute Abend eine Karte in der eigenen Handschrift. Kennt keine Ebenen und muss keine kennenlernen.
  Landet im einfachen Modus, das ist die Vorgabe beim ersten Besuch.
- **Regelmäßig:** hat den Drucker in der Werkstatt, baut Blätter aus Text, Zeichnung und Mustern, kennt Photoshop oder
  Figma und erwartet deren Kürzel. Arbeitet im Pro-Modus, oft abends und dunkel.

Beide sind technikaffin, aber keine Gestalter. Geräte: Rechner neben der Bambu Suite; iPad mit Stift zum Erfassen und
Nachziehen; Telefon zum Fotografieren und für kurze Texte.

## Zwei Modi, ein Dokument

| | Einfach | Pro |
|---|---|---|
| Einstieg | „Was möchtest du aufs Papier bringen?“ | letztes Dokument |
| Aufbau | ein Schritt nach dem anderen, große Vorschau | Menü, Werkzeuge, Blatt, Bereiche |
| Einstellungen | wenige, in Alltagsworten | alle, mit Einheit und Zahl |
| Ebenen, Kürzel | unsichtbar, nicht nötig | ja |
| Ausgabe | derselbe Bildschirm mit Simulation und Sperre | derselbe |

Umschalten geht jederzeit und verliert nichts. Zeigt ein Dokument mehr, als der einfache Modus bearbeiten kann, bleibt
es sichtbar und wird mit ausgegeben. Ein Satz sagt, dass sich der Rest im Pro-Modus ändern lässt.

## Ton

Ruhig, genau, handwerklich. Du-Anrede, kurze Sätze, keine Werbung. Humor höchstens im Beispieltext. Die Marke ist der
Ein-Linien-Schriftzug „Handschrift“, Grün `#00ae42` der einzige Akzent.

## Woran wir Entscheidungen messen

1. **Das Blatt ist die Hauptsache.** Bedienung tritt zurück, was auf dem Papier landet, sieht man immer.
2. **Was man sieht, wird gezeichnet.** Jede Handschrift auf dem Bildschirm sind echte Striche. Zahlen kommen aus dem Dokument.
3. **Nichts geht still schief.** Fehlende Zeichen, schlechte Scans und Striche außerhalb werden gezeigt, mit einem Ausweg.
4. **Auffälliges zuerst.** Beim Einlesen und Prüfen steht oben, was einen Menschen braucht.
5. **Jederzeit aufhören können.** Erfassen, Nachzeichnen und Dokumente sichern sich selbst.
6. **Ein Weg, zwei Tiefen.** Einfach und Pro teilen Dokument, Bausteine und Sprache. Es gibt keine Funktion doppelt.
7. **Nie halb fertig.** Jede Fläche hat Leer-, Lade- und Fehlerzustand, beide Themen und beide Sprachen.

## Was es nicht sein soll

- eine Landingpage mit Kennzahlen, Verläufen und Glas
- ein Bastelprogramm, das alle Regler gleichzeitig zeigt
- eine Demo: Jeder Entwurf muss danach aussehen, dass jemand ihn morgen wieder öffnet
