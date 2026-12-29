// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, isDate, parse } from '../src/dates.js';
import { movePeriod, nextPeriod, resizeDays, resizePeriod, selectDays, selectPeriod, stepDays, stepPeriod } from '../src/move.js';

const event = (start, end) => Object.freeze({ id: '1', start: parse(start), end: parse(end), allDay: isDate(start) });
/** "2026-12-24 10:15" in the grid, "2026-12-24" in a row of days. */
const slot = (text) => {
    const [day, time] = text.split(' ');
    const [hour, minute] = (time ?? '').split(':').map(Number);

    return { day: parse(day), minutes: time === undefined ? null : hour * 60 + minute };
};
const show = ({ start, end, allDay }) => [start, end].map((time) => (allDay ? formatDate(time) : formatDateTime(time).slice(0, 16)));
const options = { snap: 15, defaultDuration: 60 };
const meeting = event('2026-12-24T09:00:00', '2026-12-24T10:30:00');
const fair = event('2026-12-22', '2026-12-24');

describe('movePeriod', () => {
    it.each([
        ['another day of the month', meeting, '2026-12-24', '2027-01-02', ['2027-01-02T09:00', '2027-01-02T10:30']],
        ['all-day event', fair, '2026-12-23', '2026-12-28', ['2026-12-27', '2026-12-29']],
        ['another day and time', meeting, '2026-12-24 09:40', '2026-12-22 11:12', ['2026-12-22T10:30', '2026-12-22T12:00']],
        ['tiny gesture', meeting, '2026-12-24 09:40', '2026-12-24 09:46', ['2026-12-24T09:00', '2026-12-24T10:30']],
        ['not before midnight', meeting, '2026-12-24 10:00', '2026-12-24 00:10', ['2026-12-24T00:00', '2026-12-24T01:30']],
        ['not after midnight', meeting, '2026-12-24 09:00', '2026-12-24 24:00', ['2026-12-24T23:45', '2026-12-25T01:15']],
        ['never backwards near midnight', event('2026-12-24T23:59:00', '2026-12-25T00:30:00'), '2026-12-24 23:00', '2026-12-24 24:00', ['2026-12-24T23:59', '2026-12-25T00:30']],
        ['to the "all day" row', meeting, '2026-12-24 09:40', '2026-12-26', ['2026-12-26', '2026-12-27']],
        ['from the "all day" row', fair, '2026-12-22', '2026-12-26 14:29', ['2026-12-26T14:15', '2026-12-26T15:15']],
        ['at the end of the day', fair, '2026-12-22', '2026-12-26 24:00', ['2026-12-26T23:45', '2026-12-27T00:45']],
        ['across a clock change', event('2027-03-27T02:30:00', '2027-03-27T04:00:00'), '2027-03-27', '2027-03-28', ['2027-03-28T02:30', '2027-03-28T04:00']],
    ])('%s', (_, value, from, to, expected) => {
        expect(show(movePeriod(value, slot(from), slot(to), options))).toEqual(expected);
    });

    it('puts an event back on the grid only when its time changes', () => {
        const odd = event('2026-12-24T09:10:00', '2026-12-24T09:50:00');

        expect(show(movePeriod(odd, slot('2026-12-24 09:20'), slot('2026-12-25 09:24'), options))).toEqual(['2026-12-25T09:10', '2026-12-25T09:50']);
        expect(show(movePeriod(odd, slot('2026-12-24 09:20'), slot('2026-12-24 10:20'), options))).toEqual(['2026-12-24T10:15', '2026-12-24T10:55']);
    });

    it('moves an event of several days by whole days, even above the hours', () => {
        const trip = event('2026-12-22T15:00:00', '2026-12-24T11:00:00');

        expect(show(movePeriod(trip, slot('2026-12-22'), slot('2026-12-23 08:00'), options))).toEqual(['2026-12-23T15:00', '2026-12-25T11:00']);
    });

    it('moves an event that crosses midnight from its second part', () => {
        const night = event('2026-12-24T22:00:00', '2026-12-25T02:00:00');

        expect(show(movePeriod(night, slot('2026-12-25 01:00'), slot('2026-12-26 00:00'), options))).toEqual(['2026-12-25T21:00', '2026-12-26T01:00']);
    });
});

describe('resizePeriod', () => {
    it.each([
        ['longer', meeting, '2026-12-24 10:29', '2026-12-24 12:02', ['2026-12-24T09:00', '2026-12-24T12:00']],
        ['the other day does not count', meeting, '2026-12-24 10:30', '2026-12-26 12:00', ['2026-12-24T09:00', '2026-12-24T12:00']],
        ['one step at least', meeting, '2026-12-24 10:30', '2026-12-24 08:00', ['2026-12-24T09:00', '2026-12-24T09:15']],
        ['until midnight', meeting, '2026-12-24 10:30', '2026-12-24 24:00', ['2026-12-24T09:00', '2026-12-25T00:00']],
        ['less than 24 hours', event('2026-12-24T00:00:00', '2026-12-24T10:00:00'), '2026-12-24 10:00', '2026-12-24 24:00', ['2026-12-24T00:00', '2026-12-24T23:45']],
        ['ends at midnight', event('2026-12-24T20:00:00', '2026-12-25T00:00:00'), '2026-12-24 23:58', '2026-12-24 22:00', ['2026-12-24T20:00', '2026-12-24T22:00']],
        ['second part of a night', event('2026-12-24T22:00:00', '2026-12-25T02:00:00'), '2026-12-25 02:00', '2026-12-25 03:00', ['2026-12-24T22:00', '2026-12-25T03:00']],
        ['never longer when it is shortened', event('2026-12-24T09:00:00', '2026-12-24T09:05:00'), '2026-12-24 09:05', '2026-12-24 08:00', ['2026-12-24T09:00', '2026-12-24T09:05']],
        ['never shorter when it is extended', event('2026-12-24T09:00:00', '2026-12-25T08:59:00'), '2026-12-25 08:59', '2026-12-25 12:00', ['2026-12-24T09:00', '2026-12-25T08:59']],
        ['without a duration, at midnight', event('2026-12-24T00:00:00', '2026-12-24T00:00:00'), '2026-12-24 00:00', '2026-12-24 01:00', ['2026-12-24T00:00', '2026-12-24T01:00']],
        ['more days', fair, '2026-12-23', '2026-12-25', ['2026-12-22', '2026-12-26']],
        ['one day at least', fair, '2026-12-23', '2026-12-07', ['2026-12-22', '2026-12-23']],
    ])('%s', (_, value, from, to, expected) => {
        expect(show(resizePeriod(value, slot(from), slot(to), options))).toEqual(expected);
    });
});

describe('an event of several days, each day at its hours', () => {
    const daily = { ...options, dailyHours: true };
    const shift = event('2026-12-21T08:00:00', '2026-12-24T16:00:00');
    const nights = event('2026-12-21T21:00:00', '2026-12-24T05:00:00');

    it.each([
        ['the hours, from any day', shift, '2026-12-23 09:00', '2026-12-23 10:00', ['2026-12-21T09:00', '2026-12-24T17:00']],
        ['the day', shift, '2026-12-23 09:00', '2026-12-24 09:00', ['2026-12-22T08:00', '2026-12-25T16:00']],
        ['never to a single whole day', shift, '2026-12-23 09:00', '2026-12-23', ['2026-12-21T08:00', '2026-12-24T16:00']],
    ])('moves %s', (_, value, from, to, expected) => {
        expect(show(movePeriod(value, slot(from), slot(to), daily))).toEqual(expected);
    });

    it.each([
        ['later', shift, '2026-12-22 16:00', '2026-12-22 18:00', '2026-12-24T18:00'],
        ['earlier', shift, '2026-12-22 16:00', '2026-12-22 12:00', '2026-12-24T12:00'],
        ['not before the start', shift, '2026-12-22 16:00', '2026-12-22 06:00', '2026-12-24T08:15'],
        ['not after midnight', shift, '2026-12-22 16:00', '2026-12-22 24:00', '2026-12-25T00:00'],
        ['the morning of a night', nights, '2026-12-22 05:00', '2026-12-22 06:30', '2026-12-24T06:30'],
    ])('moves the end of all the days: %s', (_, value, from, to, end) => {
        expect(show(resizePeriod(value, slot(from), slot(to), daily))).toEqual([show(value)[0], end]);
    });

    it('follows the keyboard, even when its last day is not shown', () => {
        const day = { ...daily, days: [parse('2026-12-22')], isMonth: false, weekends: true };
        expect(show(stepPeriod(shift, { x: 0, y: 1, resize: false }, day))).toEqual(['2026-12-21T08:15', '2026-12-24T16:15']);
        expect(show(stepPeriod(shift, { x: 0, y: 1, resize: true }, day))).toEqual(['2026-12-21T08:00', '2026-12-24T16:15']);
    });
});

describe('resizeDays()', () => {
    const night = event('2026-12-22T21:00:00', '2026-12-23T05:00:00');
    it.each([
        ['one more day', meeting, 1, ['2026-12-24T09:00', '2026-12-25T10:30']],
        ['fewer days', event('2026-12-21T08:00:00', '2026-12-24T16:00:00'), -2, ['2026-12-21T08:00', '2026-12-22T16:00']],
        ['not before the first day', event('2026-12-21T08:00:00', '2026-12-24T16:00:00'), -9, ['2026-12-21T08:00', '2026-12-21T16:00']],
        ['three nights', night, 2, ['2026-12-22T21:00', '2026-12-25T05:00']],
        ['a night stays a night', night, -1, ['2026-12-22T21:00', '2026-12-23T05:00']],
        ['until midnight', event('2026-12-22T16:00:00', '2026-12-23T00:00:00'), 1, ['2026-12-22T16:00', '2026-12-24T00:00']],
        ['no duration', event('2026-12-22T09:00:00', '2026-12-22T09:00:00'), 1, ['2026-12-22T09:00', '2026-12-24T09:00']],
        ['no change', event('2026-12-22T09:00:00', '2026-12-22T09:00:00'), 0, ['2026-12-22T09:00', '2026-12-22T09:00']],
        ['all day', fair, 2, ['2026-12-22', '2026-12-26']],
        ['all day, not before the first day', fair, -9, ['2026-12-22', '2026-12-23']],
        ['clock change', event('2027-03-26T08:00:00', '2027-03-26T16:00:00'), 3, ['2027-03-26T08:00', '2027-03-29T16:00']],
    ])('%s', (_, value, days, expected) => {
        expect(show(resizeDays(value, days))).toEqual(expected);
    });

    it('stays in the days shown with the keyboard, and skips the hidden weekends', () => {
        const days = ['2026-12-24', '2026-12-25', '2026-12-28'].map(parse);
        const step = (value, by) => show(stepDays(value, by, { days, weekends: false }));

        expect(step(event('2026-12-25T08:00:00', '2026-12-25T16:00:00'), 1)).toEqual(['2026-12-25T08:00', '2026-12-28T16:00']);
        expect(step(event('2026-12-25T08:00:00', '2026-12-28T16:00:00'), -1)).toEqual(['2026-12-25T08:00', '2026-12-25T16:00']);
        expect(step(event('2026-12-25T08:00:00', '2026-12-28T16:00:00'), 1)).toEqual(['2026-12-25T08:00', '2026-12-28T16:00']);
        expect(step(event('2026-12-26T08:00:00', '2026-12-28T16:00:00'), -1)).toEqual(['2026-12-26T08:00', '2026-12-26T16:00']);
    });
});

describe('selectDays()', () => {
    it.each([
        ['a click', '2026-12-24', null, {}, ['2026-12-24T08:30', '2026-12-24T09:30']],
        ['several days', '2026-12-24', '2026-12-26', { defaultDuration: 480 }, ['2026-12-24T08:30', '2026-12-26T16:30']],
        ['backwards', '2026-12-24', '2026-12-22', {}, ['2026-12-22T08:30', '2026-12-24T09:30']],
        ['nights', '2026-12-24', '2026-12-25', { scrollTime: '21:00', defaultDuration: 480 }, ['2026-12-24T21:00', '2026-12-26T05:00']],
    ])('%s', (_, from, to, more, expected) => {
        expect(show(selectDays(slot(from), to && slot(to), { scrollTime: '08:30', defaultDuration: 60, ...more }))).toEqual(expected);
    });
});

describe('selectPeriod()', () => {
    const DAY = parse('2026-12-24');
    const slot = (minutes, day = 0) => ({ day: DAY + day * 86_400_000, minutes });
    const select = (from, to) => {
        const { start, end, allDay } = selectPeriod(from, to, { snap: 15, defaultDuration: 60 });

        return [formatDateTime(start), formatDateTime(end), allDay];
    };

    it.each([
        ['a click', slot(624), null, ['2026-12-24T10:15:00', '2026-12-24T11:15:00', false]],
        ['a click at the end of the day', slot(1440), null, ['2026-12-24T23:45:00', '2026-12-25T00:45:00', false]],
        ['a drag', slot(602), slot(676), ['2026-12-24T10:00:00', '2026-12-24T11:30:00', false]],
        ['a drag upwards', slot(676), slot(602), ['2026-12-24T10:00:00', '2026-12-24T11:30:00', false]],
        ['a tiny drag', slot(602), slot(606), ['2026-12-24T10:00:00', '2026-12-24T10:15:00', false]],
        ['a drag to midnight', slot(1380), slot(1440), ['2026-12-24T23:00:00', '2026-12-25T00:00:00', false]],
        ['a drag to another day stays in the same one', slot(600), slot(660, 2), ['2026-12-24T10:00:00', '2026-12-24T11:15:00', false]],
        ['a day', slot(null), null, ['2026-12-24T00:00:00', '2026-12-25T00:00:00', true]],
        ['several days', slot(null), slot(null, 2), ['2026-12-24T00:00:00', '2026-12-27T00:00:00', true]],
        ['several days backwards', slot(null, 2), slot(null), ['2026-12-24T00:00:00', '2026-12-27T00:00:00', true]],
    ])('%s', (_, from, to, expected) => {
        expect(select(from, to)).toEqual(expected);
    });
});

describe('nextPeriod()', () => {
    const days = [parse('2026-12-24'), parse('2026-12-25')];

    it.each([
        ['today', '2026-12-25T10:15:00', '2026-12-25T11:00:00'],
        ['exactly on the hour', '2026-12-25T10:00:00', '2026-12-25T11:00:00'],
        ['late in the evening', '2026-12-25T23:10:00', '2026-12-26T00:00:00'],
        ['another period', '2027-01-05T10:15:00', '2026-12-24T08:30:00'],
    ])('%s', (_, now, start) => {
        const period = nextPeriod(days, parse(now), { scrollTime: '08:30', defaultDuration: 45 });

        expect(formatDateTime(period.start)).toBe(start);
        expect(period.end - period.start).toBe(45 * 60_000);
    });
});

describe('stepPeriod()', () => {
    const range = (first, count) => Array.from({ length: count }, (_, index) => parse(first) + index * 86_400_000);
    const week = { days: range('2026-12-21', 7), isMonth: false, weekends: true, snap: 15, defaultDuration: 60 };
    const month = { ...week, days: range('2026-11-30', 35), isMonth: true };
    const workdays = { ...week, days: range('2026-12-21', 5), weekends: false };
    const [left, right, up, down] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const step = (start, end, [x, y], options, resize = false) => {
        const period = event(start, end);
        const next = stepPeriod(period, { x, y, resize }, options);
        const format = next.allDay ? formatDate : formatDateTime;

        return next.start === period.start && next.end === period.end ? 'same' : `${format(next.start)} ${format(next.end)}`;
    };

    it.each([
        ['down', '2026-12-24T09:00:00', '2026-12-24T10:00:00', down, week, '2026-12-24T09:15:00 2026-12-24T10:15:00'],
        ['up, back on the grid', '2026-12-24T09:05:00', '2026-12-24T10:05:00', up, week, '2026-12-24T08:45:00 2026-12-24T09:45:00'],
        ['up at midnight', '2026-12-24T00:00:00', '2026-12-24T01:00:00', up, week, 'same'],
        ['right', '2026-12-24T09:00:00', '2026-12-24T10:00:00', right, week, '2026-12-25T09:00:00 2026-12-25T10:00:00'],
        ['right on the last day', '2026-12-27T09:00:00', '2026-12-27T10:00:00', right, week, 'same'],
        ['left on the first day', '2026-12-21T09:00:00', '2026-12-21T10:00:00', left, week, 'same'],
        ['right over a hidden weekend', '2026-12-25T09:00:00', '2026-12-25T10:00:00', right, workdays, 'same'],
        ['all day, right', '2026-12-22', '2026-12-24', right, week, '2026-12-23 2026-12-25'],
        ['all day, down', '2026-12-22', '2026-12-24', down, week, 'same'],
        ['month, down', '2026-12-10T09:05:00', '2026-12-10T10:00:00', down, month, '2026-12-17T09:05:00 2026-12-17T10:00:00'],
        ['month, up on the first week', '2026-12-01', '2026-12-02', up, month, 'same'],
        ['month, right over a hidden weekend', '2026-12-04T09:00:00', '2026-12-04T10:00:00', right, { ...month, weekends: false }, '2026-12-07T09:00:00 2026-12-07T10:00:00'],
        ['month, left over a hidden weekend', '2026-12-07', '2026-12-08', left, { ...month, weekends: false }, '2026-12-04 2026-12-05'],
    ])('moves: %s', (_, start, end, arrow, options, expected) => {
        expect(step(start, end, arrow, options)).toBe(expected);
    });

    it.each([
        ['longer', '2026-12-24T09:00:00', '2026-12-24T10:00:00', down, week, '2026-12-24T09:00:00 2026-12-24T10:15:00'],
        ['shorter', '2026-12-24T09:00:00', '2026-12-24T10:00:00', up, week, '2026-12-24T09:00:00 2026-12-24T09:45:00'],
        ['not shorter than a step', '2026-12-24T09:00:00', '2026-12-24T09:15:00', up, week, 'same'],
        ['all day, longer', '2026-12-22', '2026-12-24', down, week, '2026-12-22 2026-12-25'],
        ['all day, until the last day shown', '2026-12-22', '2026-12-28', down, week, 'same'],
        ['all day in the month, shorter', '2026-12-22', '2026-12-24', up, month, '2026-12-22 2026-12-23'],
        ['with a time in the month', '2026-12-24T09:00:00', '2026-12-24T10:00:00', down, month, 'same'],
    ])('changes the duration: %s', (_, start, end, arrow, options, expected) => {
        expect(step(start, end, arrow, options, true)).toBe(expected);
    });
});
