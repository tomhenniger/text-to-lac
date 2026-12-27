# Vorbilder aus 21st.dev

Gesucht am 27.12.2026 über den 21st-MCP. Übernommen werden Aufbau und Verhalten, nie Farben, Schrift, Radien oder
Code. Quelltext gelesen: Upload Stack, Outline Inspector Panel, Draggable Priority List. Bei allen anderen
beruht die Auswahl auf Vorschaubild und Beschreibung.

| Bildschirm | Vorbild | Was übernommen wird | Was nicht |
|---|---|---|---|
| Pro, Gesamtaufbau | [OpenLight](https://21st.dev/community/apps/openlight) | schmale Werkzeugspalte links, eine feste Spalte rechts mit Ebenen über Reglern, Zoom unten | Histogramm, farbige Regler |
| Pro, Eigenschaften | [Outline Inspector Panel](https://21st.dev/@aloksivastava1025/components/outline-inspector-panel) | Die ganze Zeile ist die Schiene; auf der Zahl relativ ziehen, Doppelklick zum Tippen, Griff weicht der Beschriftung | große Radien, Titel in Großbuchstaben, blauer Akzent |
| Pro, Eigenschaften | [CodeImage](https://21st.dev/community/apps/codeimage) | Gruppen mit Beschriftung links und kleinem Umschalter rechts | bunte Vorschaukarten |
| Pro, Menüleiste | [Menubar (ReUI)](https://21st.dev/@sean0205/components/menubar) | Kürzel rechtsbündig, Trennlinien, ausgegraute Zeilen bleiben stehen, Untermenüpfeil | Kasten um die Leiste |
| Pro, Optionsleiste | [Image Editor Toolbar](https://21st.dev/@cnippet-dev/components/v-toolbar-3) | Gruppen durch feine Striche getrennt, Hauptaktion ganz rechts | schwebende Leiste |
| Pro, Ebenen | [Draggable Priority List](https://21st.dev/@nikhiljainsam/components/draggable-priority-list) | Umordnen per Tastatur: Leertaste greift, Pfeile schieben, Esc bricht ab | einzelne Karten je Zeile, Rangzahlen |
| Befehlssuche | [Command Palette (emiralbayrak038)](https://21st.dev/@emiralbayrak038/components/command-palette) | Gruppen, vorgewählter erster Treffer, Kürzel rechts, Tastenhilfe unten | Symbolkästchen, Großbuchstaben |
| Einfach, Start | [Excalidraw](https://21st.dev/community/apps/excalidraw) | viel freie Fläche, wenige Bedienelemente am Rand | schwebende Inseln |
| Erfassen, Auswahl | [Radio Group mit Trennlinien](https://21st.dev/@sean0205/components/c-radio-group-8) | eine Gruppe mit Haarlinien statt einzelner Karten | |
| Erfassen, Schritte | [Stepper (corr)](https://21st.dev/@corr/components/stepper) | erledigt mit Haken, aktuell hervorgehoben, Rest leise | Kreise um die Zahlen |
| Übungsblatt | [Signature Pad (kuratlielia)](https://21st.dev/@kuratlielia/components/signature-pad) | Grundlinie im Feld, Widerrufen direkt daneben | Speichern-Knopf: Kästchen sichern sich selbst |
| Papier einlesen | [Upload Stack](https://21st.dev/@ham7a311/components/upload-stack) | nach Dringlichkeit sortiert: Fehler, laufend, wartend, fertig; fertige Zeilen werden kleiner; Status für Vorleser | Dateityp-Kacheln, gestapelte Kanten |
| Papier einlesen | [Upload Queue](https://21st.dev/@infiniterraetincelle/components/upload-queue) | Fehlergrund als Satz in der Zeile, die anderen laufen weiter | Balken auch bei fertigen Dateien |
| Ecken ziehen | [Image Cropper (keyframery)](https://21st.dev/@keyframery/components/keyframery-image-cropper) | Außenbereich abgedunkelt, helle runde Griffe | rechteckiger Ausschnitt |
| Vorher/Nachher | [Image Compare (chatcn)](https://21st.dev/@aadixc0de/components/image-compare) | Ziehen, Klicken und Pfeiltasten; Schilder für beide Seiten | |
| Ausgeben | [Playback Scrubber](https://21st.dev/@sltowl/components/matte-scrub-slider) | Abspielkopf auf Balken, Vergangenes kräftig, Kommendes blass | Wellenform |
| Startseite | [Tally](https://21st.dev/community/sites?site=tally.so&section=02-section) | Das Produkt selbst ist die Bühne, knapper Titel darüber | Kritzeleien am Rand, zentrierter Aufbau |
| Generatoren | [Thumbnail Image Viewer](https://21st.dev/@ibrandify/components/thumbnail-image-viewer) | ein großes Ergebnis, daneben kleine echte Vorschauen | Pfeile über dem Bild |
| Ebenen, Stiftreihenfolge | [Reorder List](https://21st.dev/@ddoemonn/components/reorder-list), [Drag Item](https://21st.dev/@ai2/components/item-drag) | gegriffene Zeile hebt sich, die anderen rücken nach | Karten je Zeile |
| Textprobe, Grenzen | [Clip Trimmer](https://21st.dev/@kokonutd/components/kokonut-clip-trimmer) | Griffe an senkrechten Grenzen, Inhalt dazwischen sofort sichtbar | Zeitleiste, dunkler Kasten |
| Anlässe | [Live Preview Form](https://21st.dev/@dhxwhy/components/live-preview-form) | Felder füllen sich in der Vorschau, der Platz leuchtet mit | Kreditkarten-Optik |
| Auswahl im einfachen Modus | [Option Picker](https://21st.dev/@goosen-x/components/gooseui-option-picker) | Ring statt Farbfläche | große Radien |

Die Funde der letzten fünf Zeilen (Runde zwei) beruhen auf Vorschaubild und Beschreibung, nicht auf Quelltext.

## Lücken

- **Vektor-Editor:** Die Suche unter Anwendungen lieferte nichts. Bézier, Knoten, Lineale und Auswahlgriffe folgen
  deshalb Photoshop und Figma aus eigener Kenntnis.
- **Ecken mit Perspektive:** Es gibt nur rechteckige Zuschnitte. Vier freie Ecken, Lupe und perspektivisches Gitter
  sind eigener Entwurf.
- **Schriftprüfung mit Scan unter dem Strich, Übungsblatt mit vielen Kästchen, Zeitleiste nach Stiften, gesperrter Export:**
  kein passender Treffer, eigener Entwurf.
- **Stiftwahl, neun Felder, Plattenfoto mit Erkennung, Ansichtenblatt, Lichtrichtung:** nichts Passendes. Farbwähler passen
  nicht, weil Stifte feste Sorten sind.
- **Briefmaße:** Anschriftfeld 85 × 45 mm, 20 mm von links, 45 mm von oben (DIN 5008, Form B) nach
  [onlinebrief24](https://www.onlinebrief24.de/storage/downloads/masse_briefbogen_din_5008_typ_b.pdf) und
  [Haufe](https://www.haufe.de/id/beitrag/perfekt-strukturiert-din-gerechte-korrespondenz-5-seitenraender-HI14225527.html).

## Prüfung mit `check`

Geprüft wurden das gemeinsame Baustein-CSS sowie gekürzte Auszüge von Startseite und Pro-Modus, nicht jede Datei
vollständig. Ergebnis: 0 Fehler, 0 Warnungen, 1 Hinweis (Farbwerte im Token-Block selbst).
