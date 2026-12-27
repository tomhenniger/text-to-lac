import { seite, kopf, modus, ic, tinte, T, setze, huelle, verschiebe, knopf, nurSym, schieber, schalter, schriftart, zoomer, einpassen, neun } from '../teile.mjs';
import { zahl, zahlen, ordne, zeit } from '../striche.mjs';
// Zwei Stände: lostippen auf liniertem Papier, Rahmen auf blanker Karte
const W = 210, H = 148, L = Array.from({ length: 11 }, (_, i) => 30 + i * 10.5), R = 24;
const titel = setze('Hefezopf', { ...schriftart, versal: 7, x: R, y: L[0] - 7.6, saat: 4 });
const TX = '500 g Mehl, 80 g Zucker, 1 Würfel Hefe,\n250 ml lauwarme Milch, 1 Ei, 80 g Butter.\nAlles verkneten und eine Stunde an einem\nwarmen Ort gehen las';
const V = 4.6, rez = setze(TX, { ...schriftart, versal: V, x: R, y: L[2] - V - .5, zeile: 10.5, saat: 19 }), q = huelle(rez), letzte = huelle(rez.filter(s => s.zeile === 3));
const cx = letzte.x + letzte.w + 1.6, cy = L[5];
const KW = 148, KH = 105, F = { x: 62, y: 44, w: 72, h: 46 };
const gr = 'Liebe Marta, alles Gute zum Einzug! Brot, Salz und Kuchen kommen am Sonntag mit.';
const ein = einpassen(gr, F.w - 2, F.h - 2, { saat: 9, zf: 2.1 }), eq = ein.h, kt = verschiebe(ein, F.x + 1 - eq.x, F.y + (F.h - eq.h) / 2 - eq.y);
const z1 = zahlen(ordne([...titel, ...rez])), z2 = zahlen(ordne(kt));
const griff = (x, y) => `<rect class="au-g" x="${x - 1.4}" y="${y - 1.4}" width="2.800" height="2.800"/>`;
const haus = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" class="t" stroke="${T.rot}" stroke-width="${.5 / s}"><path d="M2 20.300C10 13 19 5.500 24 2c6 4 14 11 22 18.600M8 16v27.500c10 .6 22 .4 32 0V15.500M19 43.500V28.500c3.500-.4 7-.3 10 0v15M12.500 22.500h6v6h-6zM30.500 22.500h6v6h-6zM33 8V3.500h4.500V12"/></g>`;
export default () => seite({ einfach: true, klasse: 'arbeit', titel: 'Text platzieren',
  stil: `
.st-tipp{display:contents}.st-rahmen{display:none}[data-zustand~=rahmen] .st-tipp{display:none}[data-zustand~=rahmen] .st-rahmen{display:contents}
.papb{position:absolute;left:50%;top:calc(50% - 30px);transform:translate(-50%,-50%);width:min(100% - 112px,(100vh - 60px - 150px)*1.4189);height:auto;overflow:visible}
.papb.kt{width:min(100% - 160px,(100vh - 60px - 210px)*1.4095)}
.cur{stroke:var(--color-tinte-blau);stroke-width:.55;animation:bl 1.1s steps(1) infinite}@keyframes bl{50%{opacity:0}}
.wo{display:grid;grid-template-columns:196px 1fr;gap:20px;align-items:start}.wo p{margin-top:2px}
.trahmen textarea{width:100%;resize:none;border:0;outline:0;background:none;padding:0 14px;display:block;height:110px;scrollbar-width:thin}
.masz{font-size:var(--text-xs);fill:#3d4743;font-size:3.2px}
@media (max-width:1000px){.papb,.papb.kt{width:calc(100% - 64px);max-width:660px}}`,
  inhalt: kopf({ zurueck: 'Start', mitte: `<span class="stark st-tipp">Hefezopf</span><span class="stark st-rahmen">Karte zum Einzug</span>`, rechts: `<div style="display:flex">${nurSym('zurueck', 'Widerrufen', 'mittel', 18)}${nurSym('vor', 'Wiederholen', 'mittel', 18, 'disabled')}</div>` + modus }) + `
<main class="buehne" data-darf>
<div class="st-tipp"><svg class="blatt papb" viewBox="0 0 ${W} ${H}" role="img" aria-label="Liniertes Blatt, der Text sitzt auf den Linien"><path class="ls" stroke-width=".3" d="${L.map(y => `M0 ${y}H${W}`).join('')}"/><path d="M${R - 4} 0V${H}" stroke="#e3b8b0" stroke-width=".3"/>
${tinte(titel, T.blau, .7)}${tinte(rez, T.blau, .5)}<path class="cur" d="M${cx.toFixed(1)} ${(cy - 7.4).toFixed(1)}v8.600"/>
<path class="au" stroke-dasharray="4 4" d="M${R - 2} ${L[1] + 1.6}H${W - 14}V${L[5] + 3.4}H${R - 2}z" opacity=".8"/></svg>
<div class="schweb" style="left:50%;top:20px;transform:translateX(-50%)"><button class="k mittel ohne">Meine Handschrift${ic('runter', 16)}</button><button class="k mittel ohne zahl">${zahl(V, 1)} mm${ic('runter', 16)}</button><button class="k mittel ohne" aria-label="Stift: Blau, Fine Point 0,5"><span class="tusche" style="--f:${T.blau}"></span>${ic('runter', 16)}</button><span style="width:1px;height:22px;background:var(--color-linie)"></span>${nurSym('alLinksT', 'Linksbündig', 'mittel an', 18)}${nurSym('alMitteT', 'Mittig', 'mittel', 18)}${nurSym('alRechtsT', 'Rechtsbündig', 'mittel', 18)}</div></div>
<div class="st-rahmen"><svg class="blatt papb kt" viewBox="0 0 ${KW} ${KH}" role="img" aria-label="Karte mit einem Textrahmen unten rechts">${haus(16, 16, .72)}${tinte(kt, T.blau, .5)}
<rect class="au" x="${F.x}" y="${F.y}" width="${F.w}" height="${F.h}"/>${[0, .5, 1].flatMap(a => [0, .5, 1].map(b => a === .5 && b === .5 ? '' : griff(F.x + F.w * a, F.y + F.h * b))).join('')}
<path class="au" d="M${F.x + F.w} ${F.y + F.h / 2}H${KW}M${F.x + F.w / 2} ${F.y + F.h}V${KH}" style="stroke-width:1"/><g class="masz zahl"><text x="${(F.x + F.w + KW) / 2}" y="${F.y + F.h / 2 - 1.4}" text-anchor="middle">${KW - F.x - F.w}</text><text x="${F.x + F.w / 2 + 1.6}" y="${(F.y + F.h + KH) / 2 + 1.2}">${KH - F.y - F.h}</text></g></svg>
<div class="schweb" style="left:50%;top:20px;transform:translateX(-50%)"><button class="k mittel ohne an">${ic('einpassen', 18)}Einpassen</button><span style="width:1px;height:22px;background:var(--color-linie)"></span><span class="zahl" style="padding:0 14px 0 12px">${zahl(F.w)} × ${zahl(F.h)} mm</span></div></div>
<div class="leiste-unten"><button class="f gross" style="background:var(--color-flaeche)">${ic('blatt', 18)}<span class="st-tipp">A5 quer, liniert</span><span class="st-rahmen">Karte A6 quer</span>${ic('runter', 16)}</button><span class="klein st-tipp" style="margin-right:auto;padding-left:8px">Tipp irgendwohin und schreib los. Ziehen macht einen Rahmen.</span><span class="st-tipp">${zoomer(121)}</span><span class="st-rahmen"><span style="margin-left:auto">${zoomer(159)}</span></span></div></main>
<aside class="spalte"><div class="inn">
<div class="st-tipp"><div><label class="gt" for="t1">Text</label><div class="trahmen"><textarea id="t1" spellcheck="false">${TX}</textarea></div></div>
<div><span class="gt">Platz auf dem Blatt</span><div class="wo">${neun(0, W, H)}<div><span style="font-weight:500">Oben links</span><p class="leise klein">ab der dritten Linie, hinter dem roten Rand</p></div></div></div>
${schieber('Abstand zum Rand', '24 mm', .6, ['knapp', 'viel Luft'])}
<div style="display:grid;gap:12px">${schalter('Auf die Linien setzen', true)}${schalter('An Rand und Mitte einrasten', true)}</div>
<div class="linie-o"><button class="k mittel rand voll">${ic('kamera', 18)}Papier fotografieren</button><p class="leise klein" style="margin-top:8px">Für Papier, auf dem schon etwas steht oder das schief liegt.</p></div></div>
<div class="st-rahmen"><div><label class="gt" for="t2">Text</label><div class="trahmen"><textarea id="t2" spellcheck="false">${gr}</textarea></div></div>
<div><span class="gt">Platz auf dem Blatt</span><div class="wo">${neun(8, KW, KH)}<div><span style="font-weight:500">Unten rechts</span><p class="leise klein">${KW - F.x - F.w} mm zum rechten, ${KH - F.y - F.h} mm zum unteren Rand</p></div></div></div>
<div><div style="display:grid;gap:12px">${schalter('Größe an den Rahmen anpassen', true)}</div><p class="leise klein" style="margin-top:4px">Ergibt ${zahl(ein.versal, 1)} mm hohe Buchstaben in ${ein.zeilen.length} Zeilen. Kleiner als 2,5 mm wird es nie, dann wächst der Rahmen.</p></div>
${schieber('Zeilenabstand', 'normal', .5, ['eng', 'weit'])}</div>
</div><div class="fuss2"><span class="klein leise zahl" style="display:flex;justify-content:space-between"><span>Passt auf das Blatt</span><span class="st-tipp">etwa ${zeit(z1.dauer)}</span><span class="st-rahmen">etwa ${zeit(z2.dauer)}</span></span>${knopf('Für Bambu Suite ausgeben', { art: 'haupt', extra: 'gross voll' })}</div></aside>`,
  skript: `[].forEach.call(document.querySelectorAll('.neun'),function(n){n.onclick=function(e){var b=e.target.closest('button');if(b)[].forEach.call(n.children,function(x){x.setAttribute('aria-checked',x===b)})}});`,
});
