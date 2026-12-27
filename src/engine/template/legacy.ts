import type { Sheet, SheetCell } from './sheet.ts';
import { markerPositions } from './sheet.ts';

/** Zeichenfolge der v1-Vorlage, je Zeichen drei Kästchen. */
const V1_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789äöüÄÖÜß.,;:!?-\'()"@€&+=/%';
const COLUMNS = 7;
const ROWS = 15;
export const V1_PAGES = 3;
export const V1_ID = { x: 22, y: 13.5, box: 3, gap: 2, bits: 6 };

/** Seite 0..2 der Vorlage aus Version 1. */
export function legacySheet(page: number): Sheet {
  const cells: SheetCell[] = [...V1_CHARS].flatMap((key, c) =>
    [0, 1, 2].flatMap((variant) => {
      const slot = c * 3 + variant;
      const at = slot - page * COLUMNS * ROWS;
      if (at < 0 || at >= COLUMNS * ROWS) return [];
      return [
        {
          key,
          variant,
          position: 'any' as const,
          kind: 'glyph' as const,
          x: 12 + (at % COLUMNS) * 24,
          y: 26 + Math.floor(at / COLUMNS) * 16,
          w: 24,
          h: 16,
          inkX: 4,
          inkY: 0,
          capY: 3,
          xHeightY: 5.2,
          baseY: 10,
          descY: 12.5,
        },
      ];
    }),
  );
  return { template: 'v1', format: 'A4', page, w: 210, h: 297, marker: { size: 6, positions: markerPositions(210, 297) }, cells, divider: null, id: null };
}
