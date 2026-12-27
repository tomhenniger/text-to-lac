import { useEffect, useState } from 'react';
import { useSettings } from '../store/settings.ts';
import type * as Dead from './dead.tsx';

/** Tote Zonen kommen gleich nach dem Start: Das Blatt soll nicht auf sie warten. `null`: noch nicht da oder abgeschaltet. */
let parts: typeof Dead | null = null;
export function useDead(): typeof parts {
  const on = useSettings((s) => s.deadZones);
  const [, loaded] = useState(parts);
  useEffect(() => {
    if (on && !parts) void import('./dead.tsx').then((m) => loaded((parts = m)), () => undefined);
  }, [on]);
  return on ? parts : null;
}
