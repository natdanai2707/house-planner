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
.flip{background:#fdf0e1;color:#a85b10;padding:1px 6px;border-radius:8px;font-size:12px}</style></head><body>
<header><h1>เทียบเรนเดอร์ / โมเดล 3D</h1><p>กล้องโมเดลวางตาม render_cameras ใน data/house-data.json (ตำแหน่ง ทิศ ระดับสายตา มุมมองแนวนอน) สร้างโดย tools/check/compare.cjs · เรนเดอร์ 11-13 กลับซ้ายขวาให้ตรงแปลนแล้ว · ความต่างที่เหลือดู docs/issues.md หมวด F</p></header>
${rows.map(({ c, base }) => `<section id="${base}"><h2>${base}</h2><div class="meta">${room(c.room)} · กล้อง (${c.pos.join(', ')}) มอง (${c.look.join(', ')}) ตา +${(c.eye / 1000).toFixed(2)} ม.  · FOV ${c.fov_h}° · ${c.conf === "fitted" ? `ฟิตอัตโนมัติ (r=${c.fit_score})` : "ตั้งด้วยมือ"} ${c.mirrored ? '<span class="flip">กลับซ้ายขวาแล้ว</span>' : ''}</div>
<div class="pair"><figure><img loading="lazy" src="compare/${base}-render.jpg" alt="render"><figcaption>เรนเดอร์</figcaption></figure><figure><img loading="lazy" src="compare/${base}-model.jpg" alt="model"><figcaption>โมเดล</figcaption></figure></div></section>`).join('\n')}
</body></html>`;
  fs.writeFileSync(path.join(ROOT, 'docs', 'compare.html'), html);
  console.log('ok', rows.length);
})();
