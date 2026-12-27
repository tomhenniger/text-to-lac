import { existsSync } from 'node:fs';
import { PROBE_TEXTS, SHORT_TEXTS, words } from '../../../src/engine/align/texts.ts';
import { type FontFace, faceOf } from '../../../src/engine/font/face.ts';
import { type AlignInput, START_FONTS } from '../../../src/engine/align/types.ts';
import type { Lang } from '../../../src/engine/types.ts';
import type { Camera } from '../synth.ts';
import { FLATBED, onPaper, PHONE } from './paper.ts';
import { fontScript, type Script, toHandFont, ujiScripts } from './scripts.ts';
import { HAND, type Hand, type Page, writePage } from './writer.ts';

/**
 * Drei Sorten Startvorlagen, nie aus der Quelle der Seite: „ähnlich“ gleicher Schrifttyp, „fremd“ alle übrigen
 * Schriften zusammen (so startet die Anwendung ohne eigene Schrift), „schlecht“ eine einzige unpassende Schrift.
 * „eigen“ und „minimum“ gibt es nur bei echten Zeichen (UJI): erste Sitzung als Vorlage, zweite auf der Seite;
 * „minimum“ kennt davon nur a–z und . , ! ? und nimmt die eingebauten Schriften dazu, wie die Anwendung.
 */
export type Start = 'eigen' | 'minimum' | 'ähnlich' | 'fremd' | 'schlecht';
export interface Case {
  set: 'abstimmen' | 'prüfen';
  source: string;
  joined: boolean;
  start: Start;
  scan: boolean;
  seed: number;
  lang: Lang;
  /** Statt der ganzen Seite: der Kurztext oder die ersten n Wörter. */
  length?: 'kurz' | number;
  /** Auf die linierte Vorlage geschrieben und wieder eingelesen. */
  paper?: Camera;
}

const SETS = {
  abstimmen: { print: ['EMSReadability', 'EMSTech', 'EMSElfin'], cursive: ['EMSAllure', 'EMSFelix', 'EMSReadability'] },
  prüfen: { print: ['HersheySans1', 'EMSNixish', 'EMSOsmotron'], cursive: ['HersheyScript1', 'EMSNixish', 'HersheySans1'] },
} as const;
const LIKE: Record<string, string> = { EMSReadability: 'HersheySans1', EMSTech: 'EMSReadability', EMSElfin: 'EMSTech', EMSNixish: 'EMSReadability', EMSOsmotron: 'EMSTech', HersheySans1: 'EMSReadability', EMSAllure: 'HersheyScript1', EMSFelix: 'EMSAllure', HersheyScript1: 'EMSAllure' };
const BAD: Record<string, string> = { EMSReadability: 'EMSAllure', EMSTech: 'EMSAllure', EMSElfin: 'HersheyScript1', EMSNixish: 'HersheyScript1', EMSOsmotron: 'EMSAllure', HersheySans1: 'EMSAllure', EMSAllure: 'EMSOsmotron', EMSFelix: 'EMSOsmotron', HersheyScript1: 'EMSTech' };

export const UJI_FILE = process.env.UJI ?? '/tmp/hs-textprobe/uji/ujipenchars2.txt';
let uji: Map<string, Script> | null = null;
export const hasUji = (): boolean => existsSync(UJI_FILE);
const ujiAll = (): Map<string, Script> => (uji ??= ujiScripts(UJI_FILE));

export function fontCases(set: Case['set'], per = 1, base = set === 'prüfen' ? 5000 : 100): Case[] {
  const out: Case[] = [];
  let seed = base;
  for (const joined of [false, true])
    for (const source of SETS[set][joined ? 'cursive' : 'print'])
      for (const start of ['ähnlich', 'fremd', 'schlecht'] as const)
        for (let i = 0; i < per; i++) out.push({ set, source, joined, start, scan: seed % 2 === 1, seed: ++seed, lang: seed % 4 ? 'de' : 'en' });
  return out;
}

/** Echte Zeichen von `count` Schreibern; verbunden wird künstlich. */
export function ujiCases(set: Case['set'], count = 5, starts: readonly Start[] = ['eigen', 'fremd']): Case[] {
  if (!hasUji()) return [];
  const names = [...ujiAll().keys()].filter((n) => n.startsWith(set === 'prüfen' ? 'tst' : 'trn') && n.endsWith('-02'));
  return Array.from({ length: count }, (_, i) => names[Math.floor((i * names.length) / count)]!).flatMap((source, i) =>
    [false, true].flatMap((joined) => starts.map((start): Case => ({ set, source, joined, start, scan: i % 2 === 1, seed: (set === 'prüfen' ? 9000 : 900) + i * 10 + (joined ? 1 : 0), lang: 'en' }))),
  );
}

/** Dieselben Schriften auf Papier, abwechselnd Flachbettscanner und Telefonfoto. */
export const onSheet = (cases: Case[]): Case[] => cases.map((c, i) => ({ ...c, seed: c.seed + 20000, scan: false, paper: (i + Math.floor(i / 6)) % 2 ? PHONE : FLATBED }));

/** Je Fall ein anderer Schreiber: Neigung, Laufweite, Wortabstand, Schwankung, Blattlage. */
export function handFor(c: Case): Hand {
  const v = (k: number, lo: number, hi: number): number => lo + (hi - lo) * ((((c.seed * 7919 + k * 104729) % 1009) + 1009) % 1009) / 1009;
  return {
    ...HAND,
    connect: c.joined ? v(1, 0.7, 1) : 0,
    slantDeg: v(2, -10, 16),
    spacing: v(3, 0.93, 1.12),
    wordGap: v(4, 0.85, 1.3),
    habit: c.source.includes('_') ? 0 : v(5, 0.7, 1.2),
    jitter: v(6, 0.6, 1.4),
    skewDeg: v(7, -1.5, 1.5) * (c.paper ? 0.2 : 1),
    pitchMm: c.paper ? 9 : v(8, 8.5, 11),
    trouble: v(9, 0, 0.03),
    dotDrift: v(10, 0, 0.5),
  };
}

export function build(c: Case): { page: Page; start: FontFace[]; baselines?: AlignInput['baselines']; kept: number } {
  const real = c.source.includes('_');
  const script = real ? ujiAll().get(c.source)! : fontScript(c.source);
  const family = c.source.replace(/^EMS|^Hershey/, '').slice(0, 5);
  const first = (): Script => ujiAll().get(c.source.replace(/-02$/, '-01'))!;
  const start =
    c.start === 'eigen'
      ? [first()]
      : c.start === 'minimum'
        ? [{ ...first(), glyphs: new Map([...first().glyphs].filter(([k]) => /^[a-z.,!?]$/.test(k))) }, ...START_FONTS.map(fontScript)]
        : c.start === 'ähnlich'
        ? [fontScript(LIKE[c.source]!)]
        : c.start === 'schlecht'
          ? [fontScript(BAD[c.source]!)]
          : START_FONTS.filter((n) => real || !n.includes(family)).map(fontScript);
  const text = c.length === 'kurz' ? SHORT_TEXTS[c.lang] : words(PROBE_TEXTS[c.lang]).slice(0, c.length).join(' ');
  const page = writePage(text, script, handFor(c), c.seed, { scan: c.scan });
  const read = c.paper ? onPaper(page, c.lang, c.paper, c.seed) : { page, kept: 1 };
  return { ...read, start: start.map((s) => faceOf(toHandFont([s], s.name))) };
}

export const label = (c: Case): string => `${c.source} ${c.joined ? 'verbunden' : 'Druck'} ${c.start}${c.scan ? ' Scan' : ''}${c.paper ? (!c.paper.tiltX ? ' Scanner' : ' Foto') : ''}${c.length ? ` ${c.length}` : ''} ${c.lang} #${c.seed}`;
