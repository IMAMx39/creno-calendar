/**
 * Dates without a time zone.
 *
 * PHP sends the time to display ("2026-12-24T09:30:00"), already in the time zone of the calendar. Here, it becomes a
 * number of milliseconds, as if it were UTC: the time zone of the browser never matters and every day lasts 24 hours.
 * Never use the local methods of Date (getDay(), getHours()…), only the UTC ones.
 *
 * @typedef {number} WallTime milliseconds
 * @typedef {'month'|'week'|'day'|'list'|'planning'} View
 * @typedef {{ firstDay?: number, weekends?: boolean }} WeekOptions firstDay: 1 = Monday, 7 = Sunday
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/**
 * Whether the value is a date without a time, used by all-day events.
 *
 * @param {string} value
 * @returns {boolean}
 */
export function isDate(value) {
    return /^\d{4}-\d\d-\d\d$/.test(value);
}

/**
 * @param {string} value "2026-12-24" or "2026-12-24T09:30:00"
 * @returns {WallTime}
 */
export function parse(value) {
    const full = isDate(value) ? `${value}T00:00:00` : value;
    const time = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(full) ? Date.parse(`${full}Z`) : NaN;
    // Some browsers accept 30 February and turn it into 2 March
    if (Number.isNaN(time) || formatDateTime(time) !== full) {
        throw new RangeError(`Invalid date "${value}": "2026-12-24" or "2026-12-24T09:30:00" expected.`);
    }

    return time;
}

/**
 * @param {WallTime} time
 * @returns {string} "2026-12-24"
 */
export function formatDate(time) {
    return new Date(time).toISOString().slice(0, 10);
}

/**
 * @param {WallTime} time
 * @returns {string} "2026-12-24T09:30:00"
 */
export function formatDateTime(time) {
    return new Date(time).toISOString().slice(0, 19);
}

/**
 * Current time in the time zone of the calendar, whatever the one of the computer.
 *
 * @param {string} timezone "Europe/Paris"
 * @param {number} [timestamp] real time, in milliseconds
 * @returns {WallTime}
 */
export function now(timezone, timestamp = Date.now()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
    }).formatToParts(timestamp);
    /** @param {string} type */
    const get = (type) => Number(parts.find((part) => part.type === type)?.value);

    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
}

/**
 * @param {WallTime} time
 * @returns {WallTime}
 */
export function startOfDay(time) {
    return Math.floor(time / DAY) * DAY;
}

/**
 * @param {WallTime} time
 * @param {number} days
 * @returns {WallTime}
 */
export function addDays(time, days) {
    return time + days * DAY;
}

/**
 * @param {WallTime} time
 * @returns {number} 1 = Monday, 7 = Sunday
 */
export function weekday(time) {
    return new Date(time).getUTCDay() || 7;
}

/**
 * @param {WallTime} time
 * @returns {boolean}
 */
export function isWeekend(time) {
    return weekday(time) > 5;
}

/**
 * @param {WallTime} time
 * @param {number} [firstDay] 1 = Monday, 7 = Sunday
 * @returns {WallTime}
 */
export function startOfWeek(time, firstDay = 1) {
    return addDays(startOfDay(time), -((weekday(time) - firstDay + 7) % 7));
}

/**
 * @param {WallTime} time
 * @returns {WallTime}
 */
export function startOfMonth(time) {
    return addDays(startOfDay(time), 1 - new Date(time).getUTCDate());
}

/**
 * Same day of another month, or its last day: 31 January + 1 month = 28 or 29 February.
 *
 * @param {WallTime} time
 * @param {number} months
 * @returns {WallTime}
 */
export function addMonths(time, months) {
    const date = new Date(time);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));

    return date.getTime();
}

/**
 * Closest step of the grid.
 *
 * @param {WallTime} time
 * @param {number} minutes divides an hour evenly
 * @returns {WallTime}
 */
export function snap(time, minutes) {
    return Math.round(time / (minutes * MINUTE)) * minutes * MINUTE;
}

/**
 * Days shown by a view, one array per row: 4 to 6 weeks for a month, a single row for the others. The list has the days of
 * the month, without the ones of the months around it; the planning has the days of the week.
 *
 * @param {View} view
 * @param {WallTime} time any time of the period
 * @param {WeekOptions} [options]
 * @returns {WallTime[][]}
 */
export function viewRows(view, time, { firstDay = 1, weekends = true } = {}) {
    if (view === 'day') {
        return [[visibleDay(time, weekends)]];
    }

    /** @param {WallTime} start */
    const week = (start) => Array.from({ length: 7 }, (_, index) => addDays(start, index))
        .filter((day) => weekends || !isWeekend(day));
    if (view === 'week' || view === 'planning') {
        return [week(startOfWeek(time, firstDay))];
    }

    const month = startOfMonth(time);
    const nextMonth = addMonths(month, 1);
    if (view === 'list') {
        return [Array.from({ length: (nextMonth - month) / DAY }, (_, index) => addDays(month, index))
            .filter((day) => weekends || !isWeekend(day))];
    }
    const rows = [];
    for (let start = startOfWeek(month, firstDay); start < nextMonth; start = addDays(start, 7)) {
        const days = week(start);
        // Without weekends, a month that starts on a Saturday has nothing to show in its first week
        if (days.some((day) => day >= month && day < nextMonth)) {
            rows.push(days);
        }
    }

    return rows;
}

/**
 * Period to load for a view.
 *
 * @param {View} view
 * @param {WallTime} time any time of the period
 * @param {WeekOptions} [options]
 * @returns {{ start: WallTime, end: WallTime }} the end is excluded
 */
export function viewRange(view, time, options = {}) {
    const days = viewRows(view, time, options).flat();

    return { start: days[0], end: addDays(days[days.length - 1], 1) };
}

/**
 * Moves to the next period (1) or to the previous one (-1).
 *
 * @param {View} view
 * @param {WallTime} time
 * @param {1|-1} direction
 * @param {WeekOptions} [options]
 * @returns {WallTime}
 */
export function navigate(view, time, direction, { weekends = true } = {}) {
    if (view === 'month' || view === 'list') {
        return addMonths(time, direction);
    }
    if (view === 'week' || view === 'planning') {
        return addDays(time, 7 * direction);
    }

    let day = addDays(visibleDay(time, weekends), direction);
    while (!weekends && isWeekend(day)) {
        day = addDays(day, direction);
    }

    return day;
}

/**
 * Day shown by the day view: the next Monday for a hidden weekend.
 *
 * @param {WallTime} time
 * @param {boolean} weekends
 * @returns {WallTime}
 */
function visibleDay(time, weekends) {
    const day = startOfDay(time);

    return weekends || !isWeekend(day) ? day : startOfWeek(addDays(day, 7));
}
