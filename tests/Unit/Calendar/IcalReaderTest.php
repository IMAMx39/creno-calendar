<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Calendar\IcalReader;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Sabre\VObject\Settings;

final class IcalReaderTest extends TestCase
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
     * Events of the last week of December, as the calendar in Paris receives them.
     *
     * @return list<string>
     */
    private static function read(string $events, string $start = '2026-12-21', string $end = '2026-12-28'): array
    {
        $serializer = new EventSerializer('Europe/Paris');
        $range = $serializer->createRange($start.'T00:00:00', $end.'T00:00:00');
        $content = "BEGIN:VCALENDAR\nVERSION:2.0\n".$events."\nEND:VCALENDAR\n";

        return array_map(static function ($event) use ($serializer): string {
            $data = $serializer->serialize($event);

            return implode(' | ', [$data['id'], $data['title'], $data['start'], $data['end'], ...(isset($data['description']) ? [$data['description']] : [])]);
        }, (new IcalReader($serializer))->read($content, $range));
    }

    private static function event(string ...$lines): string
    {
        return implode("\n", ['BEGIN:VEVENT', 'UID:a', 'SUMMARY:Event', ...$lines, 'END:VEVENT']);
    }

    /**
     * @param list<string> $expected
     */
    #[DataProvider('provideEvents')]
    public function testEvents(string $content, array $expected): void
    {
        self::assertSame($expected, self::read($content));
    }

    /**
     * @return iterable<string, array{string, list<string>}>
     */
    public static function provideEvents(): iterable
    {
        yield 'UTC' => [self::event('DTSTART:20261224T080000Z', 'DTEND:20261224T090000Z'), ['a | Event | 2026-12-24T09:00:00 | 2026-12-24T10:00:00']];
        yield 'other time zone' => [self::event('DTSTART;TZID=America/New_York:20261224T080000', 'DURATION:PT90M'), ['a | Event | 2026-12-24T14:00:00 | 2026-12-24T15:30:00']];
        yield 'name of Windows' => [self::event('DTSTART;TZID=W. Europe Standard Time:20261224T080000', 'DTEND;TZID=W. Europe Standard Time:20261224T090000'), ['a | Event | 2026-12-24T08:00:00 | 2026-12-24T09:00:00']];
        yield 'without a time zone' => [self::event('DTSTART:20261224T080000', 'DTEND:20261224T090000'), ['a | Event | 2026-12-24T08:00:00 | 2026-12-24T09:00:00']];
        yield 'whole days' => [self::event('DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261226'), ['a | Event | 2026-12-24 | 2026-12-26']];
        yield 'one day' => [self::event('DTSTART;VALUE=DATE:20261224'), ['a | Event | 2026-12-24 | 2026-12-25']];
        yield 'no duration' => [self::event('DTSTART:20261224T080000Z'), ['a | Event | 2026-12-24T09:00:00 | 2026-12-24T09:00:00']];
        yield 'texts' => ["BEGIN:VEVENT\nUID:a\nDTSTART;VALUE=DATE:20261224\nSUMMARY:A\\, B\nDESCRIPTION:One\\nTwo\nEND:VEVENT", ["a | A, B | 2026-12-24 | 2026-12-25 | One\nTwo"]];
        yield 'no title and no id' => ["BEGIN:VEVENT\nDTSTART;VALUE=DATE:20261224\nEND:VEVENT", ['event-0 | … | 2026-12-24 | 2026-12-25']];
        yield 'outside of the period' => [
            implode("\n", [
                self::event('DTSTART:20261220T080000Z', 'DTEND:20261220T230000Z'), // until midnight in Paris
                str_replace('UID:a', 'UID:b', self::event('DTSTART:20261227T230000Z', 'DTEND:20261228T080000Z')),
                str_replace('UID:a', 'UID:c', self::event('DTSTART;VALUE=DATE:20261220')),
                str_replace('UID:a', 'UID:d', self::event('DTSTART;VALUE=DATE:20261228')),
            ]),
            [],
        ];
        yield 'canceled' => [self::event('DTSTART:20261224T080000Z', 'STATUS:CANCELLED'), []];
        foreach (['FREQ=SECONDLY', 'FREQ=MINUTELY', 'FREQ=HOURLY', 'FREQ=DAILY;BYHOUR=30', 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=25', 'FREQ=WEEKLY;BYHOUR=x', 'FREQ=DAILY;INTERVAL=7;BYDAY=TU;BYHOUR=9,10', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=YEARLY;BYYEARDAY=5;BYDAY=SU', 'FREQ=YEARLY;INTERVAL=400;BYWEEKNO=53', 'FREQ=YEARLY;BYMONTH=13', 'FREQ=MONTHLY;BYDAY=MO;BYSETPOS=9', 'FREQ=MONTHLY;BYMONTHDAY=32', 'FREQ=DAILY;INTERVAL=7;BYDAY=TU', 'FREQ=DAILY;BYMONTH=1', 'FREQ=DAILY;INTERVAL=99999999999', 'FREQ=WEEKLY;BYDAY=XX'] as $rule) {
            yield 'rule without an end or a meaning, '.$rule => [self::event('DTSTART:20260105T080000Z', 'RRULE:'.$rule), []];
        }
        foreach (['FREQ=YEARLY;BYMONTH=12', 'FREQ=YEARLY;BYMONTH=012;BYMONTHDAY=024', 'FREQ=YEARLY;BYMONTH=12;BYDAY=TH;BYSETPOS=4', 'FREQ=YEARLY;BYDAY=4TH;BYMONTH=12;WKST=SU', 'FREQ=MONTHLY;BYDAY=4TH', 'FREQ=MONTHLY;BYMONTHDAY=-8', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=18', 'FREQ=DAILY;BYMONTH=12;BYDAY=TH', 'FREQ=WEEKLY;INTERVAL=01;BYDAY=TH', 'FREQ=YEARLY;BYWEEKNO=52;BYDAY=TH', 'FREQ=YEARLY;BYYEARDAY=358'] as $rule) {
            yield 'usual rule, '.$rule => [self::event('DTSTART;VALUE=DATE:20201224', 'RRULE:'.$rule), ['a@2026-12-24 | Event | 2026-12-24 | 2026-12-25']];
        }
        yield 'hour said twice' => [self::event('DTSTART:20261221T080000Z', 'RRULE:FREQ=WEEKLY;BYDAY=MO;BYHOUR=08'), ['a@2026-12-21T090000 | Event | 2026-12-21T09:00:00 | 2026-12-21T09:00:00']];
        yield 'two hours a day' => [self::event('DTSTART:20261224T080000Z', 'RRULE:FREQ=DAILY;BYHOUR=08,14;COUNT=3'), [
            'a@2026-12-24T090000 | Event | 2026-12-24T09:00:00 | 2026-12-24T09:00:00',
            'a@2026-12-24T150000 | Event | 2026-12-24T15:00:00 | 2026-12-24T15:00:00',
            'a@2026-12-25T090000 | Event | 2026-12-25T09:00:00 | 2026-12-25T09:00:00',
        ]];
        yield 'rule and other dates' => [self::event('DTSTART;VALUE=DATE:20261224', 'RRULE:FREQ=DAILY;COUNT=2', 'RDATE;VALUE=DATE:20261227'), ['a@2026-12-24 | Event | 2026-12-24 | 2026-12-25', 'a@2026-12-25 | Event | 2026-12-25 | 2026-12-26']];
        yield 'a mistake does not hide the others' => [
            implode("\n", [
                self::event('DTSTART:tomorrow'),
                str_replace('UID:a', 'UID:b', self::event('DTSTART:20261224T080000Z', 'DTEND:20261224T070000Z')),
                str_replace('UID:a', 'UID:c', self::event('DTSTART:20261224T080000Z', 'RRULE:FREQ=SOMETIMES')),
                str_replace('UID:a', 'UID:d', self::event('SUMMARY:No date')),
                str_replace('UID:a', 'UID:e', self::event('DTSTART:20261224T080000Z')),
            ]),
            ['e | Event | 2026-12-24T09:00:00 | 2026-12-24T09:00:00'],
        ];
    }

    public function testASeriesWithItsExceptions(): void
    {
        $content = implode("\n", [
            self::event('DTSTART;TZID=Europe/Paris:20260601T090000', 'DTEND;TZID=Europe/Paris:20260601T100000', 'RRULE:FREQ=DAILY', 'EXDATE;TZID=Europe/Paris:20261222T090000'),
            str_replace('SUMMARY:Event', 'SUMMARY:Moved', self::event('RECURRENCE-ID;TZID=Europe/Paris:20261223T090000', 'DTSTART;TZID=Europe/Paris:20261223T150000', 'DTEND;TZID=Europe/Paris:20261223T170000')),
            self::event('RECURRENCE-ID;TZID=Europe/Paris:20261224T090000', 'DTSTART;TZID=Europe/Paris:20261224T090000', 'STATUS:CANCELLED'),
        ]);

        self::assertSame([
            'a@2026-12-21T090000 | Event | 2026-12-21T09:00:00 | 2026-12-21T10:00:00',
            'a@2026-12-23T150000 | Moved | 2026-12-23T15:00:00 | 2026-12-23T17:00:00',
            'a@2026-12-25T090000 | Event | 2026-12-25T09:00:00 | 2026-12-25T10:00:00',
        ], self::read($content, '2026-12-21', '2026-12-26'));
    }

    public function testAnOccurrenceMovedToAnotherPeriod(): void
    {
        $content = implode("\n", [
            self::event('DTSTART:20261201T080000Z', 'DTEND:20261201T090000Z', 'RRULE:FREQ=DAILY;UNTIL=20261223T080000Z'),
            self::event('RECURRENCE-ID:20261221T080000Z', 'DTSTART:20270110T080000Z', 'DTEND:20270110T090000Z'),
            self::event('RECURRENCE-ID:20261202T080000Z', 'DTSTART:20261224T080000Z', 'DURATION:PT3H'),
        ]);

        self::assertSame([
            'a@2026-12-22T090000 | Event | 2026-12-22T09:00:00 | 2026-12-22T10:00:00',
            'a@2026-12-23T090000 | Event | 2026-12-23T09:00:00 | 2026-12-23T10:00:00',
            'a@2026-12-24T090000 | Event | 2026-12-24T09:00:00 | 2026-12-24T12:00:00',
        ], self::read($content));
    }

    public function testWholeDaysWhenTheClocksChange(): void
    {
        self::assertSame(
            ['a@2026-03-28 | Event | 2026-03-28 | 2026-03-30', 'a@2026-10-24 | Event | 2026-10-24 | 2026-10-26'],
            self::read(self::event('DTSTART;VALUE=DATE:20260328', 'DTEND;VALUE=DATE:20260330', 'RDATE;VALUE=DATE:20261024'), '2026-01-01', '2026-12-31'),
        );
    }

    public function testABirthdaySince1950AndADailyEventSince2000(): void
    {
        $limit = Settings::$maxRecurrences;

        self::assertCount(1, self::read(self::event('DTSTART;VALUE=DATE:19501224', 'RRULE:FREQ=YEARLY')));
        self::assertCount(7, self::read(self::event('DTSTART:20000101T080000Z', 'RRULE:FREQ=DAILY')));
        self::assertSame($limit, Settings::$maxRecurrences);
    }

    public function testALongEventStartedBeforeThePeriod(): void
    {
        self::assertSame(
            ['a@2026-12-01 | Event | 2026-12-01 | 2026-12-23'],
            self::read(self::event('DTSTART;VALUE=DATE:20260101', 'DTEND;VALUE=DATE:20260123', 'RRULE:FREQ=MONTHLY')),
        );
    }

    public function testAFileWithTooManyOccurrencesIsRefused(): void
    {
        $events = array_map(static fn (int $id): string => str_replace('UID:a', 'UID:'.$id, self::event('DTSTART:19700101T080000Z', 'RRULE:FREQ=DAILY')), range(1, 20));

        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('too many events');
        self::read(implode("\n", $events));
    }

    public function testAnotherEncoding(): void
    {
        $content = mb_convert_encoding(self::event('DTSTART;VALUE=DATE:20261224', 'DESCRIPTION:Été'), 'Windows-1252', 'UTF-8');

        self::assertSame(['a | Event | 2026-12-24 | 2026-12-25 | Été'], self::read($content));
    }

    #[DataProvider('provideOtherFiles')]
    public function testAnotherFileIsRefused(string $content): void
    {
        $serializer = new EventSerializer('Europe/Paris');
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('This is not an iCalendar file');

        (new IcalReader($serializer))->read($content, $serializer->createRange('2026-12-21', '2026-12-28'));
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function provideOtherFiles(): iterable
    {
        yield 'empty' => [''];
        yield 'page' => ['<!DOCTYPE html><html></html>'];
        yield 'contact' => ["BEGIN:VCARD\nVERSION:4.0\nFN:Ada\nEND:VCARD\n"];
        yield 'cut' => ["BEGIN:VCALENDAR\nBEGIN:VEVENT\n"];
    }
}
