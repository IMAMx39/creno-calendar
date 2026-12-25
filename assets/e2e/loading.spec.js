import { expect, test } from '@playwright/test';
import { button, event, preparePage, title } from './helpers.js';

/** Requests to the events, from the opening of the page. */
let requests;

test.beforeEach(async ({ page }) => {
    requests = await preparePage(page);
});

const DECEMBER = '2026-11-30 2027-01-04';

/**
 * Turbo 8.0.23 still renders an answer that arrives at the moment when its visit is canceled: "back" used during a visit
 * may show the other page, with or without a calendar. The test waits for the end of the visit.
 */
async function goToOtherPage(page) {
    await page.locator('#nav-other').click();
    await expect(page.locator('h1')).toHaveText('Other page');
    await expect(page.locator('html')).not.toHaveAttribute('aria-busy');
    await expect(page).toHaveURL(/other$/);
}

/** One calendar with its events, and no more requests than expected. */
async function expectOneCalendar(page, count) {
    await expect(event(page, 'Meeting')).toHaveCount(1);
    await expect(page.locator('.creno-toolbar')).toHaveCount(1);
    await expect(page.locator('.creno-body')).toHaveCount(1);
    expect(requests).toHaveLength(count);
}

test('loads the events of the period shown', async ({ page }) => {
    await page.goto('/');
    await expectOneCalendar(page, 1);
    await expect(event(page, 'Fair')).toHaveCount(1);
    await expect(page.locator('.creno-month')).toHaveCSS('border-top-width', '1px'); // the stylesheet is there

    await button(page, 'Next').click();
    await expect(event(page, 'Inventory')).toHaveCount(1);
    await button(page, 'Week').click();
    await expect(title(page)).toHaveText(/^January 18\s–\s24, 2027$/);
    await expect.poll(() => requests).toEqual([DECEMBER, '2026-12-28 2027-02-01', '2027-01-18 2027-01-25']);
});

test.describe('in a browser far from Paris', () => {
    test.use({ timezoneId: 'America/Los_Angeles' });

    test('shows the time of the calendar', async ({ page }) => {
        await page.goto('/');
        await button(page, 'Week').click();
        const today = page.locator('.creno-time__day').nth(3);

        await expect(today).toHaveClass(/creno-day--today/);
        await expect(today.locator('.creno-now')).toHaveCount(1);
        await expect(today.locator('.creno-event', { hasText: 'Meeting' })).toContainText(/9:00\s–\s10:00\sAM/);
        await expect(today.locator('.creno-event', { hasText: 'Night shift' })).toContainText(/12:30\s–\s2:00\sAM/);
    });
});

test.describe('errors', () => {
    test('a broken request can be tried again', async ({ page }) => {
        let status = 500;
        await page.route('**/events?*', (route) => (status === 200 ? route.continue() : route.fulfill({ status, body: 'Error' })));
        await page.goto('/');
        await expect(page.getByRole('alert')).toContainText('The events could not be loaded.');
        await expect(page.locator('.creno-week')).toHaveCount(5);

        status = 200;
        await button(page, 'Try again').click();
        await expectOneCalendar(page, 2);
        await expect(page.getByRole('alert')).toHaveCount(0);
        await expect(title(page)).toBeFocused();
    });

    test('the network is cut', async ({ page }) => {
        await page.route('**/events?*', (route) => route.abort());
        await page.goto('/');

        await expect(page.getByRole('alert')).toContainText('The events could not be loaded.');
    });

    test('the session has expired', async ({ page }) => {
        await page.goto('/?mode=login');

        await expect(page.getByRole('alert')).toContainText('Your session has expired.');
    });
});

test('shows only the last period when the answers come late', async ({ page }) => {
    await page.route('**/events?*', async (route) => {
        // The first answer comes after the second one
        await new Promise((resolve) => { setTimeout(resolve, requests.length === 1 ? 800 : 500); });
        await route.continue().catch(() => {});
    });
    await page.goto('/');
    await expect(page.locator('.creno-loading')).toBeVisible();
    await button(page, 'Next').click();

    await expect(event(page, 'Inventory')).toHaveCount(1);
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    await page.waitForTimeout(600);
    await expect(event(page, 'Inventory')).toHaveCount(1);
    await expect(event(page, 'Meeting')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
});

test.describe('Turbo', () => {
    test('there and back: a single calendar with its events', async ({ page }) => {
        await page.goto('/');
        await expectOneCalendar(page, 1);

        for (let i = 0; i < 2; i++) {
            await goToOtherPage(page);
            await expect(page.locator('.creno-toolbar')).toHaveCount(0);
            await page.goBack();
            await expectOneCalendar(page, i + 2);
        }

        // No listener is left from the previous visits
        await page.evaluate(() => window.dispatchEvent(new Event('creno:refresh')));
        await page.waitForLoadState('networkidle');
        await expectOneCalendar(page, 4);
    });

    test('back finds the same week, a reload the first view', async ({ page }) => {
        await page.goto('/');
        await button(page, 'Next').click();
        await button(page, 'Week').click();
        await button(page, 'Previous').click();
        await expect(event(page, 'Inventory')).toHaveCount(1);
        await goToOtherPage(page);
        await page.goBack();

        await expect(title(page)).toHaveText(/^January 11\s–\s17, 2027$/);
        await expect(event(page, 'Inventory')).toHaveCount(1);
        await page.reload();
        await expect(title(page)).toHaveText('December 2026');
    });

    test('a link to a page in cache loads the events once', async ({ page }) => {
        await page.goto('/');
        await expectOneCalendar(page, 1);
        await goToOtherPage(page);
        await page.locator('#nav-planning').click();
        await expect(page.locator('#displays')).toHaveText('2');
        await page.waitForLoadState('networkidle');

        await expectOneCalendar(page, 2);
    });

    test('a morphing keeps the calendar and loads its events again', async ({ page }) => {
        await page.goto('/');
        await button(page, 'Week').click();
        await expectOneCalendar(page, 2);
        await page.locator('.creno-body').evaluate((element) => { element.dataset.kept = 'yes'; });
        await page.evaluate(() => window.Turbo.visit(location.href, { action: 'replace' }));

        await expect(page.locator('#displays')).toHaveText('2');
        await expect.poll(() => requests.length).toBe(3);
        await expect(page.locator('[data-kept]')).toHaveCount(1);
        await expect(title(page)).toHaveText(/^December 21\s–\s27, 2026$/);
        await expectOneCalendar(page, 3);
    });

    test('a morphing applies the new options without changing the period', async ({ page }) => {
        await page.goto('/');
        await button(page, 'Week').click();
        await expect(page.locator('.creno-head')).toHaveCount(7);
        await page.request.get('/hide-weekends');
        await page.evaluate(() => window.Turbo.visit(location.href, { action: 'replace' }));

        await expect(page.locator('.creno-head')).toHaveCount(5);
        await expect(title(page)).toHaveText(/^December 21\s–\s25, 2026$/);
        await expect.poll(() => requests.length).toBe(3);
        await expectOneCalendar(page, 3);
    });

    test('a form that saves loads the events again, a search does not', async ({ page }) => {
        await page.goto('/');
        await expectOneCalendar(page, 1);
        await button(page, 'Search').click();
        await expect(page.locator('#search')).toHaveText('Search results');
        await button(page, 'Add').click();

        await expect(page.locator('#answer')).toHaveText('Saved');
        await expect(event(page, 'Added 1')).toHaveCount(1);
        await expectOneCalendar(page, 2);
    });
});

test('a Live Component keeps the calendar when it renders again', async ({ page }) => {
    await page.goto('/live');
    await button(page, 'Week').click();
    await expectOneCalendar(page, 2);
    await button(page, 'Count: 0').click();
    await expect(button(page, 'Count: 1')).toBeVisible();

    await expect(title(page)).toHaveText(/^December 21\s–\s27, 2026$/);
    await expectOneCalendar(page, 2);
    await button(page, 'Next').click();
    await expect(title(page)).toHaveText(/^December 28, 2026\s–\sJanuary 3, 2027$/);
});

test.describe('with a dark system', () => {
    test.use({ colorScheme: 'dark' });

    test('the title stays readable on a page without a dark theme', async ({ page }) => {
        await page.goto('/');

        await expect(page.locator('.creno-month')).toHaveCSS('background-color', 'rgb(26, 26, 29)');
        await expect(title(page)).toHaveCSS('color', 'rgb(0, 0, 0)');
    });
});

test('is in the language of the page', async ({ page }) => {
    await page.goto('/fr');

    await expect(title(page)).toHaveText('décembre 2026');
    await expect(button(page, 'Aujourd’hui').or(button(page, "Aujourd'hui"))).toBeVisible();
});
