import { realWords, type RealWord } from '../../engine/proof/guess.ts';
import type { ChangeKind, ProofReview } from '../../engine/proof/review.ts';
import type { ProofPlan } from '../../engine/proof/sheet.ts';
import type { AlignResult, PenStroke } from '../../engine/align/types.ts';
import type { Pen, Stroke } from '../../engine/types.ts';
import { getMeta, setMeta } from '../../store/db.ts';

/** Eine Auswertung. Die Zeilen vom Foto bleiben nur bei der jüngsten, sie sind groß. */
export interface StoredReview {
  id: string;
  at: string;
  review: ProofReview;
  plan: ProofPlan | null;
  lines: Stroke[][];
  /** Was davon übernommen ist: Ein zweites Mal wäre doppelt. */
  taken: { changes: readonly ChangeKind[]; glyphs: readonly string[] } | null;
}
/** Alles zum Prüfblatt einer Schrift. Die Baupläne braucht das Einlesen, darum bleiben mehrere liegen. */
export interface ProofFile {
  plans: readonly ProofPlan[];
  reviews: readonly StoredReview[];
  /** Echte Wörter aus einer Textprobe: Damit geht das Ratespiel auch ohne gedrucktes Blatt. */
  words: readonly RealWord[];
  pen: Pen | null;
}
const EMPTY: ProofFile = { plans: [], reviews: [], words: [], pen: null };
const key = (fontId: string): string => `pruefblatt:${fontId}`;

export const loadProof = async (fontId: string): Promise<ProofFile> => ({ ...EMPTY, ...((await getMeta(key(fontId))) as Partial<ProofFile> | undefined) });
export async function changeProof(fontId: string, change: (old: ProofFile) => ProofFile): Promise<ProofFile> {
  const next = change(await loadProof(fontId));
  await setMeta(key(fontId), next);
  return next;
}
export const withPlan = (f: ProofFile, plan: ProofPlan): ProofFile => ({ ...f, plans: [plan, ...f.plans.filter((p) => p.stamp !== plan.stamp)].slice(0, 12) });
export const withReview = (f: ProofFile, next: StoredReview): ProofFile => ({ ...f, reviews: [next, ...f.reviews.map((r) => ({ ...r, plan: null, lines: [] }))].slice(0, 12) });
export const withTaken = (f: ProofFile, id: string, taken: StoredReview['taken']): ProofFile => ({ ...f, reviews: f.reviews.map((r) => (r.id === id ? { ...r, taken } : r)) });

/** Hebt gut gelesene Wörter einer Textprobe fürs Ratespiel auf. `ratio` ist Versalhöhe durch x-Höhe. */
export const keepWords = (fontId: string, result: AlignResult, strokes: readonly PenStroke[], ratio: number): Promise<ProofFile> =>
  changeProof(fontId, (f) => ({ ...f, words: realWords(result, strokes, result.xHeight * ratio).slice(0, 60) }));
