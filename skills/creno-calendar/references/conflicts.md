# Refuse two events at the same time

Creno shows the events and never compares them: the application decides what a conflict is.

## Without repeated events

One query is enough. The end is excluded, so an event that ends at 10:00 and another one that starts at 10:00 are both accepted.
`isTaken()` in the section "A complete example with Doctrine" of the README does this. With rooms, add the room to the query.

Always leave out the event that moves: without this, it is in conflict with its own previous place.

## With repeated events

A weekly event that started in January occupies a slot in June, but the database only contains its first date. The query must
also return the series, and PHP must compute their dates.

This example uses an entity with `startsAt`, `endsAt`, `rule` (nullable string) and `exceptions` (JSON, days such as
`2026-12-28`), as in the section "Recurring events" of the README:

```php
// src/Planning/Availability.php
namespace App\Planning;

use App\Entity\Booking;
use Doctrine\ORM\EntityManagerInterface;
use RRule\RRule;

final readonly class Availability
{
    public function __construct(
        private EntityManagerInterface $entityManager,
    ) {
    }

    /**
     * @param \DateTimeImmutable $end excluded
     */
    public function isTaken(\DateTimeImmutable $start, \DateTimeImmutable $end, Booking $except): bool
    {
        $candidates = $this->entityManager->createQueryBuilder()
            ->select('b')
            ->from(Booking::class, 'b')
            ->where('b.startsAt < :end AND (b.endsAt > :start OR b.rule IS NOT NULL)')
            ->setParameter('start', $start)
            ->setParameter('end', $end)
            ->getQuery()
            ->getResult();

        foreach ($candidates as $booking) {
            if ($booking === $except) {
                continue;
            }
            foreach ($this->occurrences($booking, $end) as [$otherStart, $otherEnd]) {
                if ($otherStart < $end && $otherEnd > $start) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * @return iterable<array{\DateTimeImmutable, \DateTimeImmutable}>
     */
    private function occurrences(Booking $booking, \DateTimeImmutable $before): iterable
    {
        if (null === $booking->rule) {
            yield [$booking->startsAt, $booking->endsAt];

            return;
        }

        // The rule is applied to days, without a time. With a time, "UNTIL=20270630" would mean midnight and lose June 30
        $firstDay = new \DateTimeImmutable($booking->startsAt->format('Y-m-d'));
        // As an array: in a text, the library refuses an "UNTIL" that is only a day
        $rule = array_column(array_map(static fn (string $part): array => explode('=', $part, 2), explode(';', $booking->rule)), 1, 0);
        foreach (new RRule(['DTSTART' => $firstDay] + $rule) as $day) {
            // A rule without an end never stops by itself
            if ($day >= $before) {
                return;
            }
            if (\in_array($day->format('Y-m-d'), $booking->exceptions, true)) {
                continue;
            }
            // Whole days on the calendar: the hours stay the same when the clocks change
            $shift = $firstDay->diff($day)->days;
            yield [$booking->startsAt->modify("+$shift days"), $booking->endsAt->modify("+$shift days")];
        }
    }
}
```

When the event to save is itself a series, check each of its dates. Give the series an end (a few months), because a series
without an end cannot be checked completely.

Test at least: two events that touch, an event that moves over its own previous place, a slot in the middle of a series, the
last day of a series, and a skipped day.

## Two requests at the same moment

Between the check and the save, another user can take the slot. For a real booking application, do both in one transaction that
locks first:

- PostgreSQL or MySQL: lock the row of the room, with `$entityManager->lock($room, LockMode::PESSIMISTIC_WRITE)`.
- SQLite: there is no row lock. Start the transaction with a write, such as an `UPDATE` that changes nothing: the database is then
  locked for the other requests.
