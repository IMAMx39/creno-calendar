// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
    DAY, addDays, addMonths, formatDate, formatDateTime, isDate, isWeekend, navigate, now, parse, snap, startOfDay,
    startOfMonth, startOfWeek, viewRange, viewRows, weekday,
} from '../src/dates.js';

const range = (...args) => {
    const { start, end } = viewRange(...args);

    return [formatDateTime(start), formatDateTime(end)];
};
const rows = (...args) => viewRows(...args).map((row) => row.map(formatDate));

it('runs in the time zone of the Vitest project', () => {
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(process.env.TZ);
    expect(new Date(2026, 11, 24).getTimezoneOffset()).toBe({ 'Europe/Paris': -60, 'America/New_York': 300, 'Asia/Tokyo': -540 }[process.env.TZ]);
});

describe('parse and format', () => {
    it.each([
        '2026-12-24T09:30:00',
        '2026-12-31T23:59:59',
        '2028-02-29T00:00:00',
        // Missing or repeated hours in Paris, then in New York
        '2027-03-28T02:30:00',
        '2027-10-31T02:30:00',
        '2027-03-14T02:30:00',
        '2027-11-07T01:30:00',
    ])('keeps %s', (value) => {
        expect(formatDateTime(parse(value))).toBe(value);
        expect(formatDate(parse(value))).toBe(value.slice(0, 10));
    });

    it('reads a date as midnight', () => {
        expect(formatDateTime(parse('2027-03-28'))).toBe('2027-03-28T00:00:00');
        expect(isDate('2027-03-28')).toBe(true);
        expect(isDate('2027-03-28T00:00:00')).toBe(false);
    });

    it.each(['', 'tomorrow', '2027-02-29', '2027-02-30T09:00:00', '2026-13-01', '2026-12-24T24:00:00', '2026-12-24T09:30', '2026-12-24T09:30:00Z', '2026-12-24T09:30:00+01:00', '2026-12-24\n', null, undefined])('rejects %j', (value) => {
        expect(() => parse(value)).toThrow(RangeError);
    });
});

describe('now', () => {
    it.each([
        ['Europe/Paris', '2026-12-24T23:30:15Z', '2026-12-25T00:30:15'],
        ['America/New_York', '2026-12-24T23:30:15Z', '2026-12-24T18:30:15'],
        ['Asia/Tokyo', '2026-12-31T15:00:00Z', '2027-01-01T00:00:00'],
        ['Asia/Kolkata', '2026-12-24T00:00:00Z', '2026-12-24T05:30:00'],
        ['UTC', '2026-12-24T00:00:00Z', '2026-12-24T00:00:00'],
        // Clock changes in Paris
        ['Europe/Paris', '2027-03-28T00:59:59Z', '2027-03-28T01:59:59'],
        ['Europe/Paris', '2027-03-28T01:00:00Z', '2027-03-28T03:00:00'],
        ['Europe/Paris', '2027-10-31T01:30:00Z', '2027-10-31T02:30:00'],
    ])('uses the time zone of the calendar: %s, %s', (timezone, real, expected) => {
        expect(formatDateTime(now(timezone, Date.parse(real)))).toBe(expected);
    });

    it('defaults to the clock of the computer', () => {
        expect(Math.abs(now('UTC') - Date.now())).toBeLessThan(5000);
    });
});

describe('days, weeks and months', () => {
    it('finds the start of the day', () => {
        expect(formatDateTime(startOfDay(parse('2027-03-28T23:59:59')))).toBe('2027-03-28T00:00:00');
        expect(formatDateTime(startOfDay(parse('1969-12-31T12:00:00')))).toBe('1969-12-31T00:00:00');
    });

    it('counts days of 24 hours, even when the clocks change', () => {
        for (const day of ['2027-03-28', '2027-10-31', '2027-03-14', '2027-11-07']) {
            expect(parse(formatDate(addDays(parse(day), 1))) - parse(day)).toBe(DAY);
        }
    });

    it('numbers the days from Monday to Sunday', () => {
        expect(['2026-12-21', '2026-12-26', '2026-12-27'].map((day) => weekday(parse(day)))).toEqual([1, 6, 7]);
        expect(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map((day) => isWeekend(parse(day)))).toEqual([false, true, true, false]);
    });

    it.each([
        ['2026-12-24T18:00:00', 1, '2026-12-21'],
        ['2026-12-21', 1, '2026-12-21'],
        ['2026-12-27', 1, '2026-12-21'],
        ['2026-12-27', 7, '2026-12-27'],
        ['2026-12-26', 7, '2026-12-20'],
        ['2026-12-24', 6, '2026-12-19'],
        ['2027-01-01', 1, '2026-12-28'],
    ])('finds the start of the week: %s, first day %i', (time, firstDay, expected) => {
        expect(formatDateTime(startOfWeek(parse(time), firstDay))).toBe(`${expected}T00:00:00`);
    });

    it('finds the start of the month', () => {
        expect(formatDateTime(startOfMonth(parse('2028-02-29T10:00:00')))).toBe('2028-02-01T00:00:00');
        expect(formatDateTime(startOfMonth(parse('2028-02-01')))).toBe('2028-02-01T00:00:00');
    });

    it.each([
        ['2027-01-31T10:00:00', 1, '2027-02-28T10:00:00'],
        ['2028-01-31T10:00:00', 1, '2028-02-29T10:00:00'],
        ['2028-02-29T10:00:00', 12, '2029-02-28T10:00:00'],
        ['2027-03-31T10:00:00', -1, '2027-02-28T10:00:00'],
        ['2026-12-15T10:00:00', 1, '2027-01-15T10:00:00'],
        ['2027-01-15T10:00:00', -1, '2026-12-15T10:00:00'],
        ['2027-01-31T10:00:00', 0, '2027-01-31T10:00:00'],
    ])('adds months: %s %i', (time, months, expected) => {
        expect(formatDateTime(addMonths(parse(time), months))).toBe(expected);
    });

    it.each([
        ['09:07:29', 15, '09:00:00'],
        ['09:07:30', 15, '09:15:00'],
        ['09:44:00', 30, '09:30:00'],
        ['09:44:00', 60, '10:00:00'],
        ['09:44:00', 1, '09:44:00'],
        ['02:20:00', 15, '02:15:00'],
    ])('snaps %s to %i minutes', (time, minutes, expected) => {
        expect(formatDateTime(snap(parse(`2027-03-28T${time}`), minutes))).toBe(`2027-03-28T${expected}`);
    });
});

describe('views', () => {
    it('shows only the weeks of the month', () => {
        expect(rows('month', parse('2027-02-10'))).toHaveLength(4); // starts on a Monday, 28 days
        expect(rows('month', parse('2026-12-24'))).toHaveLength(5);
        expect(rows('month', parse('2026-08-10'))).toHaveLength(6); // starts on a Saturday, 31 days
        expect(rows('month', parse('2026-12-24'))[0]).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    });

    it('always contains the whole month and no useless week', () => {
        for (let month = parse('2026-01-01'); month < parse('2032-01-01'); month = addMonths(month, 1)) {
            const last = addDays(addMonths(month, 1), -1);
            for (const firstDay of [1, 6, 7]) {
                const weeks = viewRows('month', month, { firstDay });
                expect(weeks[0]).toContain(month);
                expect(weeks.at(-1)).toContain(last);
                expect(weeks.every((week) => week.length === 7 && weekday(week[0]) === firstDay)).toBe(true);
            }
            for (const week of viewRows('month', month, { weekends: false })) {
                expect(week).toHaveLength(5);
                expect(week.some((day) => startOfMonth(day) === month)).toBe(true);
            }
        }
    });

    it('drops the first week when it only has a hidden weekend', () => {
        expect(rows('month', parse('2026-08-10'), { weekends: false })[0][0]).toBe('2026-08-03');
    });

    it('shows a week, with or without the weekend', () => {
        expect(rows('week', parse('2027-01-01'))).toEqual([['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']]);
        expect(rows('planning', parse('2027-01-01'))).toEqual(rows('week', parse('2027-01-01')));
        expect(rows('week', parse('2027-01-01'), { weekends: false })).toEqual([['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']]);
        expect(rows('week', parse('2027-01-01'), { firstDay: 3, weekends: false })).toEqual([['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04', '2027-01-05']]);
    });

    it('gives the period to load', () => {
        expect(range('month', parse('2026-12-24T10:00:00'))).toEqual(['2026-11-30T00:00:00', '2027-01-04T00:00:00']);
        expect(range('week', parse('2027-03-28T10:00:00'))).toEqual(['2027-03-22T00:00:00', '2027-03-29T00:00:00']);
        expect(range('week', parse('2027-03-28'), { weekends: false })).toEqual(['2027-03-22T00:00:00', '2027-03-27T00:00:00']);
        expect(range('day', parse('2027-10-31T10:00:00'))).toEqual(['2027-10-31T00:00:00', '2027-11-01T00:00:00']);
    });

    it('shows the next Monday instead of a hidden weekend', () => {
        expect(range('day', parse('2026-12-26'), { weekends: false })).toEqual(['2026-12-28T00:00:00', '2026-12-29T00:00:00']);
        expect(range('day', parse('2026-12-27'), { weekends: false })).toEqual(['2026-12-28T00:00:00', '2026-12-29T00:00:00']);
    });

    it.each([
        ['month', '2027-01-31', 1, {}, '2027-02-28'],
        ['week', '2026-12-28', 1, {}, '2027-01-04'],
        ['week', '2027-04-01', -1, {}, '2027-03-25'],
        ['planning', '2027-04-01', -1, {}, '2027-03-25'],
        ['day', '2027-03-28', 1, {}, '2027-03-29'],
        ['day', '2027-11-01', -1, {}, '2027-10-31'],
        ['day', '2026-12-25', 1, { weekends: false }, '2026-12-28'],
        ['day', '2026-12-28', -1, { weekends: false }, '2026-12-25'],
        // The day shown is Monday 28
        ['day', '2026-12-26', 1, { weekends: false }, '2026-12-29'],
        ['day', '2026-12-26', -1, { weekends: false }, '2026-12-25'],
    ])('navigates: %s, %s, %i %j', (view, time, direction, options, expected) => {
        expect(formatDate(navigate(view, parse(time), direction, options))).toBe(expected);
    });
});
