import { useDrawings } from '../../app/drawings.ts';
import { useEditor } from '../../store/editor.ts';
import { css } from '../../ui/canvas/geometry.ts';
import { usePhoto } from './photo.ts';

/** Die Vorlage: blasses Foto auf dem Papier, unter der Tinte. Gehört eine Nachzeichnung dazu, liegt es genau unter ihr. */
export function UnderlayImage() {
  const underlay = useEditor((s) => s.doc.underlay);
  const layer = useEditor((s) => s.doc.layers.find((l) => (l.type === 'trace' || l.type === 'image') && l.imageId === underlay?.imageId));
  const drawn = useDrawings((s) => (layer ? s.byLayer.get(layer.id)?.drawing : undefined));
  const { photo } = usePhoto(underlay?.imageId ?? null, layer?.type === 'trace' ? layer.corners : null);
  if (!underlay || !photo) return null;
  const own = layer?.type === 'trace' || layer?.type === 'image' ? layer : null;
  const width = own?.width ?? underlay.width;
  const place = own?.transform ?? { x: underlay.x, y: underlay.y, scale: 1, rotation: underlay.rotation };
  const m = css({ ...place, x: 0, y: 0 });
  return (
    <img
      src={photo.src}
      alt=""
      draggable={false}
      className="underlay"
      style={{ left: `calc(var(--mm) * ${place.x})`, top: `calc(var(--mm) * ${place.y})`, width: `calc(var(--mm) * ${width})`, height: `calc(var(--mm) * ${drawn?.h && own ? drawn.h : width / photo.ratio})`, opacity: underlay.opacity, transform: own?.mirrored ? `${m} translateX(100%) scaleX(-1)` : m }}
    />
  );
}
