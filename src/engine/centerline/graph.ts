import type { Point, Stroke } from '../types.ts';
import { type Mask, neighbours } from './mask.ts';

export interface GraphNode {
  x: number;
  y: number;
  /** Halbe Tintenbreite am Knoten. */
  r: number;
  end: boolean;
  /** Spitze einer scharfen Ecke, in der das Skelett zu kurz greift. */
  tip?: Point;
}
export interface GraphEdge {
  a: number;
  b: number;
  /** Vom Knoten a zum Knoten b, Pixelmitten. */
  pts: Stroke;
}
export interface SkeletonGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Ringe ohne Kreuzung; erster und letzter Punkt sind gleich. */
  loops: Stroke[];
}

/** Zerlegt ein ein Pixel breites Skelett in Kreuzungen, Enden und die Linien dazwischen. */
export function buildGraph(skeleton: Mask, radius: Float32Array): SkeletonGraph {
  const { data, w } = skeleton;
  const N = neighbours(w);
  const nodeOf = new Int32Array(data.length).fill(-1);
  const near = (i: number): number[] => N.map((n) => i + n).filter((j) => data[j]);
  const at = (i: number): Point => [(i % w) + 0.5, Math.floor(i / w) + 0.5];
  const pixels: number[] = [];
  for (let i = 0; i < data.length; i++) if (data[i]) pixels.push(i);

  const nodes: GraphNode[] = [];
  const members: number[][] = [];
  const degree = new Map(pixels.map((i) => [i, near(i).length]));
  for (const i of pixels) {
    if (degree.get(i) === 2 || nodeOf[i]! >= 0) continue;
    const id = nodes.length;
    const group = [i];
    nodeOf[i] = id;
    const end = degree.get(i)! < 2;
    if (!end)
      for (let k = 0; k < group.length; k++)
        for (const j of near(group[k]!))
          if (degree.get(j)! > 2 && nodeOf[j]! < 0) {
            nodeOf[j] = id;
            group.push(j);
          }
    const pts = group.map(at);
    nodes.push({
      x: pts.reduce((s, p) => s + p[0], 0) / pts.length,
      y: pts.reduce((s, p) => s + p[1], 0) / pts.length,
      r: Math.max(...group.map((j) => radius[j]!)),
      end,
    });
    members.push(group);
  }

  const edges: GraphEdge[] = [];
  const used = new Uint8Array(data.length);
  members.forEach((group, a) => {
    for (const s of group)
      for (const first of near(s)) {
        const direct = nodeOf[first]!;
        if (direct >= 0) {
          // Zwei Knoten ohne Zwischenpixel; nur einmal zählen.
          if (direct > a) edges.push({ a, b: direct, pts: [at(s), at(first)] });
          continue;
        }
        if (used[first]) continue;
        const pts = [at(s)];
        let prev = s;
        let cur = first;
        for (;;) {
          used[cur] = 1;
          pts.push(at(cur));
          // Direkt neben der Kreuzung kann ein Linienpixel zwei ihrer Pixel berühren; das ist noch keine Schlaufe.
          const next = near(cur).find((j) => j !== prev && !(nodeOf[j]! >= 0 ? pts.length === 2 && nodeOf[j] === a : used[j]));
          if (next === undefined) break;
          prev = cur;
          cur = next;
          if (nodeOf[cur]! >= 0) {
            pts.push(at(cur));
            break;
          }
        }
        const b = nodeOf[cur]!;
        if (b >= 0) edges.push({ a, b, pts });
      }
  });

  const loops: Stroke[] = [];
  for (const i of pixels) {
    if (used[i] || nodeOf[i]! >= 0) continue;
    const pts: Stroke = [];
    let cur: number | undefined = i;
    while (cur !== undefined) {
      used[cur] = 1;
      pts.push(at(cur));
      cur = near(cur).find((j) => !used[j]);
    }
    if (pts.length > 2) loops.push([...pts, pts[0]!]);
  }
  return { nodes, edges, loops };
}
