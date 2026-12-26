# Contributing to Creno Calendar

Thank you for your help! Bug reports, ideas, translations and pull requests are all welcome.

- **Found a bug?** [Open an issue](https://github.com/IMAMx39/creno-calendar/issues/new/choose) with the steps to reproduce it.
- **Found a security problem?** Do not open an issue: see [SECURITY.md](SECURITY.md).
- **Planning a large change?** Open an issue first, so that we can agree on it before you write the code.

## What Creno is, and is not

Creno shows a calendar and tells your controllers what the user did. These subjects are out of scope: a ready-made entity
or table, a ready-made event manager, permissions, synchronization with Google or Outlook, and React or Vue components.
Doctrine, Turbo, Mercure and Bip must remain optional, and Stimulus is the only JavaScript dependency.

## Set up the project

You need PHP 8.2 or later (8.4 or later with Symfony 8), Composer and Node.js 22.

```bash
git clone https://github.com/IMAMx39/creno-calendar.git && cd creno
composer install
cd assets && npm install
```

## Run the checks

From the root of the repository:

```bash
vendor/bin/phpunit                # PHP tests
vendor/bin/phpstan analyse        # static analysis, level 8
vendor/bin/php-cs-fixer fix       # code style (Symfony conventions); CI runs "check --diff"
```

From `assets/`:

```bash
npm test                          # JavaScript tests (Vitest), in three time zones
npx playwright install chromium   # the first time
npm run test:e2e                  # end-to-end tests in a real browser
```

The end-to-end tests use a small Symfony application (`tests/E2E`), served by `php -S` and driven by Playwright.

To try the JavaScript core without Symfony, run `php -S localhost:8000` at the root of the repository,
then open `http://localhost:8000/demo/`.

## Where things are

| Folder | Content |
|---|---|
| `src/` | the bundle (PHP) |
| `assets/src/` | JavaScript, Stimulus controller and CSS; no build step |
| `templates/` | the template of `creno_calendar()` |
| `translations/` | interface labels, one file per language |
| `skills/` | the guide for coding assistants: update it when the API changes |
| `tests/`, `assets/tests/`, `assets/e2e/` | PHP, JavaScript and end-to-end tests |

Only `calendar_controller.js` knows Stimulus. The other JavaScript files must work without it.

## Three rules about dates

Most calendar bugs are date bugs. Please keep these rules:

1. **PHP sends the time to display, without an offset** (`2026-12-24T09:30:00`), and JavaScript handles it as if it were UTC.
   Never use the local time of the browser: no `getHours()`, no `new Date(2026, 11, 24)`.
2. **The end is always excluded.** Only `Event::allDay()` and `EventChange::lastDay()` use a last day that is included.
3. **An all-day event is a date**, and is never converted to another time zone.

## Branches

The project follows gitflow:

1. Create your branch from `dev`: `feat/…` for a feature, `fix/…` for a bug fix, `docs/…` for documentation.
2. Open the pull request against `dev`, not `main`.

`main` only receives releases. Version numbers follow [semantic versioning](https://semver.org/). Before 1.0, a minor
version (0.2, 0.3…) can change the API.

## Pull requests

- One topic per pull request, with tests that fail without your change.
- Code, comments, messages and documentation are in English.
- Text that comes from an event is inserted with `textContent`, never with `innerHTML`.
- Messages shown to end users go through the `creno` translation domain. Add the key to every file of `translations/`; if you
  do not speak a language, say so in the pull request.
- If the behavior changes, update `README.md` and add a line to the `Unreleased` section of `CHANGELOG.md`. Update
  `README.fr.md` too if you speak French.
- Commit messages start with a type: `feat:`, `fix:`, `docs:`, `test:`, `refactor:` or `chore:`.

Classes and methods marked `@internal` can change at any time. Everything else is public API.

By contributing, you agree that your work is published under the [Apache 2.0 license](LICENSE) of the project.
