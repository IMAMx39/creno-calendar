import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate } from '../src/dates.js';
import { Calendar } from '../src/index.js';

const event = (id, start, end, options = {}) => ({ id, title: `Event ${id}`, start, end, allDay: !start.includes('T'), ...options });
/** Event of Thursday 24 December 2026. */
const at = (id, start, end, options) => event(id, `2026-12-24T${start}:00`, `2026-12-24T${end}:00`, options);

/** @type {Calendar} */
let calendar;
let root;

function create(options = {}, events = []) {
    calendar?.destroy();
    root = document.createElement('div');
    document.body.replaceChildren(root);
    calendar = new Calendar(root, { timezone: 'Europe/Paris', locale: 'en', ...options });
    calendar.setEvents(events);

    return calendar;
}

const all = (selector) => [...root.querySelectorAll(selector)];
const texts = (selector) => all(selector).map((element) => element.textContent);
const title = () => root.querySelector('.creno-title').textContent;
const click = (name) => {
    const button = all('button').find((element) => (element.getAttribute('aria-label') ?? element.textContent) === name);
    button.click();
};
const range = () => [calendar.range.start, calendar.range.end].map(formatDate);

beforeEach(() => {
    vi.useFakeTimers();
    // 10:15 in Paris
    vi.setSystemTime(new Date('2026-12-24T09:15:00Z'));
});

afterEach(() => {
    calendar?.destroy();
    calendar = undefined;
    vi.useRealTimers();
});

describe('toolbar', () => {
    it('starts with the first view, today', () => {
        create();

        expect(title()).toBe('December 2026');
        expect(texts('.creno-toolbar button')).toEqual(['', '', 'Today', 'Month', 'Week', 'Day']);
        expect(texts('[aria-pressed=true]')).toEqual(['Month']);
    });

    it('starts with the chosen view and date', () => {
        create({ view: 'week', date: '2027-02-03' });

        expect(title()).toMatch(/^February 1\s–\s7, 2027$/);
    });

    it('goes to the next and previous period, then back to today', () => {
        create();
        click('Next');
        expect(title()).toBe('January 2027');
        click('Previous');
        click('Previous');
        expect(title()).toBe('November 2026');
        click('Today');
        expect(title()).toBe('December 2026');
    });

    it('keeps the period when the view changes', () => {
        create({ date: '2027-02-03' });
        click('Day');
        expect(title()).toBe('Wednesday, February 3, 2027');
        expect(texts('[aria-pressed=true]')).toEqual(['Day']);
        click('Week');
        expect(range()).toEqual(['2027-02-01', '2027-02-08']);
    });

    it('keeps the focus on the button used', () => {
        create();
        const next = root.querySelector('[aria-label=Next]');
        next.focus();
        next.click();

        expect(document.activeElement).toBe(next);
    });

    it('tells when the period changes, but not at the start', () => {
        const onNavigate = vi.fn();
        create({ onNavigate });
        expect(onNavigate).not.toHaveBeenCalled();
        click('Next');

        expect(onNavigate).toHaveBeenCalledExactlyOnceWith(calendar);
        expect(range()).toEqual(['2026-12-28', '2027-02-01']);
    });

    it('has no view buttons with a single view', () => {
        create({ views: ['week'] });

        expect(root.querySelector('.creno-toolbar__views')).toBeNull();
    });

    it('uses the labels and the language of the page', () => {
        create({ locale: 'fr', labels: { today: 'Aujourd’hui' } });

        expect(title()).toBe('décembre 2026');
        expect(texts('.creno-toolbar button')).toContain('Aujourd’hui');
        expect(texts('.creno-month__head span')[0]).toBe('lun.');
    });

    it.each([['not a language'], ['xx'], ['fr_FR'], [undefined]])('stays in English with the language %s', (locale) => {
        create({ locale });

        expect(title()).toBe('December 2026');
    });
});

describe('month view', () => {
    it('shows the weeks of the month', () => {
        create();

        expect(all('.creno-week')).toHaveLength(5);
        expect(all('.creno-day')).toHaveLength(35);
        expect(all('.creno-day--outside')).toHaveLength(4);
        expect(texts('.creno-day--today .creno-day__number')).toEqual(['24']);
        expect(texts('[aria-current=date] .creno-sr-only')).toEqual(['Thursday, December 24, 2026']);
    });

    it('hides the weekends and starts the week on the chosen day', () => {
        create({ weekends: false });
        expect(texts('.creno-month__head span')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

        create({ firstDay: 7 });
        expect(texts('.creno-month__head span')[0]).toBe('Sun');
    });

    it('shows three events, then the number of others', () => {
        create({}, ['08', '09', '10', '11', '12'].map((hour) => at(hour, `${hour}:00`, `${hour}:30`)));

        expect(texts('.creno-event__title')).toEqual(['Event 08', 'Event 09', 'Event 10']);
        expect(root.querySelector('.creno-more').firstChild.textContent).toBe('+2 more');
        expect(root.querySelector('.creno-more').textContent).toContain('Thursday, December 24, 2026');
    });

    describe('all the events of a day', () => {
        const dialog = () => root.querySelector('dialog');
        const four = (options) => [1, 2, 3, 4].map((id) => at(id, '09:00', '10:00', options));

        it('opens them over the month, without the ones of the other days', () => {
            create({ onChange: () => {} }, [...four({ moveUrl: '/move', url: '/event' }), event('5', '2026-12-23', '2026-12-24'), event('6', '2026-12-23', '2026-12-25')]);
            root.querySelector('.creno-more').click();

            expect(title()).toBe('December 2026');
            expect(dialog().open).toBe(true);
            expect(dialog().getAttribute('aria-label')).toBe('Thursday, December 24, 2026');
            const events = [...dialog().querySelectorAll('.creno-event')];
            expect(events.map((element) => element.querySelector('.creno-event__title').textContent)).toEqual(['Event 6', 'Event 1', 'Event 2', 'Event 3', 'Event 4']);
            expect(events.some((element) => element.matches('.creno-event--movable, [aria-keyshortcuts]'))).toBe(false);

            click('Close');
            expect(dialog()).toBeNull();
        });

        it('leads to the day view, only when it is offered', () => {
            create({}, four());
            root.querySelector('.creno-more').click();
            click('Show the day');
            expect(dialog()).toBeNull();
            expect(title()).toBe('Thursday, December 24, 2026');
            expect(document.activeElement).toBe(root.querySelector('.creno-title'));

            create({ views: ['month'] }, four());
            root.querySelector('.creno-more').click();
            expect([...dialog().querySelectorAll('button')].map((element) => element.getAttribute('aria-label'))).toEqual(['Close']);
        });

        it('gives the clicked event, with the mouse or the keyboard, then closes', () => {
            const onEventClick = vi.fn();
            create({ onEventClick }, four());
            for (const act of [
                (element) => element.click(),
                (element) => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
            ]) {
                root.querySelector('.creno-more').click();
                act(dialog().querySelectorAll('.creno-event')[3]);
                expect(onEventClick).toHaveBeenLastCalledWith(expect.objectContaining({ id: 4 }), expect.anything());
                expect(dialog()).toBeNull();
            }
            expect(onEventClick).toHaveBeenCalledTimes(2);
        });

        it('follows the new events, and closes when the day has none or when the period changes', () => {
            create({}, four());
            root.querySelector('.creno-more').click();
            dialog().querySelectorAll('.creno-event')[1].focus();
            calendar.setEvents([at(2, '09:00', '10:00'), at(9, '11:00', '12:00')]);
            expect([...dialog().querySelectorAll('.creno-event__title')].map(({ textContent }) => textContent)).toEqual(['Event 2', 'Event 9']);
            expect(dialog().contains(document.activeElement)).toBe(true);
            expect(document.activeElement.textContent).toContain('Event 2');

            calendar.setEvents([]);
            expect(dialog()).toBeNull();

            calendar.setEvents(four());
            root.querySelector('.creno-more').click();
            calendar.show('month', calendar.time);
            expect(dialog()).toBeNull();
        });

        it('is removed with the calendar', () => {
            create({}, four());
            root.querySelector('.creno-more').click();
            calendar.destroy();
            expect(root.childElementCount).toBe(0);
        });
    });

    it('opens a day from its number', () => {
        create();
        all('button.creno-day__name')[1].click();

        expect(title()).toBe('Tuesday, December 1, 2026');
    });

    it('marks the events with a time that stay on one day, for the themes', () => {
        create({}, [
            at('a', '09:00', '10:00'),
            event('b', '2026-12-22', '2026-12-23'),
            event('c', '2026-12-22T22:00:00', '2026-12-23T02:00:00'),
        ]);

        expect(texts('.creno-event--single .creno-event__title')).toEqual(['Event a']);
    });

    it('cuts an event at the end of the week', () => {
        create({}, [event('a', '2026-12-12', '2026-12-16')]);
        const [first, second] = all('.creno-event');

        expect(all('.creno-event')).toHaveLength(2);
        expect(first.classList).toContain('creno-event--continues-after');
        expect(second.classList).toContain('creno-event--continues-before');
        expect(second.style.gridColumn).toBe('1 / span 2');
    });
});

describe('week and day views', () => {
    it('places an event at its time', () => {
        create({ view: 'week' }, [at('a', '06:00', '12:00')]);
        const element = root.querySelector('.creno-event--timed');

        expect(all('.creno-time__day').findIndex((day) => day.contains(element))).toBe(3);
        expect([element.style.top, element.style.height]).toEqual(['25%', '25%']);
    });

    it('places the long events in the "all day" row only', () => {
        create({ view: 'week' }, [event('a', '2026-12-22', '2026-12-24'), event('b', '2026-12-22T10:00:00', '2026-12-24T10:00:00')]);

        expect(all('.creno-allday .creno-event')).toHaveLength(2);
        expect(all('.creno-event--timed')).toHaveLength(0);
    });

    it('cuts an event at midnight', () => {
        create({ view: 'week' }, [event('a', '2026-12-24T22:00:00', '2026-12-25T02:00:00')]);

        expect(all('.creno-event--timed').map((element) => element.className.match(/continues-\w+/)[0])).toEqual(['continues-after', 'continues-before']);
    });

    it('makes the "all day" row scroll only when it is long', () => {
        const days = (count) => Array.from({ length: count }, (_, id) => event(id, '2026-12-24', '2026-12-25'));
        create({ view: 'day' }, days(4));
        expect(root.querySelector('.creno-allday--scroll')).toBeNull();
        create({ view: 'day' }, days(5));
        expect(root.querySelector('.creno-allday--scroll')).not.toBeNull();
    });

    it('opens a day from the week, and has no day button in the day view', () => {
        create({ view: 'week' });
        all('button.creno-day__name')[4].click();

        expect(title()).toBe('Friday, December 25, 2026');
        expect(all('.creno-day__name')).toHaveLength(0);
    });

    it('keeps the scroll position when the events change', () => {
        create({ view: 'week' });
        const scroller = root.querySelector('.creno-scroller');
        [scroller.scrollTop, scroller.scrollLeft] = [300, 120];
        calendar.setEvents([at('a', '09:00', '10:00')]);

        const next = root.querySelector('.creno-scroller');
        expect(next).not.toBe(scroller);
        expect([next.scrollTop, next.scrollLeft]).toEqual([300, 120]);
    });
});

describe('events', () => {
    it.each([['/meetings/1'], ['meetings/1'], ['https://example.com/1']])('is a link with the URL %s', (url) => {
        create({}, [at('a', '09:00', '10:00', { url })]);

        expect(root.querySelector('a.creno-event').getAttribute('href')).toBe(url);
    });

    it.each([[undefined], ['javascript:alert(1)'], [' JAVASCRIPT:alert(1)'], ['data:text/html,x'], ['https://']])('is a text with the URL %s', (url) => {
        create({}, [at('a', '09:00', '10:00', { url })]);

        expect(root.querySelector('a')).toBeNull();
        expect(root.querySelector('.creno-event').hasAttribute('href')).toBe(false);
    });

    it.each(['month', 'week'])('never reads the texts as HTML: %s', (view) => {
        const html = '<img src=x onerror=alert(1)>';
        create({ view }, [at('a', '09:00', '12:00', { title: html, description: html, color: 'red;background:url(x)' })]);

        expect(root.querySelector('img')).toBeNull();
        expect(texts('.creno-event__title')).toEqual([html]);
        expect(root.querySelector('.creno-event').style.background).toBe('');
    });

    it('has a full name: title, date and time', () => {
        create({}, [at('a', '09:00', '10:30'), event('b', '2026-12-24', '2026-12-25')]);
        const [day, timed] = texts('.creno-event');

        expect(day).toBe('Event b, Thursday, December 24, 2026');
        expect(timed).toMatch(/^9:00\sAM Event a, Thursday, December 24, 2026.*9:00\s–\s10:30\sAM$/);
    });

    it('has its own color, or the accent', () => {
        create({}, [at('a', '09:00', '10:00', { color: '#0f766e' }), at('b', '10:00', '11:00')]);

        expect(all('.creno-event').map((element) => element.style.getPropertyValue('--creno-event-color'))).toEqual(['#0f766e', '']);
    });
});

describe('current time', () => {
    const top = () => Number.parseFloat(root.querySelector('.creno-now').style.top);

    it('is shown today, in the time zone of the calendar', () => {
        create({ view: 'week' });
        expect(all('.creno-time__day')[3].querySelector('.creno-now')).not.toBeNull();
        expect(top()).toBeCloseTo((10.25 / 24) * 100);

        create({ view: 'week', timezone: 'Asia/Tokyo' });
        expect(top()).toBeCloseTo((18.25 / 24) * 100);
    });

    it('is hidden in another week and in the month view', () => {
        create({ view: 'week' });
        click('Next');
        expect(root.querySelector('.creno-now')).toBeNull();
        click('Today');
        expect(root.querySelector('.creno-now')).not.toBeNull();
        click('Month');
        expect(root.querySelector('.creno-now')).toBeNull();
    });

    it('moves every minute', () => {
        create({ view: 'day' });
        vi.advanceTimersByTime(15 * 60_000);

        expect(top()).toBeCloseTo((10.5 / 24) * 100);
        expect(all('.creno-now')).toHaveLength(1);
    });

    it('changes the day at midnight in the time zone of the calendar', () => {
        vi.setSystemTime(new Date('2026-12-24T22:59:30Z'));
        create();
        expect(texts('.creno-day--today .creno-day__number')).toEqual(['24']);
        vi.advanceTimersByTime(60_000);

        expect(texts('.creno-day--today .creno-day__number')).toEqual(['25']);
    });

    it('works with a time zone unknown to the browser', () => {
        expect(() => create({ view: 'day', timezone: 'Mars/Olympus' })).not.toThrow();
        expect(root.querySelector('.creno-now')).not.toBeNull();
    });
});

it('stops and empties the element', () => {
    create({ view: 'week' });
    calendar.destroy();

    expect(root.childNodes).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
});

describe('list', () => {
    const list = (options, events) => create({ views: ['month', 'week', 'day', 'list'], view: 'list', ...options }, events);
    const lines = () => all('.creno-list__day').map((day) => [
        day.querySelector('.creno-day__number').textContent,
        ...[...day.querySelectorAll('.creno-event')].map((element) => [...element.querySelectorAll('.creno-event__time, .creno-event__title, .creno-event__description')].map(({ textContent }) => textContent.replace(/\s/g, ' ')).join(' | ')),
    ]);

    it('is not offered by default', () => {
        create();

        expect(texts('.creno-toolbar button')).not.toContain('List');
    });

    it('shows only the days of the month that have events', () => {
        list({ resources: [{ id: '1', title: 'Atlas' }] }, [
            at('late', '14:00', '15:00', { resource: '1', description: 'Bring the plans' }),
            at('early', '09:00', '10:00'),
            event('holidays', '2026-12-24', '2026-12-26'),
            event('november', '2026-11-30', '2026-12-01'),
            event('january', '2027-01-01', '2027-01-02'),
        ]);

        expect(title()).toBe('December 2026');
        expect(range()).toEqual(['2026-12-01', '2027-01-01']);
        expect(lines()).toEqual([
            ['24', 'All day | Event holidays', '9:00 – 10:00 AM | Event early', '2:00 – 3:00 PM | Event late | Atlas | Bring the plans'],
            ['25', 'All day | Event holidays'],
        ]);
        expect(texts('.creno-list__day.creno-day--today .creno-day__number')).toEqual(['24']);
    });

    it('cuts an event of several days', () => {
        list({}, [event('trip', '2026-12-21T22:00:00', '2026-12-23T06:00:00')]);

        expect(lines()).toEqual([['21', '10:00 PM – | Event trip'], ['22', 'All day | Event trip'], ['23', '– 6:00 AM | Event trip']]);
    });

    it('goes from month to month, without the hidden weekends', () => {
        list({ weekends: false }, [event('sunday', '2027-01-31', '2027-02-01'), event('friday', '2027-01-29', '2027-01-30')]);
        click('Next');

        expect(title()).toBe('January 2027');
        expect(range()).toEqual(['2027-01-01', '2027-01-30']);
        expect(lines()).toEqual([['29', 'All day | Event friday']]);
    });

    it('says that there is nothing, but only once the events are loaded', () => {
        const onNavigate = vi.fn();
        calendar?.destroy();
        root = document.createElement('div');
        document.body.replaceChildren(root);
        calendar = new Calendar(root, { views: ['list'], locale: 'en', onNavigate });
        expect(all('.creno-list__empty')).toHaveLength(0);
        calendar.setEvents([]);
        expect(texts('.creno-list__empty')).toEqual(['No events']);
        click('Next');
        expect(all('.creno-list__empty')).toHaveLength(0);
        calendar.setEvents([]);

        expect(texts('.creno-list__empty')).toEqual(['No events']);
    });

    it('opens a day and an event, but does not move it', () => {
        const onChange = vi.fn();
        const onEventClick = vi.fn();
        list({ onChange, onEventClick }, [at('1', '09:00', '10:00', { moveUrl: '/move' })]);
        const element = root.querySelector('.creno-event');
        expect(element.matches('.creno-event--movable')).toBe(false);
        element.focus();
        const press = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true });
        element.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(false);
        element.click();
        expect(onEventClick).toHaveBeenCalledOnce();
        root.querySelector('.creno-list__day button').click();

        expect(title()).toMatch(/December 24, 2026/);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('proposes the next hour with the "New" button', () => {
        const onSelect = vi.fn();
        list({ onSelect });
        click('New');

        expect(onSelect.mock.calls[0][0]).toMatchObject({ start: '2026-12-24T11:00:00', end: '2026-12-24T12:00:00' });
    });
});
