import type { Paper, Transform } from '../../engine/types.ts';
import type { Camera } from './camera.ts';
import { type Box, compose, css, grow, IDENTITY, intersect, invert, near, overlaps, transformBox, union } from './geometry.ts';
import { type Chunk, type SceneItem, shapeOf, sheetBox } from './scene.ts';

export interface Colors {
  ruling: string;
}
interface Picture {
  canvas: HTMLCanvasElement;
  camera: Camera;
  /** Gezeichneter Ausschnitt in CSS-Pixeln unter `camera`. */
  region: Box | null;
  items: readonly SceneItem[];
  paper: Paper | null;
  dpr: number;
  colors: Colors;
}
interface Job {
  picture: Picture;
  steps: Generator<number>;
}

/** Höchstens so viele Gerätepixel je Fläche, darüber wird der Rand kleiner und zuletzt die Auflösung. */
const MAX_PIXELS = 12e6;
const same = (a: SceneItem, b: SceneItem): boolean => a === b || (a.id === b.id && a.groups === b.groups && a.color === b.color && a.width === b.width);

/** Dünner als das wird keine Linie: Ein Blatt in Daumengröße soll noch wie beschrieben aussehen. */
const HAIRLINE = 0.6;

function* paint(ctx: CanvasRenderingContext2D, p: Picture): Generator<number> {
  const { camera: c, region, dpr } = p;
  if (!region) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
  const base: Transform = { x: (c.x - region.minX) * dpr, y: (c.y - region.minY) * dpr, scale: c.scale * dpr, rotation: 0 };
  ctx.lineCap = ctx.lineJoin = 'round';
  if (p.paper && p.paper.ruling !== 'none') yield* ruling(ctx, p, base);
  for (const item of p.items) {
    const t = compose(base, item.transform);
    const a = (t.rotation * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a) * t.scale, Math.sin(a) * t.scale];
    ctx.setTransform(cos, sin, -sin, cos, t.x, t.y);
    const toRegion = compose({ x: c.x, y: c.y, scale: c.scale, rotation: 0 }, item.transform);
    const reach = grow(region, item.width * c.scale);
    for (const k of shapeOf(item.groups).chunks as Chunk[]) {
      if (!overlaps(transformBox(k.box, toRegion), reach)) continue;
      ctx.strokeStyle = k.color ?? item.color;
      ctx.lineWidth = Math.max(k.width ?? item.width, HAIRLINE / c.scale) / item.transform.scale;
      ctx.stroke(k.path);
      yield k.points;
    }
  }
}

function* ruling(ctx: CanvasRenderingContext2D, p: Picture, base: Transform): Generator<number> {
  const { w, h, ruling: kind, rulingSpacing: gap, rulingTop: top } = p.paper!;
  if (gap * p.camera.scale < 3) return;
  ctx.setTransform(base.scale, 0, 0, base.scale, base.x, base.y);
  ctx.strokeStyle = ctx.fillStyle = p.colors.ruling;
  ctx.lineWidth = Math.max(0.25, HAIRLINE / p.camera.scale);
  ctx.beginPath();
  const first = kind === 'lined' ? top : top % gap;
  const left = (w % gap) / 2;
  for (let y = first; y <= h + 1e-6; y += gap) {
    if (kind !== 'dots') {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    } else
      for (let x = left; x <= w; x += gap) {
        ctx.moveTo(x + 0.3, y);
        ctx.arc(x, y, 0.3, 0, 7);
      }
  }
  if (kind === 'grid')
    for (let x = left; x <= w; x += gap) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
  if (kind === 'dots') ctx.fill();
  else ctx.stroke();
  yield 200;
}

/**
 * Eine Schicht Tinte. Es gibt immer ein fertiges Bild; ändert sich der Ausschnitt, bewegt CSS dieses Bild sofort mit,
 * während im zweiten Canvas in kleinen Schritten ein scharfes entsteht. Dann tauschen beide. Kleine Zeichnungen
 * werden im selben Bild fertig, große halten die Bildrate.
 */
export class Surface {
  readonly host = document.createElement('div');
  private shown: Picture;
  private spare: HTMLCanvasElement;
  private job: Job | null = null;
  items: readonly SceneItem[] = [];
  paper: Paper | null = null;

  constructor() {
    this.host.className = 'ui-ink-layer';
    const make = (): HTMLCanvasElement => this.host.appendChild(document.createElement('canvas'));
    this.spare = make();
    this.shown = { canvas: make(), camera: { x: 0, y: 0, scale: 1 }, region: null, items: [], paper: null, dpr: 0, colors: { ruling: '' } };
    this.spare.hidden = this.shown.canvas.hidden = true;
  }

  /** Gemeinsame Bewegung aller Ebenen seit dem fertigen Bild; null, wenn sie sich verschieden bewegt haben. */
  private moved(): Transform | null {
    const was = this.shown.items;
    if (was.length !== this.items.length) return null;
    let by: Transform | null = null;
    for (const [i, item] of this.items.entries()) {
      if (!same(item, was[i]!)) return null;
      const m = item.transform === was[i]!.transform ? IDENTITY : compose(item.transform, invert(was[i]!.transform));
      if (by && !near(by, m, 1e-4)) return null;
      by = m;
    }
    // Die Lineatur steckt im selben Bild und darf nicht mitwandern.
    return by && this.paper && this.paper.ruling !== 'none' && !near(by, IDENTITY, 1e-4) ? null : (by ?? IDENTITY);
  }

  private region(c: Camera, w: number, h: number, dpr: number): { region: Box | null; dpr: number } {
    const content = union([...this.items.flatMap((i) => (sheetBox(i) ? [grow(sheetBox(i)!, i.width)] : [])), ...(this.paper && this.paper.ruling !== 'none' ? [{ minX: 0, minY: 0, maxX: this.paper.w, maxY: this.paper.h }] : [])]);
    if (!content) return { region: null, dpr };
    const onScreen = grow(transformBox(content, { x: c.x, y: c.y, scale: c.scale, rotation: 0 }), 2);
    let margin = Math.max(w, h) * 0.3;
    for (;;) {
      const r = intersect(onScreen, grow({ minX: 0, minY: 0, maxX: w, maxY: h }, margin));
      if (!r) return { region: null, dpr };
      const region = { minX: Math.floor(r.minX), minY: Math.floor(r.minY), maxX: Math.ceil(r.maxX), maxY: Math.ceil(r.maxY) };
      const area = (region.maxX - region.minX) * (region.maxY - region.minY);
      if (area * dpr * dpr <= MAX_PIXELS) return { region, dpr };
      if (margin > 40) margin *= 0.6;
      else return { region, dpr: Math.sqrt(MAX_PIXELS / area) };
    }
  }

  /** Stimmt das fertige Bild noch? Verschieben allein braucht erst ein neues, wenn der Rand ins Bild kommt. */
  private stale(c: Camera, w: number, h: number, dpr: number, colors: Colors): boolean {
    const s = this.shown;
    const moved = this.moved();
    if (!moved || s.paper !== this.paper || !s.dpr || s.colors.ruling !== colors.ruling) return true;
    if (c.scale !== s.camera.scale || Math.abs(moved.scale - 1) > 1e-6 || moved.rotation !== 0) return true;
    const now = this.region(c, w, h, dpr);
    if (!now.region) return false;
    if (!s.region || s.dpr !== now.dpr) return true;
    const by = { x: c.x - s.camera.x + moved.x * c.scale, y: c.y - s.camera.y + moved.y * c.scale };
    const have = { minX: s.region.minX + by.x, minY: s.region.minY + by.y, maxX: s.region.maxX + by.x, maxY: s.region.maxY + by.y };
    const need = intersect(now.region, grow({ minX: 0, minY: 0, maxX: w, maxY: h }, 32));
    if (!need) return false;
    return need.minX < have.minX - 0.5 || need.minY < have.minY - 0.5 || need.maxX > have.maxX + 0.5 || need.maxY > have.maxY + 0.5 || by.x % (1 / dpr) !== 0 || by.y % (1 / dpr) !== 0;
  }

  /** Ein Bild weiter. `points` begrenzt, wie viel gezeichnet wird. `extra` bewegt die Schicht zusätzlich (Federn). Liefert, ob noch Arbeit offen ist. */
  frame(c: Camera, w: number, h: number, dpr: number, colors: Colors, points: number, extra: Transform = IDENTITY): { busy: boolean; drawn: number } {
    let drawn = 0;
    if (!this.job && this.stale(c, w, h, dpr, colors)) this.begin(c, w, h, dpr, colors);
    if (this.job) {
      const until = performance.now() + 5;
      let step = this.job.steps.next();
      while (!step.done) {
        drawn += step.value;
        if (drawn >= points || performance.now() > until) break;
        step = this.job.steps.next();
      }
      if (step.done) {
        const { picture } = this.job;
        this.job = null;
        this.spare = this.shown.canvas;
        this.shown = picture;
        picture.canvas.hidden = !picture.region;
        this.spare.hidden = true;
      }
    }
    this.place(c, extra);
    return { busy: this.job !== null || this.stale(c, w, h, dpr, colors), drawn };
  }

  private begin(c: Camera, w: number, h: number, wanted: number, colors: Colors): void {
    const { region, dpr } = this.region(c, w, h, wanted);
    const canvas = this.spare;
    if (region) {
      const [pw, ph] = [Math.max(1, Math.round((region.maxX - region.minX) * dpr)), Math.max(1, Math.round((region.maxY - region.minY) * dpr))];
      if (canvas.width !== pw || canvas.height !== ph) Object.assign(canvas, { width: pw, height: ph });
      Object.assign(canvas.style, { width: `${region.maxX - region.minX}px`, height: `${region.maxY - region.minY}px` });
    }
    const picture: Picture = { canvas, camera: { ...c }, region, items: this.items, paper: this.paper, dpr, colors: { ...colors } };
    this.job = { picture, steps: paint(canvas.getContext('2d')!, picture) };
  }

  /** Legt das fertige Bild dorthin, wo sein Inhalt jetzt hingehört. */
  private place(c: Camera, extra: Transform): void {
    const { canvas, camera: was, region } = this.shown;
    if (!region) return;
    const now: Transform = { x: c.x, y: c.y, scale: c.scale, rotation: 0 };
    const moved = this.moved() ?? IDENTITY;
    const t = compose(compose(compose(compose(now, extra), moved), invert({ x: was.x, y: was.y, scale: was.scale, rotation: 0 })), { x: region.minX, y: region.minY, scale: 1, rotation: 0 });
    canvas.style.transform = css(t);
  }

  /** Gibt den Bildspeicher frei, wenn die Schicht leer bleibt. */
  release(): void {
    this.job = null;
    this.items = [];
    for (const c of [this.shown.canvas, this.spare]) Object.assign(c, { width: 0, height: 0, hidden: true });
    this.shown = { ...this.shown, region: null, items: [], dpr: 0 };
  }
}
