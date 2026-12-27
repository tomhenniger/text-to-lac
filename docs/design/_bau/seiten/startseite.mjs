import { seite, ic, marke, knopf, nurSym, tinte, T, H, verschiebe, setze, pfad, huelle, FONTS, schriftart, bildDaten } from '../teile.mjs';
import { zufall, rauschen } from '../striche.mjs';
import { zeichen } from '../vorlagen.mjs';
const klein = n => ({ capheight: FONTS[n].capheight, glyphs: Object.fromEntries(Object.entries(FONTS[n].glyphs).filter(([c]) => c.codePointAt(0) < 0x2100).map(([c, g]) => [c, { adv: Math.round(g.adv), strokes: g.strokes.map(s => s.map(p => p.map(Math.round))) }])) });
const F = { EMSFelix: klein('EMSFelix'), EMSAllure: klein('EMSAllure'), HersheyScript1: klein('HersheyScript1') };
const START = 'Schreib hier etwas.\nDer Stift schreibt mit.';
const SW = 320, SH = 118;
const streifen = (vb, inh, l) => `<svg class="bl" viewBox="${vb}" role="img" aria-label="${l}">${inh}</svg>`;
const brief = setze('Liebe Nachbarn,\nam Samstag wird es bei uns etwas\nlauter. Kommt gern dazu!', { ...schriftart, versal: 6, x: 12, y: 12, zeile: 14, saat: 15 });
const kasten = ['a', 'a', 'a', 'sch', 'und', 'die'].map((c, i) => { const x = 8 + i * 29; return `<path d="M${x} 9h26v42h-26zM${x + 3} 37h20" class="t" stroke="var(--color-papier-linie)" stroke-width=".5"/>` + tinte(verschiebe(zeichen(c, 70 + i * 3, { b: 26, g: 28, v: c.length > 1 ? 8.2 : 15 }), x, 9), T.schwarz, .8); }).join('');
export default () => seite({ einfach: true,
  titel: 'Startseite',
  stil: `
html,body{height:auto}body{font-size:var(--text-base);line-height:var(--lh-base)}
.k1{display:flex;align-items:center;gap:4px;height:72px;padding:0 max(24px,calc((100vw - 1240px)/2))}.k1 nav{margin-left:auto;display:flex;align-items:center;gap:4px}
.k1 nav a{color:var(--color-schrift);text-decoration:none;padding:7px 14px;border-radius:var(--radius-md)}.k1 nav a:hover{background:var(--color-schwebe)}
.in{width:min(1240px,100% - 48px);margin:0 auto}
.auf{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,440px);gap:24px 64px;align-items:end;padding:28px 0 36px}
h1{font-size:var(--text-2xl);line-height:var(--lh-2xl);font-weight:600;letter-spacing:-.01em;text-wrap:balance;max-width:24ch}
.auf p{color:var(--color-leise);text-wrap:pretty}
.bue{background:var(--color-tisch);position:relative;height:606px;overflow:hidden}
.bue .bogen{position:absolute;left:50%;top:44px;width:min(1240px,100% - 48px);transform:translateX(-50%);aspect-ratio:${SW}/${SH}}
.bogen .blatt{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.schl{fill:var(--color-flaeche);stroke:var(--color-rahmen);stroke-width:.3}.sch-d{stroke:var(--color-linie-stark);stroke-width:.4}
.ste{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);width:min(1240px,100% - 48px);display:grid;grid-template-columns:minmax(0,1fr) 232px auto;gap:10px}
.ste .f.gross,.ste textarea{height:56px;background:var(--color-feld)}
.ste textarea{border:0;outline:0;resize:none;border-radius:var(--radius-md);padding:6px 16px;line-height:22px;box-shadow:inset 0 0 0 1px var(--color-linie-stark);overflow:auto}
.ste textarea:focus{box-shadow:inset 0 0 0 2px var(--color-akzent-text)}
.ste .k.gross{height:56px;padding:0 24px}
.ste select{appearance:none;border:0;background:none;width:100%;height:100%;outline:0}.ste .f{position:relative}.ste .f>.sym{position:absolute;right:14px;pointer-events:none}
.weg{padding:88px 0 40px}.weg h2,.wis h2{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600;margin-bottom:16px}
.weg li{display:grid;grid-template-columns:minmax(0,1fr) 740px;gap:64px;align-items:center;padding:36px 0;border-top:1px solid var(--color-linie)}
.weg h3{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;margin-bottom:8px}.weg p{color:var(--color-leise);max-width:42ch;text-wrap:pretty}
.weg .k{margin:14px 0 0 -14px;color:var(--color-akzent-text)}
.bl{width:100%;height:auto;background:var(--color-papier);box-shadow:var(--shadow-blatt);display:block}
.wis{display:grid;grid-template-columns:1fr 1fr;gap:64px;padding:48px 0 72px;border-top:1px solid var(--color-linie)}
.wis dl{display:grid;grid-template-columns:140px 1fr;gap:10px 24px}.wis dt{font-weight:500}.wis dd{color:var(--color-leise);text-wrap:pretty}
footer{border-top:1px solid var(--color-linie);padding:20px 0 28px;color:var(--color-leise);font-size:var(--text-sm)}footer .in{display:flex;gap:24px}
@media (max-width:1100px){.auf,.weg li,.wis{grid-template-columns:1fr;gap:24px}}
@media (max-width:640px){.k1 nav a{display:none}.ste{grid-template-columns:1fr}.bue{height:470px}.bue .bogen{top:24px}}`,
  inhalt: `
<header class="k1"><a href="#" aria-label="Handschrift, Startseite" style="color:inherit">${marke(34, 1.5)}</a><nav><a href="#wege">Was geht damit</a><a href="#brauchst">Was du brauchst</a><a href="https://github.com/">Quelltext</a>${nurSym('sprache', 'Sprache wählen', 'mittel', 18)}${nurSym('mond', 'Thema wechseln', 'mittel', 18, 'id="thema"')}<span style="width:8px"></span>${knopf('Öffnen', { extra: 'mittel' })}</nav></header>
<div class="in auf"><h1>Text und Zeichnungen, mit&nbsp;echtem Stift aufs Papier</h1><p>Handschrift macht aus getipptem Text und fotografierten Zeichnungen Wege für den Stifthalter am Bambu Lab A2L. Läuft im Browser, ohne Konto und ohne Server.</p></div>
<div class="bue" data-darf><div class="bogen"><svg class="blatt" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="Blatt, auf dem dein Text geschrieben wird"><g id="t" class="t" stroke="${T.blau}" stroke-width=".85"></g>
<g id="halter"><rect class="schl" x="-240" y="23" width="700" height="4.500" id="schiene"/><rect class="schl" x="6" y="15" width="21" height="20" rx="1.200"/><path class="t sch-d" d="M10 31.500h13"/><g transform="rotate(-34)"><path d="M-1.700 6.500L0 0l1.700 6.500z" fill="#c9cfcc" stroke="#6f7773" stroke-width=".3"/><path d="M-.5 2L0 0l.5 2z" fill="#23408f"/><path d="M-2.600 11.500L-1.700 6.500h3.400l.9 5v20.500h-5.200z" fill="#23408f"/><rect class="schl" x="-4.200" y="20" width="8.400" height="6" rx=".8"/></g></g></svg></div>
<form class="ste" onsubmit="return false"><label style="display:contents"><span class="nur-vorlesen">Dein Text</span><textarea id="ein" maxlength="90" spellcheck="false">${START}</textarea></label>
<label class="f gross"><span class="nur-vorlesen">Schrift</span><select id="art"><option value="EMSFelix">Zügig</option><option value="EMSAllure">Schwungvoll</option><option value="HersheyScript1">Schreibschrift</option></select>${ic('runter', 16)}</label>${knopf('Damit weitermachen', { art: 'haupt', extra: 'gross' })}</form></div>
<main class="in"><section class="weg" id="wege"><h2>Drei Wege aufs Blatt</h2><ul>
<li><div><h3>Text schreiben</h3><p>Tipp einen Brief, einen Zettel oder eine Karte. Gleiche Buchstaben fallen jedes Mal etwas anders aus. Fehlt ein Zeichen, sagt dir das Programm Bescheid.</p><button class="k mittel ohne">Text schreiben${ic('pfeilR', 18)}</button></div>${streifen('0 0 185 60', tinte(brief, T.blau, .55), 'Einladung an die Nachbarn in Handschrift')}</li>
<li><div><h3>Zeichnung nachzeichnen</h3><p>Fotografier ein Blatt und zieh das Bild hinein. Heraus kommt die Mitte jedes Strichs, damit der Stift ihn einmal nachfährt und nicht zweimal umrandet.</p><button class="k mittel ohne">Zeichnung nachzeichnen${ic('pfeilR', 18)}</button></div><svg class="bl" viewBox="0 0 320 120" role="img" aria-label="Links Foto, rechts Linien eines Fachwerkhauses"><image href="${bildDaten('haus')}" width="160" height="120"/>${tinte(verschiebe([...H.haus, ...H.baum], 171, 14, .95), T.schwarz, .5)}${tinte(verschiebe(H.dach, 171, 14, .95), T.rot, .5)}</svg></li>
<li><div><h3>Eigene Handschrift erfassen</h3><p>In fünf Minuten einmal das Alphabet, auf dem Tablet oder auf Papier. Mit etwas mehr Zeit auch Verbindungen wie „sch“ und ganze Wörter.</p><button class="k mittel ohne">Handschrift erfassen${ic('pfeilR', 18)}</button></div>${streifen('0 0 185 60', kasten, 'Übungskästchen mit a, sch, und, die')}</li></ul></section>
<section class="wis" id="brauchst"><div><h2>Was du brauchst</h2><dl><dt>Drucker</dt><dd>Bambu Lab A2L mit Stifthalter</dd><dt>Programm</dt><dd>Bambu Suite, sie öffnet die fertige .lac-Datei</dd><dt>Papier</dt><dd>bis 300 × 255 mm, A4 also quer</dd><dt>Stift</dt><dd>Gelstift oder Fineliner, 0,4 bis 0,7 mm</dd></dl></div>
<div><h2>Wo deine Daten bleiben</h2><p class="leise" style="max-width:52ch">Auf deinem Gerät. Texte, Fotos und deine Handschrift werden nicht hochgeladen. Alles liegt im Speicher des Browsers, und du kannst es jederzeit als Datei sichern oder löschen.</p></div></section></main>
<footer><div class="in"><span>Kein offizielles Produkt von Bambu Lab</span><span style="margin-left:auto">Schriften: Hershey und EMS, SIL OFL</span></div></footer>`,
  skript: `
document.body.dataset.scrollt='1';
(function(){
const FONTS=${JSON.stringify(F)};
const zufall=${zufall.toString()};
const rauschen=${rauschen.toString()};
${setze.toString()}
${pfad.toString()}
const g=i=>document.getElementById(i),ruhig=matchMedia('(prefers-reduced-motion: reduce)').matches,halt=(location.hash.match(/halt(\\d+)/)||[])[1],W=${SW},HO=${SH},NS='http://www.w3.org/2000/svg';
let strich=[],i=0,q=0,stift=[60,40],letzt=0,laeuft=false;
function saeubern(t,f){return [...t.replace(/[„“”]/g,'"').replace(/[‚‘’]/g,"'").replace(/\\t/g,' ')].filter(c=>c==='\\n'||FONTS[f].glyphs[c]).join('')}
function satz(){const f=g('art').value,t=saeubern(g('ein').value,f);let v=17,s;for(;v>6;v-=1){s=setze(t||' ',{font:f,versal:v,x:26,y:0,breite:W-52,zeile:v*2.35,leben:f==='HersheyScript1'?.25:.75,saat:11});if(s.hoehe<HO-34&&s.breite<=W-50)break}const o=(HO-s.hoehe)/2-4;return s.map(a=>a.map(p=>[p[0],p[1]+o]))}
function neu(){const s=satz(),d=s.map(a=>pfad([a]));let n=0;while(n<d.length&&n<strich.length&&strich[n].d===d[n]&&n<i)n++;strich.slice(n).forEach(x=>x.e.remove());
strich=strich.slice(0,n).concat(d.slice(n).map((x,j)=>{const e=document.createElementNS(NS,'path');e.setAttribute('d',x);g('t').append(e);const l=e.getTotalLength();e.style.strokeDasharray=l+' '+(l+1);e.style.strokeDashoffset=l;e.style.visibility='hidden';return{d:x,e,l,a:s[n+j][0]}}));i=n;q=0;
if(ruhig||halt){fertig(halt?halt/100:1);return}if(!laeuft){laeuft=true;letzt=performance.now();requestAnimationFrame(lauf)}}
function zeige(x,l){x.e.style.visibility=l>0?'visible':'hidden';x.e.style.strokeDashoffset=x.l-l}
function halter(p){stift=p;g('halter').setAttribute('transform','translate('+p[0].toFixed(2)+' '+p[1].toFixed(2)+')');g('schiene').setAttribute('x',(-240-p[0]).toFixed(1));g('schiene').setAttribute('width',W+480)}
const park=()=>innerWidth>=1400?[W-4,HO-29]:[W-34,HO-29];
function ruhe(){halter(park())}
function fertig(a){const ges=strich.reduce((m,x)=>m+x.l,0)*a;let m=0;for(const x of strich){const l=Math.max(0,Math.min(x.l,ges-m));zeige(x,l);if(l>0){const p=x.e.getPointAtLength(l);halter([p.x,p.y])}m+=x.l}i=strich.length;if(a>=1)ruhe()}
function lauf(t){let dt=Math.min(50,t-letzt)/1000;letzt=t;const offen=strich.slice(i).reduce((m,x)=>m+x.l,0),tempo=Math.max(150,offen/3.5);let weg=tempo*dt;
while(weg>0&&i<strich.length){const x=strich[i];if(q===0){const dx=x.a[0]-stift[0],dy=x.a[1]-stift[1],d=Math.hypot(dx,dy),s=weg*3;if(d>s){halter([stift[0]+dx/d*s,stift[1]+dy/d*s]);weg=0;break}weg-=d/3;halter(x.a);q=1e-6}const r=x.l-q;if(weg>=r){zeige(x,x.l);weg-=r;const p=x.e.getPointAtLength(x.l);halter([p.x,p.y]);i++;q=0}else{q+=weg;weg=0;zeige(x,q);const p=x.e.getPointAtLength(q);halter([p.x,p.y])}}
if(i<strich.length)requestAnimationFrame(lauf);else{laeuft=false;let a=stift,b=park(),s=performance.now();(function heim(t){if(laeuft)return;const k=Math.min(1,Math.max(0,(t-s)/420)),e=1-Math.pow(1-k,3);halter([a[0]+(b[0]-a[0])*e,a[1]+(b[1]-a[1])*e]);if(k<1)requestAnimationFrame(heim)})(s)}}
g('ein').addEventListener('input',neu);g('art').addEventListener('change',()=>{i=0;neu()});ruhe();neu();
g('thema').onclick=()=>{const w=document.documentElement;w.dataset.theme=w.dataset.theme==='dunkel'?'hell':'dunkel'};
})();`,
});
