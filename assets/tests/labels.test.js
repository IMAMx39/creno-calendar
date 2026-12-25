// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { DEFAULT_LABELS, mergeLabels, moreLabel } from '../src/labels.js';

describe('mergeLabels', () => {
    it('is in English by default', () => {
        expect(mergeLabels()).toEqual(DEFAULT_LABELS);
        expect(mergeLabels(null)).toEqual(DEFAULT_LABELS);
    });

    it('replaces only the known and filled labels', () => {
        const labels = mergeLabels({ today: 'Aujourd’hui', next: '', previous: null, unknown: 'x' });

        expect(labels).toEqual({ ...DEFAULT_LABELS, today: 'Aujourd’hui' });
    });
});

describe('moreLabel', () => {
    const labels = mergeLabels({ moreOne: '+{count} autre', moreOther: '+{count} autres' });

    it.each([[1, '+1 autre'], [2, '+2 autres'], [12, '+12 autres']])('%i', (count, expected) => {
        expect(moreLabel(labels, count, 'fr')).toBe(expected);
    });
});
