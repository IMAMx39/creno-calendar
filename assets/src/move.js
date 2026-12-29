import { DAY, HOUR, MINUTE, isWeekend, snap, startOfDay } from './dates.js';
import { hoursOn, isDaily, isLong, lastWorkingDay } from './layout.js';

/**
 * New dates of an event that is dragged, or dates of the slot that is chosen: pure functions, which never change the
 * event.
 *
 * @typedef {import('./dates.js').WallTime} WallTime
 * @typedef {import('./layout.js').CalendarEvent} CalendarEvent
 *
 * @typedef {object} Slot place under the pointer
 * @property {WallTime} day
 * @property {number|null} minutes from midnight; null in the month view and in the "all day" row
 *
 * @typedef {{ start: WallTime, end: WallTime, allDay: boolean }} Period
 */

/**
 * Moves an event. In the month view and in the "all day" row, it keeps its time.
 * With the "dailyHours" option, an event of several days moves as a whole, whichever day was grabbed.
 *
 * @param {CalendarEvent} event
 * @param {Slot} from where the event was grabbed
 * @param {Slot} to
 * @param {{ snap: number, defaultDuration: number, dailyHours?: boolean }} options in minutes
 * @returns {Period}
 */
export function movePeriod({ start, end, allDay }, from, to, options) {
    const days = to.day - from.day;
    // An event of several days would lose the other ones
    if (from.minutes !== null && to.minutes === null && !(options.dailyHours && isDaily({ start, end, allDay }))) {
        return { start: to.day, end: to.day + DAY, allDay: true };
    }
    if (from.minutes === null && to.minutes !== null && allDay) {
        const first = Math.min(Math.floor(to.minutes / options.snap) * options.snap, DAY / MINUTE - options.snap);
        const time = to.day + first * MINUTE;

        return { start: time, end: time + options.defaultDuration * MINUTE, allDay: false };
    }

    let shift = days;
    if (from.minutes !== null && to.minutes !== null) {
        const day = startOfDay(start);
        shift += shiftTime(start, to.minutes - from.minutes, options.snap, day, day + DAY - options.snap * MINUTE) - start;
    }

    return { start: start + shift, end: end + shift, allDay };
}

/**
 * New dates of a whole series, from the ones of one of its occurrences. The day belongs to the rule: it cannot change.
 *
 * @param {CalendarEvent} occurrence
 * @param {Period} period new dates of the occurrence
 * @param {{ start: WallTime, end: WallTime }} series dates of the first occurrence
 * @returns {Period|null} null when the day changes
 */
export function seriesPeriod(occurrence, { start, end, allDay }, series) {
    const day = startOfDay(start);
    if (day !== startOfDay(occurrence.start)) {
        return null;
    }
    const first = startOfDay(series.start);
    // An occurrence can be displayed one hour later, on the day when the clocks go forward: what the user did not change
    // does not come from it
    const sameStart = start === occurrence.start;

    return {
        start: sameStart ? series.start : first + start - day,
        end: sameStart && end === occurrence.end ? series.end : first + end - day,
        allDay,
    };
}

/**
 * Moves the end of an event: by days if it lasts all day, otherwise inside the day where it ends. With the "dailyHours" option,
 * the end of each of its days moves.
 *
 * @param {CalendarEvent} event
 * @param {Slot} from
 * @param {Slot} to
 * @param {{ snap: number, dailyHours?: boolean }} options
 * @returns {Period}
 */
export function resizePeriod(event, from, to, options) {
    const { start, end, allDay } = event;
    if (options.dailyHours && isDaily(event)) {
        const last = { ...event, start: hoursOn(event, lastWorkingDay(event)).start };

        return { start, end: resizePeriod(last, from, to, { snap: options.snap }).end, allDay };
    }
    if (allDay) {
        return { start, end: Math.max(end + to.day - from.day, start + DAY), allDay };
    }
    const step = options.snap * MINUTE;
    // The end is excluded: at midnight, the event still belongs to the day before
    const day = startOfDay(Math.max(start, end - 1));
    const min = Math.max(start + step, day);
    // From 24 hours, the event would leave the grid for the "all day" row
    const max = Math.min(day + DAY, start + DAY - step);

    return { start, end: shiftTime(end, to.minutes - from.minutes, options.snap, min, max), allDay };
}

/**
 * Moves the last day of an event in the planning view. The hours of each day do not change: see lastWorkingDay().
 *
 * @param {CalendarEvent} event
 * @param {number} days
 * @returns {Period}
 */
export function resizeDays(event, days) {
    const { start, end, allDay } = event;
    if (allDay) {
        return { start, end: Math.max(end + days * DAY, start + DAY), allDay };
    }
    const first = startOfDay(start);
    const last = lastWorkingDay(event);
    const next = Math.max(last + days * DAY, first);

    return { start, end: next === last ? end : next + dailyEnd(start - first, end - startOfDay(end)), allDay };
}

/**
 * Same with an arrow of the keyboard, inside the days shown.
 *
 * @param {CalendarEvent} event
 * @param {number} step 1 or -1
 * @param {{ days: WallTime[], weekends: boolean }} options
 * @returns {Period} the same dates when the event cannot go further
 */
export function stepDays(event, step, { days, weekends }) {
    /** @param {Period} period */
    const last = (period) => (period.allDay ? period.end - DAY : lastWorkingDay(period));
    let shift = step;
    let next = resizeDays(event, shift);
    while (!weekends && isWeekend(last(next)) && last(next) > startOfDay(event.start)) {
        // From Friday to Monday
        shift += step;
        next = resizeDays(event, shift);
    }

    return last(next) <= Math.max(last(event), days[days.length - 1]) ? next : event;
}

/** End of a day of work, from its midnight. A night ends on the next day. */
function dailyEnd(start, end) {
    return end <= start ? end + DAY : end;
}

/**
 * Moves an event with an arrow of the keyboard, or changes its end. Like the mouse, it stays in the period shown.
 *
 * @param {Period} period
 * @param {{ x: number, y: number, resize: boolean }} step x: days; y: weeks in the month view, otherwise steps of the grid;
 *     to resize an event that lasts all day, y: days
 * @param {{ days: WallTime[], isMonth: boolean, weekends: boolean, snap: number, defaultDuration: number, dailyHours?: boolean }} options days:
 *     all the days shown
 * @returns {Period} the same dates when the event cannot go further
 */
export function stepPeriod(period, { x, y, resize }, options) {
    const isTimed = !options.isMonth && !isLong(period, options.dailyHours);
    const from = { day: 0, minutes: isTimed ? 0 : null };
    /** @param {number} days */
    const to = (days) => ({ day: days * DAY, minutes: isTimed ? y * options.snap : null });
    const { days } = options;
    if (resize) {
        const next = isTimed || period.allDay ? resizePeriod(period, from, to(y), options) : period;

        // The last day of an event of several days may not be shown
        return isDaily(period) || next.end <= Math.max(period.end, days[days.length - 1] + DAY) ? next : period;
    }

    const weeks = options.isMonth ? y * 7 : 0;
    let next = movePeriod(period, from, to(x + weeks), options);
    if (x !== 0 && !options.weekends && !isWeekend(period.start)) {
        // From Friday to Monday
        for (let shift = x; isWeekend(next.start); next = movePeriod(period, from, to(shift), options)) {
            shift += x;
        }
    }

    return days.some((day) => next.start < day + DAY && next.end > day) ? next : period;
}

/**
 * Slot chosen by the user: whole days in the month view and in the "all day" row, otherwise a time inside a day.
 *
 * @param {Slot} from where the pointer was pressed
 * @param {Slot|null} to null for a click
 * @param {{ snap: number, defaultDuration: number }} options in minutes
 * @returns {Period}
 */
export function selectPeriod(from, to, options) {
    if (from.minutes === null) {
        const day = to?.day ?? from.day;

        return { start: Math.min(from.day, day), end: Math.max(from.day, day) + DAY, allDay: true };
    }
    // The step under the pointer, and not the closest one: the slot starts above the pointer
    const step = (minutes) => Math.min(Math.floor(minutes / options.snap) * options.snap, DAY / MINUTE - options.snap);
    const first = step(Math.min(from.minutes, to?.minutes ?? from.minutes));
    const last = to === null ? first + options.defaultDuration : step(Math.max(from.minutes, to.minutes)) + options.snap;

    return { start: from.day + first * MINUTE, end: from.day + last * MINUTE, allDay: false };
}

/**
 * Days chosen by the user in the planning view, from the first hour shown.
 *
 * @param {Slot} from
 * @param {Slot|null} to null for a click
 * @param {{ scrollTime: string, defaultDuration: number }} options
 * @returns {Period}
 */
export function selectDays(from, to, { scrollTime, defaultDuration }) {
    const day = to?.day ?? from.day;
    const start = minutesOf(scrollTime) * MINUTE;

    return {
        start: Math.min(from.day, day) + start,
        end: Math.max(from.day, day) + start + defaultDuration * MINUTE,
        allDay: false,
    };
}

/** @param {string} time "08:30" */
function minutesOf(time) {
    const [hour, minute] = time.split(':').map(Number);

    return hour * 60 + minute;
}

/**
 * Slot of the "New" button: the next hour if today is shown, otherwise the first day at the first hour shown.
 *
 * @param {WallTime[]} days
 * @param {WallTime} now
 * @param {{ scrollTime: string, defaultDuration: number }} options
 * @returns {Period}
 */
export function nextPeriod(days, now, { scrollTime, defaultDuration }) {
    const start = days.includes(startOfDay(now))
        ? (Math.floor(now / HOUR) + 1) * HOUR
        : days[0] + minutesOf(scrollTime) * MINUTE;

    return { start, end: start + defaultDuration * MINUTE, allDay: false };
}

/**
 * Adds minutes and follows the grid, but a tiny gesture does not move an event that is not on the grid. An event that is
 * already beyond a limit stays there: it never goes the other way.
 */
function shiftTime(time, minutes, step, min, max) {
    if (snap(minutes * MINUTE, step) === 0) {
        return time;
    }

    return Math.min(Math.max(snap(time + minutes * MINUTE, step), Math.min(min, time)), Math.max(max, time));
}
