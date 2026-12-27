# Handschrift

🇬🇧 **[English version](README.md)** · Anwendung: **https://handschrift.art**

Handschrift macht aus Text, Fotos und Zeichnungen Stiftwege für den Bambu Lab A2L mit Stifthalter, auch in deiner eigenen
Handschrift. Die Datei (`.lac`) öffnest du in der Bambu Suite. Alles läuft im Browser: kein Konto, kein Server. Texte,
Fotos und Schriften bleiben auf deinem Gerät.

![Startbildschirm: Text schreiben, Zeichnung nachzeichnen, Handschrift erfassen](docs/bilder/start-de.webp)

## Was es kann

- **Text schreiben**, in einer von 18 eingebauten Ein-Linien-Schriften, deiner eigenen Handschrift oder einer TTF/OTF (als
  Umriss). Für Brief, Umschlag, Postkarte, Klappkarte und Etiketten gibt es fertige Felder.
- **Handschrift erfassen**, am Bildschirm oder auf einer ausgedruckten Vorlage. 31 Zeichen reichen für den Anfang; was fehlt, wird
  ergänzt und als ergänzt gezeigt.
- **Zeichnungen nachzeichnen**: Blatt fotografieren, Ecken prüfen, Linien übernehmen, auf Wunsch auf mehrere Stifte verteilt.
- **Platte fotografieren**: Die App findet das Papier auf der Matte und du schreibst direkt darauf.
- **Generatoren**: 3D-Modelle (STL, OBJ, 3MF), Höhenlinien, Mandalas, Labyrinthe, QR-Codes, Tonspuren und mehr.
- **Ausgeben** als `.lac`, SVG, PNG oder Projektdatei, mit Simulation und Reihenfolge der Stifte.

| | |
|---|---|
| ![Foto und nachgezeichnete Linien im Vergleich](docs/bilder/nachzeichnen-de.webp) | ![Übersicht der Generatoren](docs/bilder/generatoren-de.webp) |
| ![Blatt auf der Platte, hier ein berechnetes Beispielfoto](docs/bilder/platte-de.webp) | ![Pro-Modus mit Werkzeugen und Ebenen](docs/bilder/pro-de.webp) |

## So geht es

1. https://handschrift.art öffnen und „Text schreiben“ wählen.
2. Text tippen, Schrift, Stift und Platz auf dem Blatt wählen.
3. „Für Bambu Suite ausgeben“, die Datei sichern und in der Bambu Suite öffnen.
4. Vor dem ersten Blatt lohnt sich „Lage einmessen“ (im Pro-Modus im Menü „Datei“, sonst über die Befehlssuche): ein Kreuz zeichnen, nachmessen, Versatz
   eintragen.

Der **einfache Modus** führt Schritt für Schritt. Der **Pro-Modus** zeigt dasselbe Blatt mit Ebenen, Werkzeugen und allen
Maßen; umschalten geht jederzeit oben rechts, am Telefon gibt es nur den einfachen. ⌘K oder Strg+K sucht Befehle.

Projekte und Schriften liegen nur in diesem Browser. Wer die Browserdaten löscht, löscht auch sie. „Alles sichern …“ legt eine
Datei mit allem an.

## Was es nicht kann

- Es spricht nicht mit dem Drucker. Gezeichnet wird über die Bambu Suite.
- Andere Drucker als der A2L sind nicht vorgesehen. Für andere Plotter bleibt SVG.
- Es gleicht nichts zwischen Geräten ab. Mitnehmen geht über Dateien.
- Ganz ohne fremde Dienste kommt es nicht aus: Den Spotify-Code zeichnet Spotify selbst und erfährt beim Holen den Link und
  deine IP-Adresse. Auf handschrift.art zählt GoatCounter die Seitenaufrufe, ohne Cookies und nur mit dem Pfad; bei „Do Not
  Track“ gar nicht.

## Was noch nicht geprüft ist

- **Ein Lauf von Version 2 auf einem echten Drucker ist nicht dokumentiert**, auch nicht das Öffnen einer Datei mit mehreren
  Stiften in der Bambu Suite. Belegt ist nur, dass die Datei für dieselben Striche Byte für Byte der aus Version 1 gleicht,
  solange kein eigenes Tempo je Stift und kein Versatz im Spiel ist (`src/engine/output/lac.test.ts`).
- Ob die Maschine zum **Stiftwechsel** anhält, wissen wir nicht. Mit „Für jeden Stift eine eigene Datei“ wechselst du selbst.
- Alle **Zeiten sind Schätzungen** aus Weg und Tempo, ohne Aufwärmen und Stiftwechsel.
- Die Messwerte zum Einlesen von Vorlagen, Platte und Textprobe stammen von **berechneten Fotos**, nicht von echten:
  [Einlesen und Nachzeichnen](docs/PRUEFSTAND.md), [Platte](docs/PRUEFSTAND-PLATTE.md), [Textprobe](docs/PRUEFSTAND-TEXTPROBE.md).

## Selbst bauen

Gebraucht werden Node 24 oder neuer und pnpm.

```bash
pnpm install
pnpm dev          # Entwicklung
pnpm build        # Typen prüfen, nach dist/ bauen
pnpm lint
pnpm test         # Vitest
pnpm exec playwright install chromium webkit
pnpm e2e          # Browsertests gegen den Build
```

| Ordner | Inhalt |
|---|---|
| `src/engine/` | Schriften, Bilderkennung, Generatoren, Ausgabe; ohne DOM und React |
| `src/workers/`, `src/store/` | Rechnen im Hintergrund; Speichern im Browser |
| `src/app/`, `src/features/`, `src/ui/` | Rahmen, einzelne Bereiche, Bausteine |
| `public/app/` | Weiterleitungen für Adressen aus Version 1 |
| `tests/`, `tools/` | Tests; Prüfstand, Vorlage und Kacheln neu erzeugen |

Mehr dazu: [Spezifikation](docs/SPEC.md), [Engine](docs/ENGINE.md), [Oberfläche](docs/UI.md), [Gestaltung](DESIGN.md),
[Sicherheit](SECURITY.md).

Fremde Bestandteile und Schriften stehen in [THIRD_PARTY.md](THIRD_PARTY.md). Handschrift ist ein unabhängiges Projekt und steht
in keiner Verbindung zu Bambu Lab.
