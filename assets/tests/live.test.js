import { Application } from '@hotwired/stimulus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarController from '../src/controllers/calendar_controller.js';
import { LiveUpdates } from '../src/live.js';

/** Connections opened, jsdom does not have EventSource. */
let sources;

class FakeEventSource extends EventTarget {
    static CLOSED = 2;

    constructor(url, options) {
        super();
        Object.assign(this, { url, options, readyState: 1 });
        sources.push(this);
    }

    send(type, readyState = 1) {
        this.readyState = readyState;
        this.dispatchEvent(new Event(type));
    }

    close() {
        this.readyState = 2;
    }
}

beforeEach(() => {
    sources = [];
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('LiveUpdates', () => {
    let live;
    let onChange;

    beforeEach(() => {
        onChange = vi.fn();
        live = new LiveUpdates('/hub?topic=planning', onChange);
        sources[0].send('open');
    });

    afterEach(() => live.close());

    it('listens with the cookies, and says nothing without a change', () => {
        vi.advanceTimersByTime(60_000);

        expect(sources.map(({ url, options }) => [url, options])).toEqual([['/hub?topic=planning', { withCredentials: true }]]);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('groups the changes made together, without waiting for the last one', () => {
        for (let i = 0; i < 10; ++i) {
            sources[0].send('message');
            vi.advanceTimersByTime(100);
        }

        expect(onChange).toHaveBeenCalledTimes(3);
        vi.advanceTimersByTime(1000);
        expect(onChange).toHaveBeenCalledTimes(4);
    });

    it('catches up after a cut, when the browser connects again', () => {
        sources[0].send('error', 0);
        vi.advanceTimersByTime(60_000);
        expect(sources).toHaveLength(1);
        expect(onChange).not.toHaveBeenCalled();
        sources[0].send('open');
        vi.advanceTimersByTime(300);

        expect(onChange).toHaveBeenCalledOnce();
        expect(console.warn).not.toHaveBeenCalled();
    });

    it('tries again when the browser has given up, and warns once', () => {
        sources[0].send('error', 2);
        vi.advanceTimersByTime(30_000);
        sources[1].send('error', 2);
        vi.advanceTimersByTime(30_000);
        sources[2].send('open');
        vi.advanceTimersByTime(300);

        expect(sources).toHaveLength(3);
        expect(console.warn).toHaveBeenCalledOnce();
        expect(onChange).toHaveBeenCalledOnce();
    });

    it('does nothing more once closed', () => {
        sources[0].send('message');
        live.close();
        vi.advanceTimersByTime(300);
        expect(sources[0].readyState).toBe(2);
        expect(onChange).not.toHaveBeenCalled();

        live = new LiveUpdates('/hub', onChange);
        sources[1].send('error', 2);
        live.close();
        vi.advanceTimersByTime(60_000);
        expect(sources).toHaveLength(2);
    });
});

describe('controller', () => {
    const NAME = 'imamx95--creno-calendar--calendar';
    const OPTIONS = { eventsUrl: '/events', refreshUrl: '/hub', views: ['month'], view: 'month', firstDay: 1, weekends: true, scrollTime: '08:00', timezone: 'Europe/Paris', locale: 'en', labels: {} };
    let application;
    /** Answers of the server, to call. */
    let answers;

    const settle = () => vi.advanceTimersByTimeAsync(0);
    const answer = async (index) => {
        answers[index](new Response('{"events":[]}', { headers: { 'Content-Type': 'application/json' } }));
        await settle();
    };
    const signal = async () => {
        sources.at(-1).send('message');
        await vi.advanceTimersByTimeAsync(300);
    };

    async function open(options) {
        const div = document.createElement('div');
        div.setAttribute('data-controller', NAME);
        div.setAttribute(`data-${NAME}-options-value`, JSON.stringify({ ...OPTIONS, ...options }));
        document.body.replaceChildren(div);
        await settle();

        return div;
    }

    beforeEach(() => {
        answers = [];
        vi.stubGlobal('fetch', vi.fn((url, { signal: aborted }) => new Promise((resolve, reject) => {
            answers.push(resolve);
            aborted?.addEventListener('abort', () => reject(aborted.reason));
        })));
        application = Application.start();
        application.register(NAME, CalendarController);
    });

    afterEach(async () => {
        document.body.replaceChildren();
        await settle();
        application.stop();
        document.documentElement.removeAttribute('data-turbo-preview');
    });

    it('loads the events again after a signal', async () => {
        await open();
        await answer(0);
        await signal();

        expect(answers).toHaveLength(2);
    });

    it('lets a slow request finish, then loads once more', async () => {
        await open();
        await signal();
        await signal();
        expect(answers).toHaveLength(1);
        expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
        await answer(0);
        expect(answers).toHaveLength(2);
        await answer(1);

        expect(answers).toHaveLength(2);
    });

    it('listens only with refresh_url, and not for a preview of Turbo', async () => {
        await open({ refreshUrl: null });
        document.documentElement.setAttribute('data-turbo-preview', '');
        await open();

        expect(sources).toHaveLength(0);
    });

    it('closes the connection with the page', async () => {
        const div = await open();
        div.remove();
        await settle();

        expect(sources.map(({ readyState }) => readyState)).toEqual([2]);
    });

    it('listens to the new address after a morphing', async () => {
        const div = await open();
        div.setAttribute(`data-${NAME}-options-value`, JSON.stringify({ ...OPTIONS, refreshUrl: '/other' }));
        await settle();

        expect(sources.map(({ url, readyState }) => [url, readyState])).toEqual([['/hub', 2], ['/other', 1]]);
    });
});
