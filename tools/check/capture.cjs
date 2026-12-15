// Step 3.2 / 3.3: plan overlays (model over A-12/A-13) and 4 orthographic elevations vs A-17..A-20.
// Needs the preview server (see lib.cjs) and python3 with pymupdf + Pillow.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { open, ROOT } = require('./lib.cjs');
const OUT = path.join(ROOT, 'docs'), TMP = path.join(ROOT, 'docs', 'elevations'); fs.mkdirSync(TMP, { recursive: true });
const K = 25.4 / 72 * 75, DPI = 150, PXMM = DPI / 72 / K;
const save = (file, url) => fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));

(async () => {
  const { browser, page, errors } = await open({ width: 1200, height: 900 });
  // ---- plans ----
  const FRAME = [-2300, -1300, 12800, 15800];
  const W = Math.round((FRAME[2] - FRAME[0]) * PXMM), Hh = Math.round((FRAME[3] - FRAME[1]) * PXMM);
  for (const fl of ['FL1', 'FL2']) {
    const url = await page.evaluate(({ fl, FRAME, W, Hh }) => {
      const A = window.__app; A.S.furniture = false; A.setView('plan'); A.setFloor(fl); A.applyVisibility();
      const cx = (FRAME[0] + FRAME[2]) / 2000, cy = (FRAME[1] + FRAME[3]) / 2000;
      return A.renderOrtho({ pos: [cx, 60, cy], target: [cx, 0, cy], up: [0, 0, -1], halfW: (FRAME[2] - FRAME[0]) / 2000, halfH: (FRAME[3] - FRAME[1]) / 2000, w: W * 2, h: Hh * 2 });
    }, { fl, FRAME, W, Hh });
    save(path.join(TMP, `model-plan-${fl.toLowerCase()}.png`), url);
  }
  // ---- elevations ----
  const views = {
    S: { sheet: 20, name: 'A-17', origin: 437.6, u: [-2600, 13400], cam: (uc, zc) => ({ pos: [uc, zc, 60], target: [uc, zc, 0] }) },
    E: { sheet: 21, name: 'A-18', origin: 920.1, u: [-15200, 1300], cam: (uc, zc) => ({ pos: [60, zc, -uc], target: [0, zc, -uc] }) },
    N: { sheet: 22, name: 'A-19', origin: 845.7, u: [-13400, 2600], cam: (uc, zc) => ({ pos: [-uc, zc, -60], target: [-uc, zc, 0] }) },
    Wv: { sheet: 23, name: 'A-20', origin: 335.8, u: [-1300, 15200], cam: (uc, zc) => ({ pos: [-60, zc, uc], target: [0, zc, uc] }) },
  };
  const Z = [-600, 9600];
  const meta = {};
  for (const [k, v] of Object.entries(views)) {
    const uc = (v.u[0] + v.u[1]) / 2000, zc = (Z[0] + Z[1]) / 2000;
    const w = Math.round((v.u[1] - v.u[0]) * PXMM), h = Math.round((Z[1] - Z[0]) * PXMM);
    const c = v.cam(uc, zc);
    const url = await page.evaluate(({ c, hw, hh, w, h }) => {
      const A = window.__app; A.S.furniture = false; A.S.site = false; A.setView('iso'); A.setFloor('ALL'); A.applyVisibility();
      return A.renderOrtho({ ...c, halfW: hw, halfH: hh, w, h });
    }, { c, hw: (v.u[1] - v.u[0]) / 2000, hh: (Z[1] - Z[0]) / 2000, w: w * 2, h: h * 2 });
    save(path.join(TMP, `model-${k}.png`), url);
    meta[k] = { sheet: v.sheet, name: v.name, clip: [v.origin + v.u[0] / K, 546.2 - Z[1] / K, v.origin + v.u[1] / K, 546.2 - Z[0] / K], w, h };
  }
  await browser.close();
  if (errors.length) console.error(errors);
  fs.writeFileSync(path.join(TMP, 'meta.json'), JSON.stringify({ meta, dpi: DPI, plan: { W, H: Hh } }));
  execFileSync('python3', [path.join(__dirname, 'compose.py')], { stdio: 'inherit' });
})();
