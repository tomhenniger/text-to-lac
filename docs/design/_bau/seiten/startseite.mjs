import { seite, ic, marke, knopf, nurSym, tinte, T, H, verschiebe, setze, pfad, huelle, FONTS, schriftart, bildDaten, bunt, tr } from '../teile.mjs';
import { zufall, rauschen, rund, glaette } from '../striche.mjs';
import { zeichen } from '../vorlagen.mjs';
import { drei as D } from '../drei.mjs';
import { kanneSatz, zeichne, generatoren as G } from '../muster.mjs';
const klein = n => ({ capheight: FONTS[n].capheight, glyphs: Object.fromEntries(Object.entries(FONTS[n].glyphs).filter(([c]) => c.codePointAt(0) < 0x2100).map(([c, g]) => [c, { adv: Math.round(g.adv), strokes: g.strokes.map(s => s.map(p => p.map(Math.round))) }])) });
// Der untere Punkt des Doppelpunkts ist in den Schriftdaten offen gezeichnet: durch den Satzpunkt ersetzen
{ const g = FONTS.HersheyScript1.glyphs; g[':'] = { ...g[':'], strokes: [g[':'].strokes[0], ...g['.'].strokes] }; }
const F = { EMSAllure: klein('EMSAllure'), HersheyScript1: klein('HersheyScript1'), EMSFelix: klein('EMSFelix') };
const START = tr('Schreib hier etwas.\nDer Stift schreibt mit.', 'Write something here.\nThe pen follows along.');
const SW = 320, SH = 124;
const bl = (vb, inh, l, k = '') => `<svg class="papier ${k}" viewBox="${vb}" role="img" aria-label="${l}">${inh}</svg>`;
// Handschrift: oben die ausgefüllten Kästchen, darunter dieselbe Schrift als Text
const abc = [...'abcdefghiklmnorstuw'].map((c, i) => { const x = 10 + i * 15.9; return `<path d="M${x} 9h14.400v19h-14.400zM${x + 1.5} 22.500h11.400" class="t" stroke="var(--color-papier-linie)" stroke-width=".35"/>` + tinte(verschiebe(zeichen(c, 70 + i * 3, { b: 14.4, g: 13.5, v: 7.4 }), x, 9), T.blau, .5); }).join('');
const satz = glaette(setze(tr('Liebe Nachbarn, am Samstag wird es bei uns\netwas lauter. Kommt gern dazu!', 'Dear neighbors, on Saturday it may get\na little loud here. Come and join us!'), { ...schriftart, versal: 8.7, x: 11, y: 44, zeile: 21, saat: 15 }), .3, 3);
// Mehrfarbig
const FA = ['blau', 'rot', 'gruen', 'ocker', 'tuerkis', 'rosa'], neu = glaette(setze(tr('Frohes neues Jahr', 'Happy New Year'), { font: 'EMSAllure', versal: 16.5, leben: .3, x: 60, y: 34, saat: 8 })), nq = huelle(neu);
const funken = [[22, 22, 11], [299, 64, 14], [283, 20, 7], [40, 72, 7], [120, 17, 5], [206, 73, 5]].map(([x, y, r], i) => Array.from({ length: 14 }, (_, k) => { const a = k / 14 * Math.PI * 2 + i, w = k % 2 ? 1 : .62, m = x; return `<path class="t" stroke="${T[FA[(k + i) % 6]]}" stroke-width=".7" d="M${(m + Math.cos(a) * r * .32).toFixed(1)} ${(y + Math.sin(a) * r * .32).toFixed(1)}L${(m + Math.cos(a) * r * w).toFixed(1)} ${(y + Math.sin(a) * r * w).toFixed(1)}"/>`; }).join('')).join('');
const ks = kanneSatz(170, 116, 'flaeche', { k: .5, f: .3 });
export default () => seite({
  titel: tr('Startseite', 'Home'), einfach: true,
  stil: `
html,body{height:auto}body{font-size:var(--text-base);line-height:var(--lh-base)}
.in{width:min(1240px,100% - 48px);margin:0 auto}
.k1{display:flex;align-items:center;gap:4px;height:68px}.k1 nav{margin-left:auto;display:flex;align-items:center;gap:4px}
.k1 nav a{color:var(--color-schrift);text-decoration:none;padding:7px 14px;border-radius:var(--radius-md)}.k1 nav a:hover{background:var(--color-schwebe)}
.auf{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,420px);gap:16px 64px;align-items:end;padding:22px 0 30px}
h1{font-size:40px;line-height:46px;font-weight:600;letter-spacing:-.015em;text-wrap:balance}
.auf p{color:var(--color-leise);text-wrap:pretty}
.bue{background:var(--color-tisch);position:relative;overflow:hidden;padding:36px 0 28px}
.bogen{position:relative;aspect-ratio:${SW}/${SH}}
.bogen .blatt{position:absolute;inset:0;width:100%;height:100%;overflow:visible;box-shadow:var(--shadow-bogen)}
.schl{fill:var(--color-flaeche);stroke:var(--color-rahmen);stroke-width:.3}.halt{filter:drop-shadow(0 1.200px 1.200px rgb(20 25 22/.35))}:root[data-theme=dunkel] .schl{fill:#6d7571;stroke:#454c48}:root[data-theme=dunkel] .sch-d{stroke:#39403c}.sch-d{stroke:var(--color-linie-stark);stroke-width:.4}
.ste{display:grid;grid-template-columns:minmax(0,1fr) 220px auto;gap:10px;margin-top:22px;position:relative}
.ste .trahmen{padding:6px 0;height:56px}.ste textarea{display:block;width:100%;height:44px;border:0;outline:0;resize:none;padding:0 16px;line-height:22px;background:none;overflow:auto}
.ste .f.gross{height:56px;background:var(--color-feld);position:relative}.ste .k.gross{height:56px;padding:0 24px}
.ste select{appearance:none;border:0;background:none;width:100%;height:100%;outline:0}.ste .f>.sym{position:absolute;right:14px;pointer-events:none}
main{padding:104px 0 0;display:grid;gap:128px}
main h2{font-size:28px;line-height:34px;font-weight:600;letter-spacing:-.01em;text-wrap:balance;margin-bottom:10px}
main p{color:var(--color-leise);max-width:46ch;text-wrap:pretty}
.papier{width:100%;height:auto;box-shadow:var(--shadow-bogen)}
main .k{margin:12px 0 0 -14px;color:var(--color-akzent-text)}
.w1 .t0{display:grid;grid-template-columns:1fr auto;align-items:end;margin-bottom:26px}
.w2{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);gap:64px;align-items:end}
.w3{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,320px);gap:64px;align-items:center}
.arten{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:26px}.arten .papier{box-shadow:var(--shadow-blatt)}.arten span{display:block;font-size:var(--text-sm);line-height:var(--lh-sm);margin-top:8px;color:var(--color-leise)}
.wis{background:var(--color-tisch);margin-top:128px;padding:56px 0 64px}.wis .in{display:grid;grid-template-columns:1fr 1fr;gap:48px 64px}.wis h2{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;margin-bottom:14px}
.wis dl{display:grid;grid-template-columns:120px 1fr;gap:8px 24px}.wis dt{font-weight:500}.wis dd{color:var(--color-leise);text-wrap:pretty}
footer{padding:18px 0 24px;color:var(--color-leise);font-size:var(--text-sm)}footer .in{display:flex;gap:8px 24px;flex-wrap:wrap;justify-content:space-between}
@media (max-width:1000px){.auf{grid-template-columns:1fr}.auf p{max-width:60ch}.w2,.w3,.wis .in{grid-template-columns:1fr;gap:32px}.w3>div{order:-1}main{gap:96px;padding-top:80px}.ste{grid-template-columns:1fr 200px}.ste .trahmen{grid-column:1/-1}.arten{max-width:520px}.k1 nav a{display:none}}
@media (max-width:640px){.in{width:calc(100% - 40px)}h1{font-size:32px;line-height:37px}.bogen{aspect-ratio:150/138}.bue{padding:24px 0 20px}.ste{grid-template-columns:1fr}main h2{font-size:24px;line-height:30px}.w1 .t0{grid-template-columns:1fr;justify-items:start}main{gap:72px;padding-top:64px}.wis{margin-top:72px}.breit{margin:0 -20px;width:calc(100% + 40px)}.wis dl{grid-template-columns:96px 1fr}}`,
  inhalt: `
<header class="in k1"><a href="#" aria-label="${tr('Handschrift, Startseite', 'Handschrift, home')}" style="color:inherit;display:flex;align-items:center;min-height:44px">${marke(34, 1.5)}</a><nav><a href="#wege">${tr('Was geht damit', 'What it does')}</a><a href="#brauchst">${tr('Was du brauchst', 'What you need')}</a>${nurSym('sprache', tr('Sprache wählen', 'Choose language'), 'mittel', 18)}${nurSym('mond', tr('Thema wechseln', 'Switch theme'), 'mittel', 18, 'id="thema"')}<span style="width:8px"></span>${knopf(tr('Öffnen', 'Open'), { extra: 'mittel' })}</nav></header>
<div class="in auf"><h1>${tr('Text und Zeichnungen, mit&nbsp;echtem&nbsp;Stift aufs&nbsp;Papier', 'Text and drawings, on&nbsp;paper, with&nbsp;a&nbsp;real&nbsp;pen')}</h1><p>${tr('Handschrift macht daraus Wege für den Stifthalter am Bambu Lab A2L. Läuft im Browser, ohne Konto und ohne Server.', 'Handschrift turns them into paths for the pen holder on the Bambu Lab A2L. It runs in your browser, with no account and no server.')}</p></div>
<div class="bue" data-darf><div class="in"><div class="bogen"><svg class="blatt" id="blatt" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="${tr('Blatt, auf dem dein Text geschrieben wird', 'Sheet on which your text is being written')}"><g id="t" class="t" stroke="${T.blau}" stroke-width=".95"></g>
<g id="halter" class="halt"><rect class="schl" x="-240" y="23" width="700" height="4.500" id="schiene"/><rect class="schl" x="6" y="15" width="21" height="20" rx="1.200"/><path class="t sch-d" d="M10 31.500h13"/><g transform="rotate(-34)"><path d="M-1.700 6.500L0 0l1.700 6.500z" fill="#c9cfcc" stroke="#6f7773" stroke-width=".3"/><path d="M-.5 2L0 0l.5 2z" fill="#23408f"/><path d="M-2.600 11.500L-1.700 6.500h3.400l.9 5v20.500h-5.200z" fill="#23408f"/><rect class="schl" x="-4.200" y="20" width="8.400" height="6" rx=".8"/></g></g></svg></div>
<form class="ste" onsubmit="return false"><label class="trahmen"><span class="nur-vorlesen">${tr('Dein Text', 'Your text')}</span><textarea id="ein" maxlength="90" spellcheck="false">${START}</textarea></label>
<label class="f gross"><span class="nur-vorlesen">${tr('Schrift', 'Style')}</span><select id="art"><option value="EMSAllure">${tr('Schwungvoll', 'Flowing')}</option><option value="HersheyScript1">${tr('Schreibschrift', 'Script')}</option><option value="EMSFelix">${tr('Zügig', 'Quick')}</option></select>${ic('runter', 16)}</label>${knopf(tr('Damit weitermachen', 'Continue with this'), { art: 'haupt', extra: 'gross' })}</form></div></div>
<main id="wege">
<section class="in w1"><div class="t0"><div><h2>${tr('Deine eigene Handschrift', 'Your own handwriting')}</h2><p>${tr('Füll 31 Kästchen aus, auf dem Tablet oder auf Papier. Zwei Minuten später schreibt der Stift wie du, und kein a sieht aus wie das andere.', 'Fill in 30 boxes, on a tablet or on paper. Two minutes later the pen writes like you, and no two letters look quite the same.')}</p></div><button class="k mittel ohne">${tr('Handschrift erfassen', 'Capture your handwriting')}${ic('pfeilR', 18)}</button></div>${bl('0 0 320 92', abc + `<g class="zieht">${tinte(satz, T.blau, .6)}</g>`, tr('Oben ausgefüllte Kästchen, darunter ein Satz in derselben Handschrift', 'Filled-in boxes above, a sentence in the same handwriting below'), 'breit')}</section>
<section class="in w2"><div><h2>${tr('Gezeichnetes noch einmal zeichnen', 'Draw a drawing again')}</h2><p>${tr('Fotografier ein Blatt, auch schräg und mit Schatten. Heraus kommt die Mitte jedes Strichs, damit der Stift ihn einmal nachfährt und nicht zweimal umrandet.', 'Take a photo of a sheet, even at an angle or with shadows. You get the center of every stroke, so the pen follows it once instead of outlining it twice.')}</p><button class="k mittel ohne">${tr('Zeichnung nachzeichnen', 'Trace a drawing')}${ic('pfeilR', 18)}</button></div>${bl('0 0 300 113', `<image href="${bildDaten('haus')}" width="150.600" height="113"/><g class="zieht">${tinte(verschiebe([...H.haus, ...H.baum], 159, 12, .92), T.schwarz, .4)}${tinte(verschiebe(H.dach, 159, 12, .92), T.rot, .5)}</g>`, tr('Links Foto, rechts Linien eines Fachwerkhauses', 'Timber house, photo on the left, lines on the right'), 'breit')}</section>
<section class="in w3">${bl('-7 -5 184 126', `<g class="zieht">${zeichne(ks, 1)}</g>`, tr('Teekanne aus einem 3D-Modell, mit Schraffur und Schatten', 'Teapot from a 3D model, with hatching and shadow'))}<div><h2>${tr('3D-Modelle mit Licht und Schatten', '3D models with light and shadow')}</h2><p>${tr('Zieh eine 3MF, STL oder OBJ hinein, dreh sie und stell die Lampe hin. Die Schraffur folgt der Form. Technische Zeichnungen mit Maßen gehen auch.', 'Drop in a 3MF, STL or OBJ file, turn it and place the lamp. The hatching follows the shape. Technical drawings with dimensions work too.')}</p><button class="k mittel ohne">${tr('Modell zeichnen', 'Draw a model')}${ic('pfeilR', 18)}</button>
<div class="arten">${[['keine', tr('Kanten', 'Edges')], ['kreuz', tr('Kreuz', 'Cross')], ['p', tr('Punkte', 'Dots')]].map(([k, n]) => `<div>${bl('-5 -4 70 52', zeichne(k === 'p' ? G.punkte(60, 44) : kanneSatz(60, 44, k, { schatten: false, k: .55, f: .3 }), 1), n)}<span>${n}</span></div>`).join('')}</div></div></section>
<section class="in w1"><div class="t0"><div><h2>${tr('Mehr als eine Farbe', 'More than one color')}</h2><p>${tr('Gib Wörtern oder einzelnen Buchstaben einen anderen Stift. Die Datei ist nach Stiften sortiert, und du siehst vorher, welche du brauchst.', 'Give words or single letters a different pen. The file is sorted by pen, and you can see beforehand which ones you need.')}</p></div><button class="k mittel ohne">${tr('Text schreiben', 'Write text')}${ic('pfeilR', 18)}</button></div>${bl('0 0 320 88', funken + `<g class="zieht">${bunt(verschiebeM(neu, 160 - nq.x - nq.w / 2, 0), s => [FA[s.buchstabe % 6], .9])}</g>`, tr('Frohes neues Jahr, jeder Buchstabe in einer anderen Farbe', 'Happy New Year, every letter in a different color'), 'breit')}</section></main>
<section class="wis" id="brauchst"><div class="in"><div><h2>${tr('Was du brauchst', 'What you need')}</h2><dl><dt>${tr('Drucker', 'Printer')}</dt><dd>${tr('Bambu Lab A2L mit Stifthalter', 'Bambu Lab A2L with pen holder')}</dd><dt>${tr('Programm', 'Software')}</dt><dd>${tr('Bambu Suite, sie öffnet die fertige .lac-Datei', 'Bambu Suite, which opens the finished .lac file')}</dd><dt>${tr('Papier', 'Paper')}</dt><dd>${tr('bis 300 × 255 mm, A4 also quer', 'up to 300 × 255 mm, US Letter or A4 laid sideways')}</dd><dt>${tr('Stift', 'Pen')}</dt><dd>${tr('0,3 bis 2,5 mm, vom Fineliner bis zum Marker', '0.3 to 2.5 mm, from fineliner to marker')}</dd></dl></div>
<div><h2>${tr('Wo deine Daten bleiben', 'Where your data stays')}</h2><p class="leise" style="max-width:52ch">${tr('Auf deinem Gerät. Texte, Fotos und deine Handschrift werden nicht hochgeladen. Alles liegt im Speicher des Browsers, und du kannst es jederzeit als Datei sichern oder löschen.', 'On your device. Text, photos and your handwriting are never uploaded. Everything sits in your browser’s storage, and you can save it as a file or delete it at any time.')}</p></div></div></section>
<footer><div class="in"><span>${tr('Kein offizielles Produkt von Bambu Lab', 'Not an official Bambu Lab product')}</span><span>${tr('Schriften: Hershey und EMS, SIL OFL', 'Fonts: Hershey and EMS, SIL OFL')}</span></div></footer>`,
  skript: `
document.body.dataset.scrollt='1';
(function(){
const FONTS=${JSON.stringify(F)};
const zufall=${zufall.toString()};
const rauschen=${rauschen.toString()};
const rund=${rund.toString()};
const glaette=${glaette.toString()};
${setze.toString()}
${pfad.toString()}
const g=i=>document.getElementById(i),ruhig=matchMedia('(prefers-reduced-motion: reduce)').matches,halt=(location.hash.match(/halt(\\d+)/)||[])[1],eng=innerWidth<641,W=eng?150:${SW},HO=eng?138:${SH},NS='http://www.w3.org/2000/svg';
g('blatt').setAttribute('viewBox','0 0 '+W+' '+HO);
let strich=[],i=0,q=0,stift=[60,40],letzt=0,laeuft=false;
function saeubern(t,f){return [...t.replace(/[„“”]/g,'"').replace(/[‚‘’]/g,"'").replace(/\\t/g,' ')].filter(c=>c==='\\n'||FONTS[f].glyphs[c]).join('')}
function satz(){const f=g('art').value,t=saeubern(g('ein').value,f),r=eng?11:24;const roh=t.split('\\n').length;let v=eng?15:26,s,ganz=true;for(;v>5;v-=.5){if(ganz&&v<(eng?10:12)){ganz=false;v=eng?15:19}s=setze(t||' ',{font:f,versal:v,x:r,y:0,breite:W-2*r,zeile:v*(f==='EMSFelix'?2.2:1.98),leben:f==='EMSFelix'?.7:.3,saat:11});if(s.hoehe<HO-44&&s.breite<=W-2*r+2&&(!ganz||s.zeilen.length===roh))break}const o=(HO-s.hoehe)/2-3,m=(W-s.breite)/2-r;return glaette(s,.3,5).map(a=>a.map(p=>[p[0]+m,p[1]+o]))}
function neu(){const s=satz(),d=s.map(a=>pfad([a]));let n=0;while(n<d.length&&n<strich.length&&strich[n].d===d[n]&&n<i)n++;strich.slice(n).forEach(x=>x.e.remove());
strich=strich.slice(0,n).concat(d.slice(n).map((x,j)=>{const e=document.createElementNS(NS,'path');e.setAttribute('d',x);g('t').append(e);const l=e.getTotalLength();e.style.strokeDasharray=l+' '+(l+1);e.style.strokeDashoffset=l;e.style.visibility='hidden';return{d:x,e,l,a:s[n+j][0]}}));i=n;q=0;
if(ruhig||halt){fertig(halt?halt/100:1);return}if(!laeuft){laeuft=true;letzt=performance.now();requestAnimationFrame(lauf)}}
function zeige(x,l){x.e.style.visibility=l>0?'visible':'hidden';x.e.style.strokeDashoffset=x.l-l}
function halter(p){stift=p;g('halter').setAttribute('transform','translate('+p[0].toFixed(2)+' '+p[1].toFixed(2)+')');g('schiene').setAttribute('x',(-240-p[0]).toFixed(1));g('schiene').setAttribute('width',W+480)}
const park=()=>innerWidth>=1400?[W-4,HO-30]:[W-(eng?7:22),HO-(eng?34:40)];
function ruhe(){halter(park())}
function fertig(a){const ges=strich.reduce((m,x)=>m+x.l,0)*a;let m=0;for(const x of strich){const l=Math.max(0,Math.min(x.l,ges-m));zeige(x,l);if(l>0){const p=x.e.getPointAtLength(l);halter([p.x,p.y])}m+=x.l}i=strich.length;if(a>=1)ruhe()}
function lauf(t){let dt=Math.min(50,t-letzt)/1000;letzt=t;const offen=strich.slice(i).reduce((m,x)=>m+x.l,0),tempo=Math.max(170,offen/4);let weg=tempo*dt;
while(weg>0&&i<strich.length){const x=strich[i];if(q===0){const dx=x.a[0]-stift[0],dy=x.a[1]-stift[1],d=Math.hypot(dx,dy),s=weg*3;if(d>s){halter([stift[0]+dx/d*s,stift[1]+dy/d*s]);weg=0;break}weg-=d/3;halter(x.a);q=1e-6}const r=x.l-q;if(weg>=r){zeige(x,x.l);weg-=r;const p=x.e.getPointAtLength(x.l);halter([p.x,p.y]);i++;q=0}else{q+=weg;weg=0;zeige(x,q);const p=x.e.getPointAtLength(q);halter([p.x,p.y])}}
if(i<strich.length)requestAnimationFrame(lauf);else{laeuft=false;let a=stift,b=park(),s=performance.now();(function heim(t){if(laeuft)return;const k=Math.min(1,Math.max(0,(t-s)/420)),e=1-Math.pow(1-k,3);halter([a[0]+(b[0]-a[0])*e,a[1]+(b[1]-a[1])*e]);if(k<1)requestAnimationFrame(heim)})(s)}}
g('ein').addEventListener('input',neu);g('art').addEventListener('change',()=>{i=0;neu()});ruhe();neu();
g('thema').onclick=()=>{const w=document.documentElement;w.dataset.theme=w.dataset.theme==='dunkel'?'hell':'dunkel'};
// Ergebnisse zeichnen sich einmal auf, wenn man bei ihnen ankommt
if(!ruhig&&!halt){const o=new IntersectionObserver(l=>l.forEach(x=>{if(!x.isIntersecting)return;o.unobserve(x.target);const P=[...x.target.querySelectorAll('path')],L=P.map(p=>p.getTotalLength()),G=L.reduce((a,b)=>a+b,0);let v=0;P.forEach((p,k)=>{const d=1600*L[k]/G;p.style.strokeDasharray=L[k]+' '+(L[k]+1);p.animate([{strokeDashoffset:L[k]},{strokeDashoffset:0}],{duration:d,delay:v,fill:'both',easing:'linear'}).finished.then(()=>{p.style.strokeDasharray=''});v+=d})}),{threshold:.35});document.querySelectorAll('.zieht').forEach(e=>o.observe(e))}
})();`,
});
function verschiebeM(st, dx, dy) { return st.map(s => Object.assign(s.map(p => [p[0] + dx, p[1] + dy]), { buchstabe: s.buchstabe })); }
