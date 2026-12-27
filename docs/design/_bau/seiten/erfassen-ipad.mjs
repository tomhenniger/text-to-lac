import { seite, schritte, ic, tinte, T, knopf, verschiebe, nurSym, huelle } from '../teile.mjs';
import { zeichen } from '../vorlagen.mjs';
const reihen = [['e', 'e', 'e', 'e', 'n', 'n', 'n', 'n'], ['r', 'r', 'r', 'r', 's', 's', 's', 's'], ['ch', 'ch', 'ch', 'ch', 'sch', 'sch', 'sch', 'sch'], ['ei', 'ei', 'ei', 'ei', 'und', 'und', 'und', 'und']];
const B = 137, HO = 146, G = 100, V = 46; let i = 0; const aktiv = 18, fertig = 18;
const kasten = c => {
  const n = i++, ist = n === aktiv, da = n < fertig; let st = da || ist ? zeichen(c, 200 + n * 13, { b: B, g: G, v: c.length > 1 ? 38 : V }) : [];
  if (ist) { st = zeichen('ch', 200 + n * 13, { b: B, g: G, v: 38 }); const k = Math.ceil(st.length / 2); st = [...st.slice(0, k), ...st.slice(k).map(s => s.slice(0, Math.ceil(s.length * .55)))]; }
  const e = ist ? st.at(-1).at(-1) : null;
  return `<li class="${ist ? 'ist' : da ? 'da' : ''}" aria-label="${c}, ${ist ? 'wird geschrieben' : da ? 'gespeichert' : 'leer'}"><svg width="${B}" height="${HO}" viewBox="0 0 ${B} ${HO}" aria-hidden="true"><path class="t" d="M10 ${G}.5H${B - 10}" stroke="#a9c3d6" stroke-width="1"/><path class="t" d="M10 ${G - Math.round(V * .6)}.5H${B - 10}" stroke="var(--color-papier-linie)" stroke-dasharray="3 4"/>${st.length ? tinte(st, T.schwarz, 2.6) : ''}${e ? `<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5" fill="none" stroke="var(--color-akzent)" stroke-width="1.500"/>` : ''}</svg><span class="vz">${c}</span>${n === fertig - 1 ? `<button class="weg" aria-label="${c} noch einmal schreiben">${ic('zurueck', 18)}</button>` : ''}</li>`;
};
export default () => seite({ einfach: true,
  titel: 'Übungsblatt auf dem iPad',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:60px minmax(0,1fr) 64px;overflow:hidden;background:var(--color-tisch);touch-action:none;user-select:none}
.ko,.fu{display:flex;align-items:center;gap:12px;background:var(--color-flaeche);padding:0 16px}
.ko{border-bottom:1px solid var(--color-rahmen)}.fu{border-top:1px solid var(--color-rahmen)}
.bogen{background:var(--color-papier);display:grid;align-content:center;justify-content:center;gap:18px;color:var(--color-tinte-schwarz)}
.reihe{display:grid;grid-template-columns:repeat(8,${B}px)}
.reihe li{position:relative;width:${B}px;height:${HO}px;box-shadow:0 0 0 1px var(--color-papier-linie)}
.reihe li.ist{box-shadow:0 0 0 2px var(--color-akzent);z-index:1}
.vz{position:absolute;left:9px;top:6px;font-size:var(--text-base);line-height:20px;color:#566067}
.weg{position:absolute;right:0;top:0;width:44px;height:44px;display:grid;place-items:center;color:#4a5358}
.balken{width:200px}`,
  inhalt: `<header class="ko"><button class="k gross nur ohne" aria-label="Pause, später weiter">${ic('x', 20)}</button><div><span class="stark">Verbindungen und Wörter</span> <span class="leise zahl">Blatt 5 von 9</span></div>
<div style="margin-left:auto;display:flex;align-items:center;gap:8px" class="leise">${ic('stift', 18)}Stift erkannt, der Handballen zählt nicht</div><span style="width:8px"></span>${nurSym('zurueck', 'Widerrufen', 'gross', 20)}${nurSym('vor', 'Wiederholen', 'gross', 20, 'disabled')}</header>
<main class="bogen">${reihen.map(r => `<ul class="reihe">${r.map(kasten).join('')}</ul>`).join('')}</main>
<footer class="fu"><div class="balken" role="progressbar" aria-valuenow="${128 + fertig}" aria-valuemin="0" aria-valuemax="288" aria-label="Fortschritt" style="--p:${((128 + fertig) / 288).toFixed(3)}"><i></i></div><span class="leise zahl">${128 + fertig} von 288 Kästchen</span><span class="leise" style="margin-left:24px">Einfach weiterschreiben, gespeichert wird von selbst.</span><span style="margin-left:auto;display:flex;gap:8px"><button class="k gross rand">${ic('links', 18)}Zurück</button><button class="k gross rand">Blatt überspringen${ic('rechts', 18)}</button></span></footer>`,
});
