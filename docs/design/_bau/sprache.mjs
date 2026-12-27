// Zwei Sprachen aus einer Quelle: node bau.mjs baut Deutsch, mit SPRACHE=en die englischen Seiten (<name>-en.html).
export const EN = process.env.SPRACHE === 'en';
export const tr = (de, en) => EN ? en : de;
export const ENGLISCH = ['pro', 'einfach-start', 'einfach-text', 'startseite'];
