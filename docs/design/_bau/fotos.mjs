// node fotos.mjs [filter]  → Bildschirmfotos nach ../bilder und Prüfungen je Bild
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || os.homedir() + '/node_modules/playwright-core');
const D = [1440, 900], P = [1180, 820], TE = [390, 844], HK = [820, 1180];
export const LISTE = [
  ['pro-dunkel', 'pro', 'dunkel', D], ['pro-hell', 'pro', 'hell', D], ['pro-dunkel-suche', 'pro', 'dunkel+suche', D], ['pro-hell-menue', 'pro', 'hell+menue+verlauf', D], ['pro-ipad', 'pro', 'dunkel', P], ['pro-stift', 'pro', 'dunkel+stift', D], ['pro-stift-hell', 'pro', 'hell+stift', D], ['pro-pipette', 'pro', 'dunkel+pipette', D], ['pro-text', 'pro', 'hell+text', D],
  ['touch-start', 'einfach-start', 'hell', P, { nur: 1 }], ['touch-text', 'einfach-text', 'hell', P, { nur: 1 }], ['touch-ergebnis', 'nachzeichnen-ergebnis', 'dunkel', P, { nur: 1 }], ['touch-export', 'export', 'dunkel', P, { nur: 1 }],
  ['einfach-start', 'einfach-start', 'hell', D], ['einfach-start-dunkel', 'einfach-start', 'dunkel', D],
  ['einfach-text', 'einfach-text', 'hell', D], ['einfach-text-dunkel', 'einfach-text', 'dunkel', D], ['text-stifte', 'einfach-text', 'hell+stifte', D], ['text-stifte-dunkel', 'einfach-text', 'dunkel+stifte+art-buchstabe', D], ['text-stifte-telefon', 'einfach-text', 'hell+stifte+art-wort', TE, { ganz: true }],
  ['erfassen-wahl', 'erfassen-wahl', 'hell', D], ['erfassen-wahl-dunkel', 'erfassen-wahl', 'dunkel', D], ['erfassen-papier-dunkel', 'erfassen-papier', 'dunkel', D], ['erfassen-ipad', 'erfassen-ipad', 'hell', P], ['erfassen-ipad-dunkel', 'erfassen-ipad', 'dunkel', P],
  ['erfassen-papier', 'erfassen-papier', 'hell', D], ['erfassen-pruefen', 'erfassen-pruefen', 'hell', D], ['erfassen-pruefen-dunkel', 'erfassen-pruefen', 'dunkel', D],
  ['nachzeichnen-ecken', 'nachzeichnen-ecken', 'dunkel', D], ['nachzeichnen-ergebnis', 'nachzeichnen-ergebnis', 'dunkel', D], ['nachzeichnen-ergebnis-hell', 'nachzeichnen-ergebnis', 'hell', D],
  ['export-simulation', 'export', 'dunkel', D], ['export-simulation-hell', 'export', 'hell', D], ['export-gesperrt', 'export', 'dunkel+gesperrt', D], ['export-gesperrt-hell', 'export', 'hell+gesperrt', D],
  ['startseite-1', 'startseite', 'hell+halt35', D], ['startseite-2', 'startseite', 'hell+halt100', D], ['startseite-dunkel', 'startseite', 'dunkel+halt70', D], ['startseite-ganz', 'startseite', 'hell+halt100', D, { ganz: true }], ['startseite-ruhig', 'startseite', 'hell', D, { ruhig: true }],
  ...['startseite', 'einfach-start', 'einfach-text', 'erfassen-papier'].flatMap(s => [['telefon', TE], ['ipadhoch', HK]].flatMap(([g, m]) => ['hell', 'dunkel'].map(t => [`${s}-${g}${t === 'hell' ? '' : '-dunkel'}`, s, t + (s === 'startseite' ? '+halt100' : ''), m, { ganz: true }]))),
  ['platzieren', 'platzieren', 'hell', D], ['platzieren-dunkel', 'platzieren', 'dunkel', D], ['rahmen', 'platzieren', 'hell+rahmen', D], ['rahmen-dunkel', 'platzieren', 'dunkel+rahmen', D],
  ...['brief', 'umschlag', 'postkarte', 'klappkarte', 'etikett'].map((a, i) => ['anlass-' + a, 'anlass', (i % 2 ? 'dunkel' : 'hell') + '+a-' + a, D]), ['anlass-brief-dunkel', 'anlass', 'dunkel+a-brief', D],
  ['platte', 'platte', 'hell', D], ['platte-dunkel', 'platte', 'dunkel', D], ['platte-ecken', 'platte', 'dunkel+ecken', D], ['platte-ecken-hell', 'platte', 'hell+ecken', D], ['platte-unsicher', 'platte', 'hell+unsicher', D], ['platte-unsicher-dunkel', 'platte', 'dunkel+unsicher', D], ['einmessen', 'einmessen', 'hell', D], ['einmessen-dunkel', 'einmessen', 'dunkel', D],
  ['textprobe-ipad', 'textprobe-ipad', 'hell', P], ['textprobe-ipad-dunkel', 'textprobe-ipad', 'dunkel', P], ['textprobe-pruefen', 'textprobe-pruefen', 'hell', D], ['textprobe-pruefen-dunkel', 'textprobe-pruefen', 'dunkel', D], ['textprobe-geklaert', 'textprobe-pruefen', 'hell+geklaert', D],
  ['bewegung', 'bewegung', 'hell+standbild', D, { ganz: true }], ['bewegung-dunkel', 'bewegung', 'dunkel+standbild', D, { ganz: true }],
  ['generatoren', 'generatoren', 'hell', D], ['generatoren-dunkel', 'generatoren', 'dunkel', D], ['generator-3d', 'generator-3d', 'hell', D], ['generator-3d-dunkel', 'generator-3d', 'dunkel+stil-kreuz', D], ['ansichtenblatt', 'generator-3d', 'hell+blatt', D], ['ansichtenblatt-dunkel', 'generator-3d', 'dunkel+blatt', D], ['drehfolge', 'generator-3d', 'hell+folge', D],
  ...['einfach', 'detail', 'probe', 'brauch'].map((s, i) => ['wahl-' + s, 'erfassen-wahl', (i % 2 ? 'dunkel' : 'hell') + '+s-' + s, D]), ['erfassen-wahl-telefon', 'erfassen-wahl', 'hell', TE, { ganz: true }], ['erfassen-wahl-ipadhoch', 'erfassen-wahl', 'hell', HK, { ganz: true }],
  ['ipad-fertig', 'erfassen-ipad', 'hell+fertig', P], ['ipad-fertig-dunkel', 'erfassen-ipad', 'dunkel+fertig', P], ['ipad-verbindungen', 'erfassen-ipad', 'hell+detail', P], ['erfassen-ipad-hoch', 'erfassen-ipad', 'hell', HK],
  ['pruefen-minimum', 'erfassen-pruefen', 'hell+minimum', D], ['pruefen-minimum-dunkel', 'erfassen-pruefen', 'dunkel+minimum', D],
  ...['hell', 'dunkel'].flatMap(t => [['', ''], ['-auswertung', '+auswertung'], ['-raten', '+raten+geraten']].map(([n, z]) => ['pruefblatt' + n + (t === 'hell' ? '' : '-dunkel'), 'pruefblatt', t + z, D])), ['pruefblatt-raten-telefon', 'pruefblatt', 'hell+raten', TE, { ganz: true }], ['pruefblatt-auswertung-ipadhoch', 'pruefblatt', 'hell+auswertung', HK, { ganz: true }],
  ['pruefblatt-blatt', 'pruefblatt-blatt', 'hell', [900, 1240], { fein: true }],
  ['papiervorlage', 'papiervorlage', 'hell', [900, 1240], { fein: true }], ['papiervorlage-ausgefuellt', 'papiervorlage', 'dunkel+voll', [900, 1240], { fein: true }],
  ...[['pro', '', D], ['pro', 'suche', D], ['pro', 'menue', D], ['pro', 'stift', D], ['pro', 'text', D], ['pro', 'pipette', D], ['pro', 'verlauf', D], ['pro', '', P, 'ipad'], ['einfach-start', '', D], ['einfach-text', '', D], ['einfach-text', 'stifte', D], ['startseite', 'halt70', D], ['startseite', 'halt100', D, 'ganz'],
    ...['einfach-start', 'einfach-text', 'startseite'].flatMap(s => [[s, s === 'startseite' ? 'halt100' : '', TE, 'telefon'], [s, s === 'startseite' ? 'halt100' : '', HK, 'ipadhoch']]), ['einfach-text', 'stifte', TE, 'telefon']]
    .flatMap(([s, z, m, g]) => ['hell', 'dunkel'].map(t => [['en', s, z.replace(/halt\d+/, ''), g, t === 'hell' ? '' : t].filter(Boolean).join('-'), s + '-en', t + (z ? '+' + z : ''), m, { ganz: g === 'ganz' || (!!g && s.startsWith('einfach')) }])),
  ['index', 'index', 'hell', D, { ganz: true, nur: 1 }], ['index-dunkel', 'index', 'dunkel', D, { nur: 1 }],
  ['bausteine-dunkel', 'bausteine', 'dunkel', [1440, 980]], ['bausteine-hell', 'bausteine', 'hell', [1440, 980]],
];
const filter = process.argv[2], roh = process.argv.includes('--roh');
const b = await chromium.launch(); let schlecht = 0;
for (const [name, datei, hash, [w, h], o = {}] of LISTE) {
  if (filter && filter !== '--roh' && !new RegExp(filter).test(name)) continue;
  const url = new URL(`../${datei}.html`, import.meta.url); if (!fs.existsSync(url)) continue;
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: o.ruhig ? 'reduce' : 'no-preference', hasTouch: w < 1200 && !o.fein }), p = await c.newPage();
  const m = []; p.on('console', e => e.type() === 'error' && m.push('Konsole: ' + e.text())); p.on('pageerror', e => m.push('Fehler: ' + e.message)); p.on('request', r => /^https?:/.test(r.url()) && m.push('Netz: ' + r.url()));
  await p.goto(url.href + '#' + hash); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(o.ruhig ? 600 : 250);
  if (o.ganz) { const hh = await p.evaluate(() => document.documentElement.scrollHeight); if (hh > h) await p.setViewportSize({ width: w, height: hh }); await p.waitForTimeout(80); }
  if (w < 1200 && !o.fein) m.push(...await p.evaluate(() => [...document.querySelectorAll('button,a[href],input,select,.f,.r,[role=slider]')].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.f>*')).map(e => [e, e.getBoundingClientRect()]).filter(([, q]) => q.width && (q.width < 43.5 || q.height < 43.5)).map(([e, q]) => `Ziel ${Math.round(q.width)}×${Math.round(q.height)}: ${e.className || e.tagName} ${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24)}`)));
  m.push(...await p.evaluate(({ ganz }) => {
    const r = [], de = document.documentElement, name = e => e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '') + ' „' + (e.textContent || '').trim().slice(0, 32) + '“';
    for (const e of document.querySelectorAll('textarea')) { const c = getComputedStyle(e), n = (e.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)) / parseFloat(c.lineHeight); if (e.clientHeight && (Math.abs(n - Math.round(n)) > .03 || (e.scrollHeight > e.clientHeight + 1 && parseFloat(c.paddingBottom) > 3))) r.push('Textfeld schneidet die Zeile: ' + n.toFixed(2)); }
    if (document.body.innerText.trim() && !document.fonts.check('13px "Source Sans 3"')) r.push('Schrift nicht geladen');
    if (de.scrollWidth > innerWidth) r.push('Seite scrollt waagerecht ' + de.scrollWidth); if (!ganz && de.dataset.lang !== 'ja' && de.scrollHeight > innerHeight && !document.body.dataset.scrollt) r.push('Seite scrollt senkrecht ' + de.scrollHeight);
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('svg') || e.closest('.nur-vorlesen')) continue; const q = e.getBoundingClientRect(); if (!q.width || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const cs = getComputedStyle(e), text = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim());
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && cs.display !== 'inline' && !e.dataset.darf && !e.closest('[data-darf]') && (text || cs.overflowX === 'hidden')) r.push('Überlauf ' + (e.scrollWidth - e.clientWidth) + 'px: ' + name(e));
      if (e.scrollHeight > e.clientHeight + 1 && cs.overflowY === 'hidden' && !e.dataset.darf && !e.closest('[data-darf]')) r.push('Abgeschnitten ' + (e.scrollHeight - e.clientHeight) + 'px: ' + name(e));
      if (text && (q.right > innerWidth + 1 || q.left < -1)) r.push('Außerhalb: ' + name(e));
      if (text) { // tatsächlicher Kontrast gegen die nächste deckende Fläche
        let k = e, bg; while (k && !bg) { const s = getComputedStyle(k).backgroundColor, a = s.match(/[\d.]+/g).map(Number); if (a.length < 4 || a[3] > .99) bg = a; k = k.parentElement; }
        const l = a => { const v = a.slice(0, 3).map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, fg = cs.color.match(/[\d.]+/g).map(Number);
        if (bg) { const [x, y] = [l(fg), l(bg)].sort((a, b) => b - a), kk = (x + .05) / (y + .05); if (kk < 4.5 && !e.closest(':disabled,.kommt,.ist-aus,[data-bild]')) r.push('Kontrast ' + kk.toFixed(2) + ': ' + name(e)); }
        if (parseFloat(cs.fontSize) < 11) r.push('Zu klein ' + cs.fontSize + ': ' + name(e));
      }
    } return [...new Set(r)];
  }, o));
  const ziel = fileURLToPath(new URL(`../bilder/${name}.png`, import.meta.url)), tmp = `/tmp/hsw/${name}.png`;
  await p.screenshot({ path: tmp, fullPage: !!o.ganz }); await c.close();
  if (!roh && !o.nur) execFileSync('magick', [tmp, '-resize', '100%', '-strip', '-dither', 'None', '-colors', '256', '-define', 'png:compression-level=9', 'PNG8:' + ziel]);
  console.log(m.length ? '✗' : '✓', name, ...m.slice(0, 14).map(x => '\n    ' + x)); schlecht += m.length;
}
await b.close(); process.exitCode = schlecht ? 1 : 0;
