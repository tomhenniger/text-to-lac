import { seite, kopf, schritte, ic, tinte, T, knopf, verschiebe, setze, schriftart, nurSym } from '../teile.mjs';
import { vorlage, zeichen } from '../vorlagen.mjs';
export const SCHRITTE = ['Auswählen', 'Schreiben', 'Prüfen'];
const V = vorlage({ saat: 9 });
const blattEinfach = `<svg class="blatt pap" viewBox="0 0 210 297" role="img" aria-label="Vorlage Einfach: eine A4-Seite, halb ausgefüllt"><path d="${V.hilfe}" class="t" stroke="var(--color-papier-linie)" stroke-width=".4"/>${V.marken.map(([x, y]) => `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="var(--color-tinte-schwarz)"/>`).join('')}<g fill="#6f7a80" font-size="3.6">${V.text.map(([c, x, y]) => `<text x="${x}" y="${y}">${c.replace('&', '&amp;')}</text>`).join('')}</g><g fill="var(--color-tinte-schwarz)" font-size="5"><text x="18" y="15" font-weight="600" font-size="6.5">Meine Handschrift, einfach</text><text x="18" y="22" fill="#4f585c">Schreib in jedes Kästchen das kleine Zeichen links oben. Blauer oder schwarzer Stift.</text></g>${tinte(V.tinte, T.blau, .55)}</svg>`;
const kaest = (z, w) => { const b = 26, hh = 34; return `<svg class="kaest" width="${w}" viewBox="0 0 ${z.length * b} ${hh}" aria-hidden="true">${z.map((c, i) => `<path d="M${i * b + 1} 1h${b - 2}v${hh - 2}h${2 - b}z" class="t" style="fill:var(--color-papier)" stroke="var(--color-papier-linie)"/>` + tinte(verschiebe(zeichen(c, 60 + i * 7, { b, g: 23, v: c.length > 1 ? 9 : 13 }), i * b, 0), T.blau, .9)).join('')}</svg>`; };
const o = (an, titel, dauer, text, bild) => `<button role="radio" aria-checked="${an}" class="wahl"><span><span class="ti2"><span class="stark">${titel}</span><span class="leise">${dauer}</span></span><span class="leise tx">${text}</span>${bild || ''}</span></button>`;
export default () => seite({ einfach: true,
  titel: 'Handschrift erfassen, Umfang und Weg',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:auto minmax(0,1fr) auto;height:100%}
main{display:grid;grid-template-columns:minmax(0,1fr) 520px;min-height:0}
.li{padding:40px 64px 24px max(48px,calc((100vw - 1240px)/2));overflow:hidden}
h1{font-size:32px;line-height:40px;font-weight:600;letter-spacing:-.01em;margin-bottom:28px;text-wrap:balance}
fieldset{border:0;margin:0 0 24px;padding:0;min-width:0}legend{font-weight:500;color:var(--color-leise);margin-bottom:6px;padding:0}
.gr{margin:0 -18px;gap:4px!important}.wahl{padding:14px 18px}.wahl .stark{font-size:var(--text-lg);line-height:var(--lh-lg)}.zwei{grid-template-columns:1fr 1fr}.dz{display:grid!important;grid-template-columns:16px 1fr;gap:14px;align-items:start!important;padding:14px 18px;margin:2px -18px 0;width:calc(100% + 36px);border-radius:var(--radius-md)}.dz:hover{background:var(--color-schwebe)}.dz .kasten{margin-top:3px}
.wahl>span:last-child{display:block;min-width:0}.ti2{display:flex;justify-content:space-between;gap:16px}.tx{display:block;margin-top:2px;max-width:62ch;text-wrap:pretty}
.kaest{margin-top:12px}
.re{background:var(--color-tisch);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;min-height:0;border-left:1px solid var(--color-linie)}
.pap{height:min(600px,100% - 90px);width:auto}
.re p{max-width:44ch;text-align:center;color:var(--color-schrift)}
footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 20px 12px max(48px,calc((100vw - 1240px)/2));border-top:1px solid var(--color-linie)}`,
  inhalt: kopf({ mitte: schritte(SCHRITTE, 0), rechts: `<button class="k mittel ohne">${ic('x', 18)}Abbrechen</button>` }) + `
<main><div class="li"><h1>Wie willst du deine Handschrift erfassen?</h1>
<fieldset role="radiogroup"><legend>Umfang</legend><div class="gr ausw">
${o(true, 'Einfach', 'etwa 5 Minuten', 'Jedes Zeichen einmal, häufige Buchstaben zweimal. Reicht für Zettel und Karten.', kaest(['a', 'a', 'b', 'e', 'e', 'n', 'n', 'ß'], 280))}
${o(false, 'Detailliert', '20 bis 30 Minuten', 'Mehrere Formen je Buchstabe, dazu häufige Verbindungen und drei Sätze. Danach stimmen auch Neigung und Abstände.', kaest(['a', 'a', 'a', 'sch', 'ch', 'ei', 'und', 'die'], 280))}</div>
<button class="dz" role="checkbox" aria-checked="true"><span class="kasten">${ic('haken', 12, 3)}</span><span><span class="ti2"><span style="font-weight:500">Danach eine Textprobe</span><span class="leise">etwa 10 Minuten</span></span><span class="leise tx">Du schreibst einen Text im Fluss ab. Daraus kommen echte Verbindungen und Abstände.</span></span></button></fieldset>
<fieldset role="radiogroup" style="margin-bottom:0"><legend>Womit</legend><div class="gr ausw zwei">
${o(false, 'Auf dem Bildschirm', '', 'iPad mit Stift, Tablet oder Maus. Jedes Kästchen speichert sich von selbst.')}
${o(true, 'Auf Papier', '', 'Vorlage drucken, ausfüllen, fotografieren, Bilder hier hineinziehen.')}</div></fieldset></div>
<div class="re">${blattEinfach}<p class="zahl">Eine A4-Seite mit ${V.text.length} Kästchen</p></div></main>
<footer><span class="leise">Du kannst jederzeit aufhören und später weitermachen. Aus Einfach wird auf Wunsch Detailliert.</span>${knopf('Vorlage drucken', { art: 'haupt', extra: 'gross', sym: 'druck' })}</footer>`,
});
