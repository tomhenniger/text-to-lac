// Erzeugt DESIGN.md aus design.vorlage.md und tokens.mjs
import fs from 'node:fs';
import { farben, schrift, abstand, masse, dauer, kurven, themeBlock, kontrast, paare } from './tokens.mjs';
const k = n => n.toFixed(1).replace('.', ',');
let t = fs.readFileSync(new URL('design.vorlage.md', import.meta.url), 'utf8');
const w = { THEME: themeBlock(), ABSTAND: abstand.join(', '), WEISS: kontrast('#ffffff', farben.akzent[0]).toFixed(2).replace('.', ',') + ' : 1',
  DAUERN: Object.entries(dauer).map(([n, [d, z]]) => `| `+'`'+n+'`'+` | ${d} | ${z} |`).join('\n'), KURVEN: Object.entries(kurven).map(([n, [, z]]) => `| `+'`'+n+'`'+` | ${z} |`).join('\n'),
  FARBEN: Object.entries(farben).map(([n, [d, h, z]]) => `| \`${n}\` | \`${d}\` | \`${h}\` | ${z} |`).join('\n'),
  KONTRAST: paare.map(([a, b]) => `| ${a} auf ${b} | ${k(kontrast(farben[a][0], farben[b][0]))} | ${k(kontrast(farben[a][1], farben[b][1]))} |`).join('\n'),
  SCHRIFT: Object.entries(schrift).map(([n, [g, z, f]]) => `| \`text-${n}\` | ${g} / ${z} | ${f} |`).join('\n') };
for (const [n, v] of Object.entries(masse)) w['m.' + n] = v;
t = t.replace(/\{\{(.+?)\}\}/g, (_, n) => { if (!(n in w)) throw new Error(n); return w[n]; });
fs.writeFileSync(new URL('../../../DESIGN.md', import.meta.url), t);
