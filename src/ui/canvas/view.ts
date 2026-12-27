import { clamp } from '../../engine/geometry.ts';
import type { Paper, Point, Transform } from '../../engine/types.ts';
import { easing, ms, reducedMotion, Spring } from '../motion.ts';
import { type Camera, fit, type Insets, keepVisible, MAX_SCALE, MIN_SCALE, nextStop, toScreen, toSheet, zoomAt } from './camera.ts';
import { type Box, compose, IDENTITY, invert, near } from './geometry.ts';
import { drawChrome } from './chrome.ts';
import type { SceneItem } from './scene.ts';
import { Surface } from './surface.ts';

export interface Guides {
  x: readonly number[];
  y: readonly number[];
}
export interface ToolEvent {
  /** Stelle auf dem Blatt in mm. */
  point: Point;
  /** Stelle in der Zeichenfläche in CSS-Pixeln. */
  screen: Point;
  /** Alle Stellen seit dem letzten Ereignis; der Stift liefert mehr als eine je Bild. */
  path: Point[];
  pressure: number;
  pointer: 'mouse' | 'pen' | 'touch';
  shift: boolean;
  alt: boolean;
  mod: boolean;
  /** Zweiter Klick kurz hintereinander. */
  double: boolean;
}
export interface Paint {
  ctx: CanvasRenderingContext2D;
  view: SheetView;
  /** mm → CSS-Pixel der Zeichenfläche. */
  px(p: Point): Point;
  /** Farbe aus theme.css: `color('akzent')`. */
  color(name: string): string;
}
/** Zeichnet über dem Blatt, in CSS-Pixeln: Markierungen, Vorschauen, Hinweise eines Features. */
export type Overlay = (p: Paint) => void;

export interface CanvasTool {
  id: string;
  cursor?: string | ((e: ToolEvent | null, view: SheetView) => string);
  /** Ein Finger schiebt das Blatt, sobald ein Stift benutzt wurde. Für alle Werkzeuge, die zeichnen. */
  draws?: boolean;
  /** `false` heißt: nicht meins, dann verschiebt der Finger das Blatt. */
  down?(e: ToolEvent, view: SheetView): boolean | undefined;
  move?(e: ToolEvent, view: SheetView): void;
  up?(e: ToolEvent, view: SheetView): void;
  /** Escape, zweiter Finger oder Fensterwechsel mitten in der Geste. */
  cancel?(view: SheetView): void;
  hover?(e: ToolEvent, view: SheetView): void;
  /** Finger kurz auf eine Stelle, die `down` nicht wollte. */
  tap?(e: ToolEvent, view: SheetView): void;
  /** `true`, wenn die Taste verbraucht ist. */
  key?(e: KeyboardEvent, view: SheetView): boolean;
  draw?: Overlay;
}

export type TransformKind = 'move' | 'scale' | 'rotate';
export type Phase = 'move' | 'end' | 'cancel';
export interface ViewProps {
  paper: Paper;
  items: readonly SceneItem[];
  selection: readonly string[];
  tool: CanvasTool;
  insets: Insets;
  /** Eingepasst füllt das Blatt die Breite und wird unten angeschnitten, für das Telefon. */
  fillWidth?: boolean;
  /** Diese Ebenen liegen auf einer eigenen Schicht, solange sie sich bewegen, etwa beim Ziehen am Zahlenfeld. */
  lifted?: readonly string[];
  guides?: Guides;
  showGuides?: boolean;
  snap?: boolean;
  rulers?: boolean;
  overlays?: readonly Overlay[];
  /** Nichts lässt sich anfassen, nur ansehen. */
  readOnly?: boolean;
  onSelect?: (ids: string[]) => void;
  /** Doppelklick, etwa um Text zu bearbeiten. */
  onActivate?: (id: string) => void;
  onTransform?: (next: ReadonlyMap<string, Transform>, kind: TransformKind, phase: Phase) => void;
  /** Seitlicher Griff einer Ebene mit `resizable`: neuer Rahmen in Ebenen-mm. */
  onResize?: (id: string, frame: Box, phase: Phase) => void;
  onGuides?: (guides: Guides, phase: Phase) => void;
}

export const RULER = 18;
const NO_GUIDES: Guides = { x: [], y: [] };
type Animation = (now: number) => Camera | null;
interface Finger {
  at: Point;
  start: Point;
}

/** Die Zeichenfläche ohne React: Kamera, Schichten, Gesten. React reicht nur Eigenschaften hinein. */
export class SheetView {
  readonly host = document.createElement('div');
  readonly sheet = document.createElement('div');
  readonly overlay = document.createElement('canvas');
  private readonly base = new Surface();
  private readonly lift = new Surface();
  private readonly listeners = new Set<() => void>();
  private readonly colors = new Map<string, string>();
  props: ViewProps | null = null;
  /** Kamera auf ganzen Gerätepixeln, wie gezeichnet wird. */
  camera: Camera = { x: 0, y: 0, scale: 1 };
  /** Dieselbe ungerundet: Rechnen mit gerundeten Werten ließe die Stelle unter dem Zeiger wandern. */
  private exact: Camera = this.camera;
  w = 0;
  h = 0;
  /** Zeiger auf dem Blatt in mm, null außerhalb. */
  pointer: Point | null = null;

  private dpr = 1;
  private frameId = 0;
  private last = 0;
  private points = 8000;
  private animation: Animation | null = null;
  private fitted: Box | 'sheet' | 'whole' | null = 'sheet';
  private readonly fingers = new Map<number, Finger>();
  private pinch: { camera: Camera; mid: Point; distance: number } | null = null;
  private mode: 'none' | 'tool' | 'pan' | 'guide' = 'none';
  private hand = false;
  private penSeen = false;
  private speed: { at: number; p: Point; v: Point; z: number; scale: number } | null = null;
  private click: { at: number; p: Point; start: Point | null } = { at: 0, p: [0, 0], start: null };
  private hovered: ToolEvent | null = null;
  private liftIds: readonly string[] = [];
  private dropping = false;
  /** Federnder Rest beim Einrasten, in mm. */
  private readonly offset = { x: new Spring(0), y: new Spring(0) };
  private glide: { from: Transform; start: number; ids: readonly string[] } | null = null;
  flashing: { ids: readonly string[]; start: number } | null = null;
  guide: { axis: 'x' | 'y'; at: number; from: Guides } | null = null;

  constructor() {
    this.host.className = 'ui-canvas';
    this.host.tabIndex = 0;
    this.sheet.className = 'ui-sheet';
    this.overlay.className = 'ui-overlay';
    this.host.append(this.sheet, this.base.host, this.lift.host, this.overlay);
  }

  /** Hängt sich an die Seite. Gegenstück: `detach`. */
  attach(): () => void {
    const stop = new AbortController();
    const { signal } = stop;
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void, options: AddEventListenerOptions = {}): void => this.host.addEventListener(type, f, { signal, ...options });
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(this.host);
    const theme = new MutationObserver(() => {
      this.colors.clear();
      this.schedule();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] });
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.moveTo(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.cancelled(e));
    on('pointerleave', () => {
      this.pointer = this.hovered = null;
      this.schedule();
    });
    on('wheel', (e) => this.wheel(e), { passive: false });
    this.resize();
    return () => {
      stop.abort();
      resize.disconnect();
      theme.disconnect();
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    };
  }

  color = (name: string): string => {
    let v = this.colors.get(name);
    if (!v) this.colors.set(name, (v = getComputedStyle(this.host).getPropertyValue(`--color-${name}`).trim() || '#000'));
    return v;
  };

  /** Zahl mit Einheit in der Sprache der Bedienung, für Schilder auf der Fläche. */
  format: (value: number, unit?: string) => string = (v, u = ' mm') => v.toFixed(1) + u;
  setFormat(f: SheetView['format']): void {
    this.format = f;
  }
  get font(): string {
    return (this.family ||= getComputedStyle(this.host).fontFamily);
  }
  private family = '';

  // --- Eigenschaften -------------------------------------------------------------------------------------------

  update(next: ViewProps): void {
    const was = this.props;
    this.props = next;
    this.host.dataset.tool = next.tool.id;
    if (!was || was.paper.w !== next.paper.w || was.paper.h !== next.paper.h) this.refit(was !== null);
    else if ((['left', 'top', 'right', 'bottom'] as const).some((k) => was.insets[k] !== next.insets[k]) || was.rulers !== next.rulers || was.fillWidth !== next.fillWidth) this.makeRoom(was);
    if (was && was.tool !== next.tool && this.mode === 'tool') this.abort(was.tool);
    this.schedule();
  }

  /** Freier Rand samt Linealen. */
  get insets(): Insets {
    const { insets: i, rulers } = this.props!;
    return rulers ? { ...i, left: i.left + RULER, top: i.top + RULER } : i;
  }

  private refit(animated: boolean): void {
    if (this.fitted && this.w) this.go(this.target(this.fitted), animated ? 'umbau' : 'jump');
  }
  /** Leisten kommen oder gehen: Das Blatt rückt an seinen neuen Platz, ob eingepasst oder selbst gewählt. */
  private makeRoom(was: ViewProps): void {
    if (this.fitted) this.refit(true);
    else {
      const [a, b] = [was.insets, this.props!.insets];
      this.go({ ...this.exact, x: this.exact.x + (b.left - b.right - a.left + a.right) / 2, y: this.exact.y + (b.top - b.bottom - a.top + a.bottom) / 2 }, 'umbau');
    }
  }
  private target(what: Box | 'sheet' | 'whole'): Camera {
    const { w, h } = this.props!.paper;
    if (what === 'sheet' && this.props!.fillWidth) {
      const { left, right, top } = this.insets;
      return { x: left + 20, y: top + 20, scale: Math.max(MIN_SCALE, (this.w - left - right - 40) / w) };
    }
    return fit(typeof what === 'string' ? { minX: 0, minY: 0, maxX: w, maxY: h } : what, this.w, this.h, this.insets);
  }

  private resize(): void {
    const [w, h] = [this.host.clientWidth, this.host.clientHeight];
    this.dpr = devicePixelRatio || 1;
    const query = matchMedia(`(resolution: ${this.dpr}dppx)`);
    query.addEventListener('change', () => this.resize(), { once: true });
    if (w === this.w && h === this.h && this.overlay.width === Math.round(w * this.dpr)) return;
    const first = !this.w;
    [this.w, this.h] = [w, h];
    Object.assign(this.overlay, { width: Math.round(w * this.dpr), height: Math.round(h * this.dpr) });
    if (this.props) {
      if (this.fitted) this.go(this.target(this.fitted), 'jump');
      else if (!first) this.set(this.exact);
      // Sofort zeichnen: Ein vergrößerter Canvas ist leer, bis das nächste Bild kommt.
      this.frame(performance.now());
    }
  }

  // --- Kamera ----------------------------------------------------------------------------------------------------

  /** Setzt die Kamera auf ganze Gerätepixel, damit ruhende Linien scharf stehen. */
  private set(c: Camera): void {
    if (!this.props) return;
    const k = keepVisible(c, this.props.paper, this.w, this.h, this.insets);
    this.exact = k;
    this.camera = { scale: k.scale, x: Math.round(k.x * this.dpr) / this.dpr, y: Math.round(k.y * this.dpr) / this.dpr };
    this.schedule();
  }
  private go(to: Camera, how: 'jump' | 'feder' | 'umbau'): void {
    this.animation = null;
    if (how === 'jump' || reducedMotion() || !this.frameReady()) {
      this.set(to);
      return;
    }
    const from = this.exact;
    if (how === 'umbau') {
      const [start, curve, duration] = [performance.now(), easing('hin'), ms('lang')];
      this.animation = (now) => {
        const t = curve((now - start) / duration);
        if (now - start >= duration) this.animation = null;
        const scale = from.scale * (to.scale / from.scale) ** t;
        return { scale, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      };
    } else {
      const now = performance.now();
      const s = new Spring(0);
      s.to(1, now, 'feder-fest');
      this.animation = (at) => {
        const [t] = s.at(at);
        if (s.resting) this.animation = null;
        // Der Punkt, der sich nicht bewegt, bleibt auch unterwegs stehen.
        const scale = from.scale * (to.scale / from.scale) ** t;
        const u = Math.abs(to.scale - from.scale) < 1e-9 ? t : (scale - from.scale) / (to.scale - from.scale);
        return { scale, x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u };
      };
    }
    this.schedule();
  }
  private frameReady = (): boolean => this.host.isConnected && this.w > 0;

  /** Ist das ganze Blatt eingepasst, auch auf dem Telefon? */
  get whole(): boolean {
    return this.fitted === 'whole';
  }
  /** Blatt oder ein Ausschnitt (mm) in den freien Platz; `whole` zeigt es auch dort ganz, wo sonst die Breite zählt. */
  fit(what: Box | 'sheet' | 'whole' = 'sheet', animated = true): void {
    this.fitted = what;
    if (this.props) this.go(this.target(what), animated ? 'feder' : 'jump');
  }
  zoomTo(scale: number, at?: Point): void {
    this.fitted = null;
    const i = this.insets;
    const mid = at ?? [(i.left + this.w - i.right) / 2, (i.top + this.h - i.bottom) / 2];
    this.go(zoomAt(this.exact, scale, mid as Point), 'feder');
  }
  zoomStep(up: boolean, at?: Point): void {
    this.zoomTo(nextStop(this.camera.scale, up), at);
  }
  panBy(dx: number, dy: number): void {
    this.fitted = null;
    this.animation = null;
    this.set({ ...this.exact, x: this.exact.x + dx, y: this.exact.y + dy });
  }
  toSheet = (p: Point): Point => toSheet(this.camera, p);
  toScreen = (p: Point): Point => toScreen(this.camera, p);

  /** Meldet jedes Bild, in dem sich Kamera oder Zeiger bewegt haben. */
  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };

  // --- Bewegung von Ebenen ----------------------------------------------------------------------------------------

  /** Legt Ebenen auf die bewegliche Schicht, solange eine Geste läuft. */
  hold(ids: readonly string[]): void {
    // Ablegen wartet, bis die Feder vom Einrasten ruht, sonst springt die Ebene das letzte Stück.
    if (ids.length) this.liftIds = ids;
    this.dropping = !ids.length;
    this.schedule();
  }
  /** Der Rahmen ist um so viel gesprungen (mm); die Anzeige federt nach. */
  spring(dx: number, dy: number): void {
    const now = performance.now();
    if (reducedMotion()) return;
    for (const [s, by] of [[this.offset.x, dx], [this.offset.y, dy]] as const) {
      const [v, speed] = s.at(now);
      s.set(v + by);
      s.to(0, now, 'feder-fest', speed);
    }
    this.schedule();
  }
  get slack(): Point {
    const now = performance.now();
    return [this.offset.x.at(now)[0], this.offset.y.at(now)[0]];
  }
  /** Nach dem Widerrufen: Die Ebenen kommen sichtbar von ihrer alten Lage, ihr Rahmen leuchtet kurz auf. */
  flash(ids: readonly string[], from?: Transform): void {
    const now = performance.now();
    this.flashing = { ids, start: now };
    const first = this.props?.items.find((i) => i.id === ids[0]);
    this.glide = from && first && !near(from, first.transform, 1e-3) && !reducedMotion() ? { from: compose(from, invert(first.transform)), start: now, ids } : null;
    this.schedule();
  }
  private gliding(now: number): Transform {
    const g = this.glide;
    if (!g) return IDENTITY;
    const t = easing('hin')((now - g.start) / ms('mittel'));
    if (now - g.start >= ms('mittel')) this.glide = null;
    const u = 1 - t;
    return { x: g.from.x * u, y: g.from.y * u, scale: g.from.scale ** u, rotation: g.from.rotation * u };
  }
  /** Verschiebung, mit der eine Ebene gerade gezeigt wird. */
  shown(id: string, now: number): Transform {
    if (this.glide?.ids.includes(id)) return this.gliding(now);
    if (!this.liftIds.includes(id)) return IDENTITY;
    const [x, y] = this.slack;
    return { x, y, scale: 1, rotation: 0 };
  }

  // --- Ein Bild ---------------------------------------------------------------------------------------------------

  schedule = (): void => {
    if (!this.frameId && this.host.isConnected) this.frameId = requestAnimationFrame((now) => this.frame(now));
  };

  private frame(now: number): void {
    this.frameId = 0;
    const p = this.props;
    if (!p || !this.w) return;
    const camera = this.animation?.(now);
    if (camera) this.set(camera);

    const { camera: c, dpr } = this;
    this.offset.x.at(now);
    this.offset.y.at(now);
    if (this.dropping && this.offset.x.resting && this.offset.y.resting) this.liftIds = [];
    const up = new Set([...this.liftIds, ...(this.glide?.ids ?? []), ...(p.lifted ?? [])]);
    const [low, high] = [p.items.filter((i) => !up.has(i.id)), p.items.filter((i) => up.has(i.id))];
    // Gleiche Liste wie eben behalten, sonst müssten die Schichten jedes Mal vergleichen.
    if (!sameList(low, this.base.items)) this.base.items = low;
    if (high.length && !sameList(high, this.lift.items)) this.lift.items = high;
    this.base.paper = p.paper;

    // Wie viel in ein Bild passt, richtet sich danach, ob das vorige pünktlich kam.
    const gap = now - this.last;
    this.last = now;
    if (gap < 200) this.points = gap > 24 ? Math.max(1500, this.points * 0.6) : Math.min(60000, this.points * 1.2);
    const colors = { ruling: this.color('papier-linie') };
    let left = this.points;
    let lifted = { busy: false, drawn: 0 };
    if (this.lift.items.length) {
      const id = this.lift.items[0]!.id;
      lifted = this.lift.frame(c, this.w, this.h, dpr, colors, left, high.length ? this.shown(id, now) : IDENTITY);
      left = Math.max(1000, left - lifted.drawn);
    }
    const base = this.base.frame(c, this.w, this.h, dpr, colors, left);
    const busy = lifted.busy || base.busy;
    // Erst wenn die abgelegten Ebenen unten angekommen sind, darf die obere Schicht verschwinden.
    if (!high.length && this.lift.items.length && !base.busy) this.lift.release();

    this.placeSheet();
    const ctx = this.overlay.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const paint: Paint = { ctx, view: this, px: this.toScreen, color: this.color };
    const moving = drawChrome(paint, p, now, this.hovered);
    for (const f of this.listeners) f();
    if (busy || moving || this.animation || this.glide || !this.offset.x.resting || !this.offset.y.resting) this.schedule();
  }

  private placeSheet(): void {
    const { camera: c, sheet } = this;
    const { w, h } = this.props!.paper;
    Object.assign(sheet.style, { width: `${w * c.scale}px`, height: `${h * c.scale}px`, transform: `translate(${c.x}px, ${c.y}px)` });
    sheet.style.setProperty('--mm', `${c.scale}px`);
  }

  // --- Eingabe ----------------------------------------------------------------------------------------------------

  private local(e: MouseEvent): Point {
    const b = this.host.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  private event(e: PointerEvent): ToolEvent {
    const screen = this.local(e);
    const all = e.type === 'pointermove' ? (e.getCoalescedEvents?.() ?? []) : [];
    return {
      screen,
      point: this.toSheet(screen),
      path: (all.length ? all : [e]).map((x) => this.toSheet(this.local(x))),
      pressure: e.pressure,
      pointer: e.pointerType === 'pen' || e.pointerType === 'touch' ? e.pointerType : 'mouse',
      shift: e.shiftKey,
      alt: e.altKey,
      mod: e.metaKey || e.ctrlKey,
      double: false,
    };
  }

  private down(e: PointerEvent): void {
    const p = this.props;
    // Bedienung, die auf dem Blatt liegt (`Anchored`), behandelt ihre Zeiger selbst.
    if (!p || (e.target !== this.host && e.target !== this.overlay && e.target !== this.sheet)) return;
    if (document.activeElement !== this.host) this.host.focus({ preventScroll: true });
    const ev = this.event(e);
    if (e.pointerType === 'pen') this.penSeen = true;
    if (e.pointerType === 'touch') {
      this.fingers.set(e.pointerId, { at: ev.screen, start: ev.screen });
      if (this.fingers.size === 2) {
        if (this.mode === 'tool' || this.mode === 'guide') this.abort(p.tool);
        this.startPinch();
        return;
      }
      if (this.fingers.size > 2) return;
    }
    if (this.mode !== 'none' || (e.button !== 0 && e.button !== 1)) return;
    this.host.setPointerCapture(e.pointerId);
    this.animation = null;
    this.speed = { at: e.timeStamp, p: ev.screen, v: [0, 0], z: 0, scale: this.camera.scale };
    const finger = e.pointerType === 'touch' && this.penSeen && p.tool.draws === true;
    if (e.button === 1 || this.hand || finger || !p.tool.down) this.mode = 'pan';
    else if (this.grabGuide(ev)) this.mode = 'guide';
    else {
      const now = performance.now();
      ev.double = now - this.click.at < 400 && Math.hypot(ev.screen[0] - this.click.p[0], ev.screen[1] - this.click.p[1]) < 8;
      this.click = { at: ev.double ? 0 : now, p: ev.screen, start: ev.screen };
      this.mode = p.tool.down?.(ev, this) === false ? (e.pointerType === 'touch' ? 'pan' : 'none') : 'tool';
    }
    this.cursor();
    this.schedule();
  }

  private moveTo(e: PointerEvent): void {
    const p = this.props;
    if (!p) return;
    const ev = this.event(e);
    this.pointer = ev.point;
    const finger = this.fingers.get(e.pointerId);
    const was = finger?.at ?? this.speed?.p;
    if (finger) finger.at = ev.screen;
    if (this.pinch) {
      this.movePinch(e.timeStamp);
      return;
    }
    if (this.mode === 'pan' && was && this.speed) {
      const [dx, dy] = [ev.screen[0] - this.speed.p[0], ev.screen[1] - this.speed.p[1]];
      this.track(e.timeStamp, ev.screen);
      this.panBy(dx, dy);
    } else if (this.mode === 'guide') this.dragGuide(ev, 'move');
    else if (this.mode === 'tool') p.tool.move?.(ev, this);
    else if (e.buttons === 0) {
      this.hovered = ev;
      p.tool.hover?.(ev, this);
    }
    this.cursor();
    this.schedule();
  }

  private up(e: PointerEvent): void {
    const p = this.props;
    this.fingers.delete(e.pointerId);
    if (this.pinch) {
      if (this.fingers.size < 2) this.endPinch(e.timeStamp);
      return;
    }
    if (!p) return;
    const ev = this.event(e);
    const { mode } = this;
    this.mode = 'none';
    const f = this.click.start;
    if (mode === 'pan' && e.pointerType === 'touch' && f && Math.hypot(ev.screen[0] - f[0], ev.screen[1] - f[1]) < 8) p.tool.tap?.(ev, this);
    else if (mode === 'pan') this.coast(e.timeStamp);
    else if (mode === 'guide') this.dragGuide(ev, 'end');
    else if (mode === 'tool') p.tool.up?.(ev, this);
    this.hovered = e.pointerType === 'touch' ? null : ev;
    this.cursor();
    this.schedule();
  }
  private cancelled(e: PointerEvent): void {
    this.fingers.delete(e.pointerId);
    this.pinch = null;
    if (this.props) this.abort(this.props.tool);
  }
  /** Bricht ab, was die Hand gerade tut. */
  abort(tool: CanvasTool): boolean {
    const { mode } = this;
    this.mode = 'none';
    if (mode === 'tool') tool.cancel?.(this);
    if (mode === 'guide' && this.guide) {
      this.props?.onGuides?.(this.guide.from, 'cancel');
      this.guide = null;
    }
    this.schedule();
    return mode !== 'none';
  }

  /** Leertaste: solange sie gedrückt ist, schiebt jedes Werkzeug das Blatt. */
  setHand(on: boolean): void {
    this.hand = on;
    this.cursor();
  }
  /** Eine Taste dazwischen: Der nächste Klick ist kein Doppelklick mehr. */
  endClick(): void {
    this.click.at = -Infinity;
  }

  key(e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.mode !== 'none' && this.props) return this.abort(this.props.tool);
    return this.props?.tool.key?.(e, this) ?? false;
  }

  private cursor(): void {
    const tool = this.props!.tool;
    const own = typeof tool.cursor === 'function' ? tool.cursor(this.hovered, this) : (tool.cursor ?? 'default');
    const over = this.mode === 'none' && this.hovered ? this.guideAt(this.hovered.screen) : null;
    const c = this.mode === 'pan' ? 'grabbing' : this.hand ? 'grab' : (this.guide?.axis ?? over) === 'x' ? 'col-resize' : (this.guide?.axis ?? over) === 'y' ? 'row-resize' : own;
    if (this.host.style.cursor !== c) this.host.style.cursor = c;
  }

  // --- Schwung ----------------------------------------------------------------------------------------------------

  private track(at: number, p: Point): void {
    const s = this.speed!;
    const dt = Math.max(1, at - s.at);
    const k = Math.min(1, dt / 40);
    this.speed = {
      at,
      p,
      v: [s.v[0] * (1 - k) + ((p[0] - s.p[0]) / dt) * k, s.v[1] * (1 - k) + ((p[1] - s.p[1]) / dt) * k],
      z: s.z * (1 - k) + (Math.log(this.camera.scale / s.scale) / dt) * k,
      scale: this.camera.scale,
    };
  }
  /** Läuft nach dem Loslassen aus. Wer vor dem Loslassen anhält, bekommt keinen Schwung. */
  private coast(at: number, focus?: Point): void {
    const s = this.speed;
    this.speed = null;
    if (!s || reducedMotion() || at - s.at > 60 || (Math.hypot(...s.v) < 0.08 && Math.abs(s.z) < 0.0004)) return;
    const from = this.exact;
    const start = performance.now();
    const [pan, zoom] = [300, 120];
    this.animation = (now) => {
      const t = now - start;
      const [a, b] = [pan * (1 - Math.exp(-t / pan)), zoom * (1 - Math.exp(-t / zoom))];
      if (t > pan * 6) this.animation = null;
      const c = focus ? zoomAt(from, from.scale * Math.exp(clamp(s.z, -0.01, 0.01) * b), focus) : from;
      return { scale: c.scale, x: c.x + s.v[0] * a, y: c.y + s.v[1] * a };
    };
    this.schedule();
  }

  private startPinch(): void {
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    this.mode = 'none';
    this.animation = null;
    this.fitted = null;
    const mid: Point = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
    this.pinch = { camera: this.exact, mid, distance: Math.max(20, Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])) };
    this.speed = { at: performance.now(), p: mid, v: [0, 0], z: 0, scale: this.camera.scale };
  }
  private movePinch(at: number): void {
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    if (!b) return;
    const s = this.pinch!;
    const mid: Point = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
    const c = zoomAt(s.camera, (s.camera.scale * Math.max(20, Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]))) / s.distance, s.mid);
    this.set({ scale: c.scale, x: c.x + mid[0] - s.mid[0], y: c.y + mid[1] - s.mid[1] });
    this.track(at, mid);
  }
  private endPinch(at: number): void {
    this.pinch = null;
    const s = this.speed;
    this.coast(at, s?.p);
    // Der zweite Finger liegt noch: Er soll das Blatt nicht sprunghaft weiterziehen.
    this.mode = 'none';
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const at = this.local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1;
    const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
    if (e.ctrlKey || e.metaKey || e.altKey) {
      this.fitted = null;
      const factor = Math.exp(-clamp(dy, -60, 60) * 0.01);
      // Ein Mausrad kommt in groben Schritten und bekommt eine Feder, das Trackpad folgt der Hand direkt.
      if (Math.abs(dy) >= 60 && !e.deltaX) this.go(zoomAt(this.exact, clamp(this.exact.scale * factor ** 0.4, MIN_SCALE, MAX_SCALE), at), 'feder');
      else {
        this.animation = null;
        this.set(zoomAt(this.exact, this.exact.scale * factor, at));
      }
    } else if (e.shiftKey && !dx) this.panBy(-dy, 0);
    else this.panBy(-dx, -dy);
    this.pointer = this.toSheet(at);
  }
  /** Safari meldet das Auseinanderziehen am Trackpad als eigenes Ereignis. */
  pinchTrackpad(phase: 'start' | 'change', scale: number, e: MouseEvent): void {
    if (this.fingers.size) return;
    const at = this.local(e);
    if (phase === 'start') {
      this.animation = null;
      this.fitted = null;
      this.pinch = null;
      this.trackpad = this.exact;
    } else if (this.trackpad) {
      const c = zoomAt(this.trackpad, this.trackpad.scale * scale, at);
      this.set(c);
    }
  }
  private trackpad: Camera | null = null;

  // --- Hilfslinien aus den Linealen -------------------------------------------------------------------------------

  private guideAt([x, y]: Point): 'x' | 'y' | null {
    const p = this.props!;
    if (!p.onGuides || !p.showGuides || p.readOnly) return null;
    const i = p.insets;
    if (p.rulers) {
      if (y >= i.top && y < i.top + RULER && x > i.left + RULER) return 'y';
      if (x >= i.left && x < i.left + RULER && y > i.top + RULER) return 'x';
    }
    if (p.tool.draws) return null;
    const g = p.guides ?? NO_GUIDES;
    if (g.x.some((v) => Math.abs(this.toScreen([v, 0])[0] - x) < 4)) return 'x';
    if (g.y.some((v) => Math.abs(this.toScreen([0, v])[1] - y) < 4)) return 'y';
    return null;
  }
  private grabGuide(e: ToolEvent): boolean {
    const p = this.props!;
    const axis = this.guideAt(e.screen);
    if (!axis) return false;
    const from = p.guides ?? NO_GUIDES;
    const k = axis === 'x' ? 0 : 1;
    const near = from[axis].find((v) => Math.abs(this.toScreen([v, v])[k]! - e.screen[k]!) < 4);
    this.guide = { axis, at: near ?? e.point[k]!, from };
    // Ohne die gezogene Linie weiterrechnen; sie kommt beim Bewegen an ihrer neuen Stelle dazu.
    this.rest = { ...from, [axis]: from[axis].filter((v) => v !== near) };
    return true;
  }
  private rest: Guides = NO_GUIDES;
  private dragGuide(e: ToolEvent, phase: 'move' | 'end'): void {
    const g = this.guide!;
    const k = g.axis === 'x' ? 0 : 1;
    const i = this.insets;
    // Zurück ins Lineal oder aus dem Fenster heißt: weg damit.
    const out = e.screen[k]! < (k === 0 ? i.left : i.top) || e.screen[k]! > (k === 0 ? this.w - i.right : this.h - i.bottom);
    const step = this.camera.scale > 12 ? 0.1 : this.camera.scale > 3 ? 0.5 : 1;
    const at = Math.round(e.point[k]! / step) * step;
    this.guide = { ...g, at };
    this.props?.onGuides?.(out ? this.rest : { ...this.rest, [g.axis]: [...this.rest[g.axis], Number(at.toFixed(2))] }, phase);
    if (phase === 'end') this.guide = null;
  }
}

const sameList = (a: readonly SceneItem[], b: readonly SceneItem[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
