import { seite, ic, tinte, T, setze, huelle, schriftart, nurSym } from '../teile.mjs';
import { ZEILEN } from '../textprobe-text.mjs';
const B = 1084, RH = 109, G = 86, V = 25, X = 8, AKT = 3, WORT = 3; // vierte Zeile, viertes Wort in Arbeit
const wo = ZEILEN[AKT].split(' '), halb = wo.slice(0, WORT).join(' ') + ' ' + wo[WORT].slice(0, 4);
const schreib = (t, i) => setze(t, { ...schriftart, versal: V, x: X, y: G - V, saat: 70 + i });
// Zeile zwei: verschrieben, durchgestrichen, weiter
const FEHL = 'gleich hinter der alden alten Brücke. Wir haben', z2 = schreib(FEHL, 1), qf = huelle(z2.filter(s => s.wort === 3));
const quer = [[[qf.x - 4, qf.y + qf.h * .62], [qf.x + qf.w * .3, qf.y + qf.h * .5], [qf.x + qf.w * .7, qf.y + qf.h * .66], [qf.x + qf.w + 5, qf.y + qf.h * .5]]];
const st = [schreib(ZEILEN[0], 0), z2, schreib(ZEILEN[2], 2), schreib(halb, 3)]; const ende = st[3].at(-1).at(-1);
for (const s of st) if (huelle(s).x + huelle(s).w > B) throw new Error('Zeile zu lang ' + huelle(s).w);
export default () => seite({ einfach: true, titel: 'Textprobe auf dem iPad',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:60px minmax(0,1fr) 64px;overflow:hidden;background:var(--color-tisch);touch-action:none;user-select:none}
.ko,.fu{display:flex;align-items:center;gap:12px;background:var(--color-flaeche);padding:0 16px}.ko{border-bottom:1px solid var(--color-linie)}.fu{border-top:1px solid var(--color-linie)}
.bogen{background:var(--color-papier) var(--korn);display:grid;align-content:center;justify-content:center;color:var(--color-tinte-schwarz)}
.zl{position:relative;height:${RH}px;width:${B}px}.zl svg{position:absolute;inset:0;overflow:visible}.zl p{position:absolute;left:${X}px;top:10px;font-size:17px;line-height:22px;color:#4f5a55;word-spacing:.12em}
.zl.fertig p{color:#6c7671}.zl b{font-weight:600;color:#111;box-shadow:0 2px 0 #00ae42}
.balken{width:200px}`,
  inhalt: `<header class="ko"><button class="k gross nur ohne" aria-label="Pause, später weiter">${ic('x', 20)}</button><div><span class="stark">Textprobe</span> <span class="leise zahl">Seite 1 von 3</span></div>
<div style="margin-left:auto;display:flex;align-items:center;gap:8px" class="leise">${ic('stift', 18)}Stift erkannt, der Handballen zählt nicht</div><span style="width:8px"></span>${nurSym('zurueck', 'Widerrufen', 'gross', 20)}${nurSym('vor', 'Wiederholen', 'gross', 20, 'disabled')}</header>
<main class="bogen">${ZEILEN.map((z, i) => `<div class="zl${i < AKT ? ' fertig' : ''}"><p>${i === AKT ? wo.map((w, k) => k === WORT ? `<b>${w}</b>` : w).join(' ') : z}</p><svg width="${B}" height="${RH}" viewBox="0 0 ${B} ${RH}" aria-hidden="true"><path class="t" d="M0 ${G}.5H${B}" stroke="${i === AKT ? '#7fa5c0' : '#a9c3d6'}" stroke-width="1"/><path class="t" d="M0 ${G - Math.round(V * .62)}.5H${B}" stroke="var(--color-papier-linie)" stroke-dasharray="3 5"/>${st[i] ? tinte(st[i], T.schwarz, 2.2) : ''}${i === 1 ? tinte(quer, T.schwarz, 2.2) : ''}${i === AKT ? `<circle cx="${ende[0].toFixed(1)}" cy="${ende[1].toFixed(1)}" r="5" fill="none" stroke="#00ae42" stroke-width="1.500"/>` : ''}</svg></div>`).join('')}</main>
<footer class="fu"><div class="balken" role="progressbar" aria-valuenow="21" aria-valuemin="0" aria-valuemax="100" aria-label="Fortschritt" style="--p:.21"><i></i></div><span class="leise">etwa 8 Minuten übrig</span><span class="leise" style="margin-left:24px">Schreib, wie du immer schreibst. Verschrieben? Durchstreichen und weiter.</span><span style="margin-left:auto"><button class="k gross rand">Nächste Seite${ic('rechts', 18)}</button></span></footer>`,
});
