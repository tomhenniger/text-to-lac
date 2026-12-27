import { seite, kopf, schritte, ic, knopf, tinte, T, verschiebe, setze, schriftart, pfad, huelle, nurSym } from '../teile.mjs';
import { zeichen } from '../vorlagen.mjs';
import { MIN, REST, HILFE, herkunft, woraus, fassung, gemischt } from '../leiter.mjs';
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
  ['k', 'Fleck mitgelesen', [...k, FLECK], [...k, FLECK], ''],
];
const bild = ([c, , sc, er, ex], w, kn) => `<svg width="${w}" height="${kn ? 288 : w}" viewBox="0 ${kn ? 12 : 0} ${B} ${kn ? 73.500 : HO}" aria-hidden="true"><rect width="${B}" height="${HO}" fill="#f1eee6"/>${gr}${sc.length ? scan(sc, kn ? 4.6 : 5) : ''}${ex}${er.length ? `<path class="t" d="${pfad(er, { weich: !kn })}" stroke="var(--color-akzent)" stroke-width="${kn ? .7 : 1.6}"/>` : ''}${kn ? er.flat().map((p, i, a) => `<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r=".95" fill="#f1eee6" stroke="var(--color-akzent)" stroke-width=".5"/>`).join('') : ''}</svg>`;
const ERG = 'var(--color-ergaenzt)', ABG = '#5e74b4';
const zelle = (c, i, br = 1) => { const b = 52 * br, st = zeichen(c, 500 + i * 11, { b, g: 37, v: c.length > 1 ? 15 : 18, ...(c === '€' ? { font: HILFE, leben: 0 } : {}) }); return `<button class="ze${AUF.some(a => a[0] === c) ? ' auf' : c === '€' ? ' erg' : ''}" aria-label="${c}, ${c === '€' ? 'ergänzt' : (c.length > 1 ? 3 : 4) + ' Formen'}" style="grid-column:span ${br}"><svg width="${b}" height="52" viewBox="0 0 ${b} 52" aria-hidden="true">${tinte(st, c === '€' ? ERG : T.schwarz, 1.5)}</svg><span>${c === '€' ? '' : c.length > 1 ? 3 : 4}</span></button>`; };
let z = 0;
const gruppe = (t, l, br) => `<section><h2>${t}</h2><div class="bogen">${l.map(c => zelle(c, z++, br)).join('')}</div></section>`;
const probe = setze('Der Fuchs springt über den\nBach. Schöne Grüße!', { ...schriftart, versal: 6, x: 9, y: 9, zeile: 15, saat: 6 });
// Zustand +minimum: nur 31 Zeichen selbst geschrieben, der Rest ist ergänzt und als solcher erkennbar
const HAT = new Set(MIN), schrift = fassung(HAT);
const zelleM = (c, i) => { const h = herkunft(c, HAT), st = zeichen(c, 700 + i * 11, { b: 52, g: 41, v: 18, font: schrift, leben: h === 'eigen' ? 1 : .2 }); return `<button class="ze${h === 'eigen' ? '' : ' erg'}${c === 'ä' ? ' gew' : ''}" aria-label="${c}, ${h === 'eigen' ? 'selbst geschrieben' : h === 'fremd' ? 'ergänzt aus der eingebauten Schrift' : 'ergänzt aus deinem ' + woraus(c)}"><svg width="52" height="66" viewBox="0 0 52 66" aria-hidden="true">${tinte(st, h === 'eigen' ? T.schwarz : h === 'fremd' ? ERG : ABG, 1.5)}</svg>${h === 'abgeleitet' ? `<span>aus ${woraus(c)}</span>` : ''}</button>`; };
const gruppeM = (t, l) => `<section><h2>${t}</h2><div class="bogen">${l.map(c => zelleM(c, z++)).join('')}</div></section>`;
const alleZ = [...'abcdefghijklmnopqrstuvwxyzäöüß', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ', ...'0123456789.,;:!?-–\'"()/&+=%@€'], abgel = alleZ.filter(c => herkunft(c, HAT) === 'abgeleitet').length, fremd = alleZ.filter(c => herkunft(c, HAT) === 'fremd').length;
const aeGross = (() => { const st = zeichen('ä', 70, { b: 96, g: 55, v: 30, leben: .3 }), ys = st.map(s => Math.min(...s.map(p => p[1]))), pk = [...ys.keys()].sort((a, b) => ys[a] - ys[b]).slice(0, 2); return `<svg width="376" height="214" viewBox="0 6 96 ${(96 * 214 / 376).toFixed(1)}" role="img" aria-label="Dein a mit zwei ergänzten Punkten" style="background:var(--color-papier);max-width:100%"><path class="t" d="M20 55.500h56" stroke="#a9c3d6" stroke-width=".5"/><g>${tinte(st.filter((_, i) => !pk.includes(i)), T.schwarz, 1.1)}${tinte(st.filter((_, i) => pk.includes(i)), ABG, 1.1)}</g></svg>`; })();
const probeM = gemischt('Der Fuchs springt über den\nBach. Schöne Grüße!', HAT, { versal: 6, x: 9, y: 9, zeile: 15, saat: 6, leben: .2 }, .6).svg;
const leg = (h, t) => `<li><i class="${h}"></i>${t}</li>`;
export default () => seite({ einfach: true,
  titel: 'Handschrift prüfen',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden}
main{display:grid;grid-template-columns:minmax(0,1fr) 424px;min-height:0}
.li{padding:24px 32px 0;min-height:0;overflow:hidden}
h1{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600;margin-bottom:4px}
.auff{display:grid;grid-template-columns:repeat(4,1fr);border-radius:var(--radius-lg);border:1px solid var(--color-linie-stark);overflow:hidden;margin:16px 0 20px;background:var(--color-feld)}
.auff button{display:grid;grid-template-columns:72px 1fr;gap:10px;align-items:center;padding:10px;min-width:0}.auff button+button{border-left:1px solid var(--color-linie)}
.auff button:hover{background:var(--color-schwebe)}.auff button[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--color-akzent-text)}.auff button:first-child{border-radius:6px 0 0 6px}
.auff svg{border-radius:var(--radius-sm)}.auff .c{font-weight:600;font-size:var(--text-lg)}.auff .w{font-size:var(--text-sm);line-height:var(--lh-sm);color:var(--color-leise);display:block}
h2{font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500;color:var(--color-leise);margin:0 0 6px}
section+section{margin-top:14px}
.bogen{display:grid;grid-template-columns:repeat(18,52px);background:var(--color-papier);gap:1px;width:max-content;box-shadow:0 0 0 1px #cdd4d0}
.ze{position:relative;height:52px;box-shadow:0 0 0 1px #e3e6e3}.ze:hover{background:#eef2ef}
.ze span{position:absolute;right:4px;bottom:1px;font-size:11px;line-height:14px;color:#5a645f;font-variant-numeric:tabular-nums}
.ze.auf::before{content:"";position:absolute;left:5px;top:5px;width:7px;height:7px;border-radius:var(--radius-sm);background:var(--color-tinte-rot)}
.ze.erg{background:#f4f5f3;box-shadow:none}.ze.erg::after{content:"";position:absolute;inset:3px;border:1px dashed #b3bcb7;border-radius:2px;pointer-events:none}.ze.erg:hover{background:#e9ece9}.ze.erg span{right:6px;bottom:3px}.mi .ze{height:66px}.ze.gew{box-shadow:0 0 0 2px var(--color-akzent);z-index:1}
.mi{display:none!important}[data-zustand~=minimum] .mi{display:block!important}[data-zustand~=minimum] .re.mi,[data-zustand~=minimum] footer.mi{display:flex!important}[data-zustand~=minimum] .ma{display:none!important}
.leg{display:flex;flex-wrap:wrap;gap:6px 24px;margin:14px 0 20px}.leg li{display:flex;align-items:center;gap:10px}.leg i{width:22px;height:22px;background:var(--color-papier);box-shadow:0 0 0 1px #cdd4d0;position:relative}.leg i::before{content:"";position:absolute;left:5px;right:5px;top:10px;height:2px;border-radius:1px;background:var(--color-tinte-schwarz)}.leg i.abg::before{background:#5e74b4}.leg i.fre::before{background:var(--color-ergaenzt)}.leg i:not(.eig)::after{content:"";position:absolute;inset:2px;border:1px dashed #b3bcb7}
.re{border-left:1px solid var(--color-linie);display:flex;flex-direction:column;min-height:0}
.det{padding:20px 24px;display:grid;gap:14px}
.det .to{display:flex;align-items:baseline;gap:10px}.det .to b{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600}
.gr2{display:grid;gap:12px}.gr2 svg{border-radius:var(--radius-sm)}
.gr2 .sp{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.formen{display:flex;gap:8px;align-items:center}.formen button{flex:none;border-radius:var(--radius-sm);overflow:hidden;box-shadow:0 0 0 1px var(--color-linie-stark)}.formen button[aria-pressed=true]{box-shadow:0 0 0 2px var(--color-akzent)}
.weiter{display:grid;gap:2px;padding-top:16px;border-top:1px solid var(--color-linie)}.weiter .k{justify-self:start;margin-top:10px}
.pro{margin-top:auto;border-top:1px solid var(--color-linie);background:var(--color-tisch);padding:16px 24px 20px;display:grid;gap:12px}
.pro>svg{width:100%;height:auto}.pro .f{height:40px}.pro .f input{border:0;background:none;outline:0;width:100%;min-width:0}
footer{display:flex;align-items:center;gap:12px;padding:12px 20px 12px 32px;border-top:1px solid var(--color-linie)}`,
  inhalt: kopf({ mitte: schritte(SCHRITTE, 2), rechts: `<button class="k mittel ohne">${ic('x', 18)}Später weiter</button>` }) + `
<svg width="0" height="0" style="position:absolute"><filter id="tinte" x="-.1" y="-.1" width="1.2" height="1.2"><feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.6"/><feGaussianBlur stdDeviation=".55"/></filter></svg>
<main><div class="li ma" data-darf><h1>4 Zeichen solltest du dir ansehen</h1><p class="leise">Der Rest ist gut gelesen. Tippe auf ein Zeichen, um seine Formen zu sehen.</p>
<div class="auff" role="group" aria-label="Auffällige Zeichen">${AUF.map((a, i) => `<button aria-pressed="${i === 0}">${bild(a, 72)}<span style="min-width:0"><span class="c">${a[0]}</span><span class="w">${a[1]}</span></span></button>`).join('')}</div>
${gruppe('Kleinbuchstaben', [...'abcdefghijklmnopqrstuvwxyzäöüß'])}${gruppe('Großbuchstaben', [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'])}${gruppe('Ziffern und Zeichen', [...'0123456789.,;:!?-()"/&+=%@€'])}${gruppe('Verbindungen und Wörter', ['ch', 'sch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'und'], 2)}</div>
<div class="re ma"><div class="det"><div class="to"><b>t</b><span>Strich gerissen</span><span class="leise zahl" style="margin-left:auto">Form 2 von 4</span></div>
<div class="gr2">${bild(AUF[0], 376, true)}<div class="formen" role="group" aria-label="Formen">${[11, 21, 31, 41].map((s, i) => { const t = mk('t', s); return `<button aria-pressed="${i === 1}" aria-label="Form ${i + 1}">${bild(['t', '', i === 1 ? l : t, i === 1 ? reiss(l) : t, ''], 56)}</button>`; }).join('')}<span class="leise" style="font-size:var(--text-sm);line-height:var(--lh-sm);margin-left:6px">Unter der Linie liegt dein Scan.</span></div><div class="sp">${knopf('Lücke schließen', { extra: 'mittel' })}${knopf('Neu schreiben', { extra: 'mittel' })}${knopf('Bearbeiten', { extra: 'mittel' })}${knopf('Verwerfen', { extra: 'mittel gefahr', art: 'ohne' })}</div></div>
</div>
<div class="pro"><svg class="blatt" viewBox="0 0 150 41" role="img" aria-label="Probetext in deiner Handschrift">${tinte(probe, T.blau, .6)}</svg><label class="f"><span class="nur-vorlesen">Probetext</span><input value="Der Fuchs springt über den Bach. Schöne Grüße!"></label></div></div>
<div class="li mi" data-darf><h1>Deine Schrift ist fertig zum Schreiben</h1><p class="leise">Du hast ${MIN.length} Zeichen geschrieben. Die übrigen sind ergänzt, bis du sie selbst schreibst.</p>
<ul class="leg">${leg('eig', `${MIN.length} selbst geschrieben`)}${leg('abg', `${abgel} aus deinen abgeleitet`)}${leg('fre', `${fremd} aus der ähnlichsten eingebauten Schrift`)}</ul>
${gruppeM('Kleinbuchstaben', alleZ.slice(0, 30))}${gruppeM('Großbuchstaben', alleZ.slice(30, 59))}${gruppeM('Ziffern und Zeichen', alleZ.slice(59))}</div>
<div class="re mi"><div class="det"><div class="to"><b>ä</b><span>Aus deinem a, mit zwei Punkten</span></div>${aeGross}<div class="gr2"><div class="sp">${knopf('Selbst schreiben', { extra: 'mittel' })}${knopf('So lassen', { extra: 'mittel', art: 'ohne' })}</div></div><div class="weiter"><span class="stark">Noch 5 Buchstaben</span><span class="leise">Dann wiederholt sich das e nicht mehr. Etwa 20 Sekunden.</span>${knopf('Weiterschreiben', { extra: 'mittel' })}</div></div>
<div class="pro"><svg class="blatt" viewBox="0 0 150 41" role="img" aria-label="Probetext in deiner Handschrift, Ergänztes blass">${probeM}</svg><label class="f"><span class="nur-vorlesen">Probetext</span><input value="Der Fuchs springt über den Bach. Schöne Grüße!"></label></div></div></main>
<footer class="mi"><span class="leise">Du kannst jederzeit weitere Zeichen schreiben.</span><span style="margin-left:auto"></span>${knopf('Prüfblatt', { art: 'ohne', extra: 'gross', sym: 'blatt' })}${knopf('Handschrift sichern', { art: 'haupt', extra: 'gross' })}</footer>
<footer class="ma"><span class="leise">Du kannst auch fertig sein, ohne alles zu klären. Was fehlt, wird ergänzt.</span><span style="margin-left:auto"></span>${knopf('Prüfblatt', { art: 'ohne', extra: 'gross', sym: 'blatt' })}${knopf('Handschrift sichern', { art: 'haupt', extra: 'gross' })}</footer>`,
});
