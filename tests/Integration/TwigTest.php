<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Integration;

use Imamx95\Creno\Calendar\CalendarResource;
use Imamx95\Creno\Tests\Integration\Fixtures\TestKernel;
use Imamx95\Creno\Twig\CrenoRuntime;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\DependencyInjection\ContainerInterface;
use Symfony\Contracts\Translation\LocaleAwareInterface;
use Twig\Environment;
use Twig\Error\Error;

final class TwigTest extends TestCase
{
    private ?TestKernel $kernel = null;

    protected function tearDown(): void
    {
        $this->kernel?->shutdown();
        $this->kernel = null;
    }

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

    /**
     * @param array<string, mixed> $context
     */
    private static function render(ContainerInterface $container, string $template, array $context = []): string
    {
        $twig = $container->get('twig');
        \assert($twig instanceof Environment);

        return $twig->createTemplate($template)->render($context);
    }

    private static function useLocale(ContainerInterface $container, string $locale): void
    {
        $translator = $container->get('translator');
        \assert($translator instanceof LocaleAwareInterface);
        $translator->setLocale($locale);
    }

    /**
     * What the browser reads.
     *
     * @return array<string, mixed>
     */
    private static function options(string $html): array
    {
        $document = new \DOMDocument();
        self::assertTrue($document->loadHTML('<?xml encoding="utf-8">'.$html, \LIBXML_NOERROR));
        $element = $document->getElementsByTagName('div')->item(0);
        self::assertInstanceOf(\DOMElement::class, $element);

        return json_decode($element->getAttribute('data-imamx95--creno-calendar--calendar-options-value'), true, flags: \JSON_THROW_ON_ERROR);
    }

    public function testCalendarInEnglish(): void
    {
        $html = self::render($this->boot(['timezone' => 'Europe/Paris']), "{{ creno_calendar(events: '/planning/events') }}");

        self::assertStringStartsWith('<div', trim($html));
        self::assertStringContainsString('class="creno-calendar"', $html);
        self::assertStringContainsString('role="region"', $html);
        self::assertStringContainsString('aria-label="Calendar"', $html);
        self::assertStringContainsString('data-controller="imamx95--creno-calendar--calendar"', $html);
        self::assertStringContainsString('data-live-ignore', $html);
        self::assertSame([
            'eventsUrl' => '/planning/events',
            'createUrl' => null,
            'refreshUrl' => null,
            'frame' => null,
            'views' => ['month', 'week', 'day'],
            'view' => 'month',
            'firstDay' => 1,
            'weekends' => true,
            'scrollTime' => '08:00',
            'snap' => 15,
            'defaultDuration' => 60,
            'dailyHours' => false,
            'resources' => null,
            'timezone' => 'Europe/Paris',
            'locale' => 'en',
            'labels' => [
                'calendar' => 'Calendar',
                'today' => 'Today',
                'previous' => 'Previous',
                'next' => 'Next',
                'month' => 'Month',
                'week' => 'Week',
                'day' => 'Day',
                'list' => 'List',
                'planning' => 'Planning',
                'noEvents' => 'No events',
                'allDay' => 'All day',
                'resources' => 'Resources',
                'allResources' => 'All',
                'noResource' => 'No resource',
                'unassigned' => 'Unassigned',
                'otherResources' => 'Other resources',
                'moreOne' => '+{count} more',
                'moreOther' => '+{count} more',
                'showDay' => 'Show the day',
                'new' => 'New',
                'repeats' => 'Repeats',
                'seriesTitle' => 'Move a recurring event',
                'seriesOne' => 'This event only',
                'seriesAll' => 'The whole series',
                'seriesSameDay' => 'Only this event can go to another day.',
                'cancel' => 'Cancel',
                'moveHelp' => 'Alt and the arrows move the event. Alt, Shift and up or down change its duration.',
                'moveSaved' => 'Saved: {event}',
                'moveCanceled' => 'Move canceled',
                'loading' => 'Loading…',
                'retry' => 'Try again',
                'close' => 'Close',
                'loadError' => 'The events could not be loaded.',
                'saveError' => 'The change could not be saved.',
                'sessionExpired' => 'Your session has expired. Please log in again.',
            ],
        ], self::options($html));
    }

    public function testCalendarInFrench(): void
    {
        $container = $this->boot();
        self::useLocale($container, 'fr');
        $html = self::render($container, "{{ creno_calendar(events: '/planning/events') }}");
        $options = self::options($html);

        self::assertStringContainsString('aria-label="Calendrier"', $html);
        self::assertSame('fr', $options['locale']);
        self::assertSame('Aujourd’hui', $options['labels']['today']);
        self::assertSame('+{count} autre', $options['labels']['moreOne']);
        self::assertSame('+{count} autres', $options['labels']['moreOther']);
    }

    public function testTheCallOfThePlan(): void
    {
        $html = self::render($this->boot(), <<<'TWIG'
            {{ creno_calendar(
                events: path('events'),
                create_url: path('new'),
                view: 'week',
                frame: 'booking'
            ) }}
            TWIG);
        $options = self::options($html);

        self::assertSame(['/planning/events', '/planning/new', 'booking', 'week'], [$options['eventsUrl'], $options['createUrl'], $options['frame'], $options['view']]);
    }

    public function testTheConfigurationIsTheDefault(): void
    {
        $container = $this->boot(['views' => ['week', 'day'], 'view' => 'day', 'first_day' => 7, 'weekends' => false, 'scroll_time' => '07:30', 'snap' => 30, 'default_duration' => 45, 'daily_hours' => true]);

        self::assertSame(
            ['views' => ['week', 'day'], 'view' => 'day', 'firstDay' => 7, 'weekends' => false, 'scrollTime' => '07:30', 'snap' => 30, 'defaultDuration' => 45, 'dailyHours' => true],
            \array_slice(self::options(self::render($container, "{{ creno_calendar('/e') }}")), 4, 8),
        );
        self::assertSame(
            ['views' => ['month', 'week'], 'view' => 'week', 'firstDay' => 1, 'weekends' => true, 'scrollTime' => '09:00', 'snap' => 5, 'defaultDuration' => 90, 'dailyHours' => false],
            \array_slice(self::options(self::render($container, "{{ creno_calendar('/e', views: ['month', 'week'], view: 'week', first_day: 1, weekends: true, scroll_time: '09:00', snap: 5, default_duration: 90, daily_hours: false) }}")), 4, 8),
        );
    }

    #[DataProvider('provideThemes')]
    public function testTheme(string $theme): void
    {
        self::assertFileExists(\dirname(__DIR__, 2)."/assets/src/styles/creno-$theme.css");
        $html = self::render($this->boot(['theme' => $theme]), "{{ creno_calendar('/e') }}");

        self::assertMatchesRegularExpression("#^<link rel=\"stylesheet\" href=\"/assets/@imamx95/creno-calendar/styles/creno-$theme-[\\w-]+\\.css\">\\s*<div#", $html);
        self::assertSame('/e', self::options($html)['eventsUrl']);
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function provideThemes(): iterable
    {
        foreach (CrenoRuntime::THEMES as $theme) {
            yield $theme => [$theme];
        }
    }

    public function testNoThemeByDefault(): void
    {
        self::assertStringNotContainsString('<link', self::render($this->boot(), "{{ creno_calendar('/e') }}"));
    }

    public function testThemeWithoutAssetMapper(): void
    {
        $this->expectException(Error::class);
        $this->expectExceptionMessage('add "import \'@imamx95/creno-calendar/styles/creno-brise.css\';" to your JavaScript');

        self::render($this->boot(['theme' => 'brise'], ['asset_mapper' => ['enabled' => false]]), "{{ creno_calendar('/e') }}");
    }

    public function testResources(): void
    {
        $container = $this->boot();
        $template = "{{ creno_calendar('/e', resources: rooms) }}";
        $rooms = (static function (): iterable {
            yield 'a' => CalendarResource::create(7, 'Atlas')->color('green')->description('12 seats');
            yield 'b' => CalendarResource::create('cobalt', '</script> Cobalt');
        })();

        self::assertSame(
            [['id' => '7', 'title' => 'Atlas', 'description' => '12 seats', 'color' => 'green'], ['id' => 'cobalt', 'title' => '</script> Cobalt']],
            self::options(self::render($container, $template, ['rooms' => $rooms]))['resources'],
        );
        self::assertSame([], self::options(self::render($container, $template, ['rooms' => []]))['resources']);
        // A team can open its planning before it has anyone
        self::assertSame('planning', self::options(self::render($container, "{{ creno_calendar('/e', views: ['planning'], view: 'planning', resources: []) }}"))['view']);
    }

    /**
     * @param list<mixed> $rooms
     */
    #[DataProvider('provideInvalidResources')]
    public function testInvalidResourcesAreExplained(array $rooms, string $message): void
    {
        $this->expectException(Error::class);
        $this->expectExceptionMessage($message);

        self::render($this->boot(), "{{ creno_calendar('/e', resources: rooms) }}", ['rooms' => $rooms]);
    }

    /**
     * @return iterable<string, array{list<mixed>, string}>
     */
    public static function provideInvalidResources(): iterable
    {
        yield 'entity' => [[new \stdClass()], 'The "resources" option only accepts "Imamx95\Creno\Calendar\CalendarResource" objects, "stdClass" given: use CalendarResource::create($id, $title) in the controller.'];
        yield 'same id' => [[CalendarResource::create(7, 'Atlas'), CalendarResource::create('7', 'Cobalt')], 'The resource "7" is listed twice in the "resources" option.'];
    }

    public function testTheTimezoneDefaultsToTheOneOfPhp(): void
    {
        $default = date_default_timezone_get();
        date_default_timezone_set('Asia/Tokyo');
        try {
            self::assertSame('Asia/Tokyo', self::options(self::render($this->boot(), "{{ creno_calendar('/e') }}"))['timezone']);
        } finally {
            date_default_timezone_set($default);
        }
    }

    public function testValuesAreEscaped(): void
    {
        $url = '/events?q="><script>alert(1)</script>&a=\'b\'';
        $html = self::render($this->boot(), '{{ creno_calendar(url) }}', ['url' => $url]);

        self::assertStringNotContainsString('<script>', $html);
        self::assertSame($url, self::options($html)['eventsUrl']);
    }

    public function testRegionalLocale(): void
    {
        $container = $this->boot();
        self::useLocale($container, 'fr_CA');
        $options = self::options(self::render($container, "{{ creno_calendar('/e') }}"));

        self::assertSame('fr-CA', $options['locale']);
        self::assertSame('Semaine', $options['labels']['week']);
    }

    public function testALanguageWithoutACatalogueUsesEnglish(): void
    {
        $container = $this->boot();
        self::useLocale($container, 'ja');

        self::assertSame('Today', self::options(self::render($container, "{{ creno_calendar('/e') }}"))['labels']['today']);
    }

    public function testWithoutATranslator(): void
    {
        $options = self::options(self::render($this->boot([], ['translator' => ['enabled' => false]]), "{{ creno_calendar('/e') }}"));

        self::assertSame('en', $options['locale']);
        self::assertSame('Today', $options['labels']['today']);
    }

    public function testRefreshUrl(): void
    {
        // What mercure('planning') returns
        $url = 'https://example.com/.well-known/mercure?topic=planning';
        $html = self::render($this->boot(), "{{ creno_calendar(events: '/e', refresh_url: url) }}", ['url' => $url]);

        self::assertSame($url, self::options($html)['refreshUrl']);
    }

    #[DataProvider('provideInvalidCalls')]
    public function testInvalidOptionsAreExplained(string $arguments, string $message): void
    {
        $this->expectException(Error::class);
        $this->expectExceptionMessage($message);

        self::render($this->boot(), '{{ creno_calendar('.$arguments.') }}');
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function provideInvalidCalls(): iterable
    {
        yield 'no events' => ['', 'Value for argument "events" is required'];
        yield 'empty events' => ["''", 'Invalid "events" option. The URL "" is empty'];
        yield 'script' => ["'javascript:alert(1)'", 'Invalid "events" option. The URL "javascript:alert(1)" must be relative, http or https.'];
        yield 'script in create_url' => ["'/e', create_url: \"java\\nscript:alert(1)\"", 'Invalid "create_url" option.'];
        yield 'script in refresh_url' => ["'/e', refresh_url: 'javascript:alert(1)'", 'Invalid "refresh_url" option.'];
        yield 'list not offered' => ["'/e', view: 'list'", 'The "view" option is "list", but "views" only contains "month", "week", "day".'];
        yield 'unknown option' => ["'/e', colour: 'red'", 'Unknown argument "colour"'];
        yield 'time zone' => ["'/e', timezone: 'UTC'", 'Unknown argument "timezone"'];
        yield 'unknown view' => ["'/e', view: 'year'", 'Unknown view "year" in the "view" option. Possible values: "month", "week", "day", "list", "planning".'];
        yield 'view not offered' => ["'/e', views: ['week']", 'The "view" option is "month", but "views" only contains "week".'];
        yield 'no view' => ["'/e', views: []", 'The "views" option needs at least one view: "month", "week", "day", "list", "planning".'];
        yield 'unknown view in the list' => ["'/e', views: ['month', 3]", 'Unknown view 3 in the "views" option.'];
        yield 'planning without resources' => ["'/e', view: 'week', views: ['week', 'planning']", 'The "planning" view shows one row for each resource: give the "resources" option'];
        yield 'view listed twice' => ["'/e', views: ['month', 'month']", 'only be listed once'];
        yield 'frame with a space' => ["'/e', frame: 'my frame'", 'The "frame" option must be the id of a Turbo Frame, "my frame" given.'];
        yield 'empty frame' => ["'/e', frame: ''", 'The "frame" option must be the id of a Turbo Frame'];
        yield 'day 8' => ["'/e', first_day: 8", 'The "first_day" option must be between 1 (Monday) and 7 (Sunday), 8 given.'];
        yield 'time' => ["'/e', scroll_time: '8:00'", 'The "scroll_time" option must be between "00:00" and "23:59", "8:00" given.'];
        yield 'step' => ["'/e', snap: 25", 'The "snap" option must divide 60 minutes evenly (5, 10, 15, 30, 60…), 25 given.'];
        yield 'negative step' => ["'/e', snap: -15", 'The "snap" option must divide 60 minutes evenly'];
        yield 'duration' => ["'/e', default_duration: 0", 'The "default_duration" option must be between 1 and 1440 minutes, 0 given.'];
        yield 'wrong type' => ["'/e', view: ['week']", 'must be of type ?string, array given'];
    }
}
