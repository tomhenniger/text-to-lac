import { useMemo } from 'react';
import { report } from '../../app/notify.ts';
import { BUILTIN_FONTS } from '../../engine/font/builtin.ts';
import { generator } from '../../engine/generators/index.ts';
import { PHOTO_STYLES } from '../../engine/trace/styles.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { useLibrary } from '../../store/library.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { Select } from '../../ui/menu.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { SliderField } from '../../ui/slider.tsx';
import { Gallery } from './gallery.tsx';
import { isPath } from './edit.ts';
import { addNode, current, deleteAnchors, setSmooth, toggleClosed } from './node-tool.ts';
import { isSmooth } from './nodes.ts';
import { finishDraft, stepBack } from './bezier-tool.ts';
import { insertGenerator, pickPhoto } from './place-tool.ts';
import { chooseTool, SELECT } from '../../app/tool.ts';
import { CommandButton } from './select-options.tsx';
import { setStudio, useDraft, useNodes, useStudio, useTextEdit } from './state.ts';
import { isText, layoutOf, useFaces } from './text-layout.ts';
import { nextVariant, resetParts } from './text-tool.ts';
import { shapeTexts, toolTexts } from './layer-texts.ts';
import './layers.css';

/** Optionsleisten der Werkzeuge. */

const useOnly = () => useEditor((s) => (s.selection.length === 1 ? s.doc.layers.find((l) => l.id === s.selection[0]) : undefined));

/** Eigene Schriften zuerst, dann die mitgelieferten. */
export function useFonts() {
  const t = useTexts(toolTexts);
  const label = useLabel();
  const own = useLibrary((s) => s.fonts);
  return useMemo(() => [...own.map((x) => ({ value: x.id, label: x.name, detail: t.own })), ...BUILTIN_FONTS.map((x) => ({ value: x.id, label: label(x.name) }))], [own, t, label]);
}

export function TextOptions() {
  const t = useTexts(toolTexts);
  const grab = useStudio((s) => s.grab);
  const { id, held } = useTextEdit();
  const layer = useEditor((s) => s.doc.layers.find((l) => l.id === id));
  useFaces();
  const fonts = useFonts();
  const fontId = useStudio((s) => s.fontId) ?? fonts[0]!.value;
  const text = isText(layer) ? layer : null;
  const glyph = text && grab === 'glyph' ? layoutOf(text)?.layout.glyphs.find((g) => g.index === held) : undefined;
  const moved = text !== null && (text.lineOffsets.length > 0 || text.glyphOverrides.length > 0);
  return (
    <>
      <span className="pl-3" />
      <Segmented
        label={t.grab}
        value={grab}
        onChange={(v) => {
          setStudio({ grab: v });
          useTextEdit.setState({ held: null });
        }}
        options={[{ value: 'write', label: t.write }, { value: 'glyph', label: t.glyphs }, { value: 'line', label: t.lines }]}
      />
      <span className="ui-sep" />
      {!text ? (
        <>
          <Select label={t.font} value={fontId} onChange={(v) => setStudio({ fontId: v })} options={fonts} className="w-48" />
          <span className="ui-quiet ui-wide">{t.textHint}</span>
        </>
      ) : grab === 'write' ? (
        <span className="ui-quiet">{t.markHint}</span>
      ) : (
        <>
          <span className="ui-quiet ui-wide">{grab === 'glyph' ? t.glyphHint : t.lineHint}</span>
          {grab === 'glyph' && <Button disabled={!glyph || glyph.variantCount < 2} onClick={nextVariant}>{t.variant}</Button>}
          <Button disabled={held === null} onClick={() => resetParts(false)}>{t.reset}</Button>
          <Button disabled={!moved} onClick={() => resetParts(true)}>{t.resetAll}</Button>
        </>
      )}
    </>
  );
}

const Smooth = () => {
  const t = useTexts(toolTexts);
  const smooth = useStudio((s) => s.smooth);
  return (
    <div className="ml-3 w-48 flex-none">
      <SliderField label={t.smooth} value={smooth} min={0} max={2} step={0.05} unit="mm" onChange={(v) => setStudio({ smooth: v })} />
    </div>
  );
};

/** Zeigt, wohin gezeichnet wird, und hilft weiter, wenn die Ebene keine Striche hat. */
function Target() {
  const t = useTexts(toolTexts);
  const layer = useOnly();
  return <span className="ui-quiet ui-truncate">{isPath(layer) && !layer.locked ? t.into(layer.name) : t.intoNew}</span>;
}
export const PenOptions = () => (
  <>
    <Smooth />
    <span className="ui-sep" />
    <Target />
  </>
);
export function EraserOptions() {
  const t = useTexts(toolTexts);
  const eraser = useStudio((s) => s.eraser);
  const layer = useOnly();
  return (
    <>
      <div className="ml-3 w-48 flex-none">
        <SliderField label={t.size} value={eraser} min={0.5} max={30} step={0.5} unit="mm" onChange={(v) => setStudio({ eraser: v })} />
      </div>
      <span className="ui-sep" />
      {layer && !isPath(layer) ? (
        <>
          <span className="ui-quiet">{t.noStrokes}</span>
          <CommandButton id="studio.to-strokes" icon="tausch" wide />
        </>
      ) : (
        <span className="ui-quiet">{isPath(layer) ? t.eraseIn(layer.name) : t.eraseAll}</span>
      )}
    </>
  );
}
export function BezierOptions() {
  const t = useTexts(toolTexts);
  const count = useDraft((s) => s.count);
  return (
    <>
      <span className="ui-quiet pl-3">{count ? t.bezierMore : t.bezierStart}</span>
      <Button disabled={count < 2} onClick={() => finishDraft()}>{t.finish}</Button>
      <Button disabled={count < 3} onClick={() => finishDraft(true)}>{t.closePath}</Button>
      <IconButton icon="zurueck" label={t.stepBack} shortcut="Backspace" disabled={!count} onClick={stepBack} />
    </>
  );
}
export function NodeOptions() {
  const t = useTexts(toolTexts);
  const layer = useOnly();
  useNodes();
  const w = current();
  if (layer && !isPath(layer))
    return (
      <>
        <span className="ui-quiet pl-3">{t.noStrokes}</span>
        <CommandButton id="studio.to-strokes" icon="tausch" wide />
      </>
    );
  const picked = w?.anchors.length ?? 0;
  const smooth = picked > 0 && w!.anchors.every((i) => isSmooth(w!.item.anchors[i]!));
  return (
    <>
      <span className="ui-quiet ui-num pl-3" role="status">{!w ? t.nodeStart : picked ? t.nodesPicked(picked) : t.nodeCount(w.item.anchors.length)}</span>
      <Segmented label={t.nodeKind} value={!picked ? '' : smooth ? 'smooth' : 'corner'} onChange={(v) => setSmooth(v === 'smooth')} options={[{ value: 'corner', label: t.corner, disabled: !picked }, { value: 'smooth', label: t.smoothNode, disabled: !picked }]} />
      <div className="ui-group">
        <IconButton icon="plus" label={t.addNode} disabled={!w} onClick={addNode} />
        <IconButton icon="papierkorb" label={t.deleteNode} shortcut="Backspace" disabled={!picked} onClick={deleteAnchors} />
      </div>
      <Button disabled={!w || w.item.anchors.length < 3} onClick={toggleClosed}>{w?.item.closed ? t.openPath : t.closePath}</Button>
    </>
  );
}

export function TraceOptions() {
  const t = useTexts(toolTexts);
  const label = useLabel();
  const style = useStudio((s) => s.photoStyle);
  return (
    <>
      <span className="ui-quiet ui-wide pl-3">{t.photoAs}</span>
      <Select label={t.photoAs} className="w-52" value={style} onChange={(v) => setStudio({ photoStyle: v })} options={[{ value: 'lines', label: t.traceLines }, ...PHOTO_STYLES.map((s) => ({ value: s.id, label: label(s.label) }))]} />
      <Button icon="bild" onClick={() => void pickPhoto().catch(report)}>{t.pickPhoto}</Button>
      <span className="ui-quiet ui-wide">{t.photoHint}</span>
    </>
  );
}
export function ShapeOptions() {
  const t = useTexts(shapeTexts);
  const label = useLabel();
  const { id, preset } = useStudio((s) => s.generator);
  const open = useStudio((s) => s.gallery);
  const g = generator(id);
  return (
    <>
      <span className="pl-3" />
      <Popover label={t.gallery} width={660} flush open={open} onOpenChange={(v) => setStudio({ gallery: v })} trigger={<Button iconEnd="runter">{label(g.label)}</Button>}>
        <Gallery close={() => setStudio({ gallery: false })} />
      </Popover>
      {g.presets.length > 1 && <Select label={t.preset} className="w-48" value={preset || g.presets[0]!.id} onChange={(v) => setStudio({ generator: { id, preset: v } })} options={g.presets.map((p) => ({ value: p.id, label: label(p.label) }))} />}
      <Button onClick={() => (g.needs?.kind === 'code' ? setStudio({ gallery: true }) : void insertGenerator(id, preset).then(() => chooseTool(SELECT), report))}>{t.toSheet}</Button>
      <span className="ui-quiet ui-wide">{t.dragHint}</span>
    </>
  );
}
