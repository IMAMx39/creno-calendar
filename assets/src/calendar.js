import { DAY, MINUTE, formatDate, formatDateTime, navigate, now, parse, startOfDay, startOfMonth, viewRange, viewRows } from './dates.js';
import { button, colorDot, h, icon, srOnly } from './dom.js';
import { DragGesture } from './drag.js';
import { ResourceFilter } from './filter.js';
import { KeyGesture } from './keys.js';
import { DayDialog } from './day.js';
import { mergeLabels, moreLabel } from './labels.js';
import { isLong, lastWorkingDay, layoutColumns, layoutList, layoutPlanning, layoutRows } from './layout.js';
import { movePeriod, nextPeriod, resizeDays, resizePeriod, selectDays, selectPeriod, seriesPeriod, stepDays, stepPeriod } from './move.js';
import { planningSlot, planningView } from './planning.js';
import { SeriesDialog } from './series.js';

/**
 * @typedef {import('./dates.js').View} View
 * @typedef {import('./dates.js').WallTime} WallTime
 *
 * @typedef {object} EventData event sent by PHP, see Event::toArray()
 * @property {string} id
 * @property {string} title
 * @property {string} start
 * @property {string} end excluded
 * @property {boolean} allDay
 * @property {string} [description]
 * @property {string} [color]
 * @property {string} [url]
 * @property {string} [moveUrl] only the events that have it can be moved
 * @property {string} [occurrence] day of an occurrence of a recurring event, before its move
 * @property {{ id: string, start: string, end: string }} [series] id and dates of the recurring event itself
 * @property {string} [resource] id of the room, the person… that the event takes up
 *
 * @typedef {object} ResourceData room, person, vehicle… sent by PHP, see CalendarResource
 * @property {string} id
 * @property {string} title
 * @property {string} [description] second line of its name in the planning view: a job, a number of seats…
 * @property {string} [color] for its events that do not have their own
 *
 * @typedef {import('./layout.js').CalendarEvent & Omit<EventData, 'start'|'end'>} DisplayedEvent
 *
 * @typedef {object} CalendarOptions
 * @property {View[]} [views] default: month, week and day
 * @property {View} [view]
 * @property {string} [date] first date shown; default: today
 * @property {number} [firstDay] 1 = Monday, 7 = Sunday
 * @property {boolean} [weekends]
 * @property {string} [scrollTime] "08:00"
 * @property {number} [snap] step of the moves, in minutes
 * @property {number} [defaultDuration] duration in minutes of a slot chosen with a click, and of an all-day event dropped
 *     at a time
 * @property {boolean} [dailyHours] in the week and day views, shows an event of several days each day at its hours, and not in
 *     the "all day" row
 * @property {ResourceData[]|null} [resources] the day view has one column for each, and the planning view one row
 * @property {string[]} [hiddenResources] ids of the resources that the user has hidden
 * @property {string} [timezone] time zone of the calendar, for the current time
 * @property {string} [locale] language of the dates
 * @property {Partial<import('./labels.js').Labels>} [labels]
 * @property {(calendar: Calendar) => void} [onNavigate] called when the view or the period changes
 * @property {(hiddenResources: string[]) => void} [onFilter] called when the user shows or hides resources
 * @property {() => void} [onRetry] called by the button of the error message
 * @property {string} [frame] id of the Turbo Frame where the links of the events are opened
 * @property {(event: EventData, period: ChosenPeriod) => Promise<void>} [onChange] saves the new dates of an event; when
 *     it fails, the event goes back to its place. Without it, nothing can be moved
 * @property {(period: ChosenPeriod) => void} [onSelect] called when a slot is chosen, or with the "New" button. Without
 *     it, nothing can be created
 * @property {(event: EventData, click: MouseEvent) => void} [onEventClick] called before the link of the event is followed,
 *     unless it goes to another tab
 *
 * @typedef {{ start: string, end: string, allDay: boolean, resource?: string, occurrence?: string }} ChosenPeriod dates in
 *     the format of PHP, the end is excluded; resource: id of the resource, if there is one; occurrence: day of the only
 *     occurrence to change. Without it, the dates of a recurring event are the ones of the whole series
 *
 * @typedef {import('./move.js').Period & { resource?: string }} Place dates and resource of an event
 *
 * @typedef {object} Column day, or resource in the day view; in the planning view, row of a resource
 * @property {WallTime} day
 * @property {ResourceData|null} [resource] undefined: the column of a day; null: the events without a known resource
 * @property {boolean} [isOpen] in the planning view: with a null resource, whether the events have no resource at all
 * @property {HTMLElement} [element]
 *
 * @typedef {object} Row row of days: week of the month view, or "all day" row
 * @property {WallTime[]} days
 * @property {HTMLElement} element
 * @property {number} firstLine first line of the grid that holds events
 * @property {number} lines
 * @property {Column[]} [columns] in the "all day" row
 *
 * @typedef {object} Drag
 * @property {'move'|'resize'|'select'} type
 * @property {DisplayedEvent} event for a selection: the event that would be created
 * @property {import('./move.js').Slot & { column: Column }|null} from null with the keyboard
 * @property {number} line line of the event in its row of days
 * @property {Place|null} period null when the pointer is outside the calendar
 * @property {HTMLElement[]} preview
 */

/** Events shown for each day of the month view, before "+2 more". */
const MONTH_ROWS = 3;
const DAY_MINUTES = DAY / MINUTE;
/** Below this height in minutes, the title and the time are on the same line. */
const SHORT_EVENT = 45;
/** From this height, the texts stay visible when the start of the event is scrolled out. Not for all: many of them would be slow. */
const TALL_EVENT = 120;
/** Rows of the "all day" zone before it scrolls. */
const ALL_DAY_ROWS = 4;
/** Distance in pixels around the calendar where an event can still be dropped, and near an edge where it scrolls. */
const EDGE = 40;
/** Distance in pixels around the end of an event where a finger changes its duration, if the event is big enough. */
const TOUCH_HANDLE = 20;
const DRAG_CLASSES = {
    move: 'creno-calendar--dragging',
    resize: 'creno-calendar--resizing',
    select: 'creno-calendar--selecting',
};
/** Space in pixels above the first hour shown, for its label. */
const SCROLL_MARGIN = 12;

/**
 * Month, week, day, list and planning calendar, without dependencies. Knows nothing about Stimulus or Symfony.
 */
export class Calendar {
    /** @type {DisplayedEvent[]} */
    #events = [];
    /** Whether the events of the period shown are known: otherwise, an empty list means nothing. */
    #complete = false;
    /** @type {HTMLElement|null} */
    #scroller = null;
    /** @type {Column[]} cells of the month, columns of the time grid, or rows of the planning */
    #columns = [];
    /** @type {import('./planning.js').Planning|null} */
    #planning = null;
    /** @type {Map<string, ResourceData>} */
    #resources;
    /** @type {Set<string>} ids of the resources that the user has hidden */
    #hiddenResources;
    /** @type {ResourceFilter|null} */
    #filter = null;
    /** @type {Row[]} */
    #rows = [];
    /** @type {WeakMap<Element, { event: DisplayedEvent, row?: number }>} */
    #segments = new WeakMap();
    /** @type {Map<string, Place>} new dates of the events being saved */
    #saving = new Map();
    /** @type {Drag|null} */
    #drag = null;
    /** Whether new events wait for the release of the pointer. */
    #waiting = false;
    #gesture;
    #keys;
    /** What screen readers say about the moves. */
    #status = h('div', { class: 'creno-sr-only', role: 'status' });
    /** @type {SeriesDialog} */
    #seriesDialog;
    /** @type {DayDialog} */
    #dayDialog;
    #helpGiven = false;
    #destroyed = false;
    #nowLine = h('div', { class: 'creno-now', 'aria-hidden': 'true' });
    #message = h('div');
    /** @type {HTMLElement} */
    #loading;
    /** @type {'retry'|'close'|null} button of the message shown */
    #messageAction = null;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    #timer;

    /**
     * @param {HTMLElement} root
     * @param {CalendarOptions} [options]
     */
    constructor(root, options = {}) {
        this.root = root;
        this.options = {
            ...options,
            views: options.views ?? ['month', 'week', 'day'],
            firstDay: options.firstDay ?? 1,
            weekends: options.weekends ?? true,
            scrollTime: options.scrollTime ?? '08:00',
            snap: options.snap ?? 15,
            defaultDuration: options.defaultDuration ?? 60,
            dailyHours: options.dailyHours ?? false,
        };
        this.labels = mergeLabels(options.labels);
        this.formats = createFormats(options.locale);
        /** @type {View} */
        this.view = options.view ?? this.options.views[0];
        this.today = startOfDay(this.now());
        /** @type {WallTime} any time of the period shown */
        this.time = options.date ? parse(options.date) : this.today;
        this.#resources = new Map((options.resources ?? []).map((resource) => [resource.id, resource]));
        // A resource may have been removed since the choice of the user
        this.#hiddenResources = new Set(options.hiddenResources?.filter((id) => this.#resources.has(id)));

        this.root.classList.add('creno-calendar');
        this.#seriesDialog = new SeriesDialog(this.root, this.labels);
        this.#dayDialog = new DayDialog(this.root, this.labels);
        this.#loading = h('div', { class: 'creno-loading', role: 'progressbar', 'aria-label': this.labels.loading });
        this.#createToolbar();
        this.body = h('div', { class: 'creno-body' });
        this.root.replaceChildren(this.toolbar, this.body, this.#status);
        this.#gesture = new DragGesture(this.body, {
            grab: (event) => (this.#drag === null ? this.#grab(event) ?? this.#grabSlot(event) : null),
            click: (drag) => this.#clickSlot(drag),
            start: (drag) => this.#startDrag(drag),
            move: (drag, point) => this.#dragTo(drag, point),
            scroll: (point) => this.#scrollNear(point),
            end: (drag, dropped) => this.#endDrag(drag, dropped),
            release: () => {
                if (this.#waiting && !this.#gesture.pressed && !this.#destroyed) {
                    this.#render();
                }
            },
        });
        this.#keys = new KeyGesture(this.body, {
            grab: (target) => this.#grabWithKeys(target),
            step: (step) => this.#step(step),
            end: (dropped) => this.#endDrag(/** @type {Drag} */ (this.#drag), dropped),
        });
        this.body.addEventListener('click', (event) => this.#clickEvent(event));
        this.body.addEventListener('keydown', (event) => this.#pressEvent(event));
        this.body.addEventListener('focusin', (event) => this.#giveHelp(event));
        this.root.classList.toggle('creno-calendar--creatable', this.options.onSelect !== undefined);
        this.#render();
        this.#scheduleTick();
    }

    /**
     * Period shown, to load its events.
     *
     * @returns {{ start: WallTime, end: WallTime }}
     */
    get range() {
        return viewRange(this.view, this.time, this.options);
    }

    /**
     * Current time in the time zone of the calendar.
     *
     * @returns {WallTime}
     */
    now() {
        try {
            return now(this.options.timezone ?? 'UTC');
        } catch {
            // Time zone unknown to this browser: the one of the computer is the closest guess
            return now(new Intl.DateTimeFormat().resolvedOptions().timeZone);
        }
    }

    /**
     * Replaces all the events.
     *
     * @param {EventData[]} events
     */
    setEvents(events) {
        this.#events = events.map((event) => ({ ...event, start: parse(event.start), end: parse(event.end) }));
        this.#complete = true;
        // Drawn again under the pointer, an event would lose its click, or its long press
        this.#waiting = this.#gesture.pressed;
        if (!this.#waiting) {
            this.#render();
        }
    }

    /**
     * Shows a bar at the top if the events take time to come. The calendar can still be used.
     *
     * @param {boolean} loading
     */
    setLoading(loading) {
        this.#loading.remove();
        if (loading) {
            this.root.append(this.#loading);
        }
    }

    /**
     * @param {string} message
     * @param {'retry'|'close'} action button of the message
     */
    showError(message, action) {
        this.#messageAction = action;
        // Another element and not another text: screen readers read it again
        const previous = this.#message;
        this.#message = h(
            'div',
            { class: 'creno-message', role: 'alert' },
            h('p', { text: message }),
            button({ class: 'creno-button', text: this.labels[action] }, () => {
                if (action === 'retry') {
                    this.options.onRetry?.();
                } else {
                    this.hideError(action);
                }
            }),
        );
        previous.remove();
        this.body.before(this.#message);
    }

    /**
     * @param {'retry'|'close'} action hides only the message that has this button
     */
    hideError(action) {
        if (this.#messageAction !== action) {
            return;
        }
        const focused = this.#message.contains(document.activeElement);
        this.#messageAction = null;
        this.#message.remove();
        if (focused) {
            // The button that had the focus is gone
            this.title.focus({ preventScroll: true });
        }
    }

    /**
     * @param {View} view
     * @param {WallTime} [time] any time of the period
     */
    show(view, time = this.time) {
        this.#cancelDrag();
        this.#dayDialog.close();
        this.view = view;
        this.time = time;
        // The events of the new period are loaded by onNavigate()
        this.#complete = this.options.onNavigate === undefined;
        this.#render(false);
        this.options.onNavigate?.(this);
    }

    destroy() {
        clearTimeout(this.#timer);
        this.#cancelDrag();
        this.#filter?.close();
        this.#destroyed = true;
        this.#seriesDialog.close();
        this.#dayDialog.close();
        // Only what the calendar has added: the element may already have another content
        for (const element of [this.toolbar, this.#message, this.body, this.#status, this.#loading]) {
            element.remove();
        }
    }

    // ---------- Toolbar ----------

    /** Created once and then updated: the focused button keeps the focus. */
    #createToolbar() {
        const { labels } = this;
        /** @param {1|-1} direction */
        const move = (direction) => this.show(this.view, navigate(this.view, this.time, direction, this.options));

        this.title = h('h2', { class: 'creno-title', tabindex: -1, 'aria-live': 'polite' });
        /** @type {Map<View, HTMLButtonElement>} */
        this.viewButtons = new Map(this.options.views.map((view) => [
            view,
            button({ class: 'creno-button', text: labels[view] }, () => this.show(view)),
        ]));
        this.toolbar = h(
            'div',
            { class: 'creno-toolbar' },
            h(
                'div',
                { class: 'creno-toolbar__nav' },
                button({ class: 'creno-button creno-button--icon', 'aria-label': labels.previous, title: labels.previous }, () => move(-1), icon('M10 3.5 5.5 8l4.5 4.5')),
                button({ class: 'creno-button creno-button--icon', 'aria-label': labels.next, title: labels.next }, () => move(1), icon('M6 3.5 10.5 8 6 12.5')),
                button({ class: 'creno-button', text: labels.today }, () => this.show(this.view, this.today)),
            ),
            this.title,
        );
        if (this.viewButtons.size > 1) {
            this.toolbar.append(h('div', { class: 'creno-toolbar__views', role: 'group' }, ...this.viewButtons.values()));
        }
        if (this.#resources.size > 1) {
            this.#filter = new ResourceFilter([...this.#resources.values()], this.#hiddenResources, labels, () => {
                this.#cancelDrag();
                this.#render();
                this.options.onFilter?.([...this.#hiddenResources]);
            });
            this.toolbar.append(this.#filter.element);
        }
        if (this.options.onSelect) {
            this.toolbar.append(button(
                { class: 'creno-button creno-button--primary', title: labels.new },
                () => this.#select(this.#nextPeriod()),
                // A small calendar shows only the icon
                icon('M8 3v10M3 8h10'),
                h('span', { text: labels.new }),
            ));
        }
    }

    // ---------- Display ----------

    /** @param {boolean} [samePeriod] keeps the horizontal scroll */
    #render(samePeriod = true) {
        if (this.#drag !== null) {
            // The end of the drag displays the new events
            return;
        }
        this.#waiting = false;
        this.#rows = [];
        this.#columns = [];
        this.#planning = null;
        const { view, formats } = this;
        const rows = viewRows(view, this.time, this.options);

        this.title.textContent = {
            month: () => formats.month.format(this.time),
            week: () => formats.period.formatRange(rows[0][0], rows[0][rows[0].length - 1]),
            day: () => formats.day.format(rows[0][0]),
            list: () => formats.month.format(this.time),
            planning: () => formats.period.formatRange(rows[0][0], rows[0][rows[0].length - 1]),
        }[view]();
        for (const [name, element] of this.viewButtons) {
            element.setAttribute('aria-pressed', String(name === view));
        }

        const focused = document.activeElement;
        const key = this.body.contains(focused) ? /** @type {HTMLElement} */ (focused).dataset.crenoKey : undefined;
        if (view === 'month') {
            this.#scroller = null;
            this.body.replaceChildren(this.#monthView(rows));
        } else if (view === 'list') {
            this.#scroller = null;
            this.#renderList(rows[0], samePeriod);
        } else if (view === 'planning') {
            this.#renderPlanning(rows[0], samePeriod);
        } else {
            this.#renderTimeView(rows[0], samePeriod);
        }
        if (key !== undefined) {
            // The events were loaded again: the keyboard stays at the same place
            const elements = /** @type {NodeListOf<HTMLElement>} */ (this.body.querySelectorAll('[data-creno-key]'));
            const element = [...elements].find(({ dataset }) => dataset.crenoKey === key);
            // The event may be gone, or hidden behind "+2 more"
            (element ?? this.title).focus({ preventScroll: true });
        }
        this.#dayDialog.refresh();
    }

    /** @param {WallTime[][]} rows */
    #monthView(rows) {
        const { formats } = this;

        return h(
            'div',
            { class: 'creno-month', style: { '--creno-columns': rows[0].length } },
            // Each day already has its full date as a name
            h('div', { class: 'creno-month__head', 'aria-hidden': 'true' }, ...rows[0].map((day) => h('span', { text: formats.weekday.format(day) }))),
            ...rows.map((days) => this.#monthWeek(days)),
        );
    }

    /** @param {WallTime[]} days */
    #monthWeek(days) {
        const month = new Date(this.time).getUTCMonth();
        const { segments, hidden } = layoutRows(this.#shownEvents(), days, MONTH_ROWS);
        const lines = Math.max(MONTH_ROWS, ...segments.map(({ row }) => row + 1));

        const cells = days.map((day, index) => ({
            day,
            element: h(
                'div',
                {
                    class: classes('creno-day', {
                        'creno-day--outside': new Date(day).getUTCMonth() !== month,
                        'creno-day--today': day === this.today,
                    }),
                    style: { 'grid-column': index + 1 },
                },
                this.#dayName(day, [h('span', { class: 'creno-day__number', text: this.formats.number.format(new Date(day).getUTCDate()) })]),
            ),
        }));
        this.#columns.push(...cells);
        const week = h(
            'div',
            { class: 'creno-week', style: { '--creno-lines': lines } },
            ...cells.map(({ element }) => element),
            ...segments.map((segment) => this.#rowEvent(segment, 2)),
            ...hidden.flatMap((count, index) => (count === 0 ? [] : [
                button({
                    class: 'creno-more',
                    'aria-haspopup': 'dialog',
                    text: moreLabel(this.labels, count, this.formats.locale),
                    'data-count': `+${count}`,
                    'data-creno-key': `more:${days[index]}`,
                    style: { 'grid-column': index + 1, 'grid-row': lines + 2 },
                }, () => this.#showAll(days[index]), srOnly(`, ${this.formats.day.format(days[index])}`)),
            ])),
        );
        this.#rows.push({ days, element: week, firstLine: 2, lines });

        return week;
    }

    /**
     * List view: only the days that have events. They cannot be moved, there is no grid to drop them on.
     *
     * @param {WallTime[]} days
     * @param {boolean} samePeriod
     */
    #renderList(days, samePeriod) {
        const { formats } = this;
        const position = samePeriod ? this.body.querySelector('.creno-list')?.scrollTop : undefined;
        const groups = layoutList(this.#shownEvents(), days, this.options.dailyHours);
        const elements = groups.map(({ day, segments }) => h(
            'div',
            { class: classes('creno-list__day', { 'creno-day--today': day === this.today }) },
            this.#dayName(day, [
                h('span', { class: 'creno-day__number', text: formats.number.format(new Date(day).getUTCDate()) }),
                h('span', { class: 'creno-head__weekday', text: formats.weekday.format(day) }),
            ]),
            h('div', { class: 'creno-list__events' }, ...segments.map((segment) => this.#listEvent(segment))),
        ));
        const list = h(
            'div',
            { class: 'creno-list', 'data-creno-key': 'list', tabindex: 0, role: 'group', 'aria-label': this.title.textContent },
            ...elements,
            ...(elements.length === 0 && this.#complete ? [h('p', { class: 'creno-list__empty', text: this.labels.noEvents })] : []),
        );
        this.body.replaceChildren(list);
        // Starts with today, or with the next day that has events
        const next = days.includes(this.today) ? groups.findIndex(({ day }) => day >= this.today) : 0;
        list.scrollTop = position || (next > 0 ? elements[next].offsetTop : 0);
    }

    /**
     * Event of the list view, or of the window of a day. There is no grid to drop it on.
     *
     * @param {{ event: DisplayedEvent, day: WallTime, isStart: boolean, isEnd: boolean }} segment
     */
    #listEvent(segment) {
        const { event, day, isStart, isEnd } = segment;
        const { time } = this.formats;
        let text = this.labels.allDay;
        if (this.options.dailyHours && !isLong(event, true) && day <= lastWorkingDay(event)) {
            text = this.#dailyHours(event);
        } else if (!event.allDay && isStart) {
            text = isEnd ? time.formatRange(event.start, event.end) : `${time.format(event.start)} –`;
        } else if (!event.allDay && isEnd) {
            text = `– ${time.format(event.end)}`;
        }
        const resource = this.#resourceName(event);

        return this.#event(segment, false, { class: 'creno-event' }, [
            h('span', { class: 'creno-event__time', text }),
            ' ',
            eventTitle(event),
            ...[resource, event.description].filter(Boolean).flatMap((detail) => [' ', h('span', { class: 'creno-event__description', text: detail })]),
        ], false);
    }

    /**
     * Planning view: one row for each resource.
     *
     * @param {WallTime[]} days
     * @param {boolean} samePeriod
     */
    #renderPlanning(days, samePeriod) {
        const openDays = '.creno-planning__row--open > .creno-planning__days';
        const previous = this.body.querySelector('.creno-scroller--planning');
        // From one week to the next, the same people stay on the screen
        const position = previous && { top: previous.scrollTop, left: previous.scrollLeft, open: previous.querySelector(openDays)?.scrollTop };
        const planning = planningView({
            days,
            today: this.today,
            events: this.#shownEvents(),
            resources: this.#resources,
            hidden: this.#hiddenResources,
            labels: this.labels,
            dayName: (day) => this.#weekDayName(day),
            eventElement: (segment) => this.#planningEvent(segment),
        });
        const scroller = h(
            'div',
            { class: 'creno-scroller creno-scroller--planning', 'data-creno-key': 'scroller', tabindex: 0, role: 'group', 'aria-label': this.title.textContent },
            planning.element,
        );
        this.#planning = planning;
        this.#columns = planning.rows;
        this.#scroller = scroller;
        this.body.replaceChildren(scroller);

        // The scrollbar of the events to assign must not shift their days
        const open = /** @type {HTMLElement} */ (scroller.querySelector(openDays));
        open.classList.toggle('creno-planning__days--scrolls', open.scrollHeight > open.clientHeight);
        open.style.setProperty('--creno-scrollbar', `${open.offsetWidth - open.clientWidth}px`);
        // An event moved with the keyboard must not stay under the top
        scroller.style.setProperty('--creno-top', `${planning.top.offsetHeight}px`);
        const heads = /** @type {HTMLElement[]} */ ([...scroller.querySelectorAll('.creno-head')]);
        const today = Math.max(0, days.indexOf(this.today));
        scroller.scrollTop = position?.top ?? 0;
        open.scrollTop = (samePeriod ? position?.open : undefined) ?? 0;
        scroller.scrollLeft = (samePeriod ? position?.left : undefined) ?? heads[today].offsetLeft - heads[0].offsetLeft;
    }

    /** @param {import('./layout.js').RowSegment} segment */
    #planningEvent(segment) {
        const { event, row, column, span, isStart, isEnd } = segment;

        return this.#event(segment, isEnd, {
            class: classes('creno-event', {
                'creno-event--long': span > 1,
                'creno-event--continues-before': !isStart,
                'creno-event--continues-after': !isEnd,
            }),
            style: { 'grid-column': `${column + 1} / span ${span}`, 'grid-row': row + 1 },
        }, [
            eventTitle(event),
            ' ',
            h('span', { class: 'creno-event__time', text: event.allDay ? this.labels.allDay : this.#dailyHours(event) }),
            ...(event.description ? [' ', h('span', { class: 'creno-event__description', text: event.description })] : []),
        ]);
    }

    /**
     * Hours of each day of an event: "8:00 – 16:00" for a mission of four days, "21:00 – 5:00" for a night.
     *
     * @param {DisplayedEvent} event
     */
    #dailyHours(event) {
        const { time } = this.formats;
        const end = event.end - lastWorkingDay(event) + startOfDay(event.start);

        // The end of a night is on another day: formatRange() would add the dates
        return startOfDay(end) === startOfDay(event.start)
            ? time.formatRange(event.start, end)
            : `${time.format(event.start)} – ${time.format(end)}`;
    }

    /**
     * Week and day views.
     *
     * @param {WallTime[]} days
     * @param {boolean} samePeriod
     */
    #renderTimeView(days, samePeriod) {
        const { formats, labels } = this;
        const { dailyHours } = this.options;
        // To read before the element leaves the page
        const position = this.#scroller?.isConnected && !this.#scroller.matches('.creno-scroller--planning') && { top: this.#scroller.scrollTop, left: this.#scroller.scrollLeft };
        const events = this.#shownEvents();
        /** @type {Column[]} */
        const columns = this.#timeColumns(days, events);
        const byResource = columns[0].resource !== undefined;
        const segments = layoutLongEvents(events.filter((event) => isLong(event, dailyHours)), columns, this.#resources);
        const lines = Math.max(1, ...segments.map(({ row }) => row + 1));
        const allDayRow = h(
            'div',
            { class: 'creno-allday__days', style: { '--creno-lines': lines } },
            ...columns.map(({ day }, index) => h('div', { class: classes('creno-allday__day', { 'creno-day--today': day === this.today }), style: { 'grid-column': index + 1 } })),
            ...segments.map((segment) => this.#rowEvent(segment, 1)),
        );
        const allDay = h('div', { class: classes('creno-allday', { 'creno-allday--scroll': lines > ALL_DAY_ROWS }) }, allDayRow);
        const hours = Array.from({ length: 23 }, (_, index) => h('span', {
            class: 'creno-hour',
            text: formats.hour.format((index + 1) * 60 * MINUTE),
            style: { top: percent((index + 1) * 60) },
        }));

        /** @type {string[]} */
        const widths = [];
        for (const column of columns) {
            const { day } = column;
            const parts = layoutColumns(events.filter((event) => isInColumn(event, column, this.#resources)), day, undefined, dailyHours);
            // Each of the events side by side keeps a readable width
            widths.push(`max(var(--creno-day-width), ${Math.max(1, ...parts.map((part) => part.columns))} * var(--creno-event-width))`);
            column.element = h(
                'div',
                { class: classes('creno-time__day', { 'creno-day--today': day === this.today }) },
                ...parts.map((segment) => this.#columnEvent(segment)),
            );
        }
        const heads = byResource
            ? columns.map((column) => this.#resourceHead(column, events))
            : days.map((day) => h(
                'div',
                { class: classes('creno-head', { 'creno-day--today': day === this.today }) },
                this.#weekDayName(day),
            ));
        const scroller = h(
            'div',
            { class: 'creno-scroller', 'data-creno-key': 'scroller', tabindex: 0, role: 'group', 'aria-label': this.title.textContent },
            h(
                'div',
                { class: `creno-time creno-time--${byResource ? 'resources' : this.view}`, style: { '--creno-columns': columns.length, ...(byResource ? resourceWidths(widths) : {}) } },
                h(
                    'div',
                    { class: 'creno-time__top' },
                    // The title already gives the date of the day view
                    ...(this.view === 'day' && !byResource ? [] : [h('div', { class: 'creno-time__side' }), h('div', { class: 'creno-heads' }, ...heads)]),
                    h('div', { class: 'creno-time__side creno-allday__label', text: labels.allDay }),
                    allDay,
                ),
                h(
                    'div',
                    { class: 'creno-time__body' },
                    h('div', { class: 'creno-time__side', 'aria-hidden': 'true' }, ...hours),
                    h('div', { class: 'creno-time__days' }, ...columns.map(({ element }) => /** @type {HTMLElement} */ (element))),
                ),
            ),
        );
        // From one day to the next, the same resources stay on the screen
        const sameColumns = samePeriod || (byResource && this.#scroller?.querySelector('.creno-time--resources') != null);
        this.#scroller = scroller;
        this.#columns = columns;
        this.#rows = [{ days, element: allDayRow, firstLine: 1, lines, columns }];
        this.body.replaceChildren(scroller);
        this.#updateNow();

        // The scrollbar of the "all day" zone must not shift its columns
        allDay.style.setProperty('--creno-scrollbar', `${allDay.offsetWidth - allDay.clientWidth}px`);
        const body = /** @type {HTMLElement} */ (scroller.querySelector('.creno-time__body'));
        // The texts of the tall events stop under the names of the days
        body.style.setProperty('--creno-top-height', `${/** @type {HTMLElement} */ (scroller.querySelector('.creno-time__top')).offsetHeight}px`);
        const [hour, minute] = this.options.scrollTime.split(':').map(Number);
        scroller.scrollTop = position?.top ?? ((hour * 60 + minute) / DAY_MINUTES) * body.offsetHeight - SCROLL_MARGIN;
        // On a small screen, the week scrolls sideways: start with today
        const first = /** @type {HTMLElement} */ (columns[0].element);
        const today = (columns.find(({ day }) => day === this.today)?.element ?? first).offsetLeft - first.offsetLeft;
        scroller.scrollLeft = sameColumns ? position?.left ?? today : today;
    }

    /**
     * Columns of the week and day views: the days or, in the day view, the resources.
     *
     * @param {WallTime[]} days
     * @param {DisplayedEvent[]} events
     * @returns {Column[]}
     */
    #timeColumns(days, events) {
        if (this.view !== 'day' || this.#resources.size === 0) {
            return days.map((day) => ({ day }));
        }
        const [day] = days;
        /** @type {Column[]} */
        const columns = [...this.#resources.values()]
            .filter(({ id }) => !this.#hiddenResources.has(id))
            .map((resource) => ({ day, resource }));
        // No event disappears because its resource is missing, or is not in the list
        const others = { day, resource: null };
        if (events.some((event) => isInColumn(event, others, this.#resources) && layoutRows([event], days).segments.length > 0)) {
            columns.push(others);
        }

        return columns.length === 0 ? [{ day }] : columns;
    }

    /**
     * Name of a day above its column.
     *
     * @param {WallTime} day
     */
    #weekDayName(day) {
        const { formats } = this;

        return this.#dayName(day, [
            h('span', { class: 'creno-head__weekday', text: formats.weekday.format(day) }),
            h('span', { class: 'creno-day__number', text: formats.number.format(new Date(day).getUTCDate()) }),
        ]);
    }

    /**
     * @param {Column} column
     * @param {DisplayedEvent[]} events
     */
    #resourceHead(column, events) {
        const resource = column.resource ?? null;
        const title = resource?.title ?? this.#noResourceName(events.filter((event) => isInColumn(event, column, this.#resources)));

        return h(
            'div',
            { class: 'creno-head creno-head--resource', title },
            ...(resource === null ? [] : [colorDot(resource.color)]),
            h('span', { class: 'creno-head__resource', text: title }),
        );
    }

    /**
     * Event of the month view or of the "all day" row.
     *
     * @param {import('./layout.js').RowSegment} segment
     * @param {number} firstLine
     */
    #rowEvent(segment, firstLine) {
        const { event, row, column, span, isStart, isEnd } = segment;
        const title = eventTitle(event);
        // Inside the title: in the week view, they stay together when a long event is scrolled out
        title.append(...this.#resourceLabel(event));

        return this.#event(segment, isEnd && event.allDay, {
            class: classes('creno-event', {
                // For the themes: an event with a time, on one day
                'creno-event--single': !event.allDay && isStart && isEnd && span === 1,
                'creno-event--continues-before': !isStart,
                'creno-event--continues-after': !isEnd,
            }),
            style: { 'grid-column': `${column + 1} / span ${span}`, 'grid-row': row + firstLine },
        }, [
            ...(event.allDay || !isStart ? [] : [h('span', { class: 'creno-event__time', text: this.formats.time.format(event.start) }), ' ']),
            title,
        ]);
    }

    /**
     * Event of the time grid.
     *
     * @param {import('./layout.js').ColumnSegment} segment
     */
    #columnEvent(segment) {
        const { event, top, height, column, span, columns, isStart, isEnd } = segment;
        const texts = [
            eventTitle(event),
            ...this.#resourceLabel(event),
            ' ',
            h('span', { class: 'creno-event__time', text: this.options.dailyHours ? this.#dailyHours(event) : this.formats.time.formatRange(event.start, event.end) }),
            ...(event.description ? [' ', h('span', { class: 'creno-event__description', text: event.description })] : []),
        ];

        return this.#event(segment, isEnd, {
            class: classes('creno-event creno-event--timed', {
                'creno-event--short': height < SHORT_EVENT,
                'creno-event--continues-before': !isStart,
                'creno-event--continues-after': !isEnd,
            }),
            style: {
                top: percent(top),
                height: percent(height),
                'inset-inline-start': `${(column / columns) * 100}%`,
                width: `${(span / columns) * 100}%`,
            },
        }, height < TALL_EVENT ? texts : [h('div', { class: 'creno-event__texts' }, ...texts)]);
    }

    /**
     * A link when the event has a page, a button otherwise. Not a <button>: Firefox would not see the mouse on its handle.
     *
     * @param {{ event: DisplayedEvent, row?: number }} segment
     * @param {boolean} hasEnd whether the end of the event can be dragged here
     * @param {import('./dom.js').Attributes} attributes
     * @param {(Node|string)[]} children
     * @param {boolean} [movable]
     */
    #event(segment, hasEnd, attributes, children, movable = this.#isMovable(segment.event)) {
        const { event } = segment;
        const saving = this.#saving.has(event.id);
        const place = [this.#placeText(event), event.series && this.labels.repeats].filter(Boolean).join(', ');
        const href = safeUrl(event.url);
        const element = h(href === null ? 'div' : 'a', {
            ...attributes,
            class: classes(attributes.class, { 'creno-event--movable': movable, 'creno-event--saving': saving }),
            'aria-busy': saving ? 'true' : null,
            'aria-keyshortcuts': movable ? 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight' : null,
            role: href === null ? 'button' : null,
            tabindex: href === null ? 0 : null,
            href,
            'data-turbo-frame': href === null ? null : this.options.frame ?? null,
            // The browser would drag the link itself
            draggable: movable && href !== null ? 'false' : null,
            'data-creno-key': `event:${event.id}`,
            title: [event.title, place, event.description].filter(Boolean).join('\n'),
        }, ...children, srOnly(`, ${place}`), ...(movable && hasEnd ? [h('span', { class: 'creno-event__resize', 'aria-hidden': 'true' })] : []));
        this.#segments.set(element, segment);
        const color = event.color ?? this.#resources.get(event.resource ?? '')?.color;
        if (color) {
            element.style.setProperty('--creno-event-color', color);
        }

        return element;
    }

    /** @param {import('./move.js').Period} period */
    #periodText({ start, end, allDay }) {
        return allDay
            ? this.formats.day.formatRange(start, Math.max(start, end - 1))
            : this.formats.dateTime.formatRange(start, end);
    }

    /** @param {Place} place */
    #placeText(place) {
        return [this.#periodText(place), this.#resourceName(place)].filter(Boolean).join(', ');
    }

    /**
     * Name of the last column of the day view: the same as in the planning, when its events are only to assign.
     *
     * @param {DisplayedEvent[]} events
     */
    #noResourceName(events) {
        const isOpen = this.options.views.includes('planning') && events.every(({ resource }) => resource === undefined);

        return isOpen ? this.labels.unassigned : this.labels.noResource;
    }

    /**
     * Name of the person or of the room. An event without one is to assign when there is a planning, except in the day view,
     * where its column already has a name.
     *
     * @param {{ resource?: string }} place
     * @returns {string|undefined}
     */
    #resourceName({ resource }) {
        const isOpen = resource === undefined && this.view !== 'day' && this.options.views.includes('planning');

        return isOpen ? this.labels.unassigned : this.#resources.get(resource ?? '')?.title;
    }

    /**
     * Shown with the title in the month and week views: the other ones have a row, a column or a line for it.
     *
     * @param {DisplayedEvent} event
     * @returns {(Node|string)[]}
     */
    #resourceLabel(event) {
        const name = this.view === 'day' ? undefined : this.#resourceName(event);

        return name === undefined ? [] : [' ', h('span', { class: 'creno-event__description creno-event__resource', text: name })];
    }

    /**
     * Name of a day: a button when it can be opened. Screen readers get the full date.
     *
     * @param {WallTime} day
     * @param {Node[]} children what is displayed
     */
    #dayName(day, children) {
        const attributes = { class: 'creno-day__name', 'aria-current': day === this.today ? 'date' : null };
        const content = [h('span', { class: 'creno-day__text', 'aria-hidden': 'true' }, ...children), srOnly(this.formats.day.format(day))];

        return this.#detailedView() === null
            ? h('span', attributes, ...content)
            : button({ ...attributes, 'data-creno-key': `day:${day}` }, () => this.#openDay(day), ...content);
    }

    /**
     * View that shows more details than the current one.
     *
     * @returns {View|null}
     */
    #detailedView() {
        const candidates = /** @type {View[]} */ (this.view === 'month' ? ['day', 'week'] : ['day']);

        return candidates.find((view) => view !== this.view && this.options.views.includes(view)) ?? null;
    }

    /**
     * Opens a day in a more detailed view.
     *
     * @param {WallTime} day
     */
    #openDay(day) {
        this.show(this.#detailedView() ?? this.view, day);
        // The button that had the focus is gone
        this.title.focus({ preventScroll: true });
    }

    /**
     * Month view: all the events of a day, without leaving the month.
     *
     * @param {WallTime} day
     */
    #showAll(day) {
        this.#dayDialog.open({
            name: this.formats.day.format(day),
            cell: () => this.#columns.find((column) => column.day === day)?.element,
            events: () => layoutList(this.#shownEvents(), [day], this.options.dailyHours).flatMap(({ segments }) => segments.map((segment) => {
                const element = this.#listEvent(segment);
                element.addEventListener('click', (click) => {
                    this.#clickEvent(click);
                    // With these keys, the browser opens the link in another tab
                    if (!click.ctrlKey && !click.metaKey && !click.shiftKey && !click.altKey) {
                        this.#dayDialog.close();
                    }
                });
                element.addEventListener('keydown', (press) => this.#pressEvent(press));

                return element;
            })),
            onOpen: this.options.views.includes('day') ? () => this.#openDay(day) : null,
            onClose: () => {
                // The browser gives the focus back to the button, unless the events were drawn again since
                if (document.activeElement === null || document.activeElement === document.body) {
                    const more = /** @type {HTMLElement|null} */ (this.body.querySelector(`[data-creno-key="more:${day}"]`));
                    (more ?? this.title).focus({ preventScroll: true });
                }
            },
        });
    }

    // ---------- Clicks and new events ----------

    /** @param {MouseEvent} click */
    #clickEvent(click) {
        const element = /** @type {Element} */ (click.target).closest('.creno-event');
        const segment = element && this.#segments.get(element);
        // With these keys, the browser opens the link in another tab
        if (segment && !click.ctrlKey && !click.metaKey && !click.shiftKey && !click.altKey) {
            this.options.onEventClick?.(toData(segment.event), click);
        }
    }

    /**
     * Enter and Space on an event that is not a link.
     *
     * @param {KeyboardEvent} press
     */
    #pressEvent(press) {
        const target = /** @type {HTMLElement} */ (press.target);
        if ((press.key === 'Enter' || press.key === ' ') && target.matches('.creno-event[role=button]')) {
            // Space would scroll
            press.preventDefault();
            target.click();
        }
    }

    /** Slot of the "New" button. */
    #nextPeriod() {
        const month = startOfMonth(this.time);
        // The month view also shows some days of the months around it
        const days = viewRows(this.view, this.time, this.options).flat()
            .filter((day) => this.view !== 'month' || startOfMonth(day) === month);

        return nextPeriod(days, this.now(), this.options);
    }

    /** @param {Place} period */
    #select(period) {
        this.options.onSelect?.(formatPeriod(period));
    }

    /** @param {Drag} drag */
    #clickSlot({ type, from }) {
        if (type === 'select') {
            this.#select({ ...this.#chosenPeriod(from, null), resource: from.column.resource?.id });
        }
    }

    /**
     * Slot of a new event.
     *
     * @param {import('./move.js').Slot} from
     * @param {import('./move.js').Slot|null} to null for a click
     */
    #chosenPeriod(from, to) {
        return (this.#planning ? selectDays : selectPeriod)(from, to, this.options);
    }

    // ---------- Moves ----------

    /** Events at their new place, even before the answer of the server, without the ones of the hidden resources. */
    #shownEvents() {
        const events = this.#saving.size === 0 ? this.#events : this.#events.map((event) => ({ ...event, ...this.#saving.get(event.id) }));

        return this.#hiddenResources.size === 0 ? events : events.filter(({ resource }) => !this.#hiddenResources.has(resource ?? ''));
    }

    /** @param {DisplayedEvent} event */
    #isMovable(event) {
        return this.#canMove(event) && !this.#saving.has(event.id);
    }

    /** @param {DisplayedEvent} event */
    #canMove(event) {
        return this.view !== 'list' && Boolean(event.moveUrl) && this.options.onChange !== undefined;
    }

    #cancelDrag() {
        this.#gesture.cancel();
        this.#keys.cancel();
    }

    /**
     * @param {PointerEvent} pointer
     * @returns {Drag|null}
     */
    #grab(pointer) {
        const target = /** @type {Element} */ (pointer.target);
        const element = /** @type {HTMLElement|null} */ (target.closest('.creno-event'));
        const segment = element && this.#segments.get(element);
        if (!segment || !this.#isMovable(segment.event)) {
            return null;
        }

        return {
            type: this.#isOnHandle(pointer, element) ? 'resize' : 'move',
            event: segment.event,
            from: this.#slotAt({ x: pointer.clientX, y: pointer.clientY }, segment.row !== undefined),
            line: segment.row ?? 0,
            period: null,
            preview: [],
        };
    }

    /**
     * Whether the end of the event is under the pointer. A finger is less precise, but a small event must still be movable.
     *
     * @param {PointerEvent} pointer
     * @param {HTMLElement} element
     */
    #isOnHandle(pointer, element) {
        const handle = element.querySelector('.creno-event__resize');
        if (handle === null || pointer.pointerType !== 'touch') {
            return handle?.contains(/** @type {Node} */ (pointer.target)) ?? false;
        }
        const rect = handle.getBoundingClientRect();
        const { width, height } = element.getBoundingClientRect();
        const [size, distance] = element.matches('.creno-event--timed')
            ? [height, Math.abs(pointer.clientY - rect.top)]
            : [width, Math.abs(pointer.clientX - rect.left)];

        return size > 2 * TOUCH_HANDLE && distance < TOUCH_HANDLE;
    }

    /**
     * @param {Element} target
     * @returns {'start'|'wait'|null}
     */
    #grabWithKeys(target) {
        const segment = this.#segments.get(target);
        if (!segment || !this.#canMove(segment.event)) {
            return null;
        }
        if (this.#drag !== null || !this.#isMovable(segment.event)) {
            return 'wait';
        }
        this.#startDrag({ type: 'move', event: segment.event, from: null, line: segment.row ?? 0, period: null, preview: [] });

        return 'start';
    }

    /** @param {{ x: number, y: number, resize: boolean }} step */
    #step({ x, y, resize }) {
        const drag = /** @type {Drag} */ (this.#drag);
        const period = /** @type {Place} */ (drag.period);
        const columns = this.#dropColumns(drag);
        const byResource = columns[0].resource !== undefined;
        const isPlanning = this.view === 'planning';
        const right = getComputedStyle(this.body).direction === 'rtl' ? -x : x;
        const options = { ...this.options, days: viewRows(this.view, this.time, this.options).flat(), isMonth: this.view === 'month' || isPlanning };
        const { start, end, allDay } = isPlanning && resize
            ? stepDays({ ...drag.event, ...period }, right || y, options)
            : stepPeriod(period, { x: byResource && !isPlanning ? 0 : right, y: isPlanning ? 0 : y, resize }, options);
        const next = { start, end, allDay, resource: period.resource };
        // The resources are side by side in the day view, and under each other in the planning
        const shift = isPlanning ? y : right;
        if (byResource && shift !== 0 && !resize) {
            const index = columns.findIndex((column) => isInColumn(period, column, this.#resources));
            next.resource = resourceAfterDrop(drag.event, columns[index + shift] ?? columns[index]);
        }
        // A night of the Sunday before ends on Monday, but the planning does not show it
        if (isSamePeriod(next, period) || (this.#planning && layoutPlanning([{ ...drag.event, ...next }], this.#planning.days).segments.length === 0)) {
            return;
        }
        drag.period = next;
        this.#drawPreview(drag);
        drag.preview[0]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        // The day only when it changes: the time comes first
        const sameDay = !isPlanning && !next.allDay && startOfDay(next.start) === startOfDay(period.start);
        if (next.resource !== period.resource) {
            const other = !isPlanning ? this.#noResourceName([drag.event]) : next.resource === undefined ? this.labels.unassigned : this.labels.otherResources;
            this.#announce(this.#resources.get(next.resource ?? '')?.title ?? other);
        } else {
            this.#announce(sameDay ? this.formats.time.formatRange(next.start, next.end) : this.#periodText(next));
        }
    }

    /** @param {string} text */
    #announce(text) {
        this.#status.textContent = text;
    }

    /**
     * Nothing on the screen tells that the keyboard moves an event: said once by screen readers.
     *
     * @param {FocusEvent} focus
     */
    #giveHelp(focus) {
        const segment = this.#segments.get(/** @type {Element} */ (focus.target));
        if (!this.#helpGiven && segment && this.#isMovable(segment.event)) {
            this.#helpGiven = true;
            this.#announce(this.labels.moveHelp);
        }
    }

    /**
     * Empty place where a new event can be drawn.
     *
     * @param {PointerEvent} pointer
     * @returns {Drag|null}
     */
    #grabSlot(pointer) {
        const target = /** @type {Element} */ (pointer.target);
        const cell = target.closest('.creno-day, .creno-allday__day, .creno-time__day, .creno-planning__day');
        if (!this.options.onSelect || cell === null || target.closest('.creno-event, button') !== null) {
            return null;
        }
        const from = this.#slotAt({ x: pointer.clientX, y: pointer.clientY }, !cell.matches('.creno-time__day'));
        if (from.column.isOpen === false && from.column.resource === null) {
            // Row of the unknown resources: nobody to give the event to
            return null;
        }

        return {
            type: 'select',
            event: { id: '', title: this.labels.new, ...this.#chosenPeriod(from, null), resource: from.column.resource?.id },
            from,
            line: 0,
            period: null,
            preview: [],
        };
    }

    /**
     * Columns where an event can be dropped. In the day view, the one of the events without a resource only takes back its
     * own: it is not always there. In the planning, the row of the events to assign takes them all: someone may withdraw.
     *
     * @param {Drag} drag
     */
    #dropColumns({ type, event }) {
        return this.#columns.filter((column) => type !== 'move' || column.resource !== null || column.isOpen || isInColumn(event, column, this.#resources));
    }

    /**
     * Place under a point, or the nearest one.
     *
     * @param {{ x: number, y: number }} point
     * @param {boolean} [inRow] whether to look in the "all day" row; by default, it depends on the point
     * @param {Column[]} [columns] where to look
     * @returns {import('./move.js').Slot & { column: Column }}
     */
    #slotAt({ x, y }, inRow, columns = this.#columns) {
        if (this.#planning) {
            return planningSlot({ x, y }, this.#planning, columns);
        }
        let nearest = { distance: Infinity, column: columns[0], rect: /** @type {DOMRect|null} */ (null) };
        for (const column of columns) {
            const rect = /** @type {HTMLElement} */ (column.element).getBoundingClientRect();
            const distance = Math.hypot(
                Math.max(rect.left - x, 0, x - rect.right),
                // In the time grid, the columns have the same height
                this.view === 'month' ? Math.max(rect.top - y, 0, y - rect.bottom) : 0,
            );
            if (distance < nearest.distance) {
                nearest = { distance, column, rect };
            }
        }
        const { column, rect } = nearest;
        const { day } = column;
        if (this.view === 'month' || rect === null || (inRow ?? y < this.#rows[0].element.parentElement.getBoundingClientRect().bottom)) {
            return { day, minutes: null, column };
        }

        return { day, minutes: Math.min(Math.max((y - rect.top) / rect.height, 0), 1) * DAY_MINUTES, column };
    }

    /** @param {Drag} drag */
    #startDrag(drag) {
        this.#drag = drag;
        this.hideError('close');
        this.root.classList.add(DRAG_CLASSES[drag.type]);
        // The event may be cut in several parts
        for (const element of this.body.querySelectorAll('.creno-event')) {
            element.classList.toggle('creno-event--dragged', this.#segments.get(element)?.event === drag.event);
        }
        // A long press and the keyboard start without a move
        const { start, end, allDay, resource } = drag.event;
        drag.period = { start, end, allDay, resource };
        this.#drawPreview(drag);
    }

    /**
     * @param {Drag} drag
     * @param {{ x: number, y: number }} point
     */
    #dragTo(drag, point) {
        const { left, right, top, bottom } = this.body.getBoundingClientRect();
        const inside = point.x > left - EDGE && point.x < right + EDGE && point.y > top - EDGE && point.y < bottom + EDGE;
        let period = null;
        if (inside) {
            // Only a move can go from the hours to the "all day" row
            const to = this.#slotAt(point, drag.type === 'move' ? undefined : drag.from.minutes === null, this.#dropColumns(drag));
            period = {
                move: () => ({ ...movePeriod(drag.event, drag.from, to, this.options), resource: resourceAfterDrop(drag.event, to.column) }),
                resize: () => ({ ...(this.#planning ? resizeDays(drag.event, (to.day - drag.from.day) / DAY) : resizePeriod(drag.event, drag.from, to, this.options)), resource: drag.event.resource }),
                select: () => ({ ...this.#chosenPeriod(drag.from, to), resource: drag.event.resource }),
            }[drag.type]();
        }
        if (isSamePeriod(period, drag.period)) {
            return;
        }
        drag.period = period;
        this.#drawPreview(drag);
    }

    /**
     * Draws the event where it would be dropped. The others do not move.
     *
     * @param {Drag} drag
     */
    #drawPreview(drag) {
        for (const element of drag.preview) {
            element.remove();
        }
        drag.preview = [];
        if (drag.period === null) {
            return;
        }

        const event = { ...drag.event, ...drag.period };
        /** @type {(parent: HTMLElement, element: HTMLElement) => void} */
        const add = (parent, element) => {
            element.classList.add('creno-event--preview');
            element.setAttribute('aria-hidden', 'true');
            element.setAttribute('tabindex', '-1');
            element.removeAttribute('data-creno-key');
            parent.append(element);
            drag.preview.push(element);
        };
        if (this.#planning) {
            const { segments } = layoutPlanning([event], this.#planning.days);
            for (const column of this.#columns.filter((other) => isInColumn(event, other, this.#resources))) {
                const parent = /** @type {HTMLElement} */ (column.element);
                for (const segment of segments) {
                    const element = this.#planningEvent(segment);
                    // The row of the events to assign may have scrolled
                    element.style.top = `${parent.scrollTop}px`;
                    add(parent, element);
                }
            }
            return;
        }
        const { dailyHours } = this.options;
        if (this.view !== 'month' && !isLong(event, dailyHours)) {
            for (const column of this.#columns.filter((other) => isInColumn(event, other, this.#resources))) {
                layoutColumns([event], column.day, undefined, dailyHours).forEach((segment) => add(/** @type {HTMLElement} */ (column.element), this.#columnEvent(segment)));
            }
            return;
        }
        for (const { days, columns, element, firstLine, lines } of this.#rows) {
            const row = Math.min(drag.line, lines - 1);
            const segments = columns ? layoutLongEvents([event], columns, this.#resources) : layoutRows([event], days).segments;
            segments.forEach((segment) => add(element, this.#rowEvent({ ...segment, row }, firstLine)));
        }
    }

    /**
     * Scrolls the hours, or the days on a small screen, when the pointer is near an edge.
     *
     * @param {{ x: number, y: number }} point
     */
    #scrollNear({ x, y }) {
        if (this.#scroller === null) {
            return;
        }
        const frame = this.#scroller.getBoundingClientRect();
        // The hours are under the "all day" row, and the days after the names of the hours
        const top = (this.#planning?.top ?? this.#rows[0].element.parentElement).getBoundingClientRect().bottom;
        const side = /** @type {HTMLElement} */ (this.#scroller.querySelector('.creno-time__side, .creno-planning__side')).getBoundingClientRect();
        const isRtl = side.left > frame.left + frame.width / 2;
        /** Pixels for a frame: faster near the edge. */
        const speed = (value, min, max) => (value < min + EDGE ? -Math.min(min + EDGE - value, EDGE) : Math.max(0, Math.min(value - max + EDGE, EDGE))) / 4;

        // Above the hours, the event goes to the "all day" row
        if (y > top) {
            this.#scroller.scrollTop += speed(y, top, frame.bottom);
        }
        if (this.#scroller.scrollWidth > this.#scroller.clientWidth) {
            this.#scroller.scrollLeft += speed(x, isRtl ? frame.left : side.right, isRtl ? side.left : frame.right);
        }
    }

    /**
     * @param {Drag} drag
     * @param {boolean} dropped
     */
    #endDrag(drag, dropped) {
        this.#drag = null;
        this.root.classList.remove(DRAG_CLASSES[drag.type]);
        if (drag.type === 'select') {
            this.#render();
            if (dropped && drag.period !== null) {
                this.#select(drag.period);
            }
        } else if (dropped && drag.period !== null && !isSamePeriod(drag.period, drag.event)) {
            this.#change(drag.event, drag.period);
        } else {
            if (!dropped) {
                this.#announce(this.labels.moveCanceled);
            }
            this.#render();
        }
    }

    /**
     * Shows the event at its new place right away, then saves it.
     *
     * @param {DisplayedEvent} event
     * @param {Place} period
     */
    async #change(event, period) {
        this.#saving.set(event.id, period);
        this.#render();
        const change = event.series ? await this.#chooseOccurrences(event, period) : period;
        if (change === null) {
            this.#saving.delete(event.id);
            this.#announce(this.labels.moveCanceled);
            this.#render();
            return;
        }
        let saved = true;
        try {
            await this.options.onChange?.(toData(event), formatPeriod(change));
        } catch {
            // Without its new dates, the event goes back to its place. onChange() has told why
            saved = false;
        }
        this.#saving.delete(event.id);
        if (saved) {
            // The events may have been loaded again in the meantime
            this.#events = this.#events.map((other) => (other.id === event.id ? { ...other, ...period } : other));
        }
        this.#announce(saved ? this.labels.moveSaved.replace('{event}', () => `${event.title}, ${this.#placeText(period)}`) : '');
        this.#render();
    }

    /**
     * @param {DisplayedEvent} event occurrence of a recurring event
     * @param {Place} period
     * @returns {Promise<Place & { occurrence?: string }|null>} dates of the occurrence or of the series; null when the user
     *     gives up
     */
    async #chooseOccurrences(event, period) {
        const { id, start, end } = /** @type {{ id: string, start: string, end: string }} */ (event.series);
        const series = seriesPeriod(event, period, { id, start: parse(start), end: parse(end) });
        const choice = await this.#seriesDialog.ask(event.title, this.#placeText(period), series !== null);
        if (choice === null || this.#destroyed) {
            return null;
        }

        return choice === 'one' ? { ...period, occurrence: event.occurrence } : { ...series, resource: period.resource };
    }

    // ---------- Current time ----------

    #scheduleTick() {
        this.#timer = setTimeout(() => {
            const today = startOfDay(this.now());
            if (today === this.today) {
                this.#updateNow();
            } else {
                this.today = today;
                this.#render();
            }
            this.#scheduleTick();
        }, MINUTE - (Date.now() % MINUTE));
    }

    #updateNow() {
        this.#nowLine.remove();
        if (this.view !== 'month' && this.view !== 'planning') {
            this.#nowLine.style.setProperty('top', percent((this.now() - this.today) / MINUTE));
            const column = this.#columns.find(({ day }) => day === this.today);
            // With resources, all the columns are today
            (column?.resource === undefined ? column?.element : column.element?.parentElement)?.append(this.#nowLine);
        }
    }
}

/**
 * @param {{ resource?: string }} event
 * @param {Column} column
 * @param {Map<string, ResourceData>} resources
 */
function isInColumn(event, { resource, isOpen }, resources) {
    if (resource === undefined) {
        return true;
    }
    if (resource === null && isOpen !== undefined && isOpen !== (event.resource === undefined)) {
        return false;
    }

    return resource === null ? !resources.has(event.resource ?? '') : event.resource === resource.id;
}

/**
 * @param {DisplayedEvent} event
 * @param {Column} column
 * @returns {string|undefined}
 */
function resourceAfterDrop(event, { resource, isOpen }) {
    if (isOpen) {
        return undefined;
    }

    return resource ? resource.id : event.resource;
}

/**
 * Widths of the columns of the resources: at least the given ones, and the free space is shared.
 *
 * @param {string[]} widths
 */
function resourceWidths(widths) {
    return { '--creno-tracks': widths.map((width) => `minmax(${width}, 1fr)`).join(' '), '--creno-widths': widths.join(' + ') };
}

/**
 * Events of the "all day" row. An event never covers two resources, even if they are side by side.
 *
 * @param {DisplayedEvent[]} events
 * @param {Column[]} columns
 * @param {Map<string, ResourceData>} resources
 */
function layoutLongEvents(events, columns, resources) {
    if (columns[0].resource === undefined) {
        return layoutRows(events, columns.map(({ day }) => day)).segments;
    }

    return columns.flatMap((column, index) => layoutRows(events.filter((event) => isInColumn(event, column, resources)), [column.day])
        .segments.map((segment) => ({ ...segment, column: index })));
}

/**
 * @param {string} base
 * @param {Record<string, boolean>} modifiers
 */
function classes(base, modifiers) {
    return [base, ...Object.keys(modifiers).filter((name) => modifiers[name])].join(' ');
}

/**
 * @param {Place|null} first
 * @param {Place|null} second
 */
function isSamePeriod(first, second) {
    return first?.start === second?.start && first?.end === second?.end && first?.allDay === second?.allDay
        && first?.resource === second?.resource;
}

/** @param {DisplayedEvent} event */
function eventTitle({ title, series }) {
    return h('span', { class: 'creno-event__title' }, ...(series ? [icon('M2.5 8V6.5a3 3 0 0 1 3-3h8M11 1l2.5 2.5L11 6M13.5 8v1.5a3 3 0 0 1-3 3h-8M5 15l-2.5-2.5L5 10')] : []), title);
}

/** @param {number} minutes from midnight */
function percent(minutes) {
    return `${(minutes / DAY_MINUTES) * 100}%`;
}

/**
 * PHP already checks the URLs; this protects the pages that use the calendar without it.
 *
 * @param {string|undefined} url
 * @returns {string|null}
 */
function safeUrl(url) {
    if (!url) {
        return null;
    }
    try {
        return ['http:', 'https:'].includes(new URL(url, document.baseURI).protocol) ? url : null;
    } catch {
        return null;
    }
}

/**
 * Formats of the dates in the language of the page. The dates are held in UTC, see dates.js.
 *
 * @param {string} [language]
 */
function createFormats(language) {
    let locale = 'en';
    try {
        locale = Intl.DateTimeFormat.supportedLocalesOf(language)[0] ?? locale;
    } catch {
        // Invalid language: keep English, like the labels
    }
    /** @param {Intl.DateTimeFormatOptions} options */
    const format = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', calendar: 'gregory', ...options });

    return {
        locale,
        month: format({ month: 'long', year: 'numeric' }),
        period: format({ day: 'numeric', month: 'long', year: 'numeric' }),
        day: format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        dateTime: format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
        weekday: format({ weekday: 'short' }),
        hour: format({ hour: 'numeric' }),
        // Not hour and minute: "9:30" alone but "09:30 – 10:30" in French
        time: format({ timeStyle: 'short' }),
        number: new Intl.NumberFormat(locale),
    };
}

/**
 * Dates in the format of PHP.
 *
 * @param {Place & { occurrence?: string }} period
 * @returns {ChosenPeriod}
 */
function formatPeriod({ start, end, allDay, resource, occurrence }) {
    const format = allDay ? formatDate : formatDateTime;

    return {
        start: format(start),
        end: format(end),
        allDay,
        ...(resource === undefined ? {} : { resource }),
        ...(occurrence === undefined ? {} : { occurrence }),
    };
}

/**
 * Event as PHP has sent it, for the callbacks.
 *
 * @param {DisplayedEvent} event
 * @returns {EventData}
 */
function toData(event) {
    return { ...event, ...formatPeriod(event) };
}
