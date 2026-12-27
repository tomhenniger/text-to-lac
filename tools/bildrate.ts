// Misst die Bildrate der Zeichenfläche: 50.000 Punkte, DPR 2, während jemand schiebt, zoomt und die große Ebene zieht.
// Aufruf: pnpm bildrate [punkte]. Braucht den Entwicklungsserver nicht, baut nichts, startet ihn selbst.
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const points = Number(process.argv[2] ?? 50_000);
const server = await createServer({ server: { port: 4330, strictPort: true }, logLevel: 'error' });
await server.listen();

for (const [name, type] of [['Chromium', chromium], ['WebKit', webkit]] as const) {
  const browser = await type.launch(name === 'Chromium' ? { args: ['--enable-gpu', '--use-angle=metal'] } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`http://localhost:4330/bausteine.html?punkte=${points}`);
  await page.waitForTimeout(1500);
  for (const what of ['leer', 'schieben', 'zoomen', 'ziehen'] as const) {
    const gaps = await page.evaluate(async (kind) => {
      const host = document.querySelector<HTMLElement>('.ui-canvas')!;
      const { view } = (window as unknown as { canvas: { view: { fit(w: 'sheet', a: boolean): void; toScreen(p: [number, number]): [number, number] } } }).canvas;
      view.fit('sheet', false);
      await new Promise((r) => setTimeout(r, 600));
      const target = host.querySelector('.ui-overlay')!;
      const pointer = (t: string, x: number, y: number, buttons: number): boolean => target.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, buttons, button: t === 'pointermove' ? -1 : 0, pointerId: 1, pointerType: 'mouse', bubbles: true }));
      const [x0, y0] = view.toScreen([60, 150]);
      host.setPointerCapture = () => undefined;
      if (kind === 'ziehen') pointer('pointerdown', x0, y0, 1);
      const out: number[] = [];
      let last = await new Promise<number>(requestAnimationFrame);
      for (let i = 0; i < 180; i++) {
        const a = Math.sin(i / 18);
        if (kind === 'schieben') host.dispatchEvent(new WheelEvent('wheel', { deltaX: a * 22, deltaY: Math.cos(i / 25) * 16, clientX: 700, clientY: 450, cancelable: true }));
        if (kind === 'zoomen') host.dispatchEvent(new WheelEvent('wheel', { deltaY: -a * 5, ctrlKey: true, clientX: 700, clientY: 500, cancelable: true }));
        if (kind === 'ziehen') pointer('pointermove', x0 + a * 160, y0 + Math.sin(i / 11) * 90, 1);
        const now = await new Promise<number>(requestAnimationFrame);
        out.push(now - last);
        last = now;
      }
      if (kind === 'ziehen') pointer('pointerup', x0, y0, 0);
      return out;
    }, what);
    gaps.sort((a, b) => a - b);
    const at = (q: number): string => gaps[Math.floor(q * (gaps.length - 1))]!.toFixed(1);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    console.log(`${name.padEnd(9)}${what.padEnd(10)}${(1000 / mean).toFixed(0).padStart(4)} Bilder/s   Median ${at(0.5)} ms   95 % ${at(0.95)} ms   längstes ${at(1)} ms`);
  }
  await browser.close();
}
await server.close();
