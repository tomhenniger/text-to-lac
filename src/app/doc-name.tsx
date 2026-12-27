import { lazy, Suspense, useState } from 'react';
import { useEditor } from '../store/editor.ts';
import { Button } from '../ui/button.tsx';

const load = () => import('./doc-rename.tsx');
const DocRename = lazy(load);

/** Name des Dokuments; ein Klick öffnet das Feld zum Umbenennen. */
export function DocName({ chevron }: { chevron?: boolean }) {
  const name = useEditor((s) => s.doc.name);
  const [used, setUsed] = useState(false);
  const props = { variant: 'ghost', className: 'min-w-0', ...(chevron && { iconEnd: 'runter' as const }) } as const;
  const text = <span className={`ui-truncate ${chevron ? '' : 'font-semibold'}`}>{name}</span>;
  const first = (
    <Button {...props} aria-haspopup="dialog" onPointerEnter={() => void load()} onFocus={() => void load()} onClick={() => setUsed(true)}>
      {text}
    </Button>
  );
  if (!used) return first;
  return (
    <Suspense fallback={first}>
      <DocRename trigger={<Button {...props}>{text}</Button>} />
    </Suspense>
  );
}
