// Die Leiter beim Erfassen: welche Zeichen auf welcher Stufe, was ergänzt wird, die Papiervorlage.
import { FONTS, setze, verschiebe, huelle, tinte, T } from './teile.mjs';
import { zeichen } from './vorlagen.mjs';
export const MIN = [...'abcdefghijklmnopqrstuvwxyzß.,!?'];
export const REST = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜäöü0123456789:;-–\'"()/&+=%@€', ...'adeinrstu'];
if (MIN.length !== 31 || REST.length !== 66) throw new Error(`Leiter stimmt nicht: ${MIN.length} und ${REST.length}`);
const X = 1.62, GROSS = [...'COSUVWXZ'], AUS = { ä: 'a', ö: 'o', ü: 'u', ':': '.', ';': ',', ...Object.fromEntries(GROSS.map(c => [c, c.toLowerCase()])) };
export const HILFE = 'EMSNixishItalic';
/** eigen, abgeleitet oder fremd (aus der ähnlichsten eingebauten Schrift) */
export const herkunft = (c, hat) => hat.has(c) ? 'eigen' : AUS[c] && hat.has(AUS[c]) ? 'abgeleitet' : 'fremd';
export const woraus = c => AUS[c];
/** Schrift aus dem, was schon geschrieben ist; der Rest ist ergänzt */
export function fassung(hat) {
  const name = 'Fassung' + [...hat].join(''); if (FONTS[name]) return name;
  const e = FONTS.EMSFelix.glyphs, f = FONTS[HILFE].glyphs, g = {};
  for (const c in e) { const h = herkunft(c, hat); g[c] = h === 'eigen' || c === ' ' ? e[c] : h === 'fremd' ? f[c] : GROSS.includes(c) ? { adv: e[AUS[c]].adv * X, strokes: e[AUS[c]].strokes.map(s => s.map(([x, y]) => [x * X, y * X])) } : e[c]; }
  FONTS[name] = { ...FONTS.EMSFelix, glyphs: g }; return name;
}
/** Text in der jetzigen Fassung: Eigenes blau, Ergänztes blass */
export const gemischt = (text, hat, o, b = .5) => { const st = setze(text, { ...o, font: fassung(hat) }), eig = st.filter(s => herkunft(s.zeichen, hat) === 'eigen'), erg = st.filter(s => herkunft(s.zeichen, hat) !== 'eigen'); return { st, svg: tinte(erg, 'var(--color-ergaenzt)', b) + tinte(eig, o.farbe || T.blau, b) }; };
export const ALLES = new Set([...MIN, ...REST]);
// Papiervorlage A4: 11 Spalten, drei Reihen Minimum, Trennlinie, sechs Reihen Rest
const X0 = 14.8, Y0 = 36, LUECKE = 17;
const esc = c => c.replace('&', '&amp;');
export function vorlagenblatt({ voll = 0, klasse = 'pap', liste, blass = false, titel = 'Meine Handschrift' } = {}) {
  const Z = liste || [...MIN, ...REST], N = Z.length < 25 ? 6 : 11, B = 180.4 / N, H = N === 6 ? 36 : 23.2, hilfe = [], txt = [], st = [];
  Z.forEach((c, i) => {
    const min = liste || i < 31, k = min ? i : i - 31, x = X0 + k % N * B, y = Y0 + Math.floor(k / N) * H + (min ? 0 : 3 * H + LUECKE), g = H * .67, v = N === 6 ? 13 : c.length > 2 ? 5 : c.length > 1 ? 6.6 : 8.4;
    hilfe.push([`M${x.toFixed(2)} ${y.toFixed(2)}h${B}v${H}h${-B}zM${(x + 1.5).toFixed(2)} ${(y + g).toFixed(2)}h${B - 3}M${(x + 1.5).toFixed(2)} ${(y + g - v * .6).toFixed(2)}h${B - 3}`, min]);
    txt.push(`<text x="${(x + 1.3).toFixed(1)}" y="${(y + 3.8).toFixed(1)}"${blass && !min ? ' opacity=".45"' : ''}>${esc(c)}</text>`);
    if (i < voll) st.push(...verschiebe(zeichen(c, 9 + i * 17, { b: B, g, v }), x, y));
  });
  const d = m => hilfe.filter(h => !!h[1] === m).map(h => h[0]).join(''), ty = Y0 + 3 * H + LUECKE / 2;
  return `<svg class="blatt ${klasse}" viewBox="0 0 210 297" role="img" aria-label="Papiervorlage, eine A4-Seite mit ${Z.length} Kästchen">
<path d="${d(true)}" class="t" stroke="#a9c3d6" stroke-width=".35"/><path d="${d(false)}" class="t" stroke="#a9c3d6" stroke-width=".35"${blass ? ' opacity=".45"' : ''}/>
${[[8, 8], [202, 8], [8, 289], [202, 289]].map(([x, y]) => `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" fill="var(--color-tinte-schwarz)"/>`).join('')}<g fill="#5f6b71" font-size="3.4">${txt.join('')}</g>
<g fill="var(--color-tinte-schwarz)"><text x="${X0}" y="18" font-weight="600" font-size="6.4">${titel}</text><text x="${X0}" y="25.500" font-size="4" fill="#4f585c">Schreib in jedes Kästchen das kleine Zeichen links oben, so wie du immer schreibst.</text><text x="${X0}" y="30.700" font-size="4" fill="#4f585c">Blauer oder schwarzer Stift. Leere Kästchen sind in Ordnung.</text></g>
${liste ? '' : `<path d="M${X0} ${ty}H${210 - X0}" class="t" stroke="var(--color-tinte-schwarz)" stroke-width=".4"/><g font-size="4" fill="var(--color-tinte-schwarz)"><text x="${X0}" y="${ty - 2.2}" font-weight="600">Bis hier reicht es.</text><text x="${X0}" y="${ty + 5}" fill="#4f585c">Der Rest macht die Schrift lebendiger.</text></g>`}
<text x="105" y="290.500" text-anchor="middle" font-size="3.2" fill="#4f585c">Vorlage 2, Seite 1 von 1</text>${tinte(st, T.blau, .5)}</svg>`;
}
