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
 * Planning of a team: one row for each person. See assets/e2e/planning.spec.js.
 */
final class StaffController extends AbstractController
{
    use CalendarTrait;

    private const PEOPLE = [
        1 => ['Awa Diallo', 'Forklift driver', '#4f46e5'],
        2 => ['Bruno Martin', 'Order picker', '#0891b2'],
        3 => ['Chloé Petit', 'Nurse', '#ea580c'],
        4 => ['David Moreau', null, '#16a34a'],
    ];

    #[Route('/staff', name: 'staff', methods: ['GET'])]
    public function staff(Request $request): Response
    {
        $staff = [];
        for ($id = 1; $id <= $request->query->getInt('count', 4); ++$id) {
            [$name, $job, $color] = self::PEOPLE[$id] ?? ['Person '.$id, 'Warehouse worker', null];
            $staff[] = CalendarResource::create($id, $name)->description($job)->color($color);
        }

        return $this->render('staff.html.twig', ['staff' => $staff, 'daily' => $request->query->has('daily')]);
    }

    #[Route('/staff/events', name: 'staff_events', methods: ['GET'])]
    public function events(Request $request, CalendarRange $range): Response
    {
        // PHP is in UTC and the calendar in Paris: 7:00 is shown as 8:00. Title, person, start, end, description
        $missions = [
            'meeting' => ['Meeting', 1, '21 07:00', '24 15:00', 'Logis Nord'],
            'night' => ['Night shift', 3, '22 20:00', '23 04:00', 'City hospital'],
            'morning' => ['Inventory', 2, '23 07:00', '23 11:00', 'Logis Nord'],
            'evening' => ['Loading', 2, '23 16:00', '23 19:00', 'Port terminal'],
            'open' => ['Forklift driver needed', null, '24 07:00', '24 15:00', 'Logis Nord'],
            'former' => ['Old mission', 999, '21 07:00', '21 15:00', null],
        ];
        // Seven missions a week for each of the others
        for ($id = 5; $id <= $request->query->getInt('count'); ++$id) {
            for ($day = 21; $day <= 27; ++$day) {
                $missions["$id-$day"] = ['Order picking', $id, "$day 07:00", "$day 15:00", 'Logis Nord'];
            }
        }
        // All on Thursday
        for ($number = 1; $number <= $request->query->getInt('open'); ++$number) {
            $missions["open-$number"] = ["Mission $number", null, '24 08:00', '24 15:00', 'Port terminal'];
        }
        /** @var array<string, EventChange> $changes */
        $changes = $request->getSession()->get('staff_changes', []);

        $events = [Event::allDay('holiday', 'Holiday', new \DateTimeImmutable('2026-12-24'), new \DateTimeImmutable('2026-12-29'))->resource(4)];
        foreach ($missions as $id => [$title, $person, $start, $end, $description]) {
            $change = $changes[$id] ?? null;
            $events[] = Event::create($id, $title, $change->start ?? new \DateTimeImmutable('2026-12-'.$start), $change->end ?? new \DateTimeImmutable('2026-12-'.$end))
                ->description($description)
                ->color(null === $person ? '#dc2626' : null)
                ->resource(null === $change ? $person : $change->resource)
                ->movable($this->generateUrl('staff_move', ['id' => $id]));
        }

        return $this->calendarEvents($events);
    }

    /** David is on holiday. */
    #[Route('/staff/move/{id}', name: 'staff_move', methods: ['POST'])]
    public function move(string $id, Request $request, EventChange $change): Response
    {
        if ('4' === $change->resource) {
            return $this->rejectChange('David Moreau is on holiday.');
        }
        $session = $request->getSession();
        $session->set('staff_changes', [$id => $change] + $session->get('staff_changes', []));

        return $this->acceptChange();
    }
}
