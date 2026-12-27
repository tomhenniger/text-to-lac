// node bau.mjs [name …]  → schreibt ../<name>.html
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { EN, ENGLISCH } from './sprache.mjs';
const wahl = process.argv.slice(2), ordner = new URL('seiten/', import.meta.url);
for (const d of fs.readdirSync(ordner).filter(d => d.endsWith('.mjs')).sort()) {
  const n = d.replace('.mjs', ''); if ((wahl.length && !wahl.includes(n)) || (EN && !ENGLISCH.includes(n))) continue;
  const html = (await import(new URL(d, ordner))).default();
  fs.writeFileSync(new URL(`../${n}${EN ? '-en' : ''}.html`, import.meta.url), html); console.log(n + (EN ? '-en' : ''), (html.length / 1024).toFixed(0) + ' KB');
}
if (!EN) execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...wahl], { env: { ...process.env, SPRACHE: 'en' }, stdio: 'inherit' });
