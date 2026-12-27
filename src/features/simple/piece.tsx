import './generators.css';
import { useState } from 'react';
import { useDrawings } from '../../app/drawings.ts';
import { removeLayers } from '../../app/layers.ts';
import { report } from '../../app/notify.ts';
import { addPageText } from '../../app/page-text.ts';
import { penName } from '../../app/pens.ts';
import { GENERATORS_VIEW, go } from '../../app/route.ts';
import { FillsSheet } from '../../app/fills-sheet.tsx';
import { inkBox } from '../../app/scene.ts';
import { SheetScale } from '../../app/sheet-scale.tsx';
import { alignShift } from '../../engine/place.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import type { Layer } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { editLayer, useEditor } from '../../store/editor.ts';
import { Button } from '../../ui/button.tsx';
import type { Box } from '../../ui/canvas/index.ts';
import { Icon } from '../../ui/icon.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { NineGrid } from '../../ui/nine-grid.tsx';
import { Slider } from '../../ui/slider.tsx';
import { Notice } from '../../ui/status.tsx';
import type { Place } from '../../ui/texts.ts';
import { texts } from './generator-texts.ts';
import { PenPopover } from './pens.tsx';
import { cellOf, defaultMargin, type Piece, placeIn, roomFor } from './text-model.ts';

/** Kachel und Spielart zu einer Ebene, für den Weg zurück zu ihren Reglern. */
function origin(l: Piece): Record<string, string> {
  if (l.type === 'image' || l.generator === 'tsp') return { art: 'punkte' };
  if (l.generator === 'spotify') return { art: 'qr', form: 'spotify' };
  if (l.generator !== 'model') return { art: l.generator };
  const form = { technical: 'blatt', grid: 'folge' }[String(l.params.layout)];
  return { art: 'model', datei: l.assetId ?? '', ...(form && { form }) };
}
/** Um die Mitte größer oder kleiner. */
function scaled(l: Layer, box: Box, k: number): Layer {
  const { transform: at } = l;
  const [cx, cy] = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
  return { ...l, transform: { ...at, scale: at.scale * k, x: cx + (at.x - cx) * k, y: cy + (at.y - cy) * k } };
}

/** Spalte zu etwas Erzeugtem auf dem Blatt: Stift, Größe, Platz und der Weg zurück zu den Reglern. */
export function PiecePanel({ layer }: { layer: Piece }) {
  const t = useTexts(texts);
  const label = useLabel();
  const f = useFormat();
  const drawn = useDrawings((s) => s.byLayer.get(layer.id));
  const [wanted, setWanted] = useState<Place | null>(null);
  const paper = useEditor((s) => s.doc.paper);
  const box = inkBox(layer, drawn);
  const pen = `${label(penName(layer.pen))} ${f.number(layer.pen.width, 1)}`;
  const area = roomFor(paper, defaultMargin(paper));
  const fixed = fillsPaper(layer);
  const width = box ? box.maxX - box.minX : 0;
  const change = (de: string, en: string, to: (l: Layer) => Layer, merge?: string): void => editLayer(layer.id, { de, en }, to, merge);
  // Alte Umschläge aus Version 1 haben keine Kachel mit Reglern.
  const settings = !(layer.type === 'generator' && layer.generator === 'letter');
  return (
    <>
      <h1 className="ui-truncate flex-none">{layer.name}</h1>
      {drawn?.state === 'failed' && drawn.error && <Notice title={label(drawn.error)} />}
      {drawn?.drawing?.unavailable && <Notice tone="warning" title={t.gone} />}
      {settings && (
        <Button full icon="regler" onClick={() => go(GENERATORS_VIEW, { ...origin(layer), ebene: layer.id })}>
          {t.change}
        </Button>
      )}
      <PenPopover pen={layer.pen} onChange={(next) => change('Stift gewechselt', 'Changed pen', (l) => ({ ...l, pen: next }), 'stift')}>
        <button type="button" className="ui-field" data-size="lg" aria-label={t.penButton(pen)}>
          <InkChip color={layer.pen.color} />
          <span className="ui-truncate">{pen}</span>
          <Icon name="runter" size={16} className="ui-chevron" />
        </button>
      </PenPopover>
      {fixed && layer.type === 'generator' && (
        <div className="grid gap-3">
          <FillsSheet />
          <SheetScale value={String(layer.params.scale ?? 'auto')} sheet={drawn?.drawing?.sheet} onChange={(scale) => change('Maßstab geändert', 'Changed scale', (l) => (l.type === 'generator' ? { ...l, params: { ...l.params, scale } } : l))} />
        </div>
      )}
      {box && !fixed && (
        <>
          <Slider label={t.pieceSize} value={Math.round(width)} min={10} max={Math.max(Math.round(paper.w), Math.round(width))} unit="mm" ends={[t.small, t.large]} onChange={(w) => change('Größe geändert', 'Changed size', (l) => scaled(l, box, w / width), 'size')} />
          <div>
            <span className="ui-label">{t.place}</span>
            <div className="nine-row">
              <NineGrid
                ratio={paper.w / paper.h}
                value={placeIn(box, area, 0.6, wanted)}
                onChange={(p) => {
                  setWanted(p);
                  const [dx, dy] = alignShift(box, area, cellOf(p));
                  change('Verschoben', 'Moved', (l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } }));
                }}
              />
              <p className="ui-quiet gen-small">{t.distances(f.mm(box.minX, 0), f.mm(box.minY, 0))}</p>
            </div>
          </div>
        </>
      )}
      <div className="grid gap-1 justify-items-start">
        <Button variant="ghost" icon="kacheln" onClick={() => go(GENERATORS_VIEW, { dazu: '1' })}>
          {t.another}
        </Button>
        <Button variant="ghost" icon="text" onClick={() => void addPageText().catch(report)}>
          {t.write}
        </Button>
        <Button variant="ghost" icon="papierkorb" onClick={() => removeLayers([layer.id])}>
          {t.remove}
        </Button>
      </div>
    </>
  );
}
