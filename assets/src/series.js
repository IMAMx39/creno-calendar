import { button, h } from './dom.js';

/**
 * Asks whether a move is only for one occurrence of a recurring event, or for the whole series.
 */
export class SeriesDialog {
    /**
     * @param {HTMLElement} root where the dialog is added: it needs the styles of the calendar
     * @param {import('./labels.js').Labels} labels
     */
    constructor(root, labels) {
        this.root = root;
        this.labels = labels;
        /** @type {HTMLDialogElement|null} */
        this.element = null;
    }

    /**
     * @param {string} title title of the event
     * @param {string} place its new dates
     * @param {boolean} canChangeSeries
     * @returns {Promise<'one'|'series'|null>} null when the user gives up
     */
    ask(title, place, canChangeSeries) {
        const { labels } = this;

        return new Promise((resolve) => {
            /** @type {'one'|'series'|null} */
            let answer = null;
            /** @param {'one'|'series'|null} choice */
            const choose = (choice) => () => {
                answer = choice;
                this.close();
            };
            const dialog = /** @type {HTMLDialogElement} */ (h(
                'dialog',
                { class: 'creno-dialog', 'aria-label': labels.seriesTitle },
                h('h2', { class: 'creno-dialog__title', text: labels.seriesTitle }),
                h('p', {}, h('strong', { text: title }), h('span', { text: place })),
                ...(canChangeSeries ? [] : [h('p', { class: 'creno-dialog__note', text: labels.seriesSameDay })]),
                h(
                    'div',
                    { class: 'creno-dialog__actions' },
                    button({ class: 'creno-button creno-button--primary', text: labels.seriesOne }, choose('one')),
                    ...(canChangeSeries ? [button({ class: 'creno-button', text: labels.seriesAll }, choose('series'))] : []),
                    button({ class: 'creno-button', text: labels.cancel }, choose(null)),
                ),
            ));
            // Also after Escape, which the browser handles
            dialog.addEventListener('close', () => {
                dialog.remove();
                this.element = null;
                resolve(answer);
            });
            // Not for the dialog of the application that may contain the calendar
            dialog.addEventListener('keydown', (event) => event.stopPropagation());
            this.element = dialog;
            this.root.append(dialog);
            dialog.showModal();
        });
    }

    close() {
        this.element?.close();
    }
}
