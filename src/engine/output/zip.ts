export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Unkomprimiertes ZIP ohne Zeitstempel: gleiche Eingabe, gleiche Bytes. */
export function makeZip(files: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const items = files.map((f) => ({ name: enc.encode(f.name), data: f.data, crc: crc32(f.data) }));
  const localSize = items.reduce((a, f) => a + 30 + f.name.length + f.data.length, 0);
  const centralSize = items.reduce((a, f) => a + 46 + f.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const v = new DataView(out.buffer);
  let p = 0;
  let c = localSize;
  for (const f of items) {
    v.setUint32(c, 0x02014b50, true);
    v.setUint16(c + 4, 20, true);
    // Ab hier sind lokaler und zentraler Kopf gleich aufgebaut.
    const start = p;
    v.setUint32(p, 0x04034b50, true);
    for (const at of [p + 4, c + 6]) {
      v.setUint16(at, 20, true);
      v.setUint16(at + 2, 0x0800, true);
      v.setUint32(at + 10, f.crc, true);
      v.setUint32(at + 14, f.data.length, true);
      v.setUint32(at + 18, f.data.length, true);
      v.setUint16(at + 22, f.name.length, true);
    }
    v.setUint32(c + 42, start, true);
    out.set(f.name, p + 30);
    out.set(f.data, p + 30 + f.name.length);
    out.set(f.name, c + 46);
    p += 30 + f.name.length + f.data.length;
    c += 46 + f.name.length;
  }
  v.setUint32(c, 0x06054b50, true);
  v.setUint16(c + 8, items.length, true);
  v.setUint16(c + 10, items.length, true);
  v.setUint32(c + 12, centralSize, true);
  v.setUint32(c + 16, localSize, true);
  return out;
}
