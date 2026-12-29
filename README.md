<p align="center">
    <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
        <img src="docs/images/logo.svg" alt="Creno" width="260">
    </picture>
</p>

# Creno Calendar

**English** · [Français](README.fr.md)

**The calendar made for Symfony: month, week and day views and a staff planning, with drag and drop saved by your controllers.**

You write PHP and Twig. No JavaScript, no build step, no table to create.

[![Version](https://img.shields.io/packagist/v/imamx95/creno-calendar.svg)](https://packagist.org/packages/imamx95/creno-calendar)
[![PHP](https://img.shields.io/packagist/dependency-v/imamx95/creno-calendar/php.svg)](https://packagist.org/packages/imamx95/creno-calendar)
[![License](https://img.shields.io/packagist/l/imamx95/creno-calendar.svg)](LICENSE)
[![CI](https://github.com/IMAMx39/creno-calendar/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/IMAMx39/creno-calendar/actions/workflows/ci.yml)

**[Live demo: creno-lab.imamdev.fr](https://creno-lab.imamdev.fr/)** · [Documentation](#contents) · [Changelog](CHANGELOG.md)

<picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/week.png">
    <img src="docs/images/demo.gif" alt="Week view of a room planning: a booking is moved to another day, another one is refused and goes back with the message “Room Mistral is already taken at that time”, then a slot is drawn and a form creates a booking" width="800">
</picture>

```php
#[Route('/bookings/{id}/move', name: 'booking_move', methods: ['POST'])]
public function move(Booking $booking, EventChange $change): Response
{
    if ($this->isRoomTaken($booking, $change->start, $change->end)) {
        return $this->rejectChange('This room is already taken.'); // the event goes back to its place
    }
    // save $change->start and $change->end

    return $this->acceptChange();
}
```

> **Status: 0.6.** Creno is tested, but young: the API can still change before 1.0. Changes are listed in the
> [CHANGELOG](CHANGELOG.md).

## Contents

- [Your first calendar](#your-first-calendar)
- [With a coding assistant](#with-a-coding-assistant)
- [Why Creno?](#why-creno)
- [Requirements](#requirements) and [setup without Flex](#setup-without-flex)
- [A complete example with Doctrine](#a-complete-example-with-doctrine)
- [Events](#events)
- [Moving events](#moving-events)
- [Creating and opening events](#creating-and-opening-events)
- [Rooms, people, vehicles](#rooms-people-vehicles)
- [Staff planning](#staff-planning)
- [Recurring events](#recurring-events)
- [Real time](#real-time)
- [iCalendar: Google Calendar, Outlook, Apple Calendar](#icalendar-google-calendar-outlook-apple-calendar)
- [All-day events](#all-day-events)
- [Time zones](#time-zones)
- [Security](#security)
- [Keyboard, touch and screen readers](#keyboard-touch-and-screen-readers)
- [JavaScript events](#javascript-events)
- [Turbo, Live Components and Bip](#turbo-live-components-and-bip)
- [Configuration](#configuration)
- [Customizing the look](#customizing-the-look)
- [Translation](#translation)
- [Number of events](#number-of-events)
- [Contributing](#contributing)

## Your first calendar

You need a Symfony application with AssetMapper, such as the one created by `symfony new my_app --webapp`.

**1.** Install the bundle. Symfony Flex enables it and registers its Stimulus controller:

```bash
composer require imamx95/creno-calendar
```

**2.** Create a controller with a page and the events it shows:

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
            Event::allDay(2, 'Holidays', new \DateTimeImmutable('tomorrow'), new \DateTimeImmutable('+3 days'))->color('green'),
        ]);
    }
}
```

**3.** Show the calendar in the template:

```twig
{# templates/planning/index.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {{ creno_calendar(events: path('planning_events')) }}
{% endblock %}
```

Open `/planning`: the calendar shows your two events. To read them from your database, move them and create new ones,
follow the [complete example](#a-complete-example-with-doctrine).

## With a coding assistant

This repository has a skill, a guide that assistants such as Claude Code read by themselves. It makes them install Creno step by
step and avoid the usual mistakes. From the root of your application:

```bash
npx skills add IMAMx39/creno-calendar
```

The command asks which assistant you use. Without Node.js, for Claude Code:

```bash
curl -fsSL --create-dirs -o ".claude/skills/creno-calendar/#1" \
  "https://raw.githubusercontent.com/IMAMx39/creno-calendar/main/skills/creno-calendar/{SKILL.md,references/conflicts.md}"
```

Then ask, for example: "Add a planning of our meeting rooms to this application." To get a newer version of the
skill, run the same command again.

## Why Creno?

- **A move is saved by PHP, and PHP can refuse it.** The new dates are an argument of your controller. A refusal puts the
  event back in its place and shows your message.
- **No JavaScript to write.** One Twig call, native ES modules, and Stimulus as the only JavaScript dependency.
- **Your entities stay yours.** No table, no interface, no form and no permission system is imposed. Doctrine is optional.
- **One column per room or person**, free. Moving an event to another column changes its room.
- **A staff planning**: one row per person, one column per day, and the shifts that nobody has yet at the top.
- **Recurring events** with the rules of iCalendar. A move asks: this event only, or the whole series?
- **Dates you can trust.** The time zone of the browser never changes an event. Clock changes and all-day events are tested.
- **Keyboard and touch included**, four themes, light and dark modes, Bootstrap 5.3 and Tailwind CSS 4 themes, 7 languages.

| | Creno | FullCalendar with [`tattali/calendar-bundle`](https://github.com/tattali/CalendarBundle) | [`jean-sebastien-christophe/ux-calendar-bundle`](https://github.com/JsD3v/ux-calendar-bundle) | [`survos/ux-calendar-bundle`](https://github.com/survos/ux-calendar-bundle) |
|---|---|---|---|---|
| Calendar | Its own | [FullCalendar](https://fullcalendar.io/) | Its own | FullCalendar |
| JavaScript to write | None | The setup of FullCalendar | None | A second import map |
| Drag and drop | Yes: day, time, duration, room | Yes, with FullCalendar | Day and time, optional. Most touch screens not supported | Not documented |
| Saving or refusing a move | Your controller: `EventChange` argument, `rejectChange()` | You write the request and the controller | Saved by the bundle, limited by its security settings | Not documented |
| Your data | Any object, turned into an `Event` | Any object, turned into an `Event` | Its Doctrine entity, or yours with its interface | JSON or iCal feed |
| Doctrine | Optional | Optional | Required | Not required |
| Ready-made forms, permissions, EasyAdmin | No, your controllers do it | No | **Yes** | No |
| One column or one row per room or person | **Yes** | With FullCalendar Premium (from $480) | Not documented | Not documented |
| Recurring events | Yes, with `rlanvin/php-rrule` | Yes, with FullCalendar | Not documented | Not documented |
| List view | **Yes** | **Yes**, with FullCalendar | Not documented | Not documented |
| iCal feeds | **Yes**, export and read-only display | Yes, with a FullCalendar plugin | **Yes**, in both directions | **Yes** |
| Real-time refresh | **Yes**, with Mercure | Not documented | **Yes**, with Mercure | Not documented |
| Symfony and PHP | 7.4 LTS or 8.2+, PHP 8.2+ | 7 with PHP 8.2+, 8 with PHP 8.4+ | 8, PHP 8.4+ | 8.1+, PHP 8.5+ |

<sub>Checked in December 2026 in the README and documentation of each project, on Packagist and on fullcalendar.io.
“Not documented” means that we did not find it there, not that it is impossible. Something wrong? Please
[open an issue](https://github.com/IMAMx39/creno-calendar/issues).</sub>

**Choose something else when:**

- you need a two-way synchronization with Google Calendar, printing, a timeline hour by hour, or React, Vue or Angular
  components: FullCalendar does much more than Creno;
- you want a ready-to-use event manager, with its entity, its forms, EasyAdmin, iCal and real time: look at
  `jean-sebastien-christophe/ux-calendar-bundle`.

## Requirements

| | Version |
|---|---|
| PHP | 8.2 or later (8.4.1 or later with Symfony 8) |
| Symfony | 7.4 LTS or 8.2+ |
| Symfony UX | StimulusBundle 2.20 or later, or 3.x |
| Assets | AssetMapper |
| Turbo | optional (`symfony/ux-turbo`), to open the forms in a dialog |

### Setup without Flex

Enable the bundle and its Stimulus controller by hand:

```php
// config/bundles.php
return [
    // …
    Imamx95\Creno\CrenoBundle::class => ['all' => true],
];
```

```json
// assets/controllers.json
{
    "controllers": {
        "@imamx95/creno-calendar": {
            "calendar": {
                "enabled": true,
                "fetch": "eager",
                "autoimport": { "@imamx95/creno-calendar/styles/creno.css": true }
            }
        }
    },
    "entrypoints": []
}
```

## A complete example with Doctrine

A planning where bookings are read, moved, created and edited, and where two bookings cannot overlap. It needs what
`symfony new --webapp` installs: Doctrine, forms and Turbo.

**The entity.** Nothing in it is specific to Creno:

```php
// src/Entity/Booking.php
namespace App\Entity;

use App\Repository\BookingRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: BookingRepository::class)]
class Booking
{
    #[ORM\Id, ORM\GeneratedValue, ORM\Column]
    public ?int $id = null;

    #[ORM\Column(length: 80)]
    #[Assert\NotBlank]
    #[Assert\Length(max: 80)]
    public ?string $title = null;

    #[ORM\Column]
    #[Assert\NotNull]
    public ?\DateTimeImmutable $startsAt = null;

    #[ORM\Column]
    #[Assert\NotNull]
    #[Assert\GreaterThan(propertyPath: 'startsAt')]
    public ?\DateTimeImmutable $endsAt = null;
}
```

**The repository.** The end of a period is always excluded: a booking that ends at 10:00 does not overlap one that starts
at 10:00.

```php
// src/Repository/BookingRepository.php
namespace App\Repository;

use App\Entity\Booking;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Booking>
 */
class BookingRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Booking::class);
    }

    /**
     * @return list<Booking>
     */
    public function findBetween(\DateTimeImmutable $start, \DateTimeImmutable $end): array
    {
        return $this->createQueryBuilder('b')
            ->where('b.startsAt < :end AND b.endsAt > :start')
            ->setParameter('start', $start)
            ->setParameter('end', $end)
            ->getQuery()
            ->getResult();
    }

    public function isTaken(\DateTimeImmutable $start, \DateTimeImmutable $end, Booking $except): bool
    {
        foreach ($this->findBetween($start, $end) as $booking) {
            if ($booking !== $except) {
                return true;
            }
        }

        return false;
    }
}
```

Create the table:

```bash
php bin/console make:migration
php bin/console doctrine:migrations:migrate
```

**The controller:**

```php
// src/Controller/PlanningController.php
namespace App\Controller;

use App\Entity\Booking;
use App\Repository\BookingRepository;
use Doctrine\ORM\EntityManagerInterface;
use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Form\Extension\Core\Type\DateTimeType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormError;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class PlanningController extends AbstractController
{
    use CalendarTrait;

    public function __construct(
        private readonly BookingRepository $bookings,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    #[Route('/planning', name: 'planning')]
    public function index(): Response
    {
        return $this->render('planning/index.html.twig');
    }

    #[Route('/planning/events', name: 'planning_events')]
    public function events(CalendarRange $range): Response
    {
        return $this->calendarEvents(array_map(
            fn (Booking $booking): Event => Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt)
                ->url($this->generateUrl('planning_edit', ['id' => $booking->id]))
                ->movable($this->generateUrl('planning_move', ['id' => $booking->id])),
            $this->bookings->findBetween($range->start, $range->end),
        ));
    }

    #[Route('/planning/{id}/move', name: 'planning_move', methods: ['POST'])]
    public function move(Booking $booking, EventChange $change): Response
    {
        if ($this->bookings->isTaken($change->start, $change->end, except: $booking)) {
            return $this->rejectChange('This slot is already taken.');
        }

        $booking->startsAt = $change->start;
        $booking->endsAt = $change->end;
        $this->entityManager->flush();

        return $this->acceptChange();
    }

    #[Route('/planning/new', name: 'planning_new')]
    public function new(CalendarRange $range, Request $request): Response
    {
        $booking = new Booking();
        $booking->startsAt = $range->start;
        $booking->endsAt = $range->end;

        return $this->form($booking, $request);
    }

    #[Route('/planning/{id<\d+>}', name: 'planning_edit')]
    public function edit(Booking $booking, Request $request): Response
    {
        return $this->form($booking, $request);
    }

    private function form(Booking $booking, Request $request): Response
    {
        $form = $this->createFormBuilder($booking)
            ->add('title', TextType::class)
            ->add('startsAt', DateTimeType::class, ['input' => 'datetime_immutable'])
            ->add('endsAt', DateTimeType::class, ['input' => 'datetime_immutable'])
            ->getForm();
        $form->handleRequest($request);

        if ($form->isSubmitted() && $form->isValid()) {
            if (!$this->bookings->isTaken($booking->startsAt, $booking->endsAt, except: $booking)) {
                $this->entityManager->persist($booking);
                $this->entityManager->flush();

                return $this->redirectToRoute('planning', status: Response::HTTP_SEE_OTHER);
            }
            $form->addError(new FormError('This slot is already taken.'));
        }

        return $this->render('planning/form.html.twig', ['form' => $form]);
    }
}
```

**The templates.** The form opens in a dialog of the page: Creno opens it when the form is loaded, and closes it once the
form is saved.

```twig
{# templates/planning/index.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {{ creno_calendar(
        events: path('planning_events'),
        create_url: path('planning_new'),
        view: 'week',
        frame: 'booking'
    ) }}

    <dialog aria-label="Booking">
        <form method="dialog"><button>Close</button></form>
        <turbo-frame id="booking"></turbo-frame>
    </dialog>
{% endblock %}
```

```twig
{# templates/planning/form.html.twig #}
{% extends 'base.html.twig' %}

{% block body %}
    {# "_top": when the form is opened as a whole page, saving it replaces the page #}
    <turbo-frame id="booking" {{ app.request.headers.has('Turbo-Frame') ? '' : 'target="_top"'|raw }}>
        {# The action is required: in a dialog, the address of the page is the one of the calendar #}
        {{ form_start(form, {action: app.request.requestUri}) }}
            {{ form_widget(form) }}
            <button>Save</button>
        {{ form_end(form) }}
    </turbo-frame>
{% endblock %}
```

That is the whole planning.

## Events

`Event` is an immutable object: each method returns a new one.

```php
Event::create($booking->id, 'Meeting', $start, $end)    // the end is excluded
    ->description('Room 3, with Alice')                 // shown when there is enough room, and in the tooltip
    ->color('green')                                    // CSS name, or a code such as "#0891b2"
    ->url('/bookings/42')                               // page opened by a click
    ->movable('/bookings/42/move');                     // address that receives the new dates

Event::allDay('holidays', 'Holidays', $firstDay, $lastDay); // the last day is included
```

- `calendarEvents()` accepts any iterable of events.
- `CalendarRange` contains the period shown: `$range->start` and `$range->end`, excluded. Select the events that overlap it,
  with `start < :end AND end > :start`, and not only those that start in it.
- Texts are always shown as text: HTML in a title is not interpreted.
- `description()`, `color()`, `url()` and `movable()` accept `null`, which is handy for a condition:
  `->movable($this->isGranted('EDIT', $booking) ? $url : null)`.

In the month view, a day shows its first events, then “+2 more”. This link opens a small window with all the events of the day,
without leaving the month:

<img src="docs/images/day-window.png" alt="Month view with a small window over December 10: its five events, with their hours and their rooms" width="640">

## Moving events

Only the events that have `movable()` can be moved. The new dates are sent to its address with a POST request, and
`EventChange` reads them:

| | |
|---|---|
| `$change->start` | New start |
| `$change->end` | New end, excluded. Same as the start for an event without duration |
| `$change->allDay` | Whether the event now lasts all day |
| `$change->lastDay()` | Last day of an all-day event, included |

- **Accept** with `return $this->acceptChange();`. The events are then loaded again, so the calendar shows what was
  really saved.
- **Refuse** with `return $this->rejectChange('Your message');`. The event goes back to its place. The message can be a
  `TranslatableMessage`.

> **The action must return one of these two answers.** A redirection or an HTML page counts as a failure, because it is often
> the login page of an expired session. The browser console then tells what to change. A Turbo Stream response is also
> accepted, to update another part of the page.

In the month view, an event changes day and keeps its time. In the week and day views, it follows the
[`snap`](#configuration) step.

## Creating and opening events

With `create_url`, a click on an empty place, a slot drawn with the mouse and the “New” button open your page. The chosen
slot is in the URL, and `CalendarRange` reads it. `$range->allDay` is `true` when whole days were chosen, as in the
month view.

```php
#[Route('/planning/new', name: 'planning_new')]
public function new(?CalendarRange $range): Response // null when the page is opened without a slot
```

**In a dialog or anywhere in the page.** With the `frame` option, the forms and the events open in the
[Turbo Frame](https://turbo.hotwired.dev/handbook/frames) that has this id. If the frame is in a `<dialog>`, Creno opens and
closes it. The dialogs of [Bip](https://github.com/IMAMx39/bip) work too:

```twig
<twig:Bip:Dialog id="booking-dialog" title="Booking">
    <turbo-frame id="booking"></turbo-frame>
</twig:Bip:Dialog>
```

**As a whole page.** Without `frame`, the pages open normally, even without Turbo. After saving, the calendar starts again
at its first view: this is why `frame` is more comfortable.

Good to know:

- Every form saved in the frame closes the dialog. For a form in several steps, use a whole page.
- If the answer does not contain the frame, such as a login page, it opens as a whole page.

## Rooms, people, vehicles

![Day view with one column for each room](docs/images/resources.png)

Creno calls them resources. Give them to the calendar, and the day view shows one column for each:

```twig
{{ creno_calendar(events: path('planning_events'), create_url: path('planning_new'), view: 'day', resources: rooms) }}
```

```php
// In the controller of this page: any object becomes a resource
'rooms' => array_map(
    fn (Room $room): CalendarResource => CalendarResource::create($room->id, $room->name)->color($room->color),
    $this->rooms->findAll(),
),

// In the list of events
Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt)
    ->resource($booking->room->id)
```

When an event changes column, or when a new one is drawn in a column, `$change->resource` and `$range->resource` contain
the id of the resource, as a string:

```php
$room = null === $change->resource ? null : $this->rooms->find($change->resource);
if (null === $room || !$this->isGranted('BOOK', $room)) {
    return $this->rejectChange('You cannot book this room.');
}
$booking->room = $room;
```

> **Check this id.** It comes from the browser, and Creno does not know which rooms the user may book.

- The events take the color of their resource, unless they have their own.
- In the month and week views, the name of the resource follows the title of the event.
- An event has one resource at most. A meeting in two rooms is two events.
- The events without a resource are in a last column, shown only when there are some.
- A “Resources” button shows or hides resources, in all the views. To name it “Rooms”, change the text
  [`creno.resources`](#translation).
- With many resources, the calendar scrolls sideways. The names and the hours stay visible.
- A column grows when several of its events are at the same time, so that each one stays readable.

## Staff planning

![One row for each person, one column for each day, and the missions to assign at the top](docs/images/planning.png)

Who works where this week? The `planning` view shows one row for each [resource](#rooms-people-vehicles) and one column for each
day. It is not offered by default, and needs the `resources` option:

```twig
{{ creno_calendar(
    events: path('missions'),
    create_url: path('mission_new'),
    views: ['planning'],
    view: 'planning',
    default_duration: 480,
    resources: workers
) }}
```

```php
// In the controller of this page: the description is the second line, under the name
'workers' => array_map(
    fn (Worker $worker): CalendarResource => CalendarResource::create($worker->id, $worker->name)->description($worker->job),
    $this->workers->findAll(),
),

// In the list of events: without a resource, the mission is in the “Unassigned” row
Event::create($mission->id, $mission->client, $mission->startsAt, $mission->endsAt)
    ->resource($mission->worker?->id)
    ->movable($this->generateUrl('mission_move', ['id' => $mission->id]))
```

An event can go to another person, to another day, or both. It keeps its hours. Back in the “Unassigned” row, it no longer has
a person, and `$change->resource` is `null`:

```php
#[Route('/missions/{id}/move', name: 'mission_move', methods: ['POST'])]
#[IsGranted('EDIT', subject: 'mission')]
public function move(Mission $mission, EventChange $change, EntityManagerInterface $em): Response
{
    $worker = null === $change->resource ? null : $this->workers->find($change->resource);
    if (null !== $change->resource && null === $worker) {
        return $this->rejectChange('This person does not exist.');
    }
    if (null !== $worker && !$this->rules->canWork($worker, $change->start, $change->end)) {
        return $this->rejectChange(sprintf('%s is not available.', $worker->name));
    }

    $mission->worker = $worker;
    $mission->startsAt = $change->start;
    $mission->endsAt = $change->end;
    $em->flush();

    return $this->acceptChange();
}
```

> **The rules are yours.** Creno does not look for two missions at the same time, leaves, skills or hours of rest:
> `$this->rules` is a class of your application. Use it for the form too.

- **Several days at the same hours are one event.** From Monday 8:00 to Thursday 16:00, the event is on four days and shows
  “8:00 – 16:00”.
- **A night stays on the day when it starts.** The last day does not count when the event ends at the same time as it starts, or
  earlier: 21:00 to 5:00 is one day. For the same reason, from Monday 14:00 to Wednesday 12:00 is shown on two days.
- Pull the end of an event to add or remove days.
- With `create_url`, a click on an empty day, or a drag on several, opens the form with the person and the days. The event
  starts at `scroll_time` and lasts `default_duration`: with 480 minutes, from 8:00 to 16:00.
- The names, the days and the “Unassigned” row stay visible when the calendar scrolls.
- In the other views too, the events that nobody has yet say “Unassigned”.
- The events of a person who is not in `resources` are in an “Other resources” row, only when there are some.
- To change these names, translate [`creno.resources.unassigned` and `creno.resources.other`](#translation).

### Who works at what time

![Day view of a team: one column for each person, the shifts at their hours, and two shifts to assign side by side](docs/images/staff-day.png)

The day view answers this question, with one column for each person. By default, an event of 24 hours or more is at the top of the
week and day views, with the whole days. For shifts, set `daily_hours`: from Monday 8:00 to Thursday 16:00, the event is in the grid
each day from 8:00 to 16:00.

```twig
{{ creno_calendar(events: path('missions'), views: ['planning', 'day'], view: 'planning', daily_hours: true, resources: workers) }}
```

- An event stays a single one: moving one of its days, or the end of one of them, changes them all.
- The list view and the window of a day in the month show the same hours.
- For all the calendars, put `daily_hours: true` in the [configuration](#configuration).

## Recurring events

They need one more package, which calculates the dates:

```bash
composer require rlanvin/php-rrule
```

The event is the first occurrence. Its rule is the one of iCalendar, and the period tells Creno which occurrences to send:

```php
$event = Event::create($booking->id, 'Team meeting', $booking->startsAt, $booking->endsAt)
    ->repeat('FREQ=WEEKLY;BYDAY=MO', except: ['2026-12-28']);

return $this->calendarEvents([$event], $range); // $range is required here
```

| Rule | |
|---|---|
| `FREQ=DAILY;COUNT=5` | Five days in a row |
| `FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270630` | Every Monday and Thursday, until June 30 included |
| `FREQ=WEEKLY;INTERVAL=2` | Every two weeks |
| `FREQ=MONTHLY;BYDAY=-1FR` | The last Friday of the month |

Give a day to `UNTIL`, without a time: with `UNTIL=20270630T090000`, a series moved from 9:00 to 10:00 loses its last date.
`INTERVAL` cannot be greater than 1000, nor `COUNT` greater than 10000.

A meeting at 9:00 stays at 9:00 when the clocks change. `repeat(null)` is an ordinary event.

**Loading.** A series that started last year has occurrences this week: the query must find it too. With a `rule` column
(nullable text) and an `exceptions` column (JSON) in your entity:

```php
->where('b.startsAt < :end AND (b.endsAt > :start OR b.rule IS NOT NULL)')
```

**Moving.** Creno asks the user whether to move this event only, or the whole series, and `$change->occurrence` tells you:

```php
if (null !== $change->occurrence) {
    // This event only: the series skips this day, and a new booking takes the new dates
    $booking->exceptions = [...$booking->exceptions, $change->occurrence->format('Y-m-d')];
    $single = new Booking();
    $single->title = $booking->title;
    $this->entityManager->persist($single);
    $booking = $single;
}
// Otherwise, these are the new dates of the series itself: nothing else to do
$booking->startsAt = $change->start;
$booking->endsAt = $change->end;
$this->entityManager->flush();
```

- The start of the event must follow the rule: a Monday for `BYDAY=MO`.
- An event is repeated once a day at most: `FREQ=HOURLY` is refused.
- The whole series can change time, duration or resource, but not day: that would be another rule. Do it in your form.
- The page of the event receives the day that was clicked: `/bookings/42?occurrence=2026-12-28`.
- Creno only calculates the occurrences that it shows. A check such as “this room is already taken” must look for the
  occurrences of the series itself, with the same package.

## Real time

When several people use the same calendar, each one can see the changes of the others without reloading the page. This is
optional, and needs a [Mercure](https://symfony.com/doc/current/mercure.html) hub:

```bash
composer require symfony/mercure-bundle
```

Give the address of the hub to the calendar. `planning` is a name of your choice:

```twig
{{ creno_calendar(events: path('planning_events'), refresh_url: mercure('planning')) }}
```

Then send a signal each time your application saves a change: after a move, but also in your forms and commands.

```php
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;

#[Route('/bookings/{id}/move', name: 'booking_move', methods: ['POST'])]
public function move(Booking $booking, EventChange $change, EntityManagerInterface $em, HubInterface $hub): Response
{
    // … check and save, as before
    $em->flush();
    $hub->publish(new Update('planning', 'refresh'));

    return $this->acceptChange();
}
```

- **The signal has no data.** Creno ignores its content and asks your `events` action again: everyone receives only what
  they may see. Do not give a `type` to the update, the calendar would not hear it.
- **A move in progress is not interrupted**: the new events appear when it ends. If two people move the same event, your
  controller receives both changes, one after the other.
- If the hub refuses anonymous visitors (error 401 in the console), let it know the user:
  `mercure('planning', {subscribe: 'planning'})` adds the cookie it expects.
- After a cut of the network, the calendar connects again and loads what it has missed.
- If the hub has another address than your application, its `cors_origins` setting must contain the address of the
  application, and not `*`: the browser sends the cookies, for private updates.

## iCalendar: Google Calendar, Outlook, Apple Calendar

**Showing your events in another application.** `calendarFile()` returns the same `Event` objects as an `.ics` file. A
recurring event keeps its rule, and there is no period to give:

```php
#[Route('/calendar/{calendarToken:user}.ics', name: 'calendar_file', methods: ['GET'])]
public function export(User $user, BookingRepository $bookings): Response
{
    // findFor() is a query of your repository: the events of this user, for example since last year
    $events = array_map(
        fn (Booking $booking) => Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt),
        $bookings->findFor($user, new \DateTimeImmutable('-1 year')),
    );

    return $this->calendarFile($events, name: 'My bookings');
}
```

The user gives the complete address, `url('calendar_file', {calendarToken: app.user.calendarToken})`, to their application:
“From URL” in Google Calendar, “Subscribe from web” in Outlook.

- **The other application is not logged in.** The address itself must be the secret: a long random text for each user, such as
  `bin2hex(random_bytes(32))`, in a unique column. Let this address through in the `access_control` of your firewall, and let the
  user change it if it was given to the wrong person.
- **It is not immediate.** The other application decides when it reads the address again, sometimes after a day. Google and
  Outlook on the web need an address that is reachable from the internet: it does not work with `localhost`.
- The events are read-only there. The color and the resource are not in the file: add the room to the title or to the
  description if it is useful.
- An address such as `/bookings/42` becomes a complete link to your site.

**Showing another calendar in yours.** This needs one more package, which reads the files:

```bash
composer require sabre/vobject
```

```php
use Imamx95\Creno\Calendar\IcalReader;

public function events(CalendarRange $range, IcalReader $reader, HttpClientInterface $client, CacheInterface $cache): Response
{
    $content = $cache->get('holidays_ics', function (ItemInterface $item) use ($client): string {
        $item->expiresAfter(3600);

        return $client->request('GET', 'https://example.com/holidays.ics')->getContent();
    });

    return $this->calendarEvents($reader->read($content, $range));
}
```

- **Creno downloads and stores nothing.** Keep the file in a cache, as above: the calendar asks for the events at each change
  of period. If the file cannot be downloaded, decide whether your own events must still be shown.
- **If your users give the address**, someone can use it to reach your internal network. Wrap the client in the
  `NoPrivateNetworkHttpClient` of Symfony.
- The events cannot be moved. To change their color: `array_map(fn (Event $event) => $event->color('#0a7'), $events)`.
- Recurring events are supported, with their exceptions. Canceled events, events with a mistake, and unusual rules
  such as `FREQ=HOURLY` are left out. The additional dates (`RDATE`) of an event that also has a rule are ignored.
- An event without a title is shown as “…”: `$reader->read($content, $range, untitled: 'Busy')` changes it.
- A content that is not an iCalendar file, or that has too many events, throws an `\InvalidArgumentException`. If the file
  comes from someone else, also limit the size that you download.

## All-day events

Without any change in your code, an event dropped on the “All day” row is saved from midnight to midnight: it stays on
this row. To remember that it lasts all day, add a boolean to your entity and use both methods of `Event`:

```php
// Reading: Event::allDay() expects the last day, included
$event = $booking->allDay
    ? Event::allDay($booking->id, $booking->title, $booking->startsAt, $booking->endsAt->modify('-1 day'))
    : Event::create($booking->id, $booking->title, $booking->startsAt, $booking->endsAt);

// Moving: the end is excluded, midnight after the last day
$booking->startsAt = $change->start;
$booking->endsAt = $change->end;
$booking->allDay = $change->allDay;
```

Here the database contains the excluded end, so the same query finds all the events. If your database contains the last day
instead, save `$change->lastDay()` when `$change->allDay` is `true`, give this day directly to `Event::allDay()`, and adapt
your query.

## Time zones

By default, everything uses the time zone of PHP, and there is nothing to do.

If your users live in another zone, for example with a server in UTC, set it once:

```yaml
# config/packages/creno.yaml
creno:
    timezone: Europe/Paris
```

Creno then converts the dates in both directions: `$range` and `$change` are in the time zone of PHP, ready for Doctrine.
Your own forms and templates still have to do it, with the `view_timezone` option of `DateTimeType` and the second
argument of the Twig `date` filter.

The time zone of the browser is never used: everyone sees the same times.

## Security

- **Permissions are up to your controllers.** An event without `movable()` cannot be moved on the screen, but only your
  controller really protects it: use `#[IsGranted]` or `denyAccessUnlessGranted()` in the `move` action too.
- **Check `$change->resource`, `$range->resource` and `$change->occurrence`**: they come from the browser.
- **The `EventChange` argument protects against the requests of other sites (CSRF)**, without a session. An action that
  reads the request by itself is not protected: always use this argument.
- This protection relies on the `X-Creno` header, which another site cannot send. If your CORS configuration allows other
  origins with cookies, do not allow this header.
- The period requested is limited to 366 days, and cannot be more than 100 years from now. The addresses of the events must
  be relative, `http` or `https`.

## Keyboard, touch and screen readers

| | |
|---|---|
| <kbd>Tab</kbd>, <kbd>Enter</kbd> | Reach an event, open it |
| <kbd>Alt</kbd> + arrows | Move the event |
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> | Change its duration |
| <kbd>Esc</kbd> | Cancel |

In the [staff planning](#staff-planning), <kbd>Alt</kbd> + <kbd>↑</kbd> <kbd>↓</kbd> gives the event to another person,
<kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd> changes its day, and <kbd>Alt</kbd> + <kbd>Shift</kbd> + arrows changes its last day.

The move is saved when <kbd>Alt</kbd> is released, and announced to screen readers. With a finger, press an event for half
a second, then move it. On a small screen, the month view shows colored bars, and touching a day opens it.

## JavaScript events

You do not need JavaScript, but the page can listen to the calendar. Each event can be canceled with `preventDefault()`:

| Event | `detail` | When |
|---|---|---|
| `creno:select` | `{ start, end, allDay, resource }` | A slot was chosen. Needs `create_url` |
| `creno:event:click` | `{ event }` | An event was clicked |
| `creno:event:change` | `{ event, start, end, allDay, resource, occurrence }` | An event was moved, before the request. If canceled, it goes back |

`resource` and `occurrence` are there only when the event has one.

To load the events again, for example after a change made elsewhere in the page:

```js
window.dispatchEvent(new CustomEvent('creno:refresh'));
```

## Turbo, Live Components and Bip

None of them is required.

- **Turbo**: the calendar works with Drive, Frames, Streams and morphing. It loads its events again after a form is saved,
  and the “back” button of the browser finds the same week.
- **Live Components**: the calendar can be in a component, and stays as it is when the component renders again.
- **[Bip](https://github.com/IMAMx39/bip)**: if its toaster is on the page, refusals are shown as toasts. Otherwise, the
  message appears above the calendar.

## Configuration

Here are the default values:

```yaml
# config/packages/creno.yaml
creno:
    timezone: null              # time zone of the displayed times; null = the one of PHP
    views: [month, week, day]   # views offered, in this order; list and planning can be added
    view: month                 # first view
    first_day: 1                # 1 = Monday, 7 = Sunday
    weekends: true              # show Saturday and Sunday
    scroll_time: '08:00'        # time at the top of the week and day views; all 24 hours remain accessible
    snap: 15                    # step of the moves, in minutes; must divide 60
    default_duration: 60        # duration of an event created with a click, in minutes
    daily_hours: false          # true: an event of several days is in the grid each day, at its hours
    theme: null                 # trame, brise, encre, mosaique, bootstrap or tailwind; null = the default look
```

- `list` shows the events of the month as a list.
- `planning` shows [one row for each person](#staff-planning), and needs the `resources` option.

Except `timezone` and `theme`, each option can be changed for one calendar:

```twig
{{ creno_calendar(events: path('planning_events'), views: ['week', 'day'], view: 'week', weekends: false, snap: 30) }}
```

## Customizing the look

The calendar follows the font of the page and the light or dark mode of the system. To force a mode, set
`data-theme="light"` or `data-theme="dark"` on `<html>`.

<img src="docs/images/week-dark.png" alt="The same week in the dark theme" width="640">

Change the variables in your CSS:

```css
:root {
    --creno-accent: #0f766e;
    --creno-radius: 4px;
    --creno-height: 800px; /* height of the week and day views */
}
```

These values also apply to the dark mode. For another color there, change the variable in
`@media (prefers-color-scheme: dark)`, and in `:root[data-theme="dark"]` if you force the mode.

| Variable | Role |
|---|---|
| `--creno-accent`, `--creno-accent-contrast` | Main color, and text on it |
| `--creno-surface`, `--creno-subtle` | Backgrounds |
| `--creno-text`, `--creno-muted`, `--creno-border`, `--creno-danger` | Texts, lines and errors |
| `--creno-radius`, `--creno-button-radius` | Rounded corners |
| `--creno-event-tint` | Strength of the color in the background of the events |
| `--creno-height`, `--creno-hour-height` | Height of the week and day views, and of one hour |
| `--creno-event-width` | Smallest width of the events side by side in the column of a resource |
| `--creno-font` | Font, if it is not the one of the page |

### Themes

Without a theme, the calendar keeps its default look. Four others are included, each with its light and dark modes:

| Theme | Name | Look |
|---|---|---|
| Trame | `trame` | Dense and plain, for business tools |
| Brise | `brise` | Light, almost without lines, for calendars with few events |
| Encre | `encre` | Black and white, the color of an event is only a thin line |
| Mosaïque | `mosaique` | Each day is a tile, for teams and tablets |

| <img src="docs/images/theme-trame.png" alt="Month in the Trame theme" width="400"> | <img src="docs/images/theme-brise.png" alt="Month in the Brise theme" width="400"> |
|---|---|
| <img src="docs/images/theme-encre.png" alt="Month in the Encre theme" width="400"> | <img src="docs/images/theme-mosaique.png" alt="Month in the Mosaïque theme" width="400"> |

Choose one for all the calendars, then empty the cache if it does not change:

```yaml
# config/packages/creno.yaml
creno:
    theme: encre
```

To use a theme on some pages only, leave this option out and import its CSS file in the JavaScript of these pages:

```php
// importmap.php
return [
    // …
    '@imamx95/creno-calendar/styles/creno-encre.css' => [
        'path' => '@imamx95/creno-calendar/styles/creno-encre.css',
        'type' => 'css',
    ],
];
```

```js
// assets/app.js
import '@imamx95/creno-calendar/styles/creno-encre.css';
```

Use only one theme in a page, and not with the Bootstrap or Tailwind one below. To adjust it, change the variables on
`.creno-calendar` and not on `:root`. Mosaïque has one more: `--creno-board`, the color between the tiles.

### Bootstrap and Tailwind themes

These themes take the colors, the corners and the dark mode of Bootstrap 5.3 or Tailwind CSS 4:

```yaml
# config/packages/creno.yaml
creno:
    theme: bootstrap # or tailwind
```

With a theme, change the variables on `.creno-calendar` and not on `:root`. With Tailwind, declare your own colors with
`@theme static`: otherwise Tailwind removes those that your templates do not use.

## Translation

The interface is available in English, French, German, Spanish, Italian, Dutch and Portuguese, and follows the language of
the request. It needs `symfony/translation`. The names of the days and months come from the browser, in any language.

> The German, Spanish, Italian, Dutch and Portuguese texts have not been reviewed by a native speaker yet.
> Corrections are welcome.

To change a text, or to add a language, create the file `translations/creno.<language>.yaml` with the keys of
[creno.en.xlf](translations/creno.en.xlf):

```yaml
# translations/creno.en.yaml
creno.new: New booking
```

## Number of events

Moving an event stays smooth (60 frames per second) with 500 events in the month, on a processor slowed down 4 times.
With 500 events in the same week, or 200 in a day with 20 resources, it still works but is less smooth.

## Contributing

Bug reports, ideas, translations and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[Apache 2.0](LICENSE). Version 0.1.0 was published under the MIT license, and stays under it.
