import { EngineError } from '../errors.ts';

export interface XmlNode {
  /** Name ohne Namensraum, klein geschrieben wie in der Datei. */
  name: string;
  attrs: ReadonlyMap<string, string>;
  children: XmlNode[];
  text: string;
}

export const MAX_SVG_BYTES = 12e6;
const MAX_NODES = 60_000;
const MAX_DEPTH = 80;

const bad = (de: string, en: string): EngineError => new EngineError('svg-unreadable', { de, en });
const NAMED: ReadonlyMap<string, string> = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);

/** Nur die fünf festen Namen und Zahlen: eigene Entitäten einer DTD (und ihre Lawinen) bleiben Text. */
const decode = (s: string): string =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{2,4}));/gi, (all, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
    if (name) return NAMED.get(name) ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

/** Liest von links nach rechts, jedes Zeichen einmal: Ein regulärer Ausdruck würde bei böswilligen Namen quadratisch suchen. */
function attributes(body: string, from: number): Map<string, string> {
  const out = new Map<string, string>();
  let i = from;
  while (i < body.length) {
    const eq = body.indexOf('=', i);
    if (eq < 0) break;
    const name = body.slice(i, eq).trim();
    let q = eq + 1;
    while (q < body.length && /\s/.test(body[q]!)) q++;
    const quote = body[q]!;
    const end = quote === '"' || quote === "'" ? body.indexOf(quote, q + 1) : -1;
    if (end < 0) break;
    out.set(local(name), decode(body.slice(q + 1, end)));
    i = end + 1;
  }
  return out;
}

/** Kleiner XML-Leser. Er baut nur Daten, nie Elemente der Seite; Skripte und Verweise bleiben damit wirkungslos. */
export function parseXml(source: string): XmlNode {
  if (source.length > MAX_SVG_BYTES) throw bad('Die SVG-Datei ist größer als 12 MB.', 'The SVG file is larger than 12 MB.');
  const root: XmlNode = { name: '', attrs: new Map(), children: [], text: '' };
  const stack = [root];
  let count = 0;
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    const top = stack[stack.length - 1]!;
    if (lt !== i) {
      const raw = source.slice(i, lt < 0 ? undefined : lt);
      if (top.name === 'style') top.text += decode(raw);
      if (lt < 0) break;
    }
    if (source.startsWith('<!--', lt)) {
      i = after(source, '-->', lt + 4);
    } else if (source.startsWith('<![CDATA[', lt)) {
      const end = after(source, ']]>', lt + 9);
      if (top.name === 'style') top.text += source.slice(lt + 9, end - 3);
      i = end;
    } else if (source.startsWith('<?', lt)) {
      i = after(source, '?>', lt + 2);
    } else if (source.startsWith('<!', lt)) {
      i = skipDoctype(source, lt + 2);
    } else if (source.startsWith('</', lt)) {
      const end = after(source, '>', lt + 2);
      const name = local(source.slice(lt + 2, end - 1).trim());
      if (stack.length < 2 || top.name !== name) throw bad('Die SVG-Datei ist beschädigt.', 'The SVG file is damaged.');
      stack.pop();
      i = end;
    } else {
      const end = tagEnd(source, lt + 1);
      const body = source.slice(lt + 1, end);
      const selfClosing = body.endsWith('/');
      const name = local(/^[^\s/>]+/.exec(body)?.[0] ?? '');
      if (!name) throw bad('Die SVG-Datei ist beschädigt.', 'The SVG file is damaged.');
      if (++count > MAX_NODES || stack.length > MAX_DEPTH) throw bad('Die SVG-Datei ist zu umfangreich.', 'The SVG file is too complex.');
      const node: XmlNode = { name, attrs: attributes(body, /^[^\s/>]+/.exec(body)![0].length), children: [], text: '' };
      top.children.push(node);
      if (!selfClosing) stack.push(node);
      i = end + 1;
    }
  }
  if (stack.length !== 1) throw bad('Die SVG-Datei ist unvollständig.', 'The SVG file is incomplete.');
  const svg = root.children.find((n) => n.name === 'svg');
  if (!svg) throw bad('Das ist keine SVG-Datei.', 'This is not an SVG file.');
  return svg;
}

const local = (name: string): string => name.slice(name.indexOf(':') + 1);

function after(s: string, mark: string, from: number): number {
  const at = s.indexOf(mark, from);
  if (at < 0) throw bad('Die SVG-Datei ist unvollständig.', 'The SVG file is incomplete.');
  return at + mark.length;
}

function tagEnd(s: string, from: number): number {
  let quote = '';
  for (let i = from; i < s.length; i++) {
    const c = s[i]!;
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  throw bad('Die SVG-Datei ist unvollständig.', 'The SVG file is incomplete.');
}

function skipDoctype(s: string, from: number): number {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '[') depth++;
    else if (s[i] === ']') depth--;
    else if (s[i] === '>' && depth <= 0) return i + 1;
  }
  throw bad('Die SVG-Datei ist unvollständig.', 'The SVG file is incomplete.');
}
