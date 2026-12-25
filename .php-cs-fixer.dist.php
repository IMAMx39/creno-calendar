<?php

declare(strict_types=1);

// Style de code : conventions Symfony. Vérifié par la CI : vendor/bin/php-cs-fixer check --diff
$finder = (new PhpCsFixer\Finder())
    ->in([__DIR__.'/src', __DIR__.'/tests']);

return (new PhpCsFixer\Config())
    ->setRiskyAllowed(true)
    ->setRules([
        '@Symfony' => true,
        '@Symfony:risky' => true,
        'declare_strict_types' => true,
        // Garder les /** @var */ en ligne : ils précisent les types pour PHPStan
        'phpdoc_to_comment' => ['ignored_tags' => ['var']],
    ])
    // Fins de ligne de la copie de travail : LF sur la CI, CRLF sous Windows avec core.autocrlf
    ->setLineEnding(\PHP_EOL)
    ->setFinder($finder)
    ->setCacheFile(__DIR__.'/.php-cs-fixer.cache');
