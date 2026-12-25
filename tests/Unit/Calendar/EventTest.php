<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class EventTest extends TestCase
{
    private static function event(): Event
    {
        return Event::create(42, 'Meeting', new \DateTimeImmutable('2026-12-24 09:30 UTC'), new \DateTimeImmutable('2026-12-24 10:30 UTC'));
    }

    /**
     * @return array<string, mixed>
     */
    private static function serialize(Event $event): array
    {
        return (new EventSerializer('UTC'))->serialize($event);
    }

    public function testMinimalEvent(): void
    {
        self::assertSame([
            'id' => '42',
            'title' => 'Meeting',
            'start' => '2026-12-24T09:30:00',
            'end' => '2026-12-24T10:30:00',
            'allDay' => false,
        ], self::serialize(self::event()));
    }

    public function testFullEvent(): void
    {
        $event = self::event()->description('Room 3')->color('green')->url('/bookings/42')->movable('/bookings/42/move')->resource(3);

        self::assertSame([
            'description' => 'Room 3',
            'color' => 'green',
            'url' => '/bookings/42',
            'moveUrl' => '/bookings/42/move',
            'resource' => '3',
        ], \array_slice(self::serialize($event), 5));
    }

    public function testEachMethodReturnsANewInstance(): void
    {
        $event = self::event();
        $event->description('Room 3');
        $event->color('green');
        $event->url('/bookings/42');
        $event->movable('/bookings/42/move');
        $event->resource(3);

        self::assertCount(5, self::serialize($event));
    }

    public function testNullRemovesAnOption(): void
    {
        $event = self::event()->description('Room 3')->color('green')->url('/a')->movable('/b')->resource(3)
            ->description(null)->color(null)->url(null)->movable(null)->resource(null);

        self::assertCount(5, self::serialize($event));
    }

    public function testMutableDatesAreCopied(): void
    {
        $start = new \DateTime('2026-12-24 09:30 UTC');
        $event = Event::create('a', 'Meeting', $start, new \DateTime('2026-12-24 10:30 UTC'));
        $start->modify('+1 day');

        self::assertSame('2026-12-24T09:30:00', self::serialize($event)['start']);
    }

    public function testIdCanBeAnObject(): void
    {
        $id = new class implements \Stringable {
            public function __toString(): string
            {
                return '018f-uuid';
            }
        };
        $date = new \DateTimeImmutable('2026-12-24');

        self::assertSame('018f-uuid', self::serialize(Event::create($id, 'Meeting', $date, $date))['id']);
        self::assertSame('018f-uuid', self::serialize(Event::allDay($id, 'Meeting', $date))['id']);
        self::assertSame('018f-uuid', self::serialize(self::event()->resource($id))['resource']);
    }

    public function testAnEventCanEndWhenItStarts(): void
    {
        $date = new \DateTimeImmutable('2026-12-24 09:30 UTC');
        $data = self::serialize(Event::create(1, 'Reminder', $date, $date));

        self::assertSame($data['start'], $data['end']);
    }

    public function testTheEndCannotBeBeforeTheStart(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('The event "7" ends (2026-12-24T09:00:00+00:00) before it starts (2026-12-24T10:00:00+00:00).');

        Event::create(7, 'Meeting', new \DateTimeImmutable('2026-12-24 10:00 UTC'), new \DateTimeImmutable('2026-12-24 09:00 UTC'));
    }

    public function testTheLastDayCannotBeBeforeTheFirst(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('The last day of the event "7" (2026-12-23) is before its first day (2026-12-24).');

        Event::allDay(7, 'Holidays', new \DateTimeImmutable('2026-12-24'), new \DateTimeImmutable('2026-12-23'));
    }

    public function testTheTitleIsRequired(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('The title of the event "7" cannot be empty.');

        Event::allDay(7, ' ', new \DateTimeImmutable('2026-12-24'));
    }

    public function testTheIdIsRequired(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('An event id cannot be empty.');

        Event::allDay('', 'Holidays', new \DateTimeImmutable('2026-12-24'));
    }

    public function testTheResourceIdCannotBeEmpty(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('The resource id of the event "42" cannot be empty: use null');

        self::event()->resource('');
    }

    #[DataProvider('provideColors')]
    public function testColors(string $color): void
    {
        self::assertSame($color, self::serialize(self::event()->color($color))['color']);
    }

    /**
     * @return iterable<array{string}>
     */
    public static function provideColors(): iterable
    {
        yield ['green'];
        yield ['RebeccaPurple'];
        yield ['#0a0'];
        yield ['#00AA00'];
    }

    #[DataProvider('provideInvalidColors')]
    public function testInvalidColorsAreRejected(string $color): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('The color must be');

        self::event()->color($color);
    }

    /**
     * @return iterable<array{string}>
     */
    public static function provideInvalidColors(): iterable
    {
        yield [''];
        yield ['#00aa0'];
        yield ['00aa00'];
        yield ["green\n"];
        yield ['red; background: url(//example.com)'];
        yield ['rgb(0 170 0)'];
    }

    #[DataProvider('provideUrls')]
    public function testUrls(string $url): void
    {
        $data = self::serialize(self::event()->url($url)->movable($url));

        self::assertSame($url, $data['url']);
        self::assertSame($url, $data['moveUrl']);
    }

    /**
     * @return iterable<array{string}>
     */
    public static function provideUrls(): iterable
    {
        yield ['/bookings/42'];
        yield ['bookings/42'];
        yield ['?id=42'];
        yield ['/bookings?at=09:30'];
        yield ['https://example.com/bookings/42'];
        yield ['HTTP://example.com'];
    }

    #[DataProvider('provideInvalidUrls')]
    public function testInvalidUrlsAreRejected(string $url): void
    {
        foreach (['url', 'movable'] as $method) {
            try {
                self::event()->$method($url);
                self::fail(\sprintf('%s() accepted the URL.', $method));
            } catch (\InvalidArgumentException $e) {
                self::assertStringStartsWith('The URL ', $e->getMessage());
            }
        }
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function provideInvalidUrls(): iterable
    {
        yield 'empty' => [''];
        yield 'javascript' => ['javascript:alert(1)'];
        yield 'mixed case' => ['JavaScript:alert(1)'];
        yield 'line break in the scheme' => ["java\nscript:alert(1)"];
        yield 'tab in the scheme' => ["java\tscript:alert(1)"];
        yield 'leading space' => [' javascript:alert(1)'];
        yield 'leading control character' => ["\x01javascript:alert(1)"];
        yield 'data' => ['data:text/html,x'];
        yield 'invalid UTF-8 with a line break' => ["\xff\n"];
    }
}
