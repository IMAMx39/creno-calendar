import { expect, test } from '@playwright/test';
import { button, event, loaded, preparePage } from './helpers.js';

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

const status = (page) => page.getByRole('status');

/** Goes to an element with Tab, like a user. */
async function tabTo(page, locator) {
    for (let i = 0; i < 60; ++i) {
        await page.keyboard.press('Tab');
        if (await locator.evaluate((element) => element === document.activeElement)) {
            return;
        }
    }
    throw new Error('Not reached with Tab');
}

async function step(page, ...keys) {
    await page.keyboard.down('Alt');
    for (const key of keys) {
        await page.keyboard.press(key);
    }
    await page.keyboard.up('Alt');
}

test('the whole journey without a mouse', async ({ page }) => {
    await page.goto('/?frame=booking');
    await loaded(page);
    await tabTo(page, button(page, 'Week'));
    await page.keyboard.press('Enter');
    await loaded(page);

    // Create
    await tabTo(page, button(page, 'New'));
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Title')).toBeFocused();
    await page.keyboard.type('Haircut');
    await page.keyboard.press('Enter');
    const haircut = event(page, 'Haircut');
    await expect(haircut).toContainText(/11:00\sAM\s–\s12:00\sPM/);
    await expect(page.locator('dialog')).toBeHidden();

    // Move, then make it longer
    await tabTo(page, haircut);
    await step(page, 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'Shift+ArrowDown');
    await expect.poll(() => changes).toEqual(['booking-0 2026-12-23T10:30:00 2026-12-23T11:45:00']);
    await expect(status(page)).toHaveText(/^Saved: Haircut, Wednesday, December 23, 2026.* 10:30\s–\s11:45\sAM$/);
    await loaded(page);
    await expect(haircut).toBeFocused();

    // Open and close
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog h2')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toBeHidden();
    await expect(haircut).toBeFocused();
});

test('a refusal puts the event back and keeps the focus', async ({ page }) => {
    await page.goto('/');
    await loaded(page);
    const meeting = event(page, 'Meeting');
    await meeting.focus();
    await step(page, 'ArrowRight');

    await expect(page.getByRole('alert')).toContainText('This room is already taken.');
    await expect(meeting).toHaveCSS('grid-column-start', '4');
    await expect(meeting).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
});

test('the hours follow the event', async ({ page }) => {
    await page.goto('/');
    await loaded(page);
    await button(page, 'Week').click();
    await loaded(page);
    await event(page, 'Meeting').focus();
    await page.keyboard.down('Alt');
    for (let i = 0; i < 36; ++i) {
        await page.keyboard.press('ArrowUp');
    }
    const preview = page.locator('.creno-event--preview');
    await expect(preview).toContainText(/12:00\s–\s1:00\sAM/);
    const top = await page.locator('.creno-time__top').boundingBox();
    expect((await preview.boundingBox()).y).toBeGreaterThanOrEqual(top.y + top.height - 1);
    await page.keyboard.press('Escape');
    await page.keyboard.up('Alt');

    await expect(status(page)).toHaveText('Move canceled');
    expect(changes).toEqual([]);
});

test('nothing moves by itself when the user prefers it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/events?*', () => {}); // still loading
    await page.goto('/');
    await expect(page.locator('.creno-loading')).toBeVisible();

    const moving = await page.evaluate(() => document.getAnimations({ subtree: true }).map(({ animationName }) => animationName).filter((name) => name !== 'creno-appear'));
    expect(moving).toEqual([]);
});
