---
name: creno-calendar
description: Add a month, week and day calendar with drag and drop to a Symfony application, with the imamx95/creno-calendar bundle (Creno). Use this skill whenever someone wants a calendar, planning, schedule, timetable, agenda or booking page (rooms, machines, people, vehicles) in a Symfony or Twig project, even if they do not name Creno, unless they already chose another calendar library. Also use it to install, configure or debug Creno, for example when creno_calendar() shows nothing, a moved event goes back, colors do not change, or repeated events are missing.
---

# Creno Calendar

Creno draws the calendar and tells the controllers of the application what the user did. The application keeps its own
entities, rules and permissions. There is no JavaScript to write, and nothing to build.

The person may be new to Symfony. Work in small steps, show a result in the browser after each one, and say in plain words
what each new file does. Do not add the database, the rooms or the repeated events before the first calendar is on screen:
if something fails, it is then clear which step caused it.

## The documentation of the installed version

After the installation, `vendor/imamx95/creno-calendar/README.md` documents exactly the installed version. Creno is young and
its API can change before 1.0, so read the section you need there instead of relying on memory. Do not invent an option: if it
is not in the README, it probably does not exist.

## 1. Check the project

Look before you install, because a missing piece gives confusing errors later:

- `composer.json`: Symfony 7.4 or 8.2 and later. PHP 8.2 or later, and PHP 8.4.1 or later with Symfony 8.
- `importmap.php` and `assets/controllers.json`: Creno needs AssetMapper and StimulusBundle. If they are missing, run
  `composer require symfony/asset-mapper symfony/asset symfony/stimulus-bundle symfony/twig-bundle`.
- `templates/base.html.twig` must call `importmap('app')`. Without it, the page stays empty.
- With Webpack Encore, stop and tell the person: the documentation covers AssetMapper only.

For a new project, `symfony new my_app --webapp` brings everything. The other steps work with it as it is.

## 2. Install

```bash
composer require imamx95/creno-calendar
```

Symfony Flex then adds the bundle to `config/bundles.php` and its controller to `assets/controllers.json`. Check both. If one is
missing, follow the section "Setup without Flex" of the README.

## 3. Show a first calendar

Start with events written in the code. Adapt the names to the project.

```php
// src/Controller/PlanningController.php
namespace App\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class PlanningController extends AbstractController
{
    use CalendarTrait;

    #[Route('/planning', name: 'planning')]
    public function index(): Response
    {
        return $this->render('planning/index.html.twig');
    }

    #[Route('/planning/events', name: 'planning_events')]
    public function events(CalendarRange $range): Response
    {
        return $this->calendarEvents([
            Event::create(1, 'Meeting', new \DateTimeImmutable('today 10:00'), new \DateTimeImmutable('today 11:30')),
        ]);
    }
}
```

```twig
{# templates/planning/index.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {{ creno_calendar(events: path('planning_events'), view: 'week') }}
{% endblock %}
```

Check it before you continue: `php bin/console lint:container`, then `symfony serve`, and `/planning` in the browser. To check
without a browser, `/planning/events?start=2027-01-04&end=2027-01-11` must return JSON with an `events` key.

## 4. Add what the person needs

Ask what the calendar is for, then add only what it needs, one item at a time. Each row names the section of the README that
has the complete code.

| Need | Section of the README |
|---|---|
| Events from the database, a form, moves that are saved | "A complete example with Doctrine" |
| Move events, and refuse some moves with a message | "Moving events" |
| Create an event with a click, a form in a dialog | "Creating and opening events" |
| One column for each room, person or machine | "Rooms, people, vehicles" |
| Who works where this week: one row for each person, shifts to fill | "Staff planning", from version 0.5 |
| Shifts of several days at the same hours, who works at what time | "Staff planning", the `daily_hours` option, from version 0.6 |
| Events every week or every month | "Recurring events" |
| See the changes of the other users without reloading | "Real time", from version 0.3 |
| A list of the events, easier to read on a phone | "Configuration", the `list` view, from version 0.3 |
| Show the events in Google Calendar or Outlook, or show another calendar here | "iCalendar", from version 0.3 |
| Holidays and whole days | "All-day events" |
| Users in another time zone than the server | "Time zones" |
| Hours, first day, weekends | "Configuration" |
| Another look, other colors | "Customizing the look", its themes from version 0.4, and the `theme` option from version 0.5 |

If two events must not overlap, read [references/conflicts.md](references/conflicts.md) first: Creno never looks for conflicts,
and the repeated events make the obvious query wrong.

## What goes wrong most often

- **The end is always excluded.** Load the events that overlap the period, with `start < :end AND end > :start`. A query on the
  start alone loses the events that began before the period.
- **`movable()` is not a permission.** It only lets the browser drag the event. Anyone can send the request, so the `move`
  action needs its own check, such as `#[IsGranted]` or `denyAccessUnlessGranted()`.
- **Check the ids that come from the browser.** `$change->resource` and `$range->resource` can be any text. Look the room up, and
  refuse the change if it does not exist or if the user may not book it. `$change->occurrence` can be any day: check that the
  series has it.
- **In the `planning` view, `$change->resource` can be `null`.** The person put the event back in the “Unassigned” row: remove its
  resource, do not refuse it or keep the old one.
- **The `move` action returns `acceptChange()` or `rejectChange('The reason')`.** A redirect or an HTML page counts as a failure,
  and the event goes back.
- **Keep the `EventChange $change` argument.** It protects the action from the requests of other sites (CSRF). An action that
  reads the request itself loses this protection.
- **Use the same rule for the form and for the move.** Put it in one service that both actions call. Otherwise one of them
  soon accepts what the other one refuses.

## When it does not work

| Symptom | Where to look |
|---|---|
| The page is empty where the calendar should be | The browser console. Then `importmap('app')` in the base template, `import './stimulus_bootstrap.js'` (or `bootstrap.js`) in `assets/app.js`, and the entry in `assets/controllers.json` |
| The calendar is there, without events | Open the address of the events with `?start=…&end=…`: it shows the PHP error, or a login page |
| An event cannot be dragged | It has no `movable()` address |
| A moved event goes back without a clear reason | The answer of the request in the network tab: the console says what Creno expected |
| "Recurring events need the rlanvin/php-rrule package", or an error about the period to show | `composer require rlanvin/php-rrule`, and give the period: `calendarEvents($events, $range)` |
| The colors do not change with `--creno-…` variables on `:root` | A bug of 0.1.0, where the style sheet of Creno wins. Update to 0.2.0 or later, or put the variables on `body` |
| An error says that the "planning" view needs the "resources" option | Give `resources: …` to `creno_calendar()`, even an empty list |
| A shift of several days is at the top of the week and day views, not at its hours | `daily_hours: true`, from version 0.6 |
| The hours are shifted | The time zone of PHP. See "Time zones" in the README |

## Finish

Run the tests of the project if it has some. Then tell the person which files you added, which address to open, and what still
has no protection, such as a page without login.
