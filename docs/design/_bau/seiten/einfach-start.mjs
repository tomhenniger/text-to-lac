import { seite, kopf, modus, ic, tinte, T, setze, H, verschiebe, huelle, schriftart, nurSym, bildDaten, tr } from '../teile.mjs';
import { E, blatt, STIFTE } from '../dokument.mjs';
import { zeichen } from '../vorlagen.mjs';
import { glaette } from '../striche.mjs';
import { generatoren as G, zeichne } from '../muster.mjs';
// Drei Bögen auf dem Tisch. Einheit mm, gezeigt etwa in Originalgröße.
const gruss = glaette(setze(tr('Alles Gute zum\nGeburtstag,\nlieber Onkel Karl!', 'Happy\nBirthday,\ndear Uncle Karl!'), { font: 'EMSAllure', leben: .35, versal: 11.5, x: 15, y: 19, zeile: 26, saat: 12 }));
const gq = huelle(gruss);
const haus = [verschiebe([...H.haus, ...H.baum], 80, 8, .43), verschiebe(H.dach, 80, 8, .43)];
const kasten = [...'abcdefghij'].map((c, i) => { const x = 6 + i % 5 * 26.6, y = 5 + Math.floor(i / 5) * 25; return `<path d="M${x} ${y}h24.600v22h-24.600zM${x + 2} ${y + 15.500}h20.600" class="t" stroke="var(--color-papier-linie)" stroke-width=".4"/>` + (i < 7 ? tinte(verschiebe(zeichen(c, 40 + i, { b: 24.6, g: 15.5, v: 9.5 }), x, y), T.blau, .6) : ''); }).join('');
const auf = (k, t, p, svg) => `<button class="auf ${k}"><span class="pap">${svg}</span><span class="tx"><span><strong>${t}</strong><span>${p}</span></span>${ic('pfeilR', 20)}</span></button>`;
const mini = (w, hh, inhalt) => `<svg class="papier" style="height:${w > hh ? 58 : 76}px" viewBox="0 0 ${w} ${hh}">${inhalt}</svg>`;
const karte = setze(tr('Danke!', 'Thanks!'), { ...schriftart, versal: tr(17, 15), x: tr(22, 16), y: 40, saat: 5 }), liste = setze(tr('Milch\nHaferflocken\nKaffee\nÄpfel\nZwiebeln', 'Milk\nOatmeal\nCoffee\nApples\nOnions'), { ...schriftart, versal: 9, x: 12, y: 14, zeile: 26, saat: 8 });
const zuletzt = [
  [tr('Brief an Oma', 'Letter to Grandma'), tr('heute, 14:32', 'today, 2:32 PM'), mini(blatt.w, blatt.h, Object.values(E).map(e => tinte(e.st, `var(--color-tinte-${STIFTE[e.stift][1]})`, 1)).join(''))],
  [tr('Dankeskarte', 'Thank-you card'), tr('19. Dezember', 'December 19'), mini(148, 105, tinte(karte, T.schwarz, 1.4))],
  [tr('Einkaufszettel', 'Shopping list'), tr('12. Dezember', 'December 12'), mini(105, 148, tinte(liste, T.blau, 1.2))],
];
export default () => seite({
  titel: tr('Einfacher Modus, Start', 'Simple mode, start'), einfach: true,
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:flex;flex-direction:column;min-height:100%;background:var(--color-tisch)}
main{flex:1;display:grid;grid-template-rows:auto minmax(0,1fr) auto;width:min(1280px,100% - 96px);margin:0 auto;padding:40px 0 28px}
h1{font-size:32px;line-height:40px;font-weight:600;letter-spacing:-.01em;margin-bottom:26px;text-wrap:balance}
.ti{display:grid;grid-template-columns:minmax(0,1.36fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:26px 36px;min-height:0}
.auf{display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;min-width:0;text-align:left}.auf.gr{grid-row:1/3}
.pap{display:block;position:relative;min-height:0;background:var(--color-papier) var(--korn);box-shadow:var(--shadow-bogen);overflow:hidden;transition:transform var(--dauer-mittel) var(--ease-ruhig)}
.pap svg{position:absolute;inset:0;width:100%;height:100%}
.auf:hover .pap{transform:translateY(-4px)}.auf:active .pap{transform:translateY(-1px)}
.tx{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:14px 2px 0}.tx strong{display:block;font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600}.tx span span{color:var(--color-leise);text-wrap:pretty;display:block}
.gr .tx strong{font-size:var(--text-xl);line-height:var(--lh-xl);margin-bottom:2px}
.tx .sym{margin-bottom:1px;color:var(--color-leise);transition:transform var(--dauer-mittel) var(--ease-ruhig)}.auf:hover .sym{color:var(--color-schrift);transform:translateX(4px)}
.zul{display:grid;grid-template-columns:repeat(3,auto) 1fr;gap:12px 40px;align-items:center;margin-top:28px;padding-top:18px;border-top:1px solid var(--color-linie-stark)}
.zul h2{grid-column:1/-1;font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500;color:var(--color-leise);display:none}
.zul .do{display:flex;align-items:center;gap:16px;height:76px}.zul .do:hover .stark{text-decoration:underline;text-underline-offset:3px}.zul .do .leise{display:block}
.zul .papier{width:auto;box-shadow:var(--shadow-blatt)}.zul .mehr{justify-self:end;display:flex;gap:4px;margin-right:-14px}
@media (max-width:1000px) and (min-width:641px){main{width:calc(100% - 64px);padding-top:32px}.ti{grid-template-columns:1fr 1fr;grid-template-rows:minmax(0,1fr) auto}.auf.gr{grid-column:1/3;grid-row:auto}.auf:not(.gr) .pap{aspect-ratio:148/58}.zul{grid-template-columns:repeat(3,auto);gap:12px 24px;justify-content:space-between}.zul .mehr{grid-column:1/-1;justify-self:start;margin-left:-14px}}
@media (max-width:640px){main{display:block;width:calc(100% - 40px);padding:24px 0 32px}h1{font-size:26px;line-height:32px;margin-bottom:20px}.ti{display:grid;grid-template-columns:1fr;grid-template-rows:none;gap:28px}.auf.gr{grid-row:auto}.pap{aspect-ratio:148/58}.gr .pap{aspect-ratio:1.55}.gr .tx strong{font-size:var(--text-lg);line-height:var(--lh-lg)}
.zul{grid-template-columns:1fr;gap:4px;margin-top:32px}.zul h2{display:block}.zul .do>span:first-child{width:86px;display:grid;place-items:center;flex:none}.zul .mehr{justify-self:start;margin-left:-14px;flex-wrap:wrap}}`,
  inhalt: kopf({ rechts: nurSym('hilfe', tr('Hilfe', 'Help'), 'mittel', 18) + modus }) + `
<main><h1>${tr('Was möchtest du aufs Papier bringen?', 'What would you like to put on paper?')}</h1>
<div class="ti">
${auf('gr', tr('Text schreiben', 'Write text'), tr('Tippen, Schrift wählen, ausgeben. Auch in deiner eigenen Handschrift.', 'Type, pick a style, export. Your own handwriting works too.'), `<svg viewBox="${gq.x - 14} ${gq.y - 13} ${gq.w + 28} ${gq.h + 26}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${tr('Alles Gute zum Geburtstag, lieber Onkel Karl!', 'Happy Birthday, dear Uncle Karl!')}">${tinte(gruss, T.blau, .75)}</svg>`)}
${auf('', tr('Zeichnung nachzeichnen', 'Trace a drawing'), tr('Aus einem Foto werden Linien, die der Stift nachfährt.', 'A photo becomes lines the pen can follow.'), `<svg viewBox="0 0 148 58" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${tr('Links das Foto einer Zeichnung, rechts die Linien daraus', 'Photo of a drawing on the left, the traced lines on the right')}"><image href="${bildDaten('haus')}" x="-1" y="0" width="77.500" height="58"/>${tinte(haus[0], T.schwarz, .32)}${tinte(haus[1], T.rot, .36)}</svg>`)}
${auf('', tr('Handschrift erfassen', 'Capture your handwriting'), tr('Zwei Minuten schreiben, danach schreibt der Stift wie du.', 'Write for two minutes, then the pen writes like you.'), `<svg viewBox="0 0 142 58" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${tr('Übungskästchen mit den Buchstaben a bis g', 'Practice boxes with the letters a to g')}">${kasten}</svg>`)}</div>
<section class="zul" aria-label="${tr('Weiterarbeiten', 'Recent')}"><h2>${tr('Weiterarbeiten', 'Recent')}</h2>${zuletzt.map(z => `<button class="do"><span>${z[2]}</span><span><span class="stark">${z[0]}</span><span class="leise">${z[1]}</span></span></button>`).join('')}
<div class="mehr"><button class="k mittel ohne">${ic('kacheln', 18)}${tr('Generatoren', 'Generators')}</button><button class="k mittel ohne">${ic('ordner', 18)}${tr('Datei öffnen', 'Open file')}</button></div></section></main>`,
});
