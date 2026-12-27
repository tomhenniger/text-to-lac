import { type ReactNode, useEffect, useState } from 'react';
import { MAX_IMAGE_PIXELS, readImageHeader } from '../engine/imaging/header.ts';
import type { Underlay } from '../engine/types.ts';
import { type Asset, read } from '../store/db.ts';
import { report } from './notify.ts';
import { useObjectUrl } from './photo.ts';

/** Art und Größe sagt der Inhalt. Der gespeicherte Typ stammt womöglich aus einer fremden Projektdatei. */
function picture(a: Asset): Blob | null {
  const head = a.kind === 'image' ? readImageHeader(new Uint8Array(a.data)) : null;
  if (!head || (head.size && head.size.w * head.size.h > MAX_IMAGE_PIXELS)) return null;
  return new Blob([a.data], { type: `image/${head.type}` });
}

/** Ein abgelegtes Bild als Adresse; null, solange es lädt oder fehlt. */
export function useAsset(id: string | null): string | null {
  const [found, setFound] = useState<{ id: string; blob: Blob } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    read('assets', id).then((a) => {
      const blob = a && picture(a);
      if (live && blob) setFound({ id, blob });
    }, report);
    return () => void (live = false);
  }, [id]);
  return useObjectUrl(found && found.id === id ? found.blob : null);
}

/** Bild unter dem Entwurf, etwa das entzerrte Foto der Platte. Gezeichnet wird es nie. `children` liegen darauf, in seinem Maß. */
export function UnderlayImage({ underlay, whole, children }: { underlay: Underlay; /** Auch neben dem Blatt zeigen. */ whole?: boolean; children?: ReactNode }) {
  const url = useAsset(underlay.imageId);
  if (!underlay.visible) return null;
  return (
    <div className="ui-under" data-whole={whole || undefined}>
      <div style={{ left: `calc(var(--mm) * ${underlay.x})`, top: `calc(var(--mm) * ${underlay.y})`, width: `calc(var(--mm) * ${underlay.width})`, transform: `rotate(${underlay.rotation}deg)` }}>
        {url && <img src={url} alt="" style={{ opacity: underlay.opacity }} />}
        {children}
      </div>
    </div>
  );
}
