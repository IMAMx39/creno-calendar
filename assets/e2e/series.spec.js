import { expect, test } from '@playwright/test';
import { button, event, grab, preparePage } from './helpers.js';

const HOUR = 52;
/** Values sent to the server. */
let changes;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
    changes = [];
    page.on('request', (request) => {
        if (request.url().endsWith('/meetings/move')) {
            const { start, end, occurrence } = Object.fromEntries(new URLSearchParams(request.postData()));
            changes.push(`${start} ${end} ${occurrence}`);
        }
    });
    await page.goto('/meetings');
    await loaded(page);
});

const team = (page) => event(page, 'Team');
const dialog = (page) => page.getByRole('dialog', { name: 'Move a recurring event' });

async function loaded(page) {
    await expect(page.locator('.creno-loading')).toHaveCount(0);
    await expect(team(page)).toHaveCount(1);
}

async function goTo(page, name, title) {
    await button(page, name).click();
    await expect(page.locator('.creno-title')).toHaveText(title);
    await loaded(page);
}

test('the whole series changes time, on both sides of a clock change', async ({ page }) => {
    await grab(team(page), { x: 0, y: 2 * HOUR });
    await page.mouse.up();
    await expect(dialog(page)).toContainText(/Team.*11:00/);
    await button(page, 'The whole series').click();

    // The first meeting, in January
    await expect.poll(() => changes).toEqual(['2026-01-05T11:00:00 2026-01-05T12:00:00 undefined']);
    await expect(dialog(page)).toHaveCount(0);
    await expect(team(page)).toContainText(/11:00\sAM\s–\s12:00\sPM/);
    await goTo(page, 'Next', /28/);
    await expect(team(page)).toContainText(/11:00\sAM\s–\s12:00\sPM/);

    // Summer time
    await page.clock.setFixedTime(new Date('2026-07-01T09:15:00Z'));
    await page.reload();
    await loaded(page);
    await expect(page.locator('.creno-title')).toHaveText(/June 29/);
    await expect(team(page)).toContainText(/11:00\sAM\s–\s12:00\sPM/);
});

test('only one occurrence goes to another day', async ({ page }) => {
    const { width } = await page.locator('.creno-time__day').first().boundingBox();
    await grab(team(page), { x: 2 * width, y: 0 });
    await page.mouse.up();
    await expect(dialog(page)).toContainText('Only this event can go to another day.');
    await expect(button(page, 'The whole series')).toHaveCount(0);
    await button(page, 'This event only').click();

    await expect.poll(() => changes).toEqual(['2026-12-23T09:00:00 2026-12-23T10:00:00 2026-12-21']);
    await page.reload();
    await loaded(page);
    // It has become another event
    await expect(team(page).locator('.creno-icon')).toHaveCount(0);
    await goTo(page, 'Next', /28/);
    await expect(team(page).locator('.creno-icon')).toHaveCount(1);
    await expect(team(page)).toContainText(/9:00\s–\s10:00\sAM/);
});

test('Escape puts the event back, with the keyboard only', async ({ page }) => {
    await team(page).focus();
    await page.keyboard.down('Alt');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.up('Alt');
    await expect(button(page, 'This event only')).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(dialog(page)).toHaveCount(0);
    await expect(team(page)).toContainText(/9:00\s–\s10:00\sAM/);
    await expect(team(page)).toBeFocused();
    expect(changes).toEqual([]);
});

test('an event just after midnight is in the week that starts this day', async ({ page }) => {
    await expect(event(page, 'Night watch')).toContainText(/12:10\s–\s12:50\sAM/);
    await button(page, 'Previous').click();
    await expect(page.locator('.creno-title')).toHaveText(/14/);
    await loaded(page);
    await expect(event(page, 'Night watch')).toHaveCount(0);
});

test('the page of an occurrence knows its day', async ({ page }) => {
    await team(page).click();
    await expect(page.getByRole('heading')).toHaveText('Meeting of 2026-12-21');
});

test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 750 } });

    test('the question stays open after the release', async ({ page }) => {
        // Three days on a phone: the week starts with today
        await page.clock.setFixedTime(new Date('2026-12-21T09:15:00Z'));
        await page.reload();
        await loaded(page);
        const session = await page.context().newCDPSession(page);
        const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        const box = await team(page).boundingBox();
        const from = { x: box.x + 30, y: box.y + 15 };
        await touch('touchStart', [from]);
        await expect(page.locator('.creno-event--preview')).toBeVisible();
        for (let i = 1; i <= 8; ++i) {
            await touch('touchMove', [{ x: from.x, y: from.y + (HOUR * i) / 8 }]);
            await page.waitForTimeout(16);
        }
        await touch('touchEnd', []);
        await expect(dialog(page)).toBeVisible();
        await page.waitForTimeout(400);
        const widths = await dialog(page).getByRole('button').evaluateAll((buttons) => buttons.map(({ offsetWidth }) => offsetWidth));
        expect(new Set(widths).size).toBe(1);
        await button(page, 'This event only').tap();

        await expect.poll(() => changes).toEqual(['2026-12-21T10:00:00 2026-12-21T11:00:00 2026-12-21']);
    });
});
