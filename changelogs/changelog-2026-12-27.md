# Changelog 27.12.2026

Handschrift 2.0, Bauabschnitt 1: Fundament und Engine. Dazu das Fundament der Oberfläche; einzelne Bildschirme
(Erfassen, Plattenfoto) folgen. v1 steht in der Git-Geschichte; nur Prüfdaten liegen noch unter `tests/fixtures/v1/`.

## Neue Features

- **Vom Foto direkt in den Editor:** Ist ein Papier auf der Platte sicher erkannt, geht es ohne weiteren Klick zurück, in beiden Modi und zur selben Aufgabe. Papier, Lage und Linien sind übernommen, das Foto liegt darunter. Bei mehreren Papieren genügt ein Tipp. Widerrufen nimmt alles mit einem Schritt zurück.
- **Der Editor zeigt, wo der Stift nicht hinkommt:** Schraffur mit Maß auf dem Papier, auch gedreht und im Foto, Tinte darin rot. Ein Hinweis sagt, wie das Papier besser liegt. Abschaltbar unter „Ansicht“ und in „Platz“.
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
- **Textprobe (Engine).** Einen vorgegebenen oder eigenen Text schreiben, am Bildschirm oder auf einer linierten
  Vorlage; die Striche werden den Buchstaben zugeordnet und nur sichere Treffer kommen in die Schrift. Im Prüfstand
  stimmen davon 99 % bei Druckschrift und 98 % bei verbundener Schrift. Unsicheres lässt sich prüfen und verschieben. Doku:
  `docs/ENGINE-TEXTPROBE.md`.
- **Kurze Textprobe:** ein Kurztext von drei bis vier Zeilen je Sprache. Mit erfasstem Minimum bekommen in Druckschrift neun von zehn
  Buchstaben eine sichere eigene Form. Die App kann sagen, ab welcher Länge es sich lohnt.
- **Prüfblatt (Engine):** ein Blatt in der eigenen Schrift, deutsch oder englisch, A4 oder US Letter. Unter drei Sätze schreibt man
  denselben Satz selbst; aus dem Foto kommen Unterschiede in Neigung, Größe, Weite und Abständen mit Fehlerbereich, dazu Vorschläge für
  einzelne Buchstaben. Dazu Wortpaare für das Ratespiel. Doku: `docs/ENGINE-PRUEFBLATT.md`.
- **Abstände je Buchstabenpaar** gehören zur Schrift und wirken im Textsatz.
- **3D-Modelle neu:** STL, OBJ und 3MF, mit Schraffur, Kreuzschraffur, Linien entlang der Oberfläche, Punkten und Schlagschatten. Dazu technische Zeichnungen mit Maßen und Schriftfeld, Schnitte und Drehfolgen.
- **Neue Generatoren:** Höhenlinien, Strömungsfeld, Gebirgslinien, Truchet-Kacheln, Voronoi-Zellen, Mandala, Harmonograph, Pflanzen, Umschläge und Karten.
- **QR-Codes** in vier Füllarten. Ist der Code für den Stift zu klein, nennt die App die Mindestgröße.
- **Alle Generatoren** haben zwei bis vier fertige Voreinstellungen.
- **Stifte wie in der Bambu Suite**, je Ebene und für einzelne Textstellen, dazu eigene Stifte. Übertragen auf andere Ebenen, Wechsel je Zeile, Wort oder Buchstabe. Ändert man den Text, bleiben die Farben an ihren Wörtern.
- **Strichstärke** über die Stiftbreite hinaus durch mehrere Züge, dazu Schatten und Kontur mit eigenem Stift.
- **Text im Rahmen** mit Umbruch und Einpassen, sinnvolle Ränder je Papier, Einrasten, Neun-Felder-Raster.
- **Anlässe**: Brief, Umschlag, Postkarte, Klappkarte und Etiketten mit deutschen und amerikanischen Maßen.
- **Lage einmessen**: Der Versatz je Drucker wird gespeichert und im Export verrechnet.
- `.lac` trägt Stift und Tempo, auf Wunsch eine Datei je Stift. Die nötigen Stifte stehen vorher in der richtigen Reihenfolge da.

- **Minimum zuerst:** 31 Zeichen (englisch 30) reichen für eine benutzbare Schrift. Die einfache Vorlage zeigt sie oben,
  mit Trennlinie zum Rest. Umlaute, Großbuchstaben und Ziffern werden bis dahin ergänzt und gekennzeichnet.
- **Nur was ich brauche:** Bildschirm und Papiervorlage fragen nur die Zeichen eines Textes ab; dazu ein Vorschlag für den
  nächsten lohnenden Schritt.
- Gleiche Buchstaben werden weich verformt und sind auch bei nur einer Form keine Kopien.
- **Platte fotografieren** (Engine): Lage auf der Matte, gedrehte und mehrere Blätter, Linien, Kästchen und Liniatur aus
  einem Handyfoto. Ist die Lage unsicher, fragt die App nach. Blätter dürfen gedreht auf der Matte liegen.
- **Platte sicher erkennen:** auch mit Schutzfolie, Magneten, gemustertem Untergrund und Papier, das über die Platte ragt, in jeder
  Drehung. An zwei echten Fotos geprüft, eins davon mit Folie und Magneten. Grob gesetzte Ecken richtet das Raster. Zahlen: `docs/PRUEFSTAND-PLATTE.md`.
- **Neue Oberfläche:** einfacher Modus mit Startbildschirm und Pro-Modus mit Werkzeugen, Ebenen, Stiften und Verlauf. Umschalten behält Blatt und Arbeit.
- **Zeichenfläche** mit Schwenken und Zoomen per Maus, Trackpad, Fingern und Stift, Linealen, Hilfslinien, Einrasten und Griffen, flüssig auch bei 50.000 Punkten.
- **Befehlssuche** (⌘K), Menüs und Tastenkürzel, Dateien per Ziehen, Ebenen kopieren und einsetzen.
- **Einfacher Modus fertig:** Text direkt auf dem Blatt schreiben, Stifte im Text, Platz auf dem Blatt; Brief, Umschlag, Karten und Etiketten mit Feldern zum Losschreiben; Zeichnungen in drei Schritten nachzeichnen.
- **Generatoren mit 3D:** ein Bogen mit allen Mustern, Codes und Zeichnungen, daneben Vorschau und Regler. Modelle am Blatt drehen, Licht setzen, Ansichtenblatt und Drehfolge. Fotos als Punktbild, Aufnahmen als Tonspur. Was auf dem Blatt liegt, lässt sich wieder neu einstellen.
- **Ausgeben** in beiden Modi: Simulation, Reihenfolge der Stifte, Sperre mit Auswegen bei Überstand, eine Datei je Stift, SVG, PNG und Projektdatei. Die Dauer ist eine Schätzung und heißt auch so.
- **Startseite** in beiden Sprachen mit einer Bühne, auf der man sofort schreibt. Alte Adressen aus v1 leiten weiter.
- Deutsch und Englisch, helles und dunkles Thema, beides ohne Neuladen.
- **Handschrift erfassen:** Umfang wählen vom Minimum bis zur Textprobe, am Bildschirm oder auf Papier schreiben, jederzeit aufhören und
  später weitermachen. Beim Prüfen ist gekennzeichnet, was ergänzt wurde. Eigene Schriften verwalten, sichern und laden.
- **Textprobe:** Zeile für Zeile abschreiben. Unsichere Wörter zeigt die App mit verschiebbaren, geneigten Buchstabengrenzen.
- **Prüfblatt:** ausgeben, ausfüllen, fotografieren. Die App sagt in Worten, was anders ist, und passt die Schrift auf Wunsch an.
  Dazu ein Ratespiel: Welches Wort ist von dir?
- **Foto der Platte:** Papiere finden, direkt auf dem Foto schreiben, Felder antippen, Lage übernehmen.
- **Lage einmessen** Schritt für Schritt: Kreuz ausgeben, messen, Versatz übernehmen.
- **Pro-Modus: Text direkt auf dem Blatt**, frei, im Rahmen oder im Kreis. Einzelne Zeichen und Zeilen lassen sich verschieben, Buchstaben gegen eine andere Form tauschen.
- **Pro-Modus: Stifte** je Ebene und je Textstelle, übertragen per Pipette, Kopieren und „Überall ersetzen“. Gesperrte Ebenen bleiben unberührt.
- **Pro-Modus: Pfade von Hand** mit Stift, Bézier, Knoten und Radierer. Text und Generatoren lassen sich in Striche umwandeln.
- **Pro-Modus: Bild nachzeichnen** mit Vorher/Nachher, verschiebbaren Blattecken und dem Foto als Vorlage unter der Zeichnung.
- **Pro-Modus: alle Generatoren** in einer Übersicht mit Vorschau, das 3D-Modell mit mehreren Ansichten, Schattierung und Licht.
- Ebenen spiegeln, Lücken beim Nachzeichnen schließen, Maße und Anschriften in der eigenen Handschrift.
- **Alle Projekte:** Jedes gespeicherte Projekt lässt sich finden, öffnen und löschen, auch zurückholen. Bisher erschienen im einfachen Modus nur die letzten drei.
- **Ansichtenblatt mit allen Maßen:** Durchmesser, Radien, Lagen, Tiefen, Senkungen, Fasen und Winkel werden am Modell erkannt und nach den Regeln technischer Zeichnungen eingetragen, mit Mittellinien. Wählbar sind keine, Außenmaße oder alle, dazu jedes einzeln.
- **Eigener Stift für die Maße:** Maße auf dem Ansichtenblatt können eine andere Farbe und Breite haben als die Zeichnung, in beiden Modi. Es bleibt eine Ebene; im Pro-Modus steht darunter die Zeile „Maße“ mit eigenem Auge und Stift. „In Striche umwandeln“ macht daraus zwei Ebenen.
- **Eigene Maße:** auf dem Blatt Kreis, Kanten oder Ecken anklicken. Der Wert wird am Modell gemessen, das Maß lässt sich an seiner Linie verschieben. In beiden Modi, auch mit Finger und Tastatur.

## UI-Änderungen

- **Ecken der Platte von Hand:** Skizze und Text zeigen, dass die äußeren Ecken der ganzen Platte gemeint sind. Raster, Rand der Klebefläche und Stiftlinie liegen beim Ziehen live über dem Foto, und wo hinten ist, lässt sich gleich mit einstellen.
- „Foto der Platte“ steht jetzt in jedem Editor im Kopf, auf der Startseite und im Pro-Modus beim Papier.
- **Pro-Modus: Ebenen sofort ziehen.** Ein geschriebener Text lässt sich am Rand seines Rahmens oder mit ⌘/Strg verschieben, ein anderer Text gleich beim Ziehen. Ein Klick daneben führt zur Auswahl. „Strich“ greift auch Text, Generatoren und Nachzeichnungen, und V, Escape oder „Zum Blatt“ führen vom Vergleichen zurück aufs Blatt.
- Eigenschaften, Suche auf dem iPad, Prüfansicht, Plattenfoto und Telefonleiste passen ohne Scrollen und ohne abgeschnittene Wörter. Der Pro-Modus zeigt dieselben Kacheln wie der einfache.
- Vor dem Ausgeben mit mehreren Stiften steht, dass das Anhalten zum Stiftwechsel ungeprüft ist. „Über“ und die Startseite nennen die Zählung der Seitenaufrufe.

- Alle Bausteine nach den neuen Entwürfen, mit Tastatur, Screenreader, Touch-Größen und Rücksicht auf „weniger Bewegung“.
- Pro-Modus auf dem iPad hochkant: Bereiche klappen zur Symbolspalte zusammen. Auf Telefonbreite gilt der einfache Modus.

## Bugfixes

- **Auge in der Ebenenliste:** Der Klick mit der Maus wählte die Zeile, statt die Ebene aus- oder einzublenden. Beim Ziehen bleibt der Inhalt der Zeile sichtbar.
- **Vorschaubilder** zeigen mehrere Stifte einer Ebene in ihren Farben.
- **Neues landet im erreichbaren Teil:** Text, Zeichnungen, Generatoren, 3D-Modelle und Vorlagen kommen auch auf gedrehtem oder überstehendem Papier dorthin, wo der Stift hinkommt. Bisher zählte nur gerade liegendes Papier.
- Kopfzeile auf dem Telefon: Der Name des Projekts liegt nicht mehr über den Knöpfen.
- **Ansichtenblatt füllt immer das Blatt:** Es richtet sich in beiden Modi nach dem Papier, auch in alten Projekten und beim Wechsel von Format oder Ausrichtung. Verschieben, Vergrößern und Drehen entfallen, der gedruckte Maßstab stimmt damit immer. Der Platz wird besser genutzt, und ein zu großer Maßstab wird gemeldet. Die Drehfolge füllt das Blatt beim Umschalten.
- Zahlenfelder übernehmen die Eingabetaste nur noch einmal. X und Y sprangen vorher doppelt so weit.
- **Bereiche im Pro-Modus** lassen sich nicht mehr seitlich rollen, und bei schmaler Spalte wird nichts mehr abgeschnitten.
- **Handschrift erfassen:** Beschreibung, Schriftbeispiel und Beispieltext folgen der gewählten Sprache der Texte, nicht mehr der Sprache der Oberfläche.
- Ein präparierter Text aus der Zwischenablage kann den Tab nicht mehr einfrieren.
- Punkt, Komma, Doppelpunkt und Semikolon saßen in Hershey Sans, Hershey Serif und der Beschriftung zu hoch.
- Seitenkennung wird auch auf gewölbtem Papier gelesen (bis 4 mm statt 1,2 mm).
- Gespiegelte Nachzeichnung: Das Foto liegt im Vergleich und unter dem Blatt jetzt genauso herum wie die Linien, in beiden Modi.
- Stifttest und Funktionsgraph schreiben Zahlen im Englischen mit Punkt. Das erste Blatt ist in Nordamerika US Letter.
- Spiegeln, Drehen und Ausrichten verpuffen nicht mehr, während eine Ebene noch zeichnet.
- Alte Adressen für Stift und SVG führen wieder ans Ziel.
- Nachzeichnen findet Blattecken auch im Schatten und teilt Farben verlässlich auf Stifte auf.
- **Dichte beim 3D-Modell** wirkt jetzt: Schraffur, Kreuzschraffur und Linien entlang der Form werden von 0,4 bis 2 fünfmal so dicht, vorher änderte sich kaum etwas. Der Schlagschatten verschwindet bei hoher Dichte nicht mehr.
- Schnelles Hin und Her an einem Regler ließ manchmal ein veraltetes Bild auf dem Blatt stehen. 3D-Modelle springen beim Drehen und Einstellen nicht mehr zur Seite.
- Widerrufen in Textfeldern nimmt Änderungen am Blatt zurück, nicht nur Getipptes.
- Regler im Pro-Modus rutschen nicht mehr weg, während gezeichnet wird. Klick, Taste, Klick auf dem Blatt gilt nicht mehr als Doppelklick.
- Semikolon der Schrift EMS Elfin: Der Punkt saß weit rechts neben dem Zeichen.

- Fehlende Zeichen einer Schrift werden gemeldet statt still weggelassen.
- Labyrinth, Spirograph, Raumfüller, Funktionsgraph, Klangwelle, Papier und Stifttest zeichnen sauberer und mit besseren Vorgaben.
- Striche, die auf sich selbst umkehren, verlieren im Export nicht mehr ihre Spitze.
- „Bild in einem Zug“ zieht keine langen Querlinien mehr durchs Bild.
- **Ansichtenblatt auf Englisch:** Das Schriftfeld stand immer auf Deutsch. Die Sprache auf dem Blatt lässt sich jetzt wählen.

- **Zwei Fenster mit demselben Projekt** überschreiben sich nicht mehr. Bei einem Konflikt geht die Arbeit als Kopie „Name (2)“ weiter.
- **Nichts geht mehr still verloren:** Klappt das Sichern nicht, bleibt das Blatt offen und lässt sich als Datei sichern. Was beim Schließen noch nicht gesichert war, ist beim nächsten Start da.
- **Zu schwere oder präparierte Dateien** legen die App nicht mehr lahm. Stürzt ein Projekt ab, öffnet es sich beim nächsten Start nicht von selbst.
- Die Sperre vor dem Export prüft auch Tempo, Farbe und Versatz. Fremde Schriften ersetzen keine eingebauten mehr.
- Nach dem Ausrollen einer neuen Fassung sichert die App und lädt sich neu. Dazu eine 404-Seite.

- **Datei direkt nach dem Laden geöffnet:** Das letzte Projekt legte sich darüber. Jetzt bleibt die geöffnete Datei samt Auswahl stehen.
- **Klick auf eine Ebene ging ins Leere,** wenn die Liste im selben Moment weiterrückte. Beim ersten Klick springt sie auch nicht mehr.
- **Lupe beim Ziehen der Ecken:** Sie erschien ab der zweiten Ecke erst nach einem Klick. Jetzt ist sie bei jeder Ecke sofort da.
- **Ruckeln bei sehr viel Tinte:** Die rote Tinte dort, wo der Stift nicht hinkommt, wird nur noch gezeichnet, soweit sie zu sehen ist.
- **Text im Foto ging verloren:** Wer schnell ins nächste Feld wechselte, während die Schrift noch lud, überschrieb damit den Text davor. Jetzt bleibt jeder an seiner Stelle.
- **Mulden in 3D-Modellen:** Ihr Rand riss dort ab, wo sie flach auslaufen. Jetzt ist er durchgehend gezeichnet.

## Sonstiges

- README auf Deutsch und Englisch neu, mit Bildern und dem, was noch nicht geprüft ist. Ordner `legacy/` entfernt. Kacheln neu rechnen: `pnpm kacheln`.
- Neues Gerüst mit Vite, React und TypeScript. Schwere Arbeit läuft im Worker und lässt sich abbrechen.
- Strenge CSP mit Trusted Types, kein Drittskript, jede importierte Datei wird geprüft.
- Automatische Prüfung und Ausrollen über GitHub Actions, Dependabot, CodeQL, `SECURITY.md`, `THIRD_PARTY.md`.
- Alte 3D-Projekte behalten ihre Drehung.
- Schnittstellen und Messwerte: `docs/ENGINE-GENERATOREN.md`, `docs/PRUEFSTAND-PLATTE.md`; Plattenfoto neu messen mit `pnpm platte`.
- Bausteine und Aufbau der Oberfläche: `docs/UI.md`.
