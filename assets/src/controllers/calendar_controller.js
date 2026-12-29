import { Controller } from '@hotwired/stimulus';
import { Calendar } from '../calendar.js';
import { formatDate } from '../dates.js';
import { FrameDialog } from '../frame.js';
import { LiveUpdates } from '../live.js';
import { loadEvents, saveChange, withPeriod } from '../requests.js';

/** Longest time in milliseconds to wait for the style sheet of the theme. */
const THEME_TIMEOUT = 3000;

/**
 * Set by {{ creno_calendar() }}: draws the calendar, loads its events, saves their moves and opens the pages of the
 * application.
 *
 * The page can listen to these events, and cancel them with preventDefault() to do something else:
 * - creno:select, with { start, end, allDay, resource }: a slot was chosen
 * - creno:event:click, with { event }
 * - creno:event:change, with { event, start, end, allDay, resource, occurrence }: when it is canceled, the event goes back to
 *   its place. occurrence: day of the only occurrence to change; without it, the dates are the ones of the whole series
 *
 * The view, the date and the hidden resources are kept in the attributes of the element. Turbo copies them in its cache:
 * the "back" button of the browser finds the same week again.
 */
export default class extends Controller {
    static values = { options: Object, view: String, date: String, hidden: Array };

    connect() {
        this.connection = new AbortController();
        const { signal } = this.connection;
        // Unlike the browser, Turbo shows the page before this style sheet is loaded: the default look would be seen first, and
        // the calendar would open at another hour, because the theme can change the height of the hours
        const theme = this.element.previousElementSibling;
        if (theme instanceof HTMLLinkElement && theme.rel === 'stylesheet' && theme.sheet === null) {
            const ready = () => {
                clearTimeout(this.themeTimer);
                if (!signal.aborted && !this.calendar) {
                    this.open(signal);
                }
            };
            theme.addEventListener('load', ready, { signal });
            theme.addEventListener('error', ready, { signal });
            this.themeTimer = setTimeout(ready, THEME_TIMEOUT);
        } else {
            this.open(signal);
        }
    }

    /** @param {AbortSignal} signal */
    open(signal) {
        window.addEventListener('creno:refresh', () => this.load(), { signal });
        document.addEventListener('turbo:submit-end', (event) => this.afterSubmit(event), { signal });
        this.element.addEventListener('turbo:before-morph-element', (event) => this.beforeMorph(event), { signal });
        document.addEventListener('turbo:frame-load', ({ target }) => this.frame.loaded(target), { signal });
        document.addEventListener('turbo:frame-missing', (event) => this.frame.missing(event), { signal });
        this.start();
    }

    /** Leaves an empty element: Turbo may put it in its cache. */
    disconnect() {
        clearTimeout(this.themeTimer);
        this.connection.abort();
        this.stop();
    }

    optionsValueChanged() {
        // First call before connect()
        if (this.calendar) {
            this.stop();
            this.start();
        }
    }

    start() {
        const options = this.optionsValue;
        // By default, a link opens in the Turbo Frame that contains it
        const frame = options.frame ?? '_top';
        this.frame = new FrameDialog(frame);
        this.calendar = new Calendar(this.element, {
            ...options,
            frame,
            view: options.views.includes(this.viewValue) ? this.viewValue : options.view,
            date: this.dateValue || undefined,
            hiddenResources: this.hiddenValue,
            onNavigate: ({ view, time }) => {
                this.viewValue = view;
                this.dateValue = formatDate(time);
                this.load();
            },
            onFilter: (hidden) => {
                this.hiddenValue = hidden;
            },
            onRetry: () => this.load(),
            onChange: (event, period) => this.save(event, period),
            onEventClick: (event, click) => this.openEvent(event, click),
            onSelect: options.createUrl ? (period) => this.create(period) : undefined,
        });
        // Turbo shows the page in cache while it loads the real one, which loads the events
        if (!document.documentElement.hasAttribute('data-turbo-preview')) {
            this.load();
            this.live = options.refreshUrl ? new LiveUpdates(options.refreshUrl, () => this.refresh()) : null;
        }
    }

    stop() {
        this.live?.close();
        this.live = null;
        this.request?.abort();
        this.request = null;
        this.calendar?.destroy();
        this.calendar = null;
    }

    /**
     * Someone else has changed something. A request in progress is not aborted: with many changes and a slow server, no
     * answer would ever be shown.
     */
    refresh() {
        if (this.request) {
            this.outdated = true;
        } else {
            this.load();
        }
    }

    /** Loads the events of the period shown. Only the last request counts. */
    async load() {
        const { calendar } = this;
        this.request?.abort();
        if (!calendar) {
            return;
        }
        const request = new AbortController();
        this.request = request;
        this.outdated = false;

        calendar.setLoading(true);
        calendar.hideError('retry');
        try {
            const events = await loadEvents(this.optionsValue.eventsUrl, calendar.range, request.signal);
            if (!request.signal.aborted) {
                calendar.setEvents(events);
            }
        } catch (error) {
            if (!request.signal.aborted) {
                console.error('Creno:', error);
                calendar.showError(calendar.labels[error.sessionExpired ? 'sessionExpired' : 'loadError'], 'retry');
            }
        }
        if (!request.signal.aborted) {
            calendar.setLoading(false);
            this.request = null;
            if (this.outdated) {
                this.load();
            }
        }
    }

    /**
     * Saves the new dates of an event. When it fails, tells why and lets the calendar put the event back.
     */
    async save(event, period) {
        const { calendar } = this;
        if (this.emit('event:change', { event, ...period })) {
            throw new Error('Canceled by the page');
        }
        try {
            await saveChange(event.moveUrl, period);
        } catch (error) {
            if (error.reason === undefined) {
                // Not a refusal of the application
                console.error('Creno:', error);
            }
            if (error.reason !== null) {
                this.showError(error.reason ?? calendar.labels[error.sessionExpired ? 'sessionExpired' : 'saveError'], calendar);
            }
            throw error;
        }
        // The application may have saved something else than what is displayed
        this.load();
    }

    /** The link of the event does the rest. */
    openEvent(event, click) {
        if (this.emit('event:click', { event })) {
            click.preventDefault();
        } else if (event.url) {
            this.frame.expect();
        }
    }

    /** Opens the form of the application for the chosen slot. */
    create(period) {
        if (this.emit('select', period)) {
            return;
        }
        // A link and not Turbo.visit(): it also works without Turbo
        const link = document.createElement('a');
        link.href = withPeriod(this.optionsValue.createUrl, period).href;
        link.dataset.turboFrame = this.frame.id;
        link.hidden = true;
        this.element.append(link);
        this.frame.expect();
        link.click();
        link.remove();
    }

    /** @returns {boolean} whether the page has canceled the event */
    emit(name, detail) {
        return this.dispatch(name, { prefix: 'creno', detail }).defaultPrevented;
    }

    /** Bip is optional: without it, the message is shown above the days. */
    showError(message, calendar) {
        if (document.querySelector('[data-controller~="imamx95--bip--toaster"]')) {
            window.dispatchEvent(new CustomEvent('bip:toast', { detail: { type: 'error', title: message, id: 'creno-change' } }));
        } else {
            calendar.showError(message, 'close');
        }
    }

    /** A form that changes data may have changed the events, but not a search form. */
    afterSubmit({ detail }) {
        if (detail.success && !detail.formSubmission?.isSafe) {
            this.frame.submitted(detail.formSubmission?.formElement);
            this.load();
        }
    }

    /**
     * Turbo updates the page without replacing it: the empty element sent by the server must not erase the calendar.
     */
    beforeMorph(event) {
        if (event.target !== this.element) {
            return;
        }
        const { newElement } = event.detail;
        if (!newElement.matches(`[data-controller~="${this.identifier}"]`)) {
            // Another part of the page takes this place: it must not receive what the calendar has drawn
            this.stop();
            return;
        }

        event.preventDefault();
        const attribute = `data-${this.identifier}-options-value`;
        const options = newElement.getAttribute(attribute);
        if (options !== this.element.getAttribute(attribute)) {
            this.element.setAttribute('aria-label', newElement.getAttribute('aria-label') ?? '');
            this.element.setAttribute(attribute, options); // then optionsValueChanged()
        } else {
            this.load();
        }
    }
}
