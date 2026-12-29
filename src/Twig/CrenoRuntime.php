<?php

declare(strict_types=1);

namespace Imamx95\Creno\Twig;

use Imamx95\Creno\Calendar\CalendarOptions;
use Imamx95\Creno\Calendar\CalendarResource;
use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Calendar\Url;
use Symfony\Bridge\Twig\Extension\AssetExtension;
use Symfony\Component\AssetMapper\AssetMapperInterface;
use Symfony\Contracts\Translation\TranslatorInterface;
use Twig\Environment;
use Twig\Extension\RuntimeExtensionInterface;

/**
 * @internal
 */
final class CrenoRuntime implements RuntimeExtensionInterface
{
    public const TRANSLATION_DOMAIN = 'creno';

    /** Style sheets of assets/src/styles: creno-{name}.css. */
    public const THEMES = ['trame', 'brise', 'encre', 'mosaique', 'bootstrap', 'tailwind'];

    /**
     * Interface labels: name => [translation key, default text without translation].
     */
    public const LABELS = [
        'calendar' => ['creno.calendar', 'Calendar'],
        'today' => ['creno.today', 'Today'],
        'previous' => ['creno.previous', 'Previous'],
        'next' => ['creno.next', 'Next'],
        'month' => ['creno.month', 'Month'],
        'week' => ['creno.week', 'Week'],
        'day' => ['creno.day', 'Day'],
        'list' => ['creno.list', 'List'],
        'planning' => ['creno.planning', 'Planning'],
        'noEvents' => ['creno.no_events', 'No events'],
        'allDay' => ['creno.all_day', 'All day'],
        // An application can translate them again: "Rooms", "Team"…
        'resources' => ['creno.resources', 'Resources'],
        'allResources' => ['creno.resources.all', 'All'],
        'noResource' => ['creno.resources.none', 'No resource'],
        // Planning view: the events without a resource, and the ones whose resource is not in the list
        'unassigned' => ['creno.resources.unassigned', 'Unassigned'],
        'otherResources' => ['creno.resources.other', 'Other resources'],
        // {count} is replaced by JavaScript, which knows the number of hidden events
        'moreOne' => ['creno.more.one', '+{count} more'],
        'moreOther' => ['creno.more.other', '+{count} more'],
        'showDay' => ['creno.show_day', 'Show the day'],
        'new' => ['creno.new', 'New'],
        'repeats' => ['creno.repeats', 'Repeats'],
        'seriesTitle' => ['creno.series', 'Move a recurring event'],
        'seriesOne' => ['creno.series.one', 'This event only'],
        'seriesAll' => ['creno.series.all', 'The whole series'],
        'seriesSameDay' => ['creno.series.same_day', 'Only this event can go to another day.'],
        'cancel' => ['creno.cancel', 'Cancel'],
        // For screen readers. {event} is replaced by JavaScript: title and dates
        'moveHelp' => ['creno.move.help', 'Alt and the arrows move the event. Alt, Shift and up or down change its duration.'],
        'moveSaved' => ['creno.move.saved', 'Saved: {event}'],
        'moveCanceled' => ['creno.move.canceled', 'Move canceled'],
        'loading' => ['creno.loading', 'Loading…'],
        'retry' => ['creno.retry', 'Try again'],
        'close' => ['creno.close', 'Close'],
        'loadError' => ['creno.error.load', 'The events could not be loaded.'],
        'saveError' => ['creno.error.save', 'The change could not be saved.'],
        'sessionExpired' => ['creno.error.session_expired', 'Your session has expired. Please log in again.'],
    ];

    /**
     * @param array{timezone: string|null, views: list<string>, view: string, first_day: int, weekends: bool, scroll_time: string, snap: int, default_duration: int, daily_hours: bool, theme: string|null} $config
     */
    public function __construct(
        private readonly Environment $twig,
        private readonly EventSerializer $serializer,
        private readonly array $config,
        private readonly ?TranslatorInterface $translator = null,
        private readonly ?AssetMapperInterface $assetMapper = null,
    ) {
    }

    /**
     * The other options default to the configuration of the bundle.
     *
     * There is no time zone here: PHP reads the dates sent back by the calendar in the configured one.
     *
     * @param string                          $events     URL that returns the events, see CalendarTrait::calendarEvents()
     * @param string|null                     $createUrl  URL that creates an event, with the chosen slot; null = no creation
     * @param string|null                     $frame      id of the Turbo Frame where the events and the creation form are opened, which
     *                                                    may be in a <dialog>; null = whole page
     * @param array<string>|null              $views
     * @param iterable<CalendarResource>|null $resources  rooms, people, vehicles…, in the order of the columns and rows; null = none
     * @param string|null                     $refreshUrl URL of a Mercure hub, given by mercure(): the events are loaded again after
     *                                                    each update; null = no real time
     * @param bool|null                       $dailyHours shows an event of several days each day at its hours, in the week and day views
     */
    public function renderCalendar(
        string $events,
        ?string $createUrl = null,
        ?string $view = null,
        ?string $frame = null,
        ?array $views = null,
        ?int $firstDay = null,
        ?bool $weekends = null,
        ?string $scrollTime = null,
        ?int $snap = null,
        ?int $defaultDuration = null,
        ?iterable $resources = null,
        ?string $refreshUrl = null,
        ?bool $dailyHours = null,
    ): string {
        if (null !== $frame && 1 !== preg_match('/^\S+$/D', $frame)) {
            throw new \InvalidArgumentException(\sprintf('The "frame" option must be the id of a Turbo Frame, "%s" given.', $frame));
        }

        $options = new CalendarOptions(
            array_values($views ?? $this->config['views']),
            $view ?? $this->config['view'],
            $firstDay ?? $this->config['first_day'],
            $weekends ?? $this->config['weekends'],
            $scrollTime ?? $this->config['scroll_time'],
            $snap ?? $this->config['snap'],
            $defaultDuration ?? $this->config['default_duration'],
            $dailyHours ?? $this->config['daily_hours'],
        );
        if (null === $resources && \in_array('planning', $options->views, true)) {
            throw new \InvalidArgumentException('The "planning" view shows one row for each resource: give the "resources" option, or remove "planning" from the "views" of this calendar.');
        }
        $labels = $this->labels();

        return $this->twig->render('@Creno/calendar.html.twig', [
            'label' => $labels['calendar'],
            'stylesheet' => $this->stylesheet(),
            'options' => [
                'eventsUrl' => self::checkUrl('events', $events),
                'createUrl' => null === $createUrl ? null : self::checkUrl('create_url', $createUrl),
                'refreshUrl' => null === $refreshUrl ? null : self::checkUrl('refresh_url', $refreshUrl),
                'frame' => $frame,
                ...get_object_vars($options),
                'resources' => null === $resources ? null : self::resources($resources),
                // Name of the zone and not current time: the page can stay in an HTTP cache
                'timezone' => $this->serializer->getTimezone()->getName(),
                'locale' => $this->locale(),
                'labels' => $labels,
            ],
        ]);
    }

    /**
     * @param iterable<mixed> $resources
     *
     * @return list<array{id: string, title: string, description?: string, color?: string}>
     */
    private static function resources(iterable $resources): array
    {
        $data = [];
        foreach ($resources as $resource) {
            if (!$resource instanceof CalendarResource) {
                throw new \InvalidArgumentException(\sprintf('The "resources" option only accepts "%s" objects, "%s" given: use CalendarResource::create($id, $title) in the controller.', CalendarResource::class, get_debug_type($resource)));
            }
            $item = $resource->toArray();
            if (\in_array($item['id'], array_column($data, 'id'), true)) {
                throw new \InvalidArgumentException(\sprintf('The resource "%s" is listed twice in the "resources" option.', $item['id']));
            }
            $data[] = $item;
        }

        return $data;
    }

    /**
     * Public URL of the style sheet of the theme.
     */
    private function stylesheet(): ?string
    {
        $theme = $this->config['theme'];
        if (null === $theme) {
            return null;
        }
        $path = \sprintf('@imamx95/creno-calendar/styles/creno-%s.css', $theme);
        $publicPath = $this->assetMapper?->getPublicPath($path);
        if (null === $publicPath) {
            throw new \LogicException(\sprintf('The "theme" option of "creno" needs AssetMapper. With Webpack Encore, remove this option and add "import \'%s\';" to your JavaScript.', $path));
        }

        // With symfony/asset, asset() adds the base path or the CDN of the application
        return $this->twig->hasExtension(AssetExtension::class) ? $this->twig->getExtension(AssetExtension::class)->getAssetUrl($path) : $publicPath;
    }

    private static function checkUrl(string $option, string $url): string
    {
        try {
            return Url::check($url);
        } catch (\InvalidArgumentException $e) {
            throw new \InvalidArgumentException(\sprintf('Invalid "%s" option. %s', $option, $e->getMessage()), 0, $e);
        }
    }

    /**
     * Language of the page for the Intl API of the browser: "fr_FR" becomes "fr-FR".
     */
    private function locale(): string
    {
        return str_replace('_', '-', preg_replace('/[.@].*/', '', $this->translator?->getLocale() ?? '') ?: 'en');
    }

    /**
     * @return array<string, string>
     */
    private function labels(): array
    {
        return array_map(function (array $label): string {
            [$key, $default] = $label;
            $text = $this->translator?->trans($key, [], self::TRANSLATION_DOMAIN) ?? $key;

            // Language without a Creno catalogue and without a fallback language: the translator returns the key
            return $text === $key ? $default : $text;
        }, self::LABELS);
    }
}
