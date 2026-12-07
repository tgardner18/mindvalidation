// Every theme must load cleanly, keep its decorations clear of the nav, and respect reduced motion.
const { test, expect } = require('@playwright/test');

// The local static server occasionally resets a connection under parallel load; if that drops js/themes.js the theme
// never applies, which is not a site bug. Retry the navigation when the theme script did not load.
async function open(page, url) {
    for (let attempt = 0; attempt < 3; attempt++) {
        await page.goto(url);
        if (await page.evaluate(() => Boolean(window.MVThemes))) return;
    }
    throw new Error('js/themes.js did not load after 3 attempts: ' + url);
}

// Read the theme list from the page itself so new themes are covered automatically
async function themeIds(page) {
    await open(page, '/index.html?theme=none');
    return page.evaluate(() => window.MVThemes.themes.map(t => t.id));
}

test('plain site has no theme applied', async ({ page }) => {
    await open(page, '/index.html?theme=none');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
});

test('date preview picks the dated theme', async ({ page }) => {
    await open(page, '/index.html?date=2026-10-28');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'halloween');
});

test('every theme loads without errors; its sign stays clear of the nav and the headline; its message is above the fold', async ({ page }) => {
    for (const id of await themeIds(page)) {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await open(page, `/index.html?theme=${id}`);
        await expect(page.locator('html'), id).toHaveAttribute('data-theme', id);

        const sign = page.locator('.sign-plate');
        if (await sign.count()) {
            const nav = await page.locator('.modern-nav').boundingBox();
            const words = await page.locator('.hero-words').boundingBox();
            const box = await sign.boundingBox();
            expect(box.y, `${id}: sign tucked under the nav`).toBeGreaterThanOrEqual(nav.y + nav.height - 1);
            expect(box.x + box.width, `${id}: sign off-screen`).toBeLessThanOrEqual(page.viewportSize().width);
            const overlap = !(box.x + box.width <= words.x || box.x >= words.x + words.width || box.y + box.height <= words.y || box.y >= words.y + words.height);
            expect(overlap, `${id}: sign overlaps the MIND & BODY headline`).toBe(false);
        }
        const message = page.locator('.theme-message');
        if (await message.count()) {
            const m = await message.boundingBox();
            expect(m.y + m.height, `${id}: theme message below the fold`).toBeLessThan(page.viewportSize().height);
        }
        expect(errors, `${id}: page errors`).toEqual([]);
        page.removeAllListeners('pageerror');
    }
});

test('on desktop a theme sign never moves the headline', async ({ page }) => {
    test.skip(page.viewportSize().width <= 768, 'phones reserve a band above the content for the sign, by design');
    const ys = {};
    for (const id of ['none', 'newyear', 'thanksgiving', 'holidays']) {
        await open(page, `/index.html?theme=${id}`);
        ys[id] = Math.round((await page.locator('.hero-words').boundingBox()).y);
    }
    expect(new Set(Object.values(ys)).size, JSON.stringify(ys)).toBe(1);
});

test('winter holidays: fairy-light curtain, no strand of colored bulbs', async ({ page }) => {
    await open(page, '/index.html?theme=holidays');
    expect(await page.locator('.theme-fairy .fl').count()).toBeGreaterThan(40);
    await expect(page.locator('.theme-lights')).toHaveCount(0);
});

test('a theme message is shown unless it is explicitly marked approved: false', async ({ page }) => {
    // Hold a draft message back by setting `approved: false` on its theme's message in js/themes.js.
    await open(page, '/index.html?theme=none');
    const messages = await page.evaluate(() => window.MVThemes.themes.filter(t => t.message).map(t => [t.id, t.message.approved]));
    for (const [id, approved] of messages) {
        await open(page, `/index.html?theme=${id}`);
        await expect(page.locator('.theme-message'), id).toHaveCount(approved === false ? 0 : 1);
    }
});

test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('no ambient animation layers or toggle', async ({ page }) => {
        for (const id of await themeIds(page)) {
            await open(page, `/index.html?theme=${id}`);
            await expect(page.locator('.theme-layer'), id).toHaveCount(0);
            await expect(page.locator('.theme-toggle'), id).toHaveCount(0);
        }
    });
});

// Visual review captures: npm run shots → test-results/shots/
test('@shots hero of every theme', async ({ page }, info) => {
    test.setTimeout(180000); // ~4s per theme
    for (const id of ['none', ...await themeIds(page)]) {
        await page.goto(`/index.html?theme=${id}`);
        await page.waitForTimeout(3500);
        await page.screenshot({ path: `test-results/shots/${info.project.name}-${id}.png` });
    }
});
