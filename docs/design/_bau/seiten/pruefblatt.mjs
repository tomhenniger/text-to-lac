import { seite, kopf, knopf, ic, tinte, T, setze, huelle, zoomer, schalter, wahl, nurSym, pfad, FONTS } from '../teile.mjs';
import { zahl, zeit } from '../striche.mjs';
import { pruefblatt, SAETZE, LAGE, matrix, wende } from '../pruefblatt.mjs';
const P = pruefblatt(), A = pruefblatt({ hand: true });
const TINTE = 'var(--color-tinte-blau)';
const beschreibung = ['Drei Sätze zum Nachschreiben', 'Ergänztes hat einen Punkt', 'Wirkt etwas kopiert?', 'sch, ch, ck, tt, ei, st', 'Datum, Adresse, Uhrzeit, Betrag', 'Ein Satz in 3, 4, 6 und 9 mm', '50 mm zum Nachmessen'];
const namen = [...P.teile.map(t => t.titel), 'Maß'];
// Auswertung: Ausschnitt des Fotos, gedruckt schwarz, von Hand blau
const lupe = `<svg class="blatt foto" viewBox="44 32 157 58" role="img" aria-label="Die drei Sätze, oben gedruckt, darunter von dir">${tinte(A.st, T.schwarz, .32)}${tinte(A.eigen, TINTE, .42)}</svg>`;
// So schreibt der Stift danach: ein Satz, dessen Lage den Schaltern folgt
const nx = 6, ny = 10.5, vs = 4.1, neu = setze('Am Samstag bringe ich Brot und Honig mit.', { font: 'EMSFelix', leben: .75, versal: vs, x: nx, y: ny - vs, saat: 52 }), nb = huelle(neu); if (nb.x + nb.w > 143) throw new Error('Vorschau zu breit ' + (nb.x + nb.w));
const U = [
  ['enger', `Du schreibst ${LAGE.enger} % enger`, 'Buchstaben und Wörter rücken zusammen.', true],
  ['steiler', 'Deine Schrift steht etwas steiler', `Um ${LAGE.steiler}°, vor allem bei l, h und d.`, true],
  ['hoeher', 'Deine Buchstaben sind höher', `${zahl(3.25 * (1 + LAGE.hoeher / 100), 1)} statt ${zahl(3.25, 1)} mm bei großen Buchstaben.`, true],
  ['steigt', 'Deine Zeilen steigen leicht an', '1 mm auf 10 cm. Für Briefe meist nicht gewollt.', false],
];
const ein = (c, f, farbe) => { const st = setze(c, { font: f, versal: 20, leben: .3, x: 0, y: 12, saat: 5 }), q = huelle(st); return `<svg width="64" height="64" viewBox="${(q.x + q.w / 2 - 24).toFixed(1)} 1 48 48" aria-hidden="true">${tinte(st, farbe, 1.2)}</svg>`; };
const BU = ['g', 'k', 'z'];
// Ratespiel: jedes Wort zweimal, einmal von Hand, einmal vom Stift
const WORTE = ['Kaffeesatz', 'nennen', 'Brücke', 'Zwerg', 'Schachtel', 'Mississippi'];
const wort = (w, hand, saat) => { let st = setze(w, { font: hand ? 'Eigen' : 'EMSFelix', versal: 9, leben: hand ? 1 : .8, x: 0, y: 0, saat }); st = wende(st, matrix(0, 9, { steigt: hand })); const q = huelle(st); return `<svg viewBox="${(q.x + q.w / 2 - 36).toFixed(1)} ${(q.y + q.h / 2 - 14).toFixed(1)} 72 28" aria-hidden="true">${tinte(st, TINTE, .62)}</svg>`; };
const RUNDEN = WORTE.map((w, i) => ({ w, links: [1, 0, 0, 1, 0, 1][i] }));
const reiter = [['blatt', 'Blatt'], ['auswertung', 'Auswertung'], ['raten', 'Ratespiel']];
export default () => seite({ einfach: true, klasse: 'arbeit', titel: 'Prüfblatt',
  stil: `
[data-t]{display:none!important}html:not([data-zustand~=auswertung]):not([data-zustand~=raten]) [data-t~=blatt],[data-zustand~=auswertung] [data-t~=auswertung],[data-zustand~=raten] [data-t~=raten]{display:var(--d,block)!important}
.papb{position:absolute;left:50%;top:calc(50% - 26px);transform:translate(-50%,-50%);height:calc(100% - 104px);width:auto}
.inh{display:grid}.inh li{display:grid;grid-template-columns:20px 104px 1fr;align-items:baseline;padding:5px 10px;margin:0 -10px;border-radius:var(--radius-md)}.inh li:hover{background:var(--color-schwebe)}.inh .leise{display:block}.inh b{font-weight:400;color:var(--color-leise)}
.zo{fill:var(--color-akzent);fill-opacity:0;transition:fill-opacity var(--dauer-kurz) var(--ease-ruhig)}.zo.an{fill-opacity:.1}
.aus{--d:flex;position:absolute;inset:0;flex-direction:column;justify-content:center;gap:22px;padding:28px 44px}
.foto,.nach{width:100%;height:auto}.aus h2{font-size:var(--text-base);line-height:var(--lh-base);font-weight:500;margin-bottom:8px}
.legd{display:flex;gap:24px;margin-top:10px}.legd span{display:flex;align-items:center;gap:8px}.legd i{width:18px;height:2px;border-radius:1px}
.un{display:grid;margin:0 -10px}.un button{display:grid;grid-template-columns:1fr auto;gap:2px 16px;padding:10px;align-items:center;border-radius:var(--radius-md);height:auto;min-height:44px}.un button:hover{background:var(--color-schwebe)}.un button+button{border-top:1px solid var(--color-linie)}.un .leise{display:block}
.bu{display:grid;gap:8px}.bu li{display:grid;grid-template-columns:64px 14px 64px 1fr;gap:8px;align-items:center}.bu li>svg:not(.sym){background:var(--color-papier);box-shadow:0 0 0 1px var(--color-linie-stark)}.bu .k{justify-self:end}.bu li.er>.sym{color:var(--color-akzent-text)}.bu .sym{color:var(--color-leise)}
.frueh li{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:6px 0}.frueh li+li{border-top:1px solid var(--color-linie)}
.rat{--d:grid;position:absolute;inset:0;place-content:center;justify-items:center;gap:36px;padding:32px;text-align:center}.rat h1{font-size:32px;line-height:40px;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
.paar{display:grid;grid-template-columns:repeat(2,minmax(0,400px));gap:32px;width:100%}.zet{background:var(--color-papier) var(--korn);box-shadow:var(--shadow-bogen);position:relative;transition:transform var(--dauer-mittel) var(--ease-ruhig);display:block;width:min(400px,100%)}.zet svg{width:100%;height:auto}.zet:hover:not(:disabled){transform:translateY(-4px)}
.zet.meins{box-shadow:var(--shadow-bogen),0 0 0 2px var(--color-akzent)}.paar>div{display:grid;gap:12px;justify-items:center}.paar .wer{min-height:22px;font-weight:500}
.erg{min-height:80px;display:grid;gap:14px;justify-items:center;align-content:start}
.stri{display:flex;gap:6px}.stri i{width:28px;height:4px;border-radius:2px;background:var(--color-linie-stark);opacity:.5}.stri i.ja{background:var(--color-akzent);opacity:1}.stri i.nein{background:var(--color-schrift);opacity:1}
[data-zustand~=raten] body.arbeit{grid-template:"k" auto "v" minmax(0,1fr)/minmax(0,1fr)}[data-zustand~=raten] .spalte{display:none}
@media (max-width:1000px){.aus{position:static;padding:28px 32px}[data-zustand~=auswertung] .buehne{height:auto!important}[data-zustand~=raten] .buehne{height:auto!important;min-height:720px}}
@media (max-width:640px){.aus{padding:20px}.paar{grid-template-columns:1fr;gap:16px}.kopf .u.gross>button{padding:0 9px}.kopf>span:not(.marke-z){display:none}.rat h1{font-size:26px;line-height:32px}}`,
  inhalt: kopf({ zurueck: 'Handschrift', mitte: `<div class="u gross" role="group" aria-label="Ansicht" style="padding:2px">${reiter.map(([k, n], i) => `<button data-ziel="${k}" aria-pressed="${!i}" style="height:32px">${n}</button>`).join('')}</div>`, rechts: '<span style="width:104px" class="marke-z"></span>' }) + `
<main class="buehne" data-darf>
<div data-t="blatt"><svg class="blatt papb" viewBox="0 0 210 297" role="img" aria-label="Vorschau des Prüfblatts">${P.teile.map(t => `<rect class="zo" data-n="${t.n}" x="10" y="${t.y}" width="${t.n === 6 ? 132 : 190}" height="${t.h}"/>`).join('')}<rect class="zo" data-n="7" x="143" y="208" width="57" height="62"/>${tinte(P.st, T.schwarz, .3)}</svg><div class="leiste-unten"><span class="klein"></span>${zoomer(74)}</div></div>
<div data-t="auswertung" class="aus"><div><h2>Abschnitt 1 aus deinem Foto</h2>${lupe}<div class="legd klein"><span><i style="background:var(--color-schrift)"></i>vom Stift geschrieben</span><span><i style="background:#5f7fd6"></i>von dir geschrieben</span></div></div>
<div><h2>So schreibt der Stift danach</h2><svg class="blatt nach" viewBox="0 0 149 18" role="img" aria-label="Vorschau mit den übernommenen Unterschieden"><g id="nach">${tinte(neu, T.schwarz, .32)}</g></svg></div></div>
<div data-t="raten" class="rat"><div><h1>Welches hast du geschrieben?</h1><p class="leise" id="rn" style="margin-top:6px"></p></div>
<div class="paar">${[0, 1].map(s => `<div>${RUNDEN.map((r, i) => `<button class="zet" data-r="${i}" data-hand="${+(r.links === 1 - s)}" aria-label="${r.w}, ${s ? 'rechts' : 'links'}">${wort(r.w, r.links === 1 - s, 80 + i * 3 + s)}</button>`).join('')}<span class="wer"></span></div>`).join('')}</div>
<div class="erg"><div class="stri" aria-hidden="true">${RUNDEN.map(() => '<i></i>').join('')}</div><p id="rt" aria-live="polite">Tipp auf das Wort, das von dir ist.</p>${knopf('Nächstes Wort', { extra: 'gross', attr: 'id="rw"' })}</div></div></main>
<aside class="spalte"><div class="inn">
<div data-t="blatt" style="--d:contents"><div><h1>Wie gut trifft der Stift deine Schrift?</h1><p class="leise" style="margin-top:6px">Lass das Blatt schreiben, schreib die drei Sätze darunter und fotografier es.</p></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><span class="gt">Papier</span>${wahl('A4 hoch', '', 'gross')}</div><div><span class="gt">Probetexte</span>${wahl('Deutsch', '', 'gross')}</div></div>
<div><span class="gt">Stift</span>${wahl('Schwarz <span class="leise">Fine Point 0,3</span>', `<span class="tusche" style="--f:${T.schwarz}"></span>`, 'gross')}</div>
<div class="linie-o"><span class="gt">Das steht darauf</span><ol class="inh">${namen.map((n, i) => `<li data-n="${i + 1}"><b class="zahl">${i + 1}</b><span>${n}</span><span class="leise klein">${beschreibung[i]}</span></li>`).join('')}</ol></div></div>
<div data-t="auswertung" style="--d:contents"><div><h1>Das ist anders</h1><p class="leise" style="margin-top:6px">Gemessen an den drei Sätzen. Was eingeschaltet ist, wird übernommen.</p></div>
<div class="un">${U.map(([k, t, p, an]) => `<button class="sch" role="switch" aria-checked="${an}" data-u="${k}"><span>${t}<span class="leise klein">${p}</span></span><i></i></button>`).join('')}</div>
<div class="linie-o"><span class="gt">Diese Buchstaben schreibst du anders</span><ul class="bu">${BU.map(c => `<li>${ein(c, 'EMSFelix', T.schwarz)}${ic('pfeilR', 14)}${ein(c, 'Eigen', TINTE)}${knopf('Ersetzen', { extra: 'mittel', attr: `aria-label="${c} ersetzen"` })}</li>`).join('')}</ul></div>
<div class="linie-o frueh"><span class="gt">Frühere Auswertungen</span><ul class="klein"><li><span class="leise">20. Dezember</span><span>11 % enger, deutlich steiler</span></li><li><span class="leise">12. Dezember</span><span>14 % enger, Buchstaben viel höher</span></li></ul></div></div>
</div><div class="fuss2">
<div data-t="blatt" style="--d:contents"><span class="klein leise zahl" style="display:flex;justify-content:space-between"><span>1 Stift, ${zahl(P.zahlen.laenge / 1000, 1)} m</span><span>etwa ${zeit(P.zahlen.dauer)}</span></span>${knopf('Für Bambu Suite ausgeben', { art: 'haupt', extra: 'gross voll' })}${knopf('Ausgefülltes Blatt einlesen', { extra: 'gross voll', sym: 'kamera' })}</div>
<div data-t="auswertung" style="--d:contents">${knopf('Übernehmen', { art: 'haupt', extra: 'gross voll', attr: 'id="ueb"' })}</div></div></aside>`,
  skript: `(function(){var q=function(s){return[].slice.call(document.querySelectorAll(s))},g=function(i){return document.getElementById(i)},w=document.documentElement;
function sicht(k){w.dataset.zustand=k;q('[data-ziel]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.ziel===k)})}
q('[data-ziel]').forEach(function(b){b.onclick=function(){sicht(b.dataset.ziel)}});
var z0=w.dataset.zustand;q('[data-ziel]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.ziel===(/auswertung/.test(z0)?'auswertung':/raten/.test(z0)?'raten':'blatt'))});
q('.inh li').forEach(function(l){var r=q('.zo[data-n="'+l.dataset.n+'"]')[0];l.onmouseenter=function(){r.classList.add('an')};l.onmouseleave=function(){r.classList.remove('an')}});
${matrix.toString().startsWith('(') ? 'const LAGE=' + JSON.stringify(LAGE) + ',tan=' + Math.tan(LAGE.steiler * Math.PI / 180) + ',matrix=' + matrix.toString() + ';' : ''}
function nach(){var o={};q('[data-u]').forEach(function(b){o[b.dataset.u]=b.getAttribute('aria-checked')==='true'});g('nach').setAttribute('transform','matrix('+matrix(${nx},${ny},o).map(function(n){return n.toFixed(4)}).join(' ')+')');g('ueb').disabled=!q('[data-u][aria-checked=true],.bu li.er').length}
document.addEventListener('click',function(e){if(e.target.closest('[data-u]'))nach()});nach();
q('.bu .k').forEach(function(b){b.onclick=function(){var l=b.closest('li'),an=l.classList.toggle('er');b.textContent=an?'Ersetzt':'Ersetzen';nach()}});
var R=0,richtig=0,N=${RUNDEN.length},offen=true;
function runde(){offen=true;q('.zet').forEach(function(e){e.style.display=+e.dataset.r===R?'':'none';e.disabled=false;e.classList.remove('meins')});q('.wer').forEach(function(e){e.textContent=''});g('rn').textContent='Wort '+(R+1)+' von '+N;g('rt').textContent='Tipp auf das Wort, das von dir ist.';g('rw').style.visibility='hidden'}
function wahl(e){if(!offen)return;offen=false;var ja=e.dataset.hand==='1';if(ja)richtig++;q('.zet[data-r="'+R+'"]').forEach(function(x){x.disabled=true;var m=x.dataset.hand==='1';x.classList.toggle('meins',m);x.parentNode.querySelector('.wer').textContent=m?'Von dir':'Vom Stift'});q('.stri i')[R].className=ja?'ja':'nein';
var ende=R===N-1;g('rt').textContent=ende?(richtig>=N-1?'Du hast '+richtig+' von '+N+' erkannt. Schau in die Auswertung, woran.':'Du hast '+richtig+' von '+N+' erkannt. Du kannst die beiden kaum noch unterscheiden.'):(ja?'Stimmt, das ist deins.':'Das war der Stift.');g('rw').textContent=ende?'Noch einmal':'Nächstes Wort';g('rw').style.visibility=''}
q('.zet').forEach(function(e){e.onclick=function(){wahl(e)}});g('rw').onclick=function(){if(R===N-1){R=0;richtig=0;q('.stri i').forEach(function(i){i.className=''})}else R++;runde()};runde();
if(/geraten/.test(z0)){wahl(q('.zet[data-r="0"][data-hand="1"]')[0]);R=1;runde();wahl(q('.zet[data-r="1"][data-hand="0"]')[0])}})();`,
});
