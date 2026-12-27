import { useId } from 'react';
import { report } from '../../app/notify.ts';
import { DocName } from '../../app/doc-name.tsx';
import { UndoRedo } from '../../app/parts.tsx';
import { go } from '../../app/route.ts';
import { SimpleFrame } from '../../app/simple-frame.tsx';
import { sheet } from '../../app/ui-state.ts';
import { BUILTIN_FONTS } from '../../engine/font/builtin.ts';
import { newPaper, PAPERS } from '../../engine/papers.ts';
import type { Layer, TextLayer } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, editLayer, useEditor } from '../../store/editor.ts';
import { useLibrary } from '../../store/library.ts';
import { Button } from '../../ui/button.tsx';
import { useZoom } from '../../ui/canvas/index.ts';
import { TextArea } from '../../ui/field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { Select } from '../../ui/menu.tsx';
import { Zoomer } from '../../ui/parts.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Empty } from '../../ui/status.tsx';
import { addTextLayer } from './new-text.ts';
import { texts } from './texts.ts';

const STAGE = { tool: null } as const;

/** Text schreiben im einfachen Modus: links das Blatt, rechts die Fragen dazu. */
export default function WriteText() {
  const t = useTexts(texts);
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  const isText = (l: Layer): l is Layer & TextLayer => l.type === 'text';
  const layer = layers.filter(isText).find((l) => selection.includes(l.id)) ?? layers.find(isText);
  return (
    <SimpleFrame
      back="start"
      middle={<DocName chevron />}
      end={<UndoRedo />}
      stage={STAGE}
      below={<Below />}
      lead={layer && <Words layer={layer} />}
      side={
        layer ? (
          <Settings layer={layer} />
        ) : (
          <Empty text={t.noText}>
            <Button onClick={() => void addTextLayer().catch(report)}>{t.addText}</Button>
          </Empty>
        )
      }
      foot={
        <Button variant="primary" size="lg" full onClick={() => go('export')}>
          {t.export}
        </Button>
      }
    />
  );
}

function Below() {
  const t = useTexts(texts);
  const label = useLabel();
  const zoom = useZoom(sheet);
  const paper = useEditor((s) => s.doc.paper);
  return (
    <>
      <Select label={t.paper} lead={<Icon name="blatt" size={18} />} value={paper.preset} onChange={(id) => edit({ de: 'Papier geändert', en: 'Changed paper' }, (d) => ({ ...d, paper: { ...newPaper(id), ruling: d.paper.ruling } }))} options={PAPERS.map((p) => ({ value: p.id, label: label(p.label) }))} />
      <Zoomer zoom={zoom} onIn={() => sheet.zoomStep(true)} onOut={() => sheet.zoomStep(false)} onFit={() => sheet.fit()} />
    </>
  );
}

const changer = (layer: Layer) => (change: Partial<TextLayer>, de: string, en: string, merge: string): void => editLayer(layer.id, { de, en }, (l) => ({ ...l, ...change }) as Layer, merge);

function Words({ layer }: { layer: Layer & TextLayer }) {
  const t = useTexts(texts);
  const id = useId();
  return (
    <div>
      <label className="mb-2 block font-medium" htmlFor={id}>
        {t.yourText}
      </label>
      <TextArea id={id} rows={7} value={layer.text} onChange={(e) => changer(layer)({ text: e.target.value }, 'Text geändert', 'Edited text', 'text')} />
    </div>
  );
}

function Settings({ layer }: { layer: Layer & TextLayer }) {
  const t = useTexts(texts);
  const label = useLabel();
  const own = useLibrary((s) => s.fonts);
  const set = changer(layer);
  return (
    <>
      <Select label={t.font} value={layer.fontId} onChange={(fontId) => set({ fontId }, 'Schrift gewechselt', 'Changed style', '')} options={[...own.map((x) => ({ value: x.id, label: x.name, detail: t.own })), ...BUILTIN_FONTS.map((x) => ({ value: x.id, label: label(x.name) }))]} />
      <Slider label={t.size} value={layer.size} min={2} max={Math.max(8, layer.size)} step={0.5} unit="mm" digits={1} ends={[t.small, t.large]} onChange={(size) => set({ size }, 'Größe geändert', 'Changed size', 'size')} />
    </>
  );
}
