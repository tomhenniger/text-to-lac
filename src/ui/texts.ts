import { defineTexts } from '../i18n/index.ts';

export const texts = defineTexts({
  atLeast: { de: (v: string) => `Mindestens ${v}`, en: (v: string) => `At least ${v}` },
  atMost: { de: (v: string) => `Höchstens ${v}`, en: (v: string) => `At most ${v}` },
  notANumber: { de: 'Das ist keine Zahl', en: 'That is not a number' },
  close: { de: 'Schließen', en: 'Close' },
  cancel: { de: 'Abbrechen', en: 'Cancel' },
  details: { de: 'Einzelheiten', en: 'Details' },
  reorderHelp: { de: 'Leertaste greift, Pfeile verschieben, Escape bricht ab', en: 'Space grabs, arrows move, Escape cancels' },
  grabbed: { de: (n: number, of: number) => `Gegriffen, Platz ${n} von ${of}`, en: (n: number, of: number) => `Grabbed, position ${n} of ${of}` },
  moved: { de: (n: number, of: number) => `Platz ${n} von ${of}`, en: (n: number, of: number) => `Position ${n} of ${of}` },
  dropped: { de: (n: number, of: number) => `Abgelegt auf Platz ${n} von ${of}`, en: (n: number, of: number) => `Dropped at position ${n} of ${of}` },
  dropCancelled: { de: 'Verschieben abgebrochen', en: 'Move cancelled' },
  done: { de: 'erledigt', en: 'done' },
  steps: { de: 'Schritte', en: 'Steps' },
  zoom: { de: 'Zoom', en: 'Zoom' },
  zoomIn: { de: 'Vergrößern', en: 'Zoom in' },
  zoomOut: { de: 'Verkleinern', en: 'Zoom out' },
  fit: { de: 'Blatt einpassen', en: 'Fit sheet to window' },
  place: { de: 'Platz auf dem Blatt', en: 'Position on the sheet' },
  saving: { de: 'wird gesichert', en: 'saving' },
  savedAt: { de: (t: string) => `gesichert um ${t}`, en: (t: string) => `saved at ${t}` },
  saveFailed: { de: 'nicht gesichert', en: 'not saved' },
  compare: { de: 'Trennlinie zwischen vorher und nachher', en: 'Divider between before and after' },
  time: { de: 'Zeit', en: 'Time' },
  color: { de: 'Farbe', en: 'Color' },
});

export const placeTexts = defineTexts({
  topLeft: { de: 'Oben links', en: 'Top left' },
  topCenter: { de: 'Oben Mitte', en: 'Top center' },
  topRight: { de: 'Oben rechts', en: 'Top right' },
  middleLeft: { de: 'Mitte links', en: 'Middle left' },
  middleCenter: { de: 'Mitte', en: 'Center' },
  middleRight: { de: 'Mitte rechts', en: 'Middle right' },
  bottomLeft: { de: 'Unten links', en: 'Bottom left' },
  bottomCenter: { de: 'Unten Mitte', en: 'Bottom center' },
  bottomRight: { de: 'Unten rechts', en: 'Bottom right' },
});
export type Place = keyof typeof placeTexts;

export const cornerTexts = defineTexts({
  topLeft: { de: 'Ecke oben links', en: 'Top left corner' },
  topRight: { de: 'Ecke oben rechts', en: 'Top right corner' },
  bottomRight: { de: 'Ecke unten rechts', en: 'Bottom right corner' },
  bottomLeft: { de: 'Ecke unten links', en: 'Bottom left corner' },
});
