import { useEffect, useLayoutEffect, useRef } from 'react';
import { chooseTool, SELECT } from '../../app/tool.ts';
import { sheet } from '../../app/ui-state.ts';
import { changeText, charIndex } from '../../engine/text/marks.ts';
import { useTexts } from '../../i18n/index.ts';
import { editLayer, redo, undo, useEditor } from '../../store/editor.ts';
import { ACTUAL } from '../../ui/canvas/camera.ts';
import { Anchored, useZoom } from '../../ui/canvas/index.ts';
import { useStudio, useTextEdit } from './state.ts';
import { isText, layoutOf, moveStop, useFaces } from './text-layout.ts';
import { caret, field, leaveText, outside } from './text-tool.ts';
import { fieldIndex } from './text-pens.ts';
import { editorTexts } from './layer-texts.ts';

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', Home: 'start', End: 'end' } as const;

/** Unsichtbares Textfeld an der Schreibmarke: Tastatur, Eingabehilfen, Diktat und Bildschirmtastatur arbeiten wie überall. */
export default function TextEditor() {
  const t = useTexts(editorTexts);
  const id = useTextEdit((s) => s.id);
  const { anchor, head } = useTextEdit();
  const layer = useEditor((s) => s.doc.layers.find((l) => l.id === id));
  useEditor((s) => s.doc.paper);
  useFaces();
  const scale = useZoom(sheet) * ACTUAL;
  const writes = useStudio((s) => s.grab === 'write');
  const el = useRef<HTMLTextAreaElement>(null);
  const text = isText(layer) ? layer.text : '';
  const set = isText(layer) ? layoutOf(layer) : null;
  const ready = set !== null && writes;

  useLayoutEffect(() => {
    const now = el.current;
    if (!now) return;
    const [a, h] = [fieldIndex(text, anchor), fieldIndex(text, head)];
    const [from, to] = [Math.min(a, h), Math.max(a, h)];
    if (now.selectionStart !== from || now.selectionEnd !== to) now.setSelectionRange(from, to, h < a ? 'backward' : 'forward');
    sheet.schedule();
  }, [text, anchor, head, ready]);
  useEffect(() => {
    field.current = el.current;
    el.current?.focus({ preventScroll: true });
    return () => void (field.current = null);
  }, [id, ready]);

  if (!isText(layer) || !ready) return null;
  const at = set.stops[Math.min(head, set.stops.length - 1)]!;
  const place = outside(layer, set.layout.w);
  const height = (at.bottom - at.top) * layer.transform.scale;
  const read = (): void => {
    const now = el.current!;
    const [a, b] = [charIndex(now.value, now.selectionStart), charIndex(now.value, now.selectionEnd)];
    const back = now.selectionDirection === 'backward';
    if (Math.min(anchor, head) !== a || Math.max(anchor, head) !== b) caret(layer.id, back ? a : b, back ? b : a);
  };
  const go = (to: number, keep: boolean): void => caret(layer.id, to, keep ? anchor : to);
  return (
    <Anchored at={place([at.x, at.top])}>
      <i key={`${head}/${text.length}`} className="caret" style={{ height: height * scale, rotate: `${layer.transform.rotation}deg`, visibility: anchor === head ? 'visible' : 'hidden' }} />
      <textarea
        ref={el}
        className="text-field"
        aria-label={t.write(layer.name)}
        value={text}
        spellCheck
        autoCapitalize="sentences"
        wrap="off"
        onChange={(e) => {
          const { value, selectionStart } = e.target;
          editLayer(layer.id, { de: 'Text geschrieben', en: 'Typed text' }, (l) => (isText(l) ? changeText(l, value, selectionStart) : l), 'text');
          caret(layer.id, charIndex(value, selectionStart));
        }}
        onSelect={read}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const mod = e.metaKey || e.ctrlKey;
          const k = e.key.toLowerCase();
          if (mod && (k === 'z' || k === 'y')) {
            e.preventDefault();
            (k === 'y' || e.shiftKey ? redo : undo)();
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            leaveText();
            chooseTool(SELECT);
            sheet.host.focus({ preventScroll: true });
            return;
          }
          const how = e.metaKey ? ({ ArrowLeft: 'start', ArrowRight: 'end' } as const)[e.key as 'ArrowLeft'] : mod || e.altKey ? undefined : KEYS[e.key as keyof typeof KEYS];
          if (!how) return;
          e.preventDefault();
          go(moveStop(set.stops, head, how), e.shiftKey);
        }}
      />
    </Anchored>
  );
}
