// node bau.mjs [name …]  → schreibt ../<name>.html
import fs from 'node:fs';
const wahl = process.argv.slice(2), ordner = new URL('seiten/', import.meta.url);
for (const d of fs.readdirSync(ordner).filter(d => d.endsWith('.mjs')).sort()) {
  const n = d.replace('.mjs', ''); if (wahl.length && !wahl.includes(n)) continue;
  const html = (await import(new URL(d, ordner))).default();
  fs.writeFileSync(new URL(`../${n}.html`, import.meta.url), html); console.log(n, (html.length / 1024).toFixed(0) + ' KB');
}
