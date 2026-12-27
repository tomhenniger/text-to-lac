import { seite, kopf, schritte, ic, knopf, huelle } from '../teile.mjs';
import { MIN, REST, ALLES, gemischt, vorlagenblatt } from '../leiter.mjs';
import { ZEILEN } from '../textprobe-text.mjs';
export const SCHRITTE = ['Auswählen', 'Schreiben', 'Prüfen'];
// Derselbe Satz auf jeder Stufe: erst blasse Ergänzungen und gleiche Formen, dann alles eigen und lebendig
const SATZ = 'Hanna mag Kaffee', min = new Set(MIN);
const streifen = (hat, leben, saat) => { const { st, svg } = gemischt(SATZ, hat, { versal: 6, leben, saat }, .62), q = huelle(st); return `<svg class="blatt streif" viewBox="${(q.x - 4).toFixed(1)} -3.500 ${(q.w + 8).toFixed(1)} 14.500" role="img" aria-label="${SATZ} So schreibt der Stift nach dieser Stufe.">${svg}</svg>`; };
const STUFEN = [
  ['minimum', '2', 'Minuten', 'Minimum', `${MIN.length} Kästchen: a bis z, ß und vier Satzzeichen, je einmal. Damit kannst du schon schreiben, der Rest wird ergänzt.`, streifen(min, .12, 4)],
  ['einfach', '5', 'Minuten', 'Einfach', `${REST.length} Kästchen mehr: Großbuchstaben, Ziffern, Zeichen und häufige Buchstaben ein zweites Mal.`, streifen(ALLES, .45, 5)],
  ['detail', '20–30', 'Minuten', 'Detailliert', 'Drei bis vier Formen je Buchstabe, dazu ch, sch, ei und kurze Wörter. Kein Buchstabe wirkt mehr kopiert.', streifen(ALLES, .85, 6)],
  ['probe', '+10', 'Minuten', 'Textprobe', 'Du schreibst einen Text im Fluss ab. Daraus kommen deine echten Verbindungen und Abstände.', streifen(ALLES, .85, 21)],
];
const BRAUCH = 'Alles Gute, Oma!', nur = [...new Set([...BRAUCH].filter(c => c !== ' '))]; if (nur.length !== 12) throw new Error('Beispiel stimmt nicht: ' + nur.length);
const zeilen = [...ZEILEN, 'Zu Hause gab es heiße Suppe und Brot.', 'Vielleicht fahren wir im Sommer ans Meer,', 'wenn Xaver und Paula Zeit haben.', 'Bis dahin üben wir Schwimmen im Hallenbad.', 'Schreib mir bald, was es bei euch Neues gibt!', 'Viele liebe Grüße aus dem verschneiten Tal'];
const probeblatt = `<svg class="blatt pap" viewBox="0 0 210 297" role="img" aria-label="Blatt für die Textprobe mit Vorgabe und Schreiblinien"><g fill="var(--color-tinte-schwarz)"><text x="15" y="18" font-weight="600" font-size="6.4">Textprobe</text><text x="15" y="25.500" font-size="4" fill="#4f585c">Schreib jede Zeile darunter ab, in deinem Tempo.</text></g>${[[8, 8], [202, 8], [8, 289], [202, 289]].map(([x, y]) => `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="var(--color-tinte-schwarz)"/>`).join('')}${zeilen.map((z, i) => `<text x="15" y="${40 + i * 19}" font-size="4.6" fill="#4f585c">${z}</text><path d="M15 ${52 + i * 19}H195" class="t" stroke="#a9c3d6" stroke-width=".4"/>`).join('')}</svg>`;
const DETAIL = ['ch', 'sch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'tt', 'll', 'ff', 'ss', 'und', 'der', 'die', 'ist'].flatMap(c => [c, c, c, c]).concat([...'aaaeeennnrrr']);
const BL = {
  minimum: [vorlagenblatt({ blass: true, voll: 31 }), 'Alles auf einer A4-Seite. Das Minimum steht oben, der Rest darf leer bleiben.'],
  einfach: [vorlagenblatt({ voll: 97 }), `Dieselbe A4-Seite, alle ${MIN.length + REST.length} Kästchen.`],
  detail: [`<div class="stapel"><i></i><i></i>${vorlagenblatt({ liste: DETAIL, voll: 99, titel: 'Meine Handschrift, Verbindungen' })}</div>`, 'Neun Seiten mit 288 Kästchen. Du kannst nach jeder Seite aufhören.'],
  probe: [probeblatt, 'Vorgabe und Schreiblinie wechseln sich ab.'],
  brauch: [vorlagenblatt({ liste: nur, titel: 'Meine Handschrift, nur das Nötige' }), 'Nur die Zeichen aus deinem Text, die noch fehlen.'],
};
export default () => seite({ einfach: true,
  titel: 'Handschrift erfassen, Umfang',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:auto minmax(0,1fr) auto;height:100%}
main{display:grid;grid-template-columns:minmax(0,1fr) 480px;min-height:0}
.li{padding:32px 48px 16px max(48px,calc((100vw - 1312px)/2));min-width:0}
h1{font-size:32px;line-height:40px;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
.vor{color:var(--color-leise);margin:4px 0 18px}
.leiter{margin:0 -16px;position:relative;gap:4px}
.leiter>button{grid-template-columns:84px 13px minmax(0,1fr) 256px;gap:0 18px;padding:12px 16px;min-height:98px;align-items:center}
.zt{text-align:right;white-space:nowrap}.zt b{display:block;font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;font-variant-numeric:tabular-nums}.zt span{font-size:var(--text-sm);line-height:var(--lh-sm);color:var(--color-leise);display:block}
.spr{position:relative;align-self:stretch}.spr::before{content:"";position:absolute;left:5.5px;top:-18px;bottom:-18px;width:2px;background:color-mix(in srgb,var(--color-linie-stark) 60%,var(--color-flaeche))}.leiter>button:first-child .spr::before{top:50%}.leiter>button:last-child .spr::before{bottom:50%}
.spr::after{content:"";position:absolute;left:0;top:calc(50% - 6.5px);width:13px;height:13px;border-radius:50%;background:var(--color-flaeche);box-shadow:inset 0 0 0 2px var(--color-linie-stark)}
.drin .spr::before{background:var(--color-akzent)}.leiter>button.drin.gew .spr::before{bottom:50%}.drin .spr::after{background:var(--color-akzent);box-shadow:none}
.leiter>button.drin.gew:first-child .spr::before{content:none}
.tn strong{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;display:block}.tn>span{color:var(--color-leise);display:block;text-wrap:pretty}
.streif{width:256px;height:auto;box-shadow:var(--shadow-blatt);--shadow-blatt:0 0 1px rgb(20 25 22/.35),0 1px 2px rgb(20 25 22/.12)}
.brauch{margin:14px 0 0;padding-top:14px;border-top:1px solid var(--color-linie)}
.brauch .ausw{margin:0 -16px}.brauch .in{display:grid;grid-template-columns:84px 13px minmax(0,1fr) 256px;gap:8px 18px;align-items:center;padding:12px 16px;border-radius:var(--radius-md);cursor:pointer}.brauch .in:hover{background:var(--color-schwebe)}.brauch .in.gew{background:var(--color-feld);box-shadow:inset 0 0 0 1.5px var(--color-akzent-text)}
.brauch .f{height:40px}.brauch .f input{border:0;background:none;outline:0;width:100%;min-width:0}
.ks{grid-column:3/-1;display:flex;flex-wrap:wrap;gap:3px;min-height:26px}.ks i{font-style:normal;width:26px;height:26px;display:grid;place-items:center;background:var(--color-papier);color:var(--color-tinte-schwarz);box-shadow:0 0 0 1px #a9c3d6}
.re{background:var(--color-tisch);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;min-height:0;border-left:1px solid var(--color-linie)}
.re figure{display:none;margin:0;flex-direction:column;align-items:center;gap:20px}.re figure.an{display:flex}
.pap{width:404px;height:auto}.re figcaption{max-width:40ch;text-align:center;text-wrap:balance}
.stapel{position:relative}.stapel i{position:absolute;inset:0;background:var(--color-papier);box-shadow:var(--shadow-blatt);transform:rotate(1.4deg) translate(6px,2px)}.stapel i+i{transform:rotate(-.9deg) translate(-5px,4px)}.stapel svg{position:relative}
footer{display:flex;align-items:center;gap:16px;padding:12px 20px 12px max(48px,calc((100vw - 1312px)/2));border-top:1px solid var(--color-linie)}
@media (max-width:1240px){main{grid-template-columns:minmax(0,1fr) 360px}.pap{width:300px}.leiter>button,.brauch .in{grid-template-columns:76px 13px minmax(0,1fr)}.leiter .streif{display:none}.brauch .f{grid-column:3}}
@media (max-width:1000px){body{height:auto;min-height:100%}main{grid-template-columns:1fr}.li{padding:28px 32px}.re{padding:36px 24px;border-left:0;border-top:1px solid var(--color-linie)}.leiter .streif{display:block;grid-column:3;margin-top:10px}footer{position:sticky;bottom:0;background:var(--color-flaeche);padding:12px 32px;justify-content:space-between;z-index:2}}
@media (max-width:640px){.li{padding:24px 20px}h1{font-size:26px;line-height:32px}.leiter,.brauch .ausw{margin:0 -12px}.leiter>button,.brauch .in{grid-template-columns:58px 13px minmax(0,1fr);gap:0 12px;padding:14px 12px}.zt span{font-size:var(--text-xs)}.leiter .streif{width:100%}footer{padding:12px 20px;flex-wrap:wrap}footer .u,footer .k.haupt{width:100%}footer .u button{flex:1}footer .wm{display:none}.kopf .schritte li:not([aria-current]){display:none}.kopf .schritte li::before{content:none!important}.brauch .ks{margin-top:8px}}`,
  inhalt: kopf({ mitte: schritte(SCHRITTE, 0), rechts: `<button class="k mittel ohne">${ic('x', 18)}Abbrechen</button>` }) + `
<main><div class="li"><h1>Wie viel magst du schreiben?</h1><p class="vor">Du kannst auf jeder Stufe aufhören und später dort weitermachen.</p>
<div class="ausw leiter" role="radiogroup" aria-label="Umfang">${STUFEN.map(([k, z, e, n, p, s]) => `<button role="radio" aria-checked="false" data-s="${k}"><span class="zt"><b>${z}</b><span>${e}</span></span><span class="spr"></span><span class="tn"><strong>${n}</strong><span>${p}</span></span>${s}</button>`).join('')}</div>
<div class="brauch"><div class="ausw"><div class="in" data-s="brauch"><span class="zt"><b id="nm">1</b><span>Minute</span></span><span></span><label class="tn" for="bt"><strong>Nur was ich brauche</strong><span>Tippe deinen Text, du schreibst nur diese Zeichen.</span></label><span class="f gross"><input id="bt" value="${BRAUCH}" maxlength="60" aria-label="Dein Text"></span><span class="ks" id="ks" aria-live="polite"></span></div></div></div></div>
<div class="re">${Object.entries(BL).map(([k, [b, t]]) => `<figure data-b="${k}">${b}<figcaption>${t}</figcaption></figure>`).join('')}</div></main>
<footer><span class="leise wm" id="wm">Womit schreibst du?</span><div class="u gross" role="group" aria-labelledby="wm" id="weg"><button aria-pressed="false">${ic('tablet', 18)}Bildschirm</button><button aria-pressed="true">${ic('blatt', 18)}Papier</button></div><span style="flex:1"></span>${knopf('Vorlage drucken', { art: 'haupt', extra: 'gross', attr: 'id="los"' })}</footer>`,
  skript: `(function(){var q=function(s){return[].slice.call(document.querySelectorAll(s))},g=function(i){return document.getElementById(i)},w=document.documentElement,R=${JSON.stringify(STUFEN.map(s => s[0]))};
function stufe(k){var n=R.indexOf(k);q('.leiter>button').forEach(function(b,i){b.setAttribute('aria-checked',i===n);b.classList.toggle('drin',i<=n);b.classList.toggle('gew',i===n)});q('.brauch .in')[0].classList.toggle('gew',k==='brauch');q('.re figure').forEach(function(f){f.classList.toggle('an',f.dataset.b===k)})}
q('[data-s]').forEach(function(b){b.addEventListener('click',function(){stufe(b.dataset.s)})});g('bt').onfocus=function(){stufe('brauch')};
function zeichen(){var l=Array.from(new Set(Array.from(g('bt').value.replace(/\\s/g,''))));g('ks').innerHTML='';l.forEach(function(c){var i=document.createElement('i');i.textContent=c;g('ks').append(i)});var s=document.createElement('span');s.className='leise';s.style.cssText='align-self:center;margin-left:8px';s.textContent=l.length===1?'1 Zeichen':l.length+' Zeichen';g('ks').append(s);g('nm').textContent=Math.max(1,Math.round(l.length*4/60))}
g('bt').oninput=zeichen;zeichen();
q('#weg button').forEach(function(b,i){b.addEventListener('click',function(){g('los').textContent=i?'Vorlage drucken':'Losschreiben'})});
stufe((w.dataset.zustand.match(/s-(\\w+)/)||[])[1]||'minimum')})();`,
});
