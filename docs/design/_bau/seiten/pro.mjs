import { seite, ic, marke, tinte, T, regler, feld, wahl, schalter, knopf, nurSym, pfad } from '../teile.mjs';
import { abschnitte, E, STIFTE, alle, summe, blatt } from '../dokument.mjs';
import { zahl, zeit } from '../striche.mjs';

const L = 18, f = E.haus.h;
export const WERKZEUGE = [['auswahl', 'Auswahl', 'V'], 0, ['text', 'Text', 'T'], ['stift', 'Stift', 'B'], ['bezier', 'Bézier', 'P'], ['knoten', 'Knoten', 'A'], ['radierer', 'Radierer', 'E'], 0, ['nachzeichnen', 'Nachzeichnen', 'N'], ['formen', 'Formen', 'U'], 0, ['hand', 'Hand', 'H'], ['zoom', 'Zoom', 'Z']];

const flaeche = (prozent, B, HO, kl, [wz, oben, unten] = [44, 76, 26]) => {
const Z = prozent / 100 * 96 / 25.4, W = B - wz - 288 - 2, HH = HO - oben - unten - 3;
const bx = Math.round((W - L - blatt.w * Z) / 2), by = Math.round((HH - L - blatt.h * Z) / 2) + 4, px = mm => +(mm * Z).toFixed(1);
const lineal = (n, senk) => { // Millimeter-Lineal, Null am Blattrand
  const o = senk ? by : bx, len = senk ? HH - L : W - L, a = []; let t = '';
  for (let mm = Math.ceil(-o / Z / 5) * 5; mm * Z + o < len; mm += 5) { const p = +(mm * Z + o).toFixed(1), g = mm % 20 === 0 ? 18 : mm % 10 === 0 ? 7 : 4; a.push(senk ? `M${18 - g} ${p}h${g}` : `M${p} ${18 - g}v${g}`); if (mm % 20 === 0) t += senk ? `<text transform="translate(10 ${p + 3}) rotate(-90)" text-anchor="end">${mm}</text>` : `<text x="${p + 3}" y="10">${mm}</text>`; }
  const von = o + (senk ? f.y : f.x) * Z, wie = (senk ? f.h : f.w) * Z;
  const band = senk ? `<rect x="0" y="${von.toFixed(1)}" width="18" height="${wie.toFixed(1)}"/>` : `<rect y="0" x="${von.toFixed(1)}" height="18" width="${wie.toFixed(1)}"/>`;
  return `<svg class="lineal" width="${senk ? 18 : W - L}" height="${senk ? HH - L : 18}" aria-hidden="true"><g class="band">${band}</g><path d="${a.join('')}"/>${t}</svg>`;
};

return `<div class="ansicht ${kl}" data-darf><div style="position:absolute;left:18px;top:0">${lineal(0, false)}</div><div style="position:absolute;left:0;top:18px">${lineal(0, true)}</div><div class="ecke"></div>
<div class="flaeche"><svg class="blatt" style="left:${bx}px;top:${by}px;width:${px(blatt.w)}px;height:${px(blatt.h)}px" viewBox="0 0 ${blatt.w} ${blatt.h}" role="img" aria-label="Brief mit Zeichnung eines Fachwerkhauses">

${['datum', 'brief', 'haus', 'dach', 'gruss'].map(k => `<use href="#e-${k}" stroke-width="${STIFTE[E[k].stift][2]}"/>`).join('')}</svg>
<svg class="auflage" aria-hidden="true"><g transform="translate(${bx} ${by})">
<path class="hilfslinie" d="M${Math.round(px(22))}.5 -999V1999M-999 ${Math.round(px(E.brief.h.y))}.5H1999"/>
<rect x="${px(f.x)}" y="${px(f.y)}" width="${px(f.w)}" height="${px(f.h)}" fill="none" stroke="var(--color-akzent)" stroke-width="1.5"/>
${[0, .5, 1].flatMap(a => [0, .5, 1].map(b => a === .5 && b === .5 ? '' : `<rect class="griff" x="${(px(f.x + f.w * a) - 4).toFixed(1)}" y="${(px(f.y + f.h * b) - 4).toFixed(1)}" width="8" height="8"/>`)).join('')}
<path d="M${px(f.x + f.w / 2) - 5} ${px(f.y + f.h / 2)}h10m-5 -5v10" stroke="var(--color-akzent)" stroke-width="1.5"/></g></svg></div></div>`; };
const daumen = e => { const h = e.h, s = Math.min(34 / h.w, 24 / h.h), k = .62; return `<svg class="daumen" width="36" height="25" viewBox="${h.x + h.w / 2 - 19 / s} ${h.y + h.h / 2 - 14 / s} ${38 / s} ${28 / s}"><use href="#e-${e.id}" style="stroke-width:${(k / s).toFixed(2)}"/></svg>`; };
for (const [k, e] of Object.entries(E)) e.id = k;
const pf = n => `var(--color-tinte-${STIFTE[n][1]})`;
const ebene = (e, { an, aus, zu, name } = {}) => `<li class="ebene${an ? ' an' : ''}${aus ? ' versteckt' : ''}"${an ? ' aria-current="true"' : ''}>
  <button class="auge" aria-label="${aus ? 'Einblenden' : 'Ausblenden'}">${ic(aus ? 'augeZu' : 'auge', 15)}</button>
  ${e.st ? daumen(e) : `<span class="daumen foto">${ic('bild', 16)}</span>`}
  <span class="kurz">${name || e.name}</span>
  ${e.stift ? `<span class="tusche" style="--f:${pf(e.stift)}" title="${STIFTE[e.stift][0]}"></span>` : '<span class="leise neben">Vorlage</span>'}
  <button class="riegel${zu ? ' zu' : ''}" aria-label="${zu ? 'Entsperren' : 'Sperren'}">${ic(zu ? 'schloss' : 'schlossAuf', 13)}</button></li>`;

const M = {
  Datei: [['Neu …', '⌘N'], ['Öffnen …', '⌘O'], ['Zuletzt benutzt', '', 1], 0, ['Sichern', '⌘S'], ['Kopie sichern …', '⇧⌘S'], 0, ['Bild oder SVG einfügen …', '⇧⌘I'], ['Handschrift erfassen …', ''], ['Schriften verwalten …', ''], 0, ['Exportieren …', '⌘E']],
  Bearbeiten: [['Widerrufen: Haus verschieben', '⌘Z'], ['Wiederholen', '⇧⌘Z', 0, 1], 0, ['Ausschneiden', '⌘X'], ['Kopieren', '⌘C'], ['Einsetzen', '⌘V'], ['Duplizieren', '⌘J'], 0, ['Alles auswählen', '⌘A'], ['Auswahl aufheben', '⌘D']],
  Ebene: [['Neue Ebene', '', 1], ['Duplizieren', '⌘J'], ['Umbenennen …', '⏎'], ['Löschen', '⌫'], 0, ['Nach vorn', '⌘+'], ['Nach hinten', '⌘-'], ['Ausrichten', '', 1], 0, ['Sperren', '⌘L'], ['Ausblenden', '⌘,'], 0, ['Neu nachzeichnen …', ''], ['In Striche umwandeln', '⇧⌘O', 0, 1], ['Nach Farben auf Stifte aufteilen', '']],
  Ansicht: [['Einzoomen', '⌘+'], ['Auszoomen', '⌘-'], ['Blatt einpassen', '⌘0'], ['Tatsächliche Größe', '⌘1'], 0, ['Lineale', '⌘R', 0, 0, 1], ['Hilfslinien', '⌘.', 0, 0, 1], ['Einrasten', '⇧⌘.', 0, 0, 1], ['Zeichenbereich der Maschine', ''], ['Leerfahrten zeigen', ''], 0, ['Bereiche', '', 1], ['Helles Thema', ''], ['Sprache', '', 1]],
  Hilfe: [['Befehl suchen …', '⌘K'], ['Tastenkürzel', '?'], ['Kurze Einführung', ''], 0, ['Stifthalter einrichten', ''], ['Über Handschrift', '']],
};
M.Ebene[5][1] = '⌘]'; M.Ebene[6][1] = '⌘[';
const menue = n => `<div class="menue offen-${n}" role="menu">${M[n].map(z => z === 0 ? '<hr>' : `<button role="menuitem" ${z[3] ? 'disabled' : ''}><span class="h">${z[4] ? ic('haken', 14) : ''}</span>${z[0]}${z[2] ? `<span style="margin-left:auto">${ic('rechts', 14)}</span>` : z[1] ? `<kbd>${z[1]}</kbd>` : ''}</button>`).join('')}</div>`;

const befehle = [['Befehle', [['alLinks', 'Links ausrichten', 'Ebene', ''], ['alMitteH', 'Waagerecht mittig ausrichten', 'Ebene', ''], ['alMitteV', 'Senkrecht mittig ausrichten', 'Ebene', ''], ['blatt', 'Text auf die Linien ausrichten', 'Text', ''], ['gitter', 'Am Raster ausrichten', 'Ansicht', '⇧⌘;']]], ['Einstellungen', [['ausrichten', 'Ausrichtung des Blatts: quer', 'Dokument', '']]]];

export default () => seite({
  titel: 'Pro-Modus', thema: 'dunkel',
  stil: `
body{display:grid;grid-template:"menue menue menue" var(--mass-menueleiste) "opt opt opt" var(--mass-optionsleiste) "wz tisch ber" minmax(0,1fr) "st st st" var(--mass-statusleiste)/var(--mass-werkzeugleiste) minmax(0,1fr) var(--mass-bereiche);overflow:hidden;gap:1px;background:var(--color-rahmen);user-select:none}
body>*{background:var(--color-flaeche)}
.mb{grid-area:menue;display:flex;align-items:center;padding:0 6px 0 14px;position:relative;z-index:6}
.mb>.marke{margin-right:12px}
.mb .m{position:relative}.mb .m>button{height:26px;padding:0 9px;border-radius:var(--radius-md)}.mb .m>button:hover,.mb .m>button[aria-expanded=true]{background:var(--color-gedrueckt)}
.mb .menue{position:absolute;top:30px;left:0;display:none}.m.offen .menue{display:block}
.dok{position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:baseline}
.mb .re{margin-left:auto;display:flex;gap:8px;align-items:center}
.mb .such{width:176px;color:var(--color-leise);height:26px}
.op{grid-area:opt;display:flex;align-items:center;gap:12px;padding:0 12px 0 0}
.op>.wz{display:flex;align-items:center;justify-content:center;width:var(--mass-werkzeugleiste);height:100%;border-right:1px solid var(--color-linie)}
.op>.tr{width:1px;height:20px;background:var(--color-linie)}
.op .g{display:flex;gap:2px;align-items:center}
.op .f{width:92px}
.op .kl{display:flex;align-items:center;gap:8px}
.wl{grid-area:wz;display:flex;flex-direction:column;align-items:center;padding:6px 0;gap:2px}
.wl>button{position:relative;width:32px;height:32px;border-radius:var(--radius-md);display:grid;place-items:center;color:var(--color-schrift)}
.wl>button:hover{background:var(--color-schwebe)}.wl>button[aria-pressed=true]{background:var(--color-akzent);color:var(--color-auf-akzent)}
.wl>button[data-mehr]::after{content:"";position:absolute;right:3px;bottom:3px;border:2.5px solid;border-color:transparent currentColor currentColor transparent;opacity:.7}
.wl>hr{width:24px;height:1px;border:0;background:var(--color-linie);margin:4px 0}
.wl>.aktiv-stift{margin-top:auto;width:32px;height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;border-radius:var(--radius-md)}
.aktiv-stift>i{width:20px;height:20px;border-radius:var(--radius-md);background:var(--color-tinte-schwarz);box-shadow:0 0 0 2px var(--color-papier),0 0 0 3px var(--color-linie-stark)}
.ti{grid-area:tisch;position:relative;background:var(--color-tisch);overflow:hidden}
.lineal{position:absolute;background:var(--color-flaeche)}.lineal path{stroke:var(--color-linie-stark);fill:none;shape-rendering:crispEdges}.lineal text{font-size:11px;fill:var(--color-leise);font-variant-numeric:tabular-nums}.lineal .band{fill:var(--color-akzent-sanft)}
.ecke{position:absolute;left:0;top:0;width:18px;height:18px;background:var(--color-flaeche);border-right:1px solid var(--color-linie);border-bottom:1px solid var(--color-linie)}
.flaeche{position:absolute;left:18px;top:18px;right:0;bottom:0;overflow:hidden}
.flaeche .blatt{position:absolute}.ansicht{position:absolute;inset:0;overflow:hidden}.ansicht.schmal{display:none}
.flaeche .auflage{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.griff{fill:var(--color-papier);stroke:var(--color-akzent);stroke-width:1.5}
.hilfslinie{stroke:var(--color-akzent);stroke-width:1;opacity:.55;shape-rendering:crispEdges}
.be{grid-area:ber;display:flex;flex-direction:column;gap:1px;background:var(--color-rahmen);min-height:0}
.be>section{background:var(--color-flaeche);display:flex;flex-direction:column;min-height:0}
.reiter{display:flex;align-items:center;height:28px;padding:0 4px 0 0;background:var(--color-flaeche);border-bottom:1px solid var(--color-linie);flex:none}
.reiter>button.tab{height:28px;padding:0 12px;color:var(--color-leise);font-weight:500;position:relative}
.reiter>button.tab[aria-selected=true]{color:var(--color-schrift);font-weight:600}
.reiter>button.tab[aria-selected=true]:not(:only-of-type)::after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:2px;background:var(--color-schrift)}
.reiter>button.tab:hover{color:var(--color-schrift)}
.eig{padding:8px 12px 10px;display:grid;gap:6px}
.eig .kopfz{display:flex;gap:8px;align-items:center;min-height:20px}
.eig h3{font-size:var(--text-xs);line-height:var(--lh-xs);font-weight:500;color:var(--color-leise);padding-top:2px}
.zwei{display:grid;grid-template-columns:1fr 1fr 26px;gap:6px}
.eb{flex:1;min-height:0}
.ebenen{flex:1;overflow-y:auto;scrollbar-width:thin;padding:4px 0}
.ebene{display:flex;align-items:center;gap:8px;height:31px;padding:0 8px 0 6px;position:relative}
.ebene:hover{background:var(--color-schwebe)}.ebene.an{background:var(--color-akzent-sanft)}
.ebene>.kurz{flex:1}
.ebene>button{width:22px;height:22px;display:grid;place-items:center;border-radius:3px;color:var(--color-leise)}.ebene>button:hover{color:var(--color-schrift)}
.ebene .riegel{opacity:0}.ebene:hover .riegel,.ebene .riegel.zu,.ebene.an .riegel{opacity:1}
.ebene.versteckt .kurz,.ebene.versteckt .daumen{opacity:.75}
.daumen{width:36px;height:25px;background:var(--color-papier);border-radius:var(--radius-sm);flex:none;box-shadow:0 0 0 1px var(--color-linie-stark)}
.daumen.foto{display:grid;place-items:center;background:var(--color-feld);color:var(--color-leise)}
.neben{font-size:var(--text-xs)}
.fuss{display:flex;align-items:center;gap:2px;height:32px;padding:0 6px;border-top:1px solid var(--color-linie);flex:none}
.stifte{padding:4px 0}
.stifte li{display:grid;grid-template-columns:16px 1fr auto 52px;gap:8px;align-items:center;height:30px;padding:0 12px}
.stifte li:hover{background:var(--color-schwebe)}.stifte .leise{text-align:right}
.verlauf li{display:flex;align-items:center;gap:8px;height:26px;padding:0 12px}.verlauf li.an{background:var(--color-akzent-sanft)}.verlauf li.kommt{color:var(--color-aus)}.verlauf .leise{margin-left:auto}
[data-zustand~=verlauf] .stifte:not(.verlauf),.verlauf{display:none}[data-zustand~=verlauf] .verlauf{display:block}
.sl{grid-area:st;display:flex;align-items:center;padding:0 12px 0 0;font-size:var(--text-xs);color:var(--color-leise);font-variant-numeric:tabular-nums}
.sl>*{padding:0 12px;height:14px;line-height:14px;display:flex;align-items:center;gap:6px;border-left:1px solid var(--color-linie)}.sl>:first-child{border:0;padding-left:8px}
.sl>.re{margin-left:auto;border:0}.sl .sym{color:var(--color-akzent-text)}
.suche{position:fixed;inset:0;z-index:9;background:none;display:none}
[data-zustand~=suche] .suche{display:block}
.suche>div{position:absolute;left:50%;top:132px;width:560px;transform:translateX(-50%);background:var(--color-flaeche-hoch);border-radius:var(--radius-lg);box-shadow:var(--shadow-dialog);overflow:hidden}
.suche .ein{display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;border-bottom:1px solid var(--color-linie)}
.suche input{flex:1;border:0;background:none;outline:0;font-size:var(--text-base)}
.suche h3{font-size:var(--text-xs);line-height:var(--lh-xs);font-weight:500;color:var(--color-leise);padding:10px 14px 4px}
.suche .erg{padding-bottom:6px}.suche .erg button{display:flex;align-items:center;gap:10px;width:calc(100% - 12px);margin:0 6px;height:32px;padding:0 8px;border-radius:var(--radius-md)}
.suche .erg button .leise{margin-left:auto}.suche .erg button kbd{min-width:44px;text-align:right}.suche .erg button.ist-schwebe{background:var(--color-akzent);color:var(--color-auf-akzent)}.suche .erg button.ist-schwebe *{color:inherit}
.suche mark{background:none;color:inherit;font-weight:700}
.suche .un{display:flex;gap:16px;padding:8px 14px;border-top:1px solid var(--color-linie);font-size:var(--text-xs);color:var(--color-leise)}
@media (max-width:1240px){.ansicht.weit,.z85{display:none}.ansicht.schmal{display:block}.eig{overflow-y:auto;scrollbar-width:thin}.be>section:first-child{flex:0 1 304px}.z62{display:inline!important}.dok,.op .weit{display:none}.mb .such{width:150px}}
@media (pointer:coarse){:root{--mass-menueleiste:52px;--mass-optionsleiste:48px;--mass-werkzeugleiste:52px;--mass-statusleiste:44px}
.wl{padding:4px 0}.wl>button{width:44px;height:44px}.wl>hr{margin:3px 0}.mb .m>button,.mb .such,.sl>button{height:44px}.mb .menue{top:48px}.op{gap:8px}.op .g{gap:0}
.reiter,.reiter>button.tab,.fuss{height:44px}.zwei{grid-template-columns:1fr 1fr 44px}.ebene{height:44px;gap:6px;padding:0}.ebene>button{width:44px;height:44px}.ebenen{padding:0}.eb{flex:none}.stifte li,.verlauf li{height:44px}
.be>section:first-child{flex:1 1 0}html:not([data-zustand~=stifte]):not([data-zustand~=verlauf]) .stifte{display:none}html:not([data-zustand~=stifte]):not([data-zustand~=verlauf]) .reiter>button.tab[data-tab]{color:var(--color-leise);font-weight:500}html:not([data-zustand~=stifte]):not([data-zustand~=verlauf]) .reiter>button.tab[data-tab]::after{content:none}}`,
  inhalt: `
<header class="mb"><span class="marke">${marke(19, 1.9)}</span>
<nav style="display:flex" aria-label="Menü">${Object.keys(M).map(n => `<div class="m"><button aria-haspopup="menu" aria-expanded="false">${n}</button>${menue(n)}</div>`).join('')}</nav>
<div class="dok"><span class="stark">Brief an Oma</span><span class="leise neben">gesichert um 14:32</span></div>
<div class="re"><button class="f such" id="suchknopf">${ic('suche', 14)}<span class="links">Befehl suchen</span><kbd style="margin-left:auto">⌘K</kbd></button>
<div class="u" role="group" aria-label="Modus"><button aria-pressed="false">Einfach</button><button aria-pressed="true">Pro</button></div>${knopf('Exportieren', { art: 'haupt' })}</div></header>

<div class="op" role="toolbar" aria-label="Optionen: Auswahl"><span class="wz">${ic('auswahl', 18)}</span>
<div class="kl"><span class="leise">Auswählen</span><div class="u"><button aria-pressed="true">Ebene</button><button aria-pressed="false">Strich</button></div></div><span class="tr"></span>
<div class="g" role="group" aria-label="Am Blatt ausrichten">${[['alLinks', 'Links'], ['alMitteH', 'Waagerecht mittig'], ['alRechts', 'Rechts'], ['alOben', 'Oben'], ['alMitteV', 'Senkrecht mittig'], ['alUnten', 'Unten']].map(([a, b]) => nurSym(a, b + ' ausrichten')).join('')}</div>
<div class="kl weit"><span class="leise">an</span><button class="f" style="width:84px"><span>Blatt</span><span style="margin-left:auto"></span>${ic('runter', 14)}</button></div><span class="tr"></span>
<div class="g">${nurSym('spiegelH', 'Waagerecht spiegeln')}${nurSym('spiegelV', 'Senkrecht spiegeln')}${nurSym('drehen', 'Um 90 Grad drehen')}</div><span class="tr"></span>
<button class="sch" role="switch" aria-checked="true" style="width:auto;gap:8px"><i></i><span>Einrasten</span></button>
<span class="weit" style="display:contents"><button class="sch" role="switch" aria-checked="true" style="width:auto;gap:8px"><i></i><span>Hilfslinien</span></button></span>
<div class="g" style="margin-left:auto">${nurSym('zurueck', 'Widerrufen')}${nurSym('vor', 'Wiederholen', '', 16, 'disabled')}</div></div>

<div class="wl" role="toolbar" aria-orientation="vertical" aria-label="Werkzeuge">${WERKZEUGE.map(w => w ? `<button aria-pressed="${w[0] === 'auswahl'}" aria-label="${w[1]}" title="${w[1]} (${w[2]})" ${['formen', 'stift', 'nachzeichnen'].includes(w[0]) ? 'data-mehr' : ''}>${ic(w[0], 18)}</button>` : '<hr>').join('')}
<div class="aktiv-stift" title="Aktiver Stift: Fine Point 0,3, Schwarz"><i></i><span class="zahl leise" style="font-size:11px;line-height:12px">0,3</span></div></div>

<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(E).map(([k, e]) => `<g id="e-${k}" class="t" stroke="${pf(e.stift)}"><path d="${pfad(e.st)}"/></g>`).join('')}</defs></svg><main class="ti" data-darf aria-label="Zeichenfläche">
${flaeche(85, 1440, 900, 'weit')}${flaeche(62, 1180, 820, 'schmal', [52, 100, 44])}</main>

<aside class="be" aria-label="Bereiche">
<section><div class="reiter" role="tablist"><button class="tab" role="tab" aria-selected="true">Eigenschaften</button><span style="margin-left:auto">${nurSym('mehr', 'Mehr')}</span></div>
<div class="eig"><div class="kopfz">${ic('nachzeichnen', 16)}<span class="stark kurz">Fachwerkhaus</span><span class="leise neben" style="margin-left:auto">aus haus.jpg</span></div>
<div class="zwei">${feld('X', zahl(f.x, 1) + ' mm')}${feld('Y', zahl(f.y, 1) + ' mm')}<span></span>${feld('B', zahl(f.w, 1) + ' mm')}${feld('H', zahl(f.h, 1) + ' mm')}${nurSym('kette', 'Seitenverhältnis halten', 'an')}${feld('Winkel', '0,0°')}${feld('Größe', '97 %')}<span></span></div>
${wahl('Schwarz <span class="leise">0,3 mm</span>', `<span class="tusche" style="--f:${T.schwarz}"></span>`)}
<h3>Nachzeichnung</h3>${regler('Empfindlichkeit', '62 %', .62)}${regler('Entstören', '1,2 mm', .3)}${regler('Glätten', '35 %', .35)}${regler('Lücken schließen', '0,8 mm', .27)}
${schalter('An Kreuzungen durchlaufen', true)}${schalter('Foto darunter zeigen', false)}</div></section>
<section class="eb"><div class="reiter" role="tablist"><button class="tab" role="tab" aria-selected="true">Ebenen</button><span class="leise neben" style="margin-left:auto;padding-right:8px">6</span></div>
<ul class="ebenen" aria-label="Ebenen">${ebene(E.gruss)}${ebene(E.dach)}${ebene(E.haus, { an: true })}${ebene(E.brief)}${ebene(E.datum, { zu: true })}${ebene({ name: 'haus.jpg' }, { aus: true, zu: true })}</ul>
<div class="fuss">${nurSym('plus', 'Neue Ebene')}${nurSym('ordner', 'Gruppieren')}${nurSym('kopie', 'Duplizieren')}<span style="margin-left:auto">${nurSym('papierkorb', 'Löschen')}</span></div></section>
<section><div class="reiter" role="tablist"><button class="tab" role="tab" aria-selected="true" data-tab="stifte">Stifte</button><button class="tab" role="tab" aria-selected="false" data-tab="verlauf">Verlauf</button></div>
<ul class="stifte" style="min-height:98px">${[1, 2, 3].map(n => `<li><span class="tusche" style="--f:${pf(n)}"></span><span>${STIFTE[n][0]} <span class="leise zahl">${zahl(STIFTE[n][2], 1)} mm</span></span><span class="leise zahl">${zahl(alle[n - 1].laenge / 1000, 1)} m</span><span class="leise zahl">${zeit(abschnitte[n - 1][1] - abschnitte[n - 1][0])}</span></li>`).join('')}</ul>
<ul class="stifte verlauf" style="min-height:98px"><li>Nachgezeichnet: haus.jpg <span class="leise zahl">14:21</span></li><li>Dachziegel auf Rot <span class="leise zahl">14:26</span></li><li class="an">Haus verschoben <span class="leise zahl">14:32</span></li></ul></section>
</aside>

<footer class="sl"><button style="border:0;width:62px;white-space:nowrap" title="Zoom"><span class="z85">85 %</span><span class="z62" style="display:none">62 %</span>${ic('runter', 12).replace('class="sym"', 'class="sym" style="color:inherit"')}</button><span>A4 quer, 297 × 210 mm</span><span>X ${zahl(214.3, 1)}&ensp;Y ${zahl(96, 1)} mm</span><span>${zahl(summe.striche)} Striche</span><span>${zahl(summe.laenge / 1000, 1)} m Stiftweg</span><span>etwa ${zeit(summe.dauer)}</span><span class="re">${ic('haken', 14)}Alles im Zeichenbereich</span><span>A2L</span></footer>

<div class="suche" role="dialog" aria-label="Befehl suchen"><div><div class="ein">${ic('suche', 18)}<input value="ausr" aria-label="Befehl suchen"><kbd>esc</kbd></div>
<div class="erg">${befehle.map(([g, l], gi) => `<h3>${g}</h3>${l.map((b, i) => `<button class="${gi + i === 0 ? 'ist-schwebe' : ''}">${ic(b[0], 16)}<span>${b[1].replace(/ausr/i, '<mark>$&</mark>')}</span><span class="leise neben">${b[2]}</span>${b[3] ? `<kbd>${b[3]}</kbd>` : ''}</button>`).join('')}`).join('')}</div>
<div class="un"><span>↑↓ wählen</span><span>⏎ ausführen</span><span style="margin-left:auto">6 Treffer</span></div></div></div>`,
  skript: `
(function(){var q=function(s){return[].slice.call(document.querySelectorAll(s))},ms=q('.m');
function auf(m){ms.forEach(function(x){var o=x===m;x.classList.toggle('offen',o);x.firstElementChild.setAttribute('aria-expanded',o)})}
ms.forEach(function(m){m.firstElementChild.onclick=function(e){e.stopPropagation();auf(m.classList.contains('offen')?null:m)};m.onmouseenter=function(){if(q('.m.offen').length)auf(m)}});
document.addEventListener('click',function(){auf(null)});
var w=document.documentElement,hat=function(z){return(' '+w.dataset.zustand+' ').indexOf(' '+z+' ')>=0},setz=function(z,an){var l=w.dataset.zustand.split(' ').filter(function(x){return x&&x!==z});if(an)l.push(z);w.dataset.zustand=l.join(' ');if(z==='suche'&&an)q('.suche input')[0].focus()};
document.getElementById('suchknopf').onclick=function(){setz('suche',true)};
q('.suche')[0].onclick=function(e){if(e.target===this)setz('suche',false)};
addEventListener('keydown',function(e){if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();setz('suche',!hat('suche'))}if(e.key==='Escape'){setz('suche',false);auf(null)}});
q('[data-tab]').forEach(function(b){b.onclick=function(){var n=b.dataset.tab,o=hat(n);setz('stifte',n==='stifte'&&!o);setz('verlauf',n==='verlauf'&&!(o&&matchMedia('(pointer:coarse)').matches));tabs()}});
function tabs(){q('[data-tab]').forEach(function(b){b.setAttribute('aria-selected',(b.dataset.tab==='verlauf')===hat('verlauf'))})}tabs();
q('.wl>button').forEach(function(b){b.onclick=function(){q('.wl>button').forEach(function(x){x.setAttribute('aria-pressed',x===b)})}});
if(hat('menue'))auf(ms[2]);if(hat('menue')){var b=q('.offen-Ebene>button')[10];b.classList.add('ist-schwebe')}
})();`,
});
