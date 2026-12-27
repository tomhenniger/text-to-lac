import { seite, kopf, modus, ic, tinte, T, setze, huelle, knopf, schieber, nurSym, schriftart, bunt, zoomer } from '../teile.mjs';
import { zahlen, ordne, zeit, zahl } from '../striche.mjs';
export const TEXT = 'Hallo Frau Brandt,\n\nder Ersatzschlüssel liegt wie besprochen bei Familie Öztürk im zweiten Stock. Die Pflanzen brauchen nur am Samstag Wasser, die Orchidee gar keins.\n\nWir sind am 4. Januar zurück. Vielen Dank fürs Aufpassen!\n\nJonas aus dem Dritten';
const w = 148, h = 210, st = setze(TEXT, { ...schriftart, versal: 4, x: 16, y: 26, breite: 112, zeile: 9.4, saat: 31 });
if (huelle(st).x + huelle(st).w > w - 8 || huelle(st).y + huelle(st).h > h - 12) throw new Error('Text passt nicht aufs Blatt');
const schriften = [['Meine Handschrift', 'selbst erfasst', 'EMSFelix', .8], ['Schwungvoll', 'eingebaut', 'EMSAllure', .3], ['Schreibschrift', 'eingebaut', 'HersheyScript1', 0], ['Druckschrift', 'eingebaut', 'EMSTech', .3]];
// Stifte im Text: ein Stift, im Wechsel oder nur an markierten Stellen
const W3 = [['blau', .5, 'Blau', 'Fine Point'], ['rot', .5, 'Rot', 'Gel'], ['gruen', .7, 'Grün', 'Fine Point']];
const worte = st.zeilen.flatMap(z => z.split(' ')), mark = ['Samstag', 'keins.'].map(x => worte.indexOf(x)); if (mark.includes(-1)) throw new Error('Markierte Stelle fehlt');
const ARTEN = [['ein', 'Ein Stift', () => 0], ['zeile', 'Je Zeile', s => s.zeile % 3], ['wort', 'Je Wort', s => s.wort % 3], ['buchstabe', 'Je Buchstabe', s => s.buchstabe % 3], ['mark', 'Nur Markiertes', s => mark.includes(s.wort) ? 1 : 0]];
const lagen = ARTEN.map(([k, , f]) => { const n = [0, 1, 2].map(i => st.filter(s => f(s) === i)).filter(l => l.length), d = n.map(l => zahlen(ordne(l)).dauer); return [k, bunt(st, s => W3[f(s)].slice(0, 2)), n.length, d.reduce((a, b) => a + b, 0) + (n.length - 1) * 20]; });
const probe = setze('Frau Brandt\nim Dritten', { ...schriftart, versal: 5, zeile: 9, saat: 5 }), pq = huelle(probe);
const klein = f => `<svg width="92" height="40" viewBox="${pq.x - 1} ${pq.y - 1} ${pq.w + 2} ${pq.h + 2}" aria-hidden="true">${bunt(probe, s => [W3[f(s)][0], .75])}</svg>`;
const kf = { ein: () => 0, zeile: s => s.zeile, wort: s => s.wort % 3, buchstabe: s => s.buchstabe % 3, mark: s => s.wort === 1 ? 1 : 0 };
const felder = mark.map(i => { const q = huelle(st.filter(s => s.wort === i)); return `<rect x="${(q.x - 1.4).toFixed(1)}" y="${(q.y - 1.4).toFixed(1)}" width="${(q.w + 2.8).toFixed(1)}" height="${(q.h + 2.8).toFixed(1)}"/>`; }).join('');
export const stiftZeile = ([f, b, n, a], extra = '') => `<li>${ic('griff', 16)}<button><span class="strichp" style="--f:${T[f]};--b:${Math.max(1.5, b * 3.2)}px"></span><span>${n}</span><span class="leise klein zahl">${a} ${zahl(b, 1)}</span>${ic('runter', 14)}</button>${extra}</li>`;
export default () => seite({ einfach: true, klasse: 'arbeit',
  titel: 'Einfacher Modus, Text schreiben',
  stil: `
textarea,.tf{width:100%;height:${7 * 22}px;resize:none;border:0;outline:0;background:none;padding:0 14px;display:block;white-space:pre-wrap;overflow-y:auto;scrollbar-width:thin}
.tf{height:${6 * 22}px}.tf mark{background:var(--color-akzent-sanft);color:inherit;box-shadow:0 0 0 2px var(--color-akzent-sanft);text-decoration:underline 2px ${T.rot};text-underline-offset:4px}
[data-theme=dunkel] .tf mark{text-decoration-color:var(--color-fehler)}
.kz{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}.kz .gt{margin:0}.kz .k{margin-right:-14px;font-weight:400}
.sw>button{grid-template-columns:1fr auto;gap:12px;height:44px;padding:0 14px}.sw svg{justify-self:start}
.papb{position:absolute;left:50%;top:calc(50% - 30px);transform:translate(-50%,-50%);height:calc(100% - 128px);width:auto}
.leiste-unten .f{background:var(--color-flaeche);height:44px}
.pst{display:none}[data-zustand~=stifte] .pst{display:contents}[data-zustand~=stifte] .ptx{display:none}.ptx{display:contents}
.lage{display:none}.lage.an{display:block}.mk{display:none;fill:var(--color-akzent);fill-opacity:.12;stroke:var(--color-akzent);stroke-width:.3}[data-zustand~=stifte] .mk.an{display:block}
.vt>button{grid-template-columns:1fr auto;padding:3px 3px 3px 14px;gap:12px}.vt svg{background:var(--color-papier);border-radius:var(--radius-sm);box-shadow:0 0 0 1px var(--color-linie);padding:4px 6px;width:104px;height:42px}
.sl li{display:grid;grid-template-columns:16px minmax(0,1fr);gap:8px;align-items:center}.sl li>.sym{color:var(--color-leise)}
.sl button{display:grid;grid-template-columns:44px auto 1fr auto;gap:12px;align-items:center;width:100%;height:44px;padding:0 12px 0 8px;border-radius:var(--radius-md)}.sl button:hover{background:var(--color-schwebe)}.sl li+li{border-top:1px solid var(--color-linie)}
.strichp{display:block;width:44px;height:26px;border-radius:var(--radius-sm);background:linear-gradient(var(--f),var(--f)) center/28px var(--b) no-repeat var(--color-papier);box-shadow:0 0 0 1px var(--color-linie)}
.nm,.nw{display:none}.nm.an,.nw.an{display:block}
@media (max-height:860px) and (min-width:1001px){textarea{height:${5 * 22}px}}
@media (min-width:641px) and (max-width:1000px){.inn{display:grid!important;grid-template-columns:1fr 1fr;gap:24px 36px!important;align-items:start}.inn .br{grid-column:1/-1}.ptx .t1{grid-row:1/3}textarea{height:${14 * 22}px}.fuss2{grid-template-columns:1fr auto;align-items:center}.fuss2 .k{width:320px}}
@media (max-width:640px){.papb{top:20px;transform:translateX(-50%);height:auto;width:calc(100% - 40px)}.leiste-unten .f{flex:1;min-width:0;padding:0 10px}.leiste-unten .f>.sym:last-child{margin-left:auto}textarea{height:${5 * 22}px}}`,
  inhalt: kopf({ zurueck: 'Start', mitte: `<button class="k mittel ohne" style="min-width:0"><span class="kurz">Zettel für Frau Brandt</span>${ic('runter', 16)}</button>`, rechts: `<div style="display:flex">${nurSym('zurueck', 'Widerrufen', 'mittel', 18)}${nurSym('vor', 'Wiederholen', 'mittel', 18, 'disabled')}</div>` + modus }) + `
<main class="buehne" data-darf><svg class="blatt papb" viewBox="0 0 ${w} ${h}" role="img" aria-label="Vorschau des Zettels in Handschrift"><g class="mk nm">${felder}</g>${lagen.map(([k, s]) => `<g class="lage" data-art="${k}">${s}</g>`).join('')}</svg>
<div class="leiste-unten"><div style="display:flex;gap:8px;flex:1;min-width:0"><button class="f gross">${ic('blatt', 18)}<span class="kurz">A5 hoch</span>${ic('runter', 16)}</button><button class="f gross" id="stk"><span class="tusche" style="--f:${T.blau}"></span><span class="kurz" id="stn">Blau 0,5</span>${ic('runter', 16)}</button></div>${zoomer(90)}</div></main>
<aside class="spalte"><div class="inn">
<div class="ptx"><div class="t1"><label class="gt" for="txt">Dein Text</label><div class="trahmen"><textarea id="txt" spellcheck="false">${TEXT}</textarea></div></div>
<div><div class="kz"><span class="gt" id="sl">Schrift</span><button class="k mittel ohne">14 weitere</button></div><div class="ausw sw" role="radiogroup" aria-labelledby="sl">${schriften.map((s, i) => { const l = setze(s[0], { font: s[2], versal: 6, leben: s[3], saat: 7 }), q = huelle(l); return `<button role="radio" aria-checked="${i === 0}" aria-label="${s[0]}, ${s[1]}"><svg width="${(q.w * 2.35).toFixed(0)}" height="27" viewBox="${q.x.toFixed(1)} -2 ${(q.w + 1).toFixed(1)} 11.500" aria-hidden="true">${tinte(l, 'currentColor', .62)}</svg><span class="leise klein">${i ? '' : s[1]}</span></button>`; }).join('')}</div></div>
<div style="display:grid;gap:18px">${schieber('Größe', '4 mm', .32, ['klein', 'groß'])}${schieber('Lebendigkeit', 'wie von Hand', .8, ['gleichmäßig', 'lebhaft'])}</div></div>
<div class="pst"><div class="br"><div class="zurueck-zeile">${nurSym('pfeilL', 'Zurück zum Text', 'mittel', 18, 'id="zt"')}<h1>Stifte im Text</h1></div></div>
<div><span class="gt" id="vl">Wie verteilt?</span><div class="ausw vt" role="radiogroup" aria-labelledby="vl">${ARTEN.map(([k, n]) => `<button role="radio" data-art="${k}" aria-checked="false"><span>${n}</span>${klein(kf[k])}</button>`).join('')}</div></div>
<div><div class="nm"><span class="gt">Stelle markieren</span><div class="trahmen"><div class="tf" tabindex="0" role="textbox" aria-multiline="true" aria-readonly="true" aria-label="Dein Text, Stellen markieren">${TEXT.replace('Samstag', '<mark>Samstag</mark>').replace('keins', '<mark>keins</mark>')}</div></div><p class="leise klein" style="margin-top:8px">Der Stift bleibt am Wort, auch wenn du den Text änderst.</p></div>
<div class="nw"><div class="u gross voll" role="group" aria-label="Folge"><button aria-pressed="true">Der Reihe nach</button><button aria-pressed="false">Zufällig</button></div></div>
<ul class="sl" style="margin-top:12px" id="sls">${W3.map(x => stiftZeile(x)).join('')}</ul><button class="k mittel ohne" id="dazu" style="margin:4px 0 0 -6px">${ic('plus', 18)}Stift dazu</button></div></div>
</div><div class="fuss2"><span class="klein leise zahl" style="display:flex;justify-content:space-between;gap:12px"><span id="wz"></span><span id="zz"></span></span>${knopf('Für Bambu Suite ausgeben', { art: 'haupt', extra: 'gross voll' })}</div></aside>`,
  skript: `(function(){var w=document.documentElement,g=function(i){return document.getElementById(i)},q=function(s){return[].slice.call(document.querySelectorAll(s))},D=${JSON.stringify(Object.fromEntries(lagen.map(([k, , n, d]) => [k, [n, zeit(d)]])))};
function art(k){q('.lage').forEach(function(e){e.classList.toggle('an',e.dataset.art===k)});q('.vt>button').forEach(function(e){e.setAttribute('aria-checked',e.dataset.art===k)});
var n=D[k][0];q('.nm').forEach(function(e){e.classList.toggle('an',k==='mark')});q('.nw').forEach(function(e){e.classList.toggle('an',k!=='mark'&&k!=='ein')});[].forEach.call(g('sls').children,function(e,i){e.style.display=i<n?'':'none'});g('dazu').style.display=k==='ein'?'none':'';
g('stn').textContent=n>1?n+' Stifte':'Blau 0,5';g('wz').textContent=n>1?n+' Stifte, '+(n-1)+(n>2?' Wechsel':' Wechsel'):'Kein Stiftwechsel';g('zz').textContent='etwa '+D[k][1]}
q('.vt>button').forEach(function(b){b.onclick=function(){art(b.dataset.art)}});g('stk').onclick=function(){w.dataset.zustand='stifte'};g('zt').onclick=function(){w.dataset.zustand=''};
art((w.dataset.zustand.match(/art-(\\w+)/)||[])[1]||(/stifte/.test(w.dataset.zustand)?'mark':'ein'))})();`,
});
