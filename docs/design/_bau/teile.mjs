import fs from 'node:fs';
import { setze, pfad, huelle, verschiebe, zahlen, FONTS } from './striche.mjs';
import { haus } from './haus.mjs';
import { EN, tr } from './sprache.mjs';
export { EN, tr };
import { css, masse } from './tokens.mjs';
const lies = p => fs.readFileSync(new URL(p, import.meta.url));
const SYM = JSON.parse(lies('symbole.json'));
export const ic = (n, g = 16, w) => { if (!SYM[n]) throw new Error('Symbol fehlt: ' + n); return `<svg class="sym" width="${g}" height="${g}" viewBox="0 0 24 24" stroke-width="${w ?? +(1.5 * 24 / g).toFixed(2)}" aria-hidden="true">${SYM[n]}</svg>`; };
export const T = { blau: 'var(--color-tinte-blau)', schwarz: 'var(--color-tinte-schwarz)', rot: 'var(--color-tinte-rot)', gruen: 'var(--color-tinte-gruen)', tuerkis: 'var(--color-tinte-tuerkis)', ocker: 'var(--color-tinte-ocker)', rosa: 'var(--color-tinte-rosa)' };
export const tinte = (st, farbe = T.blau, b = .5, extra = '') => `<path class="t" ${extra} d="${pfad(st)}" stroke="${farbe}" stroke-width="${b}"/>`;
/** Marke: Ein-Linien-Schriftzug */
const wm = setze('Handschrift', { font: 'HersheyScript1', versal: 21, leben: 0 }), wh = huelle(wm);
export const marke = (h = 22, w = 1.5) => `<svg height="${h}" viewBox="${(wh.x - 1).toFixed(1)} ${(wh.y - 1).toFixed(1)} ${(wh.w + 2).toFixed(1)} ${(wh.h + 2).toFixed(1)}" role="img" aria-label="Handschrift"><path class="t" stroke="currentColor" stroke-width="${w}" d="${pfad(wm)}"/></svg>`;
export const zeilenbild = (text, o = {}) => { const st = setze(text, o), h = huelle(st), r = o.rand ?? 1; return `<svg class="${o.klasse || ''}" ${o.hoehe ? `height="${o.hoehe}"` : ''} viewBox="${(h.x - r).toFixed(1)} ${(h.y - r).toFixed(1)} ${(h.w + 2 * r).toFixed(1)} ${(h.h + 2 * r).toFixed(1)}" role="img" aria-label="${text.replace(/"/g, '&quot;')}">${tinte(st, o.farbe || 'currentColor', o.strich || .5)}</svg>`; };

export const regler = (name, wert, p, extra = '') => `<div class="r ${extra}${p * 262 < name.length * 6.6 + 14 ? ' ohne-griff' : ''}" role="slider" tabindex="0" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-valuetext="${wert}" style="--p:${p}"><i></i><span class="name">${name}</span><span class="wert">${wert}</span></div>`;
export const schieber = (name, wert, p, enden, id = '') => `<div class="s"><span class="stark" style="font-weight:500">${name}</span><span class="wert">${wert}</span><div class="bahn" ${id ? `id="${id}"` : ''} role="slider" tabindex="0" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-valuetext="${wert}" style="--p:${p}"><i></i><b></b></div>${enden ? `<div class="enden"><span>${enden[0]}</span><span>${enden[1]}</span></div>` : ''}</div>`;
export const feld = (name, wert, extra = '') => `<label class="f ${extra}"><span class="name">${name}</span><span class="wert">${wert}</span></label>`;
export const wahl = (wert, vor = '', extra = '') => `<button class="f voll ${extra}">${vor}<span class="links kurz">${wert}</span><span style="margin-left:auto"></span>${ic('runter', 14)}</button>`;
export const schalter = (name, an = true, aus = false) => `<button class="sch" role="switch" aria-checked="${an}" ${aus ? 'disabled' : ''}><span>${name}</span><i></i></button>`;
export const knopf = (text, { sym, art = 'rand', extra = '', aus, attr = '' } = {}) => `<button class="k ${art} ${extra}" ${aus ? 'disabled' : ''} ${attr}>${sym ? ic(sym, extra.includes('gross') || extra.includes('mittel') ? 18 : 16) : ''}${text}</button>`;
export const nurSym = (sym, titel, extra = '', g = 16, attr = '') => `<button class="k nur ohne ${extra}" aria-label="${titel}" title="${titel}" ${attr}>${ic(sym, g)}</button>`;

// ---- gemeinsame Inhalte
export const H = haus();
export const BRIEF = tr('Liebe Oma,\n\ndanke für die Handschuhe. Sie passen genau, und warm sind sie auch. Am zweiten Feiertag war ich damit im Wald, bei minus sechs Grad, und hatte trotzdem warme Finger.\n\nIm Frühjahr komme ich dich besuchen. Dann bringe ich Kuchen mit und du zeigst mir, wie man Socken strickt.\n\nBis dahin: bleib gesund!', 'Dear Grandma,\n\nthank you for the mittens. They fit perfectly and they really are warm. I wore them in the woods on Boxing Day, and even at twenty degrees my fingers stayed cozy.\n\nI will come and visit in the spring. I am bringing cake, and you can teach me how to knit socks.\n\nUntil then, take good care!');
export const schriftart = { font: 'EMSFelix', leben: .8 };

const SCHRIFT = `@font-face{font-family:"Source Sans 3";src:url(data:font/woff2;base64,${lies('schrift/source-sans-3-latin-wght-normal.woff2').toString('base64')}) format("woff2");font-weight:200 900}`;
const BASIS = lies('basis.css').toString();
const KORN = `:root{--korn:url(data:image/png;base64,${lies('korn.png').toString('base64')})}`;
export function seite({ titel, stil = '', inhalt, skript = '', thema = 'hell', einfach = false, klasse = '' }) {
  return `<!doctype html>
<html lang="${EN ? 'en' : 'de'}" data-theme="${thema}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titel} – Handschrift 2.0, ${tr('Entwurf', 'Draft')}</title>
<style>${SCHRIFT}
${css()}
${BASIS}
${einfach ? KORN : ''}
${stil}</style></head>
<body class="${einfach ? 'einfach' : ''} ${klasse}">
${inhalt}
<script>
// Entwurf: #hell, #dunkel und Zustände per Adresse, z. B. pro.html#hell+suche
(function(){var w=document.documentElement;function lies(){var z=location.hash.slice(1).split('+').filter(Boolean);z.forEach(function(s){if(s==='hell'||s==='dunkel')w.dataset.theme=s});w.dataset.zustand=z.join(' ');}
lies();addEventListener('hashchange',lies);
document.addEventListener('click',function(e){var s=e.target.closest('.sch');if(s)s.setAttribute('aria-checked',s.getAttribute('aria-checked')!=='true');var u=e.target.closest('.u>button');if(u&&!u.dataset.ziel){[].forEach.call(u.parentNode.children,function(b){b.setAttribute('aria-pressed',b===u)})}});
document.addEventListener('pointerdown',function(e){var r=e.target.closest('.r,.bahn');if(!r||r.dataset.eigen)return;function z(ev){var b=r.getBoundingClientRect();r.style.setProperty('--p',Math.min(1,Math.max(0,(ev.clientX-b.left)/b.width)))}z(e);function l(){removeEventListener('pointermove',z);removeEventListener('pointerup',l)}addEventListener('pointermove',z);addEventListener('pointerup',l)});})();
${skript}
</script>
</body></html>`;
}
export { setze, pfad, huelle, verschiebe, zahlen, masse, FONTS };
/** Kopfzeile im einfachen Modus */
export const kopf = ({ mitte = '', rechts = '', zurueck } = {}) => `<header class="kopf">${zurueck ? `<button class="k mittel ohne" style="margin-left:-10px">${ic('pfeilL', 18)}${zurueck}</button><span class="marke-z" style="width:1px;height:24px;background:var(--color-linie)"></span>` : ''}<span class="${zurueck ? 'marke-z' : ''}">${marke(26, 1.7)}</span><div style="flex:1;display:flex;justify-content:center">${mitte}</div>${rechts}</header>`;
export const modus = `<div class="u gross modus-z" role="group" aria-label="${tr('Modus', 'Mode')}" style="padding:2px"><button aria-pressed="true" style="height:32px">${tr('Einfach', 'Simple')}</button><button aria-pressed="false" style="height:32px">Pro</button></div>`;
export const schritte = (l, akt) => `<ol class="schritte" aria-label="Schritte">${l.map((t, i) => `<li ${i === akt ? 'aria-current="step"' : i < akt ? 'class="fertig"' : ''}>${i < akt ? ic('haken', 16) : `<span class="nr">${i + 1}</span>`}${t}</li>`).join('')}</ol>`;
export const bildDaten = n => 'data:image/jpeg;base64,' + lies(`foto-${n}.jpg`).toString('base64');

export const zoomer = p => `<div class="zoomer">${nurSym('minus', tr('Verkleinern', 'Zoom out'), '', 18)}<span class="zahl">${p}${tr(' %', '%')}</span>${nurSym('plus', tr('Vergrößern', 'Zoom in'), '', 18)}${nurSym('einpassen', tr('Einpassen', 'Fit to window'), '', 18)}</div>`;
/** Striche nach Stift gruppiert: wahl(strich) nennt [Farbe, Breite] */
export const bunt = (st, wahl) => { const m = new Map(); for (const s of st) { const k = wahl(s).join('|'); if (!m.has(k)) m.set(k, []); m.get(k).push(s); } return [...m].map(([k, l]) => { const [f, b] = k.split('|'); return tinte(l, T[f], +b); }).join(''); };
/** größte Schrift, mit der der Text in den Rahmen passt */
export const einpassen = (text, b, h, { min = 2.5, max = 20, zf = 2.2, ...o } = {}) => { for (let v = max; v >= min; v -= .1) { const st = setze(text, { ...schriftart, ...o, versal: v, breite: b, zeile: v * zf }), q = huelle(st); if (q.w <= b && q.h <= h) return Object.assign(verschiebe(st, 0, 0), { versal: +v.toFixed(1), zeilen: st.zeilen, h: q }); } throw new Error('Text passt nicht: ' + text); };
/** Neun Felder: wohin auf dem Blatt */
export const NEUN = ['Oben links', 'Oben Mitte', 'Oben rechts', 'Mitte links', 'Mitte', 'Mitte rechts', 'Unten links', 'Unten Mitte', 'Unten rechts'];
export const neun = (an, b, h) => `<div class="neun" role="radiogroup" aria-label="Platz auf dem Blatt" style="aspect-ratio:${b}/${h}">${NEUN.map((n, i) => `<button role="radio" aria-checked="${i === an}" aria-label="${n}" title="${n}" style="justify-items:${['start', 'center', 'end'][i % 3]};align-content:${['start', 'center', 'end'][Math.floor(i / 3)]}"><i></i><i></i><i></i></button>`).join('')}</div>`;
