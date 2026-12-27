import { seite, kopf, schritte, ic, tinte, T, setze, huelle, knopf, nurSym, schriftart, zoomer } from '../teile.mjs';
// Blatt in der Anlegeecke unten links; Kreuz soll 50 mm vom linken und unteren Rand liegen, kam etwas daneben heraus.
const W = 210, H = 148, SOLL = 50, IST = [50.8, 49.4], k = [IST[0], H - IST[1]], d = [SOLL - IST[0], SOLL - IST[1]], z = n => n.toFixed(1).replace('.', ',');
const richt = `${z(Math.abs(d[0]))} mm nach ${d[0] < 0 ? 'links' : 'rechts'} und ${z(Math.abs(d[1]))} mm nach ${d[1] < 0 ? 'unten' : 'oben'}`;
const linealW = (l, senk) => { let a = '', t = ''; for (let i = 0; i <= l; i++) { const h = i % 10 === 0 ? 5.5 : i % 5 === 0 ? 4 : 2.6; a += senk ? `M0 ${-i}h${h}` : `M${i} 0v${h}`; if (i % 10 === 0 && i) t += senk ? `<text x="7" y="${-i + 1.3}">${i / 10}</text>` : `<text x="${i}" y="9.200" text-anchor="middle">${i / 10}</text>`; } return `<rect x="${senk ? 0 : -3}" y="${senk ? -l - 3 : 0}" width="${senk ? 13 : l + 6}" height="${senk ? l + 6 : 13}" rx=".8" class="lin"/><path d="${a}" class="lit"/><g class="liz">${t}</g>`; };
const notiz = setze('Probe', { ...schriftart, versal: 5, x: 150, y: 14, saat: 2 });
export default () => seite({ einfach: true, klasse: 'arbeit', titel: 'Lage einmessen',
  stil: `
.papb{position:absolute;left:50%;top:calc(50% - 20px);transform:translate(-50%,-50%);width:min(100% - 40px,(100vh - 60px - 90px)*1.38);height:auto}
.mat{fill:none;stroke:var(--color-linie-stark);stroke-width:.25;opacity:.45}.win{stroke:var(--color-schrift);stroke-width:1.1;fill:none;stroke-linejoin:round}
.lin{fill:#e9d9a8;stroke:#a8925a;stroke-width:.25}.lit{stroke:#4b4026;stroke-width:.22;fill:none}.liz text{font-size:3.4px;fill:#4b4026}
.mb2{fill:var(--color-akzent)}.ml{stroke:var(--color-akzent);stroke-width:.7;fill:none}.mt{font-size:6.4px;font-weight:600;fill:#1a1f1c;font-variant-numeric:tabular-nums}
.ma{display:grid;grid-template-columns:28px 1fr 124px;gap:12px;align-items:center}.ma+.ma{margin-top:12px}.ma .nr{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-weight:600;background:var(--color-akzent);color:var(--color-auf-akzent)}
.ma .f{height:52px;font-size:var(--text-lg)}.ma input{border:0;outline:0;background:none;width:100%;min-width:0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
@media (max-width:1000px){.papb{width:calc(100% - 40px)}.buehne{height:580px!important}}`,
  inhalt: kopf({ mitte: schritte(['Blatt anlegen', 'Kreuz zeichnen', 'Messen'], 2), rechts: `<button class="k mittel ohne">${ic('x', 18)}Abbrechen</button>` }) + `
<main class="buehne" data-darf><svg class="papb" viewBox="-30 -14 262 190" role="img" aria-label="Probeblatt in der Anlegeecke mit gezeichnetem Kreuz und zwei Linealen"><path class="mat" d="${Array.from({ length: 27 }, (_, i) => `M${-30 + i * 10} -14V176`).join('')}${Array.from({ length: 20 }, (_, i) => `M-30 ${-12 + i * 10}H232`).join('')}"/>
<g style="filter:drop-shadow(0 1px 1.500px rgb(20 25 22/.35))"><rect width="${W}" height="${H}" style="fill:var(--color-papier)"/></g><path class="win" d="M-1.200 ${H - 34}V${H + 1.2}H34"/>
<path d="M${k[0] - 9} ${k[1]}h18M${k[0]} ${k[1] - 9}v18" class="t" stroke="${T.blau}" stroke-width=".55"/><circle cx="${k[0]}" cy="${k[1]}" r="4.500" class="t" stroke="${T.blau}" stroke-width=".55"/>
<g transform="translate(0 ${k[1] - 27})">${linealW(60, false)}</g><g transform="translate(${k[0] + 19} ${H})">${linealW(80, true)}</g>
<path class="ml" d="M0 ${k[1] - 30}H${k[0]}M0 ${k[1] - 33}v6M${k[0]} ${k[1] - 33}V${k[1] - 11}"/><path class="ml" d="M${k[0] + 36} ${H}V${k[1]}M${k[0] + 33} ${H}h6M${k[0] + 11} ${k[1]}H${k[0] + 39}"/>
<circle class="mb2" cx="${k[0] / 2}" cy="${k[1] - 30}" r="5"/><text x="${k[0] / 2}" y="${k[1] - 27.8}" text-anchor="middle" class="mt" style="fill:#04150a">1</text><circle class="mb2" cx="${k[0] + 36}" cy="${(k[1] + H) / 2}" r="5"/><text x="${k[0] + 36}" y="${(k[1] + H) / 2 + 2.2}" text-anchor="middle" class="mt" style="fill:#04150a">2</text></svg>
<div class="leiste-unten"><span class="klein">Anlegeecke unten links, Blatt bündig an beiden Kanten</span>${zoomer(98)}</div></main>
<aside class="spalte"><div class="inn"><h1>Wie weit ist die Mitte des Kreuzes vom Rand weg?</h1><p>Leg ein Lineal an und lies auf einen halben Millimeter genau ab. Beide Werte sollten 50 sein.</p>
<div><div class="ma"><span class="nr">1</span><label for="m1">vom linken Rand</label><span class="f gross"><input id="m1" inputmode="decimal" value="${z(IST[0])}"><span class="leise">mm</span></span></div>
<div class="ma"><span class="nr">2</span><label for="m2">vom unteren Rand</label><span class="f gross"><input id="m2" inputmode="decimal" value="${z(IST[1])}"><span class="leise">mm</span></span></div></div>
<div class="linie-o"><span style="font-weight:500">Ab jetzt rückt alles <span id="ri">${richt}</span>.</span><p class="klein leise" style="margin-top:4px">Das gilt für alle Projekte an diesem Drucker, bis du neu misst.</p></div>
<button class="k mittel ohne" style="justify-self:start;align-self:flex-start;margin-left:-14px">${ic('wiederholen', 18)}Kreuz noch einmal zeichnen</button></div>
<div class="fuss2">${knopf('Versatz übernehmen', { art: 'haupt', extra: 'gross voll' })}</div></aside>`,
  skript: `(function(){var g=function(i){return document.getElementById(i)};function r(){var a=50-parseFloat(g('m1').value.replace(',','.')),b=50-parseFloat(g('m2').value.replace(',','.'));if(isNaN(a)||isNaN(b))return;var t=function(n){return Math.abs(n).toFixed(1).replace('.',',')};g('ri').textContent=t(a)+' mm nach '+(a<0?'links':'rechts')+' und '+t(b)+' mm nach '+(b<0?'unten':'oben')}g('m1').oninput=g('m2').oninput=r})();`,
});
