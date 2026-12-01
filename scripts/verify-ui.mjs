import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const expectedItems = JSON.parse(readFileSync(join(process.cwd(), 'public', 'data', 'items.json'), 'utf-8'));
const expectedFeatured = expectedItems.filter(item => item.isFeatured).length;
const origin = process.env.SMARTSTOCK_TEST_ORIGIN || 'http://127.0.0.1:7100/smartstocknews';
const outputDir = join(process.cwd(), 'artifacts', 'ui');
mkdirSync(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
const notFound = [];
const results = {};

function watch(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', response => {
    if (response.url().startsWith(origin) && response.status() >= 400) {
      notFound.push(`${response.status()} ${response.url()}`);
    }
  });
}

async function open(page, path) {
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.page-title').waitFor();
}

async function layoutAudit(page) {
  return page.evaluate(() => ({
    viewport: document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '',
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    placeholderLinks: document.querySelectorAll('a[href="#"]').length,
  }));
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  watch(desktop);
  await open(desktop, '/');
  await desktop.locator('.m-row').first().waitFor();
  results.homeRows = await desktop.locator('.m-row').count();
  assert.equal(results.homeRows, expectedFeatured);
  assert.equal(await desktop.locator('.m-featured-badge').count(), results.homeRows);
  results.desktopHome = await layoutAudit(desktop);
  assert.match(results.desktopHome.viewport, /width=device-width/);
  assert.equal(results.desktopHome.placeholderLinks, 0);
  assert.ok(results.desktopHome.scrollWidth <= results.desktopHome.width);
  await desktop.screenshot({ path: join(outputDir, 'desktop-home.png') });

  await desktop.locator('a[href="/smartstocknews/all"]:visible').first().click();
  await desktop.getByRole('heading', { name: '全部动态', exact: true }).waitFor();
  results.allRows = await desktop.locator('.m-row').count();
  assert.equal(results.allRows, expectedItems.length);
  const source = await desktop.locator('.m-source-select option').nth(1).getAttribute('value');
  assert.ok(source);
  await desktop.locator('.m-source-select').selectOption(source);
  results.sourceFilteredRows = await desktop.locator('.m-row').count();
  assert.ok(results.sourceFilteredRows > 0 && results.sourceFilteredRows < results.allRows);
  await desktop.getByPlaceholder('搜索标题、摘要或信源').fill('__no_such_article__');
  await desktop.getByText('没有符合条件的内容，请调整筛选或搜索词。').waitFor();
  await desktop.getByPlaceholder('搜索标题、摘要或信源').fill('');
  await desktop.locator('.m-source-select').selectOption('all');
  await desktop.getByRole('button', { name: '牛', exact: true }).click();
  results.cattleRows = await desktop.locator('.m-row').count();
  assert.ok(results.cattleRows > 0 && results.cattleRows < results.allRows);
  await desktop.screenshot({ path: join(outputDir, 'desktop-filtered.png') });

  const firstHref = await desktop.locator('.m-row').first().getAttribute('href');
  assert.ok(firstHref?.includes('/detail?id='));
  const detailResponse = desktop.waitForResponse(response => response.url().includes('/data/items/') && response.url().endsWith('.json'));
  await desktop.locator('.m-row').first().click();
  assert.equal((await detailResponse).status(), 200);
  await desktop.locator('.detail-title-zh, .detail-title-en').first().waitFor({ timeout: 60_000 });
  results.desktopDetail = await layoutAudit(desktop);
  assert.equal(results.desktopDetail.placeholderLinks, 0);
  assert.ok(results.desktopDetail.scrollWidth <= results.desktopDetail.width);
  await desktop.screenshot({ path: join(outputDir, 'desktop-detail.png') });

  const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  watch(mobile);
  await open(mobile, '/all');
  await mobile.locator('.m-row').first().waitFor();
  assert.ok(await mobile.locator('.mobile-nav').isVisible());
  results.mobileAll = await layoutAudit(mobile);
  assert.equal(results.mobileAll.placeholderLinks, 0);
  assert.ok(results.mobileAll.scrollWidth <= results.mobileAll.width, JSON.stringify(results.mobileAll));
  await mobile.screenshot({ path: join(outputDir, 'mobile-all.png') });
  await mobile.locator('.mobile-nav-links').getByRole('link', { name: '精选', exact: true }).click();
  await mobile.getByRole('heading', { name: '精选', exact: true }).waitFor();
  assert.equal(await mobile.locator('.m-row').count(), expectedFeatured);
  await mobile.locator('.mobile-nav-links a[href="/smartstocknews/field"]').click();
  await mobile.getByRole('heading', { name: '大田业智农', exact: true }).waitFor();
  results.mobileFieldRows = await mobile.locator('.m-row').count();
  assert.ok(results.mobileFieldRows > 0);
  await mobile.getByPlaceholder('搜索标题、摘要或信源').fill('__no_such_article__');
  await mobile.getByText('没有符合条件的内容，请调整筛选或搜索词。').waitFor();
  await mobile.screenshot({ path: join(outputDir, 'mobile-empty.png') });
  await mobile.goto(`${origin}${firstHref.slice('/smartstocknews'.length)}`, { waitUntil: 'domcontentloaded' });
  await mobile.locator('.detail-title-zh, .detail-title-en').first().waitFor({ timeout: 60_000 });
  results.mobileDetail = await layoutAudit(mobile);
  assert.equal(results.mobileDetail.placeholderLinks, 0);
  assert.ok(results.mobileDetail.scrollWidth <= results.mobileDetail.width, JSON.stringify(results.mobileDetail));
  await mobile.screenshot({ path: join(outputDir, 'mobile-detail.png') });

  results.consoleErrors = [...new Set(errors)];
  results.localHttpErrors = [...new Set(notFound)];
  assert.deepEqual(results.consoleErrors, []);
  assert.deepEqual(results.localHttpErrors, []);
  writeFileSync(join(outputDir, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error(JSON.stringify({ consoleErrors: [...new Set(errors)], localHttpErrors: [...new Set(notFound)] }, null, 2));
  throw error;
} finally {
  await browser.close();
}
