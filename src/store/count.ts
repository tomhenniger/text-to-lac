const HOST = 'handschrift.art';

/** Zählt einen Seitenaufruf bei GoatCounter: nur der Pfad, kein Drittskript. Aus bei „Do Not Track“ und GPC. */
export function countVisit(path: '/' | '/app/'): void {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (location.hostname !== HOST || nav.doNotTrack === '1' || nav.globalPrivacyControl) return;
  const query = new URLSearchParams({ p: path, rnd: crypto.randomUUID().slice(0, 8) });
  void fetch(`https://tomhenniger.goatcounter.com/count?${query}`, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true }).catch(() => undefined);
}
