<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

use Sabre\VObject\Component\VCalendar;
use Sabre\VObject\Component\VEvent;
use Sabre\VObject\ParseException;
use Sabre\VObject\Property\ICalendar\DateTime;
use Sabre\VObject\Property\ICalendar\Recur;
use Sabre\VObject\Reader;
use Sabre\VObject\Recur\EventIterator;
use Sabre\VObject\Settings;

/**
 * Reads the events of an iCalendar file (.ics), to show them in the calendar. Needs the "sabre/vobject" package.
 *
 *     public function events(CalendarRange $range, IcalReader $reader): Response
 *     {
 *         return $this->calendarEvents($reader->read(file_get_contents($path), $range));
 *     }
 *
 * The events cannot be moved. Creno does not download anything: when the address of the file comes from a user, the
 * application must check that it does not lead to its own network.
 */
final class IcalReader
{
    /** Occurrences of a series, from its start: about 60 years for an event of every day. */
    private const MAX_OCCURRENCES = 25000;

    /**
     * @internal
     */
    public function __construct(
        private readonly EventSerializer $serializer,
    ) {
    }

    /**
     * The canceled events, the ones repeated several times a day by FREQ=HOURLY, and the ones that cannot be understood, are
     * left out.
     *
     * @param string        $content  content of the file, and not its path
     * @param CalendarRange $range    period to read: a series becomes its occurrences of this period
     * @param string        $untitled title of the events that do not have one
     *
     * @return list<Event>
     *
     * @throws \InvalidArgumentException if the content is not an iCalendar file
     */
    public function read(string $content, CalendarRange $range, string $untitled = '…'): array
    {
        if (!class_exists(Reader::class)) {
            throw new \LogicException('Reading iCalendar files needs the "sabre/vobject" package. Try running "composer require sabre/vobject".');
        }
        if (1 !== preg_match('//u', $content)) {
            $content = mb_convert_encoding($content, 'UTF-8', 'Windows-1252');
        }

        try {
            $calendar = Reader::read($content, Reader::OPTION_FORGIVING | Reader::OPTION_IGNORE_INVALID_LINES);
        } catch (ParseException $e) {
            throw new \InvalidArgumentException('This is not an iCalendar file: '.$e->getMessage(), 0, $e);
        }
        if (!$calendar instanceof VCalendar) {
            throw new \InvalidArgumentException('This is not an iCalendar file: it must start with BEGIN:VCALENDAR.');
        }

        // An occurrence changed alone is another VEVENT, with the same UID
        $groups = [];
        foreach ($calendar->select('VEVENT') as $index => $event) {
            if ($event instanceof VEvent && isset($event->DTSTART)) {
                $uid = trim((string) ($event->UID ?? ''));
                $groups['' === $uid ? 'event-'.$index : $uid][] = $event;
            }
        }

        $limit = Settings::$maxRecurrences;
        Settings::$maxRecurrences = self::MAX_OCCURRENCES;
        try {
            $events = [];
            foreach ($groups as $uid => $group) {
                try {
                    array_push($events, ...$this->readGroup((string) $uid, $group, $range, $untitled));
                } catch (\Exception) {
                    // A mistake in an event must not hide the others
                }
            }
        } finally {
            Settings::$maxRecurrences = $limit;
        }

        return $events;
    }

    /**
     * @param non-empty-list<VEvent> $group
     *
     * @return list<Event>
     */
    private function readGroup(string $uid, array $group, CalendarRange $range, string $untitled): array
    {
        $isSeries = \count($group) > 1;
        foreach ($group as $event) {
            $isSeries = $isSeries || isset($event->RRULE) || isset($event->RDATE);
            $rule = $event->RRULE ?? null;
            if ($rule instanceof Recur) {
                $rule->setParts(self::safeRule($rule->getParts(), $event->DTSTART ?? null));
                // The iterator would forget the rule, and show the additional dates only
                unset($event->RDATE);
            }
        }

        $utc = new \DateTimeZone('UTC');
        [$wallStart, $wallEnd] = $this->serializer->toWallRange($range);
        $events = [];
        for ($iterator = new EventIterator($group, null, $this->serializer->getTimezone()); null !== $start = $iterator->getDtStart(); $iterator->next()) {
            $event = $iterator->getEventObject();
            // The iterator does not read the duration of an occurrence changed alone
            $end = isset($event->DURATION) ? $start->add($event->DURATION->getDateInterval()) : $iterator->getDtEnd() ?? $start;
            $property = $event->DTSTART ?? null;
            $allDay = $property instanceof DateTime && !$property->hasTime();
            if ($allDay) {
                // A day is a date, whatever the time zone. When the clocks change, it does not last 24 hours
                $start = new \DateTimeImmutable($start->format('Y-m-d'), $utc);
                $end = max($start->modify('+1 day'), new \DateTimeImmutable($end->modify('+2 hours')->format('Y-m-d'), $utc));
            }
            [$from, $to] = $allDay ? [$wallStart, $wallEnd] : [$range->start, $range->end];
            // An occurrence changed alone can go before the others, but the next ones only go forward
            if ($start >= $to) {
                break;
            }
            if (($end <= $from && $start < $from) || 'CANCELLED' === strtoupper(trim((string) ($event->STATUS ?? '')))) {
                continue;
            }

            $id = $isSeries ? $uid.'@'.($allDay ? $start->format('Y-m-d') : $this->serializer->toWallTime($start)->format('Y-m-d\THis')) : $uid;
            $title = trim((string) ($event->SUMMARY ?? ''));
            $title = '' === $title ? $untitled : $title;
            $description = trim((string) ($event->DESCRIPTION ?? ''));
            $events[] = ($allDay ? Event::allDay($id, $title, $start, $end->modify('-1 day')) : Event::create($id, $title, $start, $end))
                ->description('' === $description ? null : $description);
        }

        return $events;
    }

    /**
     * The iterator goes hour by hour when a rule has BYHOUR. If no hour is right, it never stops, or only in the year 9999: a
     * file from another site must not be able to block the server.
     *
     * @param array<string, mixed> $parts
     * @param mixed                $start property DTSTART of the event
     *
     * @return array<string, mixed>
     *
     * @throws \InvalidArgumentException if the rule cannot be calculated safely
     */
    private static function safeRule(array $parts, mixed $start): array
    {
        $parts = array_change_key_case($parts, \CASE_UPPER);
        $frequency = \is_string($parts['FREQ'] ?? null) ? strtoupper($parts['FREQ']) : '';
        if (!\in_array($frequency, ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'], true)) {
            throw new \InvalidArgumentException('An event is repeated once a day at most.');
        }
        if (!isset($parts['BYHOUR'])) {
            return $parts;
        }

        $hours = [];
        foreach ((array) $parts['BYHOUR'] as $hour) {
            if (!\is_string($hour) || 1 !== preg_match('/^\d{1,2}$/', $hour) || (int) $hour > 23) {
                throw new \InvalidArgumentException('BYHOUR must be between 0 and 23.');
            }
            $hours[] = (string) (int) $hour;
        }
        if ($start instanceof DateTime && (!$start->hasTime() || $hours === [$start->getDateTime()?->format('G')])) {
            // Same hour as the start: the rule says it twice
            unset($parts['BYHOUR']);
        } elseif ('DAILY' === $frequency && '1' !== (string) ($parts['INTERVAL'] ?? '1')) {
            // "Every 7 days, on Tuesday", from a Monday: never
            throw new \InvalidArgumentException('BYHOUR and INTERVAL cannot be used together.');
        } else {
            $parts['BYHOUR'] = $hours;
        }

        return $parts;
    }
}
