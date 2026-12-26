<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * New dates of an event that the user moved, or whose duration they changed, and its resource.
 *
 * The dates are in the default time zone of PHP: Doctrine can save them as they are.
 *
 * With Event::repeat(), the user chooses between a single occurrence and the whole series:
 *
 *     if (null !== $change->occurrence) {
 *         // Only this one: add $change->occurrence to the exceptions of the series, and save a new event with the new dates
 *     } else {
 *         // The whole series: $change->start and $change->end are the new dates of the event itself, on the same day
 *     }
 */
final readonly class EventChange
{
    /**
     * @param \DateTimeImmutable      $end        excluded; for an all-day event, midnight after the last day (see lastDay()).
     *                                            Same as the start for an event without duration
     * @param bool                    $allDay     whether the event now lasts all day
     * @param string|null             $resource   id of the resource where the event is now; null = none. It comes from the browser:
     *                                            the controller must check that it exists and that the user may use it
     * @param \DateTimeImmutable|null $occurrence day of the only occurrence to change, at midnight, before its move; null = the
     *                                            whole series, or an event that is not repeated. It comes from the browser
     */
    public function __construct(
        public \DateTimeImmutable $start,
        public \DateTimeImmutable $end,
        public bool $allDay = false,
        public ?string $resource = null,
        public ?\DateTimeImmutable $occurrence = null,
    ) {
        if ($end < $start || ($allDay && $end == $start)) {
            throw new \InvalidArgumentException(\sprintf('The event must end (%s) after it starts (%s).', $end->format('c'), $start->format('c')));
        }
    }

    /**
     * Last day of an all-day event, included: the value expected by Event::allDay().
     */
    public function lastDay(): \DateTimeImmutable
    {
        if (!$this->allDay) {
            throw new \LogicException('Only an all-day event has a last day: check $change->allDay first, or use $change->end.');
        }

        return $this->end->modify('-1 day')->setTime(0, 0);
    }
}
