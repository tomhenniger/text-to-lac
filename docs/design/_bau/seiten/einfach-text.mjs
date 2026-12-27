import { seite, kopf, modus, ic, tinte, T, setze, pfad, huelle, knopf, schieber, nurSym, schriftart, zeilenbild } from '../teile.mjs';
import { zahlen, ordne, zahl, zeit } from '../striche.mjs';
const TEXT = 'Hallo Frau Brandt,\n\nder Ersatzschlüssel liegt wie besprochen bei Familie Öztürk im zweiten Stock. Die Pflanzen brauchen nur am Samstag Wasser, die Orchidee gar keins.\n\nWir sind am 4. Januar zurück. Vielen Dank fürs Aufpassen!\n\nJonas aus dem Dritten';
const w = 148, h = 210, st = setze(TEXT, { ...schriftart, versal: 4, x: 16, y: 26, breite: 112, zeile: 9.4, saat: 31 }), z = zahlen(ordne(st));
if (huelle(st).x + huelle(st).w > w - 8 || huelle(st).y + huelle(st).h > h - 12) throw new Error('Text passt nicht aufs Blatt');
const schriften = [['Meine Handschrift', 'selbst erfasst', 'EMSFelix', .8], ['Schwungvoll', 'eingebaut', 'EMSAllure', .3], ['Schreibschrift', 'eingebaut', 'HersheyScript1', 0], ['Druckschrift', 'eingebaut', 'EMSTech', .3]];
export default () => seite({ einfach: true,
  titel: 'Einfacher Modus, Text schreiben',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template:"k k" auto "s v" minmax(0,1fr)/var(--mass-spalte-einfach) minmax(0,1fr);overflow:hidden}
.kopf{grid-area:k}
.sp{grid-area:s;border-right:1px solid var(--color-linie);display:flex;flex-direction:column;min-height:0}
.in{flex:1;padding:20px 24px 12px;display:flex;flex-direction:column;gap:18px;min-height:0}
label.stark,.gl{display:block;font-weight:500;margin-bottom:6px}
textarea{width:100%;height:176px;resize:none;border:0;border-radius:var(--radius-md);background:var(--color-feld);box-shadow:inset 0 0 0 1px var(--color-linie-stark);padding:10px 12px;display:block}
textarea:focus{outline:2px solid var(--color-akzent-text);outline-offset:0}
.sw{border-radius:var(--radius-md);border:1px solid var(--color-linie-stark);background:var(--color-feld);overflow:hidden}
.sw button{display:grid;grid-template-columns:18px 1fr auto;gap:12px;align-items:center;width:100%;height:44px;padding:0 14px 0 12px}.sw button+button{border-top:1px solid var(--color-linie)}
.sw button:hover{background:var(--color-schwebe)}.sw button[aria-checked=true]{background:var(--color-akzent-sanft)}
.sw button>svg{height:26px;width:auto;max-width:232px;justify-self:start}
.sw .leise{font-size:var(--text-sm)}
.aus{border-top:1px solid var(--color-linie);padding:16px 24px 20px}
.aus p{display:flex;justify-content:space-between;font-size:var(--text-sm);color:var(--color-leise);margin-bottom:10px}
.vo{grid-area:v;background:var(--color-tisch);position:relative;display:grid;place-items:center}
.vo>svg{height:calc(100% - 128px);width:auto;margin-top:-52px}
.pap{position:absolute;left:20px;bottom:16px;display:flex;gap:8px}
.zo{position:absolute;right:20px;bottom:16px;display:flex;background:var(--color-flaeche);border-radius:var(--radius-md);padding:2px;align-items:center}
.pap .f{background:var(--color-flaeche);height:40px}.zo .k{height:36px;width:36px}.zo span{width:52px;text-align:center}
@media (max-height:860px){textarea{height:120px}}`,
  inhalt: kopf({ zurueck: 'Start', mitte: `<button class="k mittel ohne">Zettel für Frau Brandt${ic('runter', 16)}</button>`, rechts: `<div style="display:flex">${nurSym('zurueck', 'Widerrufen', 'mittel', 18)}${nurSym('vor', 'Wiederholen', 'mittel', 18, 'disabled')}</div>` + modus }) + `
<div class="sp"><div class="in">
<div><label class="stark" for="txt" style="font-weight:500">Dein Text</label><textarea id="txt" spellcheck="false">${TEXT}</textarea></div>
<div><span class="gl" id="sl">Schrift</span><div class="sw" role="radiogroup" aria-labelledby="sl">${schriften.map((s, i) => `<button role="radio" aria-checked="${i === 0}" aria-label="${s[0]}, ${s[1]}"><span class="punkt"></span>${(() => { const st = setze(s[0], { font: s[2], versal: 6, leben: s[3], saat: 7 }), q = huelle(st); return `<svg width="${(q.w * 2.35).toFixed(0)}" viewBox="${q.x.toFixed(1)} -2 ${(q.w + 1).toFixed(1)} 11.500" aria-hidden="true">${tinte(st, 'currentColor', .62)}</svg>`; })()}<span class="leise">${i ? '' : s[1]}</span></button>`).join('')}</div>
<button class="k ohne" style="margin:6px 0 0 -10px;font-size:var(--text-base);height:32px">14 weitere Schriften</button></div>
${schieber('Größe', '4 mm', .32, ['klein', 'groß'])}${schieber('Lebendigkeit', 'wie von Hand', .8, ['gleichmäßig', 'lebhaft'])}
</div><div class="aus"><p class="zahl"><span>Tintenblau, 0,5 mm</span><span>etwa ${zeit(z.dauer)} Zeichenzeit</span></p>${knopf('Für Bambu Suite ausgeben', { art: 'haupt', extra: 'gross voll' })}</div></div>
<div class="vo"><svg class="blatt" viewBox="0 0 ${w} ${h}" role="img" aria-label="Vorschau des Zettels in Handschrift">${tinte(st, T.blau, .5)}</svg>
<div class="pap"><button class="f gross">${ic('blatt', 18)}<span>A5 hoch, blanko</span>${ic('runter', 16)}</button><button class="f gross"><span class="tusche" style="--f:${T.blau}"></span><span>Tintenblau</span>${ic('runter', 16)}</button></div>
<div class="zo">${nurSym('minus', 'Verkleinern', '', 18)}<span class="zahl">${Math.round((900 - 60 - 128) / 210 / 96 * 25.4 * 100)} %</span>${nurSym('plus', 'Vergrößern', '', 18)}${nurSym('einpassen', 'Einpassen', '', 18)}</div></div>`,
});
