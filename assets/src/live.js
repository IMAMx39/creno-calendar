/** Time in milliseconds to wait after a signal: several changes made together load the events once. */
const DELAY = 300;
/** Time in milliseconds before a new attempt, when the browser has given up. */
const RETRY = 30_000;

/**
 * Listens to a Mercure hub, or to any server that sends "server-sent events". Knows nothing about the calendar.
 *
 * The content of the messages is ignored: they only tell that something has changed. The events still come from the
 * controller of the application, which knows what each user may see.
 */
export class LiveUpdates {
    /** @type {EventSource|null} */
    #source = null;
    /** Whether signals may have been missed. */
    #interrupted = false;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    #delay;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    #retry;

    /**
     * @param {string} url
     * @param {() => void} onChange
     */
    constructor(url, onChange) {
        this.url = url;
        this.onChange = onChange;
        this.#connect();
    }

    #connect() {
        // With the cookie of Mercure, for private updates
        const source = new EventSource(this.url, { withCredentials: true });
        this.#source = source;
        source.addEventListener('message', () => this.#signal());
        source.addEventListener('open', () => {
            if (this.#interrupted) {
                this.#interrupted = false;
                this.#signal();
            }
        });
        source.addEventListener('error', () => {
            // The browser tries again by itself after a cut, but not after an HTTP error, for example when the hub restarts
            if (source.readyState === EventSource.CLOSED) {
                if (!this.#interrupted) {
                    console.warn(`Creno: no real-time updates from ${this.url}, new attempt every ${RETRY / 1000} seconds`);
                }
                this.#retry = setTimeout(() => this.#connect(), RETRY);
            }
            this.#interrupted = true;
        });
    }

    #signal() {
        // The first signal starts the delay and the next ones do not extend it: many changes in a row are still shown
        this.#delay ??= setTimeout(() => {
            this.#delay = undefined;
            this.onChange();
        }, DELAY);
    }

    close() {
        this.#source?.close();
        clearTimeout(this.#delay);
        clearTimeout(this.#retry);
    }
}
