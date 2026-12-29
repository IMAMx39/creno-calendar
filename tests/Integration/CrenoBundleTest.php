<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Integration;

use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\CrenoBundle;
use Imamx95\Creno\Tests\Integration\Fixtures\TestKernel;
use PHPUnit\Framework\TestCase;
use Symfony\Component\AssetMapper\AssetMapperInterface;
use Symfony\Component\Config\Definition\Exception\InvalidConfigurationException;
use Symfony\Component\DependencyInjection\ContainerInterface;

final class CrenoBundleTest extends TestCase
{
    private ?TestKernel $kernel = null;

    /**
     * @param array<string, mixed> $config
     * @param array<string, mixed> $framework
     */
    private function boot(array $config = [], array $framework = []): ContainerInterface
    {
        $this->kernel = new TestKernel($config, $framework);
        $this->kernel->boot();

        $container = $this->kernel->getContainer()->get('test.service_container');
        \assert($container instanceof ContainerInterface);

        return $container;
    }

    protected function tearDown(): void
    {
        $this->kernel?->shutdown();
        $this->kernel = null;
    }

    public function testBundleBootsWithoutConfiguration(): void
    {
        $this->boot();

        self::assertInstanceOf(CrenoBundle::class, $this->kernel?->getBundle('CrenoBundle'));
    }

    public function testBundleBootsWithAFullConfiguration(): void
    {
        $this->boot([
            'timezone' => 'Europe/Paris',
            'views' => ['week', 'day'],
            'view' => 'week',
            'first_day' => 7,
            'weekends' => false,
            'scroll_time' => '07:30',
            'snap' => 30,
            'default_duration' => 45,
            'daily_hours' => true,
        ]);

        self::assertInstanceOf(CrenoBundle::class, $this->kernel?->getBundle('CrenoBundle'));
    }

    public function testTimezoneCanComeFromAnEnvironmentVariable(): void
    {
        $_SERVER['CRENO_TEST_TIMEZONE'] = 'Asia/Tokyo';
        try {
            $serializer = $this->boot(['timezone' => '%env(CRENO_TEST_TIMEZONE)%'])->get(EventSerializer::class);
        } finally {
            unset($_SERVER['CRENO_TEST_TIMEZONE']);
        }
        self::assertInstanceOf(EventSerializer::class, $serializer);

        $date = new \DateTimeImmutable('2026-12-24 00:30 UTC');
        self::assertSame('2026-12-24T09:30:00', $serializer->serialize(Event::create(1, 'Meeting', $date, $date))['start']);
    }

    public function testInvalidConfigurationIsRejectedAtCompileTime(): void
    {
        $this->expectException(InvalidConfigurationException::class);
        $this->expectExceptionMessage('creno.view');

        $this->boot(['view' => 'year']);
    }

    public function testAssetsAreExposedToAssetMapper(): void
    {
        $mapper = $this->boot()->get('asset_mapper');
        \assert($mapper instanceof AssetMapperInterface);

        self::assertNotNull($mapper->getAsset('@imamx95/creno-calendar/index.js'));
        self::assertNotNull($mapper->getAsset('@imamx95/creno-calendar/styles/creno.css'));
        self::assertNotNull($mapper->getAsset('@imamx95/creno-calendar/controllers/calendar_controller.js'));
    }

    public function testBundleBootsWithAssetMapperDisabled(): void
    {
        $container = $this->boot([], ['asset_mapper' => ['enabled' => false]]);

        self::assertFalse($container->has('asset_mapper'));
    }
}
