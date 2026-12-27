import { useMemo, useState } from 'react';
import { betterPlace } from '../engine/better.ts';
import type { Box } from '../engine/geometry.ts';
import type { Offset } from '../engine/output/guard.ts';
import type { Paper } from '../engine/types.ts';
import { useFormat } from '../i18n/format.ts';
import { defineTexts, useTexts } from '../i18n/index.ts';
import { edit, useEditor } from '../store/editor.ts';
import { Button, IconButton } from '../ui/button.tsx';
import { go } from './route.ts';

const texts = defineTexts({
  moveBack: { de: (mm: string) => `${mm} nach hinten`, en: (mm: string) => `${mm} back` },
  moveFront: { de: (mm: string) => `${mm} nach vorn`, en: (mm: string) => `${mm} forward` },
  moveLeft: { de: (mm: string) => `${mm} nach links`, en: (mm: string) => `${mm} left` },
  moveRight: { de: (mm: string) => `${mm} nach rechts`, en: (mm: string) => `${mm} right` },
  move: { de: (ways: string, all: boolean) => `Papier ${ways} schieben, dann erreicht der Stift ${all ? 'alles' : 'mehr davon'}`, en: (ways: string, all: boolean) => `Move the paper ${ways} so the pen reaches ${all ? 'all of it' : 'more of it'}` },
  turn: { de: (all: boolean) => `Papier um 90° gedreht anlegen, dann erreicht der Stift ${all ? 'alles' : 'mehr davon'}`, en: (all: boolean) => `Turn the paper by 90° so the pen reaches ${all ? 'all of it' : 'more of it'}` },
  and: { de: ' und ', en: ' and ' },
  apply: { de: 'So anlegen', en: 'Place it there' },
  again: { de: 'Neues Foto', en: 'New photo' },
  hide: { de: 'Hinweis ausblenden', en: 'Hide this hint' },
});

/** Kurzer Hinweis unten über dem Blatt, mit dem Weg, der hilft. */
export function DeadHint({ paper, offset, ink }: { paper: Paper; offset: Offset; ink: Box | null }) {
  const t = useTexts(texts);
  const f = useFormat();
  // Das Bild unter einer Nachzeichnung ist kein Foto der Platte.
  const photo = useEditor(({ doc: { underlay, layers } }) => underlay !== null && !layers.some((l) => 'imageId' in l && l.imageId === underlay.imageId));
  const docId = useEditor((s) => s.doc.id);
  const [closed, setClosed] = useState('');
  const better = useMemo(() => betterPlace(paper, offset, ink), [paper, offset, ink]);
  if (!better || closed === docId) return null;
  const ways = [
    ...(better.dx ? [(better.dx > 0 ? t.moveRight : t.moveLeft)(f.mm(Math.abs(better.dx), 0))] : []),
    ...(better.dy ? [(better.dy > 0 ? t.moveFront : t.moveBack)(f.mm(Math.abs(better.dy), 0))] : []),
  ].join(t.and);
  return (
    <div className="ui-dead-hint" role="status">
      <span>{better.kind === 'turn' ? t.turn(better.all) : t.move(ways, better.all)}</span>
      {/* Mit Foto liegt das Papier wirklich dort: Dann hilft nur anders hinlegen und neu fotografieren. */}
      {photo ? <Button size="sm" onClick={() => go('platte')}>{t.again}</Button> : <Button size="sm" onClick={() => edit({ de: 'Papier anders angelegt', en: 'Placed the paper differently' }, (d) => ({ ...d, paper: better.paper }))}>{t.apply}</Button>}
      <IconButton icon="x" size="sm" label={t.hide} onClick={() => setClosed(docId)} />
    </div>
  );
}
