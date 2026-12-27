import { useEffect, useId, useState } from 'react';
import type { Origin, Trial } from '../../engine/font/trial.ts';
import type { HandFont } from '../../engine/types.ts';
import { pathData } from '../../ui/ink.tsx';
import { drawing } from '../../workers/client.ts';

const COLOR: Record<Origin, string> = { own: 'var(--color-tinte-blau)', derived: 'var(--color-ergaenzt)', borrowed: 'var(--color-ergaenzt)' };

/** Probetext im Worker setzen. Beim Schreiben zählt nur der letzte Stand, das alte Bild bleibt so lange stehen. */
export function useProof(font: HandFont | null, text: string, size: number, width: number | null, options: { lineHeight?: number; seed?: number } = {}): Trial | null {
  const [proof, setProof] = useState<Trial | null>(null);
  const { lineHeight, seed } = options;
  const id = useId();
  useEffect(() => {
    if (!font) return;
    let live = true;
    drawing.run('trial', { font, text, size, width, ...(lineHeight !== undefined && { lineHeight }), ...(seed !== undefined && { seed }) }, { key: `proof${id}` }).then((p) => live && setProof(p), () => undefined);
    return () => void (live = false);
  }, [font, text, size, width, lineHeight, seed, id]);
  return proof;
}

/** Zeigt ihn auf Papier: Eigenes blau, Ergänztes blass. */
export function ProofView({ proof, w, h, x = 0, y = 0, label, pen = 0.5, color, className = '' }: { proof: Trial | null; w: number; h: number; x?: number; y?: number; label: string; pen?: number; color?: string; className?: string }) {
  return (
    <svg className={`ui-paper cap-proof ${className}`} viewBox={`${-x} ${-y} ${w} ${h}`} role="img" aria-label={label} data-ready={proof ? '' : undefined}>
      {proof?.groups.map((g) => g.strokes.length > 0 && <path key={g.origin} className="ui-line" d={pathData(g.strokes)} stroke={g.origin === 'own' && color ? color : COLOR[g.origin]} strokeWidth={pen} />)}
    </svg>
  );
}
