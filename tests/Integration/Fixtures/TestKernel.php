<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Integration\Fixtures;

use Imamx95\Creno\CrenoBundle;
use Imamx95\Creno\Tests\Integration\Fixtures\Controller\PlanningController;
use Symfony\Bundle\FrameworkBundle\FrameworkBundle;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Bundle\TwigBundle\TwigBundle;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use Symfony\Component\HttpKernel\Kernel;
use Symfony\Component\Routing\Loader\Configurator\RoutingConfigurator;
use Symfony\UX\StimulusBundle\StimulusBundle;

final class TestKernel extends Kernel
{
    use MicroKernelTrait;

    /**
     * @param array<string, mixed> $crenoConfig
     * @param array<string, mixed> $frameworkConfig added to the configuration of FrameworkBundle
     */
    public function __construct(
        private readonly array $crenoConfig = [],
        private readonly array $frameworkConfig = [],
    ) {
        parent::__construct('test', true);
    }

    public function registerBundles(): iterable
    {
        yield new FrameworkBundle();
        yield new TwigBundle();
        yield new StimulusBundle();
        yield new CrenoBundle();
    }

    public function getProjectDir(): string
    {
        return __DIR__;
    }

    public function getCacheDir(): string
    {
        // The project path avoids reusing the cache of another copy (with another version of Symfony)
        return sys_get_temp_dir().'/creno-tests/'.md5(__DIR__.serialize($this->crenoConfig).serialize($this->frameworkConfig)).'/cache';
    }

    public function getLogDir(): string
    {
        return sys_get_temp_dir().'/creno-tests/logs';
    }

    protected function configureContainer(ContainerConfigurator $container): void
    {
        $container->extension('framework', [
            'secret' => 'test',
            'test' => true,
            'http_method_override' => false,
            'asset_mapper' => ['paths' => []],
            'default_locale' => 'en',
            'enabled_locales' => ['en', 'fr'],
            'set_locale_from_accept_language' => true,
            // Symfony 7.4 does not enable it by default: symfony/translation is only a dev requirement
            'translator' => ['enabled' => true, 'default_path' => __DIR__.'/translations'],
            'handle_all_throwables' => true,
            'php_errors' => ['log' => true],
            ...$this->frameworkConfig,
        ]);

        $container->services()
            ->set(PlanningController::class)
            ->autowire()
            ->autoconfigure()
            ->public()
            ->tag('controller.service_arguments');

        if ([] !== $this->crenoConfig) {
            $container->extension('creno', $this->crenoConfig);
        }
    }

    protected function configureRoutes(RoutingConfigurator $routes): void
    {
        $routes->add('events', '/planning/events')->controller([PlanningController::class, 'events'])->methods(['GET']);
        $routes->add('series', '/planning/series')->controller([PlanningController::class, 'series'])->methods(['GET']);
        $routes->add('export', '/planning/export')->controller([PlanningController::class, 'export'])->methods(['GET']);
        $routes->add('import', '/planning/import')->controller([PlanningController::class, 'import'])->methods(['GET']);
        $routes->add('range', '/planning/range')->controller([PlanningController::class, 'range'])->methods(['GET']);
        $routes->add('new', '/planning/new')->controller([PlanningController::class, 'create'])->methods(['GET']);
        $routes->add('optional_move', '/planning/optional-move')->controller([PlanningController::class, 'optionalMove'])->methods(['POST']);
        $routes->add('move', '/planning/{id}/move')->controller([PlanningController::class, 'move'])->methods(['POST']);
    }
}
