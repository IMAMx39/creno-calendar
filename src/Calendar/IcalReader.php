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
    /** Occurrences of all the series of a file, from their start. */
    private const MAX_FILE_OCCURRENCES = 300000;
    /** Seconds: a rule without any date, such as February 30, takes time and has no occurrence to count. */
    private const MAX_TIME = 5;
    /** Events to show. */
    private const MAX_EVENTS = 10000;

    /**
     * @internal
     */
    public function __construct(
        private readonly EventSerializer $serializer,
    ) {
    }

    /**
     * The canceled events, the ones that cannot be understood, and the ones with an unusual rule such as FREQ=HOURLY, are left
     * out.
     *
     * @param string        $content  content of the file, and not its path
     * @param CalendarRange $range    period to read: a series becomes its occurrences of this period
     * @param string        $untitled title of the events that do not have one
     *
     * @return list<Event>
     *
     * @throws \InvalidArgumentException if the content is not an iCalendar file, or if it has too many events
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
        // This class has its own limits
        Settings::$maxRecurrences = -1;
        try {
            $events = [];
            $count = 0;
            $deadline = hrtime(true) + self::MAX_TIME * 1_000_000_000;
            foreach ($groups as $uid => $group) {
                try {
                    array_push($events, ...$this->readGroup((string) $uid, $group, $range, $untitled, $count));
                } catch (\Throwable) {
                    // A mistake in an event must not hide the others
                }
                if ($count > self::MAX_FILE_OCCURRENCES || \count($events) > self::MAX_EVENTS || hrtime(true) > $deadline) {
                    throw new \InvalidArgumentException('This iCalendar file has too many events, or too complex ones.');
                }
            }
        } finally {
            Settings::$maxRecurrences = $limit;
        }

        return $events;
    }

    /**
     * @param non-empty-list<VEvent> $group
     * @param int                    $count occurrences already read in the file
     *
     * @return list<Event>
     */
    private function readGroup(string $uid, array $group, CalendarRange $range, string $untitled, int &$count): array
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
        // The occurrences before the period are only counted: reading them is slow
        $first = $range->start->getTimestamp() - $this->longestDuration($group);
        $last = $count + self::MAX_OCCURRENCES;
        $events = [];
        for ($iterator = new EventIterator($group, null, $this->serializer->getTimezone()); null !== $start = $iterator->getDtStart(); $iterator->next()) {
            if (++$count > $last) {
                throw new \InvalidArgumentException('This event has too many occurrences.');
            }
            if ($start->getTimestamp() < $first) {
                continue;
            }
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
     * Longest duration of the events, in seconds, with a margin for the time zones and the clock changes.
     *
     * @param non-empty-list<VEvent> $group
     */
    private function longestDuration(array $group): int
    {
        $longest = 0;
        foreach ($group as $event) {
            $start = $event->DTSTART ?? null;
            $end = $event->DTEND ?? null;
            $start = $start instanceof DateTime ? $start->getDateTime($this->serializer->getTimezone()) : null;
            if (null === $start) {
                continue;
            }
            $last = match (true) {
                isset($event->DURATION) => $start->add($event->DURATION->getDateInterval()),
                $end instanceof DateTime => $end->getDateTime($this->serializer->getTimezone()),
                default => null,
            };
            $longest = max($longest, null === $last ? 0 : $last->getTimestamp() - $start->getTimestamp());
        }

        return $longest + 3 * 86400;
    }

    /**
     * The file can come from another site, and must not be able to block the server. The iterator looks for the next date
     * without a limit: some rules never have one, or only after thousands of years. It also ignores some parts, and would show
     * wrong dates. Only the rules that it calculates well are accepted: they are the ones of the usual applications.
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

        // Without a leading zero: the iterator does not find the month "02"
        foreach (['INTERVAL' => 1000, 'BYMONTH' => 12, 'BYMONTHDAY' => 31, 'BYYEARDAY' => 366, 'BYWEEKNO' => 53, 'BYSETPOS' => 366, 'BYHOUR' => 23] as $name => $max) {
            if (isset($parts[$name])) {
                $signed = \in_array($name, ['BYMONTHDAY', 'BYYEARDAY', 'BYWEEKNO', 'BYSETPOS'], true);
                $parts[$name] = self::numbers($parts[$name], $signed ? -$max : ('BYHOUR' === $name ? 0 : 1), $max);
            }
        }
        $interval = (int) ($parts['INTERVAL'][0] ?? 1);
        $parts['INTERVAL'] = (string) $interval;
        if (isset($parts['BYDAY'])) {
            $parts['BYDAY'] = array_values(array_unique(array_map(static fn (mixed $day): string => \is_string($day) ? strtoupper(trim($day)) : '', (array) $parts['BYDAY'])));
        }
        if (isset($parts['BYHOUR']) && $start instanceof DateTime && (!$start->hasTime() || $parts['BYHOUR'] === [$start->getDateTime()?->format('G')])) {
            // Same hour as the start: the rule says it twice
            unset($parts['BYHOUR']);
        }

        $names = array_values(array_intersect(['BYMONTH', 'BYMONTHDAY', 'BYYEARDAY', 'BYWEEKNO', 'BYDAY', 'BYHOUR', 'BYSETPOS'], array_keys($parts)));
        $days = \is_array($parts['BYDAY'] ?? null) ? $parts['BYDAY'] : [];
        // "The fifth Monday", but not the ninth one
        $setSize = [] === $days ? 31 : 5 * \count($days);
        $isSafe = match ($frequency) {
            // "Every 7 days, on Tuesday", from a Monday: never
            'DAILY' => \in_array($names, [[], ['BYDAY'], ['BYMONTH', 'BYDAY']], true) && ([] === $days || 0 !== $interval % 7)
                || 1 === $interval && \in_array($names, [['BYHOUR'], ['BYDAY', 'BYHOUR'], ['BYMONTH', 'BYDAY', 'BYHOUR']], true),
            'WEEKLY' => [] === array_diff($names, ['BYDAY', 'BYHOUR']),
            'MONTHLY' => [] === array_diff($names, ['BYMONTHDAY', 'BYDAY', 'BYSETPOS']),
            'YEARLY' => [] === $names
                || \in_array('BYMONTH', $names, true) && [] === array_diff($names, ['BYMONTH', 'BYMONTHDAY', 'BYDAY', 'BYSETPOS'])
                // After 400 years, the days of the week are the same again
                || 1 === $interval && (['BYYEARDAY'] === $names || ['BYWEEKNO'] === $names || ['BYWEEKNO', 'BYDAY'] === $names && [] === preg_grep('/\d/', $days)),
            default => false,
        };
        foreach (\is_array($parts['BYSETPOS'] ?? null) ? $parts['BYSETPOS'] : [] as $position) {
            $isSafe = $isSafe && abs((int) $position) <= $setSize;
        }

        return $isSafe ? $parts : throw new \InvalidArgumentException('This rule is not supported.');
    }

    /**
     * @return non-empty-list<string>
     */
    private static function numbers(mixed $values, int $min, int $max): array
    {
        $numbers = [];
        foreach ((array) $values as $value) {
            if (!\is_string($value) && !\is_int($value) || 1 !== preg_match('/^[+-]?\d{1,4}$/', (string) $value) || (int) $value < $min || (int) $value > $max || 0 === (int) $value && 0 !== $min) {
                throw new \InvalidArgumentException('A number of the rule is not valid.');
            }
            $numbers[] = (string) (int) $value;
        }

        return [] === $numbers ? throw new \InvalidArgumentException('A number of the rule is missing.') : array_values(array_unique($numbers));
    }
}
