/** Distance in pixels before a click becomes a drag. A finger is less precise. */
const THRESHOLD = 4;
const TOUCH_THRESHOLD = 10;
/** Time in milliseconds before a finger that stays in place drags instead of scrolling. */
const LONG_PRESS = 500;

/**
 * Follows the pointer from the press to the release. Knows nothing about the calendar.
 *
 * Pointer events and not the drag and drop of HTML, which cannot follow a grid. The mouse and the pen drag right away. A
 * finger must stay in place first, otherwise it scrolls the page.
 *
 * @template T
 */
export class DragGesture {
    /** @type {{ context: T, x: number, y: number, touch: boolean, started: boolean, moved: boolean }|null} */
    #current = null;
    /** Whether the finger on the screen has dragged: until it leaves, it must neither scroll nor click. */
    #held = false;
    /** Whether the pointer is down, even where there is nothing to drag. */
    pressed = false;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    #longPress;
    /** @type {AbortController|null} listeners of the current gesture */
    #listeners = null;
    /** @type {number|undefined} */
    #frame;

    /**
     * @param {HTMLElement} element
     * @param {object} hooks
     * @param {(event: PointerEvent) => T|null} hooks.grab null when there is nothing to drag here
     * @param {(context: T) => void} hooks.click the pointer has not moved
     * @param {(context: T) => void} hooks.start the pointer has moved, or it is a long press: this is not a click
     * @param {(context: T, point: { x: number, y: number }) => void} hooks.move
     * @param {(point: { x: number, y: number }) => void} hooks.scroll called on each frame, to scroll near an edge
     * @param {(context: T, dropped: boolean) => void} hooks.end dropped: false when the gesture is canceled
     * @param {() => void} hooks.release the pointer has left, and its click is over
     */
    constructor(element, hooks) {
        this.hooks = hooks;
        element.addEventListener('pointerdown', (event) => this.#press(event));
        // The browser asks once, at the first move: it is too late to listen after the long press
        for (const type of ['touchmove', 'touchend']) {
            element.addEventListener(type, (event) => {
                if (this.#held && event.cancelable) {
                    event.preventDefault();
                }
            }, { passive: false });
        }
        element.addEventListener('contextmenu', (event) => {
            // Menu of the links on Android, also opened by a long press
            if (this.#held || this.#current?.touch) {
                event.preventDefault();
            }
        });
    }

    /** @param {PointerEvent} event */
    #press(event) {
        this.cancel();
        this.#held = false;
        // A second finger zooms the page
        if (event.isPrimary === false || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        }
        this.#waitRelease(event.pointerId);
        const context = this.hooks.grab(event);
        if (context === null) {
            return;
        }
        const touch = event.pointerType === 'touch';
        this.#current = { context, x: event.clientX, y: event.clientY, touch, started: false, moved: false };
        if (touch) {
            const target = /** @type {Element} */ (event.target);
            // Without its target, which may be drawn again in the meantime, the browser no longer follows the finger
            this.#longPress = setTimeout(() => (target.isConnected ? this.#hold() : this.cancel()), LONG_PRESS);
        }
        this.#listeners = new AbortController();
        const { signal } = this.#listeners;
        /** @param {(event: PointerEvent) => void} listener not called for another finger, anywhere on the page */
        const same = (listener) => (/** @type {PointerEvent} */ other) => {
            if (other.pointerId === event.pointerId) {
                listener(other);
            }
        };
        document.addEventListener('pointermove', same(({ clientX, clientY }) => this.#move(clientX, clientY)), { signal });
        document.addEventListener('pointerup', same(() => this.#release(true)), { signal });
        // The browser takes the gesture back, and will not send "pointerup"
        document.addEventListener('pointercancel', same(() => this.#release(false, true)), { signal });
        window.addEventListener('blur', () => this.cancel(), { signal });
        // The place under the pointer changes too when something scrolls
        document.addEventListener('scroll', () => this.#update(), { signal, capture: true });
        window.addEventListener('keydown', (key) => {
            if (key.key === 'Escape' && this.#current?.started) {
                // Not for the dialog that may contain the calendar
                key.preventDefault();
                key.stopPropagation();
                this.cancel();
            }
        }, { signal, capture: true });
    }

    /** @param {number} pointerId */
    #waitRelease(pointerId) {
        this.pressed = true;
        const listeners = new AbortController();
        const { signal } = listeners;
        const release = () => {
            listeners.abort();
            this.pressed = false;
            // The click comes just after
            setTimeout(() => this.hooks.release());
        };
        for (const type of ['pointerup', 'pointercancel']) {
            document.addEventListener(type, (event) => {
                if (/** @type {PointerEvent} */ (event).pointerId === pointerId) {
                    release();
                }
            }, { signal });
        }
        window.addEventListener('blur', release, { signal });
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    #move(x, y) {
        const current = this.#current;
        if (current === null) {
            return;
        }
        if (!current.moved) {
            if (Math.hypot(x - current.x, y - current.y) < (current.touch ? TOUCH_THRESHOLD : THRESHOLD)) {
                return;
            }
            if (current.touch && !current.started) {
                // The page scrolls
                this.cancel();
                return;
            }
            current.moved = true;
            this.#start();
        }
        [current.x, current.y] = [x, y];
        this.#update();
    }

    /** The finger has not moved: from now on, it drags. */
    #hold() {
        this.#held = true;
        this.#start();
    }

    #start() {
        const current = this.#current;
        if (current !== null && !current.started) {
            current.started = true;
            this.hooks.start(current.context);
            this.#scroll();
        }
    }

    #update() {
        const current = this.#current;
        if (current?.moved) {
            this.hooks.move(current.context, current);
        }
    }

    #scroll() {
        this.#frame = requestAnimationFrame(() => {
            if (this.#current !== null) {
                if (this.#current.moved) {
                    this.hooks.scroll(this.#current);
                }
                this.#scroll();
            }
        });
    }

    cancel() {
        this.#release(false);
    }

    /**
     * @param {boolean} dropped
     * @param {boolean} [ended] whether the browser has nothing more to send about this pointer
     */
    #release(dropped, ended = dropped) {
        const current = this.#current;
        this.#current = null;
        this.#listeners?.abort();
        clearTimeout(this.#longPress);
        cancelAnimationFrame(this.#frame);
        if (current?.started) {
            this.hooks.end(current.context, dropped);
            // After end(), which may click a link itself
            ignoreNextClick(ended);
        } else if (current && dropped && !current.touch) {
            this.hooks.click(current.context);
        }
    }
}

/**
 * The release of the button sends a click: it must not open the link of the event.
 *
 * @param {boolean} released false when the button is still pressed (Escape)
 */
function ignoreNextClick(released) {
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
    }, { signal, capture: true });
    const stop = () => setTimeout(() => listeners.abort());
    if (released) {
        stop();
    } else {
        window.addEventListener('pointerup', stop, { signal, capture: true });
        window.addEventListener('pointerdown', () => listeners.abort(), { signal, capture: true });
    }
}
