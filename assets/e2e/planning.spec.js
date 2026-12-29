import { expect, test } from '@playwright/test';
import { button, event, grab, loaded, preparePage } from './helpers.js';

/** Dates and people sent to the server. */
let changes;

test.beforeEach(async ({ page }) => {
    await preparePage(page);
    changes = [];
    page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith('/staff/move/')) {
            const data = new URLSearchParams(request.postData());
            changes.push(`${pathname.slice(12)} ${data.get('start')} ${data.get('end')} ${data.get('resource')}`);
        }
    });
});

async function open(page, query = '') {
    await page.goto(`/staff${query}`);
    await loaded(page);
}

const row = (page, name) => page.getByRole('group', { name, exact: true });
const scroller = (page) => page.locator('.creno-scroller--planning');
/** Distance from the middle of an event to a day (from 0) of a person. */
async function distance(page, name, person, day) {
    const box = await event(page, name).boundingBox();
    const target = await row(page, person).locator('.creno-planning__day').nth(day).boundingBox();

    return { x: target.x + target.width / 2 - box.x - box.width / 2, y: target.y + target.height / 2 - box.y - box.height / 2 };
}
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

test('a mission goes to another person and another day, without moving the others', async ({ page }) => {
    await open(page);
    const before = await page.locator('.creno-planning__row').evaluateAll((rows) => rows.map((element) => element.offsetHeight));
    await grab(event(page, 'Night shift'), await distance(page, 'Night shift', 'Awa Diallo', 5));
    const preview = page.locator('.creno-event--preview');
    await expect(row(page, 'Awa Diallo').locator('.creno-event--preview')).toHaveCount(1);
    await expect(preview).toContainText('9:00 PM');
    expect(await page.locator('.creno-planning__row').evaluateAll((rows) => rows.map((element) => element.offsetHeight))).toEqual(before);
    await page.mouse.up();

    await expect.poll(() => changes).toEqual(['night 2026-12-26T21:00:00 2026-12-27T05:00:00 1']);
    await expect(page.locator('.creno-event--saving')).toHaveCount(0);
    await page.reload();
    await loaded(page);
    await expect(row(page, 'Awa Diallo').locator('.creno-event')).toHaveText([/Meeting/, /Night shift/]);
});

test('an event to assign goes to a person', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Forklift driver needed'), await distance(page, 'Forklift driver needed', 'Bruno Martin', 3));
    await page.mouse.up();

    await expect.poll(() => changes).toEqual(['open 2026-12-24T08:00:00 2026-12-24T16:00:00 2']);
    await expect(row(page, 'Unassigned').locator('.creno-event')).toHaveCount(0);
    await expect(row(page, 'Bruno Martin').locator('.creno-event')).toHaveCount(3);
});

test('a refused person puts the mission back', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Inventory'), await distance(page, 'Inventory', 'David Moreau', 1));
    await page.mouse.up();

    await expect(page.getByRole('alert')).toContainText('David Moreau is on holiday.');
    await expect(row(page, 'Bruno Martin').locator('.creno-event')).toHaveText([/Inventory/, /Loading/]);
});

test('Escape cancels', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Inventory'), { x: 0, y: 200 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.creno-event--preview')).toHaveCount(0);
    expect(changes).toEqual([]);
});

test('a mission goes back to the ones to assign, then to someone else', async ({ page }) => {
    await open(page);
    await grab(event(page, 'Inventory'), await distance(page, 'Inventory', 'Unassigned', 4));
    await expect(row(page, 'Unassigned').locator('.creno-event--preview')).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => changes).toEqual(['morning 2026-12-25T08:00:00 2026-12-25T12:00:00 null']);
    await expect(page.locator('.creno-event--saving')).toHaveCount(0);

    await page.reload();
    await loaded(page);
    await expect(row(page, 'Unassigned').locator('.creno-event')).toHaveCount(2);
    await expect(row(page, 'Bruno Martin').locator('.creno-event')).toHaveText([/Loading/]);

    await grab(event(page, 'Inventory'), await distance(page, 'Inventory', 'Chloé Petit', 4));
    await page.mouse.up();
    await expect(row(page, 'Chloé Petit').locator('.creno-event')).toHaveText([/Night shift/, /Inventory/]);
    expect(changes).toHaveLength(2);
});

test('with many missions to assign, their row scrolls and still shows where the mission goes', async ({ page }) => {
    await open(page, '?open=12');
    const days = row(page, 'Unassigned').locator('.creno-planning__days');
    const frame = await days.boundingBox();
    // The people keep most of the height
    expect(frame.height).toBeLessThan((await scroller(page).boundingBox()).height / 2);
    await days.evaluate((element) => element.scrollTo(0, 300));

    await grab(event(page, 'Meeting'), { x: 0, y: frame.y + frame.height / 2 - (await event(page, 'Meeting').boundingBox()).y });
    const preview = await page.locator('.creno-event--preview').boundingBox();
    expect(preview.y).toBeGreaterThanOrEqual(frame.y);
    expect(preview.y + preview.height).toBeLessThanOrEqual(frame.y + frame.height);
    await page.mouse.up();
    await expect.poll(() => changes).toHaveLength(1);
    await expect(page.locator('.creno-event--saving')).toHaveCount(0);
    await expect.poll(() => days.evaluate((element) => element.scrollTop)).toBe(300);
});

/** Middle of a day (from 0) in the row of a person. */
async function cell(page, person, day) {
    const box = await row(page, person).locator('.creno-planning__day').nth(day).boundingBox();

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('the end of a mission goes to another day', async ({ page }) => {
    await open(page);
    const handle = event(page, 'Night shift').locator('.creno-event__resize');
    const width = (await page.locator('.creno-planning__day').first().boundingBox()).width;
    // Another person under the pointer changes nothing
    await grab(handle, { x: 2 * width, y: 60 });
    await expect(row(page, 'Chloé Petit').locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => changes).toEqual(['night 2026-12-22T21:00:00 2026-12-25T05:00:00 3']);
    await expect(page.locator('.creno-event--saving')).toHaveCount(0);

    await page.reload();
    await loaded(page);
    // Before the first day: one night remains
    await grab(handle, { x: -3 * width, y: 0 });
    await page.mouse.up();
    await expect.poll(() => changes[1]).toBe('night 2026-12-22T21:00:00 2026-12-23T05:00:00 3');
});

test('a click on an empty day opens the form with the person and the day', async ({ page }) => {
    await open(page);
    const { x, y } = await cell(page, 'Chloé Petit', 4);
    await page.mouse.click(x, y);
    await expect(page).toHaveURL(/resource=3/);
    const { searchParams } = new URL(page.url());
    expect(['start', 'end'].map((name) => searchParams.get(name))).toEqual(['2026-12-25T08:00:00', '2026-12-25T09:00:00']);
});

test('several empty days make a mission to assign', async ({ page }) => {
    await open(page);
    const from = await cell(page, 'Unassigned', 0);
    const to = await cell(page, 'Unassigned', 2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // The person under the pointer is not the one where the drag has started
    await page.mouse.move(to.x, to.y + 100, { steps: 6 });
    await expect(row(page, 'Unassigned').locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();
    await expect(page).toHaveURL(/start=/);
    const { searchParams } = new URL(page.url());
    expect(['start', 'end', 'resource'].map((name) => searchParams.get(name))).toEqual(['2026-12-21T08:00:00', '2026-12-23T09:00:00', null]);
});

test('nothing can be created for an unknown person', async ({ page }) => {
    await open(page);
    const { x, y } = await cell(page, 'Other resources', 4);
    await page.mouse.click(x, y);
    await page.waitForTimeout(200);
    await expect(page).toHaveURL(/\/staff$/);
});

test('a mission goes to a person outside of the screen', async ({ page }) => {
    await open(page, '?count=30');
    const frame = await scroller(page).boundingBox();
    const box = await event(page, 'Inventory').boundingBox();
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, frame.y + frame.height - 6, { steps: 8 });
    await expect.poll(() => scroller(page).evaluate(({ scrollTop, scrollHeight, clientHeight }) => scrollHeight - clientHeight - scrollTop), { timeout: 15_000 }).toBeLessThan(2);
    await page.mouse.move(box.x + 20, frame.y + frame.height - 90);
    await page.mouse.up();
    await expect.poll(() => changes).toHaveLength(1);
    expect(changes[0]).toMatch(/^morning 2026-12-23T08:00:00 2026-12-23T12:00:00 (29|30)$/);
});

test('the keyboard scrolls to the person', async ({ page }) => {
    await open(page, '?count=30');
    await event(page, 'Inventory').focus();
    await page.keyboard.down('Alt');
    for (let i = 0; i < 15; ++i) {
        await page.keyboard.press('ArrowDown');
    }
    await expect(page.locator('.creno-event--preview')).toBeInViewport({ ratio: 0.9 });
    for (let i = 0; i < 12; ++i) {
        await page.keyboard.press('ArrowUp');
    }
    const top = await page.locator('.creno-planning__top').boundingBox();
    expect((await page.locator('.creno-event--preview').boundingBox()).y).toBeGreaterThanOrEqual(top.y + top.height);
    await page.keyboard.up('Alt');
    await expect.poll(() => changes).toEqual(['morning 2026-12-23T08:00:00 2026-12-23T12:00:00 5']);
    await expect(event(page, 'Inventory')).toBeFocused();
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

    test('the hours are complete, and never under the names', async ({ page }) => {
        await open(page);
        const side = await row(page, 'Awa Diallo').locator('.creno-planning__side').boundingBox();
        for (const name of ['Meeting', 'Forklift driver needed']) {
            const time = event(page, name).locator('.creno-event__time');
            const box = await time.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(side.x + side.width);
            expect(await time.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        }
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

test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 750 } });

    /** Long press on a place, then a move. */
    async function touch(page, from, distance) {
        const session = await page.context().newCDPSession(page);
        const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        await send('touchStart', [from]);
        await expect(page.locator('.creno-event--preview')).toBeVisible();
        for (let i = 1; i <= 8; ++i) {
            await send('touchMove', [{ x: from.x + (distance.x * i) / 8, y: from.y + (distance.y * i) / 8 }]);
            await page.waitForTimeout(16);
        }
        await send('touchEnd', []);
    }

    test('a long press moves a mission', async ({ page }) => {
        await open(page);
        const box = await event(page, 'Forklift driver needed').boundingBox();
        const { y } = await distance(page, 'Forklift driver needed', 'Bruno Martin', 3);
        await touch(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, { x: 0, y });

        await expect.poll(() => changes).toEqual(['open 2026-12-24T08:00:00 2026-12-24T16:00:00 2']);
    });

    test('a long press near the end changes the last day', async ({ page }) => {
        await open(page);
        const box = await event(page, 'Forklift driver needed').boundingBox();
        await touch(page, { x: box.x + box.width - 8, y: box.y + box.height / 2 }, { x: 112, y: 0 });

        await expect.poll(() => changes).toEqual(['open 2026-12-24T08:00:00 2026-12-25T16:00:00 null']);
    });
});

test('daily hours: the day view shows the hours of a mission of four days, and moves it as a whole', async ({ page }) => {
    await open(page, '?daily');
    const column = (number) => page.locator('.creno-time__day').nth(number);
    await expect(column(0).locator('.creno-event')).toHaveText([/Meeting/]);
    await expect(page.locator('.creno-allday .creno-event')).toHaveText([/Holiday/]);
    const hour = (await column(0).boundingBox()).height / 24;
    expect((await event(page, 'Meeting').boundingBox()).height).toBeCloseTo(8 * hour, 0);

    // One hour later, for the person beside
    const width = (await column(1).boundingBox()).x - (await column(0).boundingBox()).x;
    await grab(event(page, 'Meeting'), { x: width, y: hour }, { y: 60 });
    await expect(column(1).locator('.creno-event--preview')).toHaveCount(1);
    await page.mouse.up();
    await expect.poll(() => changes).toEqual(['meeting 2026-12-21T09:00:00 2026-12-24T17:00:00 2']);
    await expect(column(1).locator('.creno-event')).toContainText([/Meeting/]);

    // An event being saved cannot be moved
    await expect(page.locator('.creno-event--saving, .creno-loading')).toHaveCount(0);

    // The end of this day is the end of each day
    await event(page, 'Meeting').focus();
    await page.keyboard.press('Alt+Shift+ArrowUp');
    await expect.poll(() => changes[1]).toBe('meeting 2026-12-21T09:00:00 2026-12-24T16:45:00 2');
});

test('the title and the hours of a long mission stay visible when its start is scrolled out', async ({ page }) => {
    await open(page, '?daily');
    const mission = event(page, 'Meeting');
    const positions = async (hour) => {
        await page.locator('.creno-scroller').evaluate((element, value) => {
            element.scrollTop = (value / 24) * element.querySelector('.creno-time__body').offsetHeight;
        }, hour);
        const [names, title, hours, box] = await Promise.all([page.locator('.creno-time__top'), mission.locator('.creno-event__title'), mission.locator('.creno-event__time'), mission]
            .map((locator) => locator.boundingBox()));

        return { names: names.y + names.height, title: title.y, hours: hours.y + hours.height, end: box.y + box.height };
    };
    // From 8:00 to 16:00, scrolled to 12:00
    const middle = await positions(12);
    expect(middle.title - middle.names).toBeGreaterThanOrEqual(0);
    expect(middle.title - middle.names).toBeLessThan(10);
    expect(middle.hours).toBeLessThan(middle.end);
    // They never leave their event
    const end = await positions(15.8);
    expect(end.hours).toBeLessThanOrEqual(end.end);
});
