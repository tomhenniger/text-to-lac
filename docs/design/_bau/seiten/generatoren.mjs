import { seite, kopf, modus, ic, knopf, nurSym, schieber } from '../teile.mjs';
import { generatoren as G, KATALOG, zeichne } from '../muster.mjs';
const gruppen = [...new Set(KATALOG.map(k => k[2]))], AN = 'hoehen';
const maß = g => g === 'Bild und Modell' ? [96, 54] : g === 'Muster' ? [48, 36] : [48, 36];
const feld = ([k, n, g, t]) => { const [w, h] = maß(g); return `<button class="mu" role="radio" aria-checked="${k === AN}" title="${t}"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${zeichne(G[k](w, h))}</svg><span>${n}</span></button>`; };
export default () => seite({
  titel: 'Generatoren', einfach: true, klasse: 'arbeit',
  stil: `
.bogen{position:absolute;inset:28px 32px 0;background:var(--color-papier) var(--korn);box-shadow:var(--shadow-bogen);color:var(--color-tinte-schwarz);padding:22px 28px;overflow:hidden;display:grid;grid-template-rows:1.5fr 1fr 1fr 1fr;gap:0}
.gr{display:grid;grid-template-columns:104px minmax(0,1fr);gap:16px;min-height:0;padding:14px 0 10px}.gr+.gr{border-top:1px solid var(--color-papier-linie)}
.gr h2{font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500;color:#566067;padding-top:4px}
.gr>div{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:14px;min-height:0}
.mu{display:flex;flex-direction:column;align-items:center;min-height:0;min-width:0;border-radius:var(--radius-md);padding:6px 6px 4px;gap:4px;transition:background-color var(--dauer-kurz) var(--ease-ruhig)}
.mu svg{flex:1;min-height:0;width:100%}.mu span{font-size:var(--text-sm);line-height:20px;white-space:nowrap}
.mu:hover{background:rgb(20 40 60/.05)}.mu[aria-checked=true]{box-shadow:inset 0 0 0 1.5px #006b29}.mu[aria-checked=true] span{font-weight:600}
.gros{background:var(--color-papier) var(--korn);box-shadow:var(--shadow-bogen);width:100%;aspect-ratio:4/3}`,
  inhalt: kopf({ zurueck: 'Start', mitte: '<span class="stark">Generatoren</span>', rechts: modus }) + `
<main class="buehne"><div class="bogen" role="radiogroup" aria-label="Generatoren">${gruppen.map(g => `<section class="gr"><h2>${g}</h2><div>${KATALOG.filter(k => k[2] === g).map(feld).join('')}</div></section>`).join('')}</div></main>
<aside class="spalte"><div class="inn"><div><h1>Höhenlinien</h1><p class="leise">Wie auf einer Wanderkarte. Jede Linie ist ein durchgehender Strich.</p></div>
<svg class="gros" viewBox="0 0 80 60" role="img" aria-label="Höhenlinien, größer">${zeichne(G.hoehen(80, 60))}</svg>
${schieber('Berge', 'viele', .56, ['wenige', 'viele'])}${schieber('Linienabstand', '1,8 mm', .4, ['eng', 'weit'])}
<button class="k mittel rand" style="align-self:start">${ic('zufall', 18)}Andere Landschaft</button></div>
<div class="fuss2"><span class="klein leise zahl" style="display:flex;justify-content:space-between"><span>Fine Point 0,3, Schwarz</span><span>Abstand bleibt über 0,6 mm</span></span>${knopf('Auf das Blatt legen', { art: 'haupt', extra: 'gross voll' })}</div></aside>`,
});
