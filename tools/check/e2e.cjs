// Step 3.6 end-to-end tests (Playwright). Needs `npm run build && npx vite preview --port 4173` running.
// Writes docs/tests/e2e-results.md and screenshots in docs/tests/.
const fs = require('fs'), path = require('path');
const { open, ROOT } = require('./lib.cjs');
const OUT = path.join(ROOT, 'docs', 'tests');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail); };
// sample right after the app's own frame (inside rAF) so the WebGL buffer is not already cleared (read back blank -> diff 0)
const canvasSig = (page) => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
  const c = document.querySelector('#c'); const t = document.createElement('canvas'); t.width = 64; t.height = 40;
  const g = t.getContext('2d'); g.drawImage(c, 0, 0, 64, 40); res(Array.from(g.getImageData(0, 0, 64, 40).data));
})));
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const tick = (page, ms = 700) => page.waitForTimeout(ms);
const items = (page) => page.evaluate(() => window.__app.furn.items.length);
// model point (mm, z up) -> screen px
const scr = (page, x, y, z) => page.evaluate(([x, y, z]) => {
  const v = new window.THREE.Vector3(x / 1000, z / 1000, y / 1000).project(window.__cam());
  const r = document.querySelector('#c').getBoundingClientRect();
  return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
}, [x, y, z]);
// Library buttons start a placement (since 171889d): the piece is added where the floor is clicked next.
const placeIn = async (page, roomId, touch = false) => {
  const c = await page.evaluate((id) => {
    const r = window.__data.rooms.find((q) => q.id === id), p = r.polygon;
    return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length, r.level];
  }, roomId);
  const [sx, sy] = await scr(page, c[0], c[1], c[2]);
  // the library panel slides shut after the pick (phone): wait until the canvas itself is under the point
  await page.waitForFunction(([x, y]) => document.elementFromPoint(x, y)?.id === 'c', [sx, sy], { timeout: 5000 });
  if (touch) await page.touchscreen.tap(sx, sy); else await page.mouse.click(sx, sy);
  await tick(page, 500);
};

(async () => {
  // ---------- desktop ----------
  let { browser, page, errors } = await open({ width: 1400, height: 900 });
  // 1) section cut per floor, in 3D and plan
  for (const view of ['iso', 'plan']) {
    await page.click(`#views button[data-view="${view}"]`); await tick(page);
    const sig = {};
    for (const f of ['ALL', 'FL1', 'FL2']) {
      await page.click(`#floors button[data-floor="${f}"]`); await tick(page, 1200);
      const st = await page.evaluate(() => ({ floor: window.__app.S.floor, cut: window.__app.S.cut, slider: document.querySelector('#cut').value }));
      sig[st.floor] = await canvasSig(page);
      await page.screenshot({ path: path.join(OUT, `cut-${view}-${st.floor}.png`) });
      const want = { FL1: 1600, FL2: 5200, ALL: 9500 }[st.floor];
      ok(`ตัดชั้น ${view} ${f}`, st.cut === want && Number(st.slider) === want, `floor=${st.floor} cut=${st.cut}`);
    }
    if (sig.FL1 && sig.FL2) ok(`ภาพตัดชั้น 1 ต่างจากชั้น 2 (${view})`, diff(sig.FL1, sig.FL2) > 2, `diff=${diff(sig.FL1, sig.FL2).toFixed(1)}`);
  }
  // slider cut at an arbitrary height clips geometry: compare 2400 vs 9500
  await page.click('#views button[data-view="iso"]'); await page.click('#floors button[data-floor="ALL"]'); await tick(page, 1000);
  const full = await canvasSig(page);
  await page.$eval('#cut', (el) => { el.value = '2400'; el.dispatchEvent(new Event('input')); }); await tick(page, 1000);
  ok('สไลเดอร์ตัดที่ 2400 มม. เปลี่ยนภาพ', diff(full, await canvasSig(page)) > 2);
  await page.screenshot({ path: path.join(OUT, 'cut-slider-2400.png') });

  // 2) add / delete / drag furniture (plan FL1, living room)
  await page.click('#views button[data-view="plan"]'); await page.click('#floors button[data-floor="FL1"]'); await tick(page, 1000);
  await page.evaluate(() => { const A = window.__app; A.S.room = 'fl1_living'; A.renderRoomPanel(); });
  const n0 = await items(page);
  await page.click('#cats button >> nth=0'); await page.click('#lib button >> nth=0'); await tick(page, 300);
  await placeIn(page, 'fl1_living');
  const n1 = await items(page);
  ok('เพิ่มเฟอร์นิเจอร์จากคลัง', n1 === n0 + 1, `${n0} → ${n1}`);
  const added = await page.evaluate(() => { const it = window.__app.furn.items.at(-1); return { id: it.id, x: it.x, y: it.y, room: it.room, level: window.__app.furn.level(it) }; });
  // drag the selected piece: item centre to screen, then 1000 mm east / 500 mm south in model space
  const itemsBefore = await page.evaluate(() => window.__app.furn.items.map((i) => ({ id: i.id, x: i.x, y: i.y })));
  await page.evaluate((id) => window.__app.select(id), added.id);
  const h = await page.evaluate((id) => window.__app.furn.byId(id).h, added.id);
  const a = await scr(page, added.x, added.y, added.level + h);
  const b = await scr(page, added.x + 1000, added.y + 500, added.level + h);
  await page.mouse.move(a[0], a[1]); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(a[0] + ((b[0] - a[0]) * i) / 10, a[1] + ((b[1] - a[1]) * i) / 10); await page.waitForTimeout(40); }
  await page.mouse.up(); await tick(page);
  // the picked item is whatever is on top under the cursor (may be an existing piece); check the selected one
  const sel = await page.evaluate(() => window.__app.furn.selected);
  const before = sel === added.id ? added : await page.evaluate(([id, items]) => items.find((i) => i.id === id), [sel, itemsBefore]);
  const moved = await page.evaluate((id) => { const it = window.__app.furn.byId(id); return { x: it.x, y: it.y }; }, sel);
  const dx = moved.x - before.x, dy = moved.y - before.y;
  // snap: 50 mm grid, except an axis flushed against a wall/built-in face within 150 mm (furniture.ts snap)
  ok('ลากย้ายเฟอร์นิเจอร์ (สแนป 50 มม. หรือชิดผิวผนัง/ตู้)', Math.hypot(dx, dy) > 300 && (moved.x % 50 === 0 || moved.y % 50 === 0), `${sel} Δ ${dx}, ${dy} มม. ที่ (${moved.x}, ${moved.y})`);
  await page.screenshot({ path: path.join(OUT, 'drag.png') });
  // undo restores the position
  await page.click('#btnUndo'); await tick(page, 300);
  const un = await page.evaluate((id) => { const it = window.__app.furn.byId(id); return it && { x: it.x, y: it.y }; }, sel);
  ok('ย้อนกลับ (undo) หลังลาก', un && un.x === before.x && un.y === before.y && Math.hypot(dx, dy) > 0, JSON.stringify(un));
  await page.click('#btnRedo'); await tick(page, 300);
  // delete from editor
  await page.evaluate((id) => window.__app.select(id), added.id);
  await page.click('#editor button[data-a="del"]'); await tick(page, 300);
  ok('ลบเฟอร์นิเจอร์', (await items(page)) === n0, `${await items(page)} ชิ้น`);

  // 3) save / load (layouts in localStorage) + reload persistence
  await page.click('#lib button >> nth=0'); await tick(page, 300);
  await placeIn(page, 'fl1_living');
  const nSaved = await items(page);
  await page.click('#btnFile'); await page.fill('#layoutName', 'ทดสอบ'); await page.click('#btnSave'); await tick(page, 300);
  ok('บันทึกเลย์เอาต์', (await page.$$eval('#layouts li', (l) => l.map((x) => x.textContent).join('|'))).includes('ทดสอบ'));
  await page.click('#btnReset'); await tick(page, 300);
  const nReset = await items(page);
  await page.click('#layouts button[data-load="ทดสอบ"]'); await tick(page, 300);
  ok('เปิดเลย์เอาต์ที่บันทึก', (await items(page)) === nSaved && nReset !== nSaved, `reset ${nReset} → load ${await items(page)}`);
  const snap = await page.evaluate(() => JSON.stringify(window.__app.furn.items));
  await page.reload(); await page.waitForFunction(() => window.__app); await tick(page, 1200);
  ok('รีโหลดหน้าแล้วเลย์เอาต์ล่าสุดยังอยู่', (await page.evaluate(() => JSON.stringify(window.__app.furn.items))) === snap);
  // export JSON → import JSON round trip
  await page.click('#btnFile');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  const p = path.join(OUT, 'export.json'); await dl.saveAs(p);
  await page.click('#btnReset'); await tick(page, 200);
  await page.setInputFiles('#fileIn', p); await tick(page, 500);
  ok('ส่งออกแล้วนำเข้า JSON ได้เหมือนเดิม', (await page.evaluate(() => JSON.stringify(window.__app.furn.items))) === snap);
  fs.unlinkSync(p);
  await page.keyboard.press('Escape');

  // 4) three views
  for (const v of ['iso', 'plan', 'walk']) {
    await page.click(`#views button[data-view="${v}"]`); await tick(page, 1500);
    const st = await page.evaluate(() => window.__app.S.view);
    await page.screenshot({ path: path.join(OUT, `view-${v}.png`) });
    ok(`มุมมอง ${v}`, st === v);
  }
  // walk: keyboard moves the eye
  const p0 = await page.evaluate(() => window.__cam().position.toArray());
  // held 8 s: the software renderer runs walk mode at ~1 fps with dt capped at 0.05 s, so 5 s was only a few frames
  await page.keyboard.down('w'); await page.waitForTimeout(8000); await page.keyboard.up('w'); await tick(page, 300);
  const p1 = await page.evaluate(() => window.__cam().position.toArray());
  ok('เดินด้วยปุ่ม W', Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.3, `${(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) * 1000).toFixed(0)} มม.`);
  // 5) time of day + interior lights
  await page.keyboard.press('Escape'); await page.click('#views button[data-view="iso"]'); await tick(page, 800);
  await page.click('#lbToggle');
  const day = await canvasSig(page);
  await page.click('#lightBox .ticks i:nth-child(4)'); await tick(page, 800);
  const night = await page.evaluate(() => ({ on: window.__app.lights.on, n: window.__app.lights.fixtures.length, t: document.querySelector('#todVal').textContent }));
  ok('สไลเดอร์เวลา: กลางคืนเปิดไฟอัตโนมัติ', night.on && night.n >= 50 && night.t.includes('กลางคืน') && diff(day, await canvasSig(page)) > 2, JSON.stringify(night));
  await page.click('#lightMode button[data-m="off"]'); await tick(page, 300);
  ok('ปิดไฟภายในได้', await page.evaluate(() => !window.__app.lights.on));
  await page.click('#lightBox .ticks i:nth-child(2)'); await tick(page, 300);
  ok('ไม่มี error ใน console (desktop)', errors.length === 0, errors.join(' | '));
  await browser.close();

  // ---------- 390 px phone ----------
  ({ browser, page, errors } = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }));
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok('390px ไม่มีสกรอลล์แนวนอน', ov.sw <= ov.cw, `${ov.sw}/${ov.cw}`);
  const vis = await page.evaluate(() => ['#views', '#floors', '#roomSel', '#btnFile', '#cut', '#openLeft', '#openRight'].map((s) => {
    const r = document.querySelector(s).getBoundingClientRect(); return [s, r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1];
  }));
  ok('390px ปุ่มหลักอยู่ในจอครบ', vis.every((v) => v[1]), vis.filter((v) => !v[1]).map((v) => v[0]).join(','));
  await page.screenshot({ path: path.join(OUT, 'mobile-390-iso.png') });
  await page.tap('#openLeft'); await tick(page, 500);
  ok('390px เปิดคลังเฟอร์นิเจอร์', await page.$eval('#left', (e) => e.classList.contains('open')));
  await page.screenshot({ path: path.join(OUT, 'mobile-390-lib.png') });
  const m0 = await items(page);
  await page.tap('#lib button >> nth=0'); await tick(page, 500);
  await placeIn(page, 'fl1_living', true);
  ok('390px เพิ่มเฟอร์นิเจอร์ด้วยการแตะ', (await items(page)) === m0 + 1);
  await page.tap('#views button[data-view="plan"]'); await tick(page, 1200);
  await page.screenshot({ path: path.join(OUT, 'mobile-390-plan.png') });
  await page.tap('#views button[data-view="walk"]'); await tick(page, 1200);
  ok('390px โหมดเดินมีจอยสติ๊ก', await page.$eval('#joy', (e) => getComputedStyle(e).display !== 'none'));
  await page.screenshot({ path: path.join(OUT, 'mobile-390-walk.png') });
  ok('ไม่มี error ใน console (390px)', errors.length === 0, errors.join(' | '));
  await browser.close();

  const pass = results.filter((r) => r.pass).length;
  const md = [`# ผลทดสอบ E2E (ขั้นที่ 3.6)`, '', `รันด้วย \`npm run test:e2e\` (Playwright + Chromium) · ผ่าน ${pass}/${results.length}`, '',
    '| ผล | รายการ | รายละเอียด |', '|---|---|---|',
    ...results.map((r) => `| ${r.pass ? '✅' : '❌'} | ${r.name} | ${String(r.detail).replace(/\|/g, '/')} |`), '',
    'ภาพหน้าจอ: `cut-*.png` (ตัดชั้น), `drag.png`, `view-*.png`, `mobile-390-*.png` ในโฟลเดอร์นี้'].join('\n');
  fs.writeFileSync(path.join(OUT, 'e2e-results.md'), md + '\n');
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
