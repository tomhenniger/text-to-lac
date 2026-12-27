# Handschrift

🇩🇪 **[Deutsche Version](README.de.md)** · App: **https://handschrift.art**

Handschrift (German for “handwriting”) turns text, photos and drawings into pen paths for the Bambu Lab A2L with its pen
holder, in your own handwriting if you like. You open the resulting `.lac` file in Bambu Suite. Everything runs in the
browser: no account, no server. Your texts, photos and handwriting stay on your device.

![Start screen: write text, trace a drawing, capture your handwriting](docs/bilder/start-en.webp)

## What it does

- **Write text** in one of 18 built-in single-line fonts, your own handwriting, or a TTF/OTF (drawn as outlines). Letters,
  envelopes, postcards, folded cards and labels come with ready-made fields.
- **Capture your handwriting** on screen or on a printed template. 30 characters are enough to start (31 in German); missing
  ones are filled in and marked as such.
- **Trace drawings**: photograph the sheet, check the corners, take the lines, split across several pens if you want.
- **Photograph the plate**: the app finds the paper on the mat and you write directly onto it.
- **Generators**: 3D models (STL, OBJ, 3MF), contours, mandalas, mazes, QR codes, audio waveforms and more.
- **Export** as `.lac`, SVG, PNG or a project file, with a simulation and the pen order.

| | |
|---|---|
| ![Photo and traced lines side by side](docs/bilder/nachzeichnen-en.webp) | ![Generator overview](docs/bilder/generatoren-en.webp) |
| ![Sheet on the plate, a computed sample photo here](docs/bilder/platte-en.webp) | ![Pro mode with tools and layers](docs/bilder/pro-en.webp) |

## How to use it

1. Open https://handschrift.art and choose “Write text”.
2. Type, then pick the style, the pen and the place on the sheet.
3. Choose “Export for Bambu Suite”, save the file and open it in Bambu Suite.
4. Before your first sheet, calibrate the position (“File” menu in Pro mode, otherwise command search): draw a cross, measure it, enter the offset.

**Simple mode** takes you step by step. **Pro mode** shows the same sheet with layers, tools and every measurement; switch at the
top right at any time. Phones only get simple mode. ⌘K or Ctrl+K searches commands.

Projects and handwriting live in this browser only. Clearing the browser data deletes them. “Back up everything…” writes one file
with all of it.

## What it does not do

- It does not talk to the printer. Bambu Suite does the drawing.
- It is made for the A2L only. For other plotters there is SVG.
- It does not sync between devices. Files are the way to move things.
- It is not entirely free of outside services: Spotify codes are drawn by Spotify, which learns the link and your IP address when
  you fetch one. On handschrift.art, GoatCounter counts page views, without cookies and with the path only; not at all with “Do Not
  Track”.

## What has not been tested

- **There is no record of version 2 running on a real printer**, nor of Bambu Suite opening a file with several pens. What is
  proven is that, for the same strokes, the file matches version 1 byte for byte as long as no per-pen speed and no position
  offset is involved (`src/engine/output/lac.test.ts`).
- We do not know whether the machine stops for a **pen change**. With “Separate file for each pen” you change it yourself.
- All **times are estimates** from distance and speed, without warm-up or pen changes.
- The measurements for reading templates, the plate and writing samples come from **computed photos**, not real ones:
  [reading and tracing](docs/PRUEFSTAND.md), [plate](docs/PRUEFSTAND-PLATTE.md), [writing sample](docs/PRUEFSTAND-TEXTPROBE.md)
  (in German).

## Build it yourself

You need Node 24 or later and pnpm.

```bash
pnpm install
pnpm dev          # development
pnpm build        # type check, build into dist/
pnpm lint
pnpm test         # Vitest
pnpm exec playwright install chromium webkit
pnpm e2e          # browser tests against the build
```

| Folder | Contents |
|---|---|
| `src/engine/` | fonts, image recognition, generators, output; no DOM, no React |
| `src/workers/`, `src/store/` | background work; storage in the browser |
| `src/app/`, `src/features/`, `src/ui/` | shell, individual areas, building blocks |
| `public/app/` | redirects for version 1 addresses |
| `tests/`, `tools/` | tests; benchmark, template and tile generators |

More, in German: [specification](docs/SPEC.md), [engine](docs/ENGINE.md), [interface](docs/UI.md), [design](DESIGN.md),
[security](SECURITY.md).

Third-party parts and fonts are listed in [THIRD_PARTY.md](THIRD_PARTY.md). Handschrift is an independent project and is not
affiliated with Bambu Lab.
