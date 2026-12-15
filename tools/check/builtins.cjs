// Step 5 check: orthographic elevation of every built-in unit + the geometry extents the app actually built.
// Writes docs/builtins/img/<file>-model.png and docs/builtins/model-parts.json, then runs builtins_report.py.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { open, ROOT } = require('./lib.cjs');
const OUT = path.join(ROOT, 'docs', 'builtins', 'img'); fs.mkdirSync(OUT, { recursive: true });
const PX = 0.3; // px per mm (x2 rendered)
(async () => {
  const { browser, page, errors } = await open({ width: 1200, height: 900 });
  const units = await page.evaluate(() => window.__data.builtin_units || []);
  const meta = {};
  for (const u of units) {
    const room = await page.evaluate((id) => window.__data.rooms.find((r) => r.id === id), u.room);
    const els = u.elements;
    const u0 = Math.min(...els.map((e) => e.u[0])), u1 = Math.max(...els.map((e) => e.u[1]));
    const z0 = Math.min(0, ...els.map((e) => e.z[0])), z1 = Math.max(...els.map((e) => e.z[1]));
    const dmax = Math.max(...els.map((e) => e.d[1]));
    const M = 200; // margin mm
    const fu0 = u0 - M, fu1 = u1 + M, fz0 = z0 - M, fz1 = z1 + M;
    const [ox, oy] = u.anchor.origin, [rx, ry] = u.anchor.right, nx = -ry, ny = rx;
    const uc = (fu0 + fu1) / 2, zc = room.level + (fz0 + fz1) / 2, dc = dmax + 250;
    const px = ox + uc * rx + dc * nx, py = oy + uc * ry + dc * ny;
    const tx = ox + uc * rx, ty = oy + uc * ry;
    const w = Math.round((fu1 - fu0) * PX), h = Math.round((fz1 - fz0) * PX);
    const url = await page.evaluate(({ px, py, tx, ty, zc, hw, hh, w, h }) => {
      const A = window.__app; A.S.furniture = false; A.S.site = false; A.S.roof = false; A.setView('iso'); A.setFloor('ALL'); A.applyVisibility();
      return A.renderOrtho({ pos: [px / 1000, zc / 1000, py / 1000], target: [tx / 1000, zc / 1000, ty / 1000], halfW: hw, halfH: hh, w, h });
    }, { px, py, tx, ty, zc, hw: (fu1 - fu0) / 2000, hh: (fz1 - fz0) / 2000, w: w * 2, h: h * 2 });
    const key = u.key;
    fs.writeFileSync(path.join(OUT, `${key}-model.png`), Buffer.from(url.split(',')[1], 'base64'));
    meta[key] = { frame: [fu0, fu1, fz0, fz1], w: w * 2, h: h * 2, px: PX * 2 };
  }
  const parts = await page.evaluate(() => window.__app.hb.unitParts);
  await browser.close();
  if (errors.length) console.error(errors);
  fs.writeFileSync(path.join(ROOT, 'docs', 'builtins', 'model-parts.json'), JSON.stringify({ meta, parts }));
  execFileSync('python3', [path.join(__dirname, 'builtins_report.py')], { stdio: 'inherit' });
})();
