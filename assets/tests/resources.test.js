import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Calendar } from '../src/index.js';

const ROOMS = [{ id: '1', title: 'Atlas', color: 'green' }, { id: '2', title: 'Cobalt' }, { id: '3', title: 'Mistral' }];
/** Event of Thursday 24 December 2026. */
const at = (id, resource, start = '09:00', end = '10:00', options = {}) => ({
    id, title: `Event ${id}`, start: `2026-12-24T${start}:00`, end: `2026-12-24T${end}:00`, allDay: false, moveUrl: '/move', ...(resource ? { resource } : {}), ...options,
});
const allDay = (id, resource) => ({ id, title: `Event ${id}`, start: '2026-12-24', end: '2026-12-25', allDay: true, moveUrl: '/move', resource });

/** @type {Calendar} */
let calendar;
let changes;
let slots;

const all = (selector) => [...document.querySelectorAll(selector)];
const heads = () => all('.creno-head').map(({ textContent }) => textContent);
/** Ids of the events of each column. */
const columns = () => all('.creno-time__day').map((column) => [...column.querySelectorAll('.creno-event')].map((element) => element.dataset.crenoKey?.slice(6) ?? 'preview').join(' '));
const boxes = () => all('.creno-filter input');
const status = () => document.querySelector('[role=status]').textContent;
const event = (id) => document.querySelector(`[data-creno-key="event:${id}"]`);

function create(events, options = {}) {
    calendar?.destroy();
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    calendar = new Calendar(root, {
        timezone: 'Europe/Paris',
        locale: 'en',
        view: 'day',
        resources: ROOMS,
        onChange: (moved, period) => new Promise((resolve, reject) => { changes.push({ event: moved, period, resolve, reject }); }),
        onSelect: (period) => slots.push(period),
        ...options,
    });
    calendar.setEvents(events);
}

/** Each column is 100 pixels wide and an hour is 10 pixels high, under 40 pixels for the "all day" row. */
function pointer(type, column, hour, target = document) {
    target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: column * 100 + 50, clientY: hour === null ? 20 : 40 + hour * 10 }), { pointerType: 'mouse' }));
}

function press(key, options = {}) {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true, ...options }));
}
const release = () => document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true, cancelable: true }));
const settle = () => new Promise((resolve) => { setTimeout(resolve); });

beforeEach(() => {
    changes = [];
    slots = [];
    vi.useFakeTimers({ toFake: ['Date'] });
    // 10:15 in Paris
    vi.setSystemTime(new Date('2026-12-24T09:15:00Z'));
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
        const column = all('.creno-time__day').indexOf(this);
        if (column !== -1) {
            return rect(column * 100, 40, 100, 240);
        }

        return this.matches('.creno-allday') ? rect(0, 0, 400, 40) : rect(0, 0, 400, 280);
    });
});

afterEach(async () => {
    // The click that follows a drag is ignored until then
    await settle();
    calendar.destroy();
    calendar = undefined;
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('columns', () => {
    it('shows one column for each resource, only in the day view', () => {
        create([at('a', '1'), at('b', '1', '09:30', '11:00'), at('c', '3'), allDay('d', '2')]);
        expect(heads()).toEqual(['Atlas', 'Cobalt', 'Mistral']);
        expect(columns()).toEqual(['a b', '', 'c']);
        expect(event('d').style.gridColumn).toBe('2 / span 1');
        // The events of a room share its width only
        expect(['a', 'b', 'c'].map((id) => event(id).style.width)).toEqual(['50%', '50%', '100%']);
        expect(all('.creno-now')).toHaveLength(1);

        calendar.show('week');
        expect(heads()).toHaveLength(7);
        expect(columns()).toEqual(['', '', '', 'a c b', '', '', '']);
        calendar.show('month');
        expect(all('.creno-week .creno-event')).toHaveLength(3);
        expect(all('.creno-more')).toHaveLength(1);
    });

    it('never merges the "all day" events of two resources', () => {
        create([allDay('a', '1'), allDay('b', '2'), allDay('c', '2')]);

        expect(['a', 'b', 'c'].map((id) => [event(id).style.gridColumn, event(id).style.gridRow])).toEqual([['1 / span 1', '1'], ['2 / span 1', '1'], ['2 / span 1', '2']]);
    });

    it('keeps the events without a known resource, in a column that is there only for them', () => {
        create([at('a', '1'), at('b'), at('c', 'removed')]);
        expect(heads()).toEqual(['Atlas', 'Cobalt', 'Mistral', 'No resource']);
        expect(columns()).toEqual(['a', '', '', 'b c']);

        calendar.show('day', calendar.time + 24 * 3600 * 1000);
        expect(heads()).toEqual(['Atlas', 'Cobalt', 'Mistral']);
    });

    it('says that the events are to assign when the planning is offered', () => {
        create([at('a', '1'), at('b')], { views: ['planning', 'day'] });
        expect(heads()).toEqual(['Atlas', 'Cobalt', 'Mistral', 'Unassigned']);

        // The resource of an event is not in the list: this one has somebody
        calendar.setEvents([at('b'), at('c', 'removed')]);
        expect(heads()).toEqual(['Atlas', 'Cobalt', 'Mistral', 'No resource']);
    });

    it('is an ordinary day without resources', () => {
        for (const resources of [undefined, null, []]) {
            create([at('a', '1')], { resources });
            expect([heads(), columns(), all('.creno-filter')]).toEqual([[], ['a'], []]);
        }
    });

    it('uses the color of the resource, unless the event has its own', () => {
        create([at('a', '1'), at('b', '1', '09:00', '10:00', { color: 'red' }), at('c', '2')]);

        for (const view of ['day', 'month']) {
            calendar.show(view);
            expect(['a', 'b', 'c'].map((id) => event(id).style.getPropertyValue('--creno-event-color'))).toEqual(['green', 'red', '']);
        }
    });

    it('shows the resource with the title in the month and week views', () => {
        const names = () => ['a', 'b', 'c', 'd'].map((id) => event(id).querySelector('.creno-event__resource')?.textContent);
        const events = [at('a', '1'), at('b'), at('c', '9'), allDay('d', '2')];
        create(events, { view: 'week' });
        expect(names()).toEqual(['Atlas', undefined, undefined, 'Cobalt']);
        expect(event('d').querySelector('.creno-event__title').textContent).toBe('Event d Cobalt');
        calendar.show('day');
        expect(all('.creno-event__resource')).toHaveLength(0);
        calendar.show('month');
        expect(all('.creno-week .creno-event__title').map(({ textContent }) => textContent)).toEqual(['Event d Cobalt', 'Event a Atlas', 'Event b']);

        // With a planning, an event without a resource is to assign. One whose resource is unknown is not
        create(events, { view: 'week', views: ['month', 'week', 'day', 'planning'] });
        expect(names()).toEqual(['Atlas', 'Unassigned', undefined, 'Cobalt']);
        expect(event('b').title).toContain('Unassigned');
        calendar.show('month');
        document.querySelector('.creno-more').click();
        expect(all('dialog .creno-event').map((element) => element.querySelector('.creno-event__description')?.textContent)).toEqual(['Cobalt', 'Atlas', 'Unassigned', undefined]);
        // The column already says it
        calendar.show('day');
        expect(event('b').title).not.toContain('Unassigned');
    });

    it('never reads the name of a resource as HTML', () => {
        create([at('a', '1')], { view: 'week', resources: [{ id: '1', title: '<img src=x>' }] });
        expect(event('a').querySelector('.creno-event__resource').textContent).toBe('<img src=x>');
        expect(event('a').querySelector('img')).toBeNull();
    });

    it('tells the resource to screen readers', () => {
        create([at('a', '1')]);

        expect(event('a').textContent).toMatch(/, Thursday, December 24, 2026.*, Atlas$/);
        expect(event('a').title).toContain('Atlas');
    });
});

describe('moves', () => {
    it('drops an event in another resource, and brings it back when it is refused', async () => {
        create([at('a', '1')]);
        pointer('pointerdown', 0, 9, event('a'));
        pointer('pointermove', 1, 10);
        expect(columns()).toEqual(['a', 'preview', '']);
        pointer('pointerup', 1, 10);

        expect(changes[0].event.resource).toBe('1');
        expect(changes[0].period).toEqual({ start: '2026-12-24T10:00:00', end: '2026-12-24T11:00:00', allDay: false, resource: '2' });
        expect(columns()).toEqual(['', 'a', '']);
        changes[0].reject();
        await settle();
        expect(columns()).toEqual(['a', '', '']);
    });

    it('changes the resource alone, also in the "all day" row', async () => {
        create([at('a', '1'), allDay('b', '1')]);
        pointer('pointerdown', 0, 9, event('a'));
        pointer('pointermove', 2, 9);
        pointer('pointerup', 2, 9);
        expect(changes[0].period).toEqual({ start: '2026-12-24T09:00:00', end: '2026-12-24T10:00:00', allDay: false, resource: '3' });
        changes[0].resolve();
        await settle();
        expect(columns()).toEqual(['', '', 'a']);
        expect(status()).toMatch(/^Saved: Event a, .*, Mistral$/);

        pointer('pointerdown', 0, null, event('b'));
        pointer('pointermove', 1, null);
        pointer('pointerup', 1, null);
        expect(changes[1].period).toEqual({ start: '2026-12-24', end: '2026-12-25', allDay: true, resource: '2' });
    });

    it('does not drop an event in the column without a resource, but takes one out of it', () => {
        create([at('a', '1'), at('b')]);
        pointer('pointerdown', 0, 9, event('a'));
        pointer('pointermove', 3, 9);
        expect(columns()).toEqual(['a', '', 'preview', 'b']);
        pointer('pointermove', 0, 9);
        pointer('pointerup', 0, 9);
        expect(changes).toEqual([]);

        pointer('pointerdown', 3, 9, event('b'));
        pointer('pointermove', 3, 10);
        expect(columns()).toEqual(['a', '', '', 'b preview']);
        pointer('pointermove', 1, 9);
        pointer('pointerup', 1, 9);
        expect(changes.at(-1).period.resource).toBe('2');
    });

    it('keeps the resource in the other views and with a new duration', () => {
        create([at('a', 'removed')], { view: 'week' });
        event('a').focus();
        press('ArrowRight');
        release();

        expect(changes[0].period).toEqual({ start: '2026-12-25T09:00:00', end: '2026-12-25T10:00:00', allDay: false, resource: 'removed' });
    });

    it('changes resource with the keyboard, and stops at the last one', () => {
        create([at('a', '2'), at('b')]);
        event('a').focus();
        press('ArrowRight');
        expect(status()).toBe('Mistral');
        press('ArrowRight');
        expect(columns()).toEqual(['', 'a', 'preview', 'b']);
        press('ArrowDown');
        expect(status()).toMatch(/9:15.*10:15/);
        press('ArrowRight', { shiftKey: true });
        release();

        expect(changes[0].period).toEqual({ start: '2026-12-24T09:15:00', end: '2026-12-24T10:15:00', allDay: false, resource: '3' });
    });

    it('goes back to the column without a resource with the keyboard, only for its own events', () => {
        create([at('b')]);
        event('b').focus();
        press('ArrowLeft');
        expect(status()).toBe('Mistral');
        press('ArrowRight');
        expect(status()).toBe('No resource');
        release();

        expect(changes).toEqual([]);
    });
});

describe('new events', () => {
    it('gives the resource of the slot', async () => {
        create([at('b')]);
        const slot = (column) => all('.creno-time__day')[column];
        pointer('pointerdown', 1, 14, slot(1));
        pointer('pointermove', 2, 15);
        expect(columns()).toEqual(['', 'preview', '', 'b']);
        pointer('pointerup', 2, 15);
        await settle();
        pointer('pointerdown', 0, 14, slot(0));
        pointer('pointerup', 0, 14);
        pointer('pointerdown', 3, 14, slot(3));
        pointer('pointerup', 3, 14);
        all('button').find(({ textContent }) => textContent === 'New').click();

        expect(slots.map(({ resource }) => resource)).toEqual(['2', '1', undefined, undefined]);
        expect('resource' in slots[3]).toBe(false);
    });
});

describe('filter', () => {
    it('hides the resources and their events in every view', () => {
        const onFilter = vi.fn();
        create([at('a', '1'), at('b', '2'), at('c')], { onFilter });
        boxes()[2].click();
        expect(onFilter).toHaveBeenLastCalledWith(['2']);
        expect(columns()).toEqual(['a', '', 'c']);
        expect(document.querySelector('.creno-filter__count').textContent).toBe('2/3');
        expect([boxes()[0].checked, boxes()[0].indeterminate]).toEqual([false, true]);
        calendar.show('month');
        expect(all('.creno-event')).toHaveLength(2);

        boxes()[0].click();
        expect(onFilter).toHaveBeenLastCalledWith([]);
        expect(all('.creno-event')).toHaveLength(3);
        expect(document.querySelector('.creno-filter__count').textContent).toBe('');
    });

    it('can hide everything, and an empty day stays usable', () => {
        create([at('a', '1')]);
        boxes()[0].click();

        expect([heads(), columns()]).toEqual([[], ['']]);
        expect(boxes().map(({ checked }) => checked)).toEqual([false, false, false, false]);
    });

    it('starts with the choice of the user, and forgets the resources that are gone', () => {
        create([at('a', '1')], { hiddenResources: ['1', 'removed'] });

        expect(heads()).toEqual(['Cobalt', 'Mistral']);
        expect(document.querySelector('.creno-filter__count').textContent).toBe('2/3');
    });

    it('is not there for a single resource', () => {
        create([at('a', '1')], { resources: [ROOMS[0]] });

        expect(heads()).toEqual(['Atlas']);
        expect(all('.creno-filter')).toEqual([]);
    });

    it('opens and closes like a menu', () => {
        create([]);
        const button = document.querySelector('.creno-filter__button');
        const isOpen = () => {
            const { hidden } = document.querySelector('.creno-filter__list');
            expect(button.getAttribute('aria-expanded')).toBe(String(!hidden));

            return !hidden;
        };
        expect(isOpen()).toBe(false);
        button.click();
        expect(isOpen()).toBe(true);
        boxes()[1].focus();
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        boxes()[1].dispatchEvent(escape);
        expect([isOpen(), escape.defaultPrevented, document.activeElement]).toEqual([false, true, button]);

        button.click();
        boxes()[1].click();
        expect(isOpen()).toBe(true);
        pointer('pointerdown', 0, 3, document.querySelector('.creno-title'));
        expect(isOpen()).toBe(false);
        button.click();
        boxes()[1].focus();
        document.querySelector('.creno-toolbar button').focus();
        expect(isOpen()).toBe(false);
    });

    it('never reads a title as HTML', () => {
        create([], { resources: [{ id: '1', title: '<img src=x>' }, ROOMS[1]] });

        expect(all('img')).toEqual([]);
        expect(heads()[0]).toBe('<img src=x>');
    });
});
