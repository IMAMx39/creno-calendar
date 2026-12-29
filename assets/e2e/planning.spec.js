import { expect, test } from '@playwright/test';
import { button, event, loaded, preparePage } from './helpers.js';

test.beforeEach(async ({ page }) => {
    await preparePage(page);
});

async function open(page, query = '') {
    await page.goto(`/staff${query}`);
    await loaded(page);
}

const row = (page, name) => page.getByRole('group', { name, exact: true });
const scroller = (page) => page.locator('.creno-scroller--planning');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('each person has a row, and the events are under their days', async ({ page }) => {
    await open(page);
    await expect(page.locator('.creno-planning__row')).toHaveCount(6);
    await expect(row(page, 'Awa Diallo')).toContainText('Forklift driver');
    await expect(row(page, 'Unassigned').locator('.creno-event')).toHaveText([/Forklift driver needed/]);
    await expect(row(page, 'Other resources').locator('.creno-event')).toHaveText([/Old mission/]);

    const heads = await page.locator('.creno-head').evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
    /** First and last days covered by an event, from 0. */
    const days = async (name) => {
        const { x, width } = await event(page, name).boundingBox();
        const at = (position) => heads.findIndex(({ left, right }) => position >= left && position < right);

        return [at(x + 2), at(x + width - 2)];
    };
    expect(await days('Meeting')).toEqual([0, 3]);
    expect(await days('Night shift')).toEqual([1, 1]);
    expect(await days('Holiday')).toEqual([3, 6]);
    expect(await days('Forklift driver needed')).toEqual([3, 3]);
    expect((await event(page, 'Loading').boundingBox()).y).toBeGreaterThan((await event(page, 'Inventory').boundingBox()).y);
});

test('with a hundred people, the names, the days and the events to assign stay visible', async ({ page }) => {
    await open(page, '?count=100');
    await expect(page.locator('.creno-planning__row')).toHaveCount(102);
    const frame = await scroller(page).boundingBox();
    const top = await page.locator('.creno-planning__top').boundingBox();
    await scroller(page).evaluate((element) => element.scrollTo(0, 2500));

    expect(await scroller(page).evaluate((element) => element.scrollTop)).toBe(2500);
    expect((await page.locator('.creno-planning__top').boundingBox()).y).toBe(top.y);
    await expect(event(page, 'Forklift driver needed')).toBeInViewport();
    expect(top.y - frame.y).toBeLessThan(3);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    // The same people stay on the screen from one week to the next
    await button(page, 'Next').click();
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    expect(await scroller(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(1000);
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 750 } });

    test('the names stay visible, and today is shown first', async ({ page }) => {
        await open(page);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        const frame = await scroller(page).boundingBox();
        const name = row(page, 'Awa Diallo').locator('.creno-planning__side');
        const side = await name.boundingBox();
        expect(side.x - frame.x).toBeLessThan(3);

        // Thursday, just after the names
        const today = await page.locator('.creno-head.creno-day--today').boundingBox();
        expect(Math.abs(today.x - side.x - side.width)).toBeLessThan(2);

        // Her mission started on Monday: its name follows
        const mission = await event(page, 'Meeting').locator('.creno-event__title').boundingBox();
        expect(mission.x).toBeGreaterThanOrEqual(side.x + side.width);

        await scroller(page).evaluate((element) => element.scrollTo(0, 0));
        expect((await name.boundingBox()).x).toBe(side.x);
    });

    test('in Arabic too, from right to left', async ({ page }) => {
        await open(page);
        await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
        await button(page, 'Next').click();
        await button(page, 'Today').click();
        await loaded(page);
        const side = await row(page, 'Awa Diallo').locator('.creno-planning__side').boundingBox();
        const today = await page.locator('.creno-head.creno-day--today').boundingBox();
        expect(Math.abs(side.x - today.x - today.width)).toBeLessThan(2);
    });
});
