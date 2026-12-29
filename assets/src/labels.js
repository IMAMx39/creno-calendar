/**
 * Interface labels (Today button, All day…).
 *
 * With Symfony, {{ creno_calendar() }} provides them already translated in the language of the page.
 *
 * @typedef {{
 *   calendar: string,
 *   today: string,
 *   previous: string,
 *   next: string,
 *   month: string,
 *   week: string,
 *   day: string,
 *   list: string,
 *   planning: string,
 *   noEvents: string,
 *   allDay: string,
 *   resources: string,
 *   allResources: string,
 *   noResource: string,
 *   unassigned: string,
 *   otherResources: string,
 *   moreOne: string,
 *   moreOther: string,
 *   showDay: string,
 *   new: string,
 *   repeats: string,
 *   seriesTitle: string,
 *   seriesOne: string,
 *   seriesAll: string,
 *   seriesSameDay: string,
 *   cancel: string,
 *   moveHelp: string,
 *   moveSaved: string,
 *   moveCanceled: string,
 *   loading: string,
 *   retry: string,
 *   close: string,
 *   loadError: string,
 *   saveError: string,
 *   sessionExpired: string,
 * }} Labels
 */

/** @type {Readonly<Labels>} */
export const DEFAULT_LABELS = Object.freeze({
    calendar: 'Calendar',
    today: 'Today',
    previous: 'Previous',
    next: 'Next',
    month: 'Month',
    week: 'Week',
    day: 'Day',
    list: 'List',
    planning: 'Planning',
    noEvents: 'No events',
    allDay: 'All day',
    resources: 'Resources',
    allResources: 'All',
    noResource: 'No resource',
    unassigned: 'Unassigned',
    otherResources: 'Other resources',
    moreOne: '+{count} more',
    moreOther: '+{count} more',
    showDay: 'Show the day',
    new: 'New',
    repeats: 'Repeats',
    seriesTitle: 'Move a recurring event',
    seriesOne: 'This event only',
    seriesAll: 'The whole series',
    seriesSameDay: 'Only this event can go to another day.',
    cancel: 'Cancel',
    moveHelp: 'Alt and the arrows move the event. Alt, Shift and up or down change its duration.',
    moveSaved: 'Saved: {event}',
    moveCanceled: 'Move canceled',
    loading: 'Loading…',
    retry: 'Try again',
    close: 'Close',
    loadError: 'The events could not be loaded.',
    saveError: 'The change could not be saved.',
    sessionExpired: 'Your session has expired. Please log in again.',
});

/**
 * @param {Partial<Labels>|null} [labels]
 * @returns {Labels}
 */
export function mergeLabels(labels) {
    const known = Object.entries(labels ?? {})
        .filter(([name, value]) => name in DEFAULT_LABELS && typeof value === 'string' && value !== '');

    return { ...DEFAULT_LABELS, ...Object.fromEntries(known) };
}

/**
 * "+1 more", "+2 more": some languages use another word for a single event.
 *
 * @param {Labels} labels
 * @param {number} count
 * @param {string} locale
 * @returns {string}
 */
export function moreLabel(labels, count, locale) {
    const text = new Intl.PluralRules(locale).select(count) === 'one' ? labels.moreOne : labels.moreOther;

    return text.replace('{count}', String(count));
}
