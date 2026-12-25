<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * Period shown by the calendar, or slot chosen by the user.
 *
 * The dates are in the default time zone of PHP, like the ones read by Doctrine. The end is excluded:
 *
 *     WHERE e.start < :end AND e.end > :start
 */
final readonly class CalendarRange
{
    /**
     * @param \DateTimeImmutable $end      excluded
     * @param bool               $allDay   whether the period is made of whole days
     * @param string|null        $resource id of the resource of the slot; null = none, or a period to load. It comes from the
     *                                     browser: the controller must check that it exists and that the user may use it
     */
    public function __construct(
        public \DateTimeImmutable $start,
        public \DateTimeImmutable $end,
        public bool $allDay = false,
        public ?string $resource = null,
    ) {
        if ($end <= $start) {
            throw new \InvalidArgumentException(\sprintf('The period must end (%s) after it starts (%s).', $end->format('c'), $start->format('c')));
        }
    }
}
