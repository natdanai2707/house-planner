// Browser screenshots of the cameras in data/render-settings.json (same size as the Blender renders) + frame time.
// Usage: node tools/bake/shots.cjs <outdir> [query]   e.g. query "nobake=1" for the old lighting.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..');
const RS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'render-settings.json'), 'utf8'));
const out = path.resolve(process.argv[2] || 'bake_shots'); fs.mkdirSync(out, { recursive: true });
const q = process.argv[3] || '';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto((process.env.APP_URL || 'http://localhost:4173/') + (q ? '?' + q : ''));
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForFunction(() => window.__app && window.THREE, null, { timeout: 60000 });
  await page.evaluate(() => window.__app.bakeReady);
  await page.waitForTimeout(2500);
  const bake = await page.evaluate(() => window.__bake || null);
  for (const [name, c] of Object.entries(RS.cameras)) {
    await page.evaluate(() => { const A = window.__app; A.setView('walk'); A.walk.active = false; A.applyVisibility(); });
    const url = await page.evaluate((c) => window.__app.renderEye({ pos: c.pos, look: c.look, eye: c.eye, lookEye: c.look_eye, fovH: c.fov_h, w: c.w, h: c.h }), c);
    fs.writeFileSync(path.join(out, `browser_${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  // frame time of the live view (software GL in this container: compare before/after, not absolute)
  const ft = await page.evaluate(async () => {
    const t = []; let last = performance.now();
    await new Promise((res) => { let n = 0; const f = (now) => { t.push(now - last); last = now; if (++n < 40) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    t.sort((a, b) => a - b); return t[Math.floor(t.length / 2)];
  });
  console.log(JSON.stringify({ bake, median_frame_ms: Math.round(ft), errors }));
  await browser.close();
})();
