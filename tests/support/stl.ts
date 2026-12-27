type V = [number, number, number];
export function cubeTriangles(s: number): [V, V, V][] {
  const p = (i: number): V => [i & 1 ? s : 0, i & 2 ? s : 0, i & 4 ? s : 0];
  // Von außen gegen den Uhrzeigersinn.
  return [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].flatMap(([a, b, c, d]): [V, V, V][] => [[p(a!), p(b!), p(c!)], [p(a!), p(c!), p(d!)]]);
}
export function binaryStl(triangles: [V, V, V][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(84 + triangles.length * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, triangles.length, true);
  triangles.forEach((t, i) => t.flat().forEach((v, k) => view.setFloat32(96 + i * 50 + k * 4, v, true)));
  return out;
}
