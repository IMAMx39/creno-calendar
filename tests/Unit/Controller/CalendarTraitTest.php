<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit\Controller;

use Imamx95\Creno\Calendar\EventSerializer;
use Imamx95\Creno\Controller\CalendarTrait;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Translation\TranslatableMessage;

final class CalendarTraitTest extends TestCase
{
    public function testAControllerWithoutAutowiringGetsAClearError(): void
    {
        $controller = new class {
            use CalendarTrait;

            public function events(): Response
            {
                return $this->calendarEvents([]);
            }
        };

        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('Is the controller autowired?');
        $controller->events();
    }

    public function testNoEventIsAnEmptyList(): void
    {
        $controller = new class {
            use CalendarTrait;

            public function events(): Response
            {
                return $this->calendarEvents([]);
            }
        };
        $controller->setCrenoServices(new EventSerializer());

        self::assertSame('{"events":[]}', $controller->events()->getContent());
    }

    public function testATranslatableMessageWorksWithoutATranslator(): void
    {
        $controller = new class {
            use CalendarTrait;

            public function move(): Response
            {
                return $this->rejectChange(new TranslatableMessage('Room %room% is taken.', ['%room%' => 'B']));
            }
        };
        $controller->setCrenoServices(new EventSerializer());

        self::assertSame('{"message":"Room B is taken."}', $controller->move()->getContent());
    }
}
