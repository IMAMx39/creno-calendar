<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * Writes events in the iCalendar format (RFC 5545), read by Google Calendar, Outlook, Apple Calendar….
 *
 * @internal use CalendarTrait::calendarFile()
 */
final class IcalWriter
{
    private const DATE = 'Ymd';
    private const DATE_TIME = 'Ymd\THis';
    /** Length of a line in bytes, without its end. */
    private const LINE = 75;
    /** Number of years checked to find the rule of the clock changes. */
    private const YEARS = 10;
    private const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

    public function __construct(
        private readonly EventSerializer $serializer,
    ) {
    }

    /**
     * @param iterable<Event> $events
     * @param string|null     $name   name of the calendar in the other application
     * @param string|null     $origin address of the site ("https://example.com"), for the links and the ids
     */
    public function write(iterable $events, ?string $name = null, ?string $origin = null): string
    {
        $timezone = $this->serializer->getTimezone();
        $now = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        $needsTimezone = false;
        $lines = [];
        foreach ($events as $event) {
            // A series follows the clocks of its time zone. The other events are exact in UTC, which every application understands
            $local = null !== $event->getRecurrence() && 'UTC' !== $timezone->getName();
            array_push($lines, ...$this->event($event, $local, $now, $origin));
            $needsTimezone = $needsTimezone || $local;
        }

        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Creno//Creno Calendar//EN',
            'CALSCALE:GREGORIAN',
            ...(null === $name ? [] : ['X-WR-CALNAME:'.self::escape($name)]),
            ...($needsTimezone ? self::timezone($timezone, $now) : []),
            ...$lines,
            'END:VCALENDAR',
        ];

        return implode('', array_map(self::fold(...), $lines));
    }

    /**
     * @return list<string>
     */
    private function event(Event $event, bool $local, \DateTimeImmutable $now, ?string $origin): array
    {
        $allDay = false;
        $start = $now;
        $data = $event->toArray(function (\DateTimeImmutable $from, \DateTimeImmutable $to, bool $isAllDay) use ($local, &$allDay, &$start): array {
            $allDay = $isAllDay;
            $start = $isAllDay ? $from : $this->serializer->toWallTime($from);

            return [$this->date('DTSTART', $from, $isAllDay, $local), $from == $to ? '' : $this->date('DTEND', $to, $isAllDay, $local)];
        });

        $url = self::absoluteUrl($data['url'] ?? null, $origin);
        $recurrence = $event->getRecurrence();

        return [
            'BEGIN:VEVENT',
            'UID:'.self::escape($data['id'].'@'.(parse_url($origin ?? '', \PHP_URL_HOST) ?: 'creno')),
            'DTSTAMP:'.$now->format(self::DATE_TIME).'Z',
            $data['start'],
            // An end equal to the start is not allowed: without an end, the event has no duration
            ...('' === $data['end'] ? [] : [$data['end']]),
            ...(null === $recurrence ? [] : $this->recurrence($recurrence, $start, $allDay, $local)),
            'SUMMARY:'.self::escape($data['title']),
            ...(isset($data['description']) ? ['DESCRIPTION:'.self::escape($data['description'])] : []),
            ...(null === $url ? [] : ['URL:'.$url]),
            'END:VEVENT',
        ];
    }

    private function date(string $property, \DateTimeImmutable $date, bool $allDay, bool $local): string
    {
        if ($allDay) {
            return $property.';VALUE=DATE:'.EventSerializer::readable($date)->format(self::DATE);
        }
        if ($local) {
            return $property.$this->localTime(EventSerializer::readable($this->serializer->toWallTime($date)));
        }

        return $property.':'.EventSerializer::readable($date->setTimezone(new \DateTimeZone('UTC')))->format(self::DATE_TIME).'Z';
    }

    private function localTime(\DateTimeImmutable $wallTime): string
    {
        return ';TZID='.$this->serializer->getTimezone()->getName().':'.$wallTime->format(self::DATE_TIME);
    }

    /**
     * @param \DateTimeImmutable $start displayed time of the first occurrence
     *
     * @return list<string>
     */
    private function recurrence(Recurrence $recurrence, \DateTimeImmutable $start, bool $allDay, bool $local): array
    {
        $rule = [];
        foreach ($recurrence->getRule() as $name => $value) {
            if ('UNTIL' === $name) {
                // The format of iCalendar depends on the one of the start
                $until = $recurrence->getUntil($this->serializer->getTimezone());
                $value = $allDay ? $until->format(self::DATE) : $this->serializer->fromWallTime($until)->setTimezone(new \DateTimeZone('UTC'))->format(self::DATE_TIME).'Z';
            }
            $rule[] = $name.'='.$value;
        }

        $lines = ['RRULE:'.implode(';', $rule)];
        foreach ($recurrence->getExceptions() as $day) {
            $date = new \DateTimeImmutable($day.' '.$start->format('H:i:s'), new \DateTimeZone('UTC'));
            $lines[] = 'EXDATE'.match (true) {
                $allDay => ';VALUE=DATE:'.$date->format(self::DATE),
                $local => $this->localTime($date),
                default => ':'.$date->format(self::DATE_TIME).'Z',
            };
        }

        return $lines;
    }

    /**
     * Description of a time zone, needed by the applications that do not know its name.
     *
     * @return list<string>
     */
    private static function timezone(\DateTimeZone $timezone, \DateTimeImmutable $now): array
    {
        $year = (int) $now->format('Y');
        $utc = new \DateTimeZone('UTC');
        $transitions = $timezone->getTransitions(
            (new \DateTimeImmutable($year.'-01-01', $utc))->getTimestamp(),
            (new \DateTimeImmutable(($year + self::YEARS).'-01-01', $utc))->getTimestamp() - 1,
        ) ?: [];
        // The first one is not a change, but the state at the beginning
        $offset = array_shift($transitions)['offset'] ?? $timezone->getOffset($now);

        $changes = [];
        foreach ($transitions as $transition) {
            if ($transition['offset'] !== $offset) {
                $changes[] = [new \DateTimeImmutable('@'.($transition['ts'] + $offset)), $offset, $transition['offset']];
                $offset = $transition['offset'];
            }
        }

        $lines = ['BEGIN:VTIMEZONE', 'TZID:'.$timezone->getName()];
        if ([] === $changes) {
            array_push($lines, ...self::observance('19700101T000000', $offset, $offset));
        } elseif (null !== $rules = self::yearlyRules($changes)) {
            foreach ($rules as [$start, $from, $to, $rule]) {
                array_push($lines, ...self::observance($start, $from, $to, $rule));
            }
        } else {
            // The dates follow no simple rule, for example because of Ramadan
            array_push($lines, ...self::observance('19700101T000000', $changes[0][1], $changes[0][1]));
            foreach ($changes as [$date, $from, $to]) {
                array_push($lines, ...self::observance($date->format(self::DATE_TIME), $from, $to));
            }
        }
        $lines[] = 'END:VTIMEZONE';

        return $lines;
    }

    /**
     * "Last Sunday of March", if it is true every year.
     *
     * @param non-empty-list<array{\DateTimeImmutable, int, int}> $changes displayed time before the change, offsets before and after
     *
     * @return list<array{string, int, int, string}>|null
     */
    private static function yearlyRules(array $changes): ?array
    {
        $groups = [];
        foreach ($changes as [$date, $from, $to]) {
            $groups[$date->format('n w His').' '.$from.' '.$to][] = $date;
        }
        if (2 !== \count($groups)) {
            return null;
        }

        $rules = [];
        foreach ($groups as $dates) {
            if (self::YEARS !== \count($dates)) {
                return null;
            }
            $weeks = array_unique(array_map(static fn (\DateTimeImmutable $date): int => intdiv((int) $date->format('j') - 1, 7) + 1, $dates));
            $isLast = [] === array_filter($dates, static fn (\DateTimeImmutable $date): bool => (int) $date->format('j') + 7 <= (int) $date->format('t'));
            if (!$isLast && 1 !== \count($weeks)) {
                return null;
            }
            $week = $isLast ? -1 : $weeks[0];
            [$first] = $dates;
            [, $from, $to] = $changes[array_search($first, array_column($changes, 0), true)];

            // Since 1970, for the series that have already started
            $month = new \DateTimeImmutable('1970-'.$first->format('m').'-01 '.$first->format('H:i:s'), new \DateTimeZone('UTC'));
            $day = 1 + ((int) $first->format('w') - (int) $month->format('w') + 7) % 7 + 7 * (max($week, 1) - 1);
            while ($isLast && $day + 7 <= (int) $month->format('t')) {
                $day += 7;
            }
            $rules[] = [
                $month->modify('+'.($day - 1).' days')->format(self::DATE_TIME),
                $from,
                $to,
                \sprintf('FREQ=YEARLY;BYMONTH=%d;BYDAY=%d%s', $first->format('n'), $week, self::WEEKDAYS[(int) $first->format('w')]),
            ];
        }

        return $rules;
    }

    /**
     * @return list<string>
     */
    private static function observance(string $start, int $from, int $to, ?string $rule = null): array
    {
        $type = $to > $from ? 'DAYLIGHT' : 'STANDARD';

        return [
            'BEGIN:'.$type,
            'DTSTART:'.$start,
            'TZOFFSETFROM:'.self::offset($from),
            'TZOFFSETTO:'.self::offset($to),
            ...(null === $rule ? [] : ['RRULE:'.$rule]),
            'END:'.$type,
        ];
    }

    private static function offset(int $seconds): string
    {
        return ($seconds < 0 ? '-' : '+').gmdate(0 === $seconds % 60 ? 'Hi' : 'His', abs($seconds));
    }

    /**
     * The other application does not know the site: a relative address needs the origin.
     */
    private static function absoluteUrl(?string $url, ?string $origin): ?string
    {
        return match (true) {
            null === $url => null,
            1 === preg_match('#^https?://#i', $url) => $url,
            null !== $origin && 1 === preg_match('#^/(?![/\\\\])#', $url) => $origin.$url,
            default => null,
        };
    }

    private static function escape(string $text): string
    {
        $text = str_replace(["\r\n", "\r"], "\n", $text);

        // The other control characters are not allowed
        return preg_replace('/[\x00-\x08\x0B-\x1F\x7F]/', '', strtr($text, ['\\' => '\\\\', ';' => '\;', ',' => '\,', "\n" => '\n'])) ?? '';
    }

    /**
     * A long line is cut, but not in the middle of a character.
     */
    private static function fold(string $line): string
    {
        $folded = '';
        $length = self::LINE;
        while (\strlen($line) > $length) {
            $cut = $length;
            while ($cut > 1 && 0x80 === (\ord($line[$cut]) & 0xC0)) {
                --$cut;
            }
            $folded .= substr($line, 0, $cut)."\r\n ";
            $line = substr($line, $cut);
            // The space counts
            $length = self::LINE - 1;
        }

        return $folded.$line."\r\n";
    }
}
