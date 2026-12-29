import { expect, test } from '@playwright/test';
import { button, event, grab, loaded, preparePage } from './helpers.js';

const HOUR = 52;
/** Dates and rooms sent to the server. */
let changes;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
    changes = [];
    page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith('/rooms/move/')) {
            const data = new URLSearchParams(request.postData());
            changes.push(`${pathname.slice(12)} ${data.get('start')} ${data.get('end')} ${data.get('resource')}`);
        }
    });
});

async function open(page, query = '') {
    await page.goto(`/rooms${query}`);
    await loaded(page);
}

const columns = (page) => page.locator('.creno-time__day');
const heads = (page) => page.locator('.creno-head--resource');
const columnWidth = async (page) => (await columns(page).first().boundingBox()).width;
/** Column of an event, from 0. */
const column = (page, name) => event(page, name).evaluate((element) => [...document.querySelectorAll('.creno-time__day')].indexOf(element.parentElement));

test('an event changes room and hour at the same time', async ({ page }) => {
    await open(page);
    await expect(heads(page)).toHaveText(['Atlas', 'Cobalt', 'Mistral', 'No resource']);
    await expect.poll(() => column(page, 'Meeting')).toBe(0);

    await grab(event(page, 'Meeting'), { x: await columnWidth(page), y: 2 * HOUR });
    await page.mouse.up();

    await expect.poll(() => changes).toEqual(['meeting 2026-12-24T11:00:00 2026-12-24T12:00:00 2']);
    await expect(page.locator('.creno-event--saving')).toHaveCount(0);
    await expect.poll(() => column(page, 'Meeting')).toBe(1);
    await page.reload();
    await loaded(page);
    await expect.poll(() => column(page, 'Meeting')).toBe(1);
});

test('a refused room puts the event back', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Meeting'), { x: 2 * await columnWidth(page), y: 0 });
    await page.mouse.up();

    await expect(page.getByRole('alert')).toContainText('Mistral is closed.');
    expect(changes).toEqual(['meeting 2026-12-24T09:00:00 2026-12-24T10:00:00 3']);
    await expect.poll(() => column(page, 'Meeting')).toBe(0);
});

test('an event without room gets one, and its column goes away', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Visit'), { x: -3 * await columnWidth(page), y: 0 });
    await page.mouse.up();

    await expect.poll(() => changes).toEqual(['visit 2026-12-24T11:00:00 2026-12-24T12:00:00 1']);
    await expect(heads(page)).toHaveText(['Atlas', 'Cobalt', 'Mistral']);
    await expect.poll(() => column(page, 'Visit')).toBe(0);
});

test('the form receives the room of the column', async ({ page }) => {
    await open(page);
    const box = await columns(page).nth(1).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 13.1 * HOUR);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 13.9 * HOUR, { steps: 5 });
    await page.mouse.up();

    // PHP is in UTC
    await expect(page.getByRole('heading')).toHaveText('12:00, room 2');
});

test('the keyboard changes the room', async ({ page }) => {
    await open(page);
    await event(page, 'Meeting').focus();
    await page.keyboard.down('Alt');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.up('Alt');

    await expect.poll(() => changes).toEqual(['meeting 2026-12-24T09:00:00 2026-12-24T10:00:00 2']);
    await expect(event(page, 'Meeting')).toBeFocused();
    await expect.poll(() => column(page, 'Meeting')).toBe(1);
});

test('the filter hides rooms in all the views, and is still there with the back button', async ({ page }) => {
    await open(page);
    await button(page, 'Resources').click();
    await page.getByLabel('Cobalt').uncheck();
    await expect(heads(page)).toHaveText(['Atlas', 'Mistral', 'No resource']);
    await expect(event(page, 'Review')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('Atlas')).toBeHidden();

    await button(page, 'Month').click();
    await loaded(page);
    await expect(event(page, 'Review')).toHaveCount(0);

    await page.locator('#nav-other').click();
    await expect(page).toHaveURL(/\/other$/);
    await page.goBack();
    await loaded(page);
    await expect(event(page, 'Review')).toHaveCount(0);
    await expect(page.locator('.creno-filter__count')).toHaveText('2/3');
});

test('with twenty rooms, the names and the hours stay visible', async ({ page }) => {
    await open(page, '?count=20&complete');
    await expect(columns(page)).toHaveCount(20);
    const scroller = page.locator('.creno-scroller');
    const frame = await scroller.boundingBox();
    const hour = page.locator('.creno-time__body .creno-time__side');
    const left = (await hour.boundingBox()).x;
    await scroller.evaluate((element) => element.scrollTo(900, 600));

    expect(await scroller.evaluate((element) => element.scrollLeft)).toBe(900);
    expect((await hour.boundingBox()).x).toBe(left);
    const head = await heads(page).nth(9).boundingBox();
    expect(head.y).toBeGreaterThanOrEqual(frame.y);
    expect(head.y).toBeLessThan(frame.y + 60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a column grows with its events side by side, and the others keep their width', async ({ page }) => {
    await page.route('**/rooms/events*', async (route) => {
        const response = await route.fetch();
        const { events, ...rest } = await response.json();
        const visit = events.find(({ title }) => title === 'Visit');
        await route.fulfill({ response, json: { ...rest, events: [...events, ...[1, 2, 3].map((id) => ({ ...visit, id: `extra-${id}`, title: `Extra ${id}` }))] } });
    });
    await page.setViewportSize({ width: 700, height: 700 });
    await open(page);

    const widths = await columns(page).evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)));
    expect(widths).toEqual([140, 140, 140, 440]);
    // The names and the "all day" row follow the same widths
    const lefts = (selector) => page.locator(selector).evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().left)));
    expect(await lefts('.creno-head--resource')).toEqual(await lefts('.creno-time__day'));
    expect(await lefts('.creno-allday__day')).toEqual(await lefts('.creno-time__day'));

    // The event is dropped in the column under the pointer, whatever the widths
    await page.locator('.creno-scroller').evaluate((element) => { element.scrollLeft = 9999; });
    const from = await event(page, 'Visit').boundingBox();
    const to = await columns(page).nth(2).boundingBox();
    await grab(event(page, 'Visit'), { x: to.x + 70 - from.x - from.width / 2, y: 0 });
    await page.mouse.up();
    await expect.poll(() => changes).toEqual(['visit 2026-12-24T11:00:00 2026-12-24T12:00:00 3']);
});

test('an event goes to a room outside of the screen', async ({ page }) => {
    await open(page, '?count=20&complete');
    const frame = await page.locator('.creno-scroller').boundingBox();
    const box = await event(page, 'Meeting').boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width - 8, box.y + 10, { steps: 8 });
    await expect.poll(() => page.locator('.creno-scroller').evaluate(({ scrollLeft, scrollWidth, clientWidth }) => scrollWidth - clientWidth - scrollLeft), { timeout: 10_000 }).toBeLessThan(2);
    await page.mouse.up();

    await expect.poll(() => changes).toEqual(['meeting 2026-12-24T09:00:00 2026-12-24T10:00:00 20']);
});

test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 750 } });

    test('a long press changes the room', async ({ page }) => {
        await open(page);
        const session = await page.context().newCDPSession(page);
        const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        const box = await event(page, 'Meeting').boundingBox();
        const width = await columnWidth(page);
        const from = { x: box.x + 30, y: box.y + 15 };
        await touch('touchStart', [from]);
        await expect(page.locator('.creno-event--preview')).toBeVisible();
        for (let i = 1; i <= 8; ++i) {
            await touch('touchMove', [{ x: from.x + (width * i) / 8, y: from.y }]);
            await page.waitForTimeout(16);
        }
        await touch('touchEnd', []);

        await expect.poll(() => changes).toEqual(['meeting 2026-12-24T09:00:00 2026-12-24T10:00:00 2']);
    });
});
