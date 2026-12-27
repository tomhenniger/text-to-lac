import { seite, tinte, T } from '../teile.mjs';
import { pruefblatt } from '../pruefblatt.mjs';
export default () => { const P = pruefblatt(); return seite({ einfach: true, titel: 'Prüfblatt, das Blatt', stil: `
body{background:var(--color-tisch);display:grid;place-items:center}
.pb{width:min(210mm,100vw - 60px);height:auto}
@media print{@page{size:A4;margin:0}body{display:block;background:none}.pb{width:210mm;box-shadow:none;background:#fff!important}}`,
  inhalt: `<main data-darf><svg class="blatt pb" viewBox="0 0 210 297" role="img" aria-label="Prüfblatt mit sieben Abschnitten: Vergleich, Alphabet, Wiederholung, Verbindungen, Alltag, Größen, Maß">${tinte(P.st, T.schwarz, .3)}</svg></main>` }); };
