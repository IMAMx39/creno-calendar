import { formatDateTime } from './dates.js';

/** The server did not do what was asked. The message is for developers. */
export class RequestError extends Error {
    /**
     * @param {string} message
     * @param {{ sessionExpired?: boolean, reason?: string|null }} [details] sessionExpired: the user must log in again;
     *     reason: explanation of the application for the user, or null if it has already given one
     */
    constructor(message, { sessionExpired = false, reason } = {}) {
        super(message);
        this.name = 'RequestError';
        this.sessionExpired = sessionExpired;
        this.reason = reason;
    }
}

/**
 * Adds a period to a URL, which keeps its other parameters. In PHP, it is the CalendarRange argument.
 *
 * @param {string} url
 * @param {{ start: string, end: string, resource?: string }} period
 * @returns {URL}
 */
export function withPeriod(url, { start, end, resource }) {
    const address = new URL(url, document.baseURI);
    address.searchParams.set('start', start);
    address.searchParams.set('end', end);
    if (resource !== undefined) {
        address.searchParams.set('resource', resource);
    }

    return address;
}

/**
 * Loads the events of a period.
 *
 * @param {string} url
 * @param {{ start: import('./dates.js').WallTime, end: import('./dates.js').WallTime }} range
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('./calendar.js').EventData[]>}
 */
export async function loadEvents(url, range, signal) {
    // With the time: PHP does not convert a date alone, and would miss what happens around midnight in another time zone
    const address = withPeriod(url, { start: formatDateTime(range.start), end: formatDateTime(range.end) });
    const response = await fetch(address, {
        signal,
        // X-Requested-With: without it, Symfony would come back to this address after the login
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
    checkStatus(response, address);
    if (!isType(response, 'json')) {
        // Most often the login page, after a redirection
        throw new RequestError(`${address.pathname}: JSON expected`, { sessionExpired: true });
    }

    const events = (await response.json())?.events;
    if (!Array.isArray(events)) {
        throw new RequestError(`${address.pathname}: no "events" list, use calendarEvents() in the controller`);
    }

    return events;
}

/**
 * Saves the new dates of an event, and its resource. With an occurrence, only this day of a series changes. Succeeds only if the application accepts them.
 *
 * @param {string} url
 * @param {{ start: string, end: string, resource?: string, occurrence?: string }} change
 */
export async function saveChange(url, { start, end, resource, occurrence }) {
    const address = new URL(url, document.baseURI);
    const streams = Boolean(window.Turbo?.renderStreamMessage);
    const response = await fetch(address, {
        method: 'POST',
        body: new URLSearchParams({
            start,
            end,
            ...(resource === undefined ? {} : { resource }),
            ...(occurrence === undefined ? {} : { occurrence }),
        }),
        // The user may leave the page just after the move
        keepalive: true,
        headers: {
            Accept: `${streams ? 'text/vnd.turbo-stream.html, ' : ''}application/json`,
            'X-Requested-With': 'XMLHttpRequest',
            // Another site cannot send this header, see EventChangeResolver
            'X-Creno': '1',
        },
    });

    if (streams && isType(response, 'turbo-stream')) {
        window.Turbo.renderStreamMessage(await response.text());
        if (!response.ok) {
            throw new RequestError(`${address.pathname}: ${response.status}`, { reason: null });
        }
        return;
    }
    if (response.status === 422) {
        const message = isType(response, 'json') ? (await response.json())?.message : undefined;
        throw new RequestError(`${address.pathname}: change refused`, { reason: typeof message === 'string' && message !== '' ? message : undefined });
    }
    checkStatus(response, address);
    if (isType(response, 'html') && (await response.text()).trim() !== '') {
        throw new RequestError(
            `${address.pathname}: a page was received. Either the session has expired, or the controller redirects: it must return $this->acceptChange()`,
            { sessionExpired: true },
        );
    }
}

/**
 * @param {Response} response
 * @param {URL} address
 */
function checkStatus(response, address) {
    if (!response.ok) {
        throw new RequestError(`${address.pathname}: ${response.status}`, { sessionExpired: response.status === 401 });
    }
}

/**
 * @param {Response} response
 * @param {string} type
 */
function isType(response, type) {
    return response.headers.get('Content-Type')?.includes(type) ?? false;
}
