<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * Display options, with the rules shared by the configuration of the bundle and creno_calendar().
 *
 * @internal
 */
final readonly class CalendarOptions
{
    public const VIEWS = ['month', 'week', 'day', 'list', 'planning'];
    /** The others are optional: they do not appear by themselves in the calendars that exist. */
    public const DEFAULT_VIEWS = ['month', 'week', 'day'];
    public const MAX_DURATION = 1440;

    /**
     * @param array<mixed> $views
     *
     * @throws \InvalidArgumentException if an option is invalid
     */
    public function __construct(
        public array $views,
        public string $view,
        public int $firstDay,
        public bool $weekends,
        public string $scrollTime,
        public int $snap,
        public int $defaultDuration,
        public bool $dailyHours,
    ) {
        self::checkViews($views);
        self::checkView($view, $views);
        if ($firstDay < 1 || $firstDay > 7) {
            throw new \InvalidArgumentException(\sprintf('The "first_day" option must be between 1 (Monday) and 7 (Sunday), %d given.', $firstDay));
        }
        self::checkScrollTime($scrollTime);
        self::checkSnap($snap);
        if ($defaultDuration < 1 || $defaultDuration > self::MAX_DURATION) {
            throw new \InvalidArgumentException(\sprintf('The "default_duration" option must be between 1 and %d minutes, %d given.', self::MAX_DURATION, $defaultDuration));
        }
    }

    /**
     * @param array<mixed> $views
     *
     * @return array<mixed>
     */
    public static function checkViews(array $views): array
    {
        if ([] === $views) {
            throw new \InvalidArgumentException(\sprintf('The "views" option needs at least one view: "%s".', implode('", "', self::VIEWS)));
        }
        foreach ($views as $view) {
            if (!\in_array($view, self::VIEWS, true)) {
                throw new \InvalidArgumentException(\sprintf('Unknown view %s in the "views" option. Possible values: "%s".', json_encode($view, \JSON_INVALID_UTF8_SUBSTITUTE), implode('", "', self::VIEWS)));
            }
        }
        if ($views !== array_unique($views)) {
            throw new \InvalidArgumentException(\sprintf('Each view can only be listed once in the "views" option, %s given.', json_encode($views)));
        }

        return $views;
    }

    /**
     * @param array<mixed> $views
     */
    public static function checkView(string $view, array $views): void
    {
        if (!\in_array($view, self::VIEWS, true)) {
            throw new \InvalidArgumentException(\sprintf('Unknown view "%s" in the "view" option. Possible values: "%s".', $view, implode('", "', self::VIEWS)));
        }
        if (!\in_array($view, $views, true)) {
            throw new \InvalidArgumentException(\sprintf('The "view" option is "%s", but "views" only contains "%s".', $view, implode('", "', array_filter($views, is_string(...)))));
        }
    }

    public static function checkScrollTime(mixed $time): string
    {
        if (!\is_string($time) || 1 !== preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time)) {
            throw new \InvalidArgumentException(\sprintf('The "scroll_time" option must be between "00:00" and "23:59", %s given.', json_encode($time, \JSON_INVALID_UTF8_SUBSTITUTE)));
        }

        return $time;
    }

    public static function checkSnap(int $snap): int
    {
        if ($snap < 1 || 0 !== 60 % $snap) {
            throw new \InvalidArgumentException(\sprintf('The "snap" option must divide 60 minutes evenly (5, 10, 15, 30, 60…), %d given.', $snap));
        }

        return $snap;
    }
}
