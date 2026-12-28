import { expect, test } from '@playwright/test';
import { button, event, preparePage } from './helpers.js';

async function openList(page) {
    await preparePage(page);
    await page.goto('/?list&frame=booking');
    await expect(event(page, 'Meeting')).toBeVisible();
    await expect(page.locator('.creno-loading')).toHaveCount(0);
}

for (const [name, viewport] of [['screen', { width: 1280, height: 800 }], ['phone', { width: 375, height: 700 }]]) {
    test.describe(name, () => {
        test.use({ viewport });

        test('shows the events of the month, readable without scrolling sideways', async ({ page }) => {
            await openList(page);

            await expect(page.locator('.creno-list__day')).toHaveCount(3); // 22, 23 and 24 December
            await expect(event(page, 'Meeting')).toContainText(/9:00\s–\s10:00\sAM/);
            const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
            expect(scroll).toBeLessThanOrEqual(client);
            expect((await event(page, 'Meeting').boundingBox()).height).toBeGreaterThanOrEqual(40);
        });
    });
}

test('starts with today, and keeps its place when the events are loaded again', async ({ page }) => {
    await page.route('**/events?*', async (route) => {
        const events = Array.from({ length: 31 }, (_, index) => {
            const day = `2026-12-${String(index + 1).padStart(2, '0')}`;

            return { id: day, title: index === 0 ? 'Meeting' : `Day ${index + 1}`, start: `${day}T09:00:00`, end: `${day}T10:00:00`, allDay: false };
        });
        await route.fulfill({ json: { events } });
    });
    await openList(page);
    const list = page.locator('.creno-list');
    const top = () => list.evaluate((element) => element.scrollTop);
    await expect(page.locator('.creno-list__day.creno-day--today')).toBeInViewport();
    expect(await top()).toBeGreaterThan(500);

    await list.evaluate((element) => { element.scrollTop = 200; });
    const response = page.waitForResponse('**/events?*');
    await page.evaluate(() => window.dispatchEvent(new Event('creno:refresh')));
    await response;
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    expect(await top()).toBe(200);
});

test('an event is created from the list and appears in it', async ({ page }) => {
    await openList(page);
    await button(page, 'New').click();
    await page.getByLabel('Title').fill('Haircut');
    await page.keyboard.press('Enter');

    await expect(event(page, 'Haircut')).toContainText(/11:00\sAM\s–\s12:00\sPM/);
});
