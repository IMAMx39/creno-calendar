import { expect, test } from '@playwright/test';
import { button, day, event, loaded, preparePage } from './helpers.js';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 1000, height: 700 } });

const HOUR = 52;
let changes;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
    changes = [];
    page.on('request', (request) => {
        if (request.url().includes('/move/')) {
            const data = new URLSearchParams(request.postData());
            changes.push(`${data.get('start')} ${data.get('end')}`);
        }
    });
    await page.goto('/?frame=booking');
    await loaded(page);
});

/** A real finger for the browser, which can scroll: page.touchscreen only taps. */
async function finger(page) {
    const session = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    let last;

    return {
        press: (x, y) => send('touchStart', [last = { x, y }]),
        async move(x, y) {
            const from = last;
            for (let i = 1; i <= 8; ++i) {
                await send('touchMove', [last = { x: from.x + ((x - from.x) * i) / 8, y: from.y + ((y - from.y) * i) / 8 }]);
                await page.waitForTimeout(16);
            }
        },
        release: () => send('touchEnd', []),
    };
}

async function openWeek(page) {
    await button(page, 'Week').tap();
    await loaded(page);
}

const preview = (page) => page.locator('.creno-event--preview');
const scrollTop = (page) => page.locator('.creno-scroller').evaluate((element) => element.scrollTop);
const center = async (locator) => {
    const box = await locator.boundingBox();

    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

test('a long press moves an event, without scrolling', async ({ page }) => {
    await openWeek(page);
    const before = await scrollTop(page);
    const { x, y } = await center(event(page, 'Meeting'));
    const touch = await finger(page);
    await touch.press(x, y - 10);
    await expect(preview(page)).toBeVisible();
    await touch.move(x, y - 10 + 2 * HOUR);
    await expect(preview(page)).toContainText(/11:00\sAM\s–\s12:00\sPM/);
    await touch.release();

    await expect.poll(() => changes).toEqual(['2026-12-24T11:00:00 2026-12-24T12:00:00']);
    expect(await scrollTop(page)).toBe(before);
    await expect(page.locator('dialog')).toBeHidden(); // no click
});

test('a swipe scrolls, even on an event', async ({ page }) => {
    await openWeek(page);
    const before = await scrollTop(page);
    const { x, y } = await center(event(page, 'Meeting'));
    const touch = await finger(page);
    await touch.press(x, y);
    await touch.move(x, y - 60);
    await page.waitForTimeout(600);
    await touch.move(x, y - 120);

    await expect(preview(page)).toHaveCount(0);
    await touch.release();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(before + 60);
    expect(changes).toEqual([]);
});

test('the bottom of an event changes its duration', async ({ page }) => {
    await openWeek(page);
    const { x, box } = await center(event(page, 'Meeting'));
    const touch = await finger(page);
    await touch.press(x, box.y + box.height - 14);
    await expect(preview(page)).toBeVisible();
    await touch.move(x, box.y + box.height - 14 + HOUR);
    await touch.release();

    await expect.poll(() => changes).toEqual(['2026-12-24T09:00:00 2026-12-24T11:00:00']);
});

test('a long press on an empty day creates, a tap does not', async ({ page }) => {
    const { x, box } = await center(day(page, 9));
    const y = box.y + box.height - 12;
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(300);
    await expect(page.locator('dialog')).toBeHidden();
    const touch = await finger(page);
    await touch.press(x, y);
    await expect(preview(page)).toBeVisible();
    await touch.release();

    await expect(page.locator('dialog')).toBeVisible();
    await expect(page.locator('#slot')).toHaveText('2026-12-09 00:00 2026-12-10 00:00 all day');
});

test('a tap opens an event', async ({ page }) => {
    await event(page, 'Meeting').tap();

    await expect(page.locator('h1')).toHaveText('Other page');
});
