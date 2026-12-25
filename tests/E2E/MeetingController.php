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
 * A meeting every Monday at 9:00 in Paris, since January, and an event just after midnight. See assets/e2e/series.spec.js.
 */
final class MeetingController extends AbstractController
{
    use CalendarTrait;

    #[Route('/meetings', name: 'meetings', methods: ['GET'])]
    public function meetings(): Response
    {
        return $this->render('meetings.html.twig');
    }

    #[Route('/meetings/events', name: 'meeting_events', methods: ['GET'])]
    public function events(Request $request, CalendarRange $range): Response
    {
        $session = $request->getSession();
        /** @var EventChange|null $series */
        $series = $session->get('meeting_series');
        /** @var array<string, EventChange> $moved */
        $moved = $session->get('meeting_moved', []);

        $events = [
            Event::create('team', 'Team', $series->start ?? new \DateTimeImmutable('2026-01-05 08:00'), $series->end ?? new \DateTimeImmutable('2026-01-05 09:00'))
                ->repeat('FREQ=WEEKLY;BYDAY=MO', array_keys($moved))
                ->url($this->generateUrl('meeting_show'))
                ->movable($this->generateUrl('meeting_move')),
        ];
        // Monday 21 December from 00:10 to 00:50 in Paris: still Sunday in UTC. The condition is the one of the README
        $start = new \DateTimeImmutable('2026-12-20 23:10');
        $end = new \DateTimeImmutable('2026-12-20 23:50');
        if ($start < $range->end && $end > $range->start) {
            $events[] = Event::create('night', 'Night watch', $start, $end);
        }
        foreach ($moved as $day => $change) {
            $events[] = Event::create('team-'.$day, 'Team', $change->start, $change->end);
        }

        return $this->calendarEvents($events, $range);
    }

    #[Route('/meetings/move', name: 'meeting_move', methods: ['POST'])]
    public function move(Request $request, EventChange $change): Response
    {
        $session = $request->getSession();
        if (null === $change->occurrence) {
            $session->set('meeting_series', $change);
        } else {
            $session->set('meeting_moved', [$change->occurrence->format('Y-m-d') => $change] + $session->get('meeting_moved', []));
        }

        return $this->acceptChange();
    }

    #[Route('/meetings/show', name: 'meeting_show', methods: ['GET'])]
    public function show(Request $request): Response
    {
        return new Response(\sprintf('<h1>Meeting of %s</h1>', htmlspecialchars($request->query->getString('occurrence'))));
    }
}
