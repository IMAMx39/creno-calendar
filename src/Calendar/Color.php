<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * @internal
 */
final class Color
{
    /**
     * Accepts a CSS name or a hexadecimal code.
     *
     * @throws \InvalidArgumentException
     */
    public static function check(string $color): string
    {
        if (1 !== preg_match('/^(?:[a-z]+|#(?:[0-9a-f]{3}|[0-9a-f]{6}))$/Di', $color)) {
            throw new \InvalidArgumentException(\sprintf('The color must be a CSS name such as "green" or a code such as "#00aa00", "%s" given.', $color));
        }

        return $color;
    }
}
