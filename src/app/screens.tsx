import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LiveContext } from './stage.ts';

export interface Screen {
  key: string;
  look: 'simple' | 'pro';
  /** Hat keinen eigenen Hintergrund: Die Zeichenfläche scheint durch. */
  canvas: boolean;
  node: ReactNode;
}
interface Shown extends Screen {
  leaving: boolean;
  /** Blendet sich ein oder aus; der andere steht still darunter. */
  fades: boolean;
}

/**
 * Wechselt zwischen Bildschirmen. Im selben Modus überblenden sie; beim Umbau zwischen Einfach und Pro gehen und
 * kommen die Leisten (`.ui-edge`) von ihrem Rand. Alles sind Übergänge auf einem Zustand, darum kehrt ein
 * zweiter Klick mitten im Weg einfach um.
 */
export function Screens({ screen }: { screen: Screen }) {
  const [list, setList] = useState<Shown[]>([{ ...screen, leaving: false, fades: false }]);
  const [how, setHow] = useState<'umbau' | 'blende'>('blende');
  const current = list.find((s) => !s.leaving)!;
  if (current.key !== screen.key) {
    const next = current.look === screen.look ? 'blende' : 'umbau';
    // Läuft zwischen beiden schon eine Blende, kehrt sie um, statt neu anzufangen.
    const back = list.find((s) => s.key === screen.key);
    const over = back && (current.fades || back.fades) ? (current.fades ? 'old' : 'new') : !current.canvas && screen.canvas ? 'old' : 'new';
    setHow(next);
    setList([...list.filter((s) => s.key !== screen.key).map((s) => ({ ...s, leaving: true, fades: s === current ? over === 'old' : s.fades })), { ...screen, leaving: false, fades: over === 'new' }]);
  }
  const drop = useCallback((key: string) => setList((l) => l.filter((s) => s.key !== key || !s.leaving)), []);
  // Feste Reihenfolge im Baum, damit beim Umkehren nichts neu eingehängt wird.
  return [...list]
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((s) => (
      <Frame key={s.key} leaving={s.leaving} fades={s.fades} look={s.look} how={how} onGone={() => drop(s.key)}>
        {s.key === screen.key ? screen.node : s.node}
      </Frame>
    ));
}

let first = true;
function Frame({ leaving, fades, look, how, onGone, children }: { leaving: boolean; fades: boolean; look: string; how: string; onGone: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(first);
  useEffect(() => {
    first = false;
    // Ein Bild am Rand stehen lassen, sonst gäbe es keinen Weg von dort.
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const gone = useRef(onGone);
  useLayoutEffect(() => void (gone.current = onGone));
  useEffect(() => {
    if (!leaving) return;
    let live = true;
    const id = requestAnimationFrame(() => {
      const moving = [...ref.current!.parentElement!.querySelectorAll('.ui-screen')].flatMap((el) => el.getAnimations({ subtree: true })).filter((a) => a instanceof CSSTransition);
      void Promise.allSettled(moving.map((a) => a.finished)).then(() => live && gone.current());
    });
    return () => {
      live = false;
      cancelAnimationFrame(id);
    };
  }, [leaving, how]);
  return (
    <div ref={ref} className="ui-screen" data-state={leaving || !ready ? 'out' : 'in'} data-how={how} data-fades={fades || undefined} data-look={look} inert={leaving}>
      <LiveContext value={!leaving}>{children}</LiveContext>
    </div>
  );
}
