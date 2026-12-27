import { useEffect, useState } from 'react';
import { read } from '../../store/db.ts';

const names = new Map<string, string>();
/** Dateiname zu einer Kennung, für „aus haus.jpg“. */
export function useAssetName(id: string | null): string {
  const [name, setName] = useState({ id, text: id ? (names.get(id) ?? '') : '' });
  useEffect(() => {
    let live = true;
    if (id) void read('assets', id).then((a) => {
      if (a) names.set(id, a.name);
      if (live) setName({ id, text: a?.name ?? '' });
    }, () => undefined);
    return () => void (live = false);
  }, [id]);
  return name.id === id ? name.text : '';
}
