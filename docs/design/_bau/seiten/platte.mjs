import { seite, kopf, modus, ic, tinte, T, setze, huelle, verschiebe, knopf, nurSym, schriftart, bildDaten, zoomer, einpassen } from '../teile.mjs';
import { zahl, zahlen, ordne, zeit } from '../striche.mjs';
import { PW, PH, BLAETTER, LINIEN, KAESTEN, ECKEN } from '../platte-foto.mjs';
const f = n => +n.toFixed(2), { block, karte, kraft } = BLAETTER;
const eck = (o, a = 0) => 'M' + [[a, a], [o.w - a, a], [o.w - a, o.h - a], [a, o.h - a]].map(q => o.p(...q).map(f).join(' ')).join('L') + 'z';
const auf = (o, st) => st.map(s => s.map(q => o.p(...q)));
// Text sitzt gedreht auf den erkannten Linien
const TXT = 'Für die Nachbarn: Am Samstag\nkommt der Umzugswagen. Er steht\nvon acht bis zwölf in der Einfahrt.\nWer raus muss, klingelt kurz.\n\nDanke! Eure Brandts';
const notiz = auf(block, setze(TXT, { ...schriftart, versal: 4.6, x: 25, y: LINIEN[1] - 5.1, zeile: 9.5, saat: 12 }));
const name = auf(karte, (() => { const st = einpassen('Lena Brandt', 74, 9, { saat: 3, max: 5 }), q = st.h; return verschiebe(st, 15 - q.x, 34 + (13 - q.h) / 2 - q.y); })());
const datum = auf(karte, (() => { const st = einpassen('27.12.', 30, 8, { saat: 5, max: 5 }), q = st.h; return verschiebe(st, 15 - q.x, 56 + (13 - q.h) / 2 - q.y); })());
const z = zahlen(ordne([...notiz, ...name, ...datum]));
const kasten = (k, an) => { const [x, y, w, h] = k; return `<path class="platz${an ? ' an' : ''}" d="M${[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(q => karte.p(...q).map(f).join(' ')).join('L')}z"/>`; };
const plus = k => { const [x, y] = karte.p(k[0] + k[2] / 2, k[1] + k[3] / 2); return `<g transform="translate(${f(x)} ${f(y)})"><circle r="4.200" fill="#00ae42"/><path d="M-1.900 0h3.800M0 -1.900v3.800" stroke="#04150a" stroke-width=".7" stroke-linecap="round"/></g>`; };
const anf = o => o.map(q => `<circle class="eg" cx="${f(q[0])}" cy="${f(q[1])}" r="2.600"/>`).join('');
const ecken = o => [[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]].map(q => o.p(...q));
const zeile = (k, n, t, an, extra = '') => `<li><button class="bz${an ? ' an' : ''}" ${an ? 'aria-current="true"' : ''}><svg width="38" height="44" viewBox="-6 -6 162 222" aria-hidden="true"><path d="${eck({ ...BLAETTER[k], p: (u, v) => { const o = BLAETTER[k], c = Math.cos(o.grad * Math.PI / 180), s = Math.sin(o.grad * Math.PI / 180), m = k === 'block' ? 1 : 1.15, x = (u - o.w / 2) * m, y = (v - o.h / 2) * m; return [75 + x * c - y * s, 105 + x * s + y * c]; } })}" fill="${k === 'kraft' ? '#5f6562' : 'var(--color-papier)'}" stroke="var(--color-linie-stark)" stroke-width="3"/></svg><span><span style="font-weight:500;display:block">${n}</span><span class="klein leise">${t}</span></span>${extra}</button></li>`;
// Foto schräg mit vier Ecken und Lupe
const E = ECKEN, lup = { x: 250, y: 470, r: 96, s: 5 }, L = E[3];
export default () => seite({ einfach: true, klasse: 'arbeit', titel: 'Papier auf der Platte fotografieren',
  stil: `
.s1,.s13{display:contents}[data-zustand~=ecken] .s13{display:none}.s2,.s3{display:none}[data-zustand~=ecken] .s1,[data-zustand~=unsicher] .s1{display:none}[data-zustand~=ecken] .s2,[data-zustand~=unsicher] .s3{display:contents}
.plat{position:absolute;left:50%;top:calc(50% - 26px);transform:translate(-50%,-50%);height:calc(100% - 100px);width:auto;box-shadow:var(--shadow-bogen)}
.fot{position:absolute;left:50%;top:calc(50% - 26px);transform:translate(-50%,-50%);width:min(100% - 80px,(100vh - 60px - 110px)*1.2632);height:auto;box-shadow:var(--shadow-bogen)}
.er{fill:none;stroke:#1cc05a;stroke-width:.9}.er.un{stroke:#f0b83c;stroke-dasharray:3 2.4}.eg{fill:#fcfcfa;stroke:#1cc05a;stroke-width:.9}
.li-e{fill:none;stroke:#1cc05a;stroke-width:.45;opacity:.75}.platz{fill:rgb(28 192 90/.1);stroke:#1cc05a;stroke-width:.7;cursor:pointer}.platz:hover{fill:rgb(28 192 90/.25)}.platz.an{fill:none}
.schild rect{fill:#1a1f1c}.schild text{fill:#fcfcfa;font-size:5px;font-variant-numeric:tabular-nums}
.bl{margin:0 -12px;display:grid;gap:2px}.bz{display:grid;grid-template-columns:38px 1fr auto;gap:14px;align-items:center;width:100%;padding:7px 12px;border-radius:var(--radius-md)}.bz:hover{background:var(--color-schwebe)}.bz.an{background:var(--color-feld);box-shadow:inset 0 0 0 1.5px var(--color-akzent-text)}
.gen{display:flex;gap:10px;align-items:flex-start}.gen .sym{color:var(--color-akzent-text);margin-top:2px}
.frage{display:grid;gap:12px;padding:16px 0 18px;border-top:1px solid var(--color-linie);border-bottom:1px solid var(--color-linie)}.frage .sym{color:var(--color-warnung)}
.trahmen textarea{width:100%;resize:none;border:0;outline:0;background:none;padding:0 14px;display:block;height:132px;scrollbar-width:thin}
.eck{display:grid;grid-template-columns:1fr auto;gap:0 16px}.eck li{display:contents}.eck li>*{padding:8px 0;border-top:1px solid var(--color-linie)}.eck li.an>*{font-weight:600}
@media (max-width:1000px){.plat{height:auto;width:min(100% - 64px,560px)}.buehne{height:660px!important}.fot{width:calc(100% - 64px)}}`,
  inhalt: kopf({ zurueck: 'Start', mitte: '<span class="stark">Zettel und Formular</span>', rechts: `<div style="display:flex">${nurSym('zurueck', 'Widerrufen', 'mittel', 18)}${nurSym('vor', 'Wiederholen', 'mittel', 18, 'disabled')}</div>` + modus }) + `
<main class="buehne" data-darf>
<div class="s13"><svg class="plat" viewBox="0 0 ${PW} ${PH}" role="img" aria-label="Entzerrtes Foto der Platte mit drei erkannten Papieren"><image href="${bildDaten('platte-flach')}" width="${PW}" height="${PH}"/>
<path class="li-e" d="${LINIEN.map(y => { const a = block.p(22, y), b = block.p(144, y); return `M${a.map(f).join(' ')}L${b.map(f).join(' ')}`; }).join('')}"/><path class="er" d="${eck(block)}"/><path class="er" d="${eck(karte)}"/>${KAESTEN.map((k, i) => kasten(k, i < 2)).join('')}
${tinte(notiz, T.blau, .5)}${tinte([...name, ...datum], T.schwarz, .5)}${plus(KAESTEN[2])}${plus(KAESTEN[3])}
<path class="er un" d="${eck(kraft, 0)}"/>${anf(ecken(block))}
<g class="s3"><g transform="translate(${f(kraft.p(59, 41)[0])} ${f(kraft.p(59, 41)[1])})"><circle r="9" fill="#f0b83c"/><path d="M-2.600 -2.400c.3 -3.400 5.400 -3.300 5.200 .1c-.1 2 -2.500 2.100 -2.600 4.300M0 5.200v.01" fill="none" stroke="#1a1f1c" stroke-width="1.300" stroke-linecap="round"/></g></g></svg></div>
<div class="s2"><svg class="fot" viewBox="0 0 960 760" role="img" aria-label="Foto der Platte, vier Ecken zum Nachziehen"><defs><clipPath id="lk"><circle cx="${lup.x}" cy="${lup.y}" r="${lup.r}"/></clipPath></defs><image href="${bildDaten('platte')}" width="960" height="760"/>
<path d="M0 0H960V760H0zM${E.map(e => e.join(' ')).join('L')}z" fill="#111312" fill-opacity=".45" fill-rule="evenodd"/><path d="M${E.map(e => e.join(' ')).join('L')}z" class="t" stroke="#1cc05a" stroke-width="2.500"/>
${E.map((e, i) => `<circle cx="${e[0]}" cy="${e[1]}" r="${i === 3 ? 6 : 13}" fill="${i === 3 ? '#1cc05a' : '#fcfcfa'}" stroke="#1cc05a" stroke-width="3"/>`).join('')}
<path d="M${L[0]} ${L[1]}L${lup.x - 74} ${lup.y + 62}" class="t" stroke="#fcfcfa" stroke-width="1.500"/><g clip-path="url(#lk)"><rect x="${lup.x - 100}" y="${lup.y - 100}" width="200" height="200" fill="#444"/><image href="${bildDaten('platte')}" width="${960 * lup.s}" height="${760 * lup.s}" x="${lup.x - L[0] * lup.s}" y="${lup.y - L[1] * lup.s}"/><path d="M${lup.x + (E[0][0] - L[0]) * .4 * lup.s} ${lup.y + (E[0][1] - L[1]) * .4 * lup.s}L${lup.x} ${lup.y}L${lup.x + (E[2][0] - L[0]) * .4 * lup.s} ${lup.y + (E[2][1] - L[1]) * .4 * lup.s}" class="t" stroke="#1cc05a" stroke-width="2.500"/><path d="M${lup.x - 26} ${lup.y}h18m16 0h18M${lup.x} ${lup.y - 26}v18m0 16v18" class="t" stroke="#fcfcfa" stroke-width="2"/></g><circle cx="${lup.x}" cy="${lup.y}" r="${lup.r}" class="t" stroke="#fcfcfa" stroke-width="4"/></svg></div>
<div class="leiste-unten"><span class="s13"><span class="klein">Das Foto liegt nur darunter. Es wird nicht mitgezeichnet und bleibt auf deinem Gerät.</span></span><span class="s2"><span class="klein">Pfeiltasten schieben die Ecke in ganz kleinen Schritten.</span></span>${zoomer(58)}</div></main>
<aside class="spalte"><div class="inn">
<div class="s1"><h1>Drei Papiere erkannt</h1><ul class="bl">${zeile('block', 'Notizblock, liniert', `148 × 210 mm, ${zahl(-block.grad, 1)}° nach links gedreht`, true)}${zeile('karte', 'Formular mit vier Kästchen', `105 × 148 mm, ${zahl(karte.grad, 1)}° nach rechts gedreht`)}${zeile('kraft', 'Umschlag?', 'Rand schlecht zu sehen', false, `<span style="color:var(--color-warnung)">${ic('warnung', 18)}</span>`)}</ul>
<div><label class="gt" for="pt">Text auf dem Notizblock</label><div class="trahmen"><textarea id="pt" spellcheck="false">${TXT}</textarea></div></div>
<p class="klein leise">Im Formular tippst du auf ein Kästchen und schreibst hinein.</p>
<div class="gen linie-o">${ic('ort', 18)}<div><span>Lage auf etwa 0,6 mm genau</span><p class="klein leise">Aus vier Plattenecken und dem Raster der Matte.</p></div></div>
<div style="display:flex;gap:8px;flex-wrap:wrap">${knopf('Ecken nachziehen', { extra: 'mittel', attr: 'data-z="ecken"' })}${knopf('Neues Foto', { extra: 'mittel ohne', art: 'ohne' })}</div></div>
<div class="s3"><h1>Ist das ein Umschlag?</h1><p>Unten rechts liegt etwas Dunkles auf der dunklen Matte. Der Rand ist nur an zwei Seiten gut zu sehen.</p>
<div class="frage"><div class="gen">${ic('warnung', 18)}<div><span>Lage nur auf etwa 3 mm genau</span><p class="klein leise">Zum Beschriften ist das zu wenig. Zieh den Rand nach oder miss ein Blatt nach.</p></div></div>
<div style="display:grid;gap:8px">${knopf('Rand nachziehen', { extra: 'gross voll', sym: 'ziehen' })}${knopf('Größe vorgeben: C6, 162 × 114 mm', { extra: 'gross voll', art: 'rand' })}${knopf('Da liegt nichts', { extra: 'gross voll', art: 'ohne' })}</div></div>
<p class="klein leise">Oder leg ein helles Blatt unter den Umschlag und fotografier noch einmal. Die beiden anderen Papiere sind davon nicht betroffen.</p></div>
<div class="s2"><div><div class="zurueck-zeile">${nurSym('pfeilL', 'Zurück', 'mittel', 18, 'data-z=""')}<h1>Ecken der Platte</h1></div></div><p>Zieh jeden Punkt genau auf die Ecke der Matte. Daraus kommen Maßstab und Lage auf der Maschine.</p>
<ul class="eck">${[['Oben links', '0,3'], ['Oben rechts', '0,4'], ['Unten rechts', '0,6'], ['Unten links', '1,1']].map(([a, b], i) => `<li ${i === 3 ? 'class="an"' : ''}><span>${a}</span><span class="zahl">± ${b} mm</span></li>`).join('')}</ul>
<p class="klein leise">Die Zahl sagt, wie weit die Ecke neben dem Raster der Matte liegen könnte. Unter 1 mm ist gut.</p>${knopf('Ecken noch einmal suchen', { extra: 'mittel', sym: 'erkennen' })}</div>
</div><div class="fuss2"><div class="s1"><span class="klein leise zahl" style="display:flex;justify-content:space-between"><span>Zwei Papiere beschrieben</span><span>etwa ${zeit(z.dauer)}</span></span>${knopf('Für Bambu Suite ausgeben', { art: 'haupt', extra: 'gross voll' })}</div><div class="s2">${knopf('Ecken übernehmen', { art: 'haupt', extra: 'gross voll', attr: 'data-z=""' })}</div><div class="s3">${knopf('Ohne den Umschlag weiter', { art: 'haupt', extra: 'gross voll' })}</div></div></aside>`,
  skript: `[].forEach.call(document.querySelectorAll('[data-z]'),function(b){b.onclick=function(){document.documentElement.dataset.zustand=b.dataset.z}});`,
});
