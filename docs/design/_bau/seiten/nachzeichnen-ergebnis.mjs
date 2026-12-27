import { seite, kopf, schritte, ic, knopf, bildDaten, schieber, schalter, nurSym, tinte, T, H, verschiebe, zahlen } from '../teile.mjs';
import { ordne, zahl, zeit } from '../striche.mjs';
import { SCHRITTE_N } from './nachzeichnen-ecken.mjs';
const s = verschiebe([...H.haus, ...H.baum], 14, 14), r = verschiebe(H.dach, 14, 14), zs = zahlen(ordne(s)), zr = zahlen(ordne(r));
export default () => seite({ einfach: true,
  titel: 'Nachzeichnen, Ergebnis', thema: 'dunkel',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template:"k k" auto "v s" minmax(0,1fr)/minmax(0,1fr) 336px;overflow:hidden}.kopf{grid-area:k}
.vo{grid-area:v;background:var(--color-tisch);display:grid;place-items:center;position:relative;min-width:0}
.ver{position:relative;width:min(100% - 96px,980px);aspect-ratio:170/125;margin-top:-44px;box-shadow:var(--shadow-blatt);touch-action:none;user-select:none;cursor:ew-resize;--p:.46}
.ver>*{position:absolute;inset:0;width:100%;height:100%;display:block}
.ver .nach{background:var(--color-papier)}.ver .vor{clip-path:inset(0 calc(100% - 100%*var(--p)) 0 0)}
.ver .gr{left:calc(100%*var(--p) - 1px);width:2px;background:var(--color-akzent)}
.ver .gr::after{content:"";position:absolute;left:-13px;top:calc(50% - 22px);width:28px;height:44px;border-radius:var(--radius-md);background:var(--color-akzent)}
.ver .gr svg{position:absolute;left:-9px;top:calc(50% - 10px);width:20px;height:20px;color:var(--color-auf-akzent);z-index:1}
.sch2{position:absolute;inset:auto 12px 12px;display:flex;justify-content:space-between;width:auto!important;height:auto!important;top:auto!important;pointer-events:none}
.sch2 span{padding:4px 10px;border-radius:var(--radius-md);background:var(--color-flaeche);font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500}
.ans{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);background:var(--color-flaeche)}
.sp{grid-area:s;border-left:1px solid var(--color-linie);padding:22px 24px 20px;display:flex;flex-direction:column;gap:18px}
h1{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600}
.sch{height:32px;font-size:var(--text-base)}
.far li{display:grid;grid-template-columns:16px 1fr auto;gap:12px;align-items:center;height:36px}
.gl{font-weight:500;margin-bottom:4px}`,
  inhalt: kopf({ zurueck: 'Start', mitte: schritte(SCHRITTE_N, 2), rechts: `<div style="display:flex">${nurSym('zurueck', 'Widerrufen', 'mittel', 18)}${nurSym('vor', 'Wiederholen', 'mittel', 18, 'disabled')}</div>` }) + `
<div class="vo"><div class="ver" id="ver" role="slider" tabindex="0" aria-label="Vergleich Foto und Linien" aria-valuemin="0" aria-valuemax="100" aria-valuenow="46">
<svg class="nach" viewBox="0 0 170 125" aria-hidden="true">${tinte(s, T.schwarz, .5)}${tinte(r, T.rot, .5)}</svg><img class="vor" src="${bildDaten('haus-flach')}" alt="Foto der Zeichnung" draggable="false"><div class="gr"><svg class="sym" viewBox="0 0 24 24" stroke-width="2"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg></div><div class="sch2"><span>Foto</span><span>Linien</span></div></div>
<div class="u gross ans" role="group" aria-label="Ansicht"><button aria-pressed="true">Vergleichen</button><button aria-pressed="false">Übereinander</button><button aria-pressed="false">Nur Linien</button></div></div>
<div class="sp"><h1>Passen die Linien?</h1>
${schieber('Empfindlichkeit', '62 %', .62, ['nur kräftige', 'auch blasse'])}${schieber('Kleine Flecken weglassen', 'unter 1,2 mm', .3, ['alles behalten', 'aufräumen'])}${schieber('Glätten', '35 %', .35, ['wie gezeichnet', 'ruhig'])}
<div><div class="gl">Stifte</div><ul class="far"><li><span class="tusche" style="--f:${T.schwarz}"></span>Schwarz<span class="leise zahl">${zs.striche} Striche</span></li><li><span class="tusche" style="--f:${T.rot}"></span>Ziegelrot<span class="leise zahl">${zr.striche} Striche</span></li></ul>${schalter('Farben auf Stifte aufteilen', true)}</div>
<div style="margin-top:auto;display:grid;gap:8px"><span class="leise zahl" style="font-size:var(--text-sm)">${zahl((zs.laenge + zr.laenge) / 1000, 1)} m Stiftweg, etwa ${zeit(zs.dauer + zr.dauer + 20)}</span>${knopf('Linien übernehmen', { art: 'haupt', extra: 'gross voll' })}${knopf('Einzelne Striche bearbeiten', { art: 'ohne', extra: 'gross voll' })}</div></div>`,
  skript: `
(function(){var v=document.getElementById('ver');function s(p){p=Math.max(0,Math.min(1,p));v.style.setProperty('--p',p);v.setAttribute('aria-valuenow',Math.round(p*100))}
v.onpointerdown=function(e){v.setPointerCapture(e.pointerId);function z(e){var b=v.getBoundingClientRect();s((e.clientX-b.left)/b.width)}z(e);v.onpointermove=z};v.onpointerup=function(){v.onpointermove=null};
v.onkeydown=function(e){var d={ArrowLeft:-2,ArrowRight:2}[e.key];if(d){s((+v.getAttribute('aria-valuenow')+d)/100);e.preventDefault()}}})();`,
});
