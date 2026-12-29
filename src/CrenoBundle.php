<?php

declare(strict_types=1);

namespace Imamx95\Creno;

use Imamx95\Creno\Calendar\CalendarOptions;
use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Calendar\IcalReader;
use Imamx95\Creno\Controller\CalendarRangeResolver;
use Imamx95\Creno\Controller\EventChangeResolver;
use Imamx95\Creno\Twig\CrenoExtension;
use Imamx95\Creno\Twig\CrenoRuntime;
use Symfony\Component\AssetMapper\AssetMapperInterface;
use Symfony\Component\Config\Definition\Configurator\DefinitionConfigurator;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;
use Symfony\Component\HttpKernel\Bundle\AbstractBundle;

use function Symfony\Component\DependencyInjection\Loader\Configurator\service;

final class CrenoBundle extends AbstractBundle
{
    protected string $extensionAlias = 'creno';

    public function configure(DefinitionConfigurator $definition): void
    {
        $root = $definition->rootNode();
        $children = $root->children();

        $children->scalarNode('timezone')
            ->defaultNull()
            ->info('Time zone of the displayed times, for example "Europe/Paris". null = default time zone of PHP.')
            ->validate()
                // Symfony also validates an environment variable with an empty string: it must be accepted
                ->ifTrue(static fn (mixed $v): bool => '' === $v)
                ->then(static fn (): ?string => null)
            ->end()
            ->validate()
                ->ifTrue(static fn (mixed $v): bool => null !== $v && !\in_array($v, \DateTimeZone::listIdentifiers(\DateTimeZone::ALL_WITH_BC), true))
                ->thenInvalid('The time zone must be a known identifier such as "Europe/Paris", or null, %s given.')
            ->end();

        $children->arrayNode('views')
            ->info('Views offered to the user, in this order.')
            ->performNoDeepMerging()
            ->requiresAtLeastOneElement()
            ->enumPrototype()->values(CalendarOptions::VIEWS)->end()
            ->defaultValue(CalendarOptions::DEFAULT_VIEWS)
            ->validate()
                ->always(CalendarOptions::checkViews(...))
            ->end();

        $children->enumNode('view')
            ->values(CalendarOptions::VIEWS)
            ->defaultValue('month')
            ->info('View shown first. It must be one of the "views".');

        $children->integerNode('first_day')
            ->min(1)
            ->max(7)
            ->defaultValue(1)
            ->info('First day of the week: 1 = Monday, 7 = Sunday.');

        $children->booleanNode('weekends')
            ->defaultTrue()
            ->info('Show Saturday and Sunday.');

        $children->scalarNode('scroll_time')
            ->defaultValue('08:00')
            ->info('Time at the top of the week and day grids (HH:MM). The 24 hours remain accessible.')
            ->validate()
                ->always(CalendarOptions::checkScrollTime(...))
            ->end();

        $children->integerNode('snap')
            ->min(1)
            ->defaultValue(15)
            ->info('Step of the moves, in minutes. It must divide an hour evenly: 5, 10, 15, 30, 60…')
            ->validate()
                ->always(CalendarOptions::checkSnap(...))
            ->end();

        $children->integerNode('default_duration')
            ->min(1)
            ->max(CalendarOptions::MAX_DURATION)
            ->defaultValue(60)
            ->info('Duration of an event created with a single click, in minutes.');

        $children->booleanNode('daily_hours')
            ->defaultFalse()
            ->info('Week and day views: an event from Monday 8:00 to Thursday 16:00 is shown each day from 8:00 to 16:00, and not at the top with the whole days.');

        $children->enumNode('theme')
            ->values([null, ...CrenoRuntime::THEMES])
            ->defaultNull()
            ->info('Look of all the calendars, in addition to creno.css. null = default look. It needs AssetMapper.');

        $root->validate()
            ->always(static function (array $config): array {
                CalendarOptions::checkView($config['view'], $config['views']);

                return $config;
            });
    }

    /**
     * @param array{timezone: string|null, views: list<string>, view: string, first_day: int, weekends: bool, scroll_time: string, snap: int, default_duration: int, daily_hours: bool, theme: string|null} $config
     */
    public function loadExtension(array $config, ContainerConfigurator $container, ContainerBuilder $builder): void
    {
        $services = $container->services();

        $services->set(EventSerializer::class)
            ->args([$config['timezone']]);

        $services->set(IcalReader::class)
            ->args([service(EventSerializer::class)]);

        foreach ([CalendarRangeResolver::class, EventChangeResolver::class] as $resolver) {
            $services->set($resolver)
                ->args([service(EventSerializer::class)])
                ->tag('controller.argument_value_resolver', ['priority' => 100, 'name' => $resolver]);
        }

        $services->set(CrenoExtension::class)
            ->tag('twig.extension');

        $services->set(CrenoRuntime::class)
            ->args([
                service('twig'),
                service(EventSerializer::class),
                $config,
                service('translator')->nullOnInvalid(),
                service('asset_mapper')->nullOnInvalid(),
            ])
            ->tag('twig.runtime');
    }

    public function prependExtension(ContainerConfigurator $container, ContainerBuilder $builder): void
    {
        if (!$this->isAssetMapperAvailable($builder)) {
            return;
        }

        $paths = [__DIR__.'/../assets/src' => '@imamx95/creno-calendar'];

        // Symfony 8.2+: AssetMapper has its own bundle and its own configuration key
        if ($builder->hasExtension('asset_mapper')) {
            $builder->prependExtensionConfig('asset_mapper', ['paths' => $paths]);
        } else {
            $builder->prependExtensionConfig('framework', ['asset_mapper' => ['paths' => $paths]]);
        }
    }

    public function getPath(): string
    {
        return \dirname(__DIR__);
    }

    private function isAssetMapperAvailable(ContainerBuilder $builder): bool
    {
        if (!interface_exists(AssetMapperInterface::class)) {
            return false;
        }

        // Same check as the official Symfony UX packages (3.8)
        $bundlesMetadata = $builder->getParameter('kernel.bundles_metadata');
        if (!\is_array($bundlesMetadata) || !isset($bundlesMetadata['FrameworkBundle'])) {
            return false;
        }

        // Symfony 8.2+: AssetMapperBundle; before: configuration provided by FrameworkBundle
        return isset($bundlesMetadata['AssetMapperBundle'])
            || is_file($bundlesMetadata['FrameworkBundle']['path'].'/Resources/config/asset_mapper.php');
    }
}
