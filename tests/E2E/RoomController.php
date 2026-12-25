<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\E2E;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\CalendarResource;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventChange;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Planning of rooms: the day view has one column for each. See assets/e2e/resources.spec.js.
 */
final class RoomController extends AbstractController
{
    use CalendarTrait;

    private const ROOMS = [1 => ['Atlas', '#4f46e5'], 2 => ['Cobalt', '#0891b2'], 3 => ['Mistral', '#ea580c']];

    #[Route('/rooms', name: 'rooms', methods: ['GET'])]
    public function rooms(Request $request): Response
    {
        $rooms = [];
        for ($id = 1; $id <= $request->query->getInt('count', 3); ++$id) {
            [$title, $color] = self::ROOMS[$id] ?? ['Meeting room '.$id, null];
            $rooms[] = CalendarResource::create($id, $title)->color($color);
        }

        return $this->render('rooms.html.twig', ['rooms' => $rooms]);
    }

    #[Route('/rooms/events', name: 'room_events', methods: ['GET'])]
    public function events(Request $request, CalendarRange $range): Response
    {
        $day = new \DateTimeImmutable('2026-12-24');
        $events = [
            'meeting' => ['Meeting', 1, $day->modify('08:00'), $day->modify('09:00'), false],
            'review' => ['Review', 2, $day->modify('08:30'), $day->modify('10:00'), false],
            'cleaning' => ['Cleaning', 3, $day, $day->modify('+1 day'), true],
            'visit' => ['Visit', null, $day->modify('10:00'), $day->modify('11:00'), false],
        ];
        if ($request->query->has('complete')) {
            unset($events['visit']);
        }

        /** @var array<string, EventChange> $changes */
        $changes = $request->getSession()->get('room_changes', []);

        return $this->calendarEvents(array_map(function (string $id) use ($events, $changes): Event {
            [$title, $room, $start, $end, $allDay] = $events[$id];
            if (isset($changes[$id])) {
                ['start' => $start, 'end' => $end, 'allDay' => $allDay, 'resource' => $room] = get_object_vars($changes[$id]);
            }
            $event = $allDay ? Event::allDay($id, $title, $start, $end->modify('-1 day')) : Event::create($id, $title, $start, $end);

            return $event->resource($room)->movable($this->generateUrl('room_move', ['id' => $id]));
        }, array_keys($events)));
    }

    /** Mistral is closed. */
    #[Route('/rooms/move/{id}', name: 'room_move', methods: ['POST'])]
    public function move(string $id, Request $request, EventChange $change): Response
    {
        if ('3' === $change->resource && 'cleaning' !== $id) {
            return $this->rejectChange('Mistral is closed.');
        }
        $session = $request->getSession();
        $session->set('room_changes', [$id => $change] + $session->get('room_changes', []));

        return $this->acceptChange();
    }

    #[Route('/rooms/new', name: 'room_new', methods: ['GET'])]
    public function new(CalendarRange $range): Response
    {
        return new Response(\sprintf('<h1>%s, room %s</h1>', $range->start->format('H:i'), $range->resource ?? 'to choose'));
    }
}
