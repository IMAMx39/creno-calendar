import { isWeekend } from './dates.js';
import { colorDot, h } from './dom.js';
import { layoutPlanning } from './layout.js';

/**
 * Planning view: a week with one row for each resource. Places the rows; the calendar draws the days and the events.
 *
 * @typedef {import('./dates.js').WallTime} WallTime
 * @typedef {import('./calendar.js').DisplayedEvent} DisplayedEvent
 * @typedef {import('./calendar.js').ResourceData} ResourceData
 *
 * @typedef {object} PlanningRow
 * @property {string} title
 * @property {ResourceData} [resource] undefined: the events without a resource, or with an unknown one
 * @property {DisplayedEvent[]} events
 * @property {boolean} [isOpen] row of the events without a resource
 *
 * @typedef {import('./calendar.js').Column} Column
 *
 * @typedef {object} Planning
 * @property {HTMLElement} element
 * @property {HTMLElement} top names of the days and events to assign, always visible
 * @property {WallTime[]} days
 * @property {Column[]} rows where an event can be shown, from top to bottom
 */

/**
 * @param {object} planning
 * @param {WallTime[]} planning.days
 * @param {WallTime} planning.today
 * @param {DisplayedEvent[]} planning.events
 * @param {Map<string, ResourceData>} planning.resources all of them, even the hidden ones
 * @param {Set<string>} planning.hidden ids of the hidden resources
 * @param {import('./labels.js').Labels} planning.labels
 * @param {(day: WallTime) => HTMLElement} planning.dayName
 * @param {(segment: import('./layout.js').RowSegment) => HTMLElement} planning.eventElement
 * @returns {Planning}
 */
export function planningView({ days, today, events, resources, hidden, labels, dayName, eventElement }) {
    /** @type {Column[]} */
    const rows = [];
    /** @param {PlanningRow} row */
    const row = ({ title, resource, events: own, isOpen = false }) => {
        const { segments } = layoutPlanning(own, days);
        const lines = Math.max(1, ...segments.map((segment) => segment.row + 1));
        const cells = h(
            'div',
            { class: 'creno-planning__days', style: { '--creno-lines': lines } },
            ...days.map((day, index) => h('div', {
                class: ['creno-planning__day', isWeekend(day) && 'creno-planning__day--weekend', day === today && 'creno-day--today'].filter(Boolean).join(' '),
                style: { 'grid-column': index + 1 },
            })),
            ...segments.map(eventElement),
        );
        rows.push({ day: days[0], resource: resource ?? null, isOpen, element: cells });

        return h(
            'div',
            { class: `creno-planning__row${isOpen ? ' creno-planning__row--open' : ''}`, role: 'group', 'aria-label': title },
            h(
                'div',
                { class: 'creno-planning__side', title: [title, resource?.description].filter(Boolean).join('\n') },
                ...(resource ? [colorDot(resource.color)] : []),
                h(
                    'div',
                    { class: 'creno-planning__name' },
                    h('span', { class: 'creno-planning__title', text: title }),
                    ...(resource?.description ? [h('span', { class: 'creno-planning__description', text: resource.description })] : []),
                ),
            ),
            cells,
        );
    };

    // Once for all the rows: with 100 people, reading all the events for each of them would be slow
    /** @type {Map<string, DisplayedEvent[]>} */
    const byResource = new Map([...resources.keys()].map((id) => [id, []]));
    /** @type {DisplayedEvent[]} */
    const open = [];
    /** @type {DisplayedEvent[]} */
    const others = [];
    for (const event of events) {
        (event.resource === undefined ? open : byResource.get(event.resource) ?? others).push(event);
    }
    const hasOthers = layoutPlanning(others, days).segments.length > 0;

    // Always visible: the names of the days, and what remains to assign
    const top = h(
        'div',
        { class: 'creno-planning__top' },
        h('div', { class: 'creno-planning__side' }),
        h('div', { class: 'creno-heads' }, ...days.map((day) => h('div', { class: `creno-head${day === today ? ' creno-day--today' : ''}` }, dayName(day)))),
        row({ title: labels.unassigned, events: open, isOpen: true }),
    );
    const element = h(
        'div',
        { class: 'creno-planning', style: { '--creno-columns': days.length } },
        top,
        ...[...resources.values()].filter(({ id }) => !hidden.has(id))
            .map((resource) => row({ title: resource.title, resource, events: byResource.get(resource.id) ?? [] })),
        // Not with the ones to assign: these events have a resource, which is not in the list
        ...(hasOthers ? [row({ title: labels.otherResources, events: others })] : []),
    );

    return { element, top, days, rows };
}

/**
 * Day and row under a point, or the nearest ones. What the names and the top hide does not count.
 *
 * @param {{ x: number, y: number }} point
 * @param {Planning} planning
 * @param {Column[]} rows where to look
 * @returns {import('./move.js').Slot & { column: Column }}
 */
export function planningSlot({ x, y }, { element, top, days }, rows) {
    const frame = /** @type {HTMLElement} */ (element.parentElement).getBoundingClientRect();
    const side = /** @type {HTMLElement} */ (top.firstElementChild).getBoundingClientRect();
    const isRtl = side.left > frame.left + frame.width / 2;
    const visibleX = isRtl ? Math.min(x, side.left - 1) : Math.max(x, side.right + 1);
    const heads = [...top.querySelectorAll('.creno-head')].map((head) => head.getBoundingClientRect());
    const day = days[nearest(heads.map(({ left, right }) => Math.max(left - visibleX, visibleX - right)))];

    const { bottom } = top.getBoundingClientRect();
    const open = rows.find(({ isOpen }) => isOpen);
    const others = rows.filter(({ isOpen }) => !isOpen);
    if (open && (y < bottom || others.length === 0)) {
        return { day, minutes: null, column: open };
    }
    const visibleY = Math.min(Math.max(y, bottom + 1), frame.bottom - 1);
    const rects = others.map((other) => /** @type {HTMLElement} */ (other.element).getBoundingClientRect());

    return { day, minutes: null, column: others[nearest(rects.map((rect) => Math.max(rect.top - visibleY, visibleY - rect.bottom)))] };
}

/** @param {number[]} distances */
function nearest(distances) {
    return distances.reduce((best, distance, index) => (distance < distances[best] ? index : best), 0);
}
