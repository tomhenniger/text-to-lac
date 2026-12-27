import { create } from 'zustand';
import type { Target } from '../../engine/model3d/own.ts';

/** Bedienung der Maße auf einem Ansichtenblatt, die nicht ins Dokument gehört. */
interface Dims {
  /** Ebene, für die gerade ein Maß entsteht. */
  adding: string | null;
  /** Erstes Ende, wenn ein Abstand oder Winkel entsteht. */
  first: Target | null;
  /** Hier würde ein Klick einrasten. */
  hover: Target | null;
  /** Hervorgehoben, weil jemand darauf zeigt. */
  lit: string | null;
  /** Gewähltes Maß. */
  picked: string | null;
}
const NOTHING: Dims = { adding: null, first: null, hover: null, lit: null, picked: null };
export const useDims = create<Dims>(() => NOTHING);
export const stopDims = (): void => useDims.setState(NOTHING);
export const startAdding = (key: string | null): void => useDims.setState({ ...NOTHING, adding: key });
