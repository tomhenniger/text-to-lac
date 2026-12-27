import { useEffect, useRef, useState } from 'react';
import { loadBuiltinFont } from '../../engine/font/builtin.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { useTexts } from '../../i18n/index.ts';
import { TextArea } from '../../ui/field.tsx';
import { useMedia } from '../../ui/media.ts';
import { Select } from '../../ui/menu.tsx';
import { texts } from './texts.ts';
import { compose, TALL, WIDE, Writer } from './writer.ts';

/** Text und Schrift gehen im Anker mit: Der bleibt im Browser und steht in keinem Protokoll. */
export const appLink = (view: string, take: Record<string, string> = {}): string => `/app/?ansicht=${view}${Object.keys(take).length ? `#${new URLSearchParams(take).toString()}` : ''}`;

/** Ein Blatt, auf dem der Stift schreibt, was man tippt. */
export function Stage() {
  const t = useTexts(texts);
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? t.start;
  const [font, setFont] = useState<string>('EMSAllure');
  const [face, setFace] = useState<FontFace | null>(null);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const phone = useMedia('(max-width: 640px)');
  const format = phone ? TALL : WIDE;
  const view = `0 0 ${format.w} ${format.h}`;
  const ink = useRef<SVGGElement>(null);
  const carriage = useRef<SVGSVGElement>(null);
  const rail = useRef<SVGSVGElement>(null);
  const writer = useRef<{ pen: Writer; face: FontFace | null } | null>(null);

  useEffect(() => {
    let live = true;
    loadBuiltinFont(font)?.then((f) => {
      if (!live) return;
      setFace(f);
      setFailed(false);
    }, () => live && setFailed(true));
    return () => void (live = false);
  }, [font]);
  useEffect(() => {
    const pen = new Writer(ink.current!, carriage.current!, rail.current!, format);
    writer.current = { pen, face: null };
    return () => pen.stop();
  }, [format]);
  useEffect(() => {
    const w = writer.current;
    if (!face || !w) return;
    const { strokes, missing: gaps } = compose(text, face, format);
    w.pen.write(strokes, w.face !== face);
    w.face = face;
    setMissing(gaps);
  }, [text, face, format]);

  return (
    <div className="land-stage">
      <div className="land-in">
        <div className="land-sheet">
          <svg viewBox={view} role="img" aria-label={t.sheet}>
            <g ref={ink} className="ui-line" stroke="var(--color-tinte-blau)" strokeWidth={0.95} />
          </svg>
          <svg ref={rail} className="land-moves" viewBox={view} aria-hidden="true">
            <rect className="land-metal" x="-500" y="23" width="1500" height="4.5" />
          </svg>
          <svg ref={carriage} className="land-moves" viewBox={view} aria-hidden="true">
            <rect className="land-metal" x="6" y="15" width="21" height="20" rx="1.2" />
            <path className="land-slot" d="M10 31.500h13" />
            <g transform="rotate(-34)">
              <path d="M-1.700 6.500L0 0l1.700 6.500z" className="land-tip" />
              <path d="M-.5 2L0 0l.5 2z" fill="var(--color-tinte-blau)" />
              <path d="M-2.600 11.500L-1.700 6.500h3.400l.9 5v20.500h-5.200z" fill="var(--color-tinte-blau)" />
              <rect className="land-metal" x="-4.200" y="20" width="8.400" height="6" rx=".8" />
            </g>
          </svg>
        </div>
        <form className="land-form" onSubmit={(e) => e.preventDefault()}>
          <TextArea aria-label={t.yourText} rows={2} maxLength={90} spellCheck={false} value={text} onChange={(e) => setOwn(e.target.value)} />
          <Select label={t.font} size="lg" value={font} onChange={setFont} options={[{ value: 'EMSAllure', label: t.flowing }, { value: 'HersheyScript1', label: t.script }, { value: 'EMSFelix', label: t.quick }]} />
          <a className="ui-btn" data-variant="primary" data-size="lg" href={appLink('text', { text, font })}>
            {t.go}
          </a>
        </form>
        <p className="land-note" role="status">
          {failed ? t.noFont : missing.length > 0 && t.missing([...new Set(missing)].join(' '))}
        </p>
      </div>
    </div>
  );
}
