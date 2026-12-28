import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { button, event, loaded, preparePage } from './helpers.js';

const theme = (name) => readFileSync(new URL(`../src/styles/creno-${name}.css`, import.meta.url), 'utf8');
const style = (locator, property) => locator.evaluate((element, name) => getComputedStyle(element)[name], property);

/** @param {string[]} styles the framework is reduced to the variables that it defines */
async function open(page, colorScheme, ...styles) {
    await preparePage(page);
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await loaded(page);
    for (const content of styles) {
        await page.addStyleTag({ content });
    }
}

const month = (page) => page.locator('.creno-month');
const variable = (page, name) => page.locator('.creno-calendar').evaluate((element, property) => getComputedStyle(element).getPropertyValue(property).trim(), name);

test.describe('variables on :root', () => {
    for (const [system, forced] of [['light', null], ['dark', null], ['light', 'dark'], ['dark', 'light']]) {
        test(`${system} system, data-theme="${forced ?? ''}"`, async ({ page }) => {
            await open(page, system);
            await page.evaluate((value) => {
                if (value !== null) {
                    document.documentElement.setAttribute('data-theme', value);
                }
                // The application often loads its styles before the ones of the calendar
                const style = document.createElement('style');
                style.textContent = ':root { --creno-accent: #0f766e; }';
                document.head.prepend(style);
            }, forced);

            expect(await variable(page, '--creno-accent')).toBe('#0f766e');
            expect(await variable(page, '--creno-surface')).toBe((forced ?? system) === 'dark' ? '#1a1a1d' : '#ffffff');
        });
    }
});

test.describe('Bootstrap', () => {
    const BOOTSTRAP = `
        :root { --bs-body-bg: #f0f0f0; --bs-body-color: #222222; --bs-border-radius-lg: 3px; --bs-border-radius: 2px; --bs-primary: #aa0000; }
        [data-bs-theme='dark'] { --bs-body-bg: #111111; --bs-body-color: #eeeeee; }
    `;

    test('uses its variables and its dark mode, not the one of the system', async ({ page }) => {
        await open(page, 'dark', theme('bootstrap'), BOOTSTRAP);

        expect(await style(month(page), 'backgroundColor')).toBe('rgb(240, 240, 240)');
        expect(await style(month(page), 'color')).toBe('rgb(34, 34, 34)');
        expect(await style(month(page), 'borderTopLeftRadius')).toBe('3px');
        expect(await style(button(page, 'Today'), 'borderTopLeftRadius')).toBe('2px');
        expect(await style(button(page, 'New'), 'backgroundColor')).toBe('rgb(170, 0, 0)');
        expect(await variable(page, '--creno-event-tint')).toBe('16%');

        await page.evaluate(() => document.documentElement.setAttribute('data-bs-theme', 'dark'));
        expect(await style(month(page), 'backgroundColor')).toBe('rgb(17, 17, 17)');
        expect(await variable(page, '--creno-event-tint')).toBe('30%');

        // Bootstrap can also change only a part of the page
        await page.evaluate(() => document.querySelector('main').setAttribute('data-bs-theme', 'light'));
        expect(await variable(page, '--creno-event-tint')).toBe('16%');
    });

    test('has fallback values, and a variable is easy to change', async ({ page }) => {
        await open(page, 'light', '.creno-calendar { --creno-radius: 0px; }', theme('bootstrap'));

        expect(await style(month(page), 'color')).toBe('rgb(33, 37, 41)');
        expect(await style(month(page), 'borderTopLeftRadius')).toBe('0px');
    });
});

test.describe('Tailwind', () => {
    const SURFACE = { light: 'rgb(255, 255, 255)', dark: 'rgb(24, 24, 27)' };

    test('uses the variables of its theme', async ({ page }) => {
        await open(page, 'light', theme('tailwind'), ':root { --color-white: #fefefe; --radius-xl: 5px; --color-indigo-600: #00aa00; }');

        expect(await style(month(page), 'backgroundColor')).toBe('rgb(254, 254, 254)');
        expect(await style(month(page), 'borderTopLeftRadius')).toBe('5px');
        expect(await style(button(page, 'New'), 'backgroundColor')).toBe('rgb(0, 170, 0)');
    });

    for (const [system, attribute, value, expected] of [
        ['light', 'class', '', 'light'],
        ['dark', 'class', '', 'dark'],
        ['light', 'class', 'dark', 'dark'],
        ['light', 'data-theme', 'dark', 'dark'],
        ['dark', 'class', 'light', 'light'],
        ['dark', 'data-theme', 'light', 'light'],
    ]) {
        test(`dark mode: ${system} system, ${attribute}="${value}"`, async ({ page }) => {
            await open(page, system, theme('tailwind'));
            await page.evaluate(([name, text]) => document.documentElement.setAttribute(name, text), [attribute, value]);

            expect(await style(month(page), 'backgroundColor')).toBe(SURFACE[expected]);
        });
    }
});

test('a move draws only the preview, whatever the number of events', async ({ page }) => {
    const events = Array.from({ length: 500 }, (_, index) => {
        const time = Date.UTC(2026, 11, 21 + (index % 7), 8 + (index % 11), (index % 4) * 15);
        const format = (value) => new Date(value).toISOString().slice(0, 19);

        return { id: `e${index}`, title: `Meeting ${index}`, start: format(time), end: format(time + 3_600_000), allDay: false, moveUrl: '/move/e' };
    });
    await preparePage(page);
    await page.route('**/events?*', (route) => route.fulfill({ json: { events } }));
    await page.goto('/');
    await button(page, 'Week').click();
    await expect(page.locator('.creno-time .creno-event')).toHaveCount(500);
    const box = await event(page, 'Meeting 0').first().boundingBox();
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.evaluate(() => {
        window.drawn = [];
        window.reasons = { pointermove: 0, scroll: 0 };
        for (const type of Object.keys(window.reasons)) {
            document.addEventListener(type, () => ++window.reasons[type], true);
        }
        new MutationObserver((records) => {
            for (const { addedNodes } of records) {
                window.drawn.push(...[...addedNodes].map((node) => node.className.includes('creno-event--preview')));
            }
        }).observe(document.querySelector('.creno-body'), { childList: true, subtree: true });
    });
    await page.mouse.move(box.x + 500, box.y + 200, { steps: 10 });
    const { drawn, reasons } = await page.evaluate(() => ({ drawn: window.drawn, reasons: window.reasons }));
    await page.keyboard.press('Escape');
    await page.mouse.up();

    expect(drawn.length).toBeGreaterThan(0);
    // Once for each move of the pointer, and each time something scrolls under it: more often on a busy computer
    expect(drawn.length).toBeLessThanOrEqual(reasons.pointermove + reasons.scroll);
    expect(reasons.pointermove).toBeLessThanOrEqual(11);
    expect(drawn.every(Boolean)).toBe(true);
});

test('stays under a sticky bar of the page', async ({ page }) => {
    await open(page, 'light', '#bar { position: sticky; top: 0; z-index: 1; height: 100px; background: white; } main { padding-bottom: 2000px; }');
    await button(page, 'Week').click();
    await expect(page.locator('.creno-time__top')).toBeVisible();

    const covered = await page.evaluate(() => {
        const bar = document.createElement('div');
        bar.id = 'bar';
        document.body.prepend(bar);
        // The hours and the top of the week have the highest layers of the calendar: they are scrolled under the bar
        const time = document.querySelector('.creno-time__top').getBoundingClientRect();
        window.scrollBy(0, time.top - 40);
        const top = document.querySelector('.creno-time__top').getBoundingClientRect();

        return { y: top.top, element: document.elementFromPoint(top.left + 10, top.top + 10).id };
    });

    expect(covered.y).toBeLessThan(90);
    expect(covered.element).toBe('bar');
});
