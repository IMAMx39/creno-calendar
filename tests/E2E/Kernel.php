<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\E2E;

use Imamx95\Creno\CrenoBundle;
use Symfony\Bundle\FrameworkBundle\FrameworkBundle;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Bundle\TwigBundle\TwigBundle;
use Symfony\Component\AssetMapper\AssetMapperBundle;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;
use Symfony\Component\Routing\Loader\Configurator\RoutingConfigurator;
use Symfony\UX\LiveComponent\LiveComponentBundle;
use Symfony\UX\StimulusBundle\StimulusBundle;
use Symfony\UX\TwigComponent\TwigComponentBundle;

/**
 * Small application for the end-to-end tests (Playwright), served by `php -S`: AssetMapper, Turbo, a Live Component
 * and the Stimulus controller of the bundle. PHP runs in UTC and the calendar is in Paris, see public/index.php.
 */
final class Kernel extends BaseKernel
{
    use MicroKernelTrait;

    public function __construct(private readonly ?string $theme = null)
    {
        parent::__construct('e2e', true);
    }

    public function registerBundles(): iterable
    {
        yield new FrameworkBundle();
        // Symfony 8.2+: AssetMapper has its own bundle
        if (class_exists(AssetMapperBundle::class)) {
            yield new AssetMapperBundle();
        }
        yield new TwigBundle();
        yield new TwigComponentBundle();
        yield new StimulusBundle();
        yield new LiveComponentBundle();
        yield new CrenoBundle();
    }

    public function getProjectDir(): string
    {
        return __DIR__;
    }

    public function getCacheDir(): string
    {
        return sys_get_temp_dir().'/creno-e2e/'.md5(__DIR__).'/cache'.$this->theme;
    }

    public function getLogDir(): string
    {
        return sys_get_temp_dir().'/creno-e2e/logs';
    }

    protected function configureContainer(ContainerConfigurator $container): void
    {
        $modules = \dirname(__DIR__, 2).'/assets/node_modules/@hotwired';
        $assetPaths = [
            __DIR__.'/assets' => '',
            $modules.'/stimulus/dist' => 'vendor/stimulus',
            $modules.'/turbo/dist' => 'vendor/turbo',
        ];
        $hasOwnBundle = class_exists(AssetMapperBundle::class);

        $container->extension('framework', [
            'secret' => 'e2e',
            'http_method_override' => false,
            'session' => [
                'storage_factory_id' => 'session.storage.factory.native',
                'save_path' => sys_get_temp_dir().'/creno-e2e/sessions',
            ],
            'default_locale' => 'en',
            'enabled_locales' => ['en', 'fr'],
            'translator' => ['fallbacks' => ['en']],
            'handle_all_throwables' => true,
            'php_errors' => ['log' => true],
            ...($hasOwnBundle ? [] : [
                'asset_mapper' => ['paths' => $assetPaths],
                // For Live Components: Symfony 7.4 does not enable these components when they are only dev requirements, as here
                'property_access' => ['enabled' => true],
                'property_info' => ['enabled' => true, 'with_constructor_extractor' => true],
                'type_info' => ['enabled' => true],
            ]),
        ]);
        if ($hasOwnBundle) {
            $container->extension('asset_mapper', ['paths' => $assetPaths]);
        }
        // TwigBundle ignores AssetMapper when it is only a dev requirement, as here: importmap() would not exist
        $container->import(\dirname((string) (new \ReflectionClass(TwigBundle::class))->getFileName()).'/Resources/config/importmap.php');
        $container->extension('twig', ['default_path' => __DIR__.'/templates']);
        $container->extension('twig_component', ['anonymous_template_directory' => 'components/', 'defaults' => []]);
        $container->extension('creno', ['timezone' => 'Europe/Paris', 'theme' => $this->theme]);

        $services = $container->services()->defaults()->autowire()->autoconfigure();
        $services->set(E2EController::class)->public()->tag('controller.service_arguments');
        $services->set(RoomController::class)->public()->tag('controller.service_arguments');
        $services->set(StaffController::class)->public()->tag('controller.service_arguments');
        $services->set(MeetingController::class)->public()->tag('controller.service_arguments');
        $services->set(Counter::class);
    }

    protected function configureRoutes(RoutingConfigurator $routes): void
    {
        $routes->import(E2EController::class, 'attribute');
        $routes->import(RoomController::class, 'attribute');
        $routes->import(StaffController::class, 'attribute');
        $routes->import(MeetingController::class, 'attribute');
        $routes->import('@LiveComponentBundle/config/routes.php')->prefix('/_components');
    }
}
