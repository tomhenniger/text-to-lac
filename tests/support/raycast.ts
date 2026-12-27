import type { Camera } from '../../src/engine/model3d/camera.ts';
import type { Mesh } from '../../src/engine/model3d/mesh.ts';

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Unabhängige Referenz: Strahlen im Raum gegen jedes einzelne Dreieck (Möller-Trumbore), ohne Raster, ohne
 * Projektion und ohne eine Zeile aus der Engine. Langsam, dafür leicht nachzuprüfen.
 */
export class RayCaster {
  readonly mesh: Mesh;
  readonly eye: V | null;
  readonly toward: V;
  constructor(mesh: Mesh, camera: Camera) {
    this.mesh = mesh;
    this.toward = [...camera.toward];
    const c = [0, 1, 2].map((k) => (mesh.min[k]! + mesh.max[k]!) / 2) as V;
    const far = (camera.distance ?? 0) * mesh.size;
    this.eye = camera.distance === null ? null : [c[0] + camera.toward[0] * far, c[1] + camera.toward[1] * far, c[2] + camera.toward[2] * far];
  }

  vertex(i: number): V {
    return [this.mesh.pos[i * 3]!, this.mesh.pos[i * 3 + 1]!, this.mesh.pos[i * 3 + 2]!];
  }

  /** Größter Abstand vor dem Punkt, in dem der Blick auf eine Fläche trifft; 0 = freie Sicht. */
  covered(p: V, skip: (t: number) => boolean): number {
    const dir: V = this.eye ? sub(this.eye, p) : this.toward;
    const l = Math.sqrt(dot(dir, dir));
    const d: V = [dir[0] / l, dir[1] / l, dir[2] / l];
    const max = this.eye ? l : Infinity;
    let far = 0;
    const { tri } = this.mesh;
    for (let t = 0; t < tri.length / 3; t++) {
      if (skip(t)) continue;
      const a = this.vertex(tri[t * 3]!);
      const e1 = sub(this.vertex(tri[t * 3 + 1]!), a);
      const e2 = sub(this.vertex(tri[t * 3 + 2]!), a);
      const h = cross(d, e2);
      const det = dot(e1, h);
      if (Math.abs(det) < 1e-12) continue;
      const s = sub(p, a);
      const u = dot(s, h) / det;
      if (u < 0 || u > 1) continue;
      const q = cross(s, e1);
      const v = dot(d, q) / det;
      if (v < 0 || u + v > 1) continue;
      const hit = dot(e2, q) / det;
      if (hit > far && hit < max) far = hit;
    }
    return far;
  }
}
