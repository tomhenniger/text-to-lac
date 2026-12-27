import { describe } from 'vitest';
import { checkScenes } from '../support/plate-check.ts';

describe('Schutzfolie, Magnete und Überstand', () => checkScenes('folie-magnete', 'leiste', 'magnet-ecke', 'magnet-formular', 'ueberstand-hell', 'ueberstand-seite'));
