<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Integration;

use Imamx95\Creno\Tests\Integration\Fixtures\TestKernel;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Component\HttpFoundation\Response;

/**
 * Real requests, with a calendar in Paris and PHP in UTC.
 */
final class PlanningControllerTest extends TestCase
{
    private const SAME_ORIGIN = ['HTTP_X_CRENO' => '1', 'HTTP_SEC_FETCH_SITE' => 'same-origin'];
    private const SLOT = ['start' => '2026-12-24T09:30:00', 'end' => '2026-12-24T10:30:00'];

    private TestKernel $kernel;
    private string $defaultTimezone;

    protected function setUp(): void
    {
        $this->defaultTimezone = date_default_timezone_get();
        date_default_timezone_set('UTC');
        $this->kernel = new TestKernel(['timezone' => 'Europe/Paris']);
        $this->kernel->boot();
    }

    protected function tearDown(): void
    {
        $this->kernel->shutdown();
        date_default_timezone_set($this->defaultTimezone);
    }

    /**
     * @param array<string, mixed>  $parameters
     * @param array<string, string> $server
     */
    private function request(string $method, string $url, array $parameters = [], array $server = [], ?string $content = null): Response
    {
        $client = $this->kernel->getContainer()->get('test.service_container')->get('test.client');
        \assert($client instanceof KernelBrowser);
        $client->request($method, $url, $parameters, [], $server, $content);

        return $client->getResponse();
    }

    private static function json(Response $response): mixed
    {
        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());

        return json_decode((string) $response->getContent(), true, flags: \JSON_THROW_ON_ERROR);
    }

    public function testExport(): void
    {
        $response = $this->request('GET', 'https://example.com/planning/export');
        $content = (string) $response->getContent();

        self::assertSame(200, $response->getStatusCode(), $content);
        self::assertSame('text/calendar; charset=utf-8', $response->headers->get('Content-Type'));
        self::assertSame('attachment; filename="--t-- 50--a.ics"; filename*=utf-8\'\'%C3%A9t%C3%A9%2050%25-a.ics', $response->headers->get('Content-Disposition'));
        self::assertStringContainsString("\r\nUID:1@example.com\r\n", $content);
        self::assertStringContainsString("\r\nURL:https://example.com/planning/1\r\n", $content);
        self::assertStringContainsString("\r\nX-WR-CALNAME:Planning\r\n", $content);
    }

    public function testImport(): void
    {
        $data = self::json($this->request('GET', '/planning/import', self::SLOT));

        self::assertSame([['id' => 'a', 'title' => 'Concert', 'start' => '2026-12-24T09:00:00', 'end' => '2026-12-24T10:00:00', 'allDay' => false]], $data['events']);
    }

    public function testEventsAreSentInTheTimezoneOfTheCalendar(): void
    {
        $response = $this->request('GET', '/planning/events', self::SLOT);

        self::assertSame('application/json', $response->headers->get('Content-Type'));
        self::assertStringNotContainsString('</script>', (string) $response->getContent());
        self::assertSame(['events' => [
            ['id' => '1', 'title' => '</script> Réunion', 'start' => '2026-12-24T09:30:00', 'end' => '2026-12-24T10:30:00', 'allDay' => false, 'moveUrl' => '/planning/1/move'],
            ['id' => '2', 'title' => 'Holidays', 'start' => '2026-12-24', 'end' => '2026-12-25', 'allDay' => true],
        ]], self::json($response));
    }

    public function testARangeIsReadFromTheUrl(): void
    {
        self::assertSame(
            ['2026-12-24T08:30:00+00:00', '2026-12-24T09:30:00+00:00', false],
            self::json($this->request('GET', '/planning/range', self::SLOT)),
        );
        self::assertSame(
            ['2026-12-28T00:00:00+00:00', '2027-01-04T00:00:00+00:00', true],
            self::json($this->request('GET', '/planning/range', ['start' => '2026-12-28', 'end' => '2027-01-04'])),
        );
    }

    /**
     * @param array<string, string> $query
     */
    #[DataProvider('provideLongestRanges')]
    public function testARangeCanLast366Days(array $query): void
    {
        self::assertSame(200, $this->request('GET', '/planning/range', $query)->getStatusCode());
    }

    /**
     * @return iterable<string, array{array<string, string>}>
     */
    public static function provideLongestRanges(): iterable
    {
        yield 'leap year' => [['start' => '2028-01-01', 'end' => '2029-01-01']];
        // The clocks go back twice in this period: it lasts one more hour
        yield 'two autumns' => [['start' => '2027-10-31T00:00:00', 'end' => '2028-10-31T00:00:00']];
    }

    /**
     * @param array<string, mixed> $query
     */
    #[DataProvider('provideInvalidRanges')]
    public function testAnInvalidRangeIsABadRequest(array $query): void
    {
        self::assertSame(400, $this->request('GET', '/planning/range', $query)->getStatusCode());
        if ([] !== $query) {
            self::assertSame(400, $this->request('GET', '/planning/new', $query)->getStatusCode(), 'An optional argument does not hide an invalid value.');
        }
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function provideInvalidRanges(): iterable
    {
        yield 'missing' => [[]];
        yield 'without an end' => [['start' => '2026-12-24']];
        yield 'without a start' => [['end' => '2026-12-24']];
        yield 'empty' => [['start' => '', 'end' => '']];
        yield 'invalid date' => [['start' => '2027-02-30', 'end' => '2027-03-02']];
        yield 'reversed' => [['start' => '2026-12-25', 'end' => '2026-12-24']];
        yield 'array' => [['start' => ['2026-12-24'], 'end' => '2026-12-25']];
        yield 'list of resources' => [self::SLOT + ['resource' => ['7']]];
        yield '367 days' => [['start' => '2027-01-01', 'end' => '2028-01-03']];
        yield '366 days and one second' => [['start' => '2028-01-01T00:00:00', 'end' => '2029-01-01T00:00:01']];
        yield 'too far away' => [['start' => '9998-01-01', 'end' => '9998-01-08']];
        yield 'thousands of years' => [['start' => '0001-01-01', 'end' => '9999-12-31']];
    }

    public function testAnOptionalRangeCanBeMissing(): void
    {
        self::assertSame('no slot', self::json($this->request('GET', '/planning/new')));
        self::assertSame(['2026-12-24T08:30:00+00:00', '2026-12-24T09:30:00+00:00', false], self::json($this->request('GET', '/planning/new', self::SLOT)));
    }

    public function testAMoveReachesTheController(): void
    {
        $expected = ['2026-12-24T08:30:00+00:00', '2026-12-24T09:30:00+00:00', false];

        self::assertSame($expected, self::json($this->request('POST', '/planning/9/move', self::SLOT, self::SAME_ORIGIN)));
        self::assertSame($expected, self::json($this->request('POST', '/planning/9/move', [], self::SAME_ORIGIN + ['CONTENT_TYPE' => 'application/json'], json_encode(self::SLOT, \JSON_THROW_ON_ERROR))));
        self::assertSame(
            ['2026-12-24T00:00:00+00:00', '2026-12-26T00:00:00+00:00', true],
            self::json($this->request('POST', '/planning/9/move', ['start' => '2026-12-24', 'end' => '2026-12-26'], self::SAME_ORIGIN)),
        );
    }

    public function testTheResourceReachesTheController(): void
    {
        $expected = ['2026-12-24T08:30:00+00:00', '2026-12-24T09:30:00+00:00', false, '7'];
        $body = self::SLOT + ['resource' => '7'];

        self::assertSame($expected, self::json($this->request('POST', '/planning/9/move', $body, self::SAME_ORIGIN)));
        foreach (['7', 7] as $id) {
            $json = json_encode(self::SLOT + ['resource' => $id], \JSON_THROW_ON_ERROR);
            self::assertSame($expected, self::json($this->request('POST', '/planning/9/move', [], self::SAME_ORIGIN + ['CONTENT_TYPE' => 'application/json'], $json)));
        }
        self::assertSame($expected, self::json($this->request('GET', '/planning/range', $body)));
        self::assertSame($expected, self::json($this->request('GET', '/planning/new', $body)));
    }

    public function testTheOccurrenceReachesTheController(): void
    {
        $body = self::SLOT + ['occurrence' => '2026-12-21'];

        self::assertSame(
            ['2026-12-24T08:30:00+00:00', '2026-12-24T09:30:00+00:00', false, '2026-12-21T00:00:00+00:00'],
            self::json($this->request('POST', '/planning/9/move', $body, self::SAME_ORIGIN)),
        );
        foreach (['2026-02-30', '2026-12-21T09:00:00', 'monday'] as $invalid) {
            self::assertSame(400, $this->request('POST', '/planning/9/move', ['occurrence' => $invalid] + $body, self::SAME_ORIGIN)->getStatusCode(), $invalid);
        }
    }

    public function testARecurringEventBecomesItsOccurrences(): void
    {
        $events = self::json($this->request('GET', '/planning/series', ['start' => '2026-12-21', 'end' => '2027-01-11']))['events'];

        self::assertSame(['1@2026-12-21', '1@2027-01-04', '2'], array_column($events, 'id'));
        self::assertSame('2026-12-21T09:00:00', $events[0]['start']);
    }

    public function testAnEmptyResourceIsNoResource(): void
    {
        $body = self::SLOT + ['resource' => ''];

        self::assertCount(3, self::json($this->request('POST', '/planning/9/move', $body, self::SAME_ORIGIN)));
        self::assertCount(3, self::json($this->request('GET', '/planning/range', $body)));
    }

    public function testABrowserWithoutFetchMetadataIsAccepted(): void
    {
        self::assertSame(204, $this->request('POST', '/planning/1/move', self::SLOT, ['HTTP_X_CRENO' => '1'])->getStatusCode());
    }

    /**
     * @param array<string, string> $server
     */
    #[DataProvider('provideOtherSites')]
    public function testAnotherSiteIsForbidden(array $server): void
    {
        self::assertSame(403, $this->request('POST', '/planning/1/move', self::SLOT, $server)->getStatusCode());
        self::assertSame(403, $this->request('POST', '/planning/1/move', ['start' => 'invalid'], $server)->getStatusCode(), 'The origin is checked before the dates.');
        self::assertSame(403, $this->request('POST', '/planning/optional-move', [], $server)->getStatusCode(), 'An optional argument does not disable the protection.');
    }

    /**
     * @return iterable<string, array{array<string, string>}>
     */
    public static function provideOtherSites(): iterable
    {
        yield 'form of another site, old browser' => [[]];
        yield 'form of another site' => [['HTTP_SEC_FETCH_SITE' => 'cross-site']];
        yield 'form of the site, without the header' => [['HTTP_SEC_FETCH_SITE' => 'same-origin']];
        yield 'another site allowed by CORS' => [['HTTP_X_CRENO' => '1', 'HTTP_SEC_FETCH_SITE' => 'cross-site']];
        yield 'another subdomain' => [['HTTP_X_CRENO' => '1', 'HTTP_SEC_FETCH_SITE' => 'same-site']];
        yield 'unknown value' => [['HTTP_X_CRENO' => '1', 'HTTP_SEC_FETCH_SITE' => '']];
    }

    /**
     * @param array<string, mixed> $body
     */
    #[DataProvider('provideInvalidChanges')]
    public function testAnInvalidMoveIsABadRequest(array $body): void
    {
        self::assertSame(400, $this->request('POST', '/planning/1/move', $body, self::SAME_ORIGIN)->getStatusCode());
        self::assertSame(400, $this->request('POST', '/planning/optional-move', $body, self::SAME_ORIGIN)->getStatusCode());
        self::assertSame(400, $this->request('POST', '/planning/1/move', [], self::SAME_ORIGIN + ['CONTENT_TYPE' => 'application/json'], json_encode($body, \JSON_THROW_ON_ERROR))->getStatusCode());
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function provideInvalidChanges(): iterable
    {
        yield 'empty' => [[]];
        yield 'without an end' => [['start' => '2026-12-24']];
        yield 'invalid date' => [['start' => '2027-02-30', 'end' => '2027-03-02']];
        yield 'reversed' => [['start' => '2026-12-25', 'end' => '2026-12-24']];
        yield 'array' => [['start' => ['2026-12-24'], 'end' => '2026-12-25']];
        yield 'list of resources' => [self::SLOT + ['resource' => ['7']]];
        yield 'list of occurrences' => [self::SLOT + ['occurrence' => ['2026-12-21']]];
        yield 'number' => [['start' => 20261224, 'end' => 20261225]];
    }

    public function testInvalidJsonIsABadRequest(): void
    {
        foreach (['{', '"text"'] as $content) {
            self::assertSame(400, $this->request('POST', '/planning/1/move', [], self::SAME_ORIGIN + ['CONTENT_TYPE' => 'application/json'], $content)->getStatusCode(), $content);
        }
    }

    public function testDatesInTheUrlDoNotMoveAnEvent(): void
    {
        self::assertSame(400, $this->request('POST', '/planning/1/move?'.http_build_query(self::SLOT), [], self::SAME_ORIGIN)->getStatusCode());
    }

    public function testAcceptedChange(): void
    {
        $response = $this->request('POST', '/planning/1/move', self::SLOT, self::SAME_ORIGIN);

        self::assertSame(204, $response->getStatusCode());
        self::assertSame('', $response->getContent());
    }

    public function testRejectedChange(): void
    {
        $response = $this->request('POST', '/planning/2/move', self::SLOT, self::SAME_ORIGIN);

        self::assertSame(422, $response->getStatusCode());
        self::assertSame(['message' => 'Cette salle est déjà prise.'], json_decode((string) $response->getContent(), true));
    }

    public function testTheMessageOfARejectionCanBeTranslated(): void
    {
        self::assertSame(['message' => 'Room B is taken.'], json_decode((string) $this->request('POST', '/planning/3/move', self::SLOT, self::SAME_ORIGIN)->getContent(), true));
        self::assertSame(['message' => 'La salle B est prise.'], json_decode((string) $this->request('POST', '/planning/3/move', self::SLOT, self::SAME_ORIGIN + ['HTTP_ACCEPT_LANGUAGE' => 'fr'])->getContent(), true));
    }
}
