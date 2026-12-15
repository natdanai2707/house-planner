// Shared Playwright helpers for step-3 checks. Needs `npm run build && npx vite preview --port 4173` running.
const { chromium } = require('playwright');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const URL = process.env.APP_URL || 'http://localhost:4173/';
async function open(viewport = { width: 1400, height: 900 }, opts = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__app && window.THREE, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { browser, page, errors };
}
module.exports = { open, ROOT, URL };
