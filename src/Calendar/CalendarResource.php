<?php

declare(strict_types=1);

namespace Imamx95\Creno\Calendar;

/**
 * What an event takes up: a room, a person, a vehicle… Immutable: each method returns a new instance.
 *
 *     CalendarResource::create($room->getId(), $room->getName())->color('green')
 *
 * The resources are given to creno_calendar(), and each event tells its own with Event::resource().
 */
final class CalendarResource
{
    private ?string $color = null;
    private ?string $description = null;

    private function __construct(
        private readonly string $id,
        private readonly string $title,
    ) {
        if ('' === $id) {
            throw new \InvalidArgumentException('A resource id cannot be empty.');
        }
        if ('' === trim($title)) {
            throw new \InvalidArgumentException(\sprintf('The title of the resource "%s" cannot be empty.', $id));
        }
    }

    public static function create(int|string|\Stringable $id, string $title): self
    {
        return new self((string) $id, $title);
    }

    /**
     * Color of the events of this resource that do not have their own.
     *
     * @param string|null $color CSS name ("green") or hexadecimal code ("#0a0", "#00aa00"); null = default color
     */
    public function color(?string $color): self
    {
        $clone = clone $this;
        $clone->color = null === $color ? null : Color::check($color);

        return $clone;
    }

    /**
     * Shown under the title in the planning view, such as the job of a person.
     */
    public function description(?string $description): self
    {
        $clone = clone $this;
        $clone->description = null === $description || '' === trim($description) ? null : $description;

        return $clone;
    }

    /**
     * @internal
     *
     * @return array{id: string, title: string, description?: string, color?: string}
     */
    public function toArray(): array
    {
        return ['id' => $this->id, 'title' => $this->title]
            + (null === $this->description ? [] : ['description' => $this->description])
            + (null === $this->color ? [] : ['color' => $this->color]);
    }
}
