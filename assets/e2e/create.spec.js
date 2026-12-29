import { expect, test } from '@playwright/test';
import { button, day, event, grab, loaded, preparePage, title } from './helpers.js';

/** Height of an hour, see creno.css. */
const HOUR = 52;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
});

const dialog = (page) => page.locator('dialog');
const slot = (page) => page.locator('#slot');

async function open(page, query = '', view = undefined) {
    await page.goto(`/${query}`);
    await loaded(page);
    if (view) {
        await button(page, view).click();
        await loaded(page);
    }
}

/** Column of Friday 25 December in the week, which has no event. */
const friday = (page) => page.locator('.creno-time__day').nth(4);

/** Point of a time in this column, which starts at midnight. */
async function at(page, hour) {
    const column = await friday(page).boundingBox();

    return { x: column.x + column.width / 2, y: column.y + hour * HOUR };
}

test.describe('in a dialog', () => {
    test('a slot becomes an event without loading the page again', async ({ page }) => {
        await open(page, '?frame=booking', 'Week');
        const displays = await page.locator('#displays').textContent();
        const from = await at(page, 10.1);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x, from.y + 1.3 * HOUR, { steps: 5 });
        await expect(page.locator('.creno-event--preview')).toContainText(/New.*10:00\s–\s11:30\sAM/);
        await page.mouse.up();

        await expect(dialog(page)).toBeVisible();
        await expect(slot(page)).toHaveText('2026-12-25 09:00 2026-12-25 10:30'); // PHP is in UTC
        await expect(page.getByLabel('Title')).toBeFocused();
        await button(page, 'Save').click();
        await expect(page.getByRole('alert')).toHaveText('The title is required.');
        await expect(dialog(page)).toBeVisible();
        await page.getByLabel('Title').fill('Haircut');
        await button(page, 'Save').click();

        await expect(dialog(page)).toBeHidden();
        await expect(event(page, 'Haircut')).toContainText(/10:00\s–\s11:30\sAM/);
        await expect(title(page)).toHaveText(/21 – 27/); // still the week
        await expect(page.locator('#displays')).toHaveText(displays);
    });

    test('an event opens, closes, then opens again', async ({ page }) => {
        await page.request.post('/new?start=2026-12-21T09:00:00&end=2026-12-21T10:00:00', { form: { title: 'Haircut' } });
        await open(page, '?frame=booking');
        for (let i = 0; i < 2; ++i) {
            await event(page, 'Haircut').click();
            await expect(dialog(page).getByRole('heading')).toHaveText('Haircut');
            await page.keyboard.press('Escape');
            await expect(dialog(page)).toBeHidden();
        }
        await expect(page).toHaveURL(/\?frame=booking$/);
    });

    test('another page takes the whole page when it answers the form, as after the end of the session', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await open(page, '?frame=booking');
        await button(page, 'New').click();
        await dialog(page).getByLabel('Title').fill('Haircut');
        await page.route('**/new?*', (route) => route.fulfill({ status: 303, headers: { location: '/other' } }));
        await button(dialog(page), 'Save').click();

        await expect(page.locator('h1')).toHaveText('Other page');
        await expect(page).toHaveURL(/\/other/);
        expect(errors).toEqual([]);
    });

    test('a page without the frame takes the whole page', async ({ page }) => {
        await open(page, '?frame=booking');
        await event(page, 'Meeting').click();

        await expect(page.locator('h1')).toHaveText('Other page');
        await expect(page).toHaveURL(/\/other/);
    });
});

test('a frame without a dialog shows the form', async ({ page }) => {
    await open(page, '?frame=booking&plain');
    await button(page, 'New').click();

    await expect(slot(page)).toHaveText('2026-12-24 10:00 2026-12-24 11:00');
    await expect(page.locator('.creno-calendar')).toBeVisible();
});

test('without a frame, the form takes the whole page', async ({ page }) => {
    await open(page);
    await button(page, 'New').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('h1')).toHaveText('New booking');
    await page.getByLabel('Title').fill('Haircut');
    await button(page, 'Save').click();

    await expect(event(page, 'Haircut')).toContainText('11:00 AM');
});

test.describe('slots', () => {
    test('a click on a day of the month is a whole day, a drag several days', async ({ page }) => {
        await open(page, '?frame=booking');
        const box = await day(page, 8).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height - 10);
        await expect(slot(page)).toHaveText('2026-12-08 00:00 2026-12-09 00:00 all day');
        await expect(dialog(page)).toBeVisible(); // it opens just after its content is there
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toBeHidden();

        // Backwards, from Thursday 10 to Tuesday 8
        await grab(day(page, 10), { x: -2 * box.width, y: 0 }, { y: box.height - 10 });
        await expect(page.locator('.creno-event--preview')).toHaveCSS('grid-column-end', 'span 3');
        await page.mouse.up();
        await expect(slot(page)).toHaveText('2026-12-08 00:00 2026-12-11 00:00 all day');
        await page.getByLabel('Title').fill('Holidays');
        await button(page, 'Save').click();
        await expect(event(page, 'Holidays')).toHaveCSS('grid-column-end', 'span 3');
    });

    test('a click in the hours has the default duration', async ({ page }) => {
        await open(page, '?frame=booking', 'Week');
        const point = await at(page, 10.4);
        await page.mouse.click(point.x, point.y);

        await expect(slot(page)).toHaveText('2026-12-25 09:15 2026-12-25 10:15');
    });

    test('the "all day" row chooses whole days', async ({ page }) => {
        await open(page, '?frame=booking', 'Week');
        await page.locator('.creno-allday__day').nth(5).click();

        await expect(slot(page)).toHaveText('2026-12-26 00:00 2026-12-27 00:00 all day');
    });

    test('Escape and a release outside choose nothing', async ({ page }) => {
        await open(page, '', 'Week');
        const point = await at(page, 10);
        for (const cancel of [() => page.keyboard.press('Escape'), () => page.mouse.move(0, 0)]) {
            await page.mouse.move(point.x, point.y);
            await page.mouse.down();
            await page.mouse.move(point.x, point.y + HOUR, { steps: 3 });
            await expect(page.locator('.creno-event--preview')).toHaveCount(1);
            await cancel();
            await expect(page.locator('.creno-event--preview')).toHaveCount(0);
            await page.mouse.up();
        }
        await page.waitForTimeout(200);
        await expect(page.locator('.creno-calendar')).toBeVisible();
    });

    test('a finger on an empty place only scrolls', async ({ browser }) => {
        const context = await browser.newContext({ hasTouch: true });
        const page = await context.newPage();
        await preparePage(page);
        await open(page, '', 'Week');
        const point = await at(page, 10);
        await page.touchscreen.tap(point.x, point.y);
        await page.waitForTimeout(200);

        await expect(page.locator('.creno-calendar')).toBeVisible();
        await context.close();
    });
});

test('the page can cancel each action', async ({ page }) => {
    await open(page, '?frame=booking', 'Week');
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.evaluate(() => {
        window.received = [];
        for (const name of ['creno:select', 'creno:event:click', 'creno:event:change']) {
            document.addEventListener(name, (event) => {
                event.preventDefault();
                window.received.push([name, event.detail.event?.title ?? event.detail.start]);
            });
        }
    });
    const point = await at(page, 10);
    await page.mouse.click(point.x, point.y);
    await event(page, 'Meeting').click();
    await grab(event(page, 'Meeting'), { x: 0, y: HOUR });
    await page.mouse.up();

    await expect(event(page, 'Meeting')).toContainText(/9:00\s–\s10:00\sAM/);
    expect(await page.evaluate(() => window.received)).toEqual([
        ['creno:select', '2026-12-25T10:00:00'], ['creno:event:click', 'Meeting'], ['creno:event:change', 'Meeting'],
    ]);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // Turbo prepares the page of a link when the mouse is over it
    expect(requests.filter((url) => !url.endsWith('/other?id=meeting'))).toEqual([]);
});
