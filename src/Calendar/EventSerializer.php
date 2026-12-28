<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * Converts the dates between PHP and the calendar.
 *
 * JavaScript only handles the time to display, without offset ("2026-12-24T09:30:00"), in the time zone of the
 * calendar. An all-day event is a date ("2026-12-24"), which is never converted.
 *
 * @internal
 */
final class EventSerializer
{
    private const DATE = 'Y-m-d';
    private const DATE_TIME = 'Y-m-d\TH:i:s';
    private const DAY = 86400;
    /** Dates that the calendar can read: their year has four digits. */
    private const FIRST = '0001-01-01T00:00:00';
    private const LAST = '9999-12-31T23:59:59';

    /**
     * @param string|null $timezone time zone of the calendar; null or empty = default time zone of PHP
     */
    public function __construct(
        private readonly ?string $timezone = null,
    ) {
    }

    /**
     * @return array{id: string, title: string, start: string, end: string, allDay: bool, description?: string, color?: string, url?: string, moveUrl?: string, resource?: string}
     */
    public function serialize(Event $event): array
    {
        return $event->toArray(function (\DateTimeImmutable $start, \DateTimeImmutable $end, bool $allDay): array {
            if ($allDay) {
                return [self::readable($start)->format(self::DATE), self::readable($end)->format(self::DATE)];
            }

            $wallStart = $this->toWallTime($start);
            $wallEnd = $this->toWallTime($end);
            // When the clocks go back, an event from 02:45 to the second 02:15 would end before it starts: keep its duration
            if ($wallEnd <= $wallStart) {
                $wallEnd = self::addSeconds($wallStart, $end->getTimestamp() - $start->getTimestamp());
            }

            return [self::readable($wallStart)->format(self::DATE_TIME), self::readable($wallEnd)->format(self::DATE_TIME)];
        });
    }

    /**
     * Same as serialize(), but a recurring event becomes its occurrences of the period.
     *
     * @return list<array<string, mixed>>
     */
    public function serializeAll(Event $event, ?CalendarRange $range): array
    {
        $data = $this->serialize($event);
        $recurrence = $event->getRecurrence();
        if (null === $recurrence) {
            return [$data];
        }
        if (null === $range) {
            throw new \LogicException(\sprintf('The event "%s" is repeated: give the period to show to calendarEvents($events, $range), with a CalendarRange argument in the controller.', $data['id']));
        }

        $utc = new \DateTimeZone('UTC');
        $start = new \DateTimeImmutable($data['start'], $utc);
        $end = new \DateTimeImmutable($data['end'], $utc);
        $duration = $end->getTimestamp() - $start->getTimestamp();

        $occurrences = [];
        foreach ($recurrence->between($start, $end, ...$this->toWallRange($range), timezone: $this->getTimezone()) as $occurrence) {
            $day = $occurrence->format(self::DATE);
            // When the clocks go forward, 02:30 does not exist and becomes 03:30, as for the other events
            $occurrenceStart = $data['allDay'] ? $occurrence : $this->toWallTime($this->fromWallTime($occurrence));
            $format = $data['allDay'] ? self::DATE : self::DATE_TIME;

            $occurrences[] = [
                ...$data,
                'id' => $data['id'].'@'.$day,
                'start' => $occurrenceStart->format($format),
                'end' => self::addSeconds($occurrenceStart, $duration)->format($format),
                ...(isset($data['url']) ? ['url' => Url::withParameter($data['url'], 'occurrence', $day)] : []),
                'occurrence' => $day,
                'series' => ['id' => $data['id'], 'start' => $data['start'], 'end' => $data['end']],
            ];
        }

        return $occurrences;
    }

    /**
     * @return array{\DateTimeImmutable, \DateTimeImmutable} displayed times, held by UTC dates
     */
    public function toWallRange(CalendarRange $range): array
    {
        // Whole days are dates of the calendar, whatever the time zone of PHP
        $wall = fn (\DateTimeImmutable $date): \DateTimeImmutable => $range->allDay ? new \DateTimeImmutable($date->format(self::DATE), new \DateTimeZone('UTC')) : $this->toWallTime($date);

        return [$wall($range->start), $wall($range->end)];
    }

    /**
     * @throws \InvalidArgumentException if a date is invalid, or if the end is not after the start
     */
    public function createRange(string $start, string $end, ?string $resource = null): CalendarRange
    {
        return new CalendarRange(...$this->parsePeriod($start, $end), resource: $resource);
    }

    /**
     * @throws \InvalidArgumentException if a date is invalid, or if the end is before the start
     */
    public function createChange(string $start, string $end, ?string $resource = null, ?string $occurrence = null): EventChange
    {
        if (null !== $occurrence && !self::isDate($occurrence)) {
            throw new \InvalidArgumentException(\sprintf('The occurrence "%s" must be a day, without a time.', $occurrence));
        }

        return new EventChange(
            ...$this->parsePeriod($start, $end, true),
            resource: $resource,
            occurrence: null === $occurrence ? null : new \DateTimeImmutable($occurrence, new \DateTimeZone(date_default_timezone_get())),
        );
    }

    /**
     * @param bool $canBeEmpty whether a period with a time can end when it starts
     *
     * @return array{\DateTimeImmutable, \DateTimeImmutable, bool}
     */
    private function parsePeriod(string $start, string $end, bool $canBeEmpty = false): array
    {
        $allDay = self::isDate($start);
        if ($allDay !== self::isDate($end)) {
            throw new \InvalidArgumentException(\sprintf('The start "%s" and the end "%s" must both be dates, or both have a time.', $start, $end));
        }

        $default = new \DateTimeZone(date_default_timezone_get());
        if ($allDay) {
            return [new \DateTimeImmutable($start, $default), new \DateTimeImmutable($end, $default), true];
        }

        $utc = new \DateTimeZone('UTC');
        $wallStart = new \DateTimeImmutable($start, $utc);
        $wallEnd = new \DateTimeImmutable($end, $utc);
        // To check before the conversion: 02:30 can become 03:30, and end up after 03:00
        if ($wallEnd < $wallStart || (!$canBeEmpty && $wallEnd == $wallStart)) {
            throw new \InvalidArgumentException(\sprintf('The period must end (%s) after it starts (%s).', $end, $start));
        }

        $realStart = $this->fromWallTime($wallStart);
        $realEnd = $this->fromWallTime($wallEnd);
        // When the clocks go forward, 02:00 becomes 03:00: an event from 02:00 to 03:00 would be empty, keep its duration
        if ($realEnd <= $realStart) {
            $realEnd = self::addSeconds($realStart, $wallEnd->getTimestamp() - $wallStart->getTimestamp());
        }

        return [$realStart->setTimezone($default), $realEnd->setTimezone($default), false];
    }

    /**
     * Whether the value is a date (true) or a date with a time (false).
     */
    private static function isDate(string $value): bool
    {
        if (1 !== preg_match('/^(\d{4})-(\d\d)-(\d\d)(T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)?$/D', $value, $match)
            || !checkdate((int) $match[2], (int) $match[3], (int) $match[1])
        ) {
            throw new \InvalidArgumentException(\sprintf('Invalid date %s: "2026-12-24" or "2026-12-24T09:30:00" expected.', json_encode($value, \JSON_INVALID_UTF8_SUBSTITUTE)));
        }

        return !isset($match[4]);
    }

    /**
     * Time displayed by the calendar, held by a UTC date so that every day lasts 24 hours.
     */
    public function toWallTime(\DateTimeImmutable $date): \DateTimeImmutable
    {
        // Not with a text: PHP cannot read the year 10000
        return self::addSeconds($date, $this->getTimezone()->getOffset($date))->setTimezone(new \DateTimeZone('UTC'));
    }

    /**
     * An event "without an end" often ends on 9999-12-31, and even one day later once this day is included.
     */
    public static function readable(\DateTimeImmutable $date): \DateTimeImmutable
    {
        $utc = new \DateTimeZone('UTC');

        return min(max($date, new \DateTimeImmutable(self::FIRST, $utc)), new \DateTimeImmutable(self::LAST, $utc));
    }

    /**
     * PHP does not document which time it picks when it exists twice. The rule here is the one of iCalendar (RFC 5545):
     * the first of the two times and, for a time that does not exist, the offset used before the change.
     */
    public function fromWallTime(\DateTimeImmutable $wallTime): \DateTimeImmutable
    {
        $timezone = $this->getTimezone();
        $before = self::addSeconds($wallTime, -$timezone->getOffset(self::addSeconds($wallTime, -self::DAY)));
        $after = self::addSeconds($wallTime, -$timezone->getOffset(self::addSeconds($wallTime, self::DAY)));

        foreach ([min($before, $after), max($before, $after)] as $date) {
            if ($this->toWallTime($date) == $wallTime) {
                return $date;
            }
        }

        return $before;
    }

    /**
     * Time zone of the calendar.
     */
    public function getTimezone(): \DateTimeZone
    {
        return new \DateTimeZone(null === $this->timezone || '' === $this->timezone ? date_default_timezone_get() : $this->timezone);
    }

    private static function addSeconds(\DateTimeImmutable $date, int $seconds): \DateTimeImmutable
    {
        return $date->setTimestamp($date->getTimestamp() + $seconds);
    }
}
