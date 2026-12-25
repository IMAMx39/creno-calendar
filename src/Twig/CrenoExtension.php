<?php

declare(strict_types=1);

namespace Imamx95\Creno\Twig;

use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/**
 * @internal
 */
final class CrenoExtension extends AbstractExtension
{
    public function getFunctions(): array
    {
        return [
            new TwigFunction('creno_calendar', [CrenoRuntime::class, 'renderCalendar'], ['is_safe' => ['html']]),
        ];
    }
}
