import { expect, test } from '@playwright/test';
import { button, event, grab, loaded, preparePage } from './helpers.js';

/** Encre: a line at the top of the calendar, no frame. */
const isEncre = (page) => page.evaluate(() => {
    const element = document.querySelector('.creno-title');

    return element !== null && getComputedStyle(element).fontWeight === '300';
});
const links = (page) => page.locator('link[href*="creno-encre"]');
/** What a strict Content-Security-Policy has refused. */
let refused;

test.beforeEach(async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'theme', value: 'encre', url: baseURL }]);
    refused = [];
    await page.exposeFunction('refuse', (violation) => refused.push(violation));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', ({ sourceFile, blockedURI, violatedDirective }) => window.refuse(`${violatedDirective} ${blockedURI} ${sourceFile}`)));
    await preparePage(page);
});

test('the theme of the configuration needs no import, and accepts a strict policy', async ({ page }) => {
    await page.goto('/');
    await loaded(page);
    expect(await isEncre(page)).toBe(true);
    await button(page, 'Week').click();
    await loaded(page);
    await grab(event(page, 'Meeting'), { x: 0, y: 60 });
    await expect(page.locator('.creno-event--preview')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.up();

    // Turbo writes the style of its progress bar itself
    expect(refused.filter((violation) => !violation.includes('turbo'))).toEqual([]);
});

test('Turbo keeps the theme, without showing the default look first', async ({ page }) => {
    await page.goto('/other');
    await page.evaluate(() => {
        window.looks = [];
        const look = () => {
            const element = document.querySelector('.creno-title');
            if (element !== null) {
                window.looks.push(getComputedStyle(element).fontWeight);
            }
            requestAnimationFrame(look);
        };
        look();
    });
    await page.locator('#nav-planning').click();
    await loaded(page);
    expect(await isEncre(page)).toBe(true);
    expect([...new Set(await page.evaluate(() => window.looks))]).toEqual(['300']);

    await page.locator('#nav-other').click();
    await expect(page).toHaveURL(/other$/);
    await page.goBack();
    await loaded(page);
    expect(await isEncre(page)).toBe(true);
    await expect(links(page)).toHaveCount(1);
    expect([...new Set(await page.evaluate(() => window.looks))]).toEqual(['300']);
});

test('the first hour stays at the top when the theme is loaded after the calendar', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'theme', value: 'trame', url: baseURL }]);
    const top = () => page.evaluate(() => document.querySelector('.creno-scroller').scrollTop);
    await page.goto('/meetings');
    await expect(page.locator('.creno-event').first()).toBeVisible();
    const expected = await top();
    expect(expected).toBeGreaterThan(0);

    await page.goto('/other');
    // Without its cache, the browser loads the style sheet again
    await page.route(/creno-trame/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.continue();
    });
    await page.evaluate(() => window.Turbo.visit('/meetings'));
    await expect(page.locator('.creno-event').first()).toBeVisible();
    await expect.poll(top).toBe(expected);
});

test('a Live Component keeps the theme', async ({ page }) => {
    await page.goto('/live');
    await loaded(page);
    expect(await isEncre(page)).toBe(true);
    const count = page.getByRole('button', { name: /^Count:/ });
    const before = await count.textContent();
    await count.click();
    await expect(count).not.toHaveText(before);
    expect(await isEncre(page)).toBe(true);
    await expect(links(page)).toHaveCount(1);
});
