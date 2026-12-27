import type { Box } from '../../engine/geometry.ts';
import type { PlotGroup, Violation } from '../../engine/output/guard.ts';
import { sheetToMat } from '../../engine/geometry.ts';
import type { Paper, Point, Stroke } from '../../engine/types.ts';
import { paperBox, type Plan } from './plan.ts';

export interface Scene {
  plan: Plan;
  paper: Paper;
  /** Erreichbarer Bereich auf der Matte in mm. */
  area: Box;
  violations: readonly Violation[];
  label: string;
}

const HEAD = 11;
const trace = (ctx: CanvasRenderingContext2D, s: Stroke, to = s.length): void => {
  ctx.moveTo(s[0]![0], s[0]![1]);
  for (let i = 1; i < to; i++) ctx.lineTo(s[i]![0], s[i]![1]);
};
const inkOf = (ctx: CanvasRenderingContext2D, g: PlotGroup): void => {
  ctx.strokeStyle = g.color;
  ctx.lineWidth = g.penWidth;
};

/** Zeichnet die Simulation: fester Grund, fertige Striche, dazu je Bild nur der laufende Strich und der Stiftkopf. */
export class SimulationCanvas {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base = document.createElement('canvas');
  private readonly ink = document.createElement('canvas');
  private scene: Scene | null = null;
  private scale = 1;
  private origin: Point = [0, 0];
  private dpr = 1;
  /** Ragt das Blatt oben über den Bereich hinaus, steht dessen Maß darunter. */
  private below = false;
  /** Bis hierher liegt die Tinte schon auf `ink`. */
  private done = { group: 0, stroke: 0 };
  private readonly el: HTMLCanvasElement;
  constructor(el: HTMLCanvasElement) {
    this.el = el;
    this.ctx = el.getContext('2d')!;
  }

  set(scene: Scene): void {
    this.scene = scene;
    const { paper, area } = scene;
    const [w, h] = [this.el.clientWidth, this.el.clientHeight];
    if (!w || !h) return;
    this.dpr = devicePixelRatio;
    for (const c of [this.el, this.base, this.ink]) Object.assign(c, { width: Math.round(w * this.dpr), height: Math.round(h * this.dpr) });
    const p = paperBox(paper);
    const all = { minX: Math.min(p.minX, area.minX), minY: Math.min(p.minY, area.minY), maxX: Math.max(p.maxX, area.maxX), maxY: Math.max(p.maxY, area.maxY) };
    this.below = p.minY < area.minY - 1;
    const pad = w < 500 ? 14 : 28;
    this.scale = Math.max(0.05, Math.min((w - 2 * pad) / (all.maxX - all.minX), (h - 2 * pad - 14) / (all.maxY - all.minY)));
    this.origin = [(w - (all.maxX + all.minX) * this.scale) / 2, (h + (this.below ? -14 : 14) - (all.maxY + all.minY) * this.scale) / 2];
    this.ground(scene);
    this.restart();
  }

  private mm(ctx: CanvasRenderingContext2D): void {
    const k = this.scale * this.dpr;
    ctx.setTransform(k, 0, 0, k, this.origin[0] * this.dpr, this.origin[1] * this.dpr);
    ctx.lineCap = ctx.lineJoin = 'round';
  }
  private color(name: string): string {
    return getComputedStyle(this.el).getPropertyValue(`--color-${name}`).trim();
  }

  private ground({ plan, paper, area, violations, label }: Scene): void {
    const ctx = this.base.getContext('2d')!;
    this.mm(ctx);
    const px = 1 / this.scale;
    const to = sheetToMat(paper);
    const sheet = ([[0, 0], [paper.w, 0], [paper.w, paper.h], [0, paper.h]] as Point[]).map(to);
    const outline = (): void => {
      ctx.beginPath();
      sheet.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](...q));
      ctx.closePath();
    };
    ctx.save();
    outline();
    Object.assign(ctx, { shadowColor: 'rgb(20 25 22 / 0.34)', shadowBlur: 14 * this.dpr, shadowOffsetY: 4 * this.dpr, fillStyle: this.color('papier') });
    ctx.fill();
    ctx.restore();

    const bad = new Map(violations.map((v) => [v.group, new Set(v.strokes)]));
    if (bad.size) {
      // Unerreichbarer Teil des Blatts: rot getönt und schraffiert.
      ctx.save();
      outline();
      ctx.clip();
      ctx.beginPath();
      ctx.rect(-1000, -1000, 3000, 3000);
      ctx.rect(area.minX, area.minY, area.maxX - area.minX, area.maxY - area.minY);
      ctx.clip('evenodd');
      ctx.fillStyle = this.color('tinte-rot');
      ctx.globalAlpha = 0.07;
      ctx.fillRect(-1000, -1000, 3000, 3000);
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = this.color('tinte-rot');
      ctx.lineWidth = px;
      ctx.beginPath();
      const b = paperBox(paper);
      const h = b.maxY - b.minY;
      for (let x = b.minX - h; x < b.maxX; x += 4) {
        ctx.moveTo(x, b.maxY);
        ctx.lineTo(x + h, b.minY);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    // Wer zu wenig Platz hat, sieht das Blatt gesperrt schon fertig; sonst liegt Künftiges blass darunter.
    ctx.globalAlpha = bad.size ? 1 : 0.14;
    plan.groups.forEach((g, gi) => {
      const red = bad.get(gi);
      inkOf(ctx, g);
      ctx.beginPath();
      g.strokes.forEach((s, i) => !red?.has(i) && trace(ctx, s));
      ctx.stroke();
      if (!red) return;
      ctx.strokeStyle = this.color('tinte-rot');
      ctx.beginPath();
      g.strokes.forEach((s, i) => red.has(i) && s.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])) && trace(ctx, s));
      ctx.stroke();
    });
    ctx.restore();

    ctx.strokeStyle = this.color('schrift');
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.25 * px;
    ctx.setLineDash([6 * px, 5 * px]);
    ctx.lineCap = 'butt';
    ctx.strokeRect(area.minX, area.minY, area.maxX - area.minX, area.maxY - area.minY);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.color('schrift');
    ctx.font = `${12 * px}px "Source Sans 3", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(label, area.maxX, this.below ? area.maxY + 17 * px : area.minY - 7 * px);
  }

  private restart(): void {
    this.done = { group: 0, stroke: 0 };
    const ctx = this.ink.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.ink.width, this.ink.height);
    this.mm(ctx);
  }

  draw(time: number): void {
    const { scene, ctx } = this;
    if (!scene || !this.el.width) return;
    const { plan, violations } = scene;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.el.width, this.el.height);
    ctx.drawImage(this.base, 0, 0);
    if (violations.length || !plan.groups.length) return;

    const finished = time >= plan.line.duration;
    const now = plan.line.at(time);
    const upTo = finished ? { group: plan.groups.length, stroke: 0 } : now;
    if (upTo.group < this.done.group || (upTo.group === this.done.group && upTo.stroke < this.done.stroke)) this.restart();
    const ink = this.ink.getContext('2d')!;
    while (this.done.group < upTo.group || (this.done.group === upTo.group && this.done.stroke < upTo.stroke)) {
      const g = plan.groups[this.done.group]!;
      const end = this.done.group < upTo.group ? g.strokes.length : upTo.stroke;
      inkOf(ink, g);
      ink.beginPath();
      for (let i = this.done.stroke; i < end; i++) trace(ink, g.strokes[i]!);
      ink.stroke();
      this.done = this.done.group < upTo.group ? { group: this.done.group + 1, stroke: 0 } : { ...this.done, stroke: end };
    }
    ctx.drawImage(this.ink, 0, 0);
    if (finished) return;

    this.mm(ctx);
    const px = 1 / this.scale;
    const g = plan.groups[now.group]!;
    const s = g.strokes[now.stroke]!;
    if (now.down) {
      inkOf(ctx, g);
      ctx.beginPath();
      trace(ctx, s, now.point + 1);
      ctx.lineTo(now.x, now.y);
      ctx.stroke();
    } else {
      // Leerfahrt: gestrichelt zum nächsten Strich.
      ctx.strokeStyle = this.color('akzent');
      ctx.lineWidth = 1.25 * px;
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.beginPath();
      ctx.moveTo(now.x, now.y);
      ctx.lineTo(...s[0]!);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const r = HEAD * px;
    ctx.strokeStyle = ctx.fillStyle = this.color('akzent');
    ctx.lineWidth = 2 * px;
    ctx.beginPath();
    ctx.arc(now.x, now.y, r, 0, 7);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      ctx.moveTo(now.x + dx * r, now.y + dy * r);
      ctx.lineTo(now.x + dx * r * 1.8, now.y + dy * r * 1.8);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(now.x, now.y, 2.2 * px, 0, 7);
    ctx.fill();
  }
}
