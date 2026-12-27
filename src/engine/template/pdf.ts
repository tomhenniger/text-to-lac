import { EngineError } from '../errors.ts';
import type { Lang } from '../types.ts';
import { createSampleSheets, createSheets, type PageArt, type PaperFormat, type Rgb, sampleArt, sampleTextArt, sheetArt, type SheetRequest } from './sheet.ts';

const PT = 72 / 25.4;
const n = (v: number): string => (Math.round(v * 1000) / 1000).toString();
const color = (c: Rgb): string => c.map((v) => n(v / 255)).join(' ');

/** Zeichen, die WinAnsi anders kodiert als Latin-1. */
const WIN_ANSI = new Map([...'€‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'].map((c, i) => [c, 128 + i]));

function pdfString(s: string): string {
  let out = '(';
  for (const ch of s) {
    const code = WIN_ANSI.get(ch) ?? ch.codePointAt(0)!;
    if (code > 255) throw new EngineError('template-char', { de: `„${ch}“ lässt sich nicht drucken.`, en: `“${ch}” cannot be printed.` });
    out += code < 32 || code > 126 || '()\\'.includes(ch) ? `\\${code.toString(8).padStart(3, '0')}` : ch;
  }
  return `${out})`;
}

function pageContent(art: PageArt): string {
  const y = (v: number): string => n((art.h - v) * PT);
  const x = (v: number): string => n(v * PT);
  return [
    ...art.lines.map((l) => `${color(l.rgb)} RG ${n(l.width * PT)} w ${l.dash ? `[${n(l.dash * PT)}] 0 d` : '[] 0 d'} ${x(l.a[0])} ${y(l.a[1])} m ${x(l.b[0])} ${y(l.b[1])} l S`),
    ...art.rects.map((r) => `${color(r.rgb)} rg ${x(r.x)} ${y(r.y + r.h)} ${n(r.w * PT)} ${n(r.h * PT)} re f`),
    ...art.texts.map((t) => `BT /F1 ${n(t.size)} Tf ${color(t.rgb)} rg ${x(t.x)} ${y(t.y)} Td ${pdfString(t.text)} Tj ET`),
  ].join('\n');
}

/** Kleiner PDF-Schreiber: Linien, Rechtecke, Helvetica. Alles ASCII, damit Zeichen- und Bytezahl gleich sind. */
export function writePdf(pages: readonly PageArt[], title: string): Uint8Array<ArrayBuffer> {
  const font = 3 + pages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ...pages.flatMap((p, i) => {
      const content = pageContent(p);
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.w * PT)} ${n(p.h * PT)}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${4 + i * 2} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ];
    }),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Title ${pdfString(title)} /Producer (handschrift.art) >>`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

export function createTemplatePdf(req: SheetRequest): Uint8Array<ArrayBuffer> {
  const sheets = createSheets(req);
  return writePdf(
    sheets.map((s) => sheetArt(s, sheets.length)),
    req.lang === 'de' ? 'Handschrift-Vorlage' : 'Handschrift template',
  );
}

export interface SampleRequest {
  text: string;
  lang: Lang;
  format: PaperFormat;
  /** Linierte Seiten; zwei reichen auch für große Schrift. */
  pages?: number;
}

/** Vorlage der Textprobe: Beiblatt mit dem Text, dann linierte Seiten. */
export function createSamplePdf({ text, lang, format, pages }: SampleRequest): Uint8Array<ArrayBuffer> {
  const sheets = createSampleSheets(lang, format, pages);
  return writePdf([...sampleTextArt(text, lang, format), ...sheets.map((s) => sampleArt(s, sheets.length))], lang === 'de' ? 'Handschrift-Textprobe' : 'Handschrift writing sample');
}
