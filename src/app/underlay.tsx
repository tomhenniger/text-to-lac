import type { ReactNode } from 'react';
import type { Underlay } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { css } from '../ui/canvas/geometry.ts';
import { useDrawings } from './drawings.ts';
import { usePhoto } from './photo-view.ts';

/**
 * Bild unter dem Entwurf: das entzerrte Foto der Platte oder die Vorlage einer Nachzeichnung. Gehört eine Nachzeichnung
 * dazu, liegt es genau unter ihr, auch gespiegelt und gerade gerückt. Gezeichnet wird es nie.
 * `children` liegen darauf, in seinem Maß.
 */
export function UnderlayImage({ underlay, whole, children }: { underlay: Underlay; /** Auch neben dem Blatt zeigen. */ whole?: boolean; children?: ReactNode }) {
  const found = useEditor((s) => s.doc.layers.find((l) => (l.type === 'trace' || l.type === 'image') && l.imageId === underlay.imageId));
  const layer = found?.type === 'trace' || found?.type === 'image' ? found : null;
  const height = useDrawings((s) => (layer ? s.byLayer.get(layer.id)?.drawing?.h : undefined));
  const { photo } = usePhoto(underlay.visible ? underlay.imageId : null, layer?.type === 'trace' ? layer.corners : null);
  if (!underlay.visible) return null;
  const { x, y, scale, rotation } = layer?.transform ?? { x: underlay.x, y: underlay.y, scale: 1, rotation: underlay.rotation };
  const width = layer?.width ?? underlay.width;
  return (
    <div className="ui-under" data-whole={whole || undefined}>
      <div style={{ left: `calc(var(--mm) * ${x})`, top: `calc(var(--mm) * ${y})`, width: `calc(var(--mm) * ${width})`, transform: css({ x: 0, y: 0, scale, rotation }) }}>
        {photo && (
          <img
            src={photo.src}
            alt=""
            draggable={false}
            style={{ height: `calc(var(--mm) * ${height || width / photo.ratio})`, opacity: underlay.opacity, ...(layer?.mirrored && { transform: 'scaleX(-1)' }) }}
          />
        )}
        {children}
      </div>
    </div>
  );
}
