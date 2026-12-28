<?php

declare(strict_types=1);

namespace Imamx95\Creno\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Calendar\IcalWriter;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Contracts\Service\Attribute\Required;
use Symfony\Contracts\Translation\TranslatableInterface;
use Symfony\Contracts\Translation\TranslatorInterface;
use Symfony\Contracts\Translation\TranslatorTrait;

/**
 * To use in an autowired controller:
 *
 *     use CalendarTrait;
 *
 *     public function events(CalendarRange $range): Response
 *     {
 *         return $this->calendarEvents([Event::create(…)]);
 *     }
 *
 *     public function move(Booking $booking, EventChange $change): Response
 *     {
 *         return $this->isRoomTaken($booking, $change) ? $this->rejectChange('This room is taken.') : $this->acceptChange();
 *     }
 *
 * The EventChange argument is what protects the action against the requests of other sites (CSRF): an action that reads
 * the request itself is not protected. The permissions are up to the controller, for example with #[IsGranted].
 */
trait CalendarTrait
{
    private ?EventSerializer $crenoSerializer = null;
    private ?TranslatorInterface $crenoTranslator = null;
    private ?RequestStack $crenoRequests = null;

    #[Required]
    public function setCrenoServices(EventSerializer $serializer, ?TranslatorInterface $translator = null, ?RequestStack $requests = null): void
    {
        $this->crenoSerializer = $serializer;
        $this->crenoTranslator = $translator;
        $this->crenoRequests = $requests;
    }

    /**
     * Events shown by the calendar.
     *
     * @param iterable<Event>    $events
     * @param CalendarRange|null $range  period to load, needed by Event::repeat()
     */
    protected function calendarEvents(iterable $events, ?CalendarRange $range = null): Response
    {
        $serializer = $this->getCrenoSerializer();
        $data = [];
        foreach ($events as $event) {
            array_push($data, ...$serializer->serializeAll($event, $range));
        }

        return new JsonResponse(['events' => $data]);
    }

    /**
     * iCalendar file with the same events, for Google Calendar, Outlook, Apple Calendar… A recurring event keeps its rule: there
     * is no period to give.
     *
     * These applications read the address without the session of the user: an address that they can follow must contain a
     * secret, checked by the controller.
     *
     * @param iterable<Event> $events
     * @param string|null     $name   name of the calendar in the other application
     */
    protected function calendarFile(iterable $events, string $filename = 'calendar.ics', ?string $name = null): Response
    {
        $content = (new IcalWriter($this->getCrenoSerializer()))->write($events, $name, $this->crenoRequests?->getCurrentRequest()?->getSchemeAndHttpHost());

        return new Response($content, headers: [
            'Content-Type' => 'text/calendar; charset=utf-8',
            'Content-Disposition' => HeaderUtils::makeDisposition(
                HeaderUtils::DISPOSITION_ATTACHMENT,
                str_replace(['/', '\\'], '-', $filename),
                preg_replace('/[^\x20-\x24\x26-\x2E\x30-\x5B\x5D-\x7E]/', '-', $filename) ?? '',
            ),
        ]);
    }

    private function getCrenoSerializer(): EventSerializer
    {
        return $this->crenoSerializer ?? throw new \LogicException(\sprintf('The services of Creno were not injected into "%s". Is the controller autowired?', static::class));
    }

    /**
     * The event stays where the user dropped it.
     */
    protected function acceptChange(): Response
    {
        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /**
     * The event goes back to its previous place, and the message is shown to the user.
     */
    protected function rejectChange(string|TranslatableInterface $message): Response
    {
        if ($message instanceof TranslatableInterface) {
            $message = $message->trans($this->crenoTranslator ?? new class implements TranslatorInterface {
                use TranslatorTrait;
            });
        }

        return new JsonResponse(['message' => $message], Response::HTTP_UNPROCESSABLE_ENTITY);
    }
}
