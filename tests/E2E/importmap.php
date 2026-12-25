<?php

declare(strict_types=1);

// Import map of the end-to-end application, like the one written by Flex in a project.
return [
    'app' => ['path' => 'app.js', 'entrypoint' => true],
    '@hotwired/stimulus' => ['path' => 'vendor/stimulus/stimulus.js'],
    '@hotwired/turbo' => ['path' => 'vendor/turbo/turbo.es2017-esm.js'],
    '@symfony/ux-live-component' => ['path' => '@symfony/ux-live-component/live_controller.js'],
    '@imamx95/creno-calendar/styles/creno.css' => ['path' => '@imamx95/creno-calendar/styles/creno.css', 'type' => 'css'],
    '@imamx95/creno-calendar/controllers/calendar_controller.js' => ['path' => '@imamx95/creno-calendar/controllers/calendar_controller.js'],
];
