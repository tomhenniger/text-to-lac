import { seite, kopf, schritte, ic, knopf, tinte, T, verschiebe, setze, schriftart, pfad, huelle, nurSym } from '../teile.mjs';
import { zeichen } from '../vorlagen.mjs';
import { SCHRITTE } from './erfassen-wahl.mjs';
const G = 66, V = 38, B = 96, HO = 96;
const scan = (st, b) => `<g filter="url(#tinte)"><path class="t" d="${pfad(st)}" stroke="#8c9cc9" stroke-width="${b}"/></g>`;
const gr = `<path class="t" d="M8 ${G}h${B - 16}" stroke="#a9c3d6" stroke-width=".8"/>`;
const reiss = st => st.flatMap((s, i) => { if (i !== st.length - 1 && st.length > 1) return [s]; const n = s.length, a = Math.max(2, Math.floor(n * .42)), b = Math.max(a + 1, Math.ceil(n * .62)); return [s.slice(0, a), s.slice(b - 1)]; }).filter(s => s.length > 1);
const dichter = st => st.map(s => s.flatMap((p, i) => i ? [1, 2, 3].map(j => [s[i - 1][0] + (p[0] - s[i - 1][0]) * j / 3, s[i - 1][1] + (p[1] - s[i - 1][1]) * j / 3]) : [p]));
const mk = (c, saat) => zeichen(c, saat, { b: B, g: G, v: V });
const l = dichter(mk('t', 21)), k = mk('k', 4), g = verschiebe(mk('g', 9), 0, 14), ae = mk('ä', 15), n = mk('n', 33);
const punkt = ae.map((s, i) => [i, Math.min(...s.map(p => p[1]))]).sort((a, b) => a[1] - b[1])[0][0];
const FLECK = [[72, 30], [76, 27.5], [79, 29], [77, 32]];
const AUF = [
  ['t', 'Strich gerissen', l, reiss(l), ''], ['ä', 'Ein Punkt fehlt', ae, ae.filter((_, i) => i !== punkt), ''],
  ['g', 'Ragt aus dem Kästchen', g, g, `<path class="t" d="M4 88h${B - 8}" stroke="var(--color-tinte-rot)" stroke-width="1" stroke-dasharray="3 3"/>`],
  ['k', 'Fleck mitgelesen', [...k, FLECK], [...k, FLECK], ''], ['€', 'Kästchen ist leer', [], [], ''],
];
const bild = ([c, , sc, er, ex], w, kn) => `<svg width="${w}" height="${kn ? 288 : w}" viewBox="0 ${kn ? 12 : 0} ${B} ${kn ? 73.500 : HO}" aria-hidden="true"><rect width="${B}" height="${HO}" fill="#f1eee6"/>${gr}${sc.length ? scan(sc, kn ? 4.6 : 5) : ''}${ex}${er.length ? `<path class="t" d="${pfad(er, { weich: !kn })}" stroke="var(--color-akzent)" stroke-width="${kn ? .7 : 1.6}"/>` : ''}${kn ? er.flat().map((p, i, a) => `<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r=".95" fill="#f1eee6" stroke="var(--color-akzent)" stroke-width=".5"/>`).join('') : ''}</svg>`;
const zelle = (c, i, br = 1) => { const b = 52 * br, st = zeichen(c, 500 + i * 11, { b, g: 37, v: c.length > 1 ? 15 : 18 }); return `<button class="ze${AUF.some(a => a[0] === c) ? ' auf' : ''}" aria-label="${c}, ${c.length > 1 ? 3 : 4} Formen" style="grid-column:span ${br}"><svg width="${b}" height="52" viewBox="0 0 ${b} 52" aria-hidden="true">${c === '€' ? '' : tinte(st, T.schwarz, 1.5)}</svg><span>${c === '€' ? '0' : c.length > 1 ? 3 : 4}</span></button>`; };
let z = 0;
const gruppe = (t, l, br) => `<section><h2>${t}</h2><div class="bogen">${l.map(c => zelle(c, z++, br)).join('')}</div></section>`;
const probe = setze('Der Fuchs springt über den\nBach. Schöne Grüße!', { ...schriftart, versal: 6, x: 9, y: 9, zeile: 15, saat: 6 });
export default () => seite({ einfach: true,
  titel: 'Handschrift prüfen',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden}
main{display:grid;grid-template-columns:minmax(0,1fr) 424px;min-height:0}
.li{padding:24px 32px 0;min-height:0;overflow:hidden}
h1{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600;margin-bottom:4px}
.auff{display:grid;grid-template-columns:repeat(5,1fr);border-radius:var(--radius-lg);border:1px solid var(--color-linie-stark);overflow:hidden;margin:16px 0 20px;background:var(--color-feld)}
.auff button{display:grid;grid-template-columns:72px 1fr;gap:10px;align-items:center;padding:10px;min-width:0}.auff button+button{border-left:1px solid var(--color-linie)}
.auff button:hover{background:var(--color-schwebe)}.auff button[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--color-akzent-text)}.auff button:first-child{border-radius:6px 0 0 6px}
.auff svg{border-radius:var(--radius-sm)}.auff .c{font-weight:600;font-size:var(--text-lg)}.auff .w{font-size:var(--text-sm);line-height:var(--lh-sm);color:var(--color-leise);display:block}
h2{font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500;color:var(--color-leise);margin:0 0 6px}
section+section{margin-top:14px}
.bogen{display:grid;grid-template-columns:repeat(18,52px);background:var(--color-papier);gap:1px;width:max-content;box-shadow:0 0 0 1px #cdd4d0}
.ze{position:relative;height:52px;box-shadow:0 0 0 1px #e3e6e3}.ze:hover{background:#eef2ef}
.ze span{position:absolute;right:4px;bottom:1px;font-size:11px;line-height:14px;color:#5a645f;font-variant-numeric:tabular-nums}
.ze.auf::before{content:"";position:absolute;left:5px;top:5px;width:7px;height:7px;border-radius:var(--radius-sm);background:var(--color-tinte-rot)}
.re{border-left:1px solid var(--color-linie);display:flex;flex-direction:column;min-height:0}
.det{padding:20px 24px;display:grid;gap:14px}
.det .to{display:flex;align-items:baseline;gap:10px}.det .to b{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600}
.gr2{display:grid;gap:12px}.gr2 svg{border-radius:var(--radius-sm)}
.gr2 .sp{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.formen{display:flex;gap:8px;align-items:center}.formen button{flex:none;border-radius:var(--radius-sm);overflow:hidden;box-shadow:0 0 0 1px var(--color-linie-stark)}.formen button[aria-pressed=true]{box-shadow:0 0 0 2px var(--color-akzent)}
.pro{margin-top:auto;border-top:1px solid var(--color-linie);background:var(--color-tisch);padding:16px 24px 20px;display:grid;gap:12px}
.pro>svg{width:100%;height:auto}.pro .f{height:40px}.pro .f input{border:0;background:none;outline:0;width:100%;min-width:0}
footer{display:flex;align-items:center;gap:12px;padding:12px 20px 12px 32px;border-top:1px solid var(--color-linie)}`,
  inhalt: kopf({ mitte: schritte(SCHRITTE, 2), rechts: `<button class="k mittel ohne">${ic('x', 18)}Später weiter</button>` }) + `
<svg width="0" height="0" style="position:absolute"><filter id="tinte" x="-.1" y="-.1" width="1.2" height="1.2"><feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.6"/><feGaussianBlur stdDeviation=".55"/></filter></svg>
<main><div class="li" data-darf><h1>5 Zeichen solltest du dir ansehen</h1><p class="leise">Der Rest ist gut gelesen. Tippe auf ein Zeichen, um seine Formen zu sehen.</p>
<div class="auff" role="group" aria-label="Auffällige Zeichen">${AUF.map((a, i) => `<button aria-pressed="${i === 0}">${bild(a, 72)}<span style="min-width:0"><span class="c">${a[0]}</span><span class="w">${a[1]}</span></span></button>`).join('')}</div>
${gruppe('Kleinbuchstaben', [...'abcdefghijklmnopqrstuvwxyzäöüß'])}${gruppe('Großbuchstaben', [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'])}${gruppe('Ziffern und Zeichen', [...'0123456789.,;:!?-()"/&+=%@€'])}${gruppe('Verbindungen und Wörter', ['ch', 'sch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'und'], 2)}</div>
<div class="re"><div class="det"><div class="to"><b>t</b><span>Strich gerissen</span><span class="leise zahl" style="margin-left:auto">Form 2 von 4</span></div>
<div class="gr2">${bild(AUF[0], 376, true)}<div class="formen" role="group" aria-label="Formen">${[11, 21, 31, 41].map((s, i) => { const t = mk('t', s); return `<button aria-pressed="${i === 1}" aria-label="Form ${i + 1}">${bild(['t', '', i === 1 ? l : t, i === 1 ? reiss(l) : t, ''], 56)}</button>`; }).join('')}<span class="leise" style="font-size:var(--text-sm);line-height:var(--lh-sm);margin-left:6px">Unter der Linie liegt dein Scan.</span></div><div class="sp">${knopf('Lücke schließen', { extra: 'mittel' })}${knopf('Neu schreiben', { extra: 'mittel' })}${knopf('Bearbeiten', { extra: 'mittel' })}${knopf('Verwerfen', { extra: 'mittel gefahr', art: 'ohne' })}</div></div>
</div>
<div class="pro"><svg class="blatt" viewBox="0 0 150 41" role="img" aria-label="Probetext in deiner Handschrift">${tinte(probe, T.blau, .6)}</svg><label class="f"><span class="nur-vorlesen">Probetext</span><input value="Der Fuchs springt über den Bach. Schöne Grüße!"></label></div></div></main>
<footer><span class="leise">Du kannst auch fertig sein, ohne alles zu klären. Fehlende Zeichen meldet dir das Programm beim Schreiben.</span><span style="margin-left:auto"></span>${knopf('Alle verwerfen', { art: 'ohne', extra: 'gross' })}${knopf('Handschrift sichern', { art: 'haupt', extra: 'gross' })}</footer>`,
});
