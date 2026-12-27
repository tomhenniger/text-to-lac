import { EngineError } from '../errors.ts';
import type { Job } from '../job.ts';
import { floats, ints, isSpace, parseNumber } from './bytes.ts';
import { badNumbers, emptyModel, MAX_TRIANGLES, type Soup, tooManyTriangles } from './mesh.ts';

const badIndex = (): EngineError =>
  new EngineError('obj-index', {
    de: 'Die OBJ-Datei verweist auf Punkte, die es nicht gibt.',
    en: 'The OBJ file refers to points that do not exist.',
  });

const LF = 10;
const BACKSLASH = 92;
const SLASH = 47;

/** Liest nur Punkte (`v`) und Flächen (`f`); Materialien und Verweise auf andere Dateien bleiben unbeachtet. */
export function* parseObj(b: Uint8Array): Job<Soup> {
  const pos = floats();
  const tri = ints();
  const n = b.length;
  let i = 0;
  let checked = 0;
  // Nächstes Wort der Zeile; false am Zeilenende. Ein Backslash davor setzt die Zeile fort.
  let from = 0;
  const next = (): boolean => {
    while (i < n && b[i] !== LF && (isSpace(b[i]!) || b[i] === BACKSLASH)) {
      if (b[i] === BACKSLASH) while (i < n && b[i] !== LF) i++;
      i++;
    }
    from = i;
    while (i < n && !isSpace(b[i]!)) i++;
    return i > from;
  };
  const index = (): number => {
    let end = from;
    while (end < i && b[end] !== SLASH) end++;
    const v = parseNumber(b, from, end);
    const count = pos.length / 3;
    const at = v < 0 ? count + v : v - 1;
    if (!Number.isInteger(v) || at < 0) throw badIndex();
    return at;
  };
  while (i < n) {
    if (i - checked > 1 << 19) {
      checked = i;
      yield i / n;
    }
    if (next() && i - from === 1) {
      if (b[from] === 118) {
        for (let k = 0; k < 3; k++) {
          const value = next() ? parseNumber(b, from, i) : NaN;
          if (!Number.isFinite(value)) throw badNumbers();
          pos.push(value);
        }
        if (pos.length > MAX_TRIANGLES * 9) throw tooManyTriangles(pos.length / 9);
      } else if (b[from] === 102) {
        let first = -1;
        let last = -1;
        while (next()) {
          const at = index();
          if (last >= 0) {
            tri.push(first);
            tri.push(last);
            tri.push(at);
            if (tri.length > MAX_TRIANGLES * 3) throw tooManyTriangles(tri.length / 3);
          }
          if (first < 0) first = at;
          else last = at;
        }
      }
    }
    while (i < n && b[i] !== LF) i++;
    i++;
  }
  if (!tri.length) throw emptyModel();
  const corners = pos.length / 3;
  const faces = tri.done();
  // Flächen dürfen auf spätere Punkte zeigen, deshalb erst hier prüfen.
  for (const v of faces) if (v >= corners) throw badIndex();
  return { pos: pos.done(), tri: faces };
}
