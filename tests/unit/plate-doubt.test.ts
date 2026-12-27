import { describe } from 'vitest';
import { checkScenes } from '../support/plate-check.ts';

describe('Lieber fragen als raten', () => checkScenes('fremd', 'raster-10', 'dunkler-tisch', 'verdeckt', 'ohne-platte', 'unscharf', 'ueberlappt'));
