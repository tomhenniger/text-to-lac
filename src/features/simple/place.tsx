import { useState } from 'react';
import { penName, penSort } from '../../app/pens.ts';
import { runId } from '../../app/commands.ts';
import { useDrawings } from '../../app/drawings.ts';
import { removeLayers } from '../../app/layers.ts';
import { inkBox, sceneItem } from '../../app/scene.ts';
import type { TextLayout } from '../../engine/text/layout.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { edit, useEditor } from '../../store/editor.ts';
import { setSettings, useSettings } from '../../store/settings.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { type Box, sheetBox } from '../../ui/canvas/index.ts';
import { Segmented, Switch } from '../../ui/choice.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { Select } from '../../ui/menu.tsx';
import { Popover } from '../../ui/overlay.tsx';
import { NineGrid } from '../../ui/nine-grid.tsx';
import { Slider } from '../../ui/slider.tsx';
import { placeTexts } from '../../ui/texts.ts';
import { useFonts } from './fonts.tsx';
import { PenPopover } from './pens.tsx';
import { changeLayer, defaultMargin, fillsPage, moveTo, needFace, onPage, placeNow, readyFace, roomFor, type Text, withFont } from './text-model.ts';
import { texts } from './texts.ts';

export const setFont = (l: Text, id: string): void => {
  void needFace(id).then((face) => changeLayer(l, 'Schrift gewechselt', 'Changed style', (x) => withFont(x, readyFace(x.fontId) ?? null, face)), () => undefined);
};
/** Von Hand gewählte Größe beendet das Einpassen. */
export const setSize = (l: Text, size: number): void => changeLayer(l, 'Größe geändert', 'Changed size', (x) => ({ ...x, size, ...(x.frame?.fit && { frame: { ...x.frame, fit: false } }) }), 'size');

/** Rahmen der Tinte auf dem Blatt; beim Rahmentext zählt, was gezeichnet ist. */
function useBox(layer: Text): Box | null {
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  return layer.frame ? (drawn?.drawing?.groups.length ? sheetBox(sceneItem(layer, drawn)) : null) : inkBox(layer, drawn);
}

export function PlacePage({ layer, layout }: { layer: Text; layout: TextLayout | null }) {
  const t = useTexts(texts);
  const names = useTexts(placeTexts);
  const f = useFormat();
  const paper = useEditor((s) => s.doc.paper);
  const snap = useSettings((s) => s.snap);
  const dead = useSettings((s) => s.deadZones);
  const box = useBox(layer);
  const page = fillsPage(layer, paper);
  const [wanted, setWanted] = useState(() => (page ? Math.round(layer.transform.x) : defaultMargin(paper)));
  const margin = page ? Math.round(layer.transform.x) : wanted;
  const place = placeNow(layer, box, paper, margin);
  return (
    <>
      <div>
        <span className="text-head">{t.placeTitle}</span>
        <div className="nine-row">
          <NineGrid ratio={paper.w / paper.h} value={place} onChange={(p) => changeLayer(layer, 'Text verschoben', 'Moved text', (l) => moveTo(l, box, paper, margin, p))} />
          <div>
            <span className="font-medium">{place ? names[place] : t.free}</span>
            {box && <p className="ui-quiet text-small">{t.distances(f.mm(box.minX, 0), f.mm(box.minY, 0))}</p>}
          </div>
        </div>
      </div>
      <Slider
        label={t.margin}
        value={margin}
        min={4}
        max={Math.round(Math.min(paper.w, paper.h) * 0.3)}
        unit="mm"
        ends={[t.tight, t.airy]}
        onChange={(m) => {
          setWanted(m);
          changeLayer(layer, 'Rand geändert', 'Changed margin', (l) => (page ? onPage(l, roomFor(paper, m)) : place ? moveTo(l, box, paper, m, place) : l), 'rand');
        }}
      />
      {layer.frame && (
        <div>
          <Switch checked={layer.frame.fit} onChange={(fit) => changeLayer(layer, 'Einpassen umgestellt', 'Toggled fit', (l) => ({ ...l, frame: { ...l.frame!, fit, maxSize: 40 } }))}>
            {t.fit}
          </Switch>
          {layer.frame.fit && layout && layer.text && <p className="ui-quiet text-small mt-1">{t.fitValue(f.mm(layout.size))}</p>}
        </div>
      )}
      <div className="grid gap-2">
        <span className="font-medium">{t.ruling}</span>
        <Segmented
          label={t.ruling}
          full
          value={paper.ruling === 'dots' ? 'grid' : paper.ruling}
          onChange={(ruling) =>
            edit({ de: 'Linien geändert', en: 'Changed lines' }, (d) => ({
              ...d,
              paper: { ...d.paper, ruling, rulingSpacing: ruling === 'grid' ? 5 : ruling === 'lined' ? 9 : d.paper.rulingSpacing },
              layers: d.layers.map((l) => (l.id === layer.id && l.type === 'text' ? { ...l, onRuling: ruling === 'lined' } : l)),
            }))
          }
          options={[{ value: 'none', label: t.blank }, { value: 'lined', label: t.lined }, { value: 'grid', label: t.grid }]}
        />
        {paper.ruling !== 'none' && (
          <Switch checked={layer.onRuling} onChange={(onRuling) => changeLayer(layer, 'Zeilen auf Linien', 'Lines on ruling', (l) => ({ ...l, onRuling }))}>
            {t.onLines}
          </Switch>
        )}
        <Switch checked={snap} onChange={(v) => setSettings({ snap: v })}>
          {t.snap}
        </Switch>
        <Switch checked={dead} onChange={(v) => setSettings({ deadZones: v })}>
          {t.dead}
        </Switch>
      </div>
      <div className="text-photo">
        <Button icon="kamera" full onClick={() => runId('plate.photo')}>
          {t.photo}
        </Button>
        <p className="ui-quiet text-small mt-2">{t.photoHint}</p>
      </div>
    </>
  );
}

const ALIGN = [['left', 'alLinksT'], ['center', 'alMitteT'], ['right', 'alRechtsT']] as const;
/** Schwebende Leiste über dem Blatt: Schrift, Größe, Stift, Ausrichtung. */
export function FloatingBar({ layer, layout }: { layer: Text; layout: TextLayout | null }) {
  const t = useTexts(texts);
  const f = useFormat();
  const label = useLabel();
  const fonts = useFonts(layer.fontId);
  const size = layer.frame?.fit && layout ? layout.size : layer.size;
  const pen = `${label(penName(layer.pen))}, ${label(penSort(layer.pen))}`;
  return (
    <div className="text-bar" role="toolbar" aria-label={t.bar}>
      <Select label={t.font} size="md" value={layer.fontId} onChange={(id) => setFont(layer, id)} options={fonts.map((o) => ({ value: o.value, label: o.label }))} />
      <Popover
        label={t.size}
        width={280}
        trigger={
          <Button variant="ghost" iconEnd="runter" aria-label={`${t.size}: ${f.mm(size)}`}>
            <span className="ui-num">{f.mm(size)}</span>
          </Button>
        }
      >
        <Slider label={t.size} value={size} min={2} max={Math.max(20, size)} step={0.1} unit="mm" digits={1} ends={[t.small, t.large]} onChange={(v) => setSize(layer, v)} />
      </Popover>
      <PenPopover pen={layer.pen} onChange={(p) => changeLayer(layer, 'Stift gewechselt', 'Changed pen', (l) => ({ ...l, pen: p }), 'stift')}>
        <Button variant="ghost" iconEnd="runter" aria-label={t.penButton(pen)}>
          <InkChip color={layer.pen.color} />
        </Button>
      </PenPopover>
      <span className="ui-rule" />
      {ALIGN.map(([align, icon]) => (
        <IconButton key={align} icon={icon} label={t[align]} pressed={layer.align === align} onClick={() => changeLayer(layer, 'Text ausgerichtet', 'Aligned text', (l) => ({ ...l, align }))} />
      ))}
      <span className="ui-rule" />
      <IconButton icon="papierkorb" label={t.remove} onClick={() => removeLayers([layer.id])} />
    </div>
  );
}
