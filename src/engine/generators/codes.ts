import qrcode from 'qrcode-generator';
import { EngineError } from '../errors.ts';
import { bbox, hatchPolygons } from '../geometry.ts';
import { bool, flag, label as L, num, number, type ParamValues, select, str, text } from '../params.ts';
import { drawShapes } from '../svg/index.ts';
import { readSvg, type SvgShape } from '../svg/shapes.ts';
import type { Point, Stroke } from '../types.ts';
import { drawing, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

const when = (...types: string[]): { visibleIf: { key: string; in: string[] } } => ({ visibleIf: { key: 'type', in: types } });

const escapeWifi = (s: string): string => s.replace(/([\\;,:"])/g, '\\$1');
const escapeCard = (s: string): string => s.trim().replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** Inhalt des Codes in der Schreibweise, die Telefone erkennen; leer, solange das Wichtigste fehlt. */
export function qrContent(p: ParamValues): string {
  const v = (key: string): string => str(p, key).trim();
  switch (str(p, 'type')) {
    case 'wifi': {
      if (!str(p, 'ssid')) return '';
      const enc = str(p, 'encryption');
      return `WIFI:T:${enc};S:${escapeWifi(str(p, 'ssid'))};${enc === 'nopass' ? '' : `P:${escapeWifi(str(p, 'password'))};`}${flag(p, 'hidden') ? 'H:true;' : ''};`;
    }
    case 'vcard': {
      if (!v('name')) return '';
      const line = (tag: string, key: string): string[] => (v(key) ? [`${tag}:${escapeCard(v(key))}`] : []);
      return ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeCard(v('name'))}`, ...line('FN', 'name'), ...line('ORG', 'company'), ...line('TEL', 'phone'), ...line('EMAIL', 'mail'), ...line('URL', 'website'), 'END:VCARD'].join('\n');
    }
    case 'email': {
      if (!v('to')) return '';
      const q = [...(v('subject') ? [`subject=${encodeURIComponent(v('subject'))}`] : []), ...(v('body') ? [`body=${encodeURIComponent(v('body'))}`] : [])];
      return `mailto:${v('to')}${q.length ? `?${q.join('&')}` : ''}`;
    }
    case 'tel':
      return v('tel') && `tel:${v('tel')}`;
    case 'sms':
      return v('smsTo') && `SMSTO:${v('smsTo')}:${v('smsText')}`;
    case 'geo':
      return v('lat') && v('lng') ? `geo:${v('lat').replace(',', '.')},${v('lng').replace(',', '.')}` : '';
    default:
      return str(p, 'text');
  }
}

/** Umrisse der dunklen Felder, um `inset` nach innen gerückt, damit die Strichbreite die Module nicht verbreitert. */
function moduleOutlines(dark: (x: number, y: number) => boolean, n: number, inset: number, size: number): Stroke[] {
  const next = new Map<number, Point[]>();
  const id = (x: number, y: number): number => y * (n + 1) + x;
  const add = (x: number, y: number, to: Point): void => {
    next.set(id(x, y), [...(next.get(id(x, y)) ?? []), to]);
  };
  // Randkanten im Uhrzeigersinn, das Dunkle liegt rechts.
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!dark(x, y)) continue;
      if (!dark(x, y - 1)) add(x, y, [x + 1, y]);
      if (!dark(x + 1, y)) add(x + 1, y, [x + 1, y + 1]);
      if (!dark(x, y + 1)) add(x + 1, y + 1, [x, y + 1]);
      if (!dark(x - 1, y)) add(x, y + 1, [x, y]);
    }
  const out: Stroke[] = [];
  for (const [start, list] of next)
    while (list.length) {
      const first: Point = [start % (n + 1), Math.floor(start / (n + 1))];
      const ring: Point[] = [first];
      let at = list.pop()!;
      let dir: Point = [at[0] - first[0], at[1] - first[1]];
      while (at[0] !== first[0] || at[1] !== first[1]) {
        const ways = next.get(id(at[0], at[1]))!;
        // Wo sich zwei Felder nur an der Ecke berühren, rechts abbiegen: Jedes Feld behält seinen eigenen Umriss.
        const right: Point = [-dir[1], dir[0]];
        const here = at;
        const k = Math.max(0, ways.findIndex((w) => w[0] - here[0] === right[0] && w[1] - here[1] === right[1]));
        const to = ways.splice(k, 1)[0]!;
        const turn: Point = [to[0] - at[0], to[1] - at[1]];
        if (turn[0] !== dir[0] || turn[1] !== dir[1]) ring.push(at);
        dir = turn;
        at = to;
      }
      const m = ring.length;
      const corners = ring.map((p, i): Point => {
        const a = ring[(i + m - 1) % m]!;
        const b = ring[(i + 1) % m]!;
        const u: Point = [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])];
        const v: Point = [Math.sign(b[0] - p[0]), Math.sign(b[1] - p[1])];
        const off = (axis: 0 | 1): number => {
          const na = axis === 0 ? -u[1] : u[0];
          const nb = axis === 0 ? -v[1] : v[0];
          return (na || nb) * inset;
        };
        return [p[0] * size + off(0), p[1] * size + off(1)];
      });
      out.push([...corners, corners[0]!]);
    }
  return out;
}

export const qr: Generator = {
  id: 'qr',
  label: L('QR-Code', 'QR code'),
  hint: L('Link, WLAN, Kontakt und mehr. Die Füllart ändert nur das Aussehen, lesbar bleibt jede.', 'Link, Wi-Fi, contact and more. The fill only changes the look; every one stays readable.'),
  category: 'code',
  params: [
    select('type', L('Inhalt', 'Content'), [['text', 'Text / Link', 'Text / link'], ['wifi', 'WLAN-Zugang', 'Wi-Fi access'], ['vcard', 'Kontakt', 'Contact'], ['email', 'E-Mail', 'Email'], ['tel', 'Telefon', 'Phone'], ['sms', 'SMS', 'SMS'], ['geo', 'Standort', 'Location']], 'text', { v1: 'inpQrType' }),
    text('text', L('Text oder Link', 'Text or link'), 'https://handschrift.art', { v1: 'inpQrText', maxLength: 2900, multiline: true, ...when('text') }),
    text('ssid', L('WLAN-Name (SSID)', 'Network name (SSID)'), '', { v1: 'inpQrWifiSsid', ...when('wifi') }),
    text('password', L('Passwort', 'Password'), '', { v1: 'inpQrWifiPass', ...when('wifi') }),
    select('encryption', L('Verschlüsselung', 'Encryption'), [['WPA', 'WPA / WPA2 / WPA3', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP', 'WEP'], ['nopass', 'Offen', 'Open']], 'WPA', { v1: 'inpQrWifiEnc', ...when('wifi') }),
    bool('hidden', L('Verstecktes Netzwerk', 'Hidden network'), false, { v1: 'inpQrWifiHidden', ...when('wifi') }),
    text('name', L('Name', 'Name'), '', { v1: 'inpQrVcName', ...when('vcard') }),
    text('company', L('Firma', 'Company'), '', { v1: 'inpQrVcOrg', ...when('vcard') }),
    text('phone', L('Telefon', 'Phone'), '', { v1: 'inpQrVcPhone', ...when('vcard') }),
    text('mail', L('E-Mail', 'Email'), '', { v1: 'inpQrVcEmail', ...when('vcard') }),
    text('website', L('Website', 'Website'), '', { v1: 'inpQrVcUrl', ...when('vcard') }),
    text('to', L('An', 'To'), '', { v1: 'inpQrEmTo', ...when('email') }),
    text('subject', L('Betreff', 'Subject'), '', { v1: 'inpQrEmSub', ...when('email') }),
    text('body', L('Nachricht', 'Message'), '', { v1: 'inpQrEmBody', maxLength: 1500, multiline: true, ...when('email') }),
    text('tel', L('Telefonnummer', 'Phone number'), '', { v1: 'inpQrTel', placeholder: '+49…', ...when('tel') }),
    text('smsTo', L('Nummer', 'Number'), '', { v1: 'inpQrSmsNum', placeholder: '+49…', ...when('sms') }),
    text('smsText', L('Nachricht', 'Message'), '', { v1: 'inpQrSmsBody', ...when('sms') }),
    text('lat', L('Breite', 'Latitude'), '', { v1: 'inpQrGeoLat', placeholder: '52.52', ...when('geo') }),
    text('lng', L('Länge', 'Longitude'), '', { v1: 'inpQrGeoLng', placeholder: '13.405', ...when('geo') }),
    number('size', L('Größe', 'Size'), 10, 280, 1, 60, 'mm', { v1: 'inpSize', hint: L('Lass ringsum vier Felder Rand frei, sonst erkennt die Kamera den Code schlecht.', 'Leave a margin of four modules all around, or cameras will struggle.') }),
    select('correction', L('Fehlerkorrektur', 'Error correction'), [['L', 'Niedrig (7 %)', 'Low (7%)'], ['M', 'Mittel (15 %)', 'Medium (15%)'], ['Q', 'Hoch (25 %)', 'High (25%)'], ['H', 'Höchste (30 %)', 'Highest (30%)']], 'M', { v1: 'inpQrEc' }),
    select('fill', L('Füllart', 'Fill'), [['lines', 'Vollflächig', 'Solid'], ['diagonal', 'Schräg schraffiert', 'Diagonal hatching'], ['dots', 'Runde Punkte', 'Round dots'], ['tiles', 'Kacheln', 'Tiles']], 'lines'),
    bool('outline', L('Ränder nachfahren', 'Trace the edges'), true, { v1: 'inpQrOutline', visibleIf: { key: 'fill', in: ['lines'] } }),
  ],
  presets: [
    { id: 'solid', label: L('Klassisch', 'Classic'), values: { fill: 'lines', outline: true } },
    { id: 'dots', label: L('Runde Punkte', 'Round dots'), values: { fill: 'dots', correction: 'Q' } },
    { id: 'diagonal', label: L('Schraffiert', 'Hatched'), values: { fill: 'diagonal' } },
    { id: 'tiles', label: L('Kacheln', 'Tiles'), values: { fill: 'tiles', correction: 'Q' } },
  ],
  run(p, { penWidth }) {
    const content = qrContent(p);
    if (!content) return drawing([], 0, 0);
    const code = qrcode(0, str(p, 'correction') as 'L' | 'M' | 'Q' | 'H');
    try {
      // Je Zeichen ein UTF-8-Byte: So ist das Ergebnis unabhängig davon, wie die Bibliothek Text wandelt.
      const bytes = [...new TextEncoder().encode(content)];
      code.addData(String.fromCharCode(...bytes), 'Byte');
      code.make();
    } catch {
      throw new EngineError('qr-too-long', { de: 'Der Inhalt ist zu lang für einen QR-Code.', en: 'The content is too long for a QR code.' });
    }
    const n = code.getModuleCount();
    const dark = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n && y < n && code.isDark(y, x);
    const m = num(p, 'size') / n;
    // Unter dieser Größe laufen die hellen Lücken zu und keine Kamera liest den Code mehr.
    if (m < penWidth * 1.4) {
      const least = Math.ceil(n * penWidth * 1.4);
      throw new EngineError('qr-too-small', { de: `Mit diesem Stift muss der Code mindestens ${least} mm groß sein. Nimm mehr Größe, einen feineren Stift oder weniger Text.`, en: `With this pen the code must be at least ${least} mm wide. Use a larger size, a finer pen or less text.` });
    }
    const inset = Math.min(penWidth / 2, m * 0.45);
    const fill = str(p, 'fill');
    if (fill === 'diagonal') {
      const rings = moduleOutlines(dark, n, inset, m);
      return drawing([...rings, ...hatchPolygons(rings, penWidth * 1.15, 45)], n * m, n * m);
    }
    if (fill !== 'lines') {
      const eye = (x: number, y: number): boolean => (x < 7 || x >= n - 7) && y < 7 || x < 7 && y >= n - 7;
      // Die drei Suchmuster bleiben geschlossen, daran erkennt die Kamera den Code.
      const rings = moduleOutlines((x, y) => dark(x, y) && eye(x, y), n, inset, m);
      const strokes = [...rings, ...hatchPolygons(rings, penWidth * 0.8, 0)];
      for (let y = 0; y < n; y++)
        for (let k = 0; k < n; k++) {
          const x = y % 2 ? n - 1 - k : k;
          if (dark(x, y) && !eye(x, y)) strokes.push(fill === 'dots' ? disc((x + 0.5) * m, (y + 0.5) * m, m * 0.48 - penWidth / 2, penWidth) : tile((x + 0.5) * m, (y + 0.5) * m, m * 0.45 - penWidth / 2, penWidth));
        }
      return drawing(strokes, n * m, n * m);
    }
    const out: Stroke[] = [];
    const between = m - 2 * inset;
    const lines = Math.max(1, Math.ceil(between / (penWidth * 0.8)));
    // Jede Säule dunkler Felder in einem Zug auf und ab, auch über die Naht zur gleich hohen Nachbarsäule.
    for (let x = 0; x < n; x++)
      for (let y = 0; y < n; y++) {
        if (!dark(x, y)) continue;
        const from = y;
        while (dark(x, y + 1)) y++;
        const [top, low] = [from * m + inset, (y + 1) * m - inset];
        out.push(
          Array.from({ length: lines + 1 }, (_, k): Stroke => {
            const px = x * m + inset + (between * k) / lines;
            return k % 2 ? [[px, low], [px, top]] : [[px, top], [px, low]];
          }).flat(),
        );
      }
    // Die Nähte zwischen den Säulen schließt der Umriss nur außen, innen braucht es eine eigene Linie.
    for (let x = 1; x < n; x++)
      for (let y = 0; y < n; y++) {
        if (!dark(x, y) || !dark(x - 1, y)) continue;
        const from = y;
        while (dark(x, y + 1) && dark(x - 1, y + 1)) y++;
        out.push([[x * m, from * m + inset], [x * m, (y + 1) * m - inset]]);
      }
    if (flag(p, 'outline')) out.push(...moduleOutlines(dark, n, inset, m));
    return drawing(out, n * m, n * m);
  },
};

/** Gefüllter Kreis als Spirale in einem Zug. */
function disc(cx: number, cy: number, r: number, pen: number): Stroke {
  if (r <= pen * 0.2) return [[cx - pen * 0.05, cy], [cx + pen * 0.05, cy]];
  const turns = Math.max(1, Math.ceil(r / (pen * 0.85)));
  const steps = 18;
  return Array.from({ length: (turns + 1) * steps + 1 }, (_, i): Point => {
    const d = Math.min(r, (r * i) / (turns * steps));
    const a = (i / steps) * 2 * Math.PI;
    return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
  });
}
/** Gefülltes Quadrat als eckige Spirale von außen nach innen. */
function tile(cx: number, cy: number, r: number, pen: number): Stroke {
  const out: Stroke = [];
  // Die innerste Runde läuft bis dicht an die Mitte, sonst bleibt dort ein helles Loch.
  const rounds = Math.max(1, Math.ceil((r - pen * 0.35) / (pen * 0.85)) + 1);
  for (let i = 0; i < rounds; i++) {
    const d = r - (i * Math.max(0, r - pen * 0.35)) / Math.max(1, rounds - 1);
    if (d <= 0) break;
    out.push([cx - d, cy - d], [cx + d, cy - d], [cx + d, cy + d], [cx - d, cy + d], [cx - d, cy - d]);
  }
  return out.length ? out : [[cx - pen * 0.05, cy], [cx + pen * 0.05, cy]];
}

qrcode.stringToBytes = (s) => Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** „spotify:track:…“ aus einem geteilten Link; null, wenn es keiner ist. */
export function spotifyUri(link: string): string | null {
  const m = /(track|album|playlist|artist|episode|show)[:/]([A-Za-z0-9]{10,40})/i.exec(link);
  return m ? `spotify:${m[1]!.toLowerCase()}:${m[2]!}` : null;
}

const BAR_WIDTH = 15;

export const spotify: Generator = {
  id: 'spotify',
  label: L('Spotify-Code', 'Spotify code'),
  hint: L('Führt mit der Spotify-Kamera direkt zu Lied, Album oder Playlist. Kräftige dunkle Tinte auf hellem Papier liest sich am besten.', 'Opens a song, album or playlist through the Spotify camera. Strong dark ink on light paper reads best.'),
  category: 'code',
  needs: { kind: 'code', label: L('Spotify-Link', 'Spotify link'), accept: '' },
  params: [
    text('link', L('Link', 'Link'), '', { v1: 'inpSpLink', placeholder: 'https://open.spotify.com/track/…' }),
    sizeParam(),
    select('mode', L('Balken', 'Bars'), [['multi', 'Gefüllt', 'Filled'], ['single', 'Eine Linie je Balken', 'One line per bar']], 'multi', { v1: 'inpSpMode' }),
    bool('logo', L('Spotify-Logo zeichnen', 'Draw the Spotify logo'), true, { v1: 'inpSpLogo' }),
    bool('outline', L('Ränder nachfahren', 'Trace the edges'), true, { v1: 'inpSpOutline' }),
  ],
  presets: [
    { id: 'full', label: L('Mit Logo', 'With logo'), values: { mode: 'multi', logo: true, size: 120 } },
    { id: 'bars', label: L('Nur Balken', 'Bars only'), values: { mode: 'multi', logo: false, size: 100 } },
  ],
  run(p, { penWidth, input }) {
    if (input?.kind !== 'code') return drawing([], 0, 0);
    const width = (s: SvgShape): number => {
      const b = bbox(s.lines)!;
      return b.maxX - b.minX;
    };
    const all = readSvg(input.svg).shapes.filter((s) => s.fill && width(s) < 200);
    const bars = all.filter((s) => width(s) < BAR_WIDTH);
    if (bars.length < 8) throw new EngineError('spotify-code', { de: 'Spotify hat zu diesem Link keinen Code geliefert.', en: 'Spotify did not return a code for this link.' });
    const used = flag(p, 'logo') ? all : bars;
    const box = bbox(used.flatMap((s) => s.lines))!;
    const size = num(p, 'size');
    const k = size / (box.maxX - box.minX);
    const fill = { mode: 'fill', angle: 90, spacing: penWidth, outline: flag(p, 'outline'), split: false };
    /** Zeichnet einen Teil an seinem Platz im Ganzen. */
    const part = (shapes: SvgShape[]): Stroke[] => {
      const b = bbox(shapes.flatMap((s) => s.lines));
      if (!b) return [];
      return drawShapes({ shapes, hasText: false }, (b.maxX - b.minX) * k, fill).groups.flatMap((g) => g.strokes.map((s) => s.map(([x, y]): Point => [x + (b.minX - box.minX) * k, y + (b.minY - box.minY) * k])));
    };
    const h = (box.maxY - box.minY) * k;
    if (str(p, 'mode') === 'multi') return drawing(part(used), size, h);
    const lines = bars.map((s): Stroke => {
      const b = bbox(s.lines)!;
      const x = ((b.minX + b.maxX) / 2 - box.minX) * k;
      const cap = Math.min((b.maxY - b.minY) * k, penWidth) / 2;
      return [[x, (b.minY - box.minY) * k + cap], [x, (b.maxY - box.minY) * k - cap]];
    });
    return drawing([...lines, ...part(used.filter((s) => !bars.includes(s)))], size, h);
  },
};
