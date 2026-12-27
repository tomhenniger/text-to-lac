import { useMemo } from 'react';
import DimsList from '../../app/dims/list.tsx';
import { useDrawings } from '../../app/drawings.ts';
import { historyLabel } from '../../app/layers.ts';
import type { ParamValues } from '../../engine/params.ts';
import type { Layer } from '../../engine/types.ts';
import { editLayer } from '../../store/editor.ts';
import { hostOf } from './dims-tool.ts';

export default function DimsProps({ layer }: { layer: Extract<Layer, { type: 'generator' }> }) {
  const drawing = useDrawings((s) => s.byLayer.get(layer.id)?.drawing);
  const host = useMemo(() => hostOf(layer, drawing), [layer, drawing]);
  const set = (values: ParamValues): void => editLayer(layer.id, historyLabel([layer.id], 'neu bemaßt', 'Changed dimensions of'), (l) => (l.type === 'generator' ? { ...l, params: { ...l.params, ...values } } : l));
  return <DimsList host={host} raw={layer.params} onChange={set} />;
}
