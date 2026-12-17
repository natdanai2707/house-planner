// Export the house (and furniture, for renders only) from the browser for Blender.
// Usage: node tools/bake/export.cjs <outdir>   (needs `npx vite preview --port 4173` on a fresh build)
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || 'bake_work'); fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto((process.env.APP_URL || 'http://localhost:4173/') + '?nobake=1');
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.waitForFunction(() => window.__app && window.THREE, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const data = await page.evaluate(() => { const A = window.__app; A.setView('walk'); A.walk.active = false; A.applyVisibility(); return A.exportBake(); });
  const tex = path.join(out, 'tex'); fs.mkdirSync(tex, { recursive: true });
  for (const [id, url] of Object.entries(data.textures)) fs.writeFileSync(path.join(tex, id + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  delete data.textures;
  fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify(data));
  const nb = data.meshes.filter((m) => m.bake).reduce((a, m) => a + m.nv, 0);
  console.log('meshes', data.meshes.length, 'baked verts', nb, 'all verts', data.meshes.reduce((a, m) => a + m.nv, 0), 'errors', errors);
  await browser.close();
})();
