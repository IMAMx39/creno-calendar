import { expect } from '@playwright/test';

/**
 * Today is Thursday 24 December 2026, 10:15 in Paris. The timers still run.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<string[]>} periods asked to the server, from the opening of the page
 */
export async function preparePage(page) {
    const requests = [];
    await page.clock.setFixedTime(new Date('2026-12-24T09:15:00Z'));
    page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.pathname === '/events') {
            requests.push(['start', 'end'].map((name) => url.searchParams.get(name)?.replace('T00:00:00', '')).join(' '));
        }
    });
    page.on('pageerror', (error) => {
        throw error;
    });

    return requests;
}

export const title = (page) => page.locator('.creno-title');
export const event = (page, name) => page.locator('.creno-event:not(.creno-event--preview)', { hasText: name });
export const button = (page, name) => page.getByRole('button', { name, exact: true });

/** Until the events are there: each loading draws the days again. */
export async function loaded(page) {
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    await expect(event(page, 'Meeting')).toHaveCount(1);
}

/** Day of the month view, or column of the time grid. */
export const day = (page, number) => page.locator('.creno-day').filter({ has: page.locator('.creno-day__number', { hasText: new RegExp(`^${number}$`) }) }).first();

/**
 * Presses an element and moves the pointer, without releasing it.
 *
 * @param {import('@playwright/test').Locator} element
 * @param {{ x: number, y: number }} distance in pixels
 * @param {{ x?: number, y?: number }} [from] position inside the element
 */
export async function grab(element, distance, from = {}) {
    const { mouse } = element.page();
    await expect(element).toBeVisible();
    const box = await element.boundingBox();
    const start = { x: box.x + (from.x ?? box.width / 2), y: box.y + (from.y ?? box.height / 2) };
    await mouse.move(start.x, start.y);
    await mouse.down();
    await mouse.move(start.x + distance.x, start.y + distance.y, { steps: 6 });
}
