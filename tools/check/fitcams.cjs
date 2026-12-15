// Fit each render camera (position, view direction, FOV, eye height) to its render image by
// maximising the correlation of edge maps (model vs render) at low resolution.
// Writes tools/extracted/camera-fit.json; tools/build_house_data.py applies it to render_cameras.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { open, ROOT } = require('./lib.cjs');
const W = 96, Hh = 64;
const H = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'house-data.json'), 'utf8'));
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;
const LOCAL = process.argv.includes('--local'); // refine around the current camera only (no yaw sweep, small steps)

function sobelBlur(g, w, h) {
  const e = new Float64Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (dx, dy) => g[(y + dy) * w + x + dx];
    const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
    const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
    e[y * w + x] = Math.hypot(gx, gy);
  }
  const b = new Float64Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += e[(y + j) * w + x + i]; b[y * w + x] = s / 9; }
  return b;
}
function corr(a, b) {
  let ma = 0, mb = 0; const n = a.length; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; s += da * db; sa += da * da; sb += db * db; }
  return s / Math.sqrt(sa * sb + 1e-12);
}
function refGray(file, mirrored) {
  const out = execFileSync('python3', ['-c', `
from PIL import Image, ImageOps
import json
im = Image.open(r'''${file}''').convert('L')
if ${mirrored ? 'True' : 'False'}: im = ImageOps.mirror(im)
im = im.resize((${W}, ${Hh}), Image.BOX)
print(json.dumps([v / 255 for v in im.getdata()]))`]).toString();
  return JSON.parse(out);
}
const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };

(async () => {
  const { browser, page } = await open({ width: 400, height: 300 });
  await page.evaluate(() => { const A = window.__app; A.setView('walk'); A.walk.active = false; A.applyVisibility(); });
  const colliders = await page.evaluate(() => window.__app.hb.colliders);
  const fitPath = path.join(ROOT, 'tools', 'extracted', 'camera-fit.json');
  const result = fs.existsSync(fitPath) ? JSON.parse(fs.readFileSync(fitPath, 'utf8')) : {};
  for (const c of H.render_cameras) {
    if (only && !c.render.startsWith(only)) continue;
    const room = H.rooms.find((r) => r.id === c.room);
    const ref = sobelBlur(refGray(path.join(ROOT, 'input', 'renders', c.render), c.mirrored), W, Hh);
    const fg = room.floor === 'FL1' ? 'FL1' : 'FL2';
    const free = (x, y, eye) => {
      if (LOCAL) return inPoly(x, y, room.polygon); // hand-placed start: only keep it in its room
      if ( !H.rooms.some((r) => (r.floor === room.floor || (fg === 'FL2' && r.floor !== 'FL1')) && inPoly(x, y, r.polygon))) return false;
      return !colliders.some((k) => k.floor === fg && k.z0 < eye && k.z1 > eye - 1200 && x > k.rect[0] - 150 && x < k.rect[2] + 150 && y > k.rect[1] - 150 && y < k.rect[3] + 150);
    };
    let s = { x: c.pos[0], y: c.pos[1], yaw: Math.atan2(c.look[1] - c.pos[1], c.look[0] - c.pos[0]), fov: c.fov_h, eye: c.eye - room.level };
    const score = async (q) => {
      if (!free(q.x, q.y, room.level + q.eye)) return -9;
      const look = [q.x + Math.cos(q.yaw) * 3000, q.y + Math.sin(q.yaw) * 3000];
      const g = await page.evaluate((o) => window.__app.renderGray(o), { pos: [q.x, q.y], look, eye: room.level + q.eye, fovH: q.fov, w: W, h: Hh });
      return corr(sobelBlur(g, W, Hh), ref);
    };
    let best = await score(s);
    // if the estimate is blocked, search the room for a free start point
    if (best <= -9 && !LOCAL) {
      const xs = room.polygon.map((p) => p[0]), ys = room.polygon.map((p) => p[1]);
      for (let i = 1; i < 8 && best <= -9; i++) for (let j = 1; j < 8; j++) {
        const q = { ...s, x: Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 8, y: Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 8 };
        const v = await score(q); if (v > best) { best = v; s = q; }
      }
    }
    const start = best;
    // yaw sweep first (the biggest lever)
    if (!LOCAL) for (let d = -40; d <= 40; d += 5) { const q = { ...s, yaw: s.yaw + (d * Math.PI) / 180 }; const v = await score(q); if (v > best) { best = v; s = q; } }
    const steps = LOCAL ? { x: 200, y: 200, yaw: 0.05, fov: 4, eye: 100 } : { x: 400, y: 400, yaw: 0.12, fov: 8, eye: 200 };
    const s0 = { ...s }; const within = (q) => !LOCAL || (Math.hypot(q.x - s0.x, q.y - s0.y) <= 500 && Math.abs(q.yaw - s0.yaw) <= 0.21 && Math.abs(q.fov - s0.fov) <= 12);
    for (let round = 0; round < (LOCAL ? 3 : 5); round++) {
      for (const k of ['x', 'y', 'yaw', 'fov', 'eye']) for (const sg of [-1, 1]) {
        let improved = true;
        while (improved) {
          improved = false;
          const q = { ...s, [k]: s[k] + sg * steps[k] };
          if (k === 'fov' && (q.fov < 55 || q.fov > 100)) break;
          if (k === 'eye' && (q.eye < 900 || q.eye > 1800)) break;
          if (!within(q)) break;
          const v = await score(q); if (v > best + 1e-4) { best = v; s = q; improved = true; }
        }
      }
      for (const k in steps) steps[k] /= 2;
    }
    const look = [Math.round(s.x + Math.cos(s.yaw) * 3000), Math.round(s.y + Math.sin(s.yaw) * 3000)];
    result[c.render] = { pos: [Math.round(s.x), Math.round(s.y)], look, eye: Math.round(room.level + s.eye), fov_h: Math.round(s.fov), score: +best.toFixed(3), score_start: +start.toFixed(3) };
    console.log(c.render, JSON.stringify(result[c.render]));
    fs.writeFileSync(fitPath, JSON.stringify(result, null, 1));
  }
  await browser.close();
})();
