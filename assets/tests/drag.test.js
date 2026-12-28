import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Calendar } from '../src/index.js';

const MEETING = { id: 'a', title: 'Meeting', start: '2026-12-24T09:00:00', end: '2026-12-24T10:00:00', allDay: false, moveUrl: '/move', url: '/show' };

let calendar;
/** Moves waiting for an answer. */
let changes;

const all = (selector) => [...document.querySelectorAll(selector)];
const meeting = () => document.querySelector('.creno-event:not(.creno-event--preview)');
/** Day where the event starts, from 0: Monday 30 November. Each day is a square of 100 pixels. */
const dayOf = (element) => all('.creno-week').indexOf(element.parentElement) * 7 + Number.parseInt(element.style.gridColumn, 10) - 1;
const point = (day) => ({ clientX: (day % 7) * 100 + 50, clientY: Math.floor(day / 7) * 100 + 50 });

function pointer(type, day, { target = document, ...options } = {}) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...point(day), ...options });
    Object.defineProperty(event, 'pointerType', { value: options.pointerType ?? 'mouse' });
    Object.defineProperty(event, 'pointerId', { value: options.pointerId ?? 1 });
    target.dispatchEvent(event);
}

/** Presses the event of the 24 and goes to another day. */
function drag(day, options) {
    pointer('pointerdown', 24, { target: meeting(), ...options });
    pointer('pointermove', day, options);
}

function create(options = {}) {
    calendar?.destroy();
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    calendar = new Calendar(root, {
        timezone: 'Europe/Paris',
        date: '2026-12-24',
        locale: 'en',
        onChange: (event, period) => new Promise((resolve, reject) => { changes.push({ event, period, resolve, reject }); }),
        ...options,
    });
    calendar.setEvents([MEETING]);
}

async function answer(method, index = changes.length - 1) {
    changes[index][method]();
    await new Promise((resolve) => { setTimeout(resolve); });
}

beforeEach(() => {
    changes = [];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
        const day = all('.creno-day').indexOf(this);

        return day === -1 ? new DOMRect(0, 0, 700, 500) : new DOMRect((day % 7) * 100, Math.floor(day / 7) * 100, 100, 100);
    });
    vi.stubGlobal('DOMRect', globalThis.DOMRect ?? class {
        constructor(x, y, width, height) {
            Object.assign(this, { left: x, top: y, right: x + width, bottom: y + height, width, height });
        }
    });
    create();
});

afterEach(() => {
    calendar.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('saving', () => {
    it('shows the event at its new place, then keeps it there', async () => {
        drag(22);
        expect(all('.creno-event--preview').map(dayOf)).toEqual([22]);
        expect(dayOf(meeting())).toBe(24);
        pointer('pointerup', 22);

        expect(changes[0].period).toEqual({ start: '2026-12-22T09:00:00', end: '2026-12-22T10:00:00', allDay: false });
        expect(changes[0].event).toEqual(MEETING);
        expect(all('.creno-event').map(dayOf)).toEqual([22]);
        expect(meeting().getAttribute('aria-busy')).toBe('true');
        await answer('resolve');
        expect(dayOf(meeting())).toBe(22);
        expect(meeting().hasAttribute('aria-busy')).toBe(false);
    });

    it('puts the event back when it fails', async () => {
        drag(22);
        pointer('pointerup', 22);
        await answer('reject');

        expect(dayOf(meeting())).toBe(24);
        expect(meeting().classList).toContain('creno-event--movable');
    });

    it('does not lose the new dates when the events are loaded again', async () => {
        drag(22);
        pointer('pointerup', 22);
        calendar.setEvents([MEETING]);
        expect(dayOf(meeting())).toBe(22);
        await answer('resolve');

        expect(dayOf(meeting())).toBe(22);
    });

    it('does not move an event that is being saved', () => {
        drag(22);
        pointer('pointerup', 22);
        drag(20);

        expect(all('.creno-event--preview')).toHaveLength(0);
    });

    it('does nothing after the calendar is destroyed', async () => {
        drag(22);
        pointer('pointerup', 22);
        calendar.destroy();
        await answer('reject');

        expect(document.body.textContent).toBe('');
    });
});

describe('gesture', () => {
    it.each([
        ['finger that scrolls', { pointerType: 'touch' }],
        ['right button', { button: 2 }],
        ['new tab', { ctrlKey: true }],
    ])('ignores: %s', (_, options) => {
        drag(22, options);

        expect(all('.creno-event--preview')).toHaveLength(0);
    });

    it('needs moveUrl and onChange', () => {
        create({ onChange: undefined });
        drag(22);
        expect(all('.creno-event--preview, .creno-event--movable, .creno-event__resize')).toHaveLength(0);
        create();
        calendar.setEvents([{ ...MEETING, moveUrl: undefined }]);
        drag(22);

        expect(all('.creno-event--preview, .creno-event--movable, .creno-event__resize')).toHaveLength(0);
    });

    it('saves nothing when the event comes back to its place', () => {
        drag(22);
        pointer('pointermove', 24);
        pointer('pointerup', 24);

        expect(changes).toHaveLength(0);
        expect(all('.creno-event')).toHaveLength(1);
    });

    it('is canceled by Escape, which does not reach the page', () => {
        const onKey = vi.fn();
        document.addEventListener('keydown', onKey, { once: true });
        drag(22);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        pointer('pointerup', 22);

        expect(onKey).not.toHaveBeenCalled();
        expect(changes).toHaveLength(0);
        expect(all('.creno-event').map(dayOf)).toEqual([24]);
        document.removeEventListener('keydown', onKey);
    });

    it('is canceled when the period changes', () => {
        drag(22);
        calendar.show('week');
        pointer('pointerup', 22);

        expect(changes).toHaveLength(0);
        expect(all('.creno-event--preview, .creno-calendar--dragging')).toHaveLength(0);
    });

    it('does not open the link after a drag, then opens it again', async () => {
        const onClick = vi.fn((event) => event.preventDefault());
        document.addEventListener('click', onClick);
        const click = () => meeting().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        drag(22);
        pointer('pointerup', 22);
        click();
        expect(onClick).not.toHaveBeenCalled();
        await new Promise((resolve) => { setTimeout(resolve); });

        click();
        expect(onClick).toHaveBeenCalledOnce();
        document.removeEventListener('click', onClick);
    });
});

it('hides the message of the last refusal when another move starts', () => {
    calendar.showError('Taken', 'close');
    drag(22);

    expect(document.querySelector('[role=alert]')).toBeNull();
});

describe('new event', () => {
    const cell = (day) => all('.creno-day')[day];
    let onSelect;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-24T09:15:00Z'));
        onSelect = vi.fn();
        create({ onSelect });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('is a click on a day', () => {
        pointer('pointerdown', 22, { target: cell(22) });
        pointer('pointerup', 22);

        expect(onSelect.mock.calls).toEqual([[{ start: '2026-12-22', end: '2026-12-23', allDay: true }]]);
    });

    it('is a drag over several days, drawn over them', () => {
        pointer('pointerdown', 22, { target: cell(22) });
        pointer('pointermove', 23);
        expect(all('.creno-event--preview').map((element) => element.textContent)).toEqual([expect.stringMatching(/^New/)]);
        expect(document.querySelector('.creno-calendar--selecting')).not.toBeNull();
        pointer('pointerup', 23);

        expect(onSelect.mock.calls).toEqual([[{ start: '2026-12-22', end: '2026-12-24', allDay: true }]]);
        expect(all('.creno-event--preview, .creno-calendar--selecting')).toHaveLength(0);
    });

    it('is not created when the gesture is canceled', () => {
        pointer('pointerdown', 22, { target: cell(22) });
        pointer('pointermove', 23);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        pointer('pointerup', 23);
        // The browser takes the pointer back, without a move
        pointer('pointerdown', 22, { target: cell(22) });
        pointer('pointercancel', 22);

        expect(onSelect).not.toHaveBeenCalled();
    });

    it('does not start on an event, on the name of a day or with a finger', () => {
        calendar.setEvents([{ ...MEETING, moveUrl: undefined }]);
        for (const [target, options] of [[meeting()], [cell(22).querySelector('button')], [cell(22), { pointerType: 'touch' }]]) {
            pointer('pointerdown', 22, { target, ...options });
            pointer('pointerup', 22);
        }

        expect(onSelect).not.toHaveBeenCalled();
    });

    it('needs onSelect', async () => {
        create();
        pointer('pointerdown', 22, { target: cell(22) });
        pointer('pointermove', 23);
        pointer('pointerup', 23);
        await new Promise((resolve) => { setTimeout(resolve); }); // the click after a drag is ignored

        expect(all('.creno-event--preview, .creno-button--primary, .creno-calendar--creatable')).toHaveLength(0);
    });

    it.each([
        ['month', '2026-12-24', '2026-12-24T11:00:00'],
        // The first week also shows 28 to 31 December
        ['month', '2027-01-15', '2027-01-01T08:00:00'],
        ['week', '2027-01-15', '2027-01-11T08:00:00'],
        ['day', '2027-01-15', '2027-01-15T08:00:00'],
    ])('has a button: %s of %s', (view, date, start) => {
        create({ onSelect, view, date });
        document.querySelector('.creno-button--primary').click();

        expect(onSelect.mock.calls[0][0]).toMatchObject({ start, allDay: false });
    });
});

it('tells which event is clicked, unless it opens in another tab', () => {
    const onEventClick = vi.fn((_, click) => click.preventDefault());
    create({ onEventClick });
    meeting().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onEventClick).toHaveBeenCalledWith(MEETING, expect.any(MouseEvent));
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    meeting().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));

    expect(onEventClick).toHaveBeenCalledOnce();
});

describe('keyboard', () => {
    const press = (key, options) => {
        const event = new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true, ...options });
        document.activeElement.dispatchEvent(event);

        return event.defaultPrevented;
    };
    const release = () => document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true, cancelable: true }));
    const status = () => document.querySelector('[role=status]').textContent.replace(/\s/g, ' ');

    it('moves until Alt is released, then saves once and keeps the focus', async () => {
        meeting().focus();
        expect(status()).toMatch(/^Alt and the arrows/);
        expect(press('ArrowLeft')).toBe(true);
        expect(press('ArrowUp')).toBe(true);
        expect(all('.creno-event--preview').map(dayOf)).toEqual([16]);
        expect(status()).toMatch(/^Wednesday, December 16, 2026.* 9:00 – 10:00 AM$/);
        expect(changes).toHaveLength(0);
        release();

        expect(changes.map(({ period }) => period)).toEqual([{ start: '2026-12-16T09:00:00', end: '2026-12-16T10:00:00', allDay: false }]);
        expect(document.activeElement).toBe(meeting());
        // While it is saved, Alt + left must not leave the page
        expect(press('ArrowLeft')).toBe(true);
        expect(all('.creno-event--preview')).toHaveLength(0);
        await answer('resolve');
        expect(status()).toMatch(/^Saved: Meeting, Wednesday, December 16, 2026.* 9:00 – 10:00 AM$/);
        expect(document.activeElement).toBe(meeting());
        expect(dayOf(meeting())).toBe(16);
    });

    it('says only the time when the day does not change, and changes the duration with Shift', () => {
        create({ view: 'week' });
        meeting().focus();
        press('ArrowDown');
        expect(status()).toBe('9:15 – 10:15 AM');
        press('ArrowDown', { shiftKey: true });
        release();

        expect(changes[0].period).toMatchObject({ start: '2026-12-24T09:15:00', end: '2026-12-24T10:30:00' });
    });

    it('is canceled by Escape, which does not reach the page, or when the focus leaves', () => {
        const onKey = vi.fn();
        document.addEventListener('keydown', onKey);
        meeting().focus();
        press('ArrowLeft');
        onKey.mockClear();
        press('Escape');
        expect(onKey).not.toHaveBeenCalled();
        document.removeEventListener('keydown', onKey);
        expect(status()).toBe('Move canceled');
        press('ArrowLeft');
        meeting().blur();
        release();

        expect(changes).toHaveLength(0);
        expect(all('.creno-event').map(dayOf)).toEqual([24]);
    });

    it('leaves Alt + left to the browser when there is nothing to move', () => {
        calendar.setEvents([{ ...MEETING, moveUrl: undefined }]);
        meeting().focus();
        expect(status()).toBe('');
        expect(press('ArrowLeft')).toBe(false);
        document.querySelector('.creno-toolbar button').focus();
        expect(press('ArrowLeft')).toBe(false);
        create();
        meeting().focus();
        expect(press('ArrowLeft', { altKey: false })).toBe(false);

        expect(all('.creno-event--preview')).toHaveLength(0);
    });

    it('goes the other way in a page from right to left', () => {
        document.dir = 'rtl';
        vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ direction: 'rtl' });
        meeting().focus();
        press('ArrowLeft');
        document.dir = '';

        expect(all('.creno-event--preview').map(dayOf)).toEqual([25]);
    });

    it('presses an event without a page', () => {
        const onEventClick = vi.fn();
        create({ onEventClick });
        calendar.setEvents([{ ...MEETING, url: undefined }]);
        expect([meeting().getAttribute('role'), meeting().tabIndex]).toEqual(['button', 0]);
        meeting().focus();
        press('Enter', { altKey: false });
        expect(press(' ', { altKey: false })).toBe(true);

        expect(onEventClick).toHaveBeenCalledTimes(2);
    });

    it('gives the focus to the title when the event is gone', () => {
        meeting().focus();
        calendar.setEvents([]);

        expect(document.activeElement.className).toBe('creno-title');
    });
});

describe('finger', () => {
    const touch = { pointerType: 'touch' };
    /** Whether the calendar keeps the finger for itself. */
    const blocks = (type) => !document.querySelector('.creno-day').dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => {
        // After a release, the next click is ignored until a timer: it must not last until the next test
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it('moves an event after a long press', () => {
        pointer('pointerdown', 24, { target: meeting(), ...touch });
        vi.advanceTimersByTime(499);
        expect(blocks('contextmenu')).toBe(true);
        expect([blocks('touchmove'), all('.creno-event--preview').length]).toEqual([false, 0]);
        vi.advanceTimersByTime(1);
        expect([blocks('touchmove'), all('.creno-event--preview').length]).toEqual([true, 1]);
        pointer('pointermove', 22, touch);
        pointer('pointerup', 22, touch);

        expect(changes[0].period.start).toBe('2026-12-22T09:00:00');
        // Neither the click nor the menu of the link
        expect([blocks('touchend'), blocks('contextmenu')]).toEqual([true, true]);
        pointer('pointerdown', 22, { target: document.querySelector('.creno-title') });
        pointer('pointerdown', 5, { target: all('.creno-day')[5], ...touch });
        expect(blocks('touchmove')).toBe(false);
    });

    it.each([
        ['it moves', () => pointer('pointermove', 23, touch)],
        ['the page scrolls', () => pointer('pointercancel', 24, touch)],
        ['it leaves', () => pointer('pointerup', 24, touch)],
        ['a second one comes', () => {
            const event = new MouseEvent('pointerdown', { bubbles: true });
            Object.defineProperties(event, { isPrimary: { value: false }, pointerType: { value: 'touch' } });
            meeting().dispatchEvent(event);
        }],
        ['the event is drawn again', () => meeting().replaceWith(meeting().cloneNode(true))],
    ])('only scrolls when %s too early', (_, action) => {
        pointer('pointerdown', 24, { target: meeting(), ...touch });
        vi.advanceTimersByTime(300);
        action();
        vi.advanceTimersByTime(1000);

        expect([blocks('touchmove'), all('.creno-event--preview').length]).toEqual([false, 0]);
    });

    it('chooses a slot with a long press, even if it trembles', () => {
        const onSelect = vi.fn();
        create({ onSelect });
        const target = all('.creno-day')[22];
        pointer('pointerdown', 22, { target, ...touch });
        vi.advanceTimersByTime(200);
        pointer('pointermove', 22, { clientX: 156, ...touch });
        vi.advanceTimersByTime(300);
        pointer('pointermove', 22, { clientX: 144, ...touch });
        pointer('pointerup', 22, touch);

        expect(onSelect.mock.calls).toEqual([[{ start: '2026-12-22', end: '2026-12-23', allDay: true }]]);
    });

    it('is the only one that moves the event', () => {
        pointer('pointerdown', 24, { target: meeting(), ...touch });
        vi.advanceTimersByTime(500);
        pointer('pointermove', 22, touch);
        for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
            pointer(type, 5, { pointerId: 2, ...touch });
        }
        expect([changes.length, all('.creno-event--preview').map(dayOf)]).toEqual([0, [22]]);

        pointer('pointerup', 22, touch);
        expect(changes[0].period.start).toBe('2026-12-22T09:00:00');
    });

    it('does not block the clicks of the page when the browser takes the gesture back', () => {
        const click = vi.fn();
        const other = document.createElement('button');
        other.addEventListener('click', click);
        document.body.append(other);
        pointer('pointerdown', 24, { target: meeting(), ...touch });
        vi.advanceTimersByTime(500);
        pointer('pointercancel', 24, touch);
        vi.advanceTimersByTime(1);

        // From the keyboard or a screen reader: no pointer event comes first
        other.click();
        expect(click).toHaveBeenCalledOnce();
        expect(changes).toEqual([]);
    });
});

describe('changes of the other users', () => {
    const OTHER = { ...MEETING, id: 'b', title: 'Other' };
    const titles = () => all('.creno-event:not(.creno-event--preview) .creno-event__title').map(({ textContent }) => textContent);
    const settle = () => new Promise((resolve) => { setTimeout(resolve); });

    it('wait for the release of the pointer, so that the click reaches its event', async () => {
        const element = meeting();
        pointer('pointerdown', 24, { target: element });
        calendar.setEvents([OTHER]);
        expect(element.isConnected).toBe(true);
        pointer('pointerup', 24, { pointerId: 2 });
        await settle();
        expect(titles()).toEqual(['Meeting']);
        pointer('pointerup', 24);
        expect(element.isConnected).toBe(true); // the click comes now
        await settle();

        expect(titles()).toEqual(['Other']);
    });

    it.each(['pointercancel', 'blur'])('are shown after: %s', async (type) => {
        pointer('pointerdown', 24, { target: meeting(), pointerType: 'touch' });
        calendar.setEvents([OTHER]);
        if (type === 'blur') {
            window.dispatchEvent(new Event('blur'));
        } else {
            pointer(type, 24);
        }
        await settle();

        expect(titles()).toEqual(['Other']);
    });

    it('do not prevent a long press', () => {
        vi.useFakeTimers();
        pointer('pointerdown', 24, { target: meeting(), pointerType: 'touch' });
        calendar.setEvents([MEETING, OTHER]);
        vi.advanceTimersByTime(500);
        expect(all('.creno-event--preview')).toHaveLength(1);
        expect(all('.creno-event--dragged')).toHaveLength(1);
        pointer('pointerup', 24);
        vi.runOnlyPendingTimers();
        vi.useRealTimers();

        expect(titles()).toEqual(['Meeting', 'Other']);
    });

    it('do not interrupt a move with the keyboard', () => {
        meeting().focus();
        const press = (type, key) => document.activeElement.dispatchEvent(new KeyboardEvent(type, { key, altKey: true, bubbles: true, cancelable: true }));
        press('keydown', 'ArrowLeft');
        calendar.setEvents([MEETING, OTHER]);
        expect(titles()).toEqual(['Meeting']);
        press('keydown', 'ArrowLeft');
        press('keyup', 'Alt');

        expect(changes.map(({ period }) => period.start)).toEqual(['2026-12-22T09:00:00']);
        expect(titles()).toContain('Other');
    });

    it('do not move back an event that is being saved', async () => {
        drag(22);
        pointer('pointerup', 22);
        calendar.setEvents([MEETING]);
        expect(dayOf(meeting())).toBe(22);
        await answer('reject');

        expect(dayOf(meeting())).toBe(24);
    });

    it('can remove the event during its move: the application answers', async () => {
        drag(22);
        calendar.setEvents([OTHER]);
        pointer('pointermove', 23);
        expect(all('.creno-event--preview').map(dayOf)).toEqual([23]);
        pointer('pointerup', 23);
        expect(changes).toHaveLength(1);
        await answer('reject');

        expect(titles()).toEqual(['Other']);
    });
});
