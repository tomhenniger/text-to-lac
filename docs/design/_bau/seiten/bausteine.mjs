import { seite, ic, knopf, nurSym, regler, schieber, feld, wahl, schalter, T } from '../teile.mjs';
const Z = ['Ruhe', 'Zeiger darüber', 'Gedrückt', 'Fokus', 'Deaktiviert'], K = ['', 'ist-schwebe', 'ist-gedrueckt', 'ist-fokus'];
const reihe = (n, l) => `<tr><th scope="row">${n}</th>${l.map(x => `<td>${x}</td>`).join('')}</tr>`;
const kn = (t, art, sym) => [...K.map(k => knopf(t, { art, extra: k, sym })), knopf(t, { art, aus: true, sym })];
export default () => seite({
  titel: 'Bausteine und Zustände', thema: 'dunkel',
  stil: `
html,body{height:auto}body{padding:28px 32px 36px}h1{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600;margin-bottom:16px}h2{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;margin-bottom:10px}
.punkt{display:block}.s{width:100%}.g{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:40px}
table{border-collapse:collapse;width:100%;table-layout:fixed}th{font-weight:500;text-align:left;color:var(--color-leise);width:122px}thead th{font-size:var(--text-xs);width:auto}thead th:first-child{width:122px}td,th{padding:5px 14px 5px 0;height:38px;vertical-align:middle}tbody tr{border-top:1px solid var(--color-linie)}
.wz{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:var(--radius-md)}.wz.a{background:var(--color-akzent);color:var(--color-auf-akzent)}
.eb{display:flex;align-items:center;gap:8px;height:31px;padding:0 8px;width:100%}.eb.ist-schwebe{background:var(--color-schwebe)}.eb.an{background:var(--color-akzent-sanft)}.eb.zieht{background:var(--color-flaeche-hoch);box-shadow:var(--shadow-menue);transform:translate(6px,2px)}
.ziel{height:2px;background:var(--color-akzent);width:100%}
.ber{background:var(--color-flaeche);box-shadow:0 0 0 1px var(--color-rahmen);margin-bottom:16px}.ber>h3{font-size:var(--text-sm);font-weight:600;padding:5px 12px;border-bottom:1px solid var(--color-linie)}.ber>div{padding:14px 12px;display:grid;gap:10px;justify-items:start}
.ger{height:25px;width:100%;display:flex;gap:8px;align-items:center}.ger i{height:10px;border-radius:var(--radius-sm);background:var(--color-fuellung);flex:1}.ger i:first-child{height:25px;flex:0 0 36px}
.farb{display:grid;grid-template-columns:repeat(11,1fr);gap:8px;margin-top:6px}.farb i{display:block;height:28px;border-radius:var(--radius-sm);box-shadow:inset 0 0 0 1px var(--color-linie-stark)}.farb span{font-size:11px;line-height:14px;color:var(--color-leise);display:block;margin-top:3px;overflow-wrap:anywhere}`,
  inhalt: `<h1>Bausteine und Zustände</h1><div class="g"><div><table><thead><tr><th></th>${Z.map(z => `<th scope="col">${z}</th>`).join('')}</tr></thead><tbody>
${reihe('Hauptknopf', kn('Exportieren', 'haupt'))}${reihe('Nebenknopf', kn('Neu erkennen', 'rand', 'nachzeichnen'))}${reihe('Ohne Rand', kn('Abbrechen', 'ohne'))}
${reihe('Symbolknopf', [...K.map(k => nurSym('alLinks', 'Links ausrichten', k)), nurSym('alLinks', 'Links ausrichten', '', 16, 'disabled')])}
${reihe('Werkzeug', ['<span class="wz">' + ic('stift', 18) + '</span>', '<span class="wz" style="background:var(--color-schwebe)">' + ic('stift', 18) + '</span>', '<span class="wz a">' + ic('stift', 18) + '</span>', '<span class="wz a ist-fokus">' + ic('stift', 18) + '</span>', '<span class="wz ist-aus" style="color:var(--color-aus)">' + ic('stift', 18) + '</span>'])}
${reihe('Feld', [feld('X', '146,7 mm'), feld('X', '146,7 mm', 'ist-schwebe'), feld('X', '146,7 mm', 'ist-aktiv'), feld('X', '146,7 mm', 'ist-aktiv ist-fokus'), feld('X', '146,7 mm', 'ist-aus')])}
${reihe('Feld mit Fehler', [feld('B', '412 mm', 'ist-fehler'), '<span style="color:var(--color-fehler)">Höchstens 300 mm</span>', '', '', ''])}
${reihe('Reglerfeld', [regler('Glätten', '35 %', .35), regler('Glätten', '35 %', .35, 'ist-schwebe'), regler('Glätten', '48 %', .48, 'ist-zieht'), regler('Glätten', '35 %', .35, 'ist-fokus'), regler('Glätten', '35 %', .35, 'ist-aus')])}
${reihe('Auswahlliste', [wahl('Blatt'), wahl('Blatt', '', 'ist-schwebe'), wahl('Blatt', '', 'ist-aktiv'), wahl('Blatt', '', 'ist-aktiv ist-fokus'), wahl('Blatt', '', 'ist-aus')])}
${reihe('Schalter', [schalter('An', true), schalter('Aus', false), '', schalter('An', true).replace('class="sch"', 'class="sch ist-fokus"'), schalter('Aus', false, true)])}
${reihe('Umschalter', ['<div class="u"><button aria-pressed="true">Ebene</button><button aria-pressed="false">Strich</button></div>', '', '', '', ''])}
${reihe('Auswahlpunkt', ['<span class="punkt"></span>', '<span class="punkt an"></span>', '', '<span class="punkt an ist-fokus" style="display:block"></span>', ''])}
${reihe('Ebenenzeile', ['', 'ist-schwebe', 'an', 'zieht', ''].map((k, i) => i === 4 ? '<div class="ziel" title="Einfügestelle"></div>' : `<div class="eb ${k}">${ic('auge', 15)}<span class="kurz">Brief</span></div>`)).replace('<th scope="row">Ebenenzeile', '<th scope="row">Ebenenzeile<br><span style="font-size:12px;font-weight:400">4: zieht, 5: Einfügestelle</span>')}
</tbody></table>
<h2 style="margin-top:22px">Farben</h2><div class="farb">${['tisch', 'rahmen', 'flaeche', 'flaeche-hoch', 'feld', 'fuellung', 'linie', 'linie-stark', 'schwebe', 'gedrueckt', 'schrift', 'leise', 'aus', 'akzent', 'akzent-text', 'akzent-sanft', 'auf-akzent', 'warnung', 'fehler', 'fehler-sanft', 'papier', 'tinte-blau'].map(f => `<div><i style="background:var(--color-${f})"></i><span>${f}</span></div>`).join('')}</div></div>
<div><div class="ber"><h3>Ebenen: leer</h3><div><p class="leise">Noch nichts auf dem Blatt. Tipp einen Text oder zieh ein Bild hinein.</p>${knopf('Text hinzufügen', { sym: 'text' })}</div></div>
<div class="ber"><h3>Ebenen: lädt</h3><div aria-busy="true"><span class="ger"><i></i><i></i></span><span class="ger"><i></i><i style="flex:.6"></i></span></div></div>
<div class="ber"><h3>Nachzeichnen: läuft</h3><div><p>Striche werden verfolgt <span class="leise zahl">62 %</span></p><div class="balken voll" style="--p:.62"><i></i></div>${knopf('Abbrechen', { art: 'rand' })}</div></div>
<div class="ber"><h3>Nachzeichnen: Fehler</h3><div><div class="hinweis">${ic('fehler', 18)}<div><span class="stark">Keine Linien gefunden</span><p>Das Foto ist zu dunkel. Versuch es bei Tageslicht oder stell die Empfindlichkeit höher.</p></div></div></div></div>
<div class="ber"><h3>Schieberegler im einfachen Modus</h3><div style="display:block">${schieber('Größe', '4 mm', .32, ['klein', 'groß'])}</div></div>
<div class="ber"><h3>Menü</h3><div style="padding:12px"><div class="menue"><button><span class="h"></span>Duplizieren<kbd>⌘J</kbd></button><button class="ist-schwebe"><span class="h"></span>Nach vorn<kbd>⌘]</kbd></button><hr><button><span class="h">${ic('haken', 14)}</span>Lineale<kbd>⌘R</kbd></button><button disabled><span class="h"></span>Wiederholen<kbd>⇧⌘Z</kbd></button></div></div></div></div></div>`,
  skript: `document.body.dataset.scrollt='1';`,
});
