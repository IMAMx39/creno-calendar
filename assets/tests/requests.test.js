import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveChange } from '../src/requests.js';

const PERIOD = { start: '2026-12-24T09:00:00', end: '2026-12-24T10:00:00' };
const answer = (body, status, type) => fetch.mockResolvedValue(new Response(body, { status, headers: type ? { 'Content-Type': type } : {} }));
const failure = () => saveChange('/move/1?a=b', PERIOD).then(() => null, ({ reason, sessionExpired }) => ({ reason, sessionExpired }));

beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
    vi.unstubAllGlobals();
    delete window.Turbo;
});

describe('saveChange', () => {
    it('sends the dates as a form, with the header expected by PHP', async () => {
        answer(null, 204);
        await saveChange('/move/1?a=b', PERIOD);
        const [url, { method, body, headers, keepalive }] = fetch.mock.calls[0];

        expect(url.pathname + url.search).toBe('/move/1?a=b');
        expect([method, keepalive]).toEqual(['POST', true]);
        expect(Object.fromEntries(body)).toEqual(PERIOD);
        expect(headers).toMatchObject({ Accept: 'application/json', 'X-Creno': '1' });
    });

    it('sends the resource of the event, if it has one', async () => {
        answer(null, 204);
        await saveChange('/move', { ...PERIOD, resource: '7' });

        expect(Object.fromEntries(fetch.mock.calls[0][1].body)).toEqual({ ...PERIOD, resource: '7' });
    });

    it.each([
        ['204', null, 204, undefined],
        ['empty page', '', 200, 'text/html; charset=UTF-8'],
        ['JSON', '{}', 200, 'application/json'],
    ])('succeeds: %s', async (_, body, status, type) => {
        answer(body, status, type);

        expect(await failure()).toBeNull();
    });

    it.each([
        ['refusal', '{"message":"Taken"}', 422, 'application/json', { reason: 'Taken', sessionExpired: false }],
        ['refusal without message', '{}', 422, 'application/json', { reason: undefined, sessionExpired: false }],
        ['refusal without JSON', '<p>No</p>', 422, 'text/html', { reason: undefined, sessionExpired: false }],
        ['401', '', 401, 'text/html', { reason: undefined, sessionExpired: true }],
        ['403', '', 403, 'text/html', { reason: undefined, sessionExpired: false }],
        ['500', '', 500, 'text/html', { reason: undefined, sessionExpired: false }],
        ['page', '<html></html>', 200, 'text/html', { reason: undefined, sessionExpired: true }],
    ])('fails: %s', async (_, body, status, type, expected) => {
        answer(body, status, type);

        expect(await failure()).toEqual(expected);
    });

    it.each([[200, null], [422, { reason: null, sessionExpired: false }]])('executes a Turbo Stream: %i', async (status, expected) => {
        window.Turbo = { renderStreamMessage: vi.fn() };
        answer('<turbo-stream></turbo-stream>', status, 'text/vnd.turbo-stream.html; charset=UTF-8');

        expect(await failure()).toEqual(expected);
        expect(window.Turbo.renderStreamMessage).toHaveBeenCalledExactlyOnceWith('<turbo-stream></turbo-stream>');
        expect(fetch.mock.calls[0][1].headers.Accept).toContain('turbo-stream');
    });
});
