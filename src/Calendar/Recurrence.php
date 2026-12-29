<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

use RRule\RRule;

/**
 * Rule of a recurring event, in the format of iCalendar (RFC 5545), without the days of its exceptions.
 *
 * Everything is calculated with the times displayed by the calendar, held by UTC dates: a meeting at 9:00 stays at 9:00
 * when the clocks change.
 *
 * @internal
 */
final class Recurrence
{
    private const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
    /** Beyond, the library calculates dates that PHP cannot read. */
    private const MAX_INTERVAL = 1000;
    /** These occurrences are counted from the first one, each time: about 27 years for an event of every day. */
    private const MAX_COUNT = 10000;

    /** @var array<string, string> */
    private readonly array $parts;

    /** @var array<string, true> */
    private readonly array $except;

    /**
     * @param iterable<\DateTimeInterface|string> $except days without an occurrence, used as they are written
     *
     * @throws \InvalidArgumentException if the rule or a day is invalid
     */
    public function __construct(string $rule, iterable $except = [])
    {
        if (!class_exists(RRule::class)) {
            throw new \LogicException('Recurring events need the "rlanvin/php-rrule" package. Try running "composer require rlanvin/php-rrule".');
        }

        $this->parts = self::parse($rule);

        $days = [];
        foreach ($except as $day) {
            $days[self::day($day)] = true;
        }
        $this->except = $days;

        // Checks the values now, and not when the calendar loads its events
        $utc = new \DateTimeZone('UTC');
        $day = new \DateTimeImmutable('2026-01-01', $utc);
        $this->findDates($day, $day, $day, $utc);
    }

    /**
     * Starts of the occurrences that have a part in the range. All the dates are displayed times, held by UTC dates.
     *
     * @param \DateTimeImmutable $start    start of the first occurrence
     * @param \DateTimeImmutable $end      end of the first occurrence, excluded
     * @param \DateTimeImmutable $rangeEnd excluded
     * @param \DateTimeZone      $timezone time zone of the calendar
     *
     * @return list<\DateTimeImmutable>
     */
    public function between(\DateTimeImmutable $start, \DateTimeImmutable $end, \DateTimeImmutable $rangeStart, \DateTimeImmutable $rangeEnd, \DateTimeZone $timezone): array
    {
        $duration = $end->getTimestamp() - $start->getTimestamp();
        $from = $rangeStart->setTimestamp($rangeStart->getTimestamp() - $duration);

        $occurrences = [];
        foreach ($this->findDates($start, $from, $rangeEnd, $timezone) as $date) {
            $occurrence = \DateTimeImmutable::createFromInterface($date);
            // The library includes both ends. An event without duration is shown at the start of the range
            if ($occurrence >= $rangeEnd || ($duration > 0 && $occurrence <= $from) || isset($this->except[$occurrence->format('Y-m-d')])) {
                continue;
            }
            $occurrences[] = $occurrence;
        }

        return $occurrences;
    }

    /**
     * @return array<string, string> parts of the rule, UNTIL as it was written
     */
    public function getRule(): array
    {
        return $this->parts;
    }

    /**
     * Last time displayed, for a rule that has UNTIL.
     */
    public function getUntil(\DateTimeZone $timezone): \DateTimeImmutable
    {
        return self::parseUntil($this->parts['UNTIL'], $timezone);
    }

    /**
     * @return list<string> days without an occurrence: "2026-12-28"
     */
    public function getExceptions(): array
    {
        return array_keys($this->except);
    }

    /**
     * @return array<string, string>
     */
    private static function parse(string $rule): array
    {
        $parts = [];
        foreach (explode(';', preg_replace('/^RRULE:/', '', strtoupper(trim($rule))) ?? '') as $part) {
            if (1 !== preg_match('/^([A-Z]+)=([A-Z0-9,+-]+)$/D', $part, $match) || isset($parts[$match[1]])) {
                throw new \InvalidArgumentException(\sprintf('a rule such as "FREQ=WEEKLY;BYDAY=MO" is expected, %s given.', json_encode($rule, \JSON_INVALID_UTF8_SUBSTITUTE | \JSON_UNESCAPED_SLASHES)));
            }
            $parts[$match[1]] = $match[2];
        }

        if (isset($parts['DTSTART'])) {
            throw new \InvalidArgumentException('DTSTART is the start of the event, remove it from the rule.');
        }
        if ((int) ($parts['INTERVAL'] ?? 1) > self::MAX_INTERVAL) {
            throw new \InvalidArgumentException(\sprintf('INTERVAL cannot be greater than %d.', self::MAX_INTERVAL));
        }
        if ((int) ($parts['COUNT'] ?? 1) > self::MAX_COUNT) {
            throw new \InvalidArgumentException(\sprintf('COUNT cannot be greater than %d.', self::MAX_COUNT));
        }
        // A day identifies an occurrence, even when the time of the event changes
        if (!\in_array($parts['FREQ'] ?? null, self::FREQUENCIES, true) || [] !== array_intersect_key($parts, ['BYHOUR' => 0, 'BYMINUTE' => 0, 'BYSECOND' => 0])) {
            throw new \InvalidArgumentException(\sprintf('an event can be repeated once a day at most: FREQ must be %s, without BYHOUR, BYMINUTE or BYSECOND.', implode(', ', self::FREQUENCIES)));
        }

        return $parts;
    }

    /**
     * @return array<\DateTimeInterface> both ends are included
     */
    private function findDates(\DateTimeImmutable $start, \DateTimeImmutable $from, \DateTimeImmutable $to, \DateTimeZone $timezone): array
    {
        $parts = $this->parts;
        if (isset($parts['UNTIL'])) {
            $parts['UNTIL'] = self::parseUntil($parts['UNTIL'], $timezone);
        }
        $rule = new RRule(['DTSTART' => $start] + $parts);
        if (isset($parts['UNTIL']) && $parts['UNTIL'] < $from) {
            return [];
        }

        $near = isset($parts['COUNT']) ? $start : self::startNear($start, $from, $this->parts['FREQ'], (int) ($this->parts['INTERVAL'] ?? 1));
        if ($near > $start) {
            $rule = new RRule(['DTSTART' => $near] + $parts + self::partsOfStart($start, $parts));
        }

        $dates = [];
        try {
            foreach ($rule as $date) {
                if ($date > $to) {
                    break;
                }
                if ($date >= $from) {
                    $dates[] = $date;
                }
            }
        } catch (\Error) {
            // No other date before the year 10000, which PHP cannot read: the 30th of February, for example
        }

        return $dates;
    }

    /**
     * The library reads a series from its start, and keeps all its dates in memory: a period far away would block the server.
     * This start is a whole number of intervals later, and at least one interval before the period: the first one can be cut.
     */
    private static function startNear(\DateTimeImmutable $start, \DateTimeImmutable $from, string $frequency, int $interval): \DateTimeImmutable
    {
        if ('DAILY' === $frequency || 'WEEKLY' === $frequency) {
            $step = $interval * ('WEEKLY' === $frequency ? 7 : 1);
            $skipped = intdiv(intdiv($from->getTimestamp() - $start->getTimestamp(), 86400), $step) - 2;

            return $skipped > 0 ? $start->modify(\sprintf('+%d days', $skipped * $step)) : $start;
        }

        $step = $interval * ('YEARLY' === $frequency ? 12 : 1);
        $months = 12 * ((int) $from->format('Y') - (int) $start->format('Y')) + (int) $from->format('n') - (int) $start->format('n');
        $skipped = intdiv($months, $step) - 2;
        if ($skipped <= 0) {
            return $start;
        }

        // The first day: the 31st does not exist in every month
        return $start->setDate((int) $start->format('Y'), ('YEARLY' === $frequency ? 1 : (int) $start->format('n')) + $skipped * $step, 1);
    }

    /**
     * What the start says when the rule does not: "every month" is on the same day of the month.
     *
     * @param array<string, mixed> $parts
     *
     * @return array<string, string>
     */
    private static function partsOfStart(\DateTimeImmutable $start, array $parts): array
    {
        if ([] !== array_intersect_key($parts, ['BYWEEKNO' => 0, 'BYYEARDAY' => 0, 'BYMONTHDAY' => 0, 'BYDAY' => 0])) {
            return [];
        }

        return match ($parts['FREQ']) {
            'MONTHLY' => ['BYMONTHDAY' => $start->format('j')],
            'YEARLY' => ['BYMONTHDAY' => $start->format('j'), 'BYMONTH' => $start->format('n')],
            default => [],
        };
    }

    /**
     * Last time displayed: "20261231" (this day is included), "20261231T090000", or "20261231T080000Z" in UTC.
     */
    private static function parseUntil(string $until, \DateTimeZone $timezone): \DateTimeImmutable
    {
        $utc = new \DateTimeZone('UTC');
        $inUtc = str_ends_with($until, 'Z');
        $time = 8 === \strlen($until) ? $until.'T235959' : substr($until, 0, 15);
        $date = \DateTimeImmutable::createFromFormat('!Ymd\THis', $time, $utc);
        // PHP accepts the 30th of February
        if (false === $date || $date->format('Ymd\THis') !== $time || !\in_array(\strlen($until), [8, $inUtc ? 16 : 15], true)) {
            throw new \InvalidArgumentException(\sprintf('UNTIL=%s is not a date: UNTIL=20261231 or UNTIL=20261231T225959Z is expected.', $until));
        }

        return $inUtc ? new \DateTimeImmutable($date->setTimezone($timezone)->format('Y-m-d H:i:s'), $utc) : $date;
    }

    private static function day(\DateTimeInterface|string $day): string
    {
        if ($day instanceof \DateTimeInterface) {
            return $day->format('Y-m-d');
        }
        if (1 !== preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D', $day, $match) || !checkdate((int) $match[2], (int) $match[3], (int) $match[1])) {
            throw new \InvalidArgumentException(\sprintf('the exception %s is not a day such as "2026-12-28".', json_encode($day, \JSON_INVALID_UTF8_SUBSTITUTE)));
        }

        return $day;
    }
}
