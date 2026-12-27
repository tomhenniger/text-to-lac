declare module 'opentype.js' {
  interface Box {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }
  interface OtGlyph {
    advanceWidth?: number;
    getBoundingBox(): Box;
    getPath(x: number, y: number, size: number): { commands: { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }[] };
  }
  interface OtFont {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    tables: { cmap?: { glyphIndexMap: Record<string, number> } };
    charToGlyph(c: string): OtGlyph;
  }
  export function parse(buffer: ArrayBuffer): OtFont;
}
