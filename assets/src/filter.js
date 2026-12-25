import { button, colorDot, h, icon } from './dom.js';

/**
 * Button of the toolbar with a check box for each resource. Knows nothing about the calendar.
 */
export class ResourceFilter {
    /** @type {AbortController|null} listeners of the open list */
    #listeners = null;
    /** @type {Map<string, HTMLInputElement>} */
    #boxes = new Map();
    /** @type {HTMLInputElement} */
    #all;

    /**
     * @param {import('./calendar.js').ResourceData[]} resources
     * @param {Set<string>} hidden ids of the hidden resources: this object changes it
     * @param {import('./labels.js').Labels} labels
     * @param {() => void} onChange
     */
    constructor(resources, hidden, labels, onChange) {
        this.resources = resources;
        this.hidden = hidden;
        this.onChange = onChange;
        this.count = h('span', { class: 'creno-filter__count' });
        this.button = button(
            { class: 'creno-button creno-filter__button', 'aria-expanded': 'false', title: labels.resources },
            () => (this.#listeners === null ? this.#open() : this.close()),
            icon('M2.5 4h11M4.5 8h7M6.5 12h3'),
            h('span', { class: 'creno-filter__label', text: labels.resources }),
            this.count,
        );
        this.#all = this.#createBox((checked) => {
            for (const { id } of checked ? [] : resources) {
                hidden.add(id);
            }
            if (checked) {
                hidden.clear();
            }
        });
        this.list = h(
            'div',
            { class: 'creno-filter__list', role: 'group', 'aria-label': labels.resources, hidden: '' },
            h('label', { class: 'creno-filter__item creno-filter__item--all' }, this.#all, h('span', { text: labels.allResources })),
            ...resources.map(({ id, title, color }) => {
                const box = this.#createBox((checked) => (checked ? hidden.delete(id) : hidden.add(id)));
                this.#boxes.set(id, box);

                return h('label', { class: 'creno-filter__item' }, box, colorDot(color), h('span', { text: title }));
            }),
        );
        this.element = h('div', { class: 'creno-filter' }, this.button, this.list);
        this.#update();
    }

    /** @param {(checked: boolean) => void} change */
    #createBox(change) {
        const box = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox' }));
        box.addEventListener('change', () => {
            change(box.checked);
            this.#update();
            this.onChange();
        });

        return box;
    }

    #update() {
        for (const [id, box] of this.#boxes) {
            box.checked = !this.hidden.has(id);
        }
        const { size } = this.hidden;
        this.#all.checked = size === 0;
        this.#all.indeterminate = size > 0 && size < this.resources.length;
        this.count.textContent = size === 0 ? '' : `${this.resources.length - size}/${this.resources.length}`;
    }

    #open() {
        this.#listeners = new AbortController();
        const { signal } = this.#listeners;
        this.list.hidden = false;
        this.button.setAttribute('aria-expanded', 'true');
        document.addEventListener('pointerdown', (event) => {
            if (!this.element.contains(/** @type {Node} */ (event.target))) {
                this.close();
            }
        }, { signal });
        this.element.addEventListener('focusout', ({ relatedTarget }) => {
            // Null when the focus goes to nothing, for example with a click on the list itself
            if (relatedTarget !== null && !this.element.contains(/** @type {Node} */ (relatedTarget))) {
                this.close();
            }
        }, { signal });
        this.element.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                // Not for the dialog that may contain the calendar
                event.preventDefault();
                event.stopPropagation();
                this.close();
                this.button.focus();
            }
        }, { signal });
    }

    close() {
        this.#listeners?.abort();
        this.#listeners = null;
        this.list.hidden = true;
        this.button.setAttribute('aria-expanded', 'false');
    }
}
