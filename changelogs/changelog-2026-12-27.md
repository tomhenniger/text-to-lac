# Changelog 27.12.2026

Handschrift 2.0, Bauabschnitt 1: Fundament und Engine. Noch ohne Oberfläche, v1 liegt unter `legacy/`.

## Neue Features

- **Handschrift vom Papier.** Einfache Vorlage auf einer A4-Seite, detaillierte mit Verbindungen, Wörtern und
  Sätzen, als PDF im Browser erzeugt. Fotos werden in jeder Drehung gelesen, die Striche liegen im Schnitt
  0,02 mm neben der Wahrheit (v1: 0,17 mm). Alte ausgefüllte Vorlagen gehen weiter.
- **Zeichnungen nachzeichnen** mit durchlaufenden Strichen an Kreuzungen, automatisch erkanntem Blatt und
  Aufteilung auf mehrere Stifte.
- **Schreiben** mit ganzen Buchstabengruppen und Wörtern, verbundener Schrift und einem Stilprofil aus echten Sätzen.
- **Stiftwege** werden für kurze Leerfahrten geordnet, dazu Dauer und Simulation.
- **Sperre vor dem Export**: Was außerhalb der Maschine liegt, wird gemeldet und nicht geschrieben.
- Projekte, Schriften und Dateien liegen in IndexedDB, mit Verlauf und Gesamtsicherung. Daten aus v1 werden beim
  ersten Start übernommen und bleiben liegen.

## Bugfixes

- Fehlende Zeichen einer Schrift werden gemeldet statt still weggelassen.

## Sonstiges

- Neues Gerüst mit Vite, React und TypeScript. Schwere Arbeit läuft im Worker und lässt sich abbrechen.
- Strenge CSP mit Trusted Types, kein Drittskript, jede importierte Datei wird geprüft.
- Automatische Prüfung und Ausrollen über GitHub Actions, Dependabot, CodeQL, `SECURITY.md`, `THIRD_PARTY.md`.
