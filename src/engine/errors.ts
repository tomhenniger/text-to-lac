import type { Label } from './types.ts';

/** Fehler, dessen Text in der Oberfläche stehen darf. `code` ist für Tests und Verzweigungen. */
export class EngineError extends Error {
  readonly code: string;
  readonly label: Label;
  constructor(code: string, label: Label) {
    super(label.de);
    this.name = 'EngineError';
    this.code = code;
    this.label = label;
  }
}
