/** @type {Record<string, { x: number, y: number }>} */
const ARROWS = {
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
};

/**
 * Alt + arrows, until Alt is released. Knows nothing about the calendar.
 */
export class KeyGesture {
    /** @type {AbortController|null} listeners of the current gesture */
    #listeners = null;

    /**
     * @param {HTMLElement} element
     * @param {object} hooks
     * @param {(target: Element) => 'start'|'wait'|null} hooks.grab called by the first arrow; null when there is nothing to
     *     move here: Alt + left goes back to the previous page, as usual. "wait": not now, but do not leave the page
     * @param {(step: { x: number, y: number, resize: boolean }) => void} hooks.step
     * @param {(dropped: boolean) => void} hooks.end dropped: false when the gesture is canceled
     */
    constructor(element, hooks) {
        this.element = element;
        this.hooks = hooks;
        element.addEventListener('keydown', (event) => this.#press(event));
    }

    /** @param {KeyboardEvent} event */
    #press(event) {
        const arrow = ARROWS[event.key];
        if (arrow === undefined || !event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        if (this.#listeners === null) {
            const answer = this.hooks.grab(/** @type {Element} */ (event.target));
            if (answer === null) {
                return;
            }
            if (answer === 'start') {
                this.#listen();
            }
        }
        event.preventDefault();
        if (this.#listeners !== null) {
            this.hooks.step({ ...arrow, resize: event.shiftKey });
        }
    }

    #listen() {
        this.#listeners = new AbortController();
        const { signal } = this.#listeners;
        window.addEventListener('keyup', (event) => {
            if (event.key === 'Alt') {
                // Otherwise, some browsers open their menu
                event.preventDefault();
                this.#release(true);
            }
        }, { signal, capture: true });
        window.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                // Not for the dialog that may contain the calendar
                event.preventDefault();
                event.stopPropagation();
                this.cancel();
            }
        }, { signal, capture: true });
        // Alt + Tab: the release of Alt goes to another window
        window.addEventListener('blur', () => this.cancel(), { signal });
        this.element.addEventListener('focusout', () => this.cancel(), { signal });
    }

    cancel() {
        this.#release(false);
    }

    /** @param {boolean} dropped */
    #release(dropped) {
        if (this.#listeners !== null) {
            this.#listeners.abort();
            this.#listeners = null;
            this.hooks.end(dropped);
        }
    }
}
