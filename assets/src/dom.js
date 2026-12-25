/**
 * @typedef {Record<string, unknown> & { class?: string, text?: string|null, style?: Record<string, string|number> }} Attributes
 */

/**
 * Creates an element. The texts are never read as HTML.
 *
 * @param {string} tag
 * @param {Attributes} [attributes]
 * @param {...(Node|string)} children
 * @returns {HTMLElement}
 */
export function h(tag, { class: className, text, style, ...attributes } = {}, ...children) {
    const element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    if (text) {
        element.textContent = text;
    }
    // Not the style attribute: a strict Content Security Policy would block it
    for (const [name, value] of Object.entries(style ?? {})) {
        element.style.setProperty(name, String(value));
    }
    for (const [name, value] of Object.entries(attributes)) {
        if (value !== null && value !== undefined) {
            element.setAttribute(name, String(value));
        }
    }
    element.append(...children);

    return element;
}

/**
 * @param {Attributes} attributes
 * @param {() => void} onClick
 * @param {...(Node|string)} children
 */
export function button(attributes, onClick, ...children) {
    const element = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', ...attributes }, ...children));
    element.addEventListener('click', onClick);

    return element;
}

/** @param {string} text */
export function srOnly(text) {
    return h('span', { class: 'creno-sr-only', text });
}

/** @param {string} path */
export function icon(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'creno-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', path);
    svg.append(line);

    return svg;
}

/**
 * @param {string} [color] checked by PHP; default: the color of the events
 */
export function colorDot(color) {
    return h('span', { class: 'creno-dot', 'aria-hidden': 'true', style: color ? { '--creno-event-color': color } : {} });
}
