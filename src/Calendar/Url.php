<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * @internal
 */
final class Url
{
    /**
     * Accepts a relative, http or https URL.
     *
     * @throws \InvalidArgumentException
     */
    public static function check(string $url): string
    {
        // Browsers ignore some control characters and leading spaces: "java\nscript:" is the same as "javascript:"
        if ('' === $url || 1 === preg_match('/[\x00-\x1F\x7F]|^ /', $url)) {
            throw new \InvalidArgumentException(\sprintf('The URL %s is empty, starts with a space or contains a control character.', json_encode($url, \JSON_INVALID_UTF8_SUBSTITUTE | \JSON_UNESCAPED_SLASHES)));
        }
        if (1 === preg_match('/^([a-z][a-z0-9+.-]*):/i', $url, $match) && !\in_array(strtolower($match[1]), ['http', 'https'], true)) {
            throw new \InvalidArgumentException(\sprintf('The URL "%s" must be relative, http or https.', $url));
        }

        return $url;
    }

    /**
     * Adds a parameter to a URL, which keeps its other parameters and its fragment.
     */
    public static function withParameter(string $url, string $name, string $value): string
    {
        $position = strpos($url, '#');
        $address = false === $position ? $url : substr($url, 0, $position);

        return $address.(str_contains($address, '?') ? '&' : '?').rawurlencode($name).'='.rawurlencode($value).substr($url, \strlen($address));
    }
}
