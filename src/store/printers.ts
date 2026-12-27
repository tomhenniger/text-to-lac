import { create } from 'zustand';
import { MAX_OFFSET } from '../engine/calibration.ts';
import { NO_OFFSET, type Offset } from '../engine/output/guard.ts';
import { getMeta, setMeta } from './db.ts';
import { check, id, list, num, object, oneOf, orNull, text } from './schema.ts';

/** Ein Drucker mit seinem eingemessenen Versatz. Er gilt für alle Projekte und steht deshalb nicht im Dokument. */
export interface Printer {
  id: string;
  /** Leer, solange ihm niemand einen Namen gegeben hat. */
  name: string;
  machine: 'A2L';
  offset: Offset;
  measuredAt: string | null;
}
interface Printers {
  printers: Printer[];
  active: string;
}
const FIRST: Printers = { printers: [{ id: 'a2l', name: '', machine: 'A2L', offset: NO_OFFSET, measuredAt: null }], active: 'a2l' };
const mm = num(-MAX_OFFSET, MAX_OFFSET);
const stored = object<Printers>({
  printers: list(object<Printer>({ id, name: text(300), machine: oneOf('A2L'), offset: object<Offset>({ dx: mm, dy: mm }), measuredAt: orNull(text(40)) }), 100, 1),
  active: id,
});

export const usePrinters = create<Printers>(() => FIRST);
export const activePrinter = ({ printers, active }: Printers = usePrinters.getState()): Printer => printers.find((p) => p.id === active) ?? printers[0]!;
/** Versatz für den Auftrag `lac` und die Prüfung davor. */
export const printerOffset = (): Offset => activePrinter().offset;

export async function loadPrinters(): Promise<void> {
  try {
    const raw = await getMeta('printers');
    usePrinters.setState(raw ? check(stored, raw, 'printers') : FIRST);
  } catch {
    // Unlesbares gilt als nicht eingemessen; ein falscher Versatz wäre schlimmer als keiner.
    usePrinters.setState(FIRST);
  }
}
async function save(next: Printers): Promise<void> {
  await setMeta('printers', next);
  usePrinters.setState(next);
}
/** Fügt einen Drucker hinzu oder ändert ihn. */
export function putPrinter(printer: Printer): Promise<void> {
  const { printers, active } = usePrinters.getState();
  return save({ active, printers: printers.some((p) => p.id === printer.id) ? printers.map((p) => (p.id === printer.id ? printer : p)) : [...printers, printer] });
}
export const choosePrinter = (active: string): Promise<void> => save({ ...usePrinters.getState(), active });
export async function dropPrinter(gone: string): Promise<void> {
  const { printers, active } = usePrinters.getState();
  const rest = printers.filter((p) => p.id !== gone);
  if (rest.length) await save({ printers: rest, active: active === gone ? rest[0]!.id : active });
}
