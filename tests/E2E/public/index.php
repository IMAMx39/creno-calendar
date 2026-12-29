<?php

declare(strict_types=1);

// Router of `php -S`: serves the end-to-end application (see assets/playwright.config.js).

use Imamx95\Creno\Tests\E2E\Kernel;
use Imamx95\Creno\Twig\CrenoRuntime;
use Symfony\Component\HttpFoundation\Request;

require dirname(__DIR__, 3).'/vendor/autoload.php';

// Not the time zone of the calendar, on purpose
date_default_timezone_set('UTC');

// The theme is an option of the bundle: another container
$theme = $_COOKIE['theme'] ?? null;
$kernel = new Kernel(in_array($theme, CrenoRuntime::THEMES, true) ? $theme : null);
if (isset($theme)) {
    // Strict, to check that the theme does not need any inline style
    header("Content-Security-Policy: style-src 'self'");
}
$request = Request::createFromGlobals();
$response = $kernel->handle($request);
$response->send();
$kernel->terminate($request, $response);
