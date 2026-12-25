<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\EventChange;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class PeriodTest extends TestCase
{
    /**
     * @param class-string<CalendarRange|EventChange> $class
     */
    #[DataProvider('provideClasses')]
    public function testDatesAreExposed(string $class): void
    {
        $start = new \DateTimeImmutable('2026-12-24 09:00');
        $end = new \DateTimeImmutable('2026-12-24 10:00');
        $period = new $class($start, $end);

        self::assertSame($start, $period->start);
        self::assertSame($end, $period->end);
        self::assertFalse($period->allDay);
        self::assertNull($period->resource);
        self::assertSame('7', (new $class($start, $end, false, '7'))->resource);
    }

    /**
     * @param class-string<CalendarRange|EventChange> $class
     */
    #[DataProvider('provideClasses')]
    public function testAnEmptyPeriodIsRejected(string $class): void
    {
        $date = new \DateTimeImmutable('2026-12-24 09:00');

        $this->expectException(\InvalidArgumentException::class);
        new $class($date, $date);
    }

    /**
     * @return iterable<string, array{class-string<CalendarRange|EventChange>}>
     */
    public static function provideClasses(): iterable
    {
        yield 'range' => [CalendarRange::class];
        yield 'change' => [EventChange::class];
    }

    public function testLastDayIsIncluded(): void
    {
        $change = new EventChange(new \DateTimeImmutable('2026-12-24'), new \DateTimeImmutable('2027-01-01'), true);

        self::assertSame('2026-12-31 00:00', $change->lastDay()->format('Y-m-d H:i'));
    }

    public function testAnEventWithATimeHasNoLastDay(): void
    {
        $change = new EventChange(new \DateTimeImmutable('2026-12-24 09:00'), new \DateTimeImmutable('2026-12-24 10:00'));

        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('check $change->allDay first');
        $change->lastDay();
    }
}
