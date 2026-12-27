import { seite, kopf, schritte, ic, knopf, bildDaten, wahl, nurSym } from '../teile.mjs';
import { ECKEN_HAUS } from '../vorlagen.mjs';
export const SCHRITTE_N = ['Foto', 'Blatt ausrichten', 'Linien', 'Ausgeben'];
export default () => seite({ einfach: true,
  titel: 'Nachzeichnen, Blatt ausrichten', thema: 'dunkel',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template:"k k" auto "v s" minmax(0,1fr)/minmax(0,1fr) 336px;overflow:hidden}.kopf{grid-area:k}
.vo{grid-area:v;background:var(--color-tisch);position:relative;overflow:hidden;touch-action:none}
.vo svg{position:absolute;inset:36px;width:calc(100% - 72px);height:calc(100% - 72px);overflow:visible}
.ecke{cursor:grab}.ecke:active{cursor:grabbing}.ecke .fl{fill:transparent}.ecke:hover .ri{stroke-width:4}
.sp{grid-area:s;border-left:1px solid var(--color-linie);padding:24px;display:flex;flex-direction:column;gap:20px}
h1{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;margin-bottom:6px}.gl{font-weight:500;margin-bottom:6px}
.f.voll{height:44px;padding:0 12px;font-size:var(--text-base);box-shadow:inset 0 0 0 1px var(--color-linie-stark)}`,
  inhalt: kopf({ zurueck: 'Start', mitte: schritte(SCHRITTE_N, 1), rechts: nurSym('hilfe', 'Hilfe', 'mittel', 18) }) + `
<div class="vo" data-darf><svg id="b" viewBox="0 0 960 720" role="img" aria-label="Foto der Zeichnung mit vier Ecken zum Ziehen"><defs><clipPath id="lu"><circle r="74"/></clipPath><mask id="ma"><rect width="960" height="720" fill="#fff"/><path id="loch" fill="#000"/></mask></defs>
<image id="fo" href="${bildDaten('haus')}" width="960" height="720"/><rect width="960" height="720" fill="#0c0e0d" opacity=".5" mask="url(#ma)"/>
<path id="gitter" class="t" stroke="#00ae42" stroke-width="1" opacity=".55"/><path id="rand" class="t" stroke="#00ae42" stroke-width="2"/>
${[0, 1, 2, 3].map(i => `<g class="ecke" data-i="${i}" tabindex="0" role="button" aria-label="Ecke ${['oben links', 'oben rechts', 'unten rechts', 'unten links'][i]}, mit Pfeiltasten verschieben"><circle class="fl" r="28"/><circle class="ri" r="10" fill="#fcfcfa" stroke="#00ae42" stroke-width="3"/></g>`).join('')}
<g id="lupe" pointer-events="none"><circle r="76" fill="#111312"/><g clip-path="url(#lu)"><image id="li" href="${bildDaten('haus')}" width="3360" height="2520"/><path id="lr" class="t" stroke="#00ae42" stroke-width="2"/></g><path d="M-9 0h18M0-9v18" class="t" stroke="#fcfcfa" stroke-width="4"/><path d="M-9 0h18M0-9v18" class="t" stroke="#00ae42" stroke-width="2"/><circle r="75" class="t" stroke="#fcfcfa" stroke-width="2"/></g></svg></div>
<div class="sp"><div><h1>Liegen die Punkte auf den Ecken des Blatts?</h1><p class="leise">Das Blatt wurde erkannt. Wenn ein Punkt danebenliegt, zieh ihn auf die Ecke.</p></div>
<div><div class="gl">Größe des Originals</div>${wahl('Frei, Verhältnis aus dem Foto')}</div>
<div style="display:grid;gap:8px">${knopf('Ecken neu erkennen', { sym: 'nachzeichnen', extra: 'mittel' })}${knopf('Um 90 Grad drehen', { sym: 'drehen', extra: 'mittel' })}${knopf('Ganzes Bild verwenden', { sym: 'bild', extra: 'mittel' })}</div>
<div style="margin-top:auto;display:grid;gap:10px"><span class="leise kurz" style="font-size:var(--text-sm)">haus.jpg, 4032 × 3024 Pixel</span>${knopf('Linien erkennen', { art: 'haupt', extra: 'gross voll' })}</div></div>`,
  skript: `
(function(){var P=${JSON.stringify(ECKEN_HAUS)},b=document.getElementById('b'),g=function(i){return document.getElementById(i)},akt=0;
function hom(u,v){var a=P[0],q=P[1],c=P[2],d=P[3],X=q[0]-c[0],Y=d[0]-c[0],S=a[0]-q[0]+c[0]-d[0],Z=q[1]-c[1],W=d[1]-c[1],T=a[1]-q[1]+c[1]-d[1],D=X*W-Y*Z,k=(S*W-Y*T)/D,h=(X*T-S*Z)/D,n=k*u+h*v+1;return[((q[0]-a[0]+k*q[0])*u+(d[0]-a[0]+h*d[0])*v+a[0])/n,((q[1]-a[1]+k*q[1])*u+(d[1]-a[1]+h*d[1])*v+a[1])/n].map(function(z){return z.toFixed(1)}).join(' ')}
function mal(){var r='M'+P.map(function(p){return p.join(' ')}).join('L')+'Z';g('loch').setAttribute('d',r);g('rand').setAttribute('d',r);var s='';for(var i=1;i<4;i++){s+='M'+hom(i/4,0)+'L'+hom(i/4,1)+'M'+hom(0,i/4)+'L'+hom(1,i/4)}g('gitter').setAttribute('d',s);
[].forEach.call(b.querySelectorAll('.ecke'),function(e){e.setAttribute('transform','translate('+P[e.dataset.i].join(' ')+')')});
var p=P[akt],x=p[0]<480?p[0]+118:p[0]-118,y=p[1]<360?p[1]+104:p[1]-104;g('lupe').setAttribute('transform','translate('+x+' '+y+')');g('li').setAttribute('x',-p[0]*3.5);g('li').setAttribute('y',-p[1]*3.5);
g('lr').setAttribute('d','M'+[P[(akt+3)%4],p,P[(akt+1)%4]].map(function(q){return(q[0]-p[0])*3.5+' '+(q[1]-p[1])*3.5}).join('L'))}
[].forEach.call(b.querySelectorAll('.ecke'),function(e){var i=+e.dataset.i;e.onfocus=function(){akt=i;mal()};
e.onpointerdown=function(ev){akt=i;e.setPointerCapture(ev.pointerId);mal();e.onpointermove=function(m){var q=b.createSVGPoint();q.x=m.clientX;q.y=m.clientY;q=q.matrixTransform(b.getScreenCTM().inverse());P[i]=[Math.max(0,Math.min(960,Math.round(q.x))),Math.max(0,Math.min(720,Math.round(q.y)))];mal()}};e.onpointerup=function(){e.onpointermove=null};
e.onkeydown=function(k){var s=k.shiftKey?10:1,d={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[k.key];if(d){P[i]=[P[i][0]+d[0],P[i][1]+d[1]];mal();k.preventDefault()}}});mal()})();`,
});
