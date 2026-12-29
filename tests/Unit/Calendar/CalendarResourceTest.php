<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Calendar;

use Imamx95\Creno\Calendar\CalendarResource;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class CalendarResourceTest extends TestCase
{
    public function testResource(): void
    {
        $id = new class implements \Stringable {
            public function __toString(): string
            {
                return '018f-uuid';
            }
        };

        self::assertSame(['id' => '7', 'title' => 'Atlas'], CalendarResource::create(7, 'Atlas')->toArray());
        self::assertSame(['id' => '018f-uuid', 'title' => 'Atlas', 'color' => '#0a0'], CalendarResource::create($id, 'Atlas')->color('#0a0')->toArray());
    }

    public function testColorReturnsANewInstance(): void
    {
        $resource = CalendarResource::create(7, 'Atlas');
        $green = $resource->color('green');

        self::assertArrayNotHasKey('color', $resource->toArray());
        self::assertArrayNotHasKey('color', $green->color(null)->toArray());
    }

    public function testDescription(): void
    {
        $resource = CalendarResource::create(7, 'Awa');

        self::assertSame(['id' => '7', 'title' => 'Awa', 'description' => 'Forklift driver'], $resource->description('Forklift driver')->toArray());
        // The job of a person may not be known
        foreach ([null, '', ' '] as $empty) {
            self::assertSame(['id' => '7', 'title' => 'Awa'], $resource->description('Forklift driver')->description($empty)->toArray());
        }
    }

    #[DataProvider('provideInvalidResources')]
    public function testInvalidResourcesAreRejected(string $id, string $title, ?string $color, string $message): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage($message);

        CalendarResource::create($id, $title)->color($color);
    }

    /**
     * @return iterable<string, array{string, string, string|null, string}>
     */
    public static function provideInvalidResources(): iterable
    {
        yield 'no id' => ['', 'Atlas', null, 'A resource id cannot be empty.'];
        yield 'no title' => ['7', ' ', null, 'The title of the resource "7" cannot be empty.'];
        yield 'color' => ['7', 'Atlas', 'red; x', 'The color must be'];
    }
}
