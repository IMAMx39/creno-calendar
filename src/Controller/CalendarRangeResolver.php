<?php

declare(strict_types=1);

namespace Imamx95\Creno\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\EventSerializer;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Controller\ValueResolverInterface;
use Symfony\Component\HttpKernel\ControllerMetadata\ArgumentMetadata;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * Creates the CalendarRange argument of a controller from the "start", "end" and "resource" query parameters. The
 * resource is optional.
 *
 * Without these parameters, an optional argument (?CalendarRange $range) is null.
 *
 * @internal
 */
final class CalendarRangeResolver implements ValueResolverInterface
{
    private const MAX_DAYS = 366;

    public function __construct(
        private readonly EventSerializer $serializer,
    ) {
    }

    /**
     * @return list<CalendarRange>
     */
    public function resolve(Request $request, ArgumentMetadata $argument): array
    {
        if (CalendarRange::class !== $argument->getType()) {
            return [];
        }

        $query = $request->query;
        if (!$query->has('start') && !$query->has('end') && ($argument->isNullable() || $argument->hasDefaultValue())) {
            return [];
        }
        if (!$query->has('start') || !$query->has('end')) {
            throw new BadRequestHttpException('The "start" and "end" query parameters are required.');
        }

        $start = $query->getString('start');
        $end = $query->getString('end');
        $resource = $query->getString('resource');
        try {
            $range = $this->serializer->createRange($start, $end, '' === $resource ? null : $resource);
        } catch (\InvalidArgumentException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }

        // Counted on the displayed dates: a clock change must not make the period one hour too long
        $utc = new \DateTimeZone('UTC');
        if (new \DateTimeImmutable($end, $utc) > (new \DateTimeImmutable($start, $utc))->modify(\sprintf('+%d days', self::MAX_DAYS))) {
            throw new BadRequestHttpException(\sprintf('The period cannot be longer than %d days.', self::MAX_DAYS));
        }

        return [$range];
    }
}
