// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { formatDate, isDate, parse, viewRows } from '../src/dates.js';
import { isLong, lastWorkingDay, layoutColumns, layoutList, layoutPlanning, layoutRows } from '../src/layout.js';

const event = (id, start, end) => Object.freeze({ id, start: parse(start), end: parse(end), allDay: isDate(start) });
/** Event of Thursday 24 December 2026. */
const at = (id, start, end) => event(id, `2026-12-24T${start}:00`, `2026-12-24T${end}:00`);
const week = viewRows('week', parse('2026-12-24'))[0];
const thursday = parse('2026-12-24');

/** "id row column+span", with < and > when the event continues outside. */
const rowsOf = ({ segments }) => segments.map(({ event: { id }, row, column, span, isStart, isEnd }) => `${isStart ? '' : '<'}${id}${isEnd ? '' : '>'} ${row} ${column}+${span}`);
/** "id column+span/columns". */
const columnsOf = (segments) => segments.map(({ event: { id }, column, span, columns }) => `${id} ${column}+${span}/${columns}`);

describe('isLong', () => {
    it.each([
        ['a day', event('a', '2026-12-24', '2026-12-25'), true],
        ['24 hours', event('a', '2026-12-24T09:00:00', '2026-12-25T09:00:00'), true],
        ['a night', event('a', '2026-12-24T09:00:00', '2026-12-25T08:59:00'), false],
        ['24 hours across a clock change', event('a', '2027-03-27T12:00:00', '2027-03-28T12:00:00'), true],
    ])('%s', (_, value, expected) => {
        expect(isLong(value)).toBe(expected);
    });
});

describe('layoutRows', () => {
    it('places nothing without events', () => {
        expect(layoutRows([], week)).toEqual({ segments: [], hidden: [0, 0, 0, 0, 0, 0, 0] });
    });

    it('ignores the events of the other weeks', () => {
        expect(layoutRows([
            event('before', '2026-12-20', '2026-12-21'),
            event('until midnight', '2026-12-20T20:00:00', '2026-12-21T00:00:00'),
            event('after', '2026-12-28T00:00:00', '2026-12-28T01:00:00'),
        ], week).segments).toEqual([]);
    });

    it('cuts an event at the edges of the week', () => {
        expect(rowsOf(layoutRows([event('a', '2026-12-19', '2026-12-23')], week))).toEqual(['<a 0 0+2']);
        expect(rowsOf(layoutRows([event('a', '2026-12-26', '2026-12-29')], week))).toEqual(['a> 0 5+2']);
        expect(rowsOf(layoutRows([event('a', '2026-12-01', '2027-01-15')], week))).toEqual(['<a> 0 0+7']);
        expect(rowsOf(layoutRows([event('a', '2026-12-21', '2026-12-28')], week))).toEqual(['a 0 0+7']);
    });

    it('shows a night on two days, but not an event that ends at midnight', () => {
        expect(rowsOf(layoutRows([event('night', '2026-12-24T22:00:00', '2026-12-25T02:00:00')], week))).toEqual(['night 0 3+2']);
        expect(rowsOf(layoutRows([event('evening', '2026-12-24T22:00:00', '2026-12-25T00:00:00')], week))).toEqual(['evening 0 3+1']);
    });

    it('shows an event without a duration on its day', () => {
        expect(rowsOf(layoutRows([event('a', '2026-12-24T00:00:00', '2026-12-24T00:00:00')], week))).toEqual(['a 0 3+1']);
    });

    it('puts the longest events first, then the whole days, then the times', () => {
        expect(rowsOf(layoutRows([
            at('10:00', '10:00', '11:00'),
            at('09:00', '09:00', '10:00'),
            event('day', '2026-12-24', '2026-12-25'),
            event('trip', '2026-12-24', '2026-12-26'),
        ], week))).toEqual(['trip 0 3+2', 'day 1 3+1', '09:00 2 3+1', '10:00 3 3+1']);
    });

    it('reuses a free line', () => {
        expect(rowsOf(layoutRows([
            event('monday', '2026-12-21', '2026-12-23'),
            event('tuesday', '2026-12-22', '2026-12-24'),
            event('wednesday', '2026-12-23', '2026-12-24'),
        ], week))).toEqual(['monday 0 0+2', 'tuesday 1 1+2', 'wednesday 0 2+1']);
    });

    it('counts the hidden events on each of their days', () => {
        const events = [
            event('a', '2026-12-21', '2026-12-28'),
            event('b', '2026-12-21', '2026-12-28'),
            event('c', '2026-12-21', '2026-12-26'),
            event('hidden', '2026-12-22', '2026-12-25'),
            at('hidden too', '09:00', '10:00'),
            event('saturday', '2026-12-26', '2026-12-27'),
        ];
        const { segments, hidden } = layoutRows(events, week, 3);

        expect(segments.map((segment) => segment.event.id)).toEqual(['a', 'b', 'c', 'saturday']);
        expect(hidden).toEqual([0, 1, 1, 2, 0, 0, 0]);
    });

    it('keeps an event continuous over a hidden weekend', () => {
        const days = viewRows('week', parse('2026-12-24'), { firstDay: 3, weekends: false })[0]; // Wednesday to Tuesday
        expect(rowsOf(layoutRows([event('a', '2026-12-25', '2026-12-29')], days))).toEqual(['a 0 2+2']);
        expect(rowsOf(layoutRows([event('a', '2026-12-26', '2026-12-29')], days))).toEqual(['<a 0 3+1']);
        expect(rowsOf(layoutRows([event('weekend', '2026-12-26', '2026-12-28')], days))).toEqual([]);

        const friday = viewRows('week', parse('2026-12-24'), { weekends: false })[0];
        expect(rowsOf(layoutRows([event('a', '2026-12-25', '2026-12-29')], friday))).toEqual(['a> 0 4+1']);
    });

    it('does not depend on the order of the events', () => {
        const events = [at('b', '09:00', '10:00'), at('a', '09:00', '10:00'), at('c', '09:00', '11:00')];
        const expected = ['c 0 3+1', 'a 1 3+1', 'b 2 3+1'];

        expect(rowsOf(layoutRows(events, week))).toEqual(expected);
        expect(rowsOf(layoutRows([...events].reverse(), week))).toEqual(expected);
    });

    it('never puts two events in the same place', () => {
        const { segments, hidden } = layoutRows(randomEvents(300), week, 5);
        const used = new Set();
        for (const { row, column, span } of segments) {
            for (let index = column; index < column + span; index++) {
                expect(used).not.toContain(`${row}/${index}`);
                used.add(`${row}/${index}`);
            }
        }
        week.forEach((day, index) => {
            const total = layoutRows(randomEvents(300), [day]).segments.length;
            const shown = segments.filter(({ column, span }) => column <= index && index < column + span).length;
            expect(shown + hidden[index]).toBe(total);
        });
    });
});

describe('layoutColumns', () => {
    it('places an event in minutes', () => {
        expect(layoutColumns([at('a', '09:30', '11:00')], thursday)).toEqual([
            { event: at('a', '09:30', '11:00'), top: 570, height: 90, column: 0, span: 1, columns: 1, isStart: true, isEnd: true },
        ]);
    });

    it('ignores the other days and the long events', () => {
        expect(layoutColumns([
            event('day', '2026-12-24', '2026-12-25'),
            event('24 hours', '2026-12-24T09:00:00', '2026-12-25T09:00:00'),
            event('friday', '2026-12-25T00:00:00', '2026-12-25T01:00:00'),
            event('until midnight', '2026-12-23T22:00:00', '2026-12-24T00:00:00'),
        ], thursday)).toEqual([]);
    });

    it('cuts a night in two', () => {
        const night = event('a', '2026-12-24T22:00:00', '2026-12-25T02:00:00');

        expect(layoutColumns([night], thursday)).toMatchObject([{ top: 1320, height: 120, isStart: true, isEnd: false }]);
        expect(layoutColumns([night], parse('2026-12-25'))).toMatchObject([{ top: 0, height: 120, isStart: false, isEnd: true }]);
    });

    it('keeps the displayed times when the clocks change', () => {
        expect(layoutColumns([event('a', '2027-03-28T01:00:00', '2027-03-28T04:00:00')], parse('2027-03-28'))).toMatchObject([{ top: 60, height: 180 }]);
        expect(layoutColumns([event('a', '2027-10-31T01:00:00', '2027-10-31T04:00:00')], parse('2027-10-31'))).toMatchObject([{ top: 60, height: 180 }]);
    });

    it('gives a readable height to the short events', () => {
        expect(layoutColumns([at('a', '09:00', '09:00')], thursday)).toMatchObject([{ top: 540, height: 30 }]);
        expect(layoutColumns([at('a', '09:00', '09:10')], thursday, 20)).toMatchObject([{ top: 540, height: 20 }]);
        expect(layoutColumns([at('a', '23:50', '23:55')], thursday)).toMatchObject([{ top: 1410, height: 30 }]);
        expect(columnsOf(layoutColumns([at('a', '09:00', '09:10'), at('b', '09:15', '09:25')], thursday))).toEqual(['a 0+1/2', 'b 1+1/2']);
        expect(columnsOf(layoutColumns([at('a', '09:00', '09:10'), at('b', '09:30', '09:40')], thursday))).toEqual(['a 0+1/1', 'b 0+1/1']);
    });

    it('does not separate events that follow each other', () => {
        expect(columnsOf(layoutColumns([at('a', '09:00', '10:00'), at('b', '10:00', '11:00')], thursday))).toEqual(['a 0+1/1', 'b 0+1/1']);
    });

    it('shares the width between the events that overlap', () => {
        expect(columnsOf(layoutColumns([at('a', '09:00', '10:00'), at('b', '09:00', '10:00'), at('c', '09:30', '10:30'), at('later', '14:00', '15:00')], thursday)))
            .toEqual(['a 0+1/3', 'b 1+1/3', 'c 2+1/3', 'later 0+1/1']);
    });

    it('widens an event when there is room on its right', () => {
        // d only overlaps a: it takes the columns of b and c
        expect(columnsOf(layoutColumns([at('a', '09:00', '12:00'), at('b', '09:00', '10:00'), at('c', '09:00', '10:00'), at('d', '10:30', '11:30')], thursday)))
            .toEqual(['a 0+1/3', 'b 1+1/3', 'c 2+1/3', 'd 1+2/3']);
    });

    it('never lets two events cover each other', () => {
        for (const day of week) {
            const segments = layoutColumns(randomEvents(200), day);
            for (const a of segments) {
                expect(a.top).toBeGreaterThanOrEqual(0);
                expect(a.top + a.height).toBeLessThanOrEqual(1440);
                expect(a.column + a.span).toBeLessThanOrEqual(a.columns);
                for (const b of segments) {
                    const sameTime = a.top < b.top + b.height && b.top < a.top + a.height;
                    const samePlace = a.column < b.column + b.span && b.column < a.column + a.span;
                    expect(a !== b && sameTime && samePlace).toBe(false);
                    expect(!sameTime || a.columns === b.columns).toBe(true);
                }
            }
        }
    });
});

describe('dailyHours', () => {
    const shift = event('shift', '2026-12-21T08:00:00', '2026-12-24T16:00:00');
    const nights = event('nights', '2026-12-21T21:00:00', '2026-12-24T05:00:00');
    /** "hours from-to" of each part, for each day of the week. */
    const partsOf = (value) => week.map((day) => layoutColumns([value], day, undefined, true)
        .map(({ event: source, top, height, isStart, isEnd }) => {
            expect(source).toBe(value);

            return `${isStart ? '' : '<'}${top / 60}-${(top + height) / 60}${isEnd ? '' : '>'}`;
        }).join(' '));

    it.each([
        ['days', shift, ['8-16', '8-16', '8-16', '8-16', '', '', '']],
        ['nights', nights, ['21-24>', '<0-5 21-24>', '<0-5 21-24>', '<0-5', '', '', '']],
        ['until midnight', event('a', '2026-12-21T16:00:00', '2026-12-24T00:00:00'), ['16-24', '16-24', '16-24', '', '', '', '']],
        ['from the week before', event('a', '2026-12-17T08:00:00', '2026-12-22T12:00:00'), ['8-12', '8-12', '', '', '', '', '']],
        ['a single night', event('a', '2026-12-22T21:00:00', '2026-12-23T05:00:00'), ['', '21-24>', '<0-5', '', '', '', '']],
        ['without a break', event('a', '2026-12-21T08:00:00', '2026-12-23T08:00:00'), ['', '', '', '', '', '', '']],
        ['whole days', event('a', '2026-12-21', '2026-12-23'), ['', '', '', '', '', '', '']],
    ])('%s', (_, value, expected) => {
        expect(partsOf(value)).toEqual(expected);
        // Never in both places, and never lost
        expect(isLong(value, true)).toBe(expected.every((part) => part === ''));
    });

    it('changes nothing without the option', () => {
        expect(isLong(shift)).toBe(true);
        expect(week.flatMap((day) => layoutColumns([shift], day))).toEqual([]);
    });

    it('sorts the list by the hours of the day', () => {
        const events = [nights, shift, event('early', '2026-12-23T07:00:00', '2026-12-23T09:00:00'), event('fair', '2026-12-23', '2026-12-24')];
        const ids = (...options) => layoutList(events, [parse('2026-12-23')], ...options)[0].segments.map(({ event: { id } }) => id);

        expect(ids(true)).toEqual(['fair', 'early', 'shift', 'nights']);
        expect(ids()).toEqual(['shift', 'nights', 'fair', 'early']);
    });
});

describe('lastWorkingDay', () => {
    it.each([
        ['a day of work', '2026-12-24T08:00:00', '2026-12-24T16:00:00', '2026-12-24'],
        ['four days', '2026-12-21T08:00:00', '2026-12-24T16:00:00', '2026-12-24'],
        ['a night', '2026-12-24T21:00:00', '2026-12-25T05:00:00', '2026-12-24'],
        ['three nights', '2026-12-21T21:00:00', '2026-12-24T05:00:00', '2026-12-23'],
        ['until midnight', '2026-12-24T16:00:00', '2026-12-25T00:00:00', '2026-12-24'],
        ['from midnight to midnight', '2026-12-24T00:00:00', '2026-12-25T00:00:00', '2026-12-24'],
        ['24 hours', '2026-12-24T09:00:00', '2026-12-25T09:00:00', '2026-12-24'],
        ['no duration', '2026-12-24T09:00:00', '2026-12-24T09:00:00', '2026-12-24'],
        ['no duration at midnight', '2026-12-24T00:00:00', '2026-12-24T00:00:00', '2026-12-24'],
    ])('%s', (_, start, end, expected) => {
        expect(formatDate(lastWorkingDay(event('a', start, end)))).toBe(expected);
    });
});

describe('layoutPlanning', () => {
    it('gives the events back as they were', () => {
        const events = [event('night', '2026-12-24T21:00:00', '2026-12-25T05:00:00'), event('holiday', '2026-12-24', '2026-12-26')];
        const { segments } = layoutPlanning(events, week);

        expect(rowsOf({ segments })).toEqual(['holiday 0 3+2', 'night 1 3+1']);
        expect(segments.map((segment) => segment.event)).toEqual([events[1], events[0]]);
    });

    it('ignores a night that ends on the first morning', () => {
        expect(layoutPlanning([event('night', '2026-12-20T21:00:00', '2026-12-21T05:00:00')], week).segments).toEqual([]);
    });
});

/** Always the same events: a failure can be reproduced. */
function randomEvents(count) {
    let seed = 42;
    const random = (max) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;

        return Math.floor((seed / 2147483648) * max);
    };

    return Array.from({ length: count }, (_, index) => {
        const start = week[0] + (random(9 * 96) - 96) * 900_000;

        return { id: String(index), start, end: start + random(random(4) === 0 ? 300 : 12) * 900_000, allDay: false };
    });
}
