import { seite, kopf, modus, ic, knopf, nurSym, schieber, schalter, setze, pfad, huelle, tinte, T, zoomer } from '../teile.mjs';
import { drei as D } from '../drei.mjs';
import { generatoren as G, kanneSatz, zeichne } from '../muster.mjs';
import { laenge, zahl, zeit, zahlen } from '../striche.mjs';
const W = 297, H = 210, P = (st, f = 'schwarz', b = .3, x = '') => `<path class="t" ${x} stroke="var(--color-tinte-${f})" stroke-width="${b}" d="${st.map(l => 'M' + l.map(p => +p[0].toFixed(2) + ' ' + +p[1].toFixed(2)).join('L')).join('')}"/>`;
const auf = (st, x, y, s = 1) => st.map(l => l.map(p => [x + p[0] * s, y + p[1] * s]));
const STILE = [['keine', 'Nur Kanten', 'schnell gezeichnet'], ['parallel', 'Schraffur', 'eine Richtung'], ['kreuz', 'Kreuzschraffur', 'vier Tonstufen'], ['flaeche', 'Entlang der Form', 'folgt der Rundung'], ['punkte', 'Punktiert', 'weich, dauert länger']];
const satz = s => s === 'punkte' ? G.punkte(W - 44, H - 30) : kanneSatz(W - 44, H - 30, s, { k: .5, f: .3 });
const zeitVon = s => { const l = satz(s).flatMap(t => t.st), z = zahlen(l); return [l.length, z.laenge, z.dauer]; };
const eine = `<g transform="translate(22 14)">${STILE.map(([k]) => `<g class="stil" data-stil="${k}">${zeichne(satz(k), 1)}</g>`).join('')}</g>`;
// --- Ansichtenblatt, Projektionsmethode 1, Maßstab 1:1
const hand = (t, x, y, v = 2.9, richten) => { const st = setze(t, { font: 'EMSFelix', versal: v, leben: .45, saat: t.length * 7 + 3 }), q = huelle(st); return auf(st, x - (richten === 'mitte' ? q.x + q.w / 2 : richten === 'rechts' ? q.x + q.w : q.x), y - v); };
const mass = (x1, y1, x2, y2, ab, t) => { const s = x1 === x2, o = [], pf = (x, y, r) => s ? [[x - .7, y + 2.2 * r], [x, y], [x + .7, y + 2.2 * r]] : [[x + 2.2 * r, y - .7], [x, y], [x + 2.2 * r, y + .7]];
  if (s) { const x = x1 + ab, k = Math.sign(ab); o.push([[x1 + k * 1, y1], [x + k * 1.6, y1]], [[x1 + k * 1, y2], [x + k * 1.6, y2]], [[x, y1], [x, y2]], pf(x, y1, 1), pf(x, y2, -1)); const h = hand(t, 0, 0, 2.7, 'mitte').map(l => l.map(p => [p[1], -p[0]])); o.push(...auf(h, x - 1.4, (y1 + y2) / 2)); }
  else { const y = y1 + ab, k = Math.sign(ab); o.push([[x1, y1 + k], [x1, y + k * 1.6]], [[x2, y1 + k], [x2, y + k * 1.6]], [[x1, y], [x2, y]], pf(x1, y, 1), pf(x2, y, -1), ...hand(t, (x1 + x2) / 2, y - 1.4, 2.7, 'mitte')); } return o; };
const vx = 74, vy = 62, lx = 166, oy = 146, M = [...mass(vx - 40, vy - 30, vx + 40, vy - 30, -9, '80'), ...mass(vx - 40, vy - 30, vx - 40, vy + 30, -10, '60'), ...mass(lx - 25, vy + 30, lx + 25, vy + 30, 9, '50'), ...mass(vx + 40, oy - 25, vx + 40, oy + 25, 10, '50'), ...mass(vx - 27, oy + 25, vx + 27, oy + 25, 9, '54'), ...mass(lx + 25, vy + 22, lx + 25, vy + 30, 7, '8')];
const mitte = (x, y, r) => [[[x - r, y], [x + r, y]], [[x, y - r], [x, y + r]]];
const blattT = `<path class="t" stroke="var(--color-tinte-schwarz)" stroke-width=".5" d="M12 10H287V200H12z"/>${[['vorn', vx, vy], ['links', lx, vy], ['oben', vx, oy]].map(([n, x, y]) => P(auf(D[n].sicht, x, y), 'schwarz', .5) + P(auf(D[n].hinten, x, y), 'schwarz', .3, 'stroke-dasharray="1.900 1.300"')).join('')}
${P([...mitte(vx, vy - 4, 20), ...mitte(vx - 27, oy + 10, 7), ...mitte(vx + 27, oy + 10, 7)], 'rot', .3, 'stroke-dasharray="4 1 .6 1"')}${P(M, 'blau', .3)}
${P(auf(D.iso.sicht, 242, 62, .76), 'schwarz', .5)}${P(auf(D.iso.schraff, 242, 62, .76), 'schwarz', .3)}
${P([...hand('Ø 22', vx + 13, vy - 15.5), [[vx + 7.8, vy - 11.8], [vx + 12, vy - 15], [vx + 22, vy - 15]], ...hand('2 x Ø 9', vx - 37, oy - 1.5, 2.7), [[vx - 28.4, oy + 5.7], [vx - 31, oy - .4], [vx - 37.500, oy - .4], [vx - 17, oy - .4]]].filter(l => l.length), 'blau', .3)}
<path class="t" stroke="var(--color-tinte-schwarz)" stroke-width=".5" d="M167 166H287M167 166V200M167 183H287M227 166V200M257 183V200"/>
${P([...hand('Haltewinkel', 171, 178, 5), ...hand('Jonas Brandt', 231, 177, 3.6), ...hand('27. Dezember', 171, 194, 3.6), ...hand('1 : 1', 231, 194, 3.6), ], 'blau', .4)}
<g class="t" stroke="var(--color-tinte-schwarz)" stroke-width=".3"><path d="M262 190.100l8-1.400v5.600l-8-1.400z"/><circle cx="278" cy="191.500" r="2.800"/><circle cx="278" cy="191.500" r="1.400"/><path d="M260 191.500h22M278 187.500v8" stroke="var(--color-tinte-rot)" stroke-dasharray="3 .8 .5 .8"/></g>`;
const folge = `<g>${D.folge.map((f, i) => { const x = 14 + i % 3 * 91, y = 30 + Math.floor(i / 3) * 84, w = -50 + i * 40; return P(auf(f.kanten, x, y, 1.68), 'schwarz', .5) + P(auf(f.flaeche, x, y, 1.68), 'schwarz', .3) + P(hand(`${w < 0 ? w + 360 : w} Grad`, x + 42, y + 68, 3, 'mitte'), 'blau', .4); }).join('')}</g>`;
const svg = (k, inh, l) => `<svg class="papier bl-${k}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${l}">${inh}</svg>`;
const z = zeitVon('flaeche');
export default () => seite({
  titel: '3D-Modell', einfach: true, klasse: 'arbeit',
  stil: `
.papier{position:absolute;left:50%;top:calc(50% - 26px);transform:translate(-50%,-50%);width:min(100% - 72px,(100vh - 60px - 128px)*1.4143);box-shadow:var(--shadow-bogen)}
.bl-blatt,.bl-folge{display:none}[data-zustand~=blatt] .bl-blatt,[data-zustand~=folge] .bl-folge{display:block}[data-zustand~=blatt] .bl-eine,[data-zustand~=folge] .bl-eine{display:none}
.nur-blatt,.nur-folge{display:none!important}[data-zustand~=blatt] .nur-blatt,[data-zustand~=folge] .nur-folge{display:flex!important}[data-zustand~=blatt] .nur-eine,[data-zustand~=folge] .nur-eine{display:none!important}
.stil{display:none}.stil.an{display:block}
.stile>button{grid-template-columns:76px 1fr;gap:14px;padding:4px 12px 4px 4px}.stile svg{width:76px;height:50px;background:var(--color-papier);border-radius:var(--radius-sm);box-shadow:0 0 0 1px var(--color-linie)}
.stile span span{display:block}.sek{display:flex;flex-direction:column;gap:20px}
.licht{display:grid;grid-template-columns:104px 1fr;gap:18px;align-items:center}.licht svg{width:104px;height:104px;touch-action:none;cursor:grab}
.ans li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;min-height:44px;border-top:1px solid var(--color-linie)}.ans li:last-child{border-bottom:1px solid var(--color-linie)}`,
  inhalt: kopf({ zurueck: 'Generatoren', mitte: `<div class="u gross" role="group" aria-label="Art" style="padding:2px">${[['', 'Eine Ansicht'], ['blatt', 'Ansichtenblatt'], ['folge', 'Drehfolge']].map(([k, n], i) => `<button data-ziel="${k}" aria-pressed="${!i}" style="height:32px">${n}</button>`).join('')}</div>`, rechts: modus }) + `
<main class="buehne">${svg('eine', eine, 'Teekanne, schattiert')}${svg('blatt', blattT, 'Technische Zeichnung eines Haltewinkels mit drei Ansichten, Maßen und Schrägbild')}${svg('folge', folge, 'Teekanne aus sechs Richtungen')}
<div class="leiste-unten"><div class="u gross nur-eine" role="group" aria-label="Blickrichtung" style="background:var(--color-flaeche)">${['Schräg', 'Vorn', 'Seite', 'Oben'].map((t, i) => `<button aria-pressed="${!i}">${t}</button>`).join('')}</div><span class="nur-eine klein" style="gap:8px;display:flex;align-items:center;margin-right:auto;padding-left:8px">${ic('drehen3d', 18)}Zum Drehen am Modell ziehen</span><span class="nur-blatt klein">Vorne, darunter von oben, rechts daneben von links</span><span class="nur-folge klein">Sechs Ansichten, jeweils 40 Grad weiter</span>${zoomer(82)}</div></main>
<aside class="spalte"><div class="inn">
<div class="nur-eine sek"><div style="display:flex;gap:12px;align-items:center">${ic('wuerfel', 20)}<div style="min-width:0"><span class="stark kurz" style="display:block">teekanne.3mf</span></div><button class="k mittel ohne" style="margin:0 -14px 0 auto">Anderes Modell</button></div>
<div><span class="gt" id="sl">Schattierung</span><div class="ausw stile" role="radiogroup" aria-labelledby="sl">${STILE.map(([k, n, t]) => `<button role="radio" data-stil="${k}" aria-checked="${k === 'flaeche'}"><svg viewBox="0 0 76 50" aria-hidden="true">${zeichne(k === 'punkte' ? G.punkte(76, 50) : kanneSatz(76, 50, k, { schatten: false, k: .7, f: .4 }), 1)}</svg><span><span style="font-weight:500">${n}</span><span class="leise klein">${t}</span></span></button>`).join('')}</div></div>
<div class="licht"><svg viewBox="0 0 104 104" role="slider" tabindex="0" aria-label="Lichtrichtung" aria-valuetext="von links oben"><circle cx="52" cy="52" r="50" fill="var(--color-feld)" stroke="var(--color-linie-stark)"/><path d="M52 6v92M6 52h92" stroke="var(--color-linie)"/><circle cx="52" cy="52" r="25" fill="none" stroke="var(--color-linie)"/><path d="M29 27L49 49" stroke="var(--color-schrift)" stroke-width="1.500"/><circle cx="27" cy="25" r="9" fill="var(--color-akzent)" stroke="var(--color-feld)" stroke-width="2"/></svg><div><span style="font-weight:500">Licht von links oben</span><p class="leise klein">Zieh den Punkt dorthin, wo die Lampe steht.</p></div></div>
${schieber('Dichte', '1,2 mm', .62, ['licht', 'dicht'])}
<div>${schalter('Schlagschatten', true)}</div></div>
<div class="nur-blatt sek" style="flex-direction:column"><div style="display:flex;gap:12px;align-items:center">${ic('wuerfel', 20)}<span class="stark kurz">haltewinkel.stl</span><button class="k mittel ohne" style="margin:0 -14px 0 auto">Anderes Modell</button></div>
<div><span class="gt">Ansichten</span><ul class="ans">${[['Vorne', 'Kanten'], ['Von links', 'Kanten'], ['Von oben', 'Kanten'], ['Schrägbild', 'Schraffur']].map(([a, b]) => `<li><span>${a}</span><button class="k mittel ohne" style="margin-right:-14px;font-weight:400"><span class="leise">${b}</span>${ic('runter', 16)}</button></li>`).join('')}</ul></div>
<div style="display:grid;gap:14px">${schalter('Maße', true)}${schalter('Verdeckte Kanten stricheln', true)}${schalter('Mittellinien', true)}${schalter('Schnitt durch die Bohrung', false)}${schalter('Schriftfeld', true)}</div>
<div><span class="gt">Beschriftung</span><button class="f gross voll"><svg height="24" viewBox="0 -1.500 74 11" aria-hidden="true">${tinte(setze('Meine Handschrift', { font: 'EMSFelix', versal: 5.4, leben: .7, saat: 7 }), 'currentColor', .55)}</svg><span style="margin-left:auto"></span>${ic('runter', 16)}</button></div></div>
<div class="nur-folge sek" style="flex-direction:column"><div style="display:flex;gap:12px;align-items:center">${ic('wuerfel', 20)}<span class="stark kurz">teekanne.3mf</span></div>${schieber('Anzahl', '6', .5, ['2', '12'])}${schieber('Schritt', '40 Grad', .44, ['10', '90'])}${schieber('Blick von oben', '24 Grad', .27, ['flach', 'steil'])}<div>${schalter('Winkel darunter schreiben', true)}</div></div>
</div><div class="fuss2"><span class="klein leise zahl nur-eine" style="display:flex;justify-content:space-between"><span>${zahl(z[0])} Striche, ${zahl(z[1] / 1000, 1)} m</span><span>etwa ${zeit(z[2])}</span></span><span class="klein leise nur-blatt" style="justify-content:space-between"><span>Schwarz 0,5 und 0,3, Blau, Rot</span><span>1 : 1</span></span>${knopf('Auf das Blatt legen', { art: 'haupt', extra: 'gross voll' })}</div></aside>`,
  skript: `(function(){var w=document.documentElement,q=function(s){return[].slice.call(document.querySelectorAll(s))};
function stil(k){q('.stil').forEach(function(g){g.classList.toggle('an',g.dataset.stil===k)});q('.stile>button').forEach(function(b){b.setAttribute('aria-checked',b.dataset.stil===k)})}
q('.stile>button').forEach(function(b){b.onclick=function(){stil(b.dataset.stil)}});stil((w.dataset.zustand.match(/stil-(\\w+)/)||[])[1]||'flaeche');
function art(){q('[data-ziel]').forEach(function(b){var k=b.dataset.ziel;b.setAttribute('aria-pressed',k?w.dataset.zustand.indexOf(k)>=0:!/blatt|folge/.test(w.dataset.zustand))})}
q('[data-ziel]').forEach(function(b){b.onclick=function(){w.dataset.zustand=b.dataset.ziel;art()}});art()})();`,
});
