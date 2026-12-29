<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RRule\RRule;

final class RecurrenceTest extends TestCase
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

    private static function meeting(string $start = '2026-01-05 08:00', string $end = '2026-01-05 09:00'): Event
    {
        return Event::create(42, 'Meeting', new \DateTimeImmutable($start), new \DateTimeImmutable($end));
    }

    /**
     * @return list<array<string, mixed>>
     */
    private static function occurrences(Event $event, string $start, string $end, string $timezone = 'Europe/Paris'): array
    {
        $serializer = new EventSerializer($timezone);

        return $serializer->serializeAll($event, $serializer->createRange($start, $end));
    }

    /**
     * @return list<string>
     */
    private static function starts(Event $event, string $start, string $end, string $timezone = 'Europe/Paris'): array
    {
        return array_map(static fn (array $data): string => $data['start'], self::occurrences($event, $start, $end, $timezone));
    }

    #[DataProvider('provideTimezones')]
    public function testAMeetingEveryMondayKeepsItsTimeWhenTheClocksChange(string $php): void
    {
        date_default_timezone_set($php);
        // 9:00 in Paris, in winter
        $start = (new \DateTimeImmutable('2026-01-05 08:00', new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone($php));
        $event = Event::create(42, 'Meeting', $start, $start->modify('+1 hour'))->repeat('FREQ=WEEKLY;BYDAY=MO');

        // Summer time from March 29 to October 25
        self::assertSame(['2026-03-23T09:00:00', '2026-03-30T09:00:00', '2026-04-06T09:00:00'], self::starts($event, '2026-03-23', '2026-04-13'));
        self::assertSame(['2026-10-19T09:00:00', '2026-10-26T09:00:00'], self::starts($event, '2026-10-19', '2026-11-02'));
        self::assertSame('2026-10-26T10:00:00', self::occurrences($event, '2026-10-26', '2026-10-27')[0]['end']);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function provideTimezones(): iterable
    {
        yield 'UTC' => ['UTC'];
        yield 'same as the calendar' => ['Europe/Paris'];
        yield 'another day' => ['Pacific/Auckland'];
    }

    public function testAnOccurrenceKnowsItsSeries(): void
    {
        $event = self::meeting()->repeat('FREQ=WEEKLY')->url('/meetings/42?tab=1#notes')->movable('/meetings/42/move')->resource(7);

        self::assertSame([[
            'id' => '42@2026-12-21',
            'title' => 'Meeting',
            'start' => '2026-12-21T09:00:00',
            'end' => '2026-12-21T10:00:00',
            'allDay' => false,
            'url' => '/meetings/42?tab=1&occurrence=2026-12-21#notes',
            'moveUrl' => '/meetings/42/move',
            'resource' => '7',
            'occurrence' => '2026-12-21',
            'series' => ['id' => '42', 'start' => '2026-01-05T09:00:00', 'end' => '2026-01-05T10:00:00'],
        ]], self::occurrences($event, '2026-12-21', '2026-12-28'));
    }

    public function testNothingBeforeTheFirstOccurrence(): void
    {
        self::assertSame(['2026-01-05T09:00:00'], self::starts(self::meeting()->repeat('FREQ=WEEKLY'), '2025-12-01', '2026-01-12'));
    }

    public function testTheExceptionsAreDays(): void
    {
        $except = ['2026-12-14', new \DateTimeImmutable('2026-12-21 23:30'), new \DateTime('2026-12-28')];
        $event = self::meeting()->repeat('FREQ=WEEKLY', $except);

        self::assertSame(['2026-12-07T09:00:00', '2027-01-04T09:00:00'], self::starts($event, '2026-12-07', '2027-01-11'));
    }

    public function testTheDayOfAnOccurrenceIsAnExceptionAsItIs(): void
    {
        // The day must be the same one in both directions, even far from UTC
        foreach (['Pacific/Auckland', 'America/Los_Angeles', 'Europe/Paris'] as $timezone) {
            $event = self::meeting('2026-12-07 00:30', '2026-12-07 01:30');
            $day = self::occurrences($event->repeat('FREQ=WEEKLY'), '2026-12-10', '2026-12-17', $timezone)[0]['occurrence'];
            self::assertIsString($day);
            $change = (new EventSerializer($timezone))->createChange('2026-12-16T09:00:00', '2026-12-16T10:00:00', null, $day);
            self::assertNotNull($change->occurrence);

            self::assertSame([], self::starts($event->repeat('FREQ=WEEKLY', [$change->occurrence]), '2026-12-10', '2026-12-17', $timezone), $timezone);
        }
    }

    public function testAnOccurrenceThatStartedBeforeThePeriodIsShown(): void
    {
        $night = self::meeting('2026-12-01 21:00', '2026-12-02 05:00')->repeat('FREQ=DAILY');

        self::assertSame(['2026-12-20T22:00:00', '2026-12-21T22:00:00'], self::starts($night, '2026-12-21', '2026-12-22'));
        // The end is excluded
        $evening = self::meeting('2026-12-01 21:00', '2026-12-01 23:00')->repeat('FREQ=DAILY');
        self::assertSame(['2026-12-21T22:00:00'], self::starts($evening, '2026-12-21', '2026-12-22'));
    }

    public function testAnEventWithoutDurationIsShown(): void
    {
        $event = self::meeting('2026-11-30 23:00', '2026-11-30 23:00')->repeat('FREQ=DAILY');

        self::assertSame(['2026-12-21T00:00:00'], self::starts($event, '2026-12-21', '2026-12-22'));
    }

    public function testAllDayEvents(): void
    {
        $event = Event::allDay(1, 'On call', new \DateTimeImmutable('2026-12-04'), new \DateTimeImmutable('2026-12-06'))->repeat('FREQ=WEEKLY;UNTIL=20261218');

        self::assertSame(
            [['2026-12-11', '2026-12-14'], ['2026-12-18', '2026-12-21']],
            array_map(static fn (array $data): array => [$data['start'], $data['end']], self::occurrences($event, '2026-12-13', '2027-01-04')),
        );
    }

    /**
     * @param list<string> $expected days of December
     */
    #[DataProvider('provideRules')]
    public function testRules(string $rule, array $expected): void
    {
        $event = self::meeting('2026-12-07 08:00', '2026-12-07 09:00')->repeat($rule);

        self::assertSame($expected, array_map(static fn (string $start): string => substr($start, 8, 2), self::starts($event, '2026-12-01', '2027-01-01')));
    }

    /**
     * @return iterable<string, array{string, list<string>}>
     */
    public static function provideRules(): iterable
    {
        yield 'two days a week' => ['FREQ=WEEKLY;BYDAY=MO,FR', ['07', '11', '14', '18', '21', '25', '28']];
        yield 'every two weeks' => ['FREQ=WEEKLY;INTERVAL=2', ['07', '21']];
        yield 'count' => ['FREQ=DAILY;COUNT=3', ['07', '08', '09']];
        yield 'last working day of the month' => ['FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', ['31']];
        yield 'until a day, included' => ['FREQ=WEEKLY;UNTIL=20261221', ['07', '14', '21']];
        yield 'until a displayed time' => ['FREQ=WEEKLY;UNTIL=20261221T085959', ['07', '14']];
        yield 'until a time in UTC, 9:00 in Paris' => ['FREQ=WEEKLY;UNTIL=20261221T080000Z', ['07', '14', '21']];
        yield 'until a time in UTC, 8:59 in Paris' => ['FREQ=WEEKLY;UNTIL=20261221T075900Z', ['07', '14']];
        yield 'as written in an iCalendar file' => ["RRULE:FREQ=WEEKLY;COUNT=2\r\n", ['07', '14']];
        yield 'lower case' => ['freq=weekly;count=2', ['07', '14']];
    }

    public function testATimeThatDoesNotExistMovesLikeTheOtherEvents(): void
    {
        $event = self::meeting('2026-03-28 01:30', '2026-03-28 02:00')->repeat('FREQ=DAILY');

        self::assertSame(['2026-03-28T02:30:00', '2026-03-29T03:30:00', '2026-03-30T02:30:00'], self::starts($event, '2026-03-28', '2026-03-31'));
        self::assertSame('2026-03-29T04:00:00', self::occurrences($event, '2026-03-29', '2026-03-30')[0]['end']);
    }

    #[DataProvider('provideInvalidRules')]
    public function testAnInvalidRuleIsExplained(string $rule, string $message): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessageMatches('/^The event "42" cannot be repeated: .*'.preg_quote($message, '/').'/');
        self::meeting()->repeat($rule);
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function provideInvalidRules(): iterable
    {
        yield 'empty' => ['', '"FREQ=WEEKLY;BYDAY=MO" is expected'];
        yield 'text' => ['every monday', 'every monday'];
        yield 'twice the same part' => ['FREQ=DAILY;FREQ=WEEKLY', 'is expected'];
        yield 'several lines' => ["FREQ=DAILY\nEXDATE:20261224", 'is expected'];
        yield 'every hour' => ['FREQ=HOURLY', 'once a day at most'];
        yield 'several times a day' => ['FREQ=DAILY;BYHOUR=9,14', 'once a day at most'];
        yield 'no frequency' => ['BYDAY=MO', 'once a day at most'];
        yield 'start' => ['DTSTART=20261224;FREQ=DAILY', 'DTSTART'];
        yield 'unknown part' => ['FREQ=DAILY;COLOR=RED', 'COLOR'];
        yield 'unknown day' => ['FREQ=WEEKLY;BYDAY=XX', 'XX'];
        yield 'count and until' => ['FREQ=DAILY;COUNT=2;UNTIL=20261231', 'UNTIL'];
        yield 'day that does not exist' => ['FREQ=DAILY;UNTIL=20260230', 'UNTIL=20260230 is not a date'];
        yield 'invalid time' => ['FREQ=DAILY;UNTIL=20261224T250000', 'is not a date'];
        yield 'interval of millions of years' => ['FREQ=YEARLY;INTERVAL=1000000000', 'INTERVAL cannot be greater than 1000'];
        yield 'interval too long for an integer' => ['FREQ=DAILY;INTERVAL=99999999999999999999', 'INTERVAL cannot be greater than 1000'];
        yield 'too many occurrences' => ['FREQ=DAILY;COUNT=10001', 'COUNT cannot be greater than 10000'];
        yield 'relative date' => ['FREQ=DAILY;UNTIL=TOMORROW', 'is not a date'];
    }

    /**
     * The calculation starts near the period: it must give the same dates as from the start of the series.
     */
    #[DataProvider('provideLongRules')]
    public function testAPeriodFarFromTheStartHasTheSameDates(string $rule, string $start): void
    {
        $utc = new \DateTimeZone('UTC');
        $first = new \DateTimeImmutable($start, $utc);
        $event = Event::create(42, 'Meeting', $first, $first->modify('+1 hour'))->repeat($rule);
        $parts = ['DTSTART' => $first];
        foreach (explode(';', $rule) as $part) {
            [$name, $value] = explode('=', $part);
            $parts[$name] = $value;
        }

        foreach (['2026-01-01', '2027-02-20', '2028-02-28', '2031-12-29', '2044-01-01', '2052-12-20'] as $day) {
            $from = new \DateTimeImmutable($day, $utc);
            $to = $from->modify('+60 days');
            $expected = [];
            // The meeting of 23:30 is still there after midnight
            foreach ((new RRule($parts))->getOccurrencesBetween($from->modify('-59 minutes'), $to) as $date) {
                if ($date < $to) {
                    $expected[] = $date->format('Y-m-d\TH:i:s');
                }
            }

            self::assertSame($expected, self::starts($event, $day, $to->format('Y-m-d'), 'UTC'), $day);
        }
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function provideLongRules(): iterable
    {
        $rules = [
            'FREQ=DAILY',
            'FREQ=DAILY;INTERVAL=3',
            'FREQ=DAILY;INTERVAL=1000',
            'FREQ=DAILY;BYMONTH=2,12;BYDAY=MO,SU',
            'FREQ=DAILY;UNTIL=20310115',
            'FREQ=DAILY;COUNT=2000',
            'FREQ=WEEKLY',
            'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,SU',
            'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=SU',
            'FREQ=WEEKLY;INTERVAL=3;BYDAY=TU,TH,SA;BYSETPOS=-1',
            'FREQ=WEEKLY;INTERVAL=5;BYMONTH=1,2',
            'FREQ=MONTHLY',
            'FREQ=MONTHLY;INTERVAL=5',
            'FREQ=MONTHLY;BYMONTHDAY=-1',
            'FREQ=MONTHLY;BYDAY=2TU,-1FR',
            'FREQ=MONTHLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
            'FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13',
            'FREQ=YEARLY',
            'FREQ=YEARLY;INTERVAL=3',
            'FREQ=YEARLY;BYMONTH=1,2,12',
            'FREQ=YEARLY;BYMONTH=2;BYDAY=-1SU',
            'FREQ=YEARLY;BYYEARDAY=1,-1',
            'FREQ=YEARLY;BYWEEKNO=1,53',
            'FREQ=YEARLY;INTERVAL=2;BYWEEKNO=1;BYDAY=MO,SU',
            'FREQ=YEARLY;BYDAY=1MO,-1SU',
        ];
        foreach ($rules as $rule) {
            foreach (['2020-01-31 09:00', '2024-02-29 09:00', '2019-12-30 23:30'] as $start) {
                yield $rule.' from '.$start => [$rule, $start];
            }
        }
    }

    public function testAVeryDistantPeriodDoesNotReadTheWholeSeries(): void
    {
        $memory = memory_get_usage();
        memory_reset_peak_usage();

        self::assertCount(7, self::starts(self::meeting()->repeat('FREQ=DAILY'), '9998-01-01', '9998-01-08'));
        self::assertSame([], self::starts(self::meeting()->repeat('FREQ=DAILY;UNTIL=90001231'), '9998-01-01', '9998-01-08'));
        self::assertSame([], self::starts(self::meeting()->repeat('FREQ=DAILY;COUNT=10000'), '9998-01-01', '9998-01-08'));
        // 8 000 years of dates take more than 500 MB
        self::assertLessThan(32 * 1024 * 1024, memory_get_peak_usage() - $memory);
    }

    public function testARuleWithoutAnyDateShowsNothing(): void
    {
        foreach (['FREQ=DAILY', 'FREQ=MONTHLY;INTERVAL=1000', 'FREQ=YEARLY', 'FREQ=YEARLY;INTERVAL=1000'] as $frequency) {
            $event = self::meeting()->repeat($frequency.';BYMONTH=2;BYMONTHDAY=30');

            self::assertSame([], self::starts($event, '2026-02-01', '2026-04-01'), $frequency);
            self::assertSame([], self::starts($event, '9998-02-01', '9998-04-01'), $frequency);
        }
    }

    public function testAnInvalidExceptionIsExplained(): void
    {
        foreach (['2026-02-30', 'monday', '2026-12-21T09:00:00'] as $day) {
            try {
                self::meeting()->repeat('FREQ=DAILY', [$day]);
                self::fail($day);
            } catch (\InvalidArgumentException $e) {
                self::assertStringContainsString(\sprintf('"%s" is not a day', $day), $e->getMessage());
            }
        }
    }

    public function testNoRuleIsAnOrdinaryEvent(): void
    {
        $event = self::meeting();

        self::assertNotSame($event, $event->repeat('FREQ=DAILY'));
        self::assertNull($event->getRecurrence());
        self::assertSame(['42'], array_column((new EventSerializer())->serializeAll($event->repeat('FREQ=DAILY')->repeat(null), null), 'id'));
    }

    public function testThePeriodIsRequired(): void
    {
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('calendarEvents($events, $range)');
        (new EventSerializer())->serializeAll(self::meeting()->repeat('FREQ=DAILY'), null);
    }
}
