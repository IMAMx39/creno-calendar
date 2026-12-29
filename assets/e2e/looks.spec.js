import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { button, event, preparePage } from './helpers.js';

/** Surface of each theme, light then dark. */
const THEMES = {
    trame: ['rgb(255, 255, 255)', 'rgb(31, 31, 31)'],
    brise: ['rgb(255, 255, 255)', 'rgb(20, 32, 42)'],
    encre: ['rgb(255, 255, 255)', 'rgb(17, 17, 17)'],
    mosaique: ['rgb(255, 255, 255)', 'rgb(38, 33, 52)'],
};
const VIEWS = ['Month', 'Week', 'Day', 'List'];
/** With the colors that are the hardest to read. */
const COLORS = ['#4f46e5', '#b45309', '#ffff00', '#000000', '#ffffff', '#0f766e'];
const EVENTS = [
    { title: 'Fair', start: '2026-12-22', end: '2026-12-25', allDay: true },
    { title: 'Night', start: '2026-12-24T22:00:00', end: '2026-12-25T02:00:00' },
    ...COLORS.map((color, index) => ({ title: `Task ${index}`, start: `2026-12-${21 + index}T09:00:00`, end: `2026-12-${21 + index}T10:30:00`, description: 'Room 2', color })),
    ...COLORS.map((color, index) => ({ title: `Day ${index}`, start: `2026-12-${14 + index}`, end: `2026-12-${15 + index}`, allDay: true, color })),
    ...COLORS.map((color, index) => ({ title: `Today ${index}`, start: `2026-12-24T${11 + index}:00:00`, end: `2026-12-24T${12 + index}:00:00`, color })),
].map((data, index) => ({ allDay: false, moveUrl: '/move/e', ...data, id: `e${index}` }));

const style = (locator, property) => locator.evaluate((element, name) => getComputedStyle(element)[name], property);

async function open(page, name, { colorScheme = 'light', width = 1200 } = {}) {
    await page.setViewportSize({ width, height: 900 });
    await preparePage(page);
    await page.emulateMedia({ colorScheme });
    await page.route('**/events?*', (route) => route.fulfill({ json: { events: EVENTS } }));
    await page.goto('/');
    await expect(event(page, 'Fair').first()).toBeVisible();
    // JavaScript loads creno.css: it may come after the calendar
    await expect(page.locator('.creno-calendar')).toHaveCSS('position', 'relative');
    await page.evaluate((content) => {
        const element = document.createElement('style');
        element.id = 'theme';
        element.textContent = content;
        document.head.append(element);
        // The page offers only three views
        const root = document.querySelector('.creno-calendar');
        const attribute = 'data-imamx95--creno-calendar--calendar-options-value';
        root.setAttribute(attribute, JSON.stringify({ ...JSON.parse(root.getAttribute(attribute)), views: ['month', 'week', 'day', 'list'] }));
    }, readFileSync(new URL(`../src/styles/creno-${name}.css`, import.meta.url), 'utf8'));
    await expect(button(page, 'List')).toBeVisible();
}

async function show(page, view) {
    await button(page, view).click();
    await expect(button(page, view)).toHaveAttribute('aria-pressed', 'true');
    await expect(event(page, 'Task 3').first()).toBeVisible();
    await page.mouse.move(0, 0);
}

/** The window with all the events of a day, over the month. */
async function showDay(page) {
    await show(page, 'Month');
    await page.locator('.creno-more').first().click();
    await expect(page.locator('.creno-dialog--day .creno-event').first()).toBeVisible();
    await page.mouse.move(0, 0);
}

for (const [name, surfaces] of Object.entries(THEMES)) {
    test.describe(name, () => {
        test('follows the dark mode, and a variable is easy to change', async ({ page }) => {
            await open(page, name);
            for (const [system, forced, dark] of [['light', '', 0], ['dark', '', 1], ['light', 'dark', 1], ['dark', 'light', 0]]) {
                await page.emulateMedia({ colorScheme: system });
                await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), forced);
                const surface = await page.locator('.creno-calendar').evaluate((element) => {
                    const probe = element.appendChild(document.createElement('i'));
                    probe.style.background = 'var(--creno-surface)';
                    const value = getComputedStyle(probe).backgroundColor;
                    probe.remove();

                    return value;
                });
                expect(surface).toBe(surfaces[dark]);
            }

            await page.evaluate(() => {
                const element = document.createElement('style');
                element.textContent = '.creno-calendar { --creno-accent: #aa0000; }';
                document.head.prepend(element);
            });
            expect(await style(button(page, 'New'), 'backgroundColor')).toBe('rgb(170, 0, 0)');
        });

        test('does not depend on the order of the style sheets', async ({ page }) => {
            await open(page, name);
            for (const width of [1200, 390]) {
                await page.setViewportSize({ width, height: 900 });
                for (const view of VIEWS) {
                    await show(page, view);
                    expect(await page.evaluate(compareOrders), `${view}, ${width}px`).toEqual([]);
                }
                await showDay(page);
                expect(await page.evaluate(compareOrders), `window of a day, ${width}px`).toEqual([]);
                await page.keyboard.press('Escape');
            }
        });

        for (const colorScheme of ['light', 'dark']) {
            test(`has readable texts, ${colorScheme}`, async ({ page }) => {
                await open(page, name, { colorScheme });
                for (const view of VIEWS) {
                    await show(page, view);
                    const { count, bad } = await page.evaluate(readContrasts);
                    expect(count).toBeGreaterThan(20);
                    expect(bad, view).toEqual([]);
                }
                await showDay(page);
                expect((await page.evaluate(readContrasts)).bad, 'window of a day').toEqual([]);
            });
        }

        test('fits a small calendar', async ({ page }) => {
            await open(page, name, { width: 390 });
            for (const view of VIEWS) {
                await show(page, view);
                const { overflow, lines } = await page.evaluate(() => ({
                    overflow: document.documentElement.scrollWidth - innerWidth,
                    lines: new Set([...document.querySelectorAll('.creno-toolbar button')].map((element) => {
                        const box = element.getBoundingClientRect();

                        return Math.round((box.top + box.height / 2) / 12);
                    })).size,
                }));
                expect(overflow, view).toBeLessThanOrEqual(0);
                expect(lines, view).toBe(2);
            }
            // Bars without text
            await show(page, 'Month');
            expect(await style(event(page, 'Task 1'), 'backgroundColor')).toBe('rgb(180, 83, 9)');
            expect(await style(event(page, 'Task 1'), 'color')).toBe('rgba(0, 0, 0, 0)');
        });
    });
}

test('mosaique: an event dropped between two tiles goes to a day', async ({ page }) => {
    await open(page, 'mosaique');
    const moves = [];
    await page.route('**/move/e', (route) => {
        moves.push(route.request().postData());

        return route.fulfill({ json: {} });
    });
    await show(page, 'Week');
    const box = await event(page, 'Task 1').boundingBox();
    const wednesday = await page.locator('.creno-time__day').nth(2).boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(wednesday.x + 30, box.y + 10, { steps: 6 });
    // The 6 pixels between Wednesday and Thursday
    await page.mouse.move(wednesday.x + wednesday.width + 3, box.y + 10, { steps: 6 });
    await expect(page.locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => moves.length).toBe(1);
    expect(moves[0]).toMatch(/2026-12-2[34]/);
});

/** Styles that change when the theme is loaded before creno.css. */
function compareOrders() {
    const theme = document.getElementById('theme');
    const read = () => [...document.querySelectorAll('.creno-calendar, .creno-calendar *')].map((element) => {
        const computed = getComputedStyle(element);

        return [element.className, [...computed].filter((property) => !property.startsWith('--')).map((property) => `${property}: ${computed.getPropertyValue(property)}`)];
    });
    document.head.append(theme);
    const after = read();
    document.head.prepend(theme);
    const before = read();
    document.head.append(theme);
    const changes = after.flatMap(([element, properties], index) => properties.filter((property, position) => property !== before[index][1][position]).map((property) => `${element} ${property}`));

    return [...new Set(changes)].slice(0, 20);
}

/** Texts under 4.5:1. An event of a row lies on the cell of its day, which is not its parent. */
function readContrasts() {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const paint = (colors) => {
        for (const color of ['white', ...colors]) {
            canvas.fillStyle = color;
            canvas.fillRect(0, 0, 1, 1);
        }

        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb) => {
        const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));

        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const root = document.querySelector('.creno-calendar');
    // The page of the tests has no dark mode
    root.style.background = 'var(--creno-surface)';
    root.style.color = 'var(--creno-text)';
    const bad = [];
    let count = 0;
    for (const element of root.querySelectorAll('*')) {
        if (element.closest('.creno-sr-only') || !element.offsetParent || ![...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) {
            continue;
        }
        const layers = [];
        for (let layer = element; layer; layer = layer.parentElement) {
            layers.unshift(getComputedStyle(layer).backgroundColor);
            if (layer.matches(':is(.creno-week, .creno-allday__days) > :is(.creno-event, .creno-more)')) {
                const cell = layer.parentElement.children[Number(getComputedStyle(layer).gridColumnStart) - 1];
                layers.unshift(getComputedStyle(cell).backgroundColor);
            }
        }
        const [high, low] = [paint(layers), paint([...layers, getComputedStyle(element).color])].map(luminance).sort((a, b) => b - a);
        const contrast = (high + 0.05) / (low + 0.05);
        ++count;
        if (contrast < 4.5) {
            bad.push(`${element.className} "${element.textContent.slice(0, 20)}": ${contrast.toFixed(2)}`);
        }
    }

    return { count, bad };
}
