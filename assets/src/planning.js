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
 * @returns {HTMLElement}
 */
export function planningView({ days, today, events, resources, hidden, labels, dayName, eventElement }) {
    /** @param {PlanningRow} row */
    const row = ({ title, resource, events: own, isOpen = false }) => {
        const { segments } = layoutPlanning(own, days);
        const lines = Math.max(1, ...segments.map((segment) => segment.row + 1));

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
            h(
                'div',
                { class: 'creno-planning__days', style: { '--creno-lines': lines } },
                ...days.map((day, index) => h('div', {
                    class: ['creno-planning__day', isWeekend(day) && 'creno-planning__day--weekend', day === today && 'creno-day--today'].filter(Boolean).join(' '),
                    style: { 'grid-column': index + 1 },
                })),
                ...segments.map(eventElement),
            ),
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

    return h(
        'div',
        { class: 'creno-planning', style: { '--creno-columns': days.length } },
        // Always visible: the names of the days, and what remains to assign
        h(
            'div',
            { class: 'creno-planning__top' },
            h('div', { class: 'creno-planning__side' }),
            h('div', { class: 'creno-heads' }, ...days.map((day) => h('div', { class: `creno-head${day === today ? ' creno-day--today' : ''}` }, dayName(day)))),
            row({ title: labels.unassigned, events: open, isOpen: true }),
        ),
        ...[...resources.values()].filter(({ id }) => !hidden.has(id))
            .map((resource) => row({ title: resource.title, resource, events: byResource.get(resource.id) ?? [] })),
        // Not with the ones to assign: these events have a resource, which is not in the list
        ...(hasOthers ? [row({ title: labels.otherResources, events: others })] : []),
    );
}
