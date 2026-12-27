# Abhängigkeiten

Jede Abhängigkeit hat hier einen Grund. Versionen sind exakt, Installationsskripte sind aus
(`pnpm-workspace.yaml`).

## Im Programm

| Paket | Wozu | Warum nicht selbst |
|---|---|---|
| react, react-dom | Oberfläche | in SPEC §2 gesetzt |
| zustand | Zustand von Editor und Bibliothek | in SPEC §2 gesetzt; ein kleiner Baustein ohne eigene Abhängigkeiten |
| radix-ui | Menüs, Dialoge, Aufklapper, Hinweistexte, Menüleiste, Umschalter | Fokusführung, Tastatur und Screenreader sind viel Kleinarbeit mit vielen Browserfällen. Nur benutzte Teile landen im Paket |
| opentype.js | TTF/OTF lesen, nur im Bedarfsfall geladen | Schriftformate sind groß und fehleranfällig |
| qrcode-generator | QR-Matrix | Fehlerkorrektur und Maskenwahl; keine eigenen Abhängigkeiten |

## Zum Bauen und Prüfen

| Paket | Wozu |
|---|---|
| vite, @vitejs/plugin-react | Bauen, Entwicklungsserver |
| tailwindcss, @tailwindcss/vite | Stile |
| typescript, @types/* | Typprüfung |
| eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, globals | Regeln, darunter „kein `innerHTML`, kein `eval`“ |
| vitest | Tests in Node |
| @playwright/test | Tests in Chromium und WebKit |
| @axe-core/playwright | findet Barrieren in Bausteinseite und Anwendung |
| fake-indexeddb | Ablage in Node testen |
| jsqr (Apache-2.0) | liest im Test die gezeichneten QR-Codes zurück |

## Bewusst nicht dabei

- **Radix Select**: setzt ein `<style>` per `innerHTML`, das weisen die Trusted Types ab. `Select` in `ui/menu.tsx` nutzt `DropdownMenu`.
- **lucide-react, eine Bewegungsbibliothek**: Die Symbole sind eine JSON-Datei, Bewegung sind CSS-Übergänge und `ui/motion.ts`.
- **three.js**: Das 3D-Modell braucht nur Projektion und verdeckte Kanten, das rechnet `model3d/`.
- **pdf-lib**: Die Vorlage besteht aus Linien und Ein-Linien-Schrift, `template/pdf.ts` schreibt sie direkt.
- **idb, zod**: Beides sind wenige Zeilen (`store/db.ts`, `store/schema.ts`). Die eigene Prüfung baut Werte neu
  auf und zählt Punkte über die ganze Datei.
- **jszip**: `.lac` braucht nur unkomprimiertes ZIP, `output/zip.ts`.
