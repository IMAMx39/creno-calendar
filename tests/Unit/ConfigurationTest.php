<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit;

use Imamx95\Creno\CrenoBundle;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Config\Definition\Exception\InvalidConfigurationException;
use Symfony\Component\Config\Definition\Processor;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\Extension\ConfigurationExtensionInterface;

final class ConfigurationTest extends TestCase
{
    /**
     * @param array<string, mixed> ...$configs one per configuration file
     *
     * @return array<string, mixed>
     */
    private static function process(array ...$configs): array
    {
        $extension = (new CrenoBundle())->getContainerExtension();
        self::assertInstanceOf(ConfigurationExtensionInterface::class, $extension);
        $configuration = $extension->getConfiguration([], new ContainerBuilder());
        self::assertNotNull($configuration);

        return (new Processor())->processConfiguration($configuration, $configs);
    }

    public function testDefaults(): void
    {
        self::assertSame([
            'timezone' => null,
            'views' => ['month', 'week', 'day'],
            'view' => 'month',
            'first_day' => 1,
            'weekends' => true,
            'scroll_time' => '08:00',
            'snap' => 15,
            'default_duration' => 60,
            'daily_hours' => false,
            'theme' => null,
        ], self::process());
    }

    /**
     * @param array<string, mixed> $config
     */
    #[DataProvider('provideValidOptions')]
    public function testValidOptionsAreKept(array $config): void
    {
        self::assertSame($config, array_intersect_key(self::process($config), $config));
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function provideValidOptions(): iterable
    {
        yield 'time zone' => [['timezone' => 'Europe/Paris']];
        yield 'UTC' => [['timezone' => 'UTC']];
        yield 'no time zone' => [['timezone' => null]];
        yield 'views in another order' => [['views' => ['day', 'week'], 'view' => 'week']];
        yield 'week starting on Sunday' => [['first_day' => 7]];
        yield 'without weekends' => [['weekends' => false]];
        yield 'start of the day' => [['scroll_time' => '00:00']];
        yield 'end of the day' => [['scroll_time' => '23:59']];
        yield 'smallest step' => [['snap' => 1]];
        yield 'largest step' => [['snap' => 60]];
        yield 'whole day' => [['default_duration' => 1440]];
        yield 'each day at its hours' => [['daily_hours' => true]];
        yield 'theme' => [['theme' => 'encre']];
        yield 'default look' => [['theme' => null]];
    }

    /**
     * @param array<string, mixed> $config
     */
    #[DataProvider('provideInvalidOptions')]
    public function testInvalidOptionsAreRejected(array $config, string $message): void
    {
        $this->expectException(InvalidConfigurationException::class);
        $this->expectExceptionMessage($message);

        self::process($config);
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function provideInvalidOptions(): iterable
    {
        yield 'unknown time zone' => [['timezone' => 'Europe/Pari'], 'known identifier such as "Europe/Paris"'];
        yield 'offset, without daylight saving time' => [['timezone' => '+02:00'], 'known identifier such as "Europe/Paris"'];
        yield 'no view' => [['views' => []], 'creno.views'];
        yield 'unknown theme' => [['theme' => 'signal'], 'creno.theme'];
        yield 'unknown view in the list' => [['views' => ['month', 'year']], 'creno.views'];
        yield 'view listed twice' => [['views' => ['month', 'month']], 'only be listed once'];
        yield 'unknown first view' => [['view' => 'year'], 'creno.view'];
        yield 'first view not offered' => [['views' => ['week', 'day']], 'The "view" option is "month", but "views" only contains "week", "day".'];
        yield 'day 0' => [['first_day' => 0], 'creno.first_day'];
        yield 'day 8' => [['first_day' => 8], 'creno.first_day'];
        yield 'weekends as text' => [['weekends' => 'no'], 'creno.weekends'];
        yield 'time without a leading zero' => [['scroll_time' => '8:00'], 'between "00:00" and "23:59"'];
        yield 'midnight written 24:00' => [['scroll_time' => '24:00'], 'between "00:00" and "23:59"'];
        yield 'time followed by a line break' => [['scroll_time' => "08:00\n"], 'between "00:00" and "23:59"'];
        yield 'time as a number' => [['scroll_time' => 8], 'between "00:00" and "23:59"'];
        yield 'zero step' => [['snap' => 0], 'creno.snap'];
        yield 'step that does not divide an hour' => [['snap' => 25], 'divide 60 minutes evenly'];
        yield 'step longer than an hour' => [['snap' => 120], 'divide 60 minutes evenly'];
        yield 'zero duration' => [['default_duration' => 0], 'creno.default_duration'];
        yield 'more than a day' => [['default_duration' => 1441], 'creno.default_duration'];
        yield 'unknown option' => [['time_zone' => 'UTC'], 'time_zone'];
    }

    public function testViewsOfTheLastFileReplaceThePreviousOnes(): void
    {
        self::assertSame(['month'], self::process(['views' => ['month', 'week']], ['views' => ['month']])['views']);
    }

    public function testAnEmptyTimezoneMeansTheDefaultOne(): void
    {
        self::assertNull(self::process(['timezone' => ''])['timezone']);
    }
}
