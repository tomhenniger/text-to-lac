/** Spielfigur zum Ausprobieren: ein gedrehtes Profil als STL, in mm. */
const PROFILE: readonly (readonly [r: number, z: number])[] = [[0, 0], [15, 0], [15, 3], [13.5, 5], [13.5, 7], [11, 9], [8.5, 13], [7, 19], [6, 26], [5.6, 31], [9, 32.5], [9, 34], [6, 35.5]];
const [HEAD, AT] = [8.5, 41.5];

export function figure(name: string): File {
  const head = Array.from({ length: 14 }, (_, i) => -0.76 + (i * (Math.PI / 2 + 0.76)) / 13).map((a): [number, number] => [HEAD * Math.cos(a), AT + HEAD * Math.sin(a)]);
  const line = [...PROFILE, ...head.slice(0, -1), [0, AT + HEAD] as const];
  const N = 64;
  const at = ([r, z]: readonly [number, number], k: number): number[] => [r * Math.cos((2 * Math.PI * k) / N), r * Math.sin((2 * Math.PI * k) / N), z];
  const faces: number[][] = [];
  for (let i = 0; i + 1 < line.length; i++)
    for (let k = 0; k < N; k++) {
      const [a, b, c, d] = [at(line[i]!, k), at(line[i]!, k + 1), at(line[i + 1]!, k + 1), at(line[i + 1]!, k)];
      if (line[i]![0] > 0) faces.push([...a!, ...b!, ...c!]);
      if (line[i + 1]![0] > 0) faces.push([...a!, ...c!, ...d!]);
    }
  const view = new DataView(new ArrayBuffer(84 + faces.length * 50));
  view.setUint32(80, faces.length, true);
  faces.forEach((f, i) => f.forEach((v, k) => view.setFloat32(84 + i * 50 + 12 + k * 4, v, true)));
  return new File([view], name);
}
