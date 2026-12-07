// Page-level checks for the V3 refresh: dynamic years, FAQ/JSON-LD parity, navigation, and no sideways scrolling.
const { test, expect } = require('@playwright/test');

test('years licensed are computed from one start year (and keep a static fallback)', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    const years = new Date().getFullYear() - 2013;
    await expect(page.locator('.about-chip-1 [data-years-since]')).toHaveText(years + '+');
    await expect(page.locator('.about-intro-text [data-years-since]')).not.toHaveText('ten'); // upgraded from the fallback
    await expect(page.locator('[data-years-count]')).toHaveText(years + '+');
});

test('FAQ answers match the FAQPage JSON-LD word for word', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    const norm = t => t.replace(/\s+/g, ' ').trim();
    const visible = await page.$$eval('.qa', els => els.map(q => [q.querySelector('h3').textContent, q.querySelector('.qa-a p').textContent]));
    const ld = await page.$$eval('script[type="application/ld+json"]', ss => ss.map(s => JSON.parse(s.textContent)));
    const faq = ld.flatMap(d => d['@graph'] || [d]).find(n => n['@type'] === 'FAQPage').mainEntity;
    expect(faq.length).toBe(visible.length);
    for (const [q, a] of visible) {
        const hit = faq.find(f => norm(f.name) === norm(q));
        expect(hit, `JSON-LD has "${q}"`).toBeTruthy();
        expect(norm(hit.acceptedAnswer.text)).toBe(norm(a));
    }
});

test('no specific hours are promised', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    const text = await page.locator('main, footer').allInnerTexts();
    expect(text.join(' ')).not.toMatch(/day (&|and) evening/i);
});

test('desktop nav marker follows the active section; links land on their section', async ({ page }) => {
    test.skip(page.viewportSize().width <= 1040, 'desktop nav only');
    await page.goto('/index.html?theme=none');
    await page.click('.nav-links a[href="#faq"]');
    await expect(page.locator('.nav-links a.active')).toHaveText('FAQ');
    await expect.poll(async () => Math.abs((await page.locator('#faq').boundingBox()).y - 70)).toBeLessThan(40);
});

test('mobile menu is a real button that opens and closes the sheet', async ({ page }) => {
    test.skip(page.viewportSize().width > 1040, 'phone nav only');
    await page.goto('/index.html?theme=none');
    const btn = page.locator('#navMenuBtn');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#navSheet')).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
});

test('services: list and detail panel stay the same height; the CTA pre-fills the modal', async ({ page }) => {
    test.skip(page.viewportSize().width <= 768, 'desktop layout only');
    await page.goto('/index.html?theme=none');
    for (const i of [0, 3, 6]) {
        await page.locator('.concern-btn').nth(i).click();
        const list = await page.locator('.concern-list').boundingBox();
        const panel = await page.locator('.concern-panel').boundingBox();
        expect(Math.abs(list.height - panel.height)).toBeLessThan(2);
    }
    await page.locator('.concern-panel .contact-modal-trigger').click();
    await expect(page.locator('#contactModal')).toHaveClass(/active/);
    await expect(page.locator('#modal-message')).toHaveValue(/I'd like help with: /);
});

test('credentials are in date order', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    const years = (await page.locator('.c-year').allTextContents()).map(Number);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
});

test('the Google map only loads on click', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    await expect(page.locator('#locMap iframe')).toHaveCount(0);
    await page.locator('#loadMap').scrollIntoViewIfNeeded();
    await page.locator('#loadMap').click();
    await expect(page.locator('#locMap iframe')).toHaveCount(1);
});

test('the page never scrolls sideways', async ({ page }) => {
    await page.goto('/index.html?theme=none');
    const x = await page.evaluate(() => { window.scrollTo(300, 0); return window.scrollX; });
    expect(x).toBe(0);
});
