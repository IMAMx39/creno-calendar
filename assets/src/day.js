import { button, h, icon } from './dom.js';

/** Space in pixels between the window and the edges of the screen. */
const MARGIN = 8;

/**
 * @typedef {object} Day
 * @property {string} name full date
 * @property {() => Element|undefined} cell where the day is now: each display draws it again
 * @property {() => HTMLElement[]} events
 * @property {(() => void)|null} onOpen shows the day in the day view; null when this view is not offered
 * @property {() => void} onClose
 */

/**
 * All the events of a day of the month view, in a small window over this day. Modal: a click beside it only closes it.
 */
export class DayDialog {
    /** @type {HTMLDialogElement|null} */
    #element = null;
    /** @type {HTMLElement} */
    #list = h('div', { class: 'creno-list__events' });
    /** @type {Day|null} */
    #day = null;
    /** @type {AbortController|null} */
    #listeners = null;

    /**
     * @param {HTMLElement} root where the window is added: it needs the styles of the calendar
     * @param {import('./labels.js').Labels} labels
     */
    constructor(root, labels) {
        this.root = root;
        this.labels = labels;
    }

    /** @param {Day} day */
    open(day) {
        const { labels } = this;
        this.#element?.remove();
        this.#listeners?.abort();
        this.#day = day;
        this.#listeners = new AbortController();
        const { signal } = this.#listeners;

        const dialog = /** @type {HTMLDialogElement} */ (h(
            'dialog',
            { class: 'creno-dialog creno-dialog--day', 'aria-label': day.name },
            h(
                'div',
                { class: 'creno-dialog__head' },
                // The keyboard starts here, and not on the button that closes
                h('h2', { class: 'creno-dialog__title', tabindex: -1, autofocus: '', text: day.name }),
                button({ class: 'creno-button creno-button--icon', 'aria-label': labels.close, title: labels.close }, () => this.close(), icon('M4 4l8 8M12 4l-8 8')),
            ),
            h('div', { class: 'creno-list' }, this.#list),
            ...(day.onOpen === null ? [] : [button({ class: 'creno-button', text: labels.showDay }, () => {
                this.close();
                day.onOpen?.();
            })]),
        ));
        // Also after Escape, which the browser handles. A link of the window is followed before it is removed
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (this.#element === dialog) {
                this.#element = null;
                this.#listeners?.abort();
                day.onClose();
            }
        });
        dialog.addEventListener('click', (event) => {
            const { left, right, top, bottom } = dialog.getBoundingClientRect();
            if (event.target === dialog && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)) {
                this.close();
            }
        });
        // Not for the dialog of the application that may contain the calendar
        dialog.addEventListener('keydown', (event) => event.stopPropagation());
        window.addEventListener('resize', () => this.#place(), { signal });
        window.addEventListener('scroll', () => this.#place(), { signal, capture: true, passive: true });

        this.#element = dialog;
        this.#list.replaceChildren(...day.events());
        this.root.append(dialog);
        dialog.showModal();
        this.#place();
    }

    /** The events were loaded again. */
    refresh() {
        if (!this.#element?.open || this.#day === null) {
            return;
        }
        const focused = /** @type {HTMLElement|null} */ (document.activeElement);
        const key = this.#list.contains(focused) ? focused?.dataset.crenoKey : undefined;
        const events = this.#day.events();
        if (events.length === 0) {
            this.close();

            return;
        }
        this.#list.replaceChildren(...events);
        if (key !== undefined) {
            const title = /** @type {HTMLElement} */ (this.#element.querySelector('.creno-dialog__title'));
            (events.find(({ dataset }) => dataset.crenoKey === key) ?? title).focus({ preventScroll: true });
        }
        this.#place();
    }

    close() {
        if (this.#element?.open) {
            this.#element.close();
        }
    }

    /** Over the day, and always whole on the screen. The styles put it at the bottom of a phone. */
    #place() {
        const cell = this.#day?.cell()?.getBoundingClientRect();
        if (!cell || !this.#element) {
            return;
        }
        const { offsetWidth, offsetHeight, style } = this.#element;
        const { clientWidth, clientHeight } = document.documentElement;
        /** @param {number} position @param {number} max */
        const inside = (position, max) => `${Math.round(Math.max(MARGIN, Math.min(position, max - MARGIN)))}px`;
        style.setProperty('--creno-left', inside(cell.left + (cell.width - offsetWidth) / 2, clientWidth - offsetWidth));
        style.setProperty('--creno-top', inside(cell.top, clientHeight - offsetHeight));
    }
}
