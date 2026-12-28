import { expect, test } from '@playwright/test';
import { button, event, grab, loaded, preparePage } from './helpers.js';

const HOUR = 52;
const HUB = process.env.CRENO_E2E_HUB;

/** Number of calendars that listen. */
const listeners = async (request) => Number(await (await request.get(`${HUB}/health`)).text());

/** A window of the same user: the events of the application are in the session. */
async function openWindow(context, url = '/?live') {
    const page = await context.newPage();
    const requests = await preparePage(page);
    const before = await listeners(page.request);
    await page.goto(url);
    await loaded(page);
    await expect.poll(() => listeners(page.request)).toBe(before + 1);
    await button(page, 'Week').click();
    await loaded(page);

    return { page, requests };
}

/** Another window adds an event, and the calendar has received it. */
async function addElsewhere(page) {
    const response = page.waitForResponse('**/events?*');
    await page.request.post('/add');
    await (await response).finished();
    await page.waitForTimeout(100);
}

test.beforeEach(async ({ request }) => {
    // The windows of the previous test
    await expect.poll(() => listeners(request)).toBe(0);
});

test('a move in a window appears in the other one', async ({ context }) => {
    const { page: first } = await openWindow(context);
    const { page: second } = await openWindow(context);
    await first.bringToFront();
    await grab(event(first, 'Meeting'), { x: 0, y: 2 * HOUR });
    await first.mouse.up();

    await expect(event(second, 'Meeting')).toContainText(/11:00\sAM\s–\s12:00\sPM/);
    await expect(event(first, 'Meeting')).toContainText(/11:00\sAM\s–\s12:00\sPM/);
});

test('a drag is not interrupted by the changes of the others', async ({ context }) => {
    const { page } = await openWindow(context);
    await grab(event(page, 'Meeting'), { x: 0, y: HOUR });
    await addElsewhere(page);
    await expect(event(page, 'Added 1')).toHaveCount(0);
    await expect(page.locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();

    await expect(event(page, 'Added 1')).toHaveCount(1);
    await expect(event(page, 'Meeting')).toContainText(/10:00\s–\s11:00\sAM/);
});

test('a click is not lost when the events change under the pointer', async ({ context }) => {
    const { page } = await openWindow(context);
    await event(page, 'Meeting').hover();
    await page.mouse.down();
    await addElsewhere(page);
    await page.mouse.up();

    await expect(page.locator('h1')).toHaveText('Other page');
});

test('the changes missed during a cut are loaded', async ({ context }) => {
    const { page, requests } = await openWindow(context);
    const before = requests.length;
    await page.request.delete(HUB);

    await expect.poll(() => requests.length).toBe(before + 1);
});

test('stops listening when Turbo leaves the page', async ({ context }) => {
    const { page } = await openWindow(context);
    await page.locator('#nav-other').click();
    await expect(page.locator('h1')).toHaveText('Other page');

    await expect.poll(() => listeners(page.request)).toBe(0);
});

test('does not listen without refresh_url', async ({ page, request }) => {
    await preparePage(page);
    await page.goto('/');
    await loaded(page);

    expect(await listeners(request)).toBe(0);
});

test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 1000, height: 700 } });

    test('a long press still starts when the events change', async ({ context }) => {
        const { page } = await openWindow(context);
        const box = await event(page, 'Meeting').boundingBox();
        const session = await context.newCDPSession(page);
        const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        const response = page.waitForResponse('**/events?*');
        await send('touchStart', [{ x: box.x + box.width / 2, y: box.y + 10 }]);
        await page.evaluate(() => window.dispatchEvent(new Event('creno:refresh')));
        await response;

        await expect(page.locator('.creno-event--preview')).toBeVisible();
        await send('touchEnd', []);
        await expect(page.locator('.creno-event--preview')).toHaveCount(0);
    });
});
