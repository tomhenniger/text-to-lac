import { seite, kopf, modus, ic, tinte, T, setze, pfad, huelle, verschiebe, H, schriftart, nurSym, bildDaten } from '../teile.mjs';
import { E, blatt, STIFTE } from '../dokument.mjs';
import { zeichen } from '../vorlagen.mjs';
const W = 560, HO = 172; // Papierstreifen, Einheit = px / 4
const streifen = (inhalt, label) => `<svg class="streifen" viewBox="0 0 140 43" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">${inhalt}</svg>`;
const t1 = setze('Alles Gute zum Geburtstag,\nlieber Onkel Karl!', { ...schriftart, versal: 6, x: 9, y: 9, zeile: 15, saat: 12 });
const h = verschiebe(H.haus, 74, 5, .36), d = verschiebe(H.dach, 74, 5, .36), b = verschiebe(H.baum, 74, 5, .36);
const kasten = [...'abcdefg'].map((c, i) => { const x = 3 + i * 19.4; return `<path d="M${x} 6h17.500v31h-17.500zM${x + 1.5} 27h14.500" class="t" stroke="var(--color-papier-linie)" stroke-width=".35"/>` + (i < 5 ? tinte(verschiebe(zeichen(c, 40 + i, { b: 17.5, g: 21, v: 12 }), x, 6), T.blau, .6) : ''); }).join('');
const aufgaben = [
  ['Text schreiben', 'Tippen, Schrift wählen, ausgeben. Geht auch mit deiner eigenen Handschrift.', streifen(tinte(t1, T.blau, .6), 'Alles Gute zum Geburtstag, lieber Onkel Karl!')],
  ['Zeichnung nachzeichnen', 'Foto oder Scan hineinziehen. Daraus werden Linien, die der Stift nachfährt.', streifen(`<image href="${bildDaten('haus')}" x="0" y="0" width="57.8" height="43.3"/>` + tinte(h, T.schwarz, .32) + tinte(d, T.rot, .34) + tinte(b, T.schwarz, .32), 'Links das Foto einer Zeichnung, rechts die nachgezeichneten Linien')],
  ['Handschrift erfassen', 'Einmal das Alphabet schreiben, auf dem Tablet oder auf Papier. Dauert etwa 5 Minuten.', streifen(kasten, 'Übungskästchen mit den Buchstaben a bis g')],
];
const karte = setze('Danke!', { ...schriftart, versal: 17, x: 22, y: 40, saat: 5 }), liste = setze('Milch\nHaferflocken\nKaffee\nÄpfel\nZwiebeln', { ...schriftart, versal: 9, x: 12, y: 14, zeile: 26, saat: 8 });
const mini = (w, hh, inhalt) => `<svg class="blatt" height="${w > hh ? 56 : 76}" viewBox="0 0 ${w} ${hh}">${inhalt}</svg>`;
const zuletzt = [
  ['Brief an Oma', 'heute, 14:32', mini(blatt.w, blatt.h, Object.values(E).map(e => tinte(e.st, `var(--color-tinte-${STIFTE[e.stift][1]})`, 1)).join(''))],
  ['Dankeskarte', '19. Dezember', mini(148, 105, tinte(karte, T.schwarz, 1.4))],
  ['Einkaufszettel', '12. Dezember', mini(105, 148, tinte(liste, T.blau, 1.2))],
];
export default () => seite({ einfach: true,
  titel: 'Einfacher Modus, Start',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:flex;flex-direction:column;min-height:100%}
main{flex:1;display:grid;grid-template-columns:minmax(0,1fr) 288px;column-gap:72px;grid-template-rows:auto 1fr;width:min(1240px,100% - 96px);margin:0 auto;padding-top:56px}
h1{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600;grid-column:1/-1;margin-bottom:24px}
.auf li+li{border-top:1px solid var(--color-linie)}
.auf button{display:grid;grid-template-columns:minmax(0,1fr) 484px 24px;gap:32px;align-items:center;width:100%;padding:24px 0;position:relative}
.auf button::before{content:"";position:absolute;inset:4px -16px;border-radius:var(--radius-lg);transition:background-color var(--dauer-kurz) var(--ease-ruhig)}
.auf button:hover::before{background:var(--color-schwebe)}.auf button>*{position:relative}
.auf h2{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;margin-bottom:6px}
.auf p{color:var(--color-leise);max-width:34ch;text-wrap:pretty}
.streifen{width:484px;height:150px;background:var(--color-papier);box-shadow:var(--shadow-blatt)}
.auf .sym{color:var(--color-leise);transition:transform var(--dauer-mittel) var(--ease-ruhig)}.auf button:hover .sym{color:var(--color-schrift);transform:translateX(4px)}
aside{padding-top:20px}
aside h2{font-size:var(--text-base);line-height:var(--lh-base);font-weight:600;margin-bottom:8px}
.zul button{display:grid;grid-template-columns:84px 1fr;gap:16px;align-items:center;width:100%;padding:10px 0;min-height:96px}
.zul button>span:first-child{display:grid;place-items:center;height:80px}
.zul button:hover .stark{text-decoration:underline;text-underline-offset:3px}
.zul .leise{display:block;font-size:var(--text-sm);line-height:var(--lh-sm)}
aside .k{margin-left:-14px;margin-top:8px}
@media (max-width:1100px){main{grid-template-columns:1fr;padding-top:32px}.auf button{grid-template-columns:minmax(0,1fr) 320px 24px}.streifen{width:320px;height:99px}aside{display:none}}`,
  inhalt: kopf({ rechts: modus + nurSym('hilfe', 'Hilfe', 'mittel', 18) }) + `
<main><h1>Was möchtest du aufs Papier bringen?</h1>
<ul class="auf">${aufgaben.map(a => `<li><button><span><h2>${a[0]}</h2><p>${a[1]}</p></span>${a[2]}${ic('rechts', 22)}</button></li>`).join('')}</ul>
<aside><h2>Weiterarbeiten</h2><ul class="zul">${zuletzt.map(z => `<li><button><span>${z[2]}</span><span><span class="stark">${z[0]}</span><span class="leise">${z[1]}</span></span></button></li>`).join('')}</ul><button class="k mittel ohne">${ic('ordner', 18)}Datei öffnen</button></aside></main>`,
});
