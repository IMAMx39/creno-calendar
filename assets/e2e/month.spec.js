import { expect, test } from '@playwright/test';
import { button, day, preparePage, title } from './helpers.js';

const dialog = (page) => page.locator('.creno-dialog--day');
const more = (page) => page.locator('.creno-more').first();
const EVENTS = Array.from({ length: 12 }, (_, index) => ({
    id: `e${index}`,
    title: `Task ${index}`,
    start: `2026-12-24T${String(index + 8).padStart(2, '0')}:00:00`,
    end: `2026-12-24T${String(index + 9).padStart(2, '0')}:00:00`,
    allDay: false,
    url: '/other',
}));

async function open(page, url = '/') {
    await preparePage(page);
    await page.route('**/events?*', (route) => route.fulfill({ json: { events: EVENTS } }));
    await page.goto(url);
    await expect(more(page)).toBeVisible();
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    await expect(page.locator('.creno-calendar')).toHaveCSS('position', 'relative');
}

const isOnScreen = (locator) => locator.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();

    return left >= 0 && top >= 0 && right <= document.documentElement.clientWidth && bottom <= document.documentElement.clientHeight;
});

test('all the events of a day, over this day, without leaving the month', async ({ page }) => {
    await open(page);
    await more(page).click();
    await expect(dialog(page).locator('.creno-event')).toHaveCount(12);
    await expect(title(page)).toHaveText('December 2026');
    expect(await isOnScreen(dialog(page))).toBe(true);
    const [box, cell] = [await dialog(page).boundingBox(), await day(page, 24).boundingBox()];
    expect(Math.abs(box.x + box.width / 2 - cell.x - cell.width / 2)).toBeLessThan(2);

    // The window follows its day when the page scrolls, without going out of the screen
    await page.setViewportSize({ width: 700, height: 420 });
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect.poll(() => isOnScreen(dialog(page))).toBe(true);
    await dialog(page).getByText('Task 11').scrollIntoViewIfNeeded();
    await expect(dialog(page).getByText('Task 11')).toBeInViewport();
});

test('Escape and the cross give the focus back, even when the events were loaded again', async ({ page }) => {
    await open(page);
    await more(page).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page).locator('.creno-dialog__title')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();

    await page.keyboard.press('Enter');
    const response = page.waitForResponse('**/events?*');
    await page.evaluate(() => window.dispatchEvent(new Event('creno:refresh')));
    await response;
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    await expect(dialog(page).locator('.creno-event')).toHaveCount(12);
    await button(page, 'Close').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
});

test('a click beside the window only closes it', async ({ page }) => {
    await open(page, '/?frame=booking');
    await more(page).click();
    await expect(dialog(page)).toBeVisible();
    const cell = await day(page, 8).boundingBox();
    await page.mouse.click(cell.x + 40, cell.y + 50);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByLabel('Title')).toHaveCount(0);
    await expect(title(page)).toHaveText('December 2026');
});

test('an event opens its page', async ({ page }) => {
    await open(page);
    await more(page).click();
    await dialog(page).getByText('Task 7').click();
    await expect(page).toHaveURL(/\/other$/);

    await page.goBack();
    await expect(more(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
});

test('an event opens in the dialog of the application', async ({ page }) => {
    await preparePage(page);
    await page.goto('/?frame=booking');
    for (const name of ['One', 'Two', 'Three', 'Four']) {
        await button(page, 'New').click();
        await page.getByLabel('Title').fill(name);
        await page.keyboard.press('Enter');
        await expect(page.locator('dialog[open]')).toHaveCount(0);
    }
    await more(page).click();
    await dialog(page).locator('.creno-event', { hasText: 'Four' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toContainText('Four');
});

test('keeps its look when the application has styles for its dialogs', async ({ page }) => {
    await open(page);
    await page.addStyleTag({ content: 'dialog:not(.other) { width: 900px; margin: auto; padding: 0; border: 0; background: red; } dialog:not(.other)::backdrop { background: red; }' });
    await more(page).click();
    await expect(dialog(page)).toHaveCSS('padding', '12px');
    await expect(dialog(page)).toHaveCSS('width', '320px');
    await expect(dialog(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await dialog(page).evaluate((element) => getComputedStyle(element, '::backdrop').backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

test('leads to the day view', async ({ page }) => {
    await open(page);
    await more(page).click();
    await button(page, 'Show the day').click();
    await expect(title(page)).toHaveText('Thursday, December 24, 2026');
    await expect(title(page)).toBeFocused();
});

test.describe('phone', () => {
    test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

    test('at the bottom of the screen, on its whole width', async ({ page }) => {
        await open(page);
        await more(page).tap();
        await expect(dialog(page).locator('.creno-event')).toHaveCount(12);
        const box = await dialog(page).boundingBox();
        expect([box.x, box.width, Math.round(box.y + box.height)]).toEqual([0, 390, 700]);
        expect(box.y).toBeGreaterThan(100);
        expect((await button(page, 'Close').boundingBox()).x).toBeGreaterThan(300);

        await page.touchscreen.tap(200, 40);
        await expect(dialog(page)).toHaveCount(0);
        await expect(title(page)).toHaveText('December 2026');
    });
});
