import { Application } from '@hotwired/stimulus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarController from '../src/controllers/calendar_controller.js';

const NAME = 'imamx95--creno-calendar--calendar';
const OPTIONS = { eventsUrl: '/planning/events?room=3', views: ['month', 'week', 'day'], view: 'month', firstDay: 1, weekends: true, scrollTime: '08:00', timezone: 'Europe/Paris', locale: 'en', labels: {} };
const EVENT = { id: '1', title: 'Meeting', start: '2026-12-24T09:00:00', end: '2026-12-24T10:00:00', allDay: false };

let application;
/** Requests waiting for an answer. */
let requests;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const html = (status = 200) => new Response('<html></html>', { status, headers: { 'Content-Type': 'text/html' } });
/** The microtasks of Stimulus and of the requests. */
const settle = () => new Promise((resolve) => { setTimeout(resolve); });
const root = () => document.querySelector('.root');
const title = () => root().querySelector('.creno-title').textContent;
const events = () => [...root().querySelectorAll('.creno-event__title')].map((element) => element.textContent);
const alert = () => root().querySelector('[role=alert] p')?.textContent;
const click = (name) => [...root().querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') ?? button.textContent) === name).click();

function element(options = {}) {
    const div = document.createElement('div');
    div.className = 'root';
    div.setAttribute('data-controller', NAME);
    div.setAttribute(`data-${NAME}-options-value`, JSON.stringify({ ...OPTIONS, ...options }));

    return div;
}

async function answer(response, index = requests.length - 1) {
    requests[index].resolve(response);
    await settle();
}

async function open(options) {
    document.body.replaceChildren(element(options));
    await settle();
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T09:15:00Z'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    requests = [];
    vi.stubGlobal('fetch', vi.fn((url, { signal, headers }) => new Promise((resolve, reject) => {
        requests.push({ url: new URL(url), signal, headers, resolve, reject });
        signal?.addEventListener('abort', () => reject(signal.reason));
    })));
    application = Application.start();
    application.register(NAME, CalendarController);
});

afterEach(async () => {
    document.body.replaceChildren();
    await settle();
    application.stop();
    document.documentElement.removeAttribute('data-turbo-preview');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('loading', () => {
    it('asks for the period shown and keeps the parameters of the URL', async () => {
        await open();

        expect(requests).toHaveLength(1);
        expect(requests[0].url.pathname + requests[0].url.search).toBe('/planning/events?room=3&start=2026-11-30T00%3A00%3A00&end=2027-01-04T00%3A00%3A00');
        expect(requests[0].headers).toEqual({ Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' });
        expect(root().querySelector('[role=progressbar]')).not.toBeNull();
        await answer(json({ events: [EVENT] }));
        expect(events()).toEqual(['Meeting']);
        expect(root().querySelector('[role=progressbar]')).toBeNull();
    });

    it('keeps only the last request', async () => {
        await open();
        click('Next');
        expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, false]);
        await settle();

        expect(alert()).toBeUndefined();
        expect(root().querySelector('[role=progressbar]')).not.toBeNull();
        await answer(json({ events: [{ ...EVENT, start: '2027-01-05', end: '2027-01-06', allDay: true }] }));
        expect(events()).toEqual(['Meeting']);
    });

    it.each([
        ['500', html(500), 'The events could not be loaded.'],
        ['403', json({}, 403), 'The events could not be loaded.'],
        ['401', json({}, 401), 'Your session has expired. Please log in again.'],
        ['login page', html(), 'Your session has expired. Please log in again.'],
        ['other JSON', json([]), 'The events could not be loaded.'],
        ['null', json(null), 'The events could not be loaded.'],
    ])('shows an error: %s', async (_, response, message) => {
        await open();
        await answer(response);

        expect(alert()).toBe(message);
        expect(console.error).toHaveBeenCalledOnce();
        expect(root().querySelector('[role=progressbar]')).toBeNull();
    });

    it('shows an error without network, then tries again', async () => {
        await open();
        requests[0].reject(new TypeError('Failed to fetch'));
        await settle();
        expect(alert()).toBe('The events could not be loaded.');
        const retry = root().querySelector('[role=alert] button');
        retry.focus();
        retry.click();

        expect(alert()).toBeUndefined();
        expect(document.activeElement.className).toBe('creno-title');
        await answer(json({ events: [EVENT] }));
        expect(events()).toEqual(['Meeting']);
    });

    it('keeps the events shown when a new loading fails', async () => {
        await open();
        await answer(json({ events: [EVENT] }));
        window.dispatchEvent(new Event('creno:refresh'));
        await answer(html(500));

        expect(events()).toEqual(['Meeting']);
        expect(alert()).toBe('The events could not be loaded.');
    });

    it('keeps the focus on the event when it is loaded again', async () => {
        await open();
        await answer(json({ events: [{ ...EVENT, url: '/1' }] }));
        const link = root().querySelector('a');
        link.focus();
        window.dispatchEvent(new Event('creno:refresh'));
        await answer(json({ events: [{ ...EVENT, id: '0', url: '/0' }, { ...EVENT, url: '/1' }] }));

        expect(document.activeElement).not.toBe(link);
        expect(document.activeElement.getAttribute('href')).toBe('/1');
    });
});

describe('Turbo', () => {
    const submit = (detail) => document.dispatchEvent(new CustomEvent('turbo:submit-end', { detail }));
    const morph = (newElement, target = root()) => {
        const event = new CustomEvent('turbo:before-morph-element', { bubbles: true, cancelable: true, detail: { currentElement: target, newElement } });
        target.dispatchEvent(event);

        return event.defaultPrevented;
    };

    it('leaves an empty element and no listener', async () => {
        await open();
        const div = root();
        div.remove();
        await settle();
        expect(div.childNodes).toHaveLength(0);
        expect(requests[0].signal.aborted).toBe(true);
        window.dispatchEvent(new Event('creno:refresh'));
        submit({ success: true, formSubmission: { isSafe: false } });

        expect(requests).toHaveLength(1);
    });

    it('listens only once when it is moved in the page', async () => {
        await open();
        const div = root();
        div.remove();
        await settle();
        document.body.append(div);
        await settle();
        expect(requests).toHaveLength(2);
        window.dispatchEvent(new Event('creno:refresh'));

        expect(requests).toHaveLength(3);
        expect(root().querySelectorAll('.creno-toolbar')).toHaveLength(1);
    });

    it('finds the same week again from the cache', async () => {
        await open();
        click('Week');
        click('Next');
        const copy = root().cloneNode(true);
        document.body.replaceChildren(copy);
        await settle();

        expect(title()).toMatch(/^December 28, 2026\s–\sJanuary 3, 2027$/);
        expect(root().querySelectorAll('.creno-toolbar')).toHaveLength(1);
        expect(requests.at(-1).url.searchParams.get('start')).toBe('2026-12-28T00:00:00');
    });

    it('does not load the events of a preview', async () => {
        document.documentElement.setAttribute('data-turbo-preview', '');
        await open();

        expect(title()).toBe('December 2026');
        expect(requests).toHaveLength(0);
    });

    it('loads again after a form that saves', async () => {
        await open();
        submit({ success: false, formSubmission: { isSafe: false } });
        submit({ success: true, formSubmission: { isSafe: true } });
        expect(requests).toHaveLength(1);
        submit({ success: true, formSubmission: { isSafe: false } });

        expect(requests).toHaveLength(2);
    });

    it('is not erased by a morphing', async () => {
        await open();
        const body = root().querySelector('.creno-body');

        expect(morph(element())).toBe(true);
        expect(root().contains(body)).toBe(true);
        expect(requests).toHaveLength(2);
        expect(morph(document.createElement('div'), root().querySelector('.creno-week'))).toBe(false);
        expect(requests).toHaveLength(2);
    });

    it('applies the options of a morphing and keeps the period', async () => {
        await open();
        click('Week');
        click('Next');
        morph(element({ weekends: false, labels: { today: 'Aujourd’hui' } }));
        await settle();

        expect(title()).toMatch(/^December 28, 2026\s–\sJanuary 1, 2027$/);
        expect(root().querySelector('.creno-toolbar').textContent).toContain('Aujourd’hui');
        expect(requests).toHaveLength(4);
    });

    it('comes back to the first view when the current one is not offered anymore', async () => {
        await open();
        click('Day');
        morph(element({ views: ['month', 'week'], view: 'week' }));
        await settle();

        expect(title()).toMatch(/^December 21\s–\s27, 2026$/);
    });

    it('leaves its place to another element', async () => {
        await open();

        expect(morph(document.createElement('div'))).toBe(false);
        expect(root().childNodes).toHaveLength(0);
        root().append('Other content');
        root().removeAttribute('data-controller');
        await settle();
        expect(root().textContent).toBe('Other content');
    });
});

describe('opening', () => {
    /** Links followed by the browser, or by Turbo. */
    let links;
    const onClick = (event) => {
        const link = event.target.closest('a');
        if (link && !event.defaultPrevented) {
            links.push([link.getAttribute('href'), link.dataset.turboFrame]);
        }
        if (link) {
            event.preventDefault();
        }
    };
    const create = () => root().querySelector('.creno-button--primary').click();
    const loaded = (frame) => frame.dispatchEvent(new Event('turbo:frame-load', { bubbles: true }));
    const submitted = (form, detail = { success: true }) => document.dispatchEvent(new CustomEvent('turbo:submit-end', { detail: { ...detail, formSubmission: { isSafe: false, formElement: form } } }));

    /** The frame of the application, in a dialog. */
    function addFrame(attributes = '') {
        document.body.insertAdjacentHTML('beforeend', `<dialog id="modal" ${attributes}><turbo-frame id="booking"><form></form></turbo-frame></dialog>`);
        const dialog = document.querySelector('dialog');
        // jsdom does not know them
        dialog.showModal = vi.fn(() => { dialog.open = true; });
        dialog.close = vi.fn(() => { dialog.open = false; });

        return { dialog, frame: dialog.firstElementChild, form: dialog.querySelector('form') };
    }

    beforeEach(() => {
        links = [];
        window.addEventListener('click', onClick);
    });

    afterEach(() => window.removeEventListener('click', onClick));

    it('has no button without create_url', async () => {
        await open();

        expect(root().querySelector('.creno-button--primary')).toBeNull();
    });

    it.each([[null, '_top'], ['booking', 'booking']])('opens the form and the events: frame %s', async (frame, target) => {
        await open({ createUrl: '/new?room=3', frame });
        await answer(json({ events: [{ ...EVENT, url: '/show/1' }] }));
        create();
        root().querySelector('.creno-event').click();

        expect(links).toEqual([
            [`${location.origin}/new?room=3&start=2026-12-24T11%3A00%3A00&end=2026-12-24T12%3A00%3A00`, target],
            ['/show/1', target],
        ]);
        expect(root().querySelectorAll('a')).toHaveLength(1);
    });

    it('can be canceled by the page', async () => {
        await open({ createUrl: '/new', frame: 'booking' });
        const { dialog, frame } = addFrame();
        await answer(json({ events: [{ ...EVENT, url: '/show/1' }] }));
        const received = [];
        const cancel = (event) => { event.preventDefault(); received.push(event.detail); };
        root().addEventListener('creno:select', cancel);
        root().addEventListener('creno:event:click', cancel);
        create();
        root().querySelector('.creno-event').click();
        loaded(frame);

        expect(links).toEqual([]);
        expect(received).toEqual([
            { start: '2026-12-24T11:00:00', end: '2026-12-24T12:00:00', allDay: false },
            { event: { ...EVENT, url: '/show/1' } },
        ]);
        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it('sends the resource of the event that is moved', async () => {
        await open();
        const period = { start: '2026-12-25T09:00:00', end: '2026-12-25T10:00:00', allDay: false, resource: '7' };
        const save = application.getControllerForElementAndIdentifier(root(), NAME).save({ ...EVENT, moveUrl: '/move', resource: '3' }, period);
        await answer(new Response(null, { status: 204 }));
        await save;

        expect(Object.fromEntries(fetch.mock.calls[1][1].body)).toEqual({ start: period.start, end: period.end, resource: '7' });
    });

    it('opens the form with the resource of the slot', async () => {
        await open({ createUrl: '/new?resource=1' });
        const links = [];
        document.addEventListener('click', (event) => {
            event.preventDefault();
            links.push(new URL(event.target.href).search);
        }, { once: true });
        application.getControllerForElementAndIdentifier(root(), NAME).create({ start: '2026-12-25', end: '2026-12-26', allDay: true, resource: '7' });

        expect(links).toEqual(['?resource=7&start=2026-12-25&end=2026-12-26']);
    });

    it('keeps the hidden resources in the page, for the cache of Turbo', async () => {
        await open({ resources: [{ id: '1', title: 'Atlas' }, { id: '2', title: 'Cobalt' }] });
        root().querySelectorAll('.creno-filter input')[2].click();
        await settle();
        expect(root().getAttribute(`data-${NAME}-hidden-value`)).toBe('["2"]');

        const copy = root().cloneNode();
        document.body.replaceChildren(copy);
        await settle();
        expect([...root().querySelectorAll('.creno-filter input')].map(({ checked }) => checked)).toEqual([false, true, false]);
        expect(requests).toHaveLength(2);
    });

    it('can cancel a move: no request and no message', async () => {
        await open();
        const period = { start: '2026-12-25T09:00:00', end: '2026-12-25T10:00:00', allDay: false };
        const onChange = vi.fn((event) => event.preventDefault());
        root().addEventListener('creno:event:change', onChange);
        // The calendar puts the event back when it is rejected, see drag.test.js
        const save = application.getControllerForElementAndIdentifier(root(), NAME).save({ ...EVENT, moveUrl: '/move' }, period);

        await expect(save).rejects.toThrow('Canceled');
        expect(onChange.mock.calls[0][0].detail).toEqual({ event: { ...EVENT, moveUrl: '/move' }, ...period });
        expect(requests).toHaveLength(1);
        expect(alert()).toBeUndefined();
    });

    it('opens the dialog with the page, and closes it once the form is saved', async () => {
        await open({ createUrl: '/new', frame: 'booking' });
        const { dialog, frame, form } = addFrame();
        loaded(frame);
        expect(dialog.open).toBe(false); // asked by the application
        create();
        expect(dialog.open).toBe(false);
        loaded(frame);
        expect(dialog.open).toBe(true);

        submitted(form, { success: false });
        submitted(document.createElement('form'));
        expect(dialog.open).toBe(true);
        submitted(form);
        expect(dialog.open).toBe(false);
    });

    it('lets Bip animate its dialogs', async () => {
        await open({ createUrl: '/new', frame: 'booking' });
        const { dialog, frame, form } = addFrame('data-controller="imamx95--bip--dialog"');
        const opened = [];
        const onOpen = (event) => event.target.matches('[data-bip-open]') && opened.push(event.target.dataset.bipOpen);
        document.addEventListener('click', onOpen);
        dialog.addEventListener('cancel', (event) => { event.preventDefault(); opened.push('canceled'); });
        create();
        loaded(frame);
        dialog.open = true;
        submitted(form);
        document.removeEventListener('click', onOpen);

        expect(opened).toEqual(['modal', 'canceled']);
        expect(dialog.showModal).not.toHaveBeenCalled();
        expect(dialog.close).not.toHaveBeenCalled();
        expect(document.querySelector('[data-bip-open]')).toBeNull();
    });

    it('opens the whole page when the answer does not have the frame, unless the application does something else', async () => {
        await open({ createUrl: '/new', frame: 'booking' });
        const { frame } = addFrame();
        const visit = vi.fn();
        const missing = () => {
            const event = new CustomEvent('turbo:frame-missing', { bubbles: true, cancelable: true, detail: { response: 'login', visit } });
            frame.dispatchEvent(event);

            return event.defaultPrevented;
        };
        expect(missing()).toBe(false); // asked by the application
        create();
        expect(missing()).toBe(true);
        expect(visit.mock.calls).toEqual([['login']]);
        frame.addEventListener('turbo:frame-missing', (event) => event.preventDefault());
        create();
        missing();

        expect(visit).toHaveBeenCalledOnce();
    });

    it('opens the whole page when the answer to its form does not have the frame, like a login page', async () => {
        await open({ createUrl: '/new', frame: 'booking' });
        const { frame } = addFrame();
        const visit = vi.fn();
        create();
        loaded(frame);
        const event = new CustomEvent('turbo:frame-missing', { bubbles: true, cancelable: true, detail: { response: 'login', visit } });
        frame.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(visit.mock.calls).toEqual([['login']]);
    });
});

describe('style sheet of the theme', () => {
    /** A style sheet that is not loaded yet, as after a visit of Turbo. */
    async function openWithTheme() {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        Object.defineProperty(link, 'sheet', { value: null });
        document.body.replaceChildren(link, element());
        await settle();

        return link;
    }

    it.each(['load', 'error'])('draws the calendar once, after the event "%s"', async (name) => {
        const link = await openWithTheme();
        expect(root().childElementCount).toBe(0);
        expect(requests).toHaveLength(0);

        link.dispatchEvent(new Event(name));
        link.dispatchEvent(new Event(name));
        expect(title()).toBe('December 2026');
        expect(requests).toHaveLength(1);
    });

    it('draws nothing when the page has changed in the meantime', async () => {
        const link = await openWithTheme();
        const calendar = root();
        calendar.remove();
        await settle();

        link.dispatchEvent(new Event('load'));
        expect(calendar.childElementCount).toBe(0);
        expect(requests).toHaveLength(0);
    });
});
