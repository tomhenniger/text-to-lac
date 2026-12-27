// node folgen.mjs [name]  → Bildfolgen der Vorführungen nach ../bilder/folgen und Prüfungen
import fs from 'node:fs'; import os from 'node:os'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || os.homedir() + '/node_modules/playwright-core');
const Z = { werkzeug: [0, 440, 540, 600, 680, 1010, 1600], ebenen: [0, 420, 640, 820, 1120, 1200, 1800], einrasten: [0, 480, 760, 800, 900, 1280, 1700], regler: [0, 420, 700, 1080, 1700, 2060, 2300], modus: [0, 360, 440, 480, 540, 640, 1100], buchstabe: [100, 560, 980, 1300, 1500, 1790, 2300], nachzeichnen: [0, 300, 500, 800, 1200, 1600, 2100], export: [300, 1100, 2000, 2900, 3300, 3900, 4600], gespeichert: [0, 460, 780, 1010, 1160, 1290, 1900] };
const nur = process.argv[2], ordner = fileURLToPath(new URL('../bilder/folgen/', import.meta.url)), tmp = '/tmp/hsw/folgen/'; fs.mkdirSync(ordner, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const b = await chromium.launch(), url = new URL('../bewegung.html', import.meta.url).href; let fehler = 0;
const unter = (a, c) => { try { return +execFileSync('magick', ['compare', '-metric', 'AE', '-fuzz', '2%', a, c, 'null:'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString() || 0; } catch (e) { return +(/[\d.e+]+/.exec(e.stderr.toString()) || [NaN])[0]; } };
for (const [k, zeiten] of Object.entries(Z)) {
  if (nur && nur !== k) continue; const m = [], bilder = {};
  for (const [art, thema] of [['normal', 'hell'], ['ruhig', 'hell'], ['normal', 'dunkel']]) {
    const p = await b.newPage({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 1 }); p.on('pageerror', e => m.push(e.message));
    await p.goto(`${url}#${thema}+standbild${art === 'ruhig' ? '+ruhig' : ''}`); await p.waitForFunction(() => window.bewegung); const el = p.locator(`[data-v=${k}]`); await el.scrollIntoViewIfNeeded();
    const l = bilder[art + thema] = []; for (const t of zeiten) { await p.evaluate(([k, t]) => bewegung.V[k].setz(t), [k, t]); const f = `${tmp}${k}-${art}-${thema}-${t}.png`; await el.screenshot({ path: f }); l.push(f); }
    if (art === 'normal' && thema === 'hell') { // Überschwingen und Tempo
      m.push(...await p.evaluate(k => { const r = [], s = bewegung.V[k]; if (k === 'ebenen') { const g = s.qa('.ebz')[3], y = t => { s.setz(t); return new DOMMatrix(getComputedStyle(g).transform).f; }; let mx = -99; for (let t = 1120; t <= 1540; t += 5) mx = Math.max(mx, y(t)); if (!(mx > -76 && mx < -74)) r.push('Feder schwingt nicht über: ' + mx); if (Math.abs(y(1800) + 76) > .1) r.push('Ebene sitzt nicht'); } return r; }, k));
    }
    await p.close();
  }
  const n = bilder.normalhell; for (let i = 1; i < n.length; i++) if (unter(n[i - 1], n[i]) < 20) m.push(`Bild ${zeiten[i - 1]} und ${zeiten[i]} ms gleich`);
  const e = unter(n.at(-1), bilder.ruhighell.at(-1)); if (e > 30) m.push(`Endbild mit weniger Bewegung weicht ab (${e} Punkte)`);
  for (const t of ['normalhell', 'normaldunkel', 'ruhighell']) execFileSync('magick', ['montage', ...bilder[t], '-tile', '4x', '-geometry', '540x+4+4', '-background', t.includes('dunkel') ? '#111312' : '#fcfcfa', '-strip', '-colors', '128', `PNG8:${t === 'ruhighell' ? tmp : ordner}${k}${t === 'normaldunkel' ? '-dunkel' : t === 'ruhighell' ? '-ruhig' : ''}.png`]);
  console.log(m.length ? '✗' : '✓', k, `${n.length} Bilder, ruhig-Ende ${e}`, ...m.map(x => '\n    ' + x)); fehler += m.length;
}
await b.close(); process.exitCode = fehler ? 1 : 0;
