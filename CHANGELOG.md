# Changelog

The versions follow [semantic versioning](https://semver.org/). Before 1.0, a minor version (0.2, 0.3…) can change the API.

## 0.6.1 — 2026-12-29

To update: `composer update imamx95/creno-calendar`. **Recommended for every application with recurring events.**

### Security

- A request for a distant period could use all the memory of the server when the calendar has a recurring event. A series is now
  calculated near the period to show, and a period more than 100 years from now is a bad request (400).
- `Event::repeat()` refuses a rule with a `COUNT` greater than 10000.

### Fixed

- A rule without any date, such as February 30 with a large `INTERVAL`, no longer causes an error: it shows nothing.
- With the `theme` option, a calendar reached by a Turbo link could show the default look for a moment, and open lower than
  `scroll_time`, with the first events hidden. It now waits for the style sheet of the theme.
- With the `frame` option, when the session expired before a form was saved, the window closed as if the event had been saved,
  and the login page was never shown. The login page now takes the whole page, like any answer without the frame.

## 0.6.0 — 2026-12-29

To update: `composer require imamx95/creno-calendar:^0.6`, then `php bin/console cache:clear`.

### Added

- A `daily_hours` option, off by default, for shifts of several days. In the week and day views, an event from Monday 8:00 to
  Thursday 16:00 is in the grid each day from 8:00 to 16:00, and no longer at the top with the whole days. The list view and the
  window of a day show the same hours.
- Day view with the `resources` option: a column grows when several of its events are at the same time, so that each one stays
  readable. The `--creno-event-width` variable is the smallest width of these events, 110 pixels by default.
- Week and day views: the title and the hours of an event of two hours or more stay visible when its start is scrolled out.

### Changed

- Month and week views: with the `resources` option, the name of the resource follows the title of the event. When the planning
  view is offered, an event without a resource says “Unassigned”, also in the list view, and so does their column in the day view.
- Month view: "+2 more" opens a small window over the day, with all its events, and no longer leaves the month. A button leads
  to the day view, if it is offered. When only the month view is offered, the week is not unfolded any more.

## 0.5.0 — 2026-12-29

To update: `composer require imamx95/creno-calendar:^0.5`, then `php bin/console cache:clear`.

### Added

- A planning view for staff: one row for each resource and one column for each day of the week, with the events that nobody has
  yet at the top. A night stays on the day when it starts. It is not offered by default, and needs the `resources` option:
  `views: [week, planning]`. An event can go to another day, to another resource, or both, with the mouse, a finger or the
  keyboard (Alt + arrows). It keeps its hours. Back at the top, it no longer has a resource: `$change->resource` is `null`.
  Its end can be moved day by day, and a click or a drag on empty days opens the form with the person and the days.
- A `theme` option in `creno.yaml`: `trame`, `brise`, `encre`, `mosaique`, `bootstrap` or `tailwind`. No CSS to import any more, and
  a strict Content-Security-Policy accepts it. It needs AssetMapper; importing the CSS file still works.
- `CalendarResource::description()`: a second line under the name in this view, such as a job.

## 0.4.0 — 2026-12-28

To update: `composer require imamx95/creno-calendar:^0.4`, then `php bin/console cache:clear`.

### Added

- Four themes, each with its light and dark modes: Trame, Brise, Encre and Mosaïque. The default look does not change. See
  "Themes" in the README.

## 0.3.0 — 2026-12-28

To update: `composer require imamx95/creno-calendar:^0.3`, then `php bin/console cache:clear`. With an old cache, the calendar
can stay empty in development.

### Added

- Real time, with an optional Mercure hub: `creno_calendar(refresh_url: mercure('planning'))` loads the events again when the
  application publishes an update. The changes missed during a cut of the network are loaded too.
- A list view: the events of the month, day after day. It is not offered by default: `views: [month, week, day, list]`. The
  events can be opened there, but not moved.
- `calendarFile()` in `CalendarTrait`: the events as an iCalendar file, for Google Calendar, Outlook or Apple Calendar.
- `IcalReader` shows the events of an iCalendar file. It needs the optional `sabre/vobject` package.

### Fixed

- Events loaded between the press and the start of a move no longer cancel a long press, or lose a click.

## 0.2.0 — 2026-12-26

To update: `composer require imamx95/creno-calendar:^0.2`.

### Added

- A skill for coding assistants, in `skills/creno-calendar`: it guides them, and the beginners they help, from the installation
  to the conflicts between repeated events. `npx skills add IMAMx39/creno-calendar` installs it.

### Changed

- The license is now Apache 2.0. Version 0.1.0 stays under the MIT license.
- `EventChange` accepts an end equal to its start, for an event with a time: an event without duration could be shown, but
  never moved. **If your controller expects the end to be after the start, check it there.** Whole days and `CalendarRange`
  do not change.

### Fixed

- An event that ends on 9999-12-31, often used for "without an end", no longer prevents all the events from being shown.
- The `--creno-…` variables set on `:root` now work whatever the order of the style sheets. They also apply to the dark mode.
- A move never goes the wrong way: an event shorter than the step became longer when it was shortened, and an event close to
  midnight went back when it was moved down.
- An event without duration at midnight can be extended.
- When the browser interrupts a move made with a finger, the clicks of the keyboard and of the screen readers are no longer
  blocked. Another finger on the screen no longer moves the event.
- `Event::repeat()` explains that `INTERVAL` cannot be greater than 1000, instead of failing with an error of PHP.
- README: Symfony 8 needs PHP 8.4.1, and `UNTIL` is safer with a day than with a time.

## 0.1.0 — 2026-12-25

### Added

- `CrenoBundle` and its `creno` configuration: `timezone`, `views`, `view`, `first_day`, `weekends`, `scroll_time`,
  `snap` and `default_duration`.
- `Event`, an immutable calendar event: `create()`, `allDay()`, `description()`, `color()`, `url()` and `movable()`.
- `CalendarRange` and `EventChange`, with dates in the default time zone of PHP, ready for Doctrine.
- Conversion of the dates between PHP and the calendar, including daylight saving time and all-day events.
- `CalendarRange` as a controller argument, read from the URL and limited to 366 days. It can be optional.
- `EventChange` as a controller argument, read from the request body (form or JSON). It protects the action against the
  requests of other sites (CSRF) without a session.
- `CalendarTrait`: `calendarEvents()`, `acceptChange()` and `rejectChange()`, with a translatable message.
- `creno_calendar()` Twig function: `events`, `create_url`, `view`, `frame`, and the options of the configuration except
  `timezone`. An invalid option is explained in the error message.
- Interface labels in German, English, Spanish, French, Italian, Dutch and Portuguese.
- Date and layout calculations in JavaScript, independent of the time zone of the browser: views, navigation, rows of the
  month and overlapping events.
- `Calendar`, the JavaScript core: read-only month, week and day views, toolbar, "all day" row, "+2 more" and current time.
  It works without Symfony, see `demo/index.html`.
- `creno.css`: light and dark themes, small layout based on the width of the calendar, right-to-left languages, and
  `--creno-*` variables. Its layers stay inside the calendar, under any bar of the page that has a `z-index`.
- Stimulus controller: the calendar loads the events of the period shown, and offers to try again after an error. It tells
  when the session has expired.
- `creno:refresh` event on `window`, to load the events again. They are also loaded again after a Turbo form that saves.
- Turbo and Live Components: the calendar survives the cache, the morphing and the new renderings, and the "back" button
  finds the same period again.
- Drag and drop with the mouse, or with a finger after a long press: the events that have `movable()` change day, time and
  duration, and go to the "all day" row and back. Escape cancels.
- A move is shown right away, then saved. When the controller refuses it, or when the request fails, the event goes back to
  its place and the message is shown by Bip if it is on the page, otherwise in the calendar.
- New events: a click or a drag on an empty place opens `create_url` with the chosen slot, read by `CalendarRange` in PHP. A
  "New" button does the same with the keyboard.
- `frame` option: the form and the events open in a Turbo Frame. If it is in a `<dialog>`, the dialog opens with the page and
  closes once the form is saved, also with the dialogs of Bip.
- `creno:select`, `creno:event:click` and `creno:event:change` DOM events, which the page can cancel.
- Keyboard: Alt and the arrows move an event, Alt, Shift and up or down change its duration, and it is saved when Alt is
  released. An event without `url()` is a button. Screen readers announce the moves.
- `creno-bootstrap.css` and `creno-tailwind.css`: themes that follow the colors, the corners and the dark mode of Bootstrap 5.3
  and Tailwind CSS 4. `--creno-button-radius` variable.
- `CalendarResource` (a room, a person, a vehicle…): `create()` and `color()`, given to `creno_calendar(resources: …)`.
  `Event::resource()` tells what an event takes up, and `$change->resource` and `$range->resource` give the id back to the
  controller, which must check it.
- Day view with one column for each resource: an event changes resource with the mouse, a finger or the keyboard, and a new
  event receives the resource of its column. With many resources, the names and the hours stay visible.
- "Resources" button, to show only some of them in all the views.
- `Event::repeat()`: recurring events with an iCalendar rule (`FREQ=WEEKLY;BYDAY=MO`) and exceptions. They keep their time when
  the clocks change. It needs the `rlanvin/php-rrule` package, and the period given to `calendarEvents($events, $range)`.
- Moving a recurring event asks whether the change is for this event only, or for the whole series. `$change->occurrence` tells
  it to the controller.
- The assets are exposed to AssetMapper as `@imamx95/creno-calendar`.
- Documentation in English and in French, with a complete Doctrine example, resources, recurring events and a comparison with
  the other calendars.
