<?php

declare(strict_types=1);

// Router of `php -S`: serves the end-to-end application (see assets/playwright.config.js).

use Imamx95\Creno\Tests\E2E\Kernel;
use Symfony\Component\HttpFoundation\Request;

require dirname(__DIR__, 3).'/vendor/autoload.php';

// Not the time zone of the calendar, on purpose
date_default_timezone_set('UTC');

$kernel = new Kernel();
$request = Request::createFromGlobals();
$response = $kernel->handle($request);
$response->send();
$kernel->terminate($request, $response);
