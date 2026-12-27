import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { useFormat } from '../i18n/format.ts';
import { useTexts } from '../i18n/index.ts';
import { Button } from './button.tsx';
import { Icon } from './icon.tsx';
import { DrawnCheck } from './ink.tsx';
import { animate } from './motion.ts';
import { texts } from './texts.ts';

/** Balken mit Zahl. */
export function Progress({ label, value }: { label: string; value: number }) {
  return (
    <div className="ui-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} style={{ '--p': value } as CSSProperties}>
      <i />
    </div>
  );
}

/** Platzhalter in Form der Zeilen, ohne Schimmern. */
export const Skeleton = ({ rows = 2 }: { rows?: number }) => (
  <div className="ui-skeleton" aria-hidden="true">
    {Array.from({ length: rows }, (_, i) => (
      <span key={i}>
        <i />
        <i />
      </span>
    ))}
  </div>
);

/** Zeit seit dem Einhängen in Stufen: 0, 300 ms, 2 s. */
function useStage(): 0 | 1 | 2 {
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    const a = setTimeout(() => setStage(1), 300);
    const b = setTimeout(() => setStage(2), 2000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  return stage;
}

/** Warten nach der Regel: bis 300 ms nichts, dann Platzhalter, ab 2 s Balken mit Zahl und Abbrechen. `inline` bleibt in seiner Zeile und verschiebt nichts. */
export function Busy({ label, value, onCancel, placeholder, inline }: { label: string; value?: number | null; onCancel?: () => void; placeholder?: ReactNode; inline?: boolean }) {
  const stage = useStage();
  const f = useFormat();
  const t = useTexts(texts);
  if (inline)
    return stage === 2 ? (
      <span className="-my-3 flex items-center gap-2" role="group" aria-label={label} aria-busy="true">
        {value != null && <span className="ui-quiet ui-num">{f.percent(value)}</span>}
        {onCancel && <Button onClick={onCancel}>{t.cancel}</Button>}
      </span>
    ) : null;
  if (stage === 0) return <div aria-busy="true" />;
  if (stage === 1) return <div aria-busy="true">{placeholder ?? <Skeleton />}</div>;
  return (
    <div className="ui-empty" aria-busy="true">
      <p>
        {label} {value != null && <span className="ui-quiet ui-num">{f.percent(value)}</span>}
      </p>
      {value != null && <Progress label={label} value={value} />}
      {onCancel && <Button onClick={onCancel}>{t.cancel}</Button>}
    </div>
  );
}

/** Leere Fläche: ein Satz, was hier entsteht, und ein Knopf, der es tut. */
export const Empty = ({ text, children }: { text: string; children?: ReactNode }) => (
  <div className="ui-empty">
    <p className="ui-quiet">{text}</p>
    {children}
  </div>
);

/** Hinweis am Ort: was los ist, warum, was hilft. Rote Fläche nur, wenn etwas blockiert. */
export function Notice({ tone = 'error', title, children, actions }: { tone?: 'error' | 'warning' | 'info'; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ui-notice" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={tone === 'error' ? 'fehler' : tone === 'warning' ? 'warnung' : 'info'} size={18} />
      <div className="min-w-0 flex-1">
        <strong>{title}</strong>
        {children && <p>{children}</p>}
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Speicherstand neben dem Namen: Ein Haken wird gezeichnet, die Uhrzeit rückt eine Ziffer weiter. */
export function SavedMark({ state, at }: { state: 'saved' | 'pending' | 'failed'; at: number | null }) {
  const t = useTexts(texts);
  const f = useFormat();
  if (state === 'failed') return <span className="ui-saved text-fehler">{t.saveFailed}</span>;
  const pending = state === 'pending';
  return (
    <span className="ui-saved ui-num" role="status">
      {pending && <Saving label={t.saving} />}
      {/* Bleibt beim Sichern stehen, damit die Uhrzeit danach von der alten Ziffer weiterrollt. */}
      {at !== null && (
        <span className="flex items-center gap-1.5" hidden={pending}>
          {!pending && <DrawnCheck size={14} className="ui-tick" />}
          <Rolling text={t.savedAt(f.time(at))} />
        </span>
      )}
    </span>
  );
}

function Saving({ label }: { label: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    animate(ref.current!, { opacity: 1 }, { duration: 'druck', ease: 'ruhig', from: { opacity: 0 } });
  }, []);
  return (
    <span ref={ref}>
      {label}
    </span>
  );
}

/** Text, in dem geänderte Zeichen weiterrollen. */
export function Rolling({ text }: { text: string }) {
  const [shown, setShown] = useState({ now: text, old: text });
  if (shown.now !== text) setShown({ now: text, old: shown.now });
  const { now, old } = shown;
  if (now.length !== old.length) return <span>{now}</span>;
  return (
    <span>
      <span className="ui-sr">{now}</span>
      <span aria-hidden="true">
        {[...now].map((c, i) => (c === old[i] ? c : <Digit key={`${i}${c}`} now={c} old={old[i]!} />))}
      </span>
    </span>
  );
}
function Digit({ now, old }: { now: string; old: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const [a, b] = ref.current!.children as unknown as [HTMLElement, HTMLElement];
    animate(a, { transform: 'translateY(0)' }, { duration: 'lang', ease: 'ruhig', from: { transform: 'translateY(100%)' } });
    const gone = animate(b, { transform: 'translateY(-100%)' }, { duration: 'lang', ease: 'ruhig', from: { transform: 'translateY(0)' } });
    b.style.opacity = '1';
    const hide = (): void => void (b.style.opacity = '0');
    gone.finished.then(hide, hide);
  }, []);
  return (
    <span className="ui-roll" ref={ref}>
      <span style={{ display: 'inline-block' }}>{now}</span>
      <span data-old style={{ opacity: 0 }}>
        {old}
      </span>
    </span>
  );
}
