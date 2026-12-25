<?php

declare(strict_types=1);

namespace Imamx95\Creno\Controller;

use Imamx95\Creno\Calendar\CalendarRange;
use Imamx95\Creno\Calendar\Event;
use Imamx95\Creno\Calendar\EventSerializer;
use Symfony\Component\HttpFoundation\JsonResponse;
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

    #[Required]
    public function setCrenoServices(EventSerializer $serializer, ?TranslatorInterface $translator = null): void
    {
        $this->crenoSerializer = $serializer;
        $this->crenoTranslator = $translator;
    }

    /**
     * Events shown by the calendar.
     *
     * @param iterable<Event>    $events
     * @param CalendarRange|null $range  period to load, needed by Event::repeat()
     */
    protected function calendarEvents(iterable $events, ?CalendarRange $range = null): Response
    {
        if (null === $this->crenoSerializer) {
            throw new \LogicException(\sprintf('The services of Creno were not injected into "%s". Is the controller autowired?', static::class));
        }

        $data = [];
        foreach ($events as $event) {
            array_push($data, ...$this->crenoSerializer->serializeAll($event, $range));
        }

        return new JsonResponse(['events' => $data]);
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
