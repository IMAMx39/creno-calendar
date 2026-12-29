import { beforeEach } from 'vitest';

beforeEach(() => {
    // The tests of pure functions run without a DOM
    globalThis.document?.body.replaceChildren();
    if (globalThis.HTMLDialogElement) {
        // Missing in jsdom
        HTMLDialogElement.prototype.showModal = function () { this.open = true; };
        HTMLDialogElement.prototype.close = function () {
            this.open = false;
            this.dispatchEvent(new Event('close'));
        };
    }
});
