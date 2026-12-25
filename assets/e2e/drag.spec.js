import { expect, test } from '@playwright/test';
import { button, day, event, grab, loaded, preparePage } from './helpers.js';

const HOUR = 52;
/** Dates sent to the server. */
let changes;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
    changes = [];
    page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith('/move/')) {
            const data = new URLSearchParams(request.postData());
            changes.push(`${pathname.slice(6)} ${data.get('start')} ${data.get('end')}`);
        }
    });
});

/** Width of a day, in the month and in the week. */
const dayWidth = async (page) => (await page.locator('.creno-day, .creno-time__day').first().boundingBox()).width;

async function openMonth(page) {
    await page.goto('/');
    await loaded(page);
}

async function openWeek(page) {
    await openMonth(page);
    await button(page, 'Week').click();
    await loaded(page);
}

/** Column of the event in the week, from 0. */
const column = (page, name) => event(page, name).evaluate((element) => [...document.querySelectorAll('.creno-time__day')].indexOf(element.parentElement));

test.describe('month', () => {
    test('an event changes day and keeps its time', async ({ page }) => {
        await openMonth(page);
        await grab(event(page, 'Meeting'), { x: -2 * await dayWidth(page), y: 0 });
        await expect(page.locator('.creno-event--preview')).toHaveCSS('grid-column-start', '2');
        await page.mouse.up();

        await expect(event(page, 'Meeting')).toHaveCSS('grid-column-start', '2');
        await expect(event(page, 'Meeting')).toContainText('9:00 AM');
        await expect.poll(() => changes).toEqual(['meeting 2026-12-22T09:00:00 2026-12-22T10:00:00']);
        await expect(page.locator('.creno-event--saving')).toHaveCount(0);
        await page.reload();
        await expect(event(page, 'Meeting')).toHaveCSS('grid-column-start', '2');
    });

    test('an event goes to another week', async ({ page }) => {
        await openMonth(page);
        const target = await day(page, 9).boundingBox();
        await grab(event(page, 'Meeting'), { x: 0, y: 0 });
        await page.mouse.move(target.x + 20, target.y + 60, { steps: 5 });
        await page.mouse.up();

        await expect.poll(() => changes).toEqual(['meeting 2026-12-09T09:00:00 2026-12-09T10:00:00']);
    });

    test('an all-day event lasts longer', async ({ page }) => {
        await openMonth(page);
        const fair = event(page, 'Fair');
        await fair.hover();
        await grab(fair, { x: await dayWidth(page), y: 0 }, { x: (await fair.boundingBox()).width - 3 });
        await page.mouse.up();

        await expect(fair).toHaveCSS('grid-column-end', 'span 3');
        await expect.poll(() => changes).toEqual(['fair 2026-12-22 2026-12-25']);
    });
});

test.describe('week', () => {
    test('an event follows the grid', async ({ page }) => {
        await openWeek(page);
        await grab(event(page, 'Meeting'), { x: -await dayWidth(page), y: 1.6 * HOUR });
        await expect(page.locator('.creno-event--preview')).toContainText(/10:30\s–\s11:30\sAM/);
        await page.mouse.up();

        await expect.poll(() => changes).toEqual(['meeting 2026-12-23T10:30:00 2026-12-23T11:30:00']);
        await expect(page.locator('.creno-event--saving')).toHaveCount(0);
        await page.reload();
        await button(page, 'Week').click();
        await expect(event(page, 'Meeting')).toContainText(/10:30\s–\s11:30\sAM/);
        await expect.poll(() => column(page, 'Meeting')).toBe(2);
    });

    test('the bottom of an event changes its duration', async ({ page }) => {
        await openWeek(page);
        await grab(event(page, 'Meeting'), { x: 0, y: 2 * HOUR }, { y: HOUR - 3 });
        await page.mouse.up();

        await expect(event(page, 'Meeting')).toContainText(/9:00\sAM\s–\s12:00\sPM/);
        await expect.poll(() => changes).toEqual(['meeting 2026-12-24T09:00:00 2026-12-24T12:00:00']);
    });

    test('an event goes to the "all day" row and back', async ({ page }) => {
        await openWeek(page);
        const row = await page.locator('.creno-allday').boundingBox();
        await grab(event(page, 'Meeting'), { x: 0, y: 0 });
        await page.mouse.move(row.x + 10, row.y + 10, { steps: 5 });
        await page.mouse.up();
        await expect(page.locator('.creno-allday .creno-event', { hasText: 'Meeting' })).toHaveCount(1);
        await expect(page.locator('.creno-event--saving')).toHaveCount(0);
        await loaded(page);

        const grid = await page.locator('.creno-time__day').nth(1).boundingBox();
        await grab(event(page, 'Meeting'), { x: 0, y: 0 });
        await page.mouse.move(grid.x + 20, grid.y + 14.1 * HOUR, { steps: 5 });
        await page.mouse.up();
        await expect.poll(() => changes).toEqual(['meeting 2026-12-21 2026-12-22', 'meeting 2026-12-22T14:00:00 2026-12-22T15:00:00']);
        await expect.poll(() => column(page, 'Meeting')).toBe(1);
    });

    test('the hours scroll near the edge', async ({ page }) => {
        await openWeek(page);
        const scroller = page.locator('.creno-scroller');
        const box = await scroller.boundingBox();
        const before = await scroller.evaluate((element) => element.scrollTop);
        await grab(event(page, 'Meeting'), { x: 0, y: 0 });
        await page.mouse.move(box.x + box.width / 2, box.y + box.height - 5, { steps: 5 });

        await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(before + 3 * HOUR);
        // On a slow computer it scrolls down to midnight, where the event is cut in two parts
        await expect(page.locator('.creno-event--preview').first()).toContainText('PM');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await expect(page.locator('.creno-event--preview')).toHaveCount(0);
        expect(changes).toEqual([]);
    });
});

test.describe('refusals', () => {
    test('a taken room puts the event back and shows why', async ({ page }) => {
        await openWeek(page);
        let answer;
        await page.route('**/move/*', async (route) => {
            await new Promise((resolve) => { answer = resolve; });
            await route.continue();
        });
        await grab(event(page, 'Meeting'), { x: await dayWidth(page), y: 0 });
        await page.mouse.up();

        // At its new place while the server thinks
        await expect(page.locator('.creno-event--saving')).toHaveCount(1);
        await expect.poll(() => column(page, 'Meeting')).toBe(4);
        answer();
        await expect(page.getByRole('alert')).toContainText('This room is already taken.');
        await expect.poll(() => column(page, 'Meeting')).toBe(3);
        await expect(event(page, 'Meeting')).toContainText(/9:00\s–\s10:00\sAM/);
        await expect(page.locator('.creno-event--saving')).toHaveCount(0);

        await button(page, 'Close').click();
        await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('Bip shows the message when it is there', async ({ page }) => {
        await openWeek(page);
        await page.evaluate(() => {
            document.body.insertAdjacentHTML('beforeend', '<div data-controller="imamx95--bip--toaster"></div>');
            window.addEventListener('bip:toast', ({ detail }) => { window.toast = detail; });
        });
        await grab(event(page, 'Meeting'), { x: await dayWidth(page), y: 0 });
        await page.mouse.up();

        await expect.poll(() => page.evaluate(() => window.toast)).toEqual({ type: 'error', title: 'This room is already taken.', id: 'creno-change' });
        await expect(page.getByRole('alert')).toHaveCount(0);
        await expect.poll(() => column(page, 'Meeting')).toBe(3);
    });

    for (const [name, answer, message] of [
        ['error 500', (route) => route.fulfill({ status: 500, body: 'Error' }), 'The change could not be saved.'],
        ['network cut', (route) => route.abort(), 'The change could not be saved.'],
        ['login page', (route) => route.fulfill({ contentType: 'text/html', body: '<form></form>' }), 'Your session has expired.'],
    ]) {
        test(name, async ({ page }) => {
            await openWeek(page);
            await page.route('**/move/*', answer);
            await grab(event(page, 'Meeting'), { x: -await dayWidth(page), y: 0 });
            await page.mouse.up();

            await expect(page.getByRole('alert')).toContainText(message);
            await expect.poll(() => column(page, 'Meeting')).toBe(3);
        });
    }
});

test('a Turbo Stream answer is executed', async ({ page }) => {
    await openWeek(page);
    await page.route('**/move/*', (route) => route.fulfill({
        contentType: 'text/vnd.turbo-stream.html',
        body: '<turbo-stream action="update" target="answer"><template>Moved</template></turbo-stream>',
    }));
    await grab(event(page, 'Meeting'), { x: -await dayWidth(page), y: 0 });
    await page.mouse.up();

    await expect(page.locator('#answer')).toHaveText('Moved');
    await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a click opens the event, a drag does not', async ({ page }) => {
    await openWeek(page);
    await grab(event(page, 'Meeting'), { x: 0, y: HOUR });
    await page.mouse.move(0, 0);
    await expect(page.locator('.creno-event--preview')).toHaveCount(0); // outside of the calendar
    await page.mouse.up();
    await grab(event(page, 'Meeting'), { x: 0, y: 0.1 * HOUR });
    await page.mouse.up();
    await grab(event(page, 'Meeting'), { x: 0, y: 0.5 * HOUR });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page).toHaveURL(/\/$/);
    expect(changes).toEqual([]);

    await event(page, 'Meeting').click();
    await expect(page.locator('h1')).toHaveText('Other page');
});

test('an event without movable() does not move', async ({ page }) => {
    await openMonth(page);
    await grab(event(page, 'Night shift'), { x: -await dayWidth(page), y: 0 });

    await expect(page.locator('.creno-event--preview')).toHaveCount(0);
    await expect(page.locator('.creno-event--movable', { hasText: 'Night shift' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.up();
});

test('new events wait for the end of the drag', async ({ page }) => {
    await openWeek(page);
    await grab(event(page, 'Meeting'), { x: 0, y: HOUR });
    await page.request.post('/add');
    const response = page.waitForResponse('**/events?*');
    await page.evaluate(() => window.dispatchEvent(new Event('creno:refresh')));
    await response;
    await page.waitForTimeout(100);
    await expect(event(page, 'Added 1')).toHaveCount(0);
    await expect(page.locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();

    await expect(event(page, 'Added 1')).toHaveCount(1);
    await expect.poll(() => changes).toEqual(['meeting 2026-12-24T10:00:00 2026-12-24T11:00:00']);
});
