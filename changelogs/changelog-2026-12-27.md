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
- **3D-Modelle neu:** STL, OBJ und 3MF, mit Schraffur, Kreuzschraffur, Linien entlang der Oberfläche, Punkten und Schlagschatten. Dazu technische Zeichnungen mit Maßen und Schriftfeld, Schnitte und Drehfolgen.
- **Neue Generatoren:** Höhenlinien, Strömungsfeld, Gebirgslinien, Truchet-Kacheln, Voronoi-Zellen, Mandala, Harmonograph, Pflanzen, Umschläge und Karten.
- **QR-Codes** in vier Füllarten. Ist der Code für den Stift zu klein, nennt die App die Mindestgröße.
- **Alle Generatoren** haben zwei bis vier fertige Voreinstellungen.

- **Minimum zuerst:** 31 Zeichen (englisch 30) reichen für eine benutzbare Schrift. Die einfache Vorlage zeigt sie oben,
  mit Trennlinie zum Rest. Umlaute, Großbuchstaben und Ziffern werden bis dahin ergänzt und gekennzeichnet.
- **Nur was ich brauche:** Bildschirm und Papiervorlage fragen nur die Zeichen eines Textes ab; dazu ein Vorschlag für den
  nächsten lohnenden Schritt.
- Gleiche Buchstaben werden weich verformt und sind auch bei nur einer Form keine Kopien.
- **Platte fotografieren** (Engine): Lage auf der Matte, gedrehte und mehrere Blätter, Linien, Kästchen und Liniatur aus
  einem Handyfoto. Ist die Lage unsicher, fragt die App nach. Blätter dürfen gedreht auf der Matte liegen.

## Bugfixes

- Semikolon der Schrift EMS Elfin: Der Punkt saß weit rechts neben dem Zeichen.

- Fehlende Zeichen einer Schrift werden gemeldet statt still weggelassen.
- Labyrinth, Spirograph, Raumfüller, Funktionsgraph, Klangwelle, Papier und Stifttest zeichnen sauberer und mit besseren Vorgaben.
- Striche, die auf sich selbst umkehren, verlieren im Export nicht mehr ihre Spitze.
- „Bild in einem Zug“ zieht keine langen Querlinien mehr durchs Bild.

## Sonstiges

- Neues Gerüst mit Vite, React und TypeScript. Schwere Arbeit läuft im Worker und lässt sich abbrechen.
- Strenge CSP mit Trusted Types, kein Drittskript, jede importierte Datei wird geprüft.
- Automatische Prüfung und Ausrollen über GitHub Actions, Dependabot, CodeQL, `SECURITY.md`, `THIRD_PARTY.md`.
- Alte 3D-Projekte behalten ihre Drehung.
- Schnittstellen und Messwerte: `docs/ENGINE-GENERATOREN.md`, `docs/PRUEFSTAND-PLATTE.md`; Plattenfoto neu messen mit `pnpm platte`.
