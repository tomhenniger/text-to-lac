import { sheet } from '../../app/ui-state.ts';
import { transformer } from '../../engine/geometry.ts';
import type { TextLayout } from '../../engine/text/layout.ts';
import { Anchored, useZoom } from '../../ui/canvas/index.ts';
import { caretAt, type Text } from './text-model.ts';

/** Schreibmarke auf dem Papier, dort, wo der nächste Buchstabe hinkommt. */
export function Caret({ layer, layout, index }: { layer: Text; layout: TextLayout; index: number }) {
  useZoom(sheet);
  const [x, y] = caretAt(layer, layout, index);
  const at = transformer(layer.transform)([x, y]);
  const height = layout.size * layer.transform.scale * sheet.camera.scale;
  return (
    <Anchored at={at}>
      <i key={index} className="text-caret" style={{ height: height * 1.5, top: -height * 1.2, transform: `rotate(${layer.transform.rotation}deg)`, background: layer.pen.color }} />
    </Anchored>
  );
}
