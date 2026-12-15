// Step 3.4: render the model from each render camera and build docs/compare.html (render | model).
// Renders 11-13 are mirrored left-right vs the plan; they are flipped before comparing.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { open, ROOT } = require('./lib.cjs');
const OUT = path.join(ROOT, 'docs', 'compare'); fs.mkdirSync(OUT, { recursive: true });
const H = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'house-data.json'), 'utf8'));
const W = 920;

(async () => {
  const { browser, page, errors } = await open({ width: 1200, height: 900 });
  await page.evaluate(() => { const A = window.__app; A.setView('walk'); A.walk.active = false; A.applyVisibility(); });
  const rows = [];
  for (const c of H.render_cameras) {
    const src = path.join(ROOT, 'input', 'renders', c.render);
    const base = c.render.replace(/\.jpg$/, '');
    // render image: resize (and flip) with python/Pillow
    const size = execFileSync('python3', ['-c', `
from PIL import Image, ImageOps
im = Image.open(r'''${src}''').convert('RGB')
if ${c.mirrored ? 'True' : 'False'}: im = ImageOps.mirror(im)
h = round(im.height * ${W} / im.width); im = im.resize((${W}, h), Image.LANCZOS)
im.save(r'''${path.join(OUT, base + '-render.jpg')}''', quality=85); print(h)`]).toString().trim();
    const h = Number(size);
    const url = await page.evaluate(({ c, W, h }) => window.__app.renderEye({ pos: c.pos, look: c.look, eye: c.eye, fovH: c.fov_h, w: W, h }), { c, W, h });
    fs.writeFileSync(path.join(OUT, base + '-model.jpg'), Buffer.from(url.split(',')[1], 'base64'));
    rows.push({ c, base });
  }
  // ---- built-ins: site photo / SketchUp drawing / model from a camera facing each unit ----
  const PHOTOS = { '21-fl1-foyer-altar': '01-fl1-foyer-altar.jpg', '17-fl1-kitchen-sink-wall': '02-fl1-kitchen-sink-wall.jpg', '16-fl1-kitchen-cooking-wall': '03-fl1-kitchen-cooking-wall.jpg' };
  const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; } return c; };
  const brows = [];
  for (const u of H.builtin_units || []) {
    if (u.key.endsWith('_right')) continue;
    const room = H.rooms.find((r) => r.id === u.room);
    const els = u.elements; const u0 = Math.min(...els.map((e) => e.u[0])), u1 = Math.max(...els.map((e) => e.u[1]));
    const z1 = Math.max(...els.map((e) => e.z[1]));
    const [ox, oy] = u.anchor.origin, [rx, ry] = u.anchor.right, nx = -ry, ny = rx;
    const uc = (u0 + u1) / 2, fov = 75;
    let depth = 0; for (let d = 100; d < 9000; d += 50) { const x = ox + uc * rx + d * nx, y = oy + uc * ry + d * ny; if (!inPoly(x, y, room.polygon)) break; depth = d; }
    const want = ((u1 - u0) / 2 / 0.72) / Math.tan((fov / 2) * Math.PI / 180);
    const D = Math.max(800, Math.min(want, depth - 100));
    // shallow room: widen the lens so the whole unit (width and height) fits, like the SketchUp views
    const srcIm = path.join(ROOT, 'input', 'builtin-drawings', u.file);
    const asp = Number(execFileSync('python3', ['-c', `from PIL import Image; im=Image.open(r'''${srcIm}'''); print(im.height/im.width)`]).toString());
    const zc = Math.min(1300, z1 * 0.5 + 150);
    const halfW = (u1 - u0) / 2 / 0.85, halfH = Math.max(zc, z1 - zc) / 0.85;
    const needH = 2 * Math.atan(halfW / D), needV = 2 * Math.atan(halfH / D);
    const needHfromV = 2 * Math.atan(Math.tan(needV / 2) / asp);
    const fovH = Math.round(Math.min(110, Math.max(fov, (Math.max(needH, needHfromV) * 180) / Math.PI)));
    const cam = { pos: [Math.round(ox + uc * rx + D * nx), Math.round(oy + uc * ry + D * ny)], look: [Math.round(ox + uc * rx), Math.round(oy + uc * ry)], eye: room.level + zc, fov_h: fovH };
    const src = path.join(ROOT, 'input', 'builtin-drawings', u.file), base = 'bi-' + u.key;
    const dims = execFileSync('python3', ['-c', `
from PIL import Image
for s, o in [(r'''${src}''', r'''${path.join(OUT, base + '-sketchup.jpg')}'''), ${PHOTOS[u.key] ? `(r'''${path.join(ROOT, 'input', 'site-photos', PHOTOS[u.key])}''', r'''${path.join(OUT, base + '-photo.jpg')}''')` : ''}]:
    im = Image.open(s).convert('RGB'); h = round(im.height * 600 / im.width); im.resize((600, h), Image.LANCZOS).save(o, quality=84)
im = Image.open(r'''${src}'''); print(round(im.height * 600 / im.width))`]).toString().trim();
    const h = Number(dims);
    const url = await page.evaluate(({ cam, h }) => window.__app.renderEye({ pos: cam.pos, look: cam.look, eye: cam.eye, fovH: cam.fov_h, w: 600, h }), { cam, h });
    fs.writeFileSync(path.join(OUT, base + '-model.jpg'), Buffer.from(url.split(',')[1], 'base64'));
    brows.push({ u, base, cam, photo: !!PHOTOS[u.key], D, want });
  }
  await browser.close();
  if (errors.length) console.error(errors);
  const room = (id) => H.rooms.find((r) => r.id === id)?.name ?? id;
  const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>เทียบเรนเดอร์กับโมเดล · บ้าน B8</title>
<style>body{font-family:'Sarabun','Noto Sans Thai',system-ui,sans-serif;margin:0;background:#f4f1ec;color:#2b2925}
header{padding:16px 20px;background:#fff;border-bottom:1px solid #e2ddd5}h1{margin:0 0 4px;font-size:20px}header p{margin:0;color:#6d675e;font-size:14px}
section{padding:14px 20px;border-bottom:1px solid #e2ddd5}h2{font-size:16px;margin:0 0 4px}.meta{font-size:13px;color:#6d675e;margin-bottom:8px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}.pair figure{margin:0}.pair img{width:100%;display:block;border-radius:6px}
figcaption{font-size:12px;color:#6d675e;margin-top:3px}@media(max-width:700px){.pair{grid-template-columns:1fr}}
.pair.three{grid-template-columns:1fr 1fr 1fr}@media(max-width:700px){.pair.three{grid-template-columns:1fr}}.flip{background:#fdf0e1;color:#a85b10;padding:1px 6px;border-radius:8px;font-size:12px}</style></head><body>
<header><h1>เทียบภาพหน้างาน / แบบ SketchUp / โมเดล 3D</h1><p>ลำดับความน่าเชื่อถือ: ภาพหน้างาน &gt; แบบ SketchUp (ยกเว้นสีพื้น) &gt; As-Built &gt; เรนเดอร์ (บรรยากาศเท่านั้น) · ขนาดแต่ละชิ้นเทียบละเอียดใน <a href="builtins/compare.html">builtins/compare.html</a></p></header>
${brows.map(({ u, base, cam, photo, D, want }) => `<section id="${base}"><h2>${u.key} · ${u.title}</h2><div class="meta">${room(u.room)} · กล้องหันตั้งฉากเข้าหาตู้ ห่าง ${(D / 1000).toFixed(2)} ม.${D < want - 10 ? ' (ห้องแคบกว่ามุมในแบบ)' : ''} ตา +${(cam.eye / 1000).toFixed(2)} ม. FOV ${cam.fov_h}°</div>
<div class="pair ${photo ? 'three' : ''}">${photo ? `<figure><img loading="lazy" src="compare/${base}-photo.jpg" alt="photo"><figcaption>ภาพหน้างาน</figcaption></figure>` : ''}<figure><img loading="lazy" src="compare/${base}-sketchup.jpg" alt="sketchup"><figcaption>แบบ SketchUp</figcaption></figure><figure><img loading="lazy" src="compare/${base}-model.jpg" alt="model"><figcaption>โมเดล</figcaption></figure></div></section>`).join('\n')}
<header><h2>เรนเดอร์ (เทียบบรรยากาศ)</h2><p>กล้องโมเดลวางตาม render_cameras ใน data/house-data.json (ตำแหน่ง ทิศ ระดับสายตา มุมมองแนวนอน) สร้างโดย tools/check/compare.cjs · ความต่างที่เหลือดู docs/issues.md หมวด F</p></header>
${rows.map(({ c, base }) => `<section id="${base}"><h2>${base}</h2><div class="meta">${room(c.room)} · กล้อง (${c.pos.join(', ')}) มอง (${c.look.join(', ')}) ตา +${(c.eye / 1000).toFixed(2)} ม.  · FOV ${c.fov_h}° · ${c.conf === "fitted" ? `ฟิตอัตโนมัติ (r=${c.fit_score})` : "ตั้งด้วยมือ"} ${c.mirrored ? '<span class="flip">กลับซ้ายขวาแล้ว</span>' : ''}</div>
<div class="pair"><figure><img loading="lazy" src="compare/${base}-render.jpg" alt="render"><figcaption>เรนเดอร์</figcaption></figure><figure><img loading="lazy" src="compare/${base}-model.jpg" alt="model"><figcaption>โมเดล</figcaption></figure></div></section>`).join('\n')}
</body></html>`;
  fs.writeFileSync(path.join(ROOT, 'docs', 'compare.html'), html);
  console.log('ok', rows.length);
})();
