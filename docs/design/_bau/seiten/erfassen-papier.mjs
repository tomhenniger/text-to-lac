import { seite, kopf, schritte, ic, knopf, bildDaten, nurSym } from '../teile.mjs';
import { ECKEN_BOGEN4, abbild } from '../vorlagen.mjs';
import { SCHRITTE } from './erfassen-wahl.mjs';
const m = abbild(210, 297, ECKEN_BOGEN4), M = [[8, 8], [202, 8], [8, 289], [202, 289]].map(m), S = [8, 9, 9, 10];
const f = n => n.toFixed(1);
const winkel = (x, y, r) => `M${f(x - r)} ${f(y - r + 7)}v-7h7M${f(x + r - 7)} ${f(y - r)}h7v7M${f(x + r)} ${f(y + r - 7)}v7h-7M${f(x - r + 7)} ${f(y + r)}h-7v-7`;
const zeile = (bild, titel, text, { an, art, p, akt = '' } = {}) => `<li class="z ${art || ''}${an ? ' an' : ''}"><button class="kl"><span class="bi">${bild ? `<img src="${bildDaten(bild)}" alt="">` : ''}</span><span style="min-width:0"><span class="stark kurz" style="display:block">${titel}</span><span class="tx">${text}</span>${p ? `<span class="balken" style="--p:${p};display:block;margin-top:8px" role="progressbar" aria-valuenow="${p * 100}"><i></i></span>` : ''}</span></button>${akt}</li>`;
export default () => seite({ einfach: true,
  titel: 'Papier einlesen',
  stil: `
body{font-size:var(--text-base);line-height:var(--lh-base);display:grid;grid-template-rows:auto minmax(0,1fr) auto;overflow:hidden}
main{display:grid;grid-template-columns:480px minmax(0,1fr);min-height:0}
.li{padding:24px 24px 0;display:flex;flex-direction:column;gap:20px;border-right:1px solid var(--color-linie);min-height:0}
h1{font-size:var(--text-xl);line-height:var(--lh-xl);font-weight:600}
.ab{display:flex;align-items:center;gap:14px;min-height:72px;padding:0 18px;border:1.5px dashed var(--color-linie-stark);border-radius:var(--radius-lg);color:var(--color-leise)}
.ab b{color:var(--color-schrift);font-weight:600}.ab button{color:var(--color-akzent-text);text-decoration:underline;text-underline-offset:3px}
h2{font-size:var(--text-sm);line-height:var(--lh-sm);font-weight:500;color:var(--color-leise);margin-bottom:4px}
.z{display:flex;align-items:center;margin:0 -12px;border-radius:var(--radius-md)}.z:hover{background:var(--color-schwebe)}.z.an{background:var(--color-gedrueckt)}
.kl{display:grid;grid-template-columns:42px minmax(0,1fr);gap:14px;align-items:center;flex:1;padding:8px 12px;min-width:0}
.bi{width:42px;height:56px;background:var(--color-fuellung);border-radius:var(--radius-sm);overflow:hidden}.bi img{width:100%;height:100%;object-fit:cover;display:block}
.tx{display:block;font-size:var(--text-sm);line-height:var(--lh-sm);color:var(--color-leise)}
.fehl .tx{color:var(--color-fehler);font-weight:600}.fert .bi{width:32px;height:42px}.fert .kl{padding:5px 12px}.wart .bi{opacity:.6}
.z>.sym{margin-right:14px;color:var(--color-akzent-text)}
.re{background:var(--color-tisch);display:grid;grid-template-columns:minmax(0,1fr) 316px;min-height:0}
.fo{position:relative;min-height:0;overflow:hidden}
.fo svg{position:absolute;inset:20px;width:calc(100% - 40px);height:calc(100% - 40px)}
.erk{background:var(--color-flaeche);border-left:1px solid var(--color-linie);padding:24px;display:flex;flex-direction:column;gap:14px}
.erk h3{font-size:var(--text-lg);line-height:var(--lh-lg);font-weight:600;text-wrap:balance}
.erk p{text-wrap:pretty}
.ecken{display:grid;gap:6px}.ecken li{display:flex;align-items:center;gap:8px}.ecken .sym{color:var(--color-akzent-text)}.ecken .nein,.ecken .nein .sym{color:var(--color-fehler)}
footer{display:flex;align-items:center;justify-content:space-between;padding:12px 20px 12px 24px;border-top:1px solid var(--color-linie)}`,
  inhalt: kopf({ mitte: schritte(SCHRITTE, 1), rechts: `<button class="k mittel ohne">${ic('x', 18)}Später weiter</button>` }) + `
<main><div class="li"><h1>Ausgefüllte Blätter einlesen</h1>
<div class="ab">${ic('hochladen', 22)}<span><b>Fotos hier hineinziehen</b> oder <button>auswählen</button><br><span style="font-size:var(--text-sm)">JPG, PNG oder PDF, die Reihenfolge ist egal</span></span></div>
<div><h2>Braucht dich</h2><ul>${zeile('bogen4', 'IMG_2044.jpg', 'Ecke unten rechts fehlt', { an: true, art: 'fehl' })}</ul></div>
<div><h2>Wird gelesen</h2><ul>${zeile('bogen3', 'Umlaute, Ziffern, Satzzeichen', 'Striche werden verfolgt, 52 von 84 Kästchen', { p: .62, akt: nurSym('x', 'Abbrechen', 'mittel', 18) })}${zeile('', 'IMG_2046.jpg', 'Wartet', { art: 'wart' })}</ul></div>
<div><h2>Fertig</h2><ul>${zeile('bogen1', 'Kleinbuchstaben', '104 Kästchen, 3 auffällig', { art: 'fert', akt: ic('haken', 18) })}${zeile('bogen2', 'Großbuchstaben', '104 Kästchen, alles gelesen', { art: 'fert', akt: ic('haken', 18) })}</ul></div></div>
<div class="re"><div class="fo" data-darf><svg viewBox="0 0 660 812" role="img" aria-label="Foto eines Blatts, dessen Ecke unten rechts außerhalb des Bilds liegt"><image href="${bildDaten('bogen4')}" width="600" height="800"/>
<path d="M${[0, 1, 3, 2].map(i => M[i].map(f).join(' ')).join('L')}Z" class="t" stroke="var(--color-akzent)" stroke-width="1.5" stroke-dasharray="2 6" opacity=".9"/>
${[0, 1, 2].map(i => `<path d="${winkel(...M[i], 19)}" class="t" stroke="var(--color-akzent)" stroke-width="3"/>`).join('')}
<circle cx="${f(M[3][0])}" cy="${f(M[3][1])}" r="22" style="fill:var(--color-tisch)" stroke="var(--color-fehler)" stroke-width="3"/><path d="M${f(M[3][0] - 7)} ${f(M[3][1] - 7)}l14 14m0 -14l-14 14" class="t" stroke="var(--color-fehler)" stroke-width="3"/></svg></div>
<div class="erk"><h3>Die Ecke unten rechts ist nicht mit auf dem Foto</h3><p class="leise">Ohne alle vier schwarzen Quadrate lässt sich das Blatt nicht gerade rücken. Fotografiere es noch einmal, mit etwas Tisch ringsum.</p>
<ul class="ecken"><li>${ic('haken', 16)}Oben links</li><li>${ic('haken', 16)}Oben rechts</li><li>${ic('haken', 16)}Unten links</li><li class="nein">${ic('x', 16)}Unten rechts</li></ul>
<div style="display:grid;gap:8px;margin-top:6px">${knopf('Neues Foto wählen', { sym: 'kamera', extra: 'gross' })}${knopf('Blatt weglassen', { art: 'ohne', extra: 'gross' })}</div><p class="leise" style="margin-top:auto;font-size:var(--text-sm);line-height:var(--lh-sm)">Weggelassene Zeichen schreibst du später nach oder erfasst sie am Bildschirm.</p></div></div></main>
<footer><span class="leise zahl">2 von 5 Blättern fertig</span>${knopf('Weiter zum Prüfen', { art: 'haupt', extra: 'gross', aus: true })}</footer>`,
});
