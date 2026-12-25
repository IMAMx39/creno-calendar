<?php

declare(strict_types=1);

namespace Imamx95\Creno\Controller;

use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Calendar\EventSerializer;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Controller\ValueResolverInterface;
use Symfony\Component\HttpKernel\ControllerMetadata\ArgumentMetadata;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * Creates the EventChange argument of a controller from the "start", "end", "resource" and "occurrence" values of the
 * request body (form or JSON). The last two are optional.
 *
 * It also protects the controller against the requests of other sites (CSRF), without a session: the pages can stay in
 * an HTTP cache. This is why the argument is never null, even when it is declared as optional.
 *
 * @internal
 */
final class EventChangeResolver implements ValueResolverInterface
{
    public const HEADER = 'X-Creno';

    public function __construct(
        private readonly EventSerializer $serializer,
    ) {
    }

    /**
     * @return list<EventChange>
     */
    public function resolve(Request $request, ArgumentMetadata $argument): array
    {
        if (EventChange::class !== $argument->getType()) {
            return [];
        }

        $this->denyOtherSites($request);

        $payload = $request->getPayload();
        if (!$payload->has('start') || !$payload->has('end')) {
            throw new BadRequestHttpException('The "start" and "end" values are required in the request body.');
        }

        $resource = $payload->getString('resource');
        $occurrence = $payload->getString('occurrence');
        try {
            return [$this->serializer->createChange(
                $payload->getString('start'),
                $payload->getString('end'),
                '' === $resource ? null : $resource,
                '' === $occurrence ? null : $occurrence,
            )];
        } catch (\InvalidArgumentException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }
    }

    private function denyOtherSites(Request $request): void
    {
        // Another site cannot add this header, unless the CORS configuration of the application allows it
        if (!$request->headers->has(self::HEADER)) {
            throw new AccessDeniedHttpException(\sprintf('The "%s" header is required to change an event.', self::HEADER));
        }

        // Set by the browser itself; missing in old browsers and on a plain HTTP page.
        // "same-site" is denied too: someone else may control another subdomain
        $site = $request->headers->get('Sec-Fetch-Site');
        if (null !== $site && 'same-origin' !== $site) {
            throw new AccessDeniedHttpException('An event can only be changed from the site itself.');
        }
    }
}
