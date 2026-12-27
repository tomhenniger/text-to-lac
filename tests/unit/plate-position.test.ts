import { describe } from 'vitest';
import { checkScenes } from '../support/plate-check.ts';

describe('Lage auf der Platte unter 2 mm genau', () => checkScenes('steil', 'quer', 'letter', 'rot', 'mehrere', 'holz', 'hand'));
