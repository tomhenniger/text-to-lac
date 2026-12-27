# Sicherheit

**Lücke melden:** bitte nicht als öffentliches Issue, sondern über „Report a vulnerability“ im Reiter
[Security](https://github.com/tomhenniger/text-to-lac/security/advisories/new). Hilfreich sind die Datei
oder Schritte, mit denen es sich nachstellen lässt. Gepflegt wird die Fassung auf https://handschrift.art.

**Was geschützt wird.** Handschrift läuft ganz im Browser, ohne Server und Konto. Angreifbar sind fremde
Dateien, fremder Code und die Maschine:

- Jede Datei wird gegen ein Schema gelesen und Feld für Feld neu aufgebaut, mit Grenzen für Größe, Anzahl
  und Zahlenbereich (`src/store/schema.ts`). SVG wird nur gelesen, nie in die Seite eingehängt.
- Eine strenge CSP mit Trusted Types gilt im Build (`vite.csp.ts`). Es gibt keine Drittskripte.
- Schwere Arbeit läuft im Worker mit Zeitgrenze.
- Die Maschinen-Presets mit Start-G-Code sind fest eingebaut und per SHA-256 im Test gesichert; keine Datei
  kann sie ändern. Vor jedem Export prüft eine Sperre, dass alles im Arbeitsbereich liegt.
- Pakete haben exakte Versionen und führen keine Installationsskripte aus; Actions sind auf Commits gepinnt.

**Grenze:** GitHub Pages kann keine Header setzen. `frame-ancestors` fehlt deshalb; `src/guard.ts` verhindert
das Einrahmen per Skript.

---

**English:** Please report vulnerabilities privately via the Security tab ("Report a vulnerability"), not as
a public issue.
