<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\E2E;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\CalendarResource;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Controller\CalendarTrait;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Planning of a staffing agency: one row for each person. See assets/e2e/planning.spec.js.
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

        return $this->render('staff.html.twig', ['staff' => $staff]);
    }

    #[Route('/staff/events', name: 'staff_events', methods: ['GET'])]
    public function events(Request $request, CalendarRange $range): Response
    {
        // PHP is in UTC and the calendar in Paris: 7:00 is shown as 8:00
        $at = static fn (string $time): \DateTimeImmutable => new \DateTimeImmutable('2026-12-'.$time);
        $events = [
            Event::create('meeting', 'Meeting', $at('21 07:00'), $at('24 15:00'))->description('Logis Nord')->resource(1),
            Event::create('night', 'Night shift', $at('22 20:00'), $at('23 04:00'))->description('City hospital')->resource(3),
            Event::create('morning', 'Inventory', $at('23 07:00'), $at('23 11:00'))->description('Logis Nord')->resource(2),
            Event::create('evening', 'Loading', $at('23 16:00'), $at('23 19:00'))->description('Port terminal')->resource(2),
            Event::allDay('holiday', 'Holiday', $at('24'), $at('29'))->resource(4),
            Event::create('open', 'Forklift driver needed', $at('24 07:00'), $at('24 15:00'))->description('Logis Nord')->color('#dc2626'),
            Event::create('former', 'Old mission', $at('21 07:00'), $at('21 15:00'))->resource(999),
        ];
        // Seven missions a week for each of the others
        for ($id = 5; $id <= $request->query->getInt('count'); ++$id) {
            for ($day = 21; $day <= 27; ++$day) {
                $events[] = Event::create("$id-$day", 'Order picking', $at("$day 07:00"), $at("$day 15:00"))->description('Logis Nord')->resource($id);
            }
        }

        return $this->calendarEvents($events);
    }
}
