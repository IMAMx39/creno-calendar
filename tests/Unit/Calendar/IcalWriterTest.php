<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Calendar\IcalReader;
use Imamx95\Creno\Calendar\IcalWriter;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Sabre\VObject\Component\VCalendar;
use Sabre\VObject\Reader;

final class IcalWriterTest extends TestCase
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
     * The library that reads the file finds nothing wrong in it.
     *
     * @param list<Event> $events
     */
    private static function write(array $events, string $timezone = 'Europe/Paris', ?string $name = null, ?string $origin = null): string
    {
        $content = (new IcalWriter(new EventSerializer($timezone)))->write($events, $name, $origin);
        $calendar = Reader::read($content);
        self::assertInstanceOf(VCalendar::class, $calendar);
        if ([] !== $events) {
            self::assertSame([], array_column($calendar->validate(), 'message'));
        }
        self::assertDoesNotMatchRegularExpression('/(?<!\r)\n|\r(?!\n)|[^\r\n]{76}/', $content);

        return $content;
    }

    /**
     * @return list<string>
     */
    private static function lines(string $content, string $pattern): array
    {
        return array_values(preg_grep($pattern, explode("\r\n", $content)) ?: []);
    }

    private static function date(string $date): \DateTimeImmutable
    {
        return new \DateTimeImmutable($date);
    }

    public function testAnEventIsInUtc(): void
    {
        date_default_timezone_set('America/New_York');
        $content = self::write([Event::create(42, 'Meeting', self::date('2026-07-01 09:00'), self::date('2026-07-01 10:30'))]);

        self::assertSame(['UID:42@creno', 'DTSTART:20260701T130000Z', 'DTEND:20260701T143000Z', 'SUMMARY:Meeting'], self::lines($content, '/^(UID|DTSTART|DTEND|SUMMARY)/'));
        self::assertStringNotContainsString('VTIMEZONE', $content);
        self::assertCount(1, self::lines($content, '/^DTSTAMP:\d{8}T\d{6}Z$/'));
    }

    public function testWholeDaysAreDates(): void
    {
        $content = self::write([Event::allDay(1, 'Holidays', self::date('2026-12-24'), self::date('2026-12-31'))]);

        self::assertSame(['DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20270101'], self::lines($content, '/^DT(START|END)/'));
    }

    public function testAnEventWithoutDurationHasNoEnd(): void
    {
        $content = self::write([Event::create(1, 'Reminder', self::date('2026-12-24 08:00'), self::date('2026-12-24 08:00'))]);

        self::assertSame([], self::lines($content, '/^DTEND/'));
    }

    public function testAnEventWithoutAnEndStaysReadable(): void
    {
        $content = self::write([Event::allDay(1, 'Contract', self::date('2026-12-24'), self::date('9999-12-31'))]);

        self::assertSame(['DTEND;VALUE=DATE:99991231'], self::lines($content, '/^DTEND/'));
    }

    public function testASeriesFollowsTheClocksOfItsTimezone(): void
    {
        $event = Event::create(1, 'Team', self::date('2026-01-05 08:00'), self::date('2026-01-05 09:00'));
        $content = self::write([$event->repeat('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260630', ['2026-04-06'])]);

        self::assertSame([
            'DTSTART;TZID=Europe/Paris:20260105T090000',
            'DTEND;TZID=Europe/Paris:20260105T100000',
            'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20260630T215959Z',
            'EXDATE;TZID=Europe/Paris:20260406T090000',
        ], self::lines($content, '/^(DT(START|END);|EXDATE|RRULE:FREQ=WEEKLY)/'));
        self::assertStringContainsString(implode("\r\n", [
            'BEGIN:VTIMEZONE', 'TZID:Europe/Paris',
            'BEGIN:DAYLIGHT', 'DTSTART:19700329T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
            'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
            'END:VTIMEZONE',
        ]), $content);
    }

    public function testASeriesOfWholeDays(): void
    {
        $event = Event::allDay(1, 'Market', self::date('2026-12-05'))->repeat('FREQ=WEEKLY;UNTIL=20261231T120000', ['2026-12-12']);

        self::assertSame(
            ['DTSTART;VALUE=DATE:20261205', 'DTEND;VALUE=DATE:20261206', 'RRULE:FREQ=WEEKLY;UNTIL=20261231', 'EXDATE;VALUE=DATE:20261212'],
            self::lines(self::write([$event]), '/^(DT(START|END);|EXDATE|RRULE:FREQ=WEEKLY)/'),
        );
    }

    public function testASeriesInUtcNeedsNoTimezone(): void
    {
        $event = Event::create(1, 'Team', self::date('2026-01-05 08:00'), self::date('2026-01-05 09:00'))->repeat('FREQ=DAILY', ['2026-01-06']);
        $content = self::write([$event], 'UTC');

        self::assertSame(['DTSTART:20260105T080000Z', 'EXDATE:20260106T080000Z'], self::lines($content, '/^(DTSTART|EXDATE)/'));
        self::assertStringNotContainsString('VTIMEZONE', $content);
    }

    /**
     * @param list<string> $expected
     */
    #[DataProvider('provideTimezones')]
    public function testTimezones(string $timezone, array $expected): void
    {
        $event = Event::create(1, 'Team', self::date('2026-01-05 08:00'), self::date('2026-01-05 09:00'))->repeat('FREQ=DAILY');
        $content = self::write([$event], $timezone);

        self::assertSame($expected, self::lines($content, '/^(TZOFFSETTO|RRULE:FREQ=YEARLY|DTSTART:1970)/'));
    }

    /**
     * @return iterable<string, array{string, list<string>}>
     */
    public static function provideTimezones(): iterable
    {
        yield 'other weeks' => ['America/New_York', ['DTSTART:19700308T020000', 'TZOFFSETTO:-0400', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'DTSTART:19701101T020000', 'TZOFFSETTO:-0500', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU']];
        yield 'south' => ['Australia/Sydney', ['DTSTART:19700405T030000', 'TZOFFSETTO:+1000', 'RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU', 'DTSTART:19701004T020000', 'TZOFFSETTO:+1100', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=1SU']];
        yield 'no change' => ['Asia/Kolkata', ['DTSTART:19700101T000000', 'TZOFFSETTO:+0530']];
    }

    public function testTheClockChangesWithoutARuleAreListed(): void
    {
        $event = Event::create(1, 'Team', self::date('2026-01-05 08:00'), self::date('2026-01-05 09:00'))->repeat('FREQ=DAILY');
        // They depend on Ramadan
        $content = self::write([$event], 'Asia/Gaza');

        self::assertSame([], self::lines($content, '/^RRULE:FREQ=YEARLY/'));
        self::assertGreaterThan(10, \count(self::lines($content, '/^TZOFFSETTO:\+0[23]00$/')));
    }

    public function testTextsAreEscapedAndCut(): void
    {
        $title = 'Réunion; équipe, salle \\ '.str_repeat('é€😀', 40);
        $content = self::write([Event::create(1, $title, self::date('2026-12-24 08:00'), self::date('2026-12-24 09:00'))->description("One\r\nEND:VEVENT\0\nTwo")]);
        $calendar = Reader::read($content);
        \assert($calendar instanceof VCalendar);
        [$event] = $calendar->select('VEVENT');

        self::assertCount(1, self::lines($content, '/^END:VEVENT$/'));
        self::assertSame($title, (string) $event->SUMMARY);
        self::assertSame("One\nEND:VEVENT\nTwo", (string) $event->DESCRIPTION);
    }

    #[DataProvider('provideUrls')]
    public function testUrls(string $url, ?string $origin, ?string $expected): void
    {
        $event = Event::create(1, 'Meeting', self::date('2026-12-24 08:00'), self::date('2026-12-24 09:00'))->url($url);

        self::assertSame(null === $expected ? [] : ['URL:'.$expected], self::lines(self::write([$event], origin: $origin), '/^URL/'));
    }

    /**
     * @return iterable<string, array{string, string|null, string|null}>
     */
    public static function provideUrls(): iterable
    {
        yield 'absolute' => ['https://other.org/1', 'https://example.com', 'https://other.org/1'];
        yield 'path' => ['/bookings/1', 'https://example.com:8000', 'https://example.com:8000/bookings/1'];
        yield 'path, unknown site' => ['/bookings/1', null, null];
        yield 'relative to the page' => ['bookings/1', 'https://example.com', null];
        yield 'other host' => ['//other.org', 'https://example.com', null];
    }

    public function testAnEmptyCalendarWithAName(): void
    {
        self::assertStringContainsString("X-WR-CALNAME:Rooms\\, 2026\r\n", self::write([], name: 'Rooms, 2026'));
    }

    /** What is exported and read again is shown at the same place. */
    #[DataProvider('provideRoundTrips')]
    public function testRoundTrip(string $timezone, Event $event): void
    {
        $serializer = new EventSerializer($timezone);
        $range = $serializer->createRange('2026-03-01', '2026-11-30');
        $places = static fn (array $events): array => array_map(static fn (array $data): array => [$data['start'], $data['end'], $data['allDay']], array_merge(...array_map(static fn (Event $event): array => $serializer->serializeAll($event, $range), $events)));

        $expected = $places([$event]);
        self::assertNotSame([], $expected);
        self::assertSame($expected, $places((new IcalReader($serializer))->read(self::write([$event], $timezone), $range)));
    }

    /**
     * @return iterable<string, array{string, Event}>
     */
    public static function provideRoundTrips(): iterable
    {
        $utc = new \DateTimeZone('UTC');
        $meeting = Event::create(1, 'Team', new \DateTimeImmutable('2026-01-05 08:00', $utc), new \DateTimeImmutable('2026-01-05 09:00', $utc));
        foreach (['Europe/Paris', 'America/New_York', 'Asia/Tokyo', 'UTC', 'Asia/Gaza'] as $timezone) {
            yield 'series, '.$timezone => [$timezone, $meeting->repeat('FREQ=WEEKLY;INTERVAL=2;UNTIL=20261001', ['2026-03-30', '2026-03-16'])];
            yield 'whole days, '.$timezone => [$timezone, Event::allDay(1, 'Market', new \DateTimeImmutable('2026-03-27'), new \DateTimeImmutable('2026-03-30'))->repeat('FREQ=MONTHLY')];
            yield 'one event, '.$timezone => [$timezone, Event::create(1, 'Night', new \DateTimeImmutable('2026-03-28 23:30', $utc), new \DateTimeImmutable('2026-03-29 03:30', $utc))];
        }
    }
}
