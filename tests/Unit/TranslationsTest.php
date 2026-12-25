<?php

declare(strict_types=1);

namespace Imamx95\Creno\Tests\Unit;

use Imamx95\Creno\Twig\CrenoRuntime;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Translation\Loader\XliffFileLoader;

final class TranslationsTest extends TestCase
{
    #[DataProvider('provideLocales')]
    public function testEveryLabelIsTranslated(string $locale): void
    {
        $messages = (new XliffFileLoader())->load(\dirname(__DIR__, 2).'/translations/creno.'.$locale.'.xlf', $locale, 'creno')->all('creno');

        self::assertSame(array_column(CrenoRuntime::LABELS, 0), array_keys($messages));
        foreach ($messages as $key => $message) {
            self::assertNotSame('', trim($message), $key);
            self::assertSame(str_starts_with($key, 'creno.more.'), str_contains($message, '{count}'), $key);
        }
        if ('en' === $locale) {
            self::assertSame(array_column(CrenoRuntime::LABELS, 1), array_values($messages));
        }
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function provideLocales(): iterable
    {
        foreach (['de', 'en', 'es', 'fr', 'it', 'nl', 'pt'] as $locale) {
            yield $locale => [$locale];
        }
    }
}
