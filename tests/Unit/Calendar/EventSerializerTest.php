<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class EventSerializerTest extends TestCase
{
    private string $defaultTimezone;

    protected function setUp(): void
    {
        $this->defaultTimezone = date_default_timezone_get();
        date_default_timezone_set('UTC');
    }

    protected function tearDown(): void
    {
        date_default_timezone_set($this->defaultTimezone);
    }

    /**
     * What Doctrine does: it saves the time as it is written, then reads it in the default time zone of PHP.
     */
    private static function saveAndRead(\DateTimeImmutable $date): \DateTimeImmutable
    {
        return new \DateTimeImmutable($date->format('Y-m-d H:i:s'));
    }

    /**
     * @return array{string, string}
     */
    private static function period(EventSerializer $serializer, Event $event): array
    {
        $data = $serializer->serialize($event);

        return [$data['start'], $data['end']];
    }

    public function testAParisTimeIsSavedInUtc(): void
    {
        $change = (new EventSerializer('Europe/Paris'))->createChange('2026-12-24T09:30:00', '2026-12-24T10:30:00');

        self::assertSame('2026-12-24T08:30:00+00:00', $change->start->format('c'));
        self::assertSame('2026-12-24T09:30:00+00:00', $change->end->format('c'));
        self::assertSame('UTC', $change->start->getTimezone()->getName());
        self::assertFalse($change->allDay);
    }

    #[DataProvider('provideTimezones')]
    public function testATimeSurvivesTheRoundTrip(string $calendar, string $php): void
    {
        date_default_timezone_set($php);
        $serializer = new EventSerializer($calendar);

        foreach ([
            ['2026-12-24T09:30:00', '2026-12-24T10:30:00'],
            ['2027-07-14T00:00:00', '2027-07-14T23:59:59'],
            ['2028-02-28T22:00:00', '2028-02-29T02:00:00'],
            ['2026-12-31T23:00:00', '2027-01-01T01:00:00'],
        ] as [$start, $end]) {
            $change = $serializer->createChange($start, $end);
            $event = Event::create(1, 'Meeting', self::saveAndRead($change->start), self::saveAndRead($change->end));

            self::assertSame($php, $change->start->getTimezone()->getName());
            self::assertSame([$start, $end], self::period($serializer, $event));
        }
    }

    #[DataProvider('provideTimezones')]
    public function testAWholeDayKeepsItsDate(string $calendar, string $php): void
    {
        date_default_timezone_set($php);
        $serializer = new EventSerializer($calendar);

        foreach ([
            ['2026-12-24', '2026-12-25', '2026-12-24'],
            ['2027-03-28', '2027-03-29', '2027-03-28'],
            ['2027-10-30', '2027-11-01', '2027-10-31'],
            ['2028-02-29', '2028-03-01', '2028-02-29'],
            ['2026-12-28', '2027-01-04', '2027-01-03'],
        ] as [$start, $end, $lastDay]) {
            $change = $serializer->createChange($start, $end);
            self::assertTrue($change->allDay);
            self::assertSame($start, $change->start->format('Y-m-d'));
            self::assertSame($lastDay, $change->lastDay()->format('Y-m-d'));

            $event = Event::allDay(1, 'Holidays', self::saveAndRead($change->start), self::saveAndRead($change->lastDay()));
            self::assertSame([$start, $end], self::period($serializer, $event));
            self::assertTrue($serializer->serialize($event)['allDay']);
        }
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function provideTimezones(): iterable
    {
        foreach (['Europe/Paris', 'UTC', 'America/New_York', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'] as $calendar) {
            foreach (['UTC', 'Europe/Paris', 'America/New_York'] as $php) {
                yield $calendar.' calendar, PHP in '.$php => [$calendar, $php];
            }
        }
    }

    public function testAWholeDayIgnoresTheTimeAndTheTimezoneOfTheDate(): void
    {
        $event = Event::allDay(1, 'Holidays', new \DateTimeImmutable('2026-12-24 23:30', new \DateTimeZone('America/New_York')));

        self::assertSame(['2026-12-24', '2026-12-25'], self::period(new EventSerializer('Asia/Tokyo'), $event));
    }

    public function testTheOffsetOfADateIsConverted(): void
    {
        $event = Event::create(1, 'Meeting', new \DateTimeImmutable('2026-12-24T09:30:00-05:00'), new \DateTimeImmutable('2026-12-24T16:30:00+01:00'));

        self::assertSame(['2026-12-24T15:30:00', '2026-12-24T16:30:00'], self::period(new EventSerializer('Europe/Paris'), $event));
    }

    #[DataProvider('provideNoTimezone')]
    public function testTheDefaultTimezoneIsTheOneOfPhp(?string $timezone): void
    {
        $serializer = new EventSerializer($timezone);
        // Read at runtime, not when the service is created
        date_default_timezone_set('Asia/Tokyo');
        $event = Event::create(1, 'Meeting', new \DateTimeImmutable('2026-12-24 00:30 UTC'), new \DateTimeImmutable('2026-12-24 01:30 UTC'));

        self::assertSame(['2026-12-24T09:30:00', '2026-12-24T10:30:00'], self::period($serializer, $event));
    }

    /**
     * @return iterable<string, array{string|null}>
     */
    public static function provideNoTimezone(): iterable
    {
        yield 'null' => [null];
        yield 'empty environment variable' => [''];
    }

    #[DataProvider('provideClockChanges')]
    public function testClockChanges(string $timezone, string $start, string $end, string $expectedStart, string $expectedEnd): void
    {
        $change = (new EventSerializer($timezone))->createChange($start, $end);

        self::assertSame($expectedStart, $change->start->format('Y-m-d H:i'));
        self::assertSame($expectedEnd, $change->end->format('Y-m-d H:i'));
    }

    /**
     * @return iterable<string, array{string, string, string, string, string}>
     */
    public static function provideClockChanges(): iterable
    {
        // Paris, 28 March 2027: 02:00 becomes 03:00 (01:00 UTC)
        yield 'spring, before' => ['Europe/Paris', '2027-03-28T01:00:00', '2027-03-28T01:30:00', '2027-03-28 00:00', '2027-03-28 00:30'];
        yield 'spring, after' => ['Europe/Paris', '2027-03-28T03:00:00', '2027-03-28T04:00:00', '2027-03-28 01:00', '2027-03-28 02:00'];
        yield 'spring, across' => ['Europe/Paris', '2027-03-28T01:30:00', '2027-03-28T03:30:00', '2027-03-28 00:30', '2027-03-28 01:30'];
        yield 'spring, missing hour' => ['Europe/Paris', '2027-03-28T02:00:00', '2027-03-28T03:00:00', '2027-03-28 01:00', '2027-03-28 02:00'];
        yield 'spring, starts in the missing hour' => ['Europe/Paris', '2027-03-28T02:30:00', '2027-03-28T03:15:00', '2027-03-28 01:30', '2027-03-28 02:15'];
        // Paris, 31 October 2027: 03:00 becomes 02:00 (01:00 UTC); 02:30 exists twice, the first one is used
        yield 'autumn, before' => ['Europe/Paris', '2027-10-31T01:00:00', '2027-10-31T01:30:00', '2027-10-30 23:00', '2027-10-30 23:30'];
        yield 'autumn, repeated hour' => ['Europe/Paris', '2027-10-31T02:00:00', '2027-10-31T02:30:00', '2027-10-31 00:00', '2027-10-31 00:30'];
        yield 'autumn, after' => ['Europe/Paris', '2027-10-31T03:00:00', '2027-10-31T04:00:00', '2027-10-31 02:00', '2027-10-31 03:00'];
        yield 'autumn, across' => ['Europe/Paris', '2027-10-31T01:30:00', '2027-10-31T03:30:00', '2027-10-30 23:30', '2027-10-31 02:30'];
        // New York, 14 March and 7 November 2027
        yield 'New York, spring' => ['America/New_York', '2027-03-14T02:30:00', '2027-03-14T03:30:00', '2027-03-14 07:30', '2027-03-14 08:30'];
        yield 'New York, autumn' => ['America/New_York', '2027-11-07T01:30:00', '2027-11-07T02:00:00', '2027-11-07 05:30', '2027-11-07 07:00'];
    }

    public function testAnEventNeverEndsBeforeItStartsOnTheScreen(): void
    {
        // From 02:45 to 02:15, 30 minutes later: the clocks went back in between
        $event = Event::create(1, 'Night shift', new \DateTimeImmutable('2027-10-31 00:45 UTC'), new \DateTimeImmutable('2027-10-31 01:15 UTC'));

        self::assertSame(['2027-10-31T02:45:00', '2027-10-31T03:15:00'], self::period(new EventSerializer('Europe/Paris'), $event));
    }

    #[DataProvider('provideFarDates')]
    public function testFarDatesStayReadableByTheBrowser(Event $event, string $start, string $end): void
    {
        self::assertSame([$start, $end], self::period(new EventSerializer('Europe/Paris'), $event));
    }

    /**
     * @return iterable<string, array{Event, string, string}>
     */
    public static function provideFarDates(): iterable
    {
        $day = new \DateTimeImmutable('2026-12-24 08:00 UTC');

        // Often means "without an end" in a database
        yield 'last day' => [Event::allDay(1, 'Contract', $day, new \DateTimeImmutable('9999-12-31')), '2026-12-24', '9999-12-31'];
        yield 'last second' => [Event::create(1, 'Contract', $day, new \DateTimeImmutable('9999-12-31 23:59:59 UTC')), '2026-12-24T09:00:00', '9999-12-31T23:59:59'];
        yield 'after' => [Event::create(1, 'Contract', $day, new \DateTimeImmutable('+12000-01-01 UTC')), '2026-12-24T09:00:00', '9999-12-31T23:59:59'];
        yield 'before our era' => [Event::create(1, 'Contract', new \DateTimeImmutable('-0044-03-15 UTC'), $day), '0001-01-01T00:00:00', '2026-12-24T09:00:00'];
    }

    #[DataProvider('provideMomentsWithoutDuration')]
    public function testAnEventWithoutDurationCanMove(string $time, string $expected): void
    {
        $change = (new EventSerializer('Europe/Paris'))->createChange($time, $time);

        self::assertSame($expected, $change->start->format('Y-m-d H:i'));
        self::assertSame($expected, $change->end->format('Y-m-d H:i'));
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function provideMomentsWithoutDuration(): iterable
    {
        yield 'winter' => ['2026-12-24T09:00:00', '2026-12-24 08:00'];
        yield 'missing hour' => ['2027-03-28T02:30:00', '2027-03-28 01:30'];
        yield 'repeated hour' => ['2027-10-31T02:30:00', '2027-10-31 00:30'];
    }

    public function testARangeWithoutDurationIsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('must end');
        (new EventSerializer('Europe/Paris'))->createRange('2026-12-24T09:00:00', '2026-12-24T09:00:00');
    }

    public function testAWeekAcrossTwoYears(): void
    {
        $range = (new EventSerializer('Europe/Paris'))->createRange('2026-12-28T00:00:00', '2027-01-04T00:00:00');

        self::assertSame('2026-12-27T23:00:00+00:00', $range->start->format('c'));
        self::assertSame('2027-01-03T23:00:00+00:00', $range->end->format('c'));
        self::assertFalse($range->allDay);
    }

    public function testARangeOfWholeDays(): void
    {
        $range = (new EventSerializer('Europe/Paris'))->createRange('2026-12-28', '2027-01-04');

        self::assertSame('2026-12-28T00:00:00+00:00', $range->start->format('c'));
        self::assertSame('2027-01-04T00:00:00+00:00', $range->end->format('c'));
        self::assertTrue($range->allDay);
    }

    #[DataProvider('provideInvalidPeriods')]
    public function testInvalidPeriodsAreRejected(string $start, string $end, string $message): void
    {
        $serializer = new EventSerializer('Europe/Paris');

        foreach ([$serializer->createRange(...), $serializer->createChange(...)] as $create) {
            try {
                $create($start, $end);
                self::fail('The period was accepted.');
            } catch (\InvalidArgumentException $e) {
                self::assertStringContainsString($message, $e->getMessage());
            }
        }
    }

    /**
     * @return iterable<string, array{string, string, string}>
     */
    public static function provideInvalidPeriods(): iterable
    {
        yield 'empty' => ['', '2026-12-25', 'Invalid date ""'];
        yield 'words' => ['tomorrow', '2026-12-25', 'Invalid date "tomorrow"'];
        yield 'day that does not exist' => ['2027-02-30', '2027-03-02', 'Invalid date "2027-02-30"'];
        yield '29 February of a common year' => ['2027-02-29T09:00:00', '2027-03-02T09:00:00', 'Invalid date'];
        yield 'invalid end' => ['2026-12-24', '2026-13-01', 'Invalid date "2026-13-01"'];
        yield '24:00' => ['2026-12-24T09:00:00', '2026-12-24T24:00:00', 'Invalid date'];
        yield 'offset' => ['2026-12-24T09:00:00Z', '2026-12-24T10:00:00Z', 'Invalid date'];
        yield 'without seconds' => ['2026-12-24T09:00', '2026-12-24T10:00', 'Invalid date'];
        yield 'line break' => ["2026-12-24\n", '2026-12-25', 'Invalid date'];
        yield 'invalid UTF-8' => ["\xff", '2026-12-25', 'Invalid date'];
        yield 'date and time mixed' => ['2026-12-24', '2026-12-25T10:00:00', 'must both be dates'];
        yield 'empty day' => ['2026-12-24', '2026-12-24', 'must end'];
        yield 'end before the start' => ['2026-12-24T09:00:00', '2026-12-24T08:00:00', 'must end'];
        yield 'end before the start, in the missing hour' => ['2027-03-28T03:00:00', '2027-03-28T02:30:00', 'must end'];
    }
}
