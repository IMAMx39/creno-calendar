<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * Immutable calendar event: each method returns a new instance.
 *
 *     Event::create($booking->getId(), 'Meeting', $booking->getStart(), $booking->getEnd())
 *         ->color('green')
 *         ->url('/bookings/42')
 *         ->movable('/bookings/42/move');
 *
 * All-day event, where the last day is included:
 *
 *     Event::allDay('holidays', 'Holidays', new \DateTimeImmutable('2026-12-24'), new \DateTimeImmutable('2026-12-31'))
 */
final class Event
{
    private ?string $description = null;
    private ?string $color = null;
    private ?string $url = null;
    private ?string $moveUrl = null;
    private ?string $resource = null;
    private ?Recurrence $recurrence = null;

    /**
     * @param \DateTimeImmutable $end excluded; for an all-day event, midnight after the last day
     */
    private function __construct(
        private readonly string $id,
        private readonly string $title,
        private readonly \DateTimeImmutable $start,
        private readonly \DateTimeImmutable $end,
        private readonly bool $allDay,
    ) {
        if ('' === $id) {
            throw new \InvalidArgumentException('An event id cannot be empty.');
        }
        if ('' === trim($title)) {
            throw new \InvalidArgumentException(\sprintf('The title of the event "%s" cannot be empty.', $id));
        }
    }

    /**
     * @param \DateTimeInterface $end excluded; it can be equal to the start, but not before it
     */
    public static function create(int|string|\Stringable $id, string $title, \DateTimeInterface $start, \DateTimeInterface $end): self
    {
        if ($end < $start) {
            throw new \InvalidArgumentException(\sprintf('The event "%s" ends (%s) before it starts (%s).', $id, $end->format('c'), $start->format('c')));
        }

        return new self((string) $id, $title, \DateTimeImmutable::createFromInterface($start), \DateTimeImmutable::createFromInterface($end), false);
    }

    /**
     * The dates are used as they are written, without any time zone conversion. Their time is ignored.
     *
     * @param \DateTimeInterface|null $lastDay included; null = a single day
     */
    public static function allDay(int|string|\Stringable $id, string $title, \DateTimeInterface $firstDay, ?\DateTimeInterface $lastDay = null): self
    {
        $utc = new \DateTimeZone('UTC');
        $start = new \DateTimeImmutable($firstDay->format('Y-m-d'), $utc);
        $last = new \DateTimeImmutable(($lastDay ?? $firstDay)->format('Y-m-d'), $utc);
        if ($last < $start) {
            throw new \InvalidArgumentException(\sprintf('The last day of the event "%s" (%s) is before its first day (%s).', $id, $last->format('Y-m-d'), $start->format('Y-m-d')));
        }

        return new self((string) $id, $title, $start, $last->modify('+1 day'), true);
    }

    public function description(?string $description): self
    {
        $clone = clone $this;
        $clone->description = $description;

        return $clone;
    }

    /**
     * @param string|null $color CSS name ("green") or hexadecimal code ("#0a0", "#00aa00"); null = default color
     */
    public function color(?string $color): self
    {
        $clone = clone $this;
        $clone->color = null === $color ? null : Color::check($color);

        return $clone;
    }

    /**
     * Page opened by a click on the event: relative, http or https. null = the event does not open anything.
     */
    public function url(?string $url): self
    {
        $clone = clone $this;
        $clone->url = null === $url ? null : Url::check($url);

        return $clone;
    }

    /**
     * Lets the user move the event and change its duration.
     *
     * This only changes the interface: the controller must still check the permissions.
     *
     * @param string|null $url URL that receives the new dates (POST): relative, http or https. null = the event does not move.
     */
    public function movable(?string $url): self
    {
        $clone = clone $this;
        $clone->moveUrl = null === $url ? null : Url::check($url);

        return $clone;
    }

    /**
     * Room, person, vehicle… that the event takes up: the id given to CalendarResource::create(). null = none.
     */
    public function resource(int|string|\Stringable|null $id): self
    {
        $id = null === $id ? null : (string) $id;
        if ('' === $id) {
            throw new \InvalidArgumentException(\sprintf('The resource id of the event "%s" cannot be empty: use null for an event without a resource.', $this->id));
        }

        $clone = clone $this;
        $clone->resource = $id;

        return $clone;
    }

    /**
     * Repeats the event, which is the first occurrence. Needs the "rlanvin/php-rrule" package.
     *
     *     Event::create(42, 'Team meeting', $monday9am, $monday10am)
     *         ->repeat('FREQ=WEEKLY;BYDAY=MO;UNTIL=20270630', except: ['2026-12-28'])
     *
     * Give the period to load to calendarEvents(): Creno only sends the occurrences of this period. They keep the time of
     * the event when the clocks change. The query of the application must also find the events that started before.
     *
     * The url() of an occurrence receives its day: "?occurrence=2026-12-28".
     *
     * @param string|null                         $rule   rule of iCalendar (RFC 5545), at most once a day; null = no repetition.
     *                                                    The start of the event must follow the rule: here, it is a Monday
     * @param iterable<\DateTimeInterface|string> $except days without an occurrence, canceled or saved as another event. Only
     *                                                    the day counts, used as it is written: "2026-12-28"
     */
    public function repeat(?string $rule, iterable $except = []): self
    {
        try {
            $recurrence = null === $rule ? null : new Recurrence($rule, $except);
        } catch (\InvalidArgumentException $e) {
            throw new \InvalidArgumentException(\sprintf('The event "%s" cannot be repeated: %s', $this->id, $e->getMessage()), 0, $e);
        }

        $clone = clone $this;
        $clone->recurrence = $recurrence;

        return $clone;
    }

    /**
     * @internal use EventSerializer
     */
    public function getRecurrence(): ?Recurrence
    {
        return $this->recurrence;
    }

    /**
     * @internal use EventSerializer
     *
     * @param \Closure(\DateTimeImmutable, \DateTimeImmutable, bool): array{string, string} $formatPeriod receives the start, the end and whether the event lasts all day
     *
     * @return array{id: string, title: string, start: string, end: string, allDay: bool, description?: string, color?: string, url?: string, moveUrl?: string, resource?: string}
     */
    public function toArray(\Closure $formatPeriod): array
    {
        [$start, $end] = $formatPeriod($this->start, $this->end, $this->allDay);

        return [
            'id' => $this->id,
            'title' => $this->title,
            'start' => $start,
            'end' => $end,
            'allDay' => $this->allDay,
            ...array_filter([
                'description' => $this->description,
                'color' => $this->color,
                'url' => $this->url,
                'moveUrl' => $this->moveUrl,
                'resource' => $this->resource,
            ], static fn (?string $value): bool => null !== $value),
        ];
    }
}
