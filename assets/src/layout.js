import { DAY, MINUTE, startOfDay } from './dates.js';

/**
 * Places the events, without displaying anything: pure functions, which never change the events.
 *
 * @typedef {import('./dates.js').WallTime} WallTime
 *
 * @typedef {object} CalendarEvent
 * @property {string} id
 * @property {WallTime} start
 * @property {WallTime} end excluded
 * @property {boolean} allDay
 *
 * @typedef {object} RowSegment part of an event inside a row of days
 * @property {CalendarEvent} event
 * @property {number} row line inside the row of days, from 0
 * @property {number} column first day, from 0
 * @property {number} span number of days
 * @property {boolean} isStart whether the event starts here, and not before
 * @property {boolean} isEnd whether the event ends here, and not after
 *
 * @typedef {object} ColumnSegment part of an event inside a day
 * @property {CalendarEvent} event
 * @property {number} top minutes from midnight
 * @property {number} height minutes
 * @property {number} column from 0
 * @property {number} span number of columns
 * @property {number} columns number of columns that share the width
 * @property {boolean} isStart whether the event starts on this day, and not before
 * @property {boolean} isEnd whether the event ends on this day, and not after
 */

const DAY_MINUTES = DAY / MINUTE;

/**
 * Whether the event goes to the "all day" row of the week and day views.
 *
 * @param {Pick<CalendarEvent, 'start'|'end'|'allDay'>} event
 * @param {boolean} [dailyHours] see isDaily()
 * @returns {boolean}
 */
export function isLong(event, dailyHours = false) {
    return event.allDay || (event.end - event.start >= DAY && !(dailyHours && isDaily(event)));
}

/**
 * Whether an event of several days has the same hours each day, with the "dailyHours" option: from Monday 8:00 to Thursday
 * 16:00. An event that ends at the hour when it starts never stops.
 *
 * @param {Pick<CalendarEvent, 'start'|'end'|'allDay'>} event
 * @returns {boolean}
 */
export function isDaily({ start, end, allDay }) {
    return !allDay && end - start >= DAY && (end - start) % DAY !== 0;
}

/**
 * Hours of an event on one of its days. The end of a night is on the next day.
 *
 * @param {CalendarEvent} event with a time
 * @param {WallTime} day
 * @returns {{ start: WallTime, end: WallTime }}
 */
export function hoursOn(event, day) {
    return { start: day + event.start - startOfDay(event.start), end: day + event.end - lastWorkingDay(event) };
}

/**
 * Rows of the month view, and "all day" row of the other views.
 *
 * An event keeps the same line on all its days. Beyond maxRows, it is hidden and counted on each of its days ("+2 more").
 *
 * @param {CalendarEvent[]} events
 * @param {WallTime[]} days days of the row, in order; the hidden weekends are missing
 * @param {number} [maxRows]
 * @returns {{ segments: RowSegment[], hidden: number[] }} hidden: number of hidden events for each day
 */
export function layoutRows(events, days, maxRows = Infinity) {
    const segments = [];
    for (const event of events) {
        const column = days.findIndex((day) => isOnDay(event, day));
        if (column !== -1) {
            const last = days.findLastIndex((day) => isOnDay(event, day));
            segments.push({ event, row: 0, column, span: last - column + 1, ...edges(event, days[column], days[last]) });
        }
    }
    segments.sort((a, b) => a.column - b.column
        || b.span - a.span
        || Number(isLong(b.event)) - Number(isLong(a.event))
        || compareEvents(a.event, b.event));

    const hidden = days.map(() => 0);
    /** @type {number[]} first free column of each line */
    const lines = [];
    const visible = segments.filter((segment) => {
        const { column, span } = segment;
        const free = lines.findIndex((end) => end <= column);
        segment.row = free === -1 ? lines.length : free;
        lines[segment.row] = column + span;
        if (segment.row < maxRows) {
            return true;
        }
        for (let index = column; index < column + span; index++) {
            hidden[index]++;
        }

        return false;
    });

    return { segments: visible, hidden };
}

/**
 * Events of a day in the time grid, side by side when they overlap. The long ones are left to layoutRows().
 *
 * @param {CalendarEvent[]} events
 * @param {WallTime} day
 * @param {number} [minMinutes] a shorter event takes this height, to stay readable
 * @param {boolean} [dailyHours] places the events of several days too, see isDaily()
 * @returns {ColumnSegment[]}
 */
export function layoutColumns(events, day, minMinutes = 30, dailyHours = false) {
    const segments = events
        .filter((event) => !isLong(event, dailyHours))
        // Of several nights, a day has the end of one and the start of the next
        .flatMap((event) => (isDaily(event)
            ? [day - DAY, day].filter((other) => other >= startOfDay(event.start) && other <= lastWorkingDay(event)).map((other) => ({ event, ...hoursOn(event, other) }))
            : [{ event, start: event.start, end: event.end }]))
        .filter((part) => isOnDay(part, day))
        .map((part) => {
            const start = Math.max(0, (part.start - day) / MINUTE);
            const height = Math.max(minMinutes, Math.min(DAY_MINUTES, (part.end - day) / MINUTE) - start);

            // At the end of the day, a short event moves up instead of leaving the grid
            return { event: part.event, top: Math.min(start, DAY_MINUTES - height), height, column: 0, span: 1, columns: 1, ...edges(part, day, day) };
        })
        .sort((a, b) => a.top - b.top || b.height - a.height || compareEvents(a.event, b.event));

    /** @type {ColumnSegment[][]} columns of the current group of events, which overlap one after the other */
    let group = [];
    let groupEnd = 0;
    for (const segment of segments) {
        if (segment.top >= groupEnd) {
            shareWidth(group);
            group = [];
        }
        const free = group.findIndex((column) => bottom(column[column.length - 1]) <= segment.top);
        segment.column = free === -1 ? group.length : free;
        (group[segment.column] ??= []).push(segment);
        groupEnd = Math.max(groupEnd, bottom(segment));
    }
    shareWidth(group);

    return segments;
}

/**
 * Days of the list view that have events, the long ones first. An event is repeated on each of its days.
 *
 * @param {CalendarEvent[]} events
 * @param {WallTime[]} days
 * @param {boolean} [dailyHours] sorts the events of several days by the hours of each day, see isDaily()
 * @returns {{ day: WallTime, segments: { event: CalendarEvent, day: WallTime, isStart: boolean, isEnd: boolean }[] }[]}
 */
export function layoutList(events, days, dailyHours = false) {
    const long = new Set(events.filter((event) => isLong(event, dailyHours)));
    /** @type {(event: CalendarEvent, day: WallTime) => WallTime} */
    const startOn = (event, day) => (dailyHours && isDaily(event) ? hoursOn(event, Math.min(day, lastWorkingDay(event))).start : event.start);

    return days
        .map((day) => ({
            day,
            segments: events.filter((event) => isOnDay(event, day))
                .sort((a, b) => Number(long.has(b)) - Number(long.has(a)) || startOn(a, day) - startOn(b, day) || compareEvents(a, b))
                .map((event) => ({ event, day, ...edges(event, day, day) })),
        }))
        .filter(({ segments }) => segments.length > 0);
}

/**
 * Row of a resource in the planning view: whole days, whatever the hours.
 *
 * An event from Monday 8:00 to Thursday 16:00 is a mission of four days. A night from 21:00 to 5:00 is only on the day when
 * it starts, and three nights take three days.
 *
 * @param {CalendarEvent[]} events
 * @param {WallTime[]} days
 * @returns {{ segments: RowSegment[] }}
 */
export function layoutPlanning(events, days) {
    /** @type {Map<CalendarEvent, CalendarEvent>} */
    const sources = new Map(events.map((event) => [event.allDay ? event : { ...event, end: lastWorkingDay(event) + DAY }, event]));

    return {
        segments: layoutRows([...sources.keys()], days).segments
            .map((segment) => ({ ...segment, event: /** @type {CalendarEvent} */ (sources.get(segment.event)) })),
    };
}

/**
 * Last day of an event with a time. When it ends at the same hour as it starts, or earlier, the end belongs to the day before.
 *
 * @param {CalendarEvent} event
 * @returns {WallTime}
 */
export function lastWorkingDay({ start, end }) {
    const first = startOfDay(start);
    const last = startOfDay(end);

    return Math.max(first, end - last <= start - first ? last - DAY : last);
}

/**
 * Same width for all the columns; an event takes the free columns on its right.
 *
 * @param {ColumnSegment[][]} group
 */
function shareWidth(group) {
    for (const segment of group.flat()) {
        segment.columns = group.length;
        const blocked = group.findIndex((column, index) => index > segment.column
            && column.some((other) => other.top < bottom(segment) && segment.top < bottom(other)));
        segment.span = (blocked === -1 ? group.length : blocked) - segment.column;
    }
}

/** @param {ColumnSegment} segment */
function bottom(segment) {
    return segment.top + segment.height;
}

/**
 * The end is excluded: an event that ends at midnight is not on the next day. An event without a duration is on one day.
 *
 * @param {Pick<CalendarEvent, 'start'|'end'>} event
 * @param {WallTime} day
 */
function isOnDay(event, day) {
    return event.start < day + DAY && lastInstant(event) >= day;
}

/** @param {Pick<CalendarEvent, 'start'|'end'>} event */
function lastInstant(event) {
    return Math.max(event.start, event.end - 1);
}

/**
 * @param {Pick<CalendarEvent, 'start'|'end'>} event
 * @param {WallTime} firstDay
 * @param {WallTime} lastDay
 */
function edges(event, firstDay, lastDay) {
    return { isStart: event.start >= firstDay, isEnd: lastInstant(event) < lastDay + DAY };
}

/**
 * The id comes last, so that the events do not swap places when they are reloaded.
 *
 * @param {CalendarEvent} a
 * @param {CalendarEvent} b
 */
function compareEvents(a, b) {
    return a.start - b.start || b.end - a.end || (a.id < b.id ? -1 : Number(a.id > b.id));
}
