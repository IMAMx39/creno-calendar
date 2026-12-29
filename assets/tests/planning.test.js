import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate } from '../src/dates.js';
import { Calendar } from '../src/index.js';

const TEAM = [{ id: '1', title: 'Awa', description: 'Forklift driver', color: 'green' }, { id: '2', title: 'Bruno' }, { id: '3', title: 'Chloé' }];
/** Mission: "21T08:00" is Monday 21 December 2026 at 8:00. */
const mission = (id, resource, start, end, options = {}) => ({
    id, title: `Mission ${id}`, start: `2026-12-${start}:00`, end: `2026-12-${end}:00`, allDay: false, moveUrl: '/move', ...(resource ? { resource } : {}), ...options,
});

/** @type {Calendar} */
let calendar;
let changes;

const all = (selector) => [...document.querySelectorAll(selector)];
const click = (name) => all('button').find((button) => [button.textContent, button.getAttribute('aria-label')].includes(name)).click();
const event = (id) => document.querySelector(`[data-creno-key="event:${id}"]`);
const hours = (id) => event(id).querySelector('.creno-event__time').textContent.replace(/\s/g, ' ');
/** "Name: id column+span/line …", with < and > when the event continues outside. */
const rows = () => all('.creno-planning__row').map((row) => `${row.getAttribute('aria-label')}: ${[...row.querySelectorAll('.creno-event')].map((element) => {
    const { gridColumn, gridRow } = element.style;
    const [column, span] = gridColumn.split(' / span ');
    const { classList } = element;

    return `${classList.contains('creno-event--continues-before') ? '<' : ''}${element.dataset.crenoKey.slice(6)}${classList.contains('creno-event--continues-after') ? '>' : ''} ${column}+${span}/${gridRow}`;
}).join(', ')}`.trim());

function create(events, options = {}) {
    calendar?.destroy();
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    calendar = new Calendar(root, {
        timezone: 'Europe/Paris', locale: 'en-GB', views: ['week', 'planning'], view: 'planning', resources: TEAM, onChange: async (...change) => { changes.push(change); }, ...options,
    });
    calendar.setEvents(events);
}

beforeEach(() => {
    changes = [];
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T09:15:00Z'));
});

afterEach(() => {
    calendar.destroy();
    calendar = undefined;
    vi.useRealTimers();
});

it('shows one row for each person, with the events to assign first', () => {
    create([
        mission('a', '1', '21T08:00', '24T16:00'),
        mission('b', '3', '22T09:00', '22T17:00'),
        mission('open', null, '23T08:00', '23T16:00'),
    ]);

    expect(rows()).toEqual(['Unassigned: open 3+1/1', 'Awa: a 1+4/1', 'Bruno:', 'Chloé: b 2+1/1']);
    expect(all('.creno-head').map(({ textContent }) => textContent)).toHaveLength(7);
    expect(all('.creno-head.creno-day--today')).toHaveLength(1);
    expect(all('.creno-planning__description').map(({ textContent }) => textContent)).toEqual(['Forklift driver']);
    expect(all('.creno-planning__side .creno-dot')).toHaveLength(3);
    expect(document.querySelector('.creno-scroller').getAttribute('aria-label')).toBe(document.querySelector('.creno-title').textContent);
});

it('has the same period and the same navigation as a week', () => {
    create([]);
    expect([calendar.range.start, calendar.range.end].map(formatDate)).toEqual(['2026-12-21', '2026-12-28']);
    const title = document.querySelector('.creno-title').textContent;
    click('Next');
    expect([calendar.range.start, calendar.range.end].map(formatDate)).toEqual(['2026-12-28', '2027-01-04']);
    click('Previous');
    calendar.show('week');
    expect(document.querySelector('.creno-title').textContent).toBe(title);
});

describe('days', () => {
    it('shows a night on the day when it starts', () => {
        create([mission('night', '1', '22T21:00', '23T05:00'), mission('three', '2', '21T21:00', '24T05:00'), mission('sunday', '3', '27T21:00', '28T05:00')]);

        expect(rows().slice(1)).toEqual(['Awa: night 2+1/1', 'Bruno: three 1+3/1', 'Chloé: sunday 7+1/1']);
        expect(hours('night')).toBe('21:00 – 05:00');
        expect(hours('three')).toBe('21:00 – 05:00');

        // It is over on Monday morning
        click('Next');
        expect(rows().at(-1)).toBe('Chloé:');
    });

    it('shows the hours of each day, and not the dates', () => {
        create([mission('a', '1', '21T08:00', '24T16:00'), mission('b', '2', '22T09:00', '22T17:30'), mission('c', '3', '22T16:00', '23T00:00')]);

        expect(hours('a').replace(/ /g, '')).toBe('08:00–16:00');
        expect(hours('b').replace(/ /g, '')).toBe('09:00–17:30');
        expect(hours('c')).toBe('16:00 – 00:00');
        expect(rows().at(-1)).toBe('Chloé: c 2+1/1');
    });

    it('marks what continues in another week', () => {
        create([mission('a', '1', '17T08:00', '22T16:00'), mission('b', '2', '25T08:00', '30T16:00')]);
        expect(rows().slice(1, 3)).toEqual(['Awa: <a 1+2/1', 'Bruno: b> 5+3/1']);
    });

    it('puts the events of the same day under each other', () => {
        create([mission('evening', '1', '22T18:00', '22T20:00'), mission('morning', '1', '22T08:00', '22T12:00'), { ...mission('off', '1', '22T00:00', '22T00:00'), start: '2026-12-22', end: '2026-12-23', allDay: true }]);

        expect(rows()[1]).toBe('Awa: off 2+1/1, morning 2+1/2, evening 2+1/3');
        expect(hours('off')).toBe('All day');
        expect(all('.creno-planning__days')[1].style.getPropertyValue('--creno-lines')).toBe('3');
    });

    it('hides the weekends', () => {
        create([mission('a', '1', '24T08:00', '29T16:00'), mission('weekend', '2', '26T08:00', '26T16:00')], { weekends: false });
        expect(rows().slice(1, 3)).toEqual(['Awa: a> 4+2/1', 'Bruno:']);
        expect(all('.creno-head')).toHaveLength(5);
    });

    it('counts the days across a clock change', () => {
        create([{ ...mission('a', '1', '21T00:00', '21T00:00'), start: '2027-03-26T21:00:00', end: '2027-03-29T05:00:00' }], { date: '2027-03-24' });
        expect(rows()[1]).toBe('Awa: a 5+3/1');
        expect(hours('a')).toBe('21:00 – 05:00');
    });
});

describe('resources', () => {
    it('does not mix an unknown resource with the events to assign', () => {
        create([mission('a', '99', '21T08:00', '21T16:00'), mission('open', null, '21T08:00', '21T16:00')]);
        expect(rows()).toEqual(['Unassigned: open 1+1/1', 'Awa:', 'Bruno:', 'Chloé:', 'Other resources: a 1+1/1']);

        click('Next');
        expect(rows()).toEqual(['Unassigned:', 'Awa:', 'Bruno:', 'Chloé:']);
    });

    it('hides the rows with the filter', () => {
        create([mission('a', '1', '21T08:00', '21T16:00'), mission('b', '2', '21T08:00', '21T16:00')]);
        const box = all('.creno-filter input').find((input) => input.closest('label').textContent.includes('Bruno'));
        box.checked = false;
        box.dispatchEvent(new Event('change', { bubbles: true }));
        expect(rows()).toEqual(['Unassigned:', 'Awa: a 1+1/1', 'Chloé:']);
    });

    it('works before there is anyone', () => {
        create([mission('open', null, '21T08:00', '21T16:00')], { resources: [] });
        expect(rows()).toEqual(['Unassigned: open 1+1/1']);
    });
});

it('never reads the texts as HTML', () => {
    const html = '<img src=x onerror=alert(1)>';
    create([mission('a', '1', '21T08:00', '21T16:00', { title: html, description: html })], { resources: [{ id: '1', title: html, description: html }] });

    expect(all('img')).toEqual([]);
    expect(document.querySelector('.creno-planning__title + .creno-planning__description').textContent).toBe(html);
    expect(event('a').querySelector('.creno-event__description').textContent).toBe(html);
});

describe('keyboard', () => {
    const press = (key, options = {}) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true, ...options }));
    const release = () => document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true, cancelable: true }));
    const status = () => document.querySelector('[role=status]').textContent;
    const previews = () => all('.creno-event--preview').map((element) => `${element.closest('[role=group]').getAttribute('aria-label')} ${element.style.gridColumn}`);
    const move = (id, ...keys) => {
        event(id).focus();
        keys.forEach((key) => press(key));
    };

    it('changes the person and the day, and keeps the hours', () => {
        create([mission('a', '1', '21T08:00', '22T16:00')]);
        move('a', 'ArrowDown');
        expect(status()).toBe('Bruno');
        press('ArrowRight');
        expect(previews()).toEqual(['Bruno 2 / span 2']);
        release();

        expect(changes).toHaveLength(1);
        expect(changes[0][1]).toEqual({ start: '2026-12-22T08:00:00', end: '2026-12-23T16:00:00', allDay: false, resource: '2' });
        expect(rows().slice(1, 3)).toEqual(['Awa:', 'Bruno: a 2+2/1']);
    });

    it('assigns an event, and takes the resource of another one', () => {
        create([mission('open', null, '21T08:00', '21T16:00'), mission('a', '1', '21T08:00', '21T16:00')]);
        move('open', 'ArrowDown', 'ArrowUp');
        expect(status()).toBe('Unassigned');
        expect(previews()).toEqual(['Unassigned 1 / span 1']);
        press('ArrowDown');
        release();
        expect(changes.map(([{ id }, { resource }]) => [id, resource])).toEqual([['open', '1']]);

        move('a', 'ArrowUp');
        expect(status()).toBe('Unassigned');
        release();
        expect(changes).toHaveLength(2);
        expect(changes[1][0].resource).toBe('1');
        expect(changes[1][1]).toEqual({ start: '2026-12-21T08:00:00', end: '2026-12-21T16:00:00', allDay: false });
        expect(rows()[0]).toBe('Unassigned: a 1+1/1');
    });

    it('says that an event has no resource any more', async () => {
        create([mission('a', '1', '21T08:00', '21T16:00')]);
        move('a', 'ArrowUp');
        release();
        await new Promise((resolve) => { setTimeout(resolve); });
        expect(status()).toMatch(/Mission a.*, Unassigned/);
        expect(rows().slice(0, 2)).toEqual(['Unassigned: a 1+1/1', 'Awa:']);
        expect(event('a').title).toContain('Unassigned');
    });

    it('takes an unknown resource away too', () => {
        create([mission('a', '99', '21T08:00', '21T16:00')]);
        move('a', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp');
        release();
        expect(changes[0][1]).not.toHaveProperty('resource');
        expect(rows()).toEqual(['Unassigned: a 1+1/1', 'Awa:', 'Bruno:', 'Chloé:']);
    });

    it('gives a known resource to an event that had another one', () => {
        create([mission('a', '99', '21T08:00', '21T16:00')]);
        move('a', 'ArrowDown');
        expect(previews()).toEqual(['Other resources 1 / span 1']);
        press('ArrowUp');
        release();
        expect(changes[0][1].resource).toBe('3');
    });

    it('stays in the week, even for a night', () => {
        create([mission('night', '1', '21T21:00', '22T05:00'), mission('sunday', '2', '27T21:00', '28T05:00')]);
        move('night', 'ArrowLeft');
        expect(previews()).toEqual(['Awa 1 / span 1']);
        release();
        move('sunday', 'ArrowRight');
        release();
        expect(changes).toEqual([]);
    });

    it('skips the hidden weekends and the hidden people', () => {
        create([mission('a', '1', '24T08:00', '24T16:00')], { weekends: false, hiddenResources: ['2'] });
        move('a', 'ArrowDown', 'ArrowRight', 'ArrowRight');
        release();
        expect(changes[0][1]).toMatchObject({ start: '2026-12-25T08:00:00', resource: '3' });
    });

    it('changes the last day with Shift, in both directions, and keeps the hours', () => {
        create([mission('a', '1', '21T21:00', '22T05:00')]);
        event('a').focus();
        press('ArrowRight', { shiftKey: true });
        expect(status()).toContain('23');
        press('ArrowDown', { shiftKey: true });
        press('ArrowLeft', { shiftKey: true });
        expect(previews()).toEqual(['Awa 1 / span 2']);
        release();
        expect(changes[0][1]).toEqual({ start: '2026-12-21T21:00:00', end: '2026-12-23T05:00:00', allDay: false, resource: '1' });
        expect(rows()[1]).toBe('Awa: a 1+2/1');
    });
});

it('goes back to its row when the change is refused', async () => {
    create([mission('a', '1', '21T08:00', '21T16:00')], { onChange: () => Promise.reject(new Error('no')) });
    event('a').focus();
    event('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
    document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
    expect(rows()[2]).toBe('Bruno: a 1+1/1');
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(rows()[1]).toBe('Awa: a 1+1/1');
});

it('has a handle only where the event ends', () => {
    create([mission('a', '1', '21T08:00', '22T16:00'), mission('b', '2', '27T08:00', '29T16:00')]);
    expect(event('a').querySelector('.creno-event__resize')).not.toBeNull();
    expect(event('b').querySelector('.creno-event__resize')).toBeNull();
});

describe('dailyHours', () => {
    const columns = () => all('.creno-time__day').map((column) => [...column.querySelectorAll('.creno-event')].map((element) => element.dataset.crenoKey.slice(6)).join(' '));
    const events = [
        mission('shift', '1', '21T08:00', '24T16:00'),
        mission('nights', '2', '22T21:00', '25T05:00'),
        { id: 'leave', title: 'Leave', start: '2026-12-24', end: '2026-12-26', allDay: true, resource: '3' },
    ];
    const text = (element) => element.querySelector('.creno-event__time').textContent.replace(/\s/g, ' ');

    it('shows in the day view who works at what time', () => {
        create(events, { views: ['day', 'list', 'month', 'planning'], view: 'day', dailyHours: true });

        expect(columns()).toEqual(['shift', 'nights nights', '']);
        expect(all('.creno-allday .creno-event').map(({ dataset }) => dataset.crenoKey)).toEqual(['event:leave']);
        expect(all('.creno-time__day .creno-event').map(text)).toEqual(['08:00–16:00', '21:00 – 05:00', '21:00 – 05:00']);
        expect(event('shift').style.top).toBe(`${(8 / 24) * 100}%`);
    });

    it('is off by default', () => {
        create(events, { views: ['day', 'planning'], view: 'day' });

        expect(columns()).toEqual(['', '', '']);
        expect(all('.creno-allday .creno-event')).toHaveLength(3);
    });

    it('shows the same hours in the list', () => {
        create(events, { views: ['list', 'planning'], view: 'list', dailyHours: true });

        expect(all('.creno-list__day').map((day) => [...day.querySelectorAll('.creno-event')].map(text))).toEqual([
            ['08:00–16:00'],
            ['08:00–16:00', '21:00 – 05:00'],
            ['08:00–16:00', '21:00 – 05:00'],
            ['All day', '08:00–16:00', '21:00 – 05:00'],
            ['All day', '– 05:00'],
        ]);
    });
});
