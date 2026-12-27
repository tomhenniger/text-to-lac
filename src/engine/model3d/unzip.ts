import { EngineError } from '../errors.ts';

const broken = (): EngineError => new EngineError('zip-broken', { de: 'Die Datei ist beschädigt oder kein 3MF.', en: 'The file is damaged or not a 3MF.' });
const tooBig = (): EngineError =>
  new EngineError('zip-too-large', { de: 'Der Inhalt der Datei ist entpackt zu groß.', en: 'The unpacked content of the file is too large.' });

const MAX_ENTRIES = 5000;
/** Obergrenze für alles, was aus einem Archiv entpackt wird. Eine Million Dreiecke sind rund 130 MB XML. */
export const MAX_UNPACKED = 300 * 1024 * 1024;

interface Entry {
  method: number;
  flags: number;
  offset: number;
  packed: number;
}

/**
 * Liest einzelne Dateien aus einem ZIP. Größenangaben im Archiv dienen nur zur Vorprüfung: Beim Entpacken wird
 * mitgezählt und abgebrochen, weil eine Zip-Bombe über ihre Größe lügt.
 */
export class Unzipper {
  readonly #b: Uint8Array;
  readonly #v: DataView;
  readonly #entries = new Map<string, Entry>();
  #budget: number;

  constructor(b: Uint8Array, budget = MAX_UNPACKED) {
    this.#b = b;
    this.#v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    this.#budget = budget;
    const v = this.#v;
    let end = b.length - 22;
    const stop = Math.max(0, end - 0xffff);
    while (end >= stop && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < stop || end < 0) throw broken();
    const count = v.getUint16(end + 10, true);
    let at = v.getUint32(end + 16, true);
    let length = v.getUint32(end + 12, true);
    if (at === 0xffffffff) {
      // ZIP64: Manche Programme schreiben es auch für kleine Dateien.
      const locator = end - 20;
      if (locator < 0 || v.getUint32(locator, true) !== 0x07064b50) throw broken();
      const wide = this.#wide(locator + 8);
      if (wide + 56 > locator || v.getUint32(wide, true) !== 0x06064b50) throw broken();
      length = this.#wide(wide + 40);
      at = this.#wide(wide + 48);
    }
    const dirEnd = at + length;
    if (count > MAX_ENTRIES || dirEnd > end) throw broken();
    const names = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (at + 46 > dirEnd || v.getUint32(at, true) !== 0x02014b50) throw broken();
      const nameLength = v.getUint16(at + 28, true);
      const next = at + 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (next > dirEnd) throw broken();
      const name = names.decode(b.subarray(at + 46, at + 46 + nameLength)).toLowerCase();
      const entry = {
        flags: v.getUint16(at + 8, true),
        method: v.getUint16(at + 10, true),
        packed: v.getUint32(at + 20, true),
        offset: v.getUint32(at + 42, true),
      };
      this.#widen(entry, at, at + 46 + nameLength, v.getUint16(at + 30, true));
      this.#entries.set(name, entry);
      at = next;
    }
  }

  /** 64-Bit-Zahl; außerhalb der Datei oder über 2^53 ist sie ohnehin falsch. */
  #wide(at: number): number {
    if (at + 8 > this.#b.length) throw broken();
    const n = Number(this.#v.getBigUint64(at, true));
    if (n > this.#b.length) throw broken();
    return n;
  }

  /** Größen mit 0xFFFFFFFF stehen im ZIP64-Zusatzfeld, in fester Reihenfolge: entpackt, gepackt, Lage. */
  #widen(e: Entry, head: number, extra: number, extraLength: number): void {
    const unpackedWide = this.#v.getUint32(head + 24, true) === 0xffffffff;
    if (e.packed !== 0xffffffff && e.offset !== 0xffffffff) return;
    for (let p = extra; p + 4 <= extra + extraLength; p += 4 + this.#v.getUint16(p + 2, true)) {
      if (this.#v.getUint16(p, true) !== 1) continue;
      let q = p + 4 + (unpackedWide ? 8 : 0);
      if (e.packed === 0xffffffff) {
        e.packed = this.#wide(q);
        q += 8;
      }
      if (e.offset === 0xffffffff) e.offset = this.#wide(q);
      return;
    }
    throw broken();
  }

  async read(path: string): Promise<Uint8Array | null> {
    const e = this.#entries.get(path.replace(/^\/+/, '').toLowerCase());
    if (!e) return null;
    const v = this.#v;
    if (e.flags & 1 || e.offset + 30 > this.#b.length || v.getUint32(e.offset, true) !== 0x04034b50) throw broken();
    const from = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
    if (from + e.packed > this.#b.length) throw broken();
    const data = this.#b.subarray(from, from + e.packed);
    if (e.method === 0) {
      this.#spend(data.length);
      return data;
    }
    if (e.method !== 8) throw broken();
    return this.#inflate(data);
  }

  #spend(bytes: number): void {
    this.#budget -= bytes;
    if (this.#budget < 0) throw tooBig();
  }

  async #inflate(data: Uint8Array): Promise<Uint8Array> {
    const reader = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      let r;
      try {
        r = await reader.read();
      } catch {
        throw broken();
      }
      if (r.done) break;
      total += r.value.length;
      try {
        this.#spend(r.value.length);
      } catch (e) {
        await reader.cancel().catch(() => undefined);
        throw e;
      }
      chunks.push(r.value);
    }
    const out = new Uint8Array(total);
    let p = 0;
    for (const c of chunks) {
      out.set(c, p);
      p += c.length;
    }
    return out;
  }
}
