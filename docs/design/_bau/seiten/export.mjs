import { seite, schalter, kopf, ic, knopf, wahl, nurSym, tinte, T, pfad, setze, schriftart, huelle, zahlen, verschiebe, modus } from '../teile.mjs';
import { alle, STIFTE, summe, blatt, plan, abschnitte, GES } from '../dokument.mjs';
import { laenge, zahl, zeit, mmss, ordne } from '../striche.mjs';
// --- Simulation: jeder Strich mit Anfangs- und Endzeit
const f1 = q => +q.toFixed(1);
let k = -1; const striche = alle.map((a, n) => `<g class="t" stroke="var(--color-tinte-${STIFTE[n + 1][1]})" stroke-width="${STIFTE[n + 1][2]}">${a.st.map(s => { k++; return `<path pathLength="1" d="${pfad([s])}"/>`; }).join('')}</g>`).join('');
// Bühne: Maschine 300 x 255 mm, Blatt unten links
const buehne = (w, h, inhalt, ob, extra = '') => `<svg class="mas" viewBox="-8 ${ob} 316 ${265 - ob}" role="img" aria-label="Blatt auf der Maschine"><g transform="translate(0 0)"><rect x="0" y="${255 - h}" width="${w}" height="${h}" class="pa"/>${extra}<rect x="0" y="0" width="300" height="255" class="t ber"/><text x="299" y="-3" text-anchor="end" class="bt">Zeichenbereich 300 × 255 mm</text><g transform="translate(0 ${255 - h})">${inhalt}</g></g></svg>`;
// --- gesperrt: A4 hoch
const REZ = 'Omas Apfelkuchen\n\n1 kg Äpfel, eher säuerlich\n250 g Mehl\n125 g Butter\n125 g Zucker\n2 Eier\n1 Päckchen Backpulver\n\nButter und Zucker schaumig rühren, dann die Eier dazu. Mehl und Backpulver unterheben. Den Teig in die Form streichen, die Äpfel in Spalten darauf legen.\n\nBei 180 Grad 45 Minuten backen. Noch warm mit Zimt und Zucker bestreuen.\n\nSchmeckt am zweiten Tag am besten!';
const rez = ordne(setze(REZ, { ...schriftart, versal: 4.6, x: 22, y: 24, breite: 166, zeile: 10.6, saat: 17 })), GR = 42;
const drau = rez.filter(s => s.some(q => q[1] < GR)), drin = rez.filter(s => !s.some(q => q[1] < GR)), zr = zahlen(rez), hr = huelle(rez);
const platz = 297 - (hr.y + hr.h), schieb = Math.ceil(GR - hr.y), pro = Math.floor(255 / 297 * 100);
const schraff = Array.from({ length: 64 }, (_, i) => `M${i * 4 - 42} 0l42 -42`).join('');
const bereich = (aktiv) => `<section class="sp"><div class="oben">${aktiv}</div></section>`;
export default () => seite({ einfach: true,
  titel: 'Ausgeben', thema: 'dunkel',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template:"k k" auto "v s" minmax(0,1fr) "z s" auto/minmax(0,1fr) 368px;overflow:hidden}.kopf{grid-area:k}
.vo{grid-area:v;background:var(--color-tisch);position:relative;min-height:0;min-width:0}
.mas{position:absolute;inset:16px 24px;width:calc(100% - 48px);height:calc(100% - 32px);overflow:hidden}
.pa{fill:var(--color-papier);filter:drop-shadow(0 .8px 2.5px rgb(0 0 0/.4))}
.ber{stroke:var(--color-leise);stroke-width:.4;stroke-dasharray:2 1.6}.bt{font-size:4.4px;fill:var(--color-leise)}
:root:not([data-theme=dunkel]) .ber{stroke:var(--color-schrift)}:root:not([data-theme=dunkel]) .bt{fill:var(--color-schrift)}
#zu{opacity:.13}#auf path{stroke-dasharray:1;stroke-dashoffset:1}
#weg{stroke:var(--color-akzent);stroke-width:.35;stroke-dasharray:1.2 1.2}
.zl{grid-area:z;border-top:1px solid var(--color-linie);display:grid;grid-template-columns:auto 116px minmax(0,1fr) auto;align-items:center;gap:16px;padding:12px 24px 12px 16px;min-height:84px}
.schiene{position:relative;height:44px;cursor:pointer;touch-action:none;--p:.5}
.schiene .ab{position:absolute;top:15px;height:14px;border-radius:var(--radius-sm);background:var(--f);box-shadow:inset 0 0 0 1px rgb(255 255 255/.5)}
.schiene .na{position:absolute;top:12px;bottom:12px;right:0;left:calc(100%*var(--p));background:var(--color-flaeche);opacity:.62;pointer-events:none}
.schiene .ko{position:absolute;top:2px;bottom:2px;left:calc(100%*var(--p) - 1px);width:3px;border-radius:2px;background:var(--color-schrift)}
.sp{grid-area:s;border-left:1px solid var(--color-linie);display:flex;flex-direction:column;min-height:0;padding:22px 24px 20px;gap:18px}
h1{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600}
.gl{font-weight:500;margin-bottom:6px;display:block}
.wa{margin:0 -14px}.wa button{grid-template-columns:1fr auto;gap:12px;min-height:40px;padding:0 14px}@media (pointer:coarse){.wa button{min-height:44px}}
.wa .leise{font-size:var(--text-sm)}
.stl{margin:0 -10px 6px;counter-reset:s}.stl li{display:grid;grid-template-columns:16px 16px 1fr auto;gap:12px;align-items:center;height:46px;padding:0 10px;border-radius:var(--radius-md);cursor:grab;touch-action:none}.stl li:hover{background:var(--color-schwebe)}.stl .sym{color:var(--color-leise)}.stl span span{display:block}.stl li+li{box-shadow:0 -1px var(--color-linie)}
.f{height:44px;padding:0 12px;box-shadow:inset 0 0 0 1px var(--color-linie-stark)}.f input{background:none;border:0;outline:0;width:100%;min-width:0}
.dat dd{margin-left:auto}.dat div{display:flex;height:26px}
.unten{margin-top:auto;display:grid;gap:10px}
.loes button{display:grid;grid-template-columns:20px 1fr;gap:12px;width:100%;padding:12px 14px;border-radius:var(--radius-md);align-items:start}.loes button:hover{background:var(--color-schwebe)}.loes .sym{margin-top:2px}.loes li+li{border-top:1px solid var(--color-linie)}.loes ul{margin:0 -14px}
.loes .leise{display:block;font-size:var(--text-sm);line-height:var(--lh-sm);margin-top:2px}
.hinweis p{font-size:var(--text-sm);line-height:var(--lh-sm);margin-top:2px}
.gesp{display:none!important}[data-zustand~=gesperrt] .frei{display:none!important}[data-zustand~=gesperrt] .gesp{display:flex!important}[data-zustand~=gesperrt] .vo.gesp{display:block!important;grid-row:2/4}`,
  inhalt: kopf({ zurueck: 'Zurück', mitte: '<span class="stark frei">Brief an Oma ausgeben</span><span class="stark gesp">Omas Apfelkuchen ausgeben</span>', rechts: modus }) + `
<div class="vo frei">${buehne(blatt.w, blatt.h, `<g id="zu">${striche}</g><g id="auf">${striche}</g><path id="weg" class="t"/><g id="kopf"><circle r="4.6" fill="#fcfcfa" fill-opacity=".35" stroke="#00ae42" stroke-width=".9"/><circle r=".9" fill="#00ae42"/><path d="M-8 0h3.400M4.600 0h3.400M0-8v3.400M0 4.600v3.400" stroke="#00ae42" stroke-width=".7"/></g>`, -10)}</div>
<div class="zl frei"><div style="display:flex;gap:4px">${nurSym('start', 'An den Anfang', 'gross', 20, 'id="anf"')}<button class="k gross nur rand" id="spiel" aria-label="Abspielen">${ic('play', 20)}</button></div><span class="zahl"><span id="uhr">0:00</span> <span class="leise">/ ${mmss(GES)}</span></span>
<div class="schiene" id="schiene" role="slider" tabindex="0" aria-label="Zeitleiste" aria-valuemin="0" aria-valuemax="${Math.round(GES)}" aria-valuenow="0">${abschnitte.map(([a, b, n]) => `<span class="ab" title="${STIFTE[n][0]}" style="--f:var(--color-tinte-${STIFTE[n][1]});left:${(a / GES * 100).toFixed(2)}%;width:${((b - a) / GES * 100).toFixed(2)}%"></span>`).join('')}<span class="na"></span><span class="ko"></span></div>
<div class="u gross" role="group" aria-label="Tempo"><button aria-pressed="false">1×</button><button aria-pressed="true">10×</button><button aria-pressed="false">50×</button></div></div>
<section class="sp frei"><div><span class="gl" id="fl">Format</span><div class="wa ausw" role="radiogroup" aria-labelledby="fl"><button role="radio" aria-checked="true">Bambu Suite<span class="leise">.lac</span></button><button role="radio" aria-checked="false">Vektorgrafik<span class="leise">.svg</span></button><button role="radio" aria-checked="false">Bild<span class="leise">.png</span></button></div></div>
<div><label class="gl" for="dn">Dateiname</label><div class="f"><input id="dn" value="Brief an Oma"><span class="leise">.lac</span></div></div>
<div><div style="display:flex;justify-content:space-between"><span class="gl">Stifte in dieser Reihenfolge</span><span class="leise zahl">2 Wechsel</span></div><ul class="stl">${abschnitte.map(([a, b, n]) => `<li>${ic('griff', 16)}<span class="tusche" style="--f:var(--color-tinte-${STIFTE[n][1]})"></span><span><span style="font-weight:500">${STIFTE[n][0]}</span><span class="leise zahl" style="font-size:var(--text-sm);line-height:var(--lh-sm)">${STIFTE[n][3]} ${zahl(STIFTE[n][2], 1)}</span></span><span class="leise zahl">${zeit(b - a)}</span></li>`).join('')}</ul>${schalter('Für jeden Stift eine eigene Datei', false)}</div>
<dl class="dat zahl" style="border-top:1px solid var(--color-linie);padding-top:12px"><div><dt class="leise">Maschine</dt><dd>A2L, Stifthalter</dd></div><div><dt class="leise">Stiftweg</dt><dd>${zahl(summe.laenge / 1000, 1)} m in ${zahl(summe.striche)} Strichen</dd></div><div><dt class="leise">Dauer</dt><dd>etwa ${zeit(GES)}</dd></div></dl>
<div class="unten"><span style="display:flex;gap:8px;align-items:center;font-size:var(--text-sm)"><span style="color:var(--color-akzent-text)">${ic('haken', 16)}</span>Alles liegt im Zeichenbereich</span>${knopf('Datei sichern', { art: 'haupt', extra: 'gross voll', sym: 'runterladen' })}</div></section>

<div class="vo gesp">${buehne(210, 297, tinte(drin, T.blau, .5) + tinte(drau, 'var(--color-tinte-rot)', .6), -46, `<svg x="0" y="-42" width="210" height="42" viewBox="0 -42 210 42"><rect y="-42" width="210" height="42" fill="#a63a26" opacity=".07"/><path d="${schraff}" class="t" stroke="#a63a26" stroke-width=".3" opacity=".4"/></svg>`).replace('text x="299" y="-3"', 'text x="299" y="-3"')}</div>
<section class="sp gesp"><div class="hinweis" role="alert">${ic('fehler', 20)}<div><span class="stark">${drau.length} Striche liegen außerhalb</span><p>A4 hoch ist 42 mm höher, als die Maschine zeichnen kann. Der rote Teil käme nicht aufs Papier.</p></div></div>
<div class="loes"><span class="gl">So geht es weiter</span><ul>
<li><button>${ic('drehen', 20)}<span><span class="stark">Blatt gedreht auflegen</span><span class="leise">Quer auf der Matte passt A4 ganz hinein. Am Text ändert sich nichts.</span></span></button></li>
<li><button>${ic('ausrichten', 20)}<span><span class="stark">Nach unten schieben</span><span class="leise">Um ${schieb} mm. ${platz - 5 > schieb ? 'Unten bleibt genug Rand.' : `Unten sind nur ${Math.floor(platz)} mm frei, dort würde etwas fehlen.`}</span></span></button></li>
<li><button>${ic('verkleinern', 20)}<span><span class="stark">Auf ${pro} % verkleinern</span><span class="leise">Der Inhalt behält seinen Aufbau, die Schrift wird ${zahl(4.6 * pro / 100, 1)} statt 4,6 mm hoch.</span></span></button></li>
<li><button>${ic('schere', 20)}<span><span class="stark">Überstehendes abschneiden</span><span class="leise">${drau.length} Striche fallen weg oder werden gekürzt.</span></span></button></li></ul></div>
<div class="unten"><span class="leise" style="font-size:var(--text-sm);line-height:var(--lh-sm)">Sichern geht wieder, sobald alles im Zeichenbereich liegt.</span>${knopf('Datei sichern', { art: 'haupt', extra: 'gross voll', sym: 'runterladen', aus: true })}</div></section>`,
  skript: `
(function(){var Z=${JSON.stringify(plan.map(([a, b, s]) => [a, b, f1(s[0][0]), f1(s[0][1])]))},G=${GES.toFixed(2)},P=[].slice.call(document.querySelectorAll('#auf path')),g=function(i){return document.getElementById(i)},jetzt=G*.71,laeuft=false,letzt=0,tempo=10,L=P.map(function(p){return 0});
function mal(){var akt=null,vor=null;for(var i=0;i<Z.length;i++){var q=(jetzt-Z[i][0])/(Z[i][1]-Z[i][0]);q=q<0?0:q>1?1:q;P[i].style.strokeDashoffset=1-q;P[i].style.visibility=q>0?'visible':'hidden';if(q>0)vor=i;}
var i=vor==null?0:vor,p=P[i],q=Math.min(1,Math.max(0,(jetzt-Z[i][0])/(Z[i][1]-Z[i][0]))),e=p.getPointAtLength(p.getTotalLength()*q);
g('kopf').setAttribute('transform','translate('+e.x+' '+e.y+')');var n=Z[i+1];g('weg').setAttribute('d',n?'M'+p.getPointAtLength(p.getTotalLength()).x+' '+p.getPointAtLength(p.getTotalLength()).y+'L'+n[2]+' '+n[3]:'');
g('schiene').style.setProperty('--p',jetzt/G);g('schiene').setAttribute('aria-valuenow',Math.round(jetzt));g('uhr').textContent=Math.floor(jetzt/60)+':'+('0'+Math.floor(jetzt%60)).slice(-2)}
var play=g('spiel').innerHTML,pause='${ic('pause', 20)}';
function lauf(t){if(!laeuft)return;jetzt=Math.min(G,jetzt+(t-letzt)/1000*tempo);letzt=t;mal();if(jetzt>=G)halt();else requestAnimationFrame(lauf)}
function halt(){laeuft=false;g('spiel').innerHTML=play;g('spiel').setAttribute('aria-label','Abspielen')}
g('spiel').onclick=function(){if(laeuft)return halt();if(jetzt>=G)jetzt=0;laeuft=true;letzt=performance.now();this.innerHTML=pause;this.setAttribute('aria-label','Anhalten');requestAnimationFrame(lauf)};
g('anf').onclick=function(){jetzt=0;mal()};
g('schiene').onpointerdown=function(e){var s=this;s.setPointerCapture(e.pointerId);function z(e){var b=s.getBoundingClientRect();jetzt=G*Math.max(0,Math.min(1,(e.clientX-b.left)/b.width));mal()}z(e);s.onpointermove=z;s.onpointerup=function(){s.onpointermove=null}};
g('schiene').onkeydown=function(e){var d={ArrowLeft:-5,ArrowRight:5}[e.key];if(d){jetzt=Math.max(0,Math.min(G,jetzt+d));mal();e.preventDefault()}};
[].forEach.call(document.querySelectorAll('.zl .u button'),function(b){b.addEventListener('click',function(){tempo=parseInt(b.textContent)})});mal()})();`,
});
