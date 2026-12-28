<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\E2E;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Pages of the end-to-end application. Each one is a scenario of assets/e2e, where today is Thursday 24 December 2026.
 */
final class E2EController extends AbstractController
{
    use CalendarTrait;

    /** The page counts its own displays, to see that a morphing has updated it. */
    #[Route('/{_locale}', name: 'planning', requirements: ['_locale' => 'en|fr'], defaults: ['_locale' => 'en'], methods: ['GET'])]
    public function planning(Request $request): Response
    {
        $session = $request->getSession();
        $session->set('displays', $displays = $session->get('displays', 0) + 1);

        return $this->render('planning.html.twig', [
            'mode' => $request->query->getString('mode'),
            'frame' => $request->query->get('frame'),
            'plainDialog' => $request->query->has('plain'),
            'displays' => $displays,
            'weekends' => $session->get('weekends', true),
            'views' => $request->query->has('list') ? ['month', 'day', 'list'] : null,
            'hub' => $request->query->has('live') ? getenv('CRENO_E2E_HUB') : null,
        ]);
    }

    #[Route('/other', name: 'other', methods: ['GET'])]
    public function other(): Response
    {
        return $this->render('other.html.twig');
    }

    #[Route('/live', name: 'live', methods: ['GET'])]
    public function live(): Response
    {
        return $this->render('live.html.twig');
    }

    #[Route('/events', name: 'events', methods: ['GET'])]
    public function events(Request $request, CalendarRange $range): Response
    {
        if ('login' === $request->query->get('mode')) {
            return $this->redirectToRoute('other');
        }

        // As in a database in UTC
        $bookings = [
            ['meeting', 'Meeting', '2026-12-24 08:00', '2026-12-24 09:00'],
            ['night', 'Night shift', '2026-12-23 23:30', '2026-12-24 01:00'],
            ['inventory', 'Inventory', '2027-01-14 08:00', '2027-01-14 09:00'],
        ];
        foreach ($request->getSession()->get('bookings', []) as $id => $booking) {
            $bookings[] = [$id, ...$booking];
        }
        for ($i = 1; $i <= $request->getSession()->get('added', 0); ++$i) {
            $bookings[] = ['added-'.$i, 'Added '.$i, '2026-12-25 08:00', '2026-12-25 09:00'];
        }

        $bookings[] = ['fair', 'Fair', '2026-12-22', '2026-12-24'];

        /** @var array<string, EventChange> $changes */
        $changes = $request->getSession()->get('changes', []);
        $events = [];
        foreach ($bookings as [$id, $title, $start, $end]) {
            $period = $changes[$id] ?? new EventChange(new \DateTimeImmutable($start), new \DateTimeImmutable($end), 'fair' === $id || 10 === \strlen($start));
            if ($period->start >= $range->end || $period->end <= $range->start) {
                continue;
            }
            $event = $period->allDay
                ? Event::allDay($id, $title, $period->start, $period->lastDay())
                : Event::create($id, $title, $period->start, $period->end)->url($this->generateUrl(str_starts_with($id, 'booking-') ? 'show' : 'other', ['id' => $id]));
            $events[] = 'night' === $id ? $event : $event->movable($this->generateUrl('move', ['id' => $id]));
        }

        return $this->calendarEvents($events);
    }

    /** The form keeps the chosen slot in its URL. */
    #[Route('/new', name: 'new', methods: ['GET', 'POST'])]
    public function new(Request $request, CalendarRange $range): Response
    {
        $title = trim($request->request->getString('title'));
        if ($request->isMethod('POST') && '' !== $title) {
            $session = $request->getSession();
            $bookings = $session->get('bookings', []);
            $format = $range->allDay ? 'Y-m-d' : 'Y-m-d H:i';
            $bookings['booking-'.\count($bookings)] = [$title, $range->start->format($format), $range->end->format($format)];
            $session->set('bookings', $bookings);

            return $this->redirectToRoute('planning');
        }

        return $this->render('new.html.twig', [
            'range' => $range,
            'error' => $request->isMethod('POST'),
        ], new Response(status: $request->isMethod('POST') ? Response::HTTP_UNPROCESSABLE_ENTITY : Response::HTTP_OK));
    }

    #[Route('/show/{id}', name: 'show', methods: ['GET'])]
    public function show(string $id, Request $request): Response
    {
        return $this->render('show.html.twig', ['title' => $request->getSession()->get('bookings', [])[$id][0]]);
    }

    /** The room is taken on Friday 25 December. */
    #[Route('/move/{id}', name: 'move', methods: ['POST'])]
    public function move(string $id, Request $request, EventChange $change): Response
    {
        if ($change->start < new \DateTimeImmutable('2026-12-26') && $change->end > new \DateTimeImmutable('2026-12-25')) {
            return $this->rejectChange('This room is already taken.');
        }
        $session = $request->getSession();
        $session->set('changes', [$id => $change] + $session->get('changes', []));
        self::publish();

        return $this->acceptChange();
    }

    /** Answers with a Turbo Stream: the page stays as it is. */
    #[Route('/add', name: 'add', methods: ['POST'])]
    public function add(Request $request): Response
    {
        $session = $request->getSession();
        $session->set('added', $session->get('added', 0) + 1);
        self::publish();

        return new Response(
            '<turbo-stream action="update" target="answer"><template>Saved</template></turbo-stream>',
            headers: ['Content-Type' => 'text/vnd.turbo-stream.html'],
        );
    }

    /** With Mercure: $hub->publish(new Update('planning', 'refresh')). */
    private static function publish(): void
    {
        file_get_contents((string) getenv('CRENO_E2E_HUB'), false, stream_context_create(['http' => ['method' => 'POST', 'timeout' => 2]]));
    }

    #[Route('/hide-weekends', name: 'hide_weekends', methods: ['GET'])]
    public function hideWeekends(Request $request): Response
    {
        $request->getSession()->set('weekends', false);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }
}
