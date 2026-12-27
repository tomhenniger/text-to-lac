import { describe } from 'vitest';
import { checkScenes } from '../support/plate-check.ts';

describe('Linien und Kästchen', () => checkScenes('formular', 'form-en', 'karte', 'liniert', 'liniert-quer', 'kariert', 'falz', 'brief'));
