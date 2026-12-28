<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Integration\Fixtures\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Calendar\IcalReader;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Translation\TranslatableMessage;

final class PlanningController
{
    use CalendarTrait;

    public function events(CalendarRange $range): Response
    {
        // A generator: calendarEvents() accepts any iterable
        return $this->calendarEvents((static function () use ($range): iterable {
            yield 'a' => Event::create(1, '</script> Réunion', $range->start, $range->start->modify('+1 hour'))->movable('/planning/1/move');
            yield 'b' => Event::allDay(2, 'Holidays', new \DateTimeImmutable('2026-12-24'));
        })());
    }

    public function series(CalendarRange $range): Response
    {
        return $this->calendarEvents([
            Event::create(1, 'Team meeting', new \DateTimeImmutable('2026-01-05 08:00'), new \DateTimeImmutable('2026-01-05 09:00'))->repeat('FREQ=WEEKLY;BYDAY=MO', ['2026-12-28']),
            Event::create(2, 'Lunch', new \DateTimeImmutable('2026-12-24 11:00'), new \DateTimeImmutable('2026-12-24 12:00')),
        ], $range);
    }

    public function export(): Response
    {
        return $this->calendarFile([Event::create(1, 'Réunion', new \DateTimeImmutable('2026-12-24 08:00'), new \DateTimeImmutable('2026-12-24 09:00'))->url('/planning/1')], 'été 50%/a.ics', 'Planning');
    }

    public function import(CalendarRange $range, IcalReader $reader): Response
    {
        return $this->calendarEvents($reader->read("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20261224T080000Z\r\nDTEND:20261224T090000Z\r\nSUMMARY:Concert\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n", $range));
    }

    public function range(CalendarRange $range): Response
    {
        return self::dump($range);
    }

    public function create(?CalendarRange $range): Response
    {
        return null === $range ? new JsonResponse('no slot') : self::dump($range);
    }

    public function move(int $id, EventChange $change): Response
    {
        return match ($id) {
            1 => $this->acceptChange(),
            2 => $this->rejectChange('Cette salle est déjà prise.'),
            3 => $this->rejectChange(new TranslatableMessage('Room %room% is taken.', ['%room%' => 'B'])),
            default => self::dump($change),
        };
    }

    public function optionalMove(?EventChange $change = null): Response
    {
        return new JsonResponse('reached');
    }

    private static function dump(CalendarRange|EventChange $period): Response
    {
        return new JsonResponse([$period->start->format('c'), $period->end->format('c'), $period->allDay, ...(null === $period->resource ? [] : [$period->resource]), ...($period instanceof EventChange && null !== $period->occurrence ? [$period->occurrence->format('c')] : [])]);
    }
}
