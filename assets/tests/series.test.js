import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '../src/dates.js';
import { Calendar } from '../src/index.js';
import { seriesPeriod } from '../src/move.js';

const MEETING = {
    id: '42@2026-12-21', title: 'Team', start: '2026-12-21T09:00:00', end: '2026-12-21T10:00:00', allDay: false, moveUrl: '/move',
    occurrence: '2026-12-21', series: { id: '42', start: '2026-01-05T09:00:00', end: '2026-01-05T10:00:00' },
};

/** @type {Calendar} */
let calendar;
let changes;

const dialog = () => document.querySelector('dialog');
const labels = () => [...dialog().querySelectorAll('button')].map(({ textContent }) => textContent);
const choose = async (label) => {
    [...dialog().querySelectorAll('button')].find(({ textContent }) => textContent === label).click();
    await settle();
};
const event = () => document.querySelector('.creno-event');
const time = () => event().querySelector('.creno-event__time').textContent.replace(/\s/g, ' ');
const status = () => document.querySelector('[role=status]').textContent;
const settle = () => new Promise((resolve) => { setTimeout(resolve); });

function create(data = MEETING, options = {}) {
    calendar?.destroy();
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    calendar = new Calendar(root, {
        timezone: 'Europe/Paris',
        locale: 'en',
        view: 'week',
        date: '2026-12-21',
        onChange: (moved, period) => new Promise((resolve, reject) => { changes.push({ event: moved, period, resolve, reject }); }),
        ...options,
    });
    calendar.setEvents([data]);
}

function move(...keys) {
    event().focus();
    for (const key of keys) {
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true }));
    }
    document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true, cancelable: true }));
}

beforeEach(() => {
    changes = [];
    // jsdom does not open dialogs
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () {
        this.open = false;
        this.dispatchEvent(new Event('close'));
    };
});

afterEach(() => {
    calendar?.destroy();
    calendar = null;
    vi.restoreAllMocks();
});

describe('dates of the series', () => {
    const period = (start, end, allDay = false) => ({ start: parse(start), end: parse(end), allDay });
    const series = { start: parse('2026-01-05T09:00:00'), end: parse('2026-01-05T10:00:00') };
    const occurrence = { id: 'a', title: '', ...period('2026-12-21T09:00:00', '2026-12-21T10:00:00') };

    it.each([
        ['another time', period('2026-12-21T14:15:00', '2026-12-21T15:15:00'), period('2026-01-05T14:15:00', '2026-01-05T15:15:00')],
        ['another duration', period('2026-12-21T09:00:00', '2026-12-21T12:00:00'), period('2026-01-05T09:00:00', '2026-01-05T12:00:00')],
        ['until midnight', period('2026-12-21T23:00:00', '2026-12-22T00:00:00'), period('2026-01-05T23:00:00', '2026-01-06T00:00:00')],
        ['the whole day', period('2026-12-21', '2026-12-22', true), period('2026-01-05', '2026-01-06', true)],
        ['nothing but the resource', period('2026-12-21T09:00:00', '2026-12-21T10:00:00'), period('2026-01-05T09:00:00', '2026-01-05T10:00:00')],
    ])('%s', (_, moved, expected) => {
        expect(seriesPeriod(occurrence, moved, series)).toEqual(expected);
    });

    it('is not possible on another day', () => {
        expect(seriesPeriod(occurrence, period('2026-12-22T09:00:00', '2026-12-22T10:00:00'), series)).toBeNull();
    });

    it('keeps the time of the series when the occurrence is on the day when the clocks go forward', () => {
        const night = { start: parse('2026-03-28T02:30:00'), end: parse('2026-03-28T03:00:00') };
        const shifted = { id: 'a', title: '', ...period('2026-03-29T03:30:00', '2026-03-29T04:00:00') };

        expect(seriesPeriod(shifted, shifted, night)).toEqual({ ...night, allDay: false });
        expect(seriesPeriod(shifted, period('2026-03-29T03:30:00', '2026-03-29T05:00:00'), night)).toEqual(period('2026-03-28T02:30:00', '2026-03-28T05:00:00'));
    });
});

describe('choice of the user', () => {
    it('sends only the occurrence', async () => {
        create();
        move('ArrowDown', 'ArrowDown');

        expect(dialog().open).toBe(true);
        expect(dialog().textContent).toContain('Team');
        expect(dialog().textContent.replace(/\s/g, ' ')).toMatch(/December 21, 2026.*9:30/);
        expect(labels()).toEqual(['This event only', 'The whole series', 'Cancel']);
        expect(time()).toContain('9:30 – 10:30 AM');
        expect(changes).toEqual([]);

        await choose('This event only');
        expect(dialog()).toBeNull();
        expect(changes[0].period).toEqual({ start: '2026-12-21T09:30:00', end: '2026-12-21T10:30:00', allDay: false, occurrence: '2026-12-21' });
        expect(changes[0].event).toEqual(MEETING);
    });

    it('sends the dates of the series', async () => {
        create({ ...MEETING, resource: '7' });
        move('ArrowDown');
        await choose('The whole series');

        expect(changes[0].period).toEqual({ start: '2026-01-05T09:15:00', end: '2026-01-05T10:15:00', allDay: false, resource: '7' });
        changes[0].resolve();
        await settle();
        // The other occurrences come with the next loading
        expect(time()).toContain('9:15 – 10:15 AM');
    });

    it.each([['the button', () => choose('Cancel')], ['Escape', () => dialog().close()]])('puts the event back with %s', async (_, cancel) => {
        create();
        move('ArrowDown');
        await cancel();
        await settle();

        expect(changes).toEqual([]);
        expect(dialog()).toBeNull();
        expect(time()).toContain('9:00 – 10:00 AM');
        expect(status()).toBe('Move canceled');
        expect(event().classList).toContain('creno-event--movable');
    });

    it('does not offer the series when the day changes', async () => {
        create();
        move('ArrowRight');

        expect(labels()).toEqual(['This event only', 'Cancel']);
        expect(dialog().textContent).toContain('Only this event can go to another day.');
        await choose('This event only');
        expect(changes[0].period).toMatchObject({ start: '2026-12-22T09:00:00', occurrence: '2026-12-21' });
    });

    it('puts the event back when the application refuses it', async () => {
        create();
        move('ArrowDown');
        await choose('This event only');
        changes[0].reject(new Error());
        await settle();

        expect(time()).toContain('9:00 – 10:00 AM');
    });

    it('asks nothing for the other events', () => {
        const { occurrence, series, ...single } = MEETING;
        create(single);
        move('ArrowDown');

        expect(dialog()).toBeNull();
        expect(changes[0].period).not.toHaveProperty('occurrence');
    });

    it('saves nothing when the calendar goes away', async () => {
        create();
        move('ArrowDown');
        calendar.destroy();
        await settle();

        expect(changes).toEqual([]);
        expect(dialog()).toBeNull();
    });

    it('never reads the title as HTML', () => {
        create({ ...MEETING, title: '<img src=x>' });
        move('ArrowDown');

        expect(dialog().querySelector('img')).toBeNull();
        expect(dialog().querySelector('strong').textContent).toBe('<img src=x>');
    });

    it('does not send the keys to the dialog that contains the calendar', () => {
        create();
        move('ArrowDown');
        const onKey = vi.fn();
        document.addEventListener('keydown', onKey);
        dialog().querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        document.removeEventListener('keydown', onKey);

        expect(onKey).not.toHaveBeenCalled();
    });
});

it.each(['week', 'month'])('shows that an event is repeated in the %s', (view) => {
    create(MEETING, { view });
    expect(event().querySelector('.creno-icon')).not.toBeNull();
    expect(event().title).toContain('Repeats');
    expect(event().querySelector('.creno-sr-only').textContent).toContain('Repeats');

    const { occurrence, series, ...single } = MEETING;
    create(single, { view });
    expect(event().querySelector('.creno-icon')).toBeNull();
    expect(event().title).not.toContain('Repeats');
});

it('keeps the question when the events are loaded again', async () => {
    create();
    move('ArrowDown');
    calendar.setEvents([MEETING]);
    expect(dialog().open).toBe(true);
    await choose('This event only');

    expect(changes.map(({ period }) => period)).toEqual([expect.objectContaining({ start: '2026-12-21T09:15:00', occurrence: '2026-12-21' })]);
});
