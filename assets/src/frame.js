/**
 * Turbo Frame where the pages of the application are opened. When it is in a <dialog>, the dialog opens with the page
 * and closes once its form is saved. Nothing here is needed without Turbo.
 */
export class FrameDialog {
    /** Whether the calendar has asked for a page: the other links to this frame belong to the application. */
    #expected = false;

    /** Whether the frame has a page asked by the calendar, whose form may be answered by another page. */
    #filled = false;

    /** @param {string} id id of the frame, or "_top" for the whole page */
    constructor(id) {
        this.id = id;
    }

    get #element() {
        return document.getElementById(this.id);
    }

    get #dialog() {
        return this.#element?.closest('dialog') ?? null;
    }

    /** To call before a link to the frame is followed. */
    expect() {
        this.#expected = true;
    }

    /**
     * The dialog opens only now: it is never empty.
     *
     * @param {EventTarget|null} frame
     */
    loaded(frame) {
        if (!this.#expected || frame !== this.#element) {
            return;
        }
        this.#expected = false;
        this.#filled = true;
        const dialog = this.#dialog;
        if (dialog === null || dialog.open) {
            return;
        }
        if (isBip(dialog)) {
            openBip(dialog);
        } else {
            dialog.showModal();
        }
    }

    /**
     * The page received does not have this frame, most often the login page: it takes the whole page.
     *
     * @param {CustomEvent} event
     */
    missing(event) {
        if (!(this.#expected || this.#filled) || event.target !== this.#element) {
            return;
        }
        this.#expected = false;
        this.#filled = false;
        if (!event.defaultPrevented) {
            event.preventDefault();
            event.detail.visit(event.detail.response);
        }
    }

    /**
     * A form has saved something.
     *
     * @param {HTMLFormElement|undefined} form
     */
    submitted(form) {
        const dialog = this.#dialog;
        if (!dialog?.open || !dialog.contains(form ?? null)) {
            return;
        }
        if (isBip(dialog)) {
            // Like Escape: Bip animates the closing
            dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        } else {
            dialog.close();
        }
    }
}

/** @param {HTMLDialogElement} dialog */
function isBip(dialog) {
    return dialog.matches('[data-controller~="imamx95--bip--dialog"]');
}

/**
 * Bip opens its dialogs with a button. This one is in the middle of the screen, where the animation starts.
 *
 * @param {HTMLDialogElement} dialog
 */
function openBip(dialog) {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.dataset.bipOpen = dialog.id;
    trigger.style.cssText = 'position: fixed; top: 50%; left: 50%; width: 0; height: 0; padding: 0; border: 0';
    document.body.append(trigger);
    trigger.click();
    trigger.remove();
}
