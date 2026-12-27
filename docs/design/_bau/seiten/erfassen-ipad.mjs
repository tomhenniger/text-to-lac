import { seite, ic, tinte, T, knopf, nurSym, huelle } from '../teile.mjs';
import { zeichen } from '../vorlagen.mjs';
import { MIN, ALLES, gemischt } from '../leiter.mjs';
// Drei Momente auf einem Übungsblatt: mitten im Minimum, Minimum geschafft, Verbindungen (Detailliert)
const PROBE = 'Liebe Anna,\ndanke für den\nschönen Tag!\nKommst du\nam Freitag?';
const probe = (n, leben, saat) => { const { st, svg } = gemischt(PROBE, n > 31 ? ALLES : new Set(MIN.slice(0, n)), { versal: 5, zeile: 11.4, leben, saat }, .55), q = huelle(st); if (q.x + q.w > 66) throw new Error('Probetext zu breit: ' + (q.x + q.w)); return `<svg class="blatt pr" viewBox="-7 -7 74 66" role="img" aria-label="Probetext: ${PROBE.replace(/\n/g, ' ')}">${svg}</svg>`; };
const kasten = (c, i, akt, W, HO, v, saat) => {
  const G = Math.round(HO * .69), ist = i === akt, da = i < akt; let st = da || ist ? zeichen(c, saat + i * 13, { b: W, g: G, v }) : [];
  if (ist) { const k = Math.ceil(st.length / 2) - 1; st = st.slice(0, k + 1).map((s, j) => j < k ? s : s.slice(0, Math.max(2, Math.ceil(s.length * .62)))); }
  const e = ist ? st.at(-1).at(-1) : null;
  return `<li class="${ist ? 'ist' : ''}" aria-label="${c}, ${ist ? 'wird geschrieben' : da ? 'gespeichert' : 'leer'}"><svg width="${W}" height="${HO}" viewBox="0 0 ${W} ${HO}" aria-hidden="true"><path class="t" d="M9 ${G}.5H${W - 9}" stroke="#a9c3d6"/><path class="t" d="M9 ${G - Math.round(v * .6)}.5H${W - 9}" stroke="var(--color-papier-linie)" stroke-dasharray="3 4"/>${st.length ? tinte(st, T.schwarz, 2.4) : ''}${e ? `<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5" fill="none" stroke="var(--color-akzent)" stroke-width="1.500"/>` : ''}</svg><span class="vz">${c}</span>${i === akt - 1 ? `<button class="weg" aria-label="${c} noch einmal schreiben">${ic('zurueck', 18)}</button>` : ''}</li>`;
};
const gitter = (z, akt, n, W, HO, v, saat) => `<ul class="git" style="grid-template-columns:repeat(${n},${W}px)">${z.map((c, i) => kasten(c, i, akt, W, HO, v, saat)).join('')}</ul>`;
const VB = ['ch', 'sch', 'ei', 'und'].flatMap(c => [c, c, c, c]);
const PH = [
  { k: 'lauf', titel: 'Minimum', stand: [18, 31], blatt: gitter(MIN, 18, 8, 98, 134, 40, 300), p: probe(18, .15, 6), wort: 'Blasses ist noch ergänzt und verschwindet, sobald du es schreibst.',
    s: ['Noch 13 Kästchen, dann reicht es', 'Knapp eine Minute, danach kannst du mit deiner Schrift schreiben.'], knoepfe: '' },
  { k: 'fertig', titel: 'Minimum geschafft', stand: [31, 31], blatt: gitter(MIN, 31, 8, 98, 134, 40, 300), p: probe(31, .15, 6), wort: 'Großbuchstaben, ö und ü sind noch ergänzt, alles andere bist du.',
    s: ['Noch 5 Buchstaben', 'Dann wiederholt sich das e nicht mehr. Etwa 20 Sekunden.'], knoepfe: `${knopf('Weiterschreiben', { extra: 'gross voll' })}` },
  { k: 'detail', titel: 'Verbindungen', stand: [146, 288], blatt: gitter(VB, 6, 4, 196, 146, 44, 200), p: probe(97, .8, 9), wort: 'Das ch in „schönen“ kommt schon von diesem Blatt.',
    s: ['Noch 10 Kästchen auf diesem Blatt', 'Danach sind ch, sch, ei und „und“ aus einem Guss. Etwa eine Minute.'], knoepfe: '' },
];
export default () => seite({ einfach: true,
  titel: 'Übungsblatt auf dem iPad',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:60px minmax(0,1fr) 64px;overflow:hidden;background:var(--color-tisch);user-select:none}
.ko,.fu{display:flex;align-items:center;gap:12px;background:var(--color-flaeche);padding:0 16px}
.ko{border-bottom:1px solid var(--color-linie)}.fu{border-top:1px solid var(--color-linie)}
.ph{display:none}.ph.an{display:contents}
main{display:grid;grid-template-columns:minmax(0,1fr) 348px;min-height:0}
.bogen{background:var(--color-papier) var(--korn);display:grid;place-items:center;color:var(--color-tinte-schwarz);touch-action:none;min-height:0}
.git{display:grid;row-gap:14px}
.git li{position:relative;box-shadow:0 0 0 1px var(--color-papier-linie)}
.git li.ist{box-shadow:0 0 0 2px var(--color-akzent);z-index:1}
.vz{position:absolute;left:8px;top:5px;font-size:var(--text-base);line-height:20px;color:#566067}
.weg{position:absolute;right:0;top:0;width:44px;height:44px;display:grid;place-items:center;color:#4a5358}
.nb{background:var(--color-tisch);border-left:1px solid var(--color-linie);display:flex;flex-direction:column;padding:24px;gap:14px;min-height:0}
.pr{width:100%;height:auto}.nb h2{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;text-wrap:balance}
.nb p{text-wrap:pretty}.sch2{margin-top:10px;display:grid;gap:4px;padding-top:18px;border-top:1px solid var(--color-linie-stark)}.sch2 .k{margin-top:12px;background:var(--color-flaeche)}
.balken{width:168px}
@media (max-width:1000px){main{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.bogen{padding:26px 0}.nb{border-left:0;border-top:1px solid var(--color-linie);display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:start;gap:14px 32px;padding:28px 32px}.nb .pr{grid-row:1/3}.sch2{margin:0;border:0;padding:0}.git li{width:auto}.fu .hin{display:none}.han{display:none!important}.abst{margin-left:auto}}`,
  inhalt: `<header class="ko"><button class="k gross ohne" style="margin-left:-8px">${ic('x', 20)}Später weiter</button><span style="width:1px;height:24px;background:var(--color-linie)"></span>${PH.map(p => `<span class="ph" data-ph="${p.k}"><span class="stark">${p.titel}</span></span>`).join('')}
<div style="margin-left:auto;display:flex;align-items:center;gap:8px" class="leise han">${ic('stift', 18)}Stift erkannt, der Handballen zählt nicht</div><span class="abst"></span>${nurSym('zurueck', 'Widerrufen', 'gross', 20)}${nurSym('vor', 'Wiederholen', 'gross', 20, 'disabled')}</header>
<main><div class="bogen">${PH.map(p => `<div class="ph" data-ph="${p.k}">${p.blatt}</div>`).join('')}</div>
<aside class="nb" aria-label="Probetext und nächster Schritt" aria-live="polite">${PH.map(p => `<div class="ph" data-ph="${p.k}">${p.p}<p class="leise klein">${p.wort}</p><div class="sch2"><h2>${p.s[0]}</h2><p class="leise">${p.s[1]}</p>${p.knoepfe}</div></div>`).join('')}</aside></main>
<footer class="fu">${PH.map(p => `<span class="ph" data-ph="${p.k}"><div class="balken" role="progressbar" aria-valuenow="${p.stand[0]}" aria-valuemin="0" aria-valuemax="${p.stand[1]}" aria-label="Fortschritt" style="--p:${(p.stand[0] / p.stand[1]).toFixed(3)}"><i></i></div><span class="leise zahl">${p.stand[0]} von ${p.stand[1]}</span></span>`).join('')}<span class="leise hin" style="margin-left:20px">Einfach weiterschreiben, gespeichert wird von selbst.</span><span style="margin-left:auto;display:flex;gap:8px">${PH.map(p => `<span class="ph" data-ph="${p.k}">${knopf(p.k === 'fertig' ? 'Fertig, ansehen' : 'Aufhören und ansehen', { art: p.k === 'fertig' ? 'haupt' : 'rand', extra: 'gross' })}</span>`).join('')}</span></footer>`,
  skript: `(function(){var z=document.documentElement.dataset.zustand,k=/fertig/.test(z)?'fertig':/detail/.test(z)?'detail':'lauf';[].forEach.call(document.querySelectorAll('.ph'),function(e){e.classList.toggle('an',e.dataset.ph===k)})})();`,
});
