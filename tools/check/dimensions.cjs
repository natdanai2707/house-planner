// Measures the built 3D model by ray casting and compares with data/house-data.json.
// Output: docs/check-dimensions.md (tolerance ±10 mm).
const fs = require('fs'), path = require('path');
const { open, ROOT } = require('./lib.cjs');
const TOL = 10;

(async () => {
  const { browser, page, errors } = await open();
  const res = await page.evaluate(() => {
    const THREE = window.THREE, A = window.__app, H = A.hb, D = window.__data;
    const M = 0.001;
    const L = (n) => H.layers.get(n);
    const fg = (f) => (f === 'MEZZ' ? 'FL2' : f);
    const wallObjs = (f) => [L(`${fg(f)}|walls`), L(`${fg(f)}|structure`)].filter(Boolean);
    const floorObjs = [...H.layers.entries()].filter(([k]) => /\|floor$|\|stair$|^SITE/.test(k)).map(([, g]) => g);
    const ray = new THREE.Raycaster();
    const cast = (objs, x, y, z, dx, dy, dz, far = 30000) => {
      ray.set(new THREE.Vector3(x * M, z * M, y * M), new THREE.Vector3(dx, dz, dy).normalize()); ray.far = far * M;
      const h = ray.intersectObjects(objs, true); return h.length ? h[0].distance / M : null;
    };
    const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
    const span = (p, x, y, horiz) => { // data extent through (x,y) along x (horiz) or y
      const xs = [];
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
        if (horiz) { if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay)); }
        else if ((ax > x) !== (bx > x)) xs.push(ay + ((x - ax) * (by - ay)) / (bx - ax));
      }
      xs.sort((a, b) => a - b); const v = horiz ? x : y;
      for (let i = 0; i < xs.length - 1; i += 2) if (xs[i] <= v && v <= xs[i + 1]) return [xs[i], xs[i + 1]];
      return null;
    };
    const wallAt = (f, x, y, z0w) => !D.openings.some((o) => fg(o.floor) === fg(f) && o.sill <= z0w && x >= o.rect[0] - 60 && x <= o.rect[2] + 60 && y >= o.rect[1] - 60 && y <= o.rect[3] + 60) && H.colliders.some((c) => c.floor === fg(f) && !/^(fence|gate)/.test(c.id) && (c.kind === 'wall' || c.kind === 'column') && c.z0 <= z0w && c.z1 >= z0w && x >= c.rect[0] - 60 && x <= c.rect[2] + 60 && y >= c.rect[1] - 60 && y <= c.rect[3] + 60);
    const interior = (r) => {
      const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
      const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      let best = null, bd = -1;
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const x = b[0] + ((b[2] - b[0]) * i) / 12, y = b[1] + ((b[3] - b[1]) * j) / 12;
        if (!inPoly(x, y, r.polygon)) continue;
        let d = Infinity; for (let k = 0; k < r.polygon.length; k++) { const [ax, ay] = r.polygon[k], [bx, by] = r.polygon[(k + 1) % r.polygon.length]; const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)); d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }
        if (d > bd) { bd = d; best = [x, y]; }
      }
      return best;
    };
    const rooms = [];
    for (const r of D.rooms) {
      const p = interior(r); if (!p) continue;
      const z = r.level + 300;
      const lvl = cast(floorObjs, p[0], p[1], r.level + 600, 0, 0, -1, 3000);
      const row = { id: r.id, name: r.name, floor: r.floor, level: r.level, levelModel: lvl == null ? null : Math.round(r.level + 600 - lvl) };
      for (const horiz of [true, false]) {
        // try lines through the room (centre first); use the first whose both ends sit on a wall or column
        const xs = r.polygon.map((q) => q[0]), ys = r.polygon.map((q) => q[1]);
        const lo = horiz ? Math.min(...ys) : Math.min(...xs), hi = horiz ? Math.max(...ys) : Math.max(...xs);
        const offs = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9];
        let got = null, inner = false;
        for (const f of offs) {
          const c = lo + (hi - lo) * f;
          const px = horiz ? null : c, py = horiz ? c : null;
          const cand = horiz ? [r.polygon.reduce((a, q) => a, 0), c] : [c, 0];
          // a start point on this line inside the room
          const s0 = span(r.polygon, horiz ? (Math.min(...xs) + Math.max(...xs)) / 2 : c, horiz ? c : (Math.min(...ys) + Math.max(...ys)) / 2, horiz);
          if (!s0) continue;
          const mid = (s0[0] + s0[1]) / 2, P = horiz ? [mid, c] : [c, mid];
          if (!inPoly(P[0], P[1], r.polygon)) continue;
          const sp = span(r.polygon, P[0], P[1], horiz); if (!sp) continue;
          const walled = wallAt(r.floor, ...(horiz ? [sp[0] - 30, c] : [c, sp[0] - 30]), z) && wallAt(r.floor, ...(horiz ? [sp[1] + 30, c] : [c, sp[1] + 30]), z);
          if (!walled) continue;
          const WO = [L(`${fg(r.floor)}|walls`)]; // walls only: columns may stand proud of the wall face
          const a = cast(WO, P[0], P[1], z, horiz ? -1 : 0, horiz ? 0 : -1, 0);
          const b = cast(WO, P[0], P[1], z, horiz ? 1 : 0, horiz ? 0 : 1, 0);
          if (a == null || b == null) continue; // no solid behind the edge at this height (fence, low wall, void)
          const m0 = (horiz ? P[0] : P[1]) - a, m1 = (horiz ? P[0] : P[1]) + b;
          const innerWall = (m) => { const q = horiz ? [m, c] : [c, m]; return inPoly(q[0], q[1], r.polygon) && Math.min(Math.abs(m - sp[0]), Math.abs(m - sp[1])) > 150; };
          if (innerWall(m0 + (horiz ? -20 : -20)) || innerWall(m1 + 20)) { inner = true; continue; }
          got = { at: Math.round(c), data: Math.round(sp[1] - sp[0]), model: a != null && b != null ? Math.round(a + b) : null, walled: true, d0: Math.round(sp[0]), d1: Math.round(sp[1]), m0: a == null ? null : Math.round((horiz ? P[0] : P[1]) - a), m1: b == null ? null : Math.round((horiz ? P[0] : P[1]) + b) };
          break;
        }
        const sp = span(r.polygon, p[0], p[1], horiz);
        row[horiz ? 'x' : 'y'] = got ?? (sp ? { at: Math.round(horiz ? p[1] : p[0]), data: Math.round(sp[1] - sp[0]), model: null, walled: false, inner } : null);
      }
      rooms.push(row);
    }
    const ops = [];
    for (const o of D.openings) {
      const [x0, y0, x1, y1] = o.rect, vert = y1 - y0 > x1 - x0;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, zm = (o.sill + o.head) / 2;
      const W = wallObjs(o.floor);
      const a = cast(W, cx, cy, zm, vert ? 0 : -1, vert ? -1 : 0, 0, 8000), b = cast(W, cx, cy, zm, vert ? 0 : 1, vert ? 1 : 0, 0, 8000);
      const fgo = fg(o.floor), top = fgo === 'FL1' ? 4000 : 7200;
      const OP = [L(`${o.floor}|openings`)].filter(Boolean);
      // head: underside of the wall infill above, or (glass up to the roof) top of the frame
      const up = o.head < top - 20 ? cast(W, cx, cy, zm, 0, 0, 1, 8000) : null;
      const headModel = up != null ? zm + up : (() => { const d = cast(OP, cx, cy, o.head + 400, 0, 0, -1, 3000); return d == null ? null : o.head + 400 - d; })();
      const dn = cast([...W, ...floorObjs], cx, cy, zm, 0, 0, -1, 8000);
      const solidBeyond = (end, dir) => { const q = end + dir * 60; const P = vert ? [cx, q] : [q, cy]; return H.colliders.some((c) => c.floor === fgo && (c.kind === 'wall' || c.kind === 'column') && !/^(fence|gate)/.test(c.id) && c.z0 <= zm && c.z1 >= zm && P[0] >= c.rect[0] - 5 && P[0] <= c.rect[2] + 5 && P[1] >= c.rect[1] - 5 && P[1] <= c.rect[3] + 5); };
      const E0 = vert ? y0 : x0, E1 = vert ? y1 : x1, M0 = a == null ? null : (vert ? cy : cx) - a, M1 = b == null ? null : (vert ? cy : cx) + b;
      const st = (m, e, dir) => (m != null && Math.abs(m - e) <= 10 ? 'ok' : (m == null || (m - e) * dir > 30) && !solidBeyond(e, dir) ? 'open' : 'bad');
      const ends = [st(M0, E0, -1), st(M1, E1, 1)];
      ops.push({ ends, e: [vert ? y0 : x0, vert ? y1 : x1], m: [a == null ? null : Math.round((vert ? cy : cx) - a), b == null ? null : Math.round((vert ? cy : cx) + b)], id: o.id, code: o.code, floor: o.floor, op: o.operation, w: Math.round(vert ? y1 - y0 : x1 - x0), wModel: a != null && b != null ? Math.round(a + b) : null, sill: o.sill, sillModel: dn == null ? null : Math.round(zm - dn), head: o.head, headModel: headModel == null ? null : Math.round(headModel) });
    }
    const flights = [];
    for (const f of D.stair.flights) {
      const [x0, y0, x1, y1] = f.rect, n = 200, hs = [];
      for (let i = 0; i <= n; i++) {
        const t = (i + 0.5) / (n + 1);
        let x = (x0 + x1) / 2, y = (y0 + y1) / 2;
        if (f.dir === '+x') x = x0 + (x1 - x0) * t; if (f.dir === '-x') x = x1 - (x1 - x0) * t;
        if (f.dir === '+y') y = y0 + (y1 - y0) * t; if (f.dir === '-y') y = y1 - (y1 - y0) * t;
        const d = cast([L('FL1|stair'), L('MEZZ|stair')].filter(Boolean), x, y, f.to_level + 500, 0, 0, -1, 6000);
        if (d != null) hs.push(Math.round(f.to_level + 500 - d));
      }
      const levels = [...new Set(hs)].sort((a, b) => a - b);
      const top = levels.filter((v) => v > f.from_level + 5 && v <= f.to_level + 5);
      flights.push({ id: f.id, from: f.from_level, to: f.to_level, risers: f.risers, risersModel: top.length, riser: Math.round((f.to_level - f.from_level) / f.risers), levels: top });
    }
    return { rooms, ops, flights };
  });
  await browser.close();
  if (process.env.DEBUG) for (const o of res.ops) if (o.ends.includes('bad')) console.log(o.id, o.e, o.m);
  if (process.env.DEBUG) for (const r of res.rooms) for (const k of ['x','y']) { const d = r[k]; if (d && d.walled && !(d.model != null && Math.abs(d.model - d.data) <= 10)) console.log(r.id, k, JSON.stringify(d)); }
  if (errors.length) console.error(errors);
  const ok = (a, b) => a != null && b != null && Math.abs(a - b) <= TOL;
  const mark = (a, b) => (ok(a, b) ? 'ผ่าน' : 'ไม่ผ่าน');
  let pass = 0, fail = 0, na = 0; const fails = [];
  const L = [];
  L.push('# ตรวจมิติ: โมเดล 3D เทียบ data/house-data.json', '',
    'สร้างโดย `tools/check/dimensions.cjs` วัดจากโมเดลจริงในเบราว์เซอร์ด้วยการยิง ray (ไม่อ่านค่าจากไฟล์ข้อมูลโดยตรง) ยอมให้คลาด ±10 มม.', '',
    '- ห้อง: ยิงจากในห้องที่ระดับพื้น +0.30 ไปหาผนัง/เสา ทั้งแกน X และ Y เทียบกับความกว้างรูปห้องในข้อมูลตามเส้นเดียวกัน ด้านที่ไม่มีผนังกั้น (ห้องเปิดต่อกัน ระเบียง) ไม่วัด',
    '- ระดับพื้น: ยิงลงจากกลางห้อง', '- ช่องเปิด: ความกว้างช่องผนัง ระดับขอบล่าง (sill) และขอบบน (head) จากผนังจริงที่เจาะ', '- บันได: นับลูกตั้งจากความสูงลูกนอนที่วัดได้ตามแนวบันได', '');
  const S = { rooms: [], ops: [], st: [] };
  for (const r of res.rooms) {
    const lv = ok(r.level, r.levelModel); lv ? pass++ : (fail++, fails.push(`ระดับ ${r.name}`));
    const cells = [r.x, r.y].map((d, i) => {
      if (!d) return ['-', '-', '-'];
      if (!d.walled) { na++; return [d.data, d.model ?? '-', d.inner ? 'ไม่วัด (มีผนังภายในห้อง)' : 'ไม่วัด (ไม่มีผนังกั้น)']; }
      const k = ok(d.data, d.model); k ? pass++ : (fail++, fails.push(`${r.name} แกน ${i ? 'Y' : 'X'} ${d.data} / ${d.model}`));
      return [d.data, d.model ?? '-', k ? 'ผ่าน' : 'ไม่ผ่าน'];
    });
    S.rooms.push(`| ${r.name} | ${r.floor} | ${r.level} | ${r.levelModel ?? '-'} | ${lv ? 'ผ่าน' : 'ไม่ผ่าน'} | ${cells[0].join(' | ')} | ${cells[1].join(' | ')} |`);
  }
  for (const o of res.ops) {
    const wst = o.ends.includes('bad') ? 'ไม่ผ่าน' : o.ends.includes('open') ? 'ไม่วัด (ติดช่องเปิดอื่น/ไม่มีผนังข้าง)' : 'ผ่าน';
    if (wst === 'ผ่าน') pass++; else if (wst === 'ไม่ผ่าน') fail++; else na++;
    const st = [[o.sill, o.sillModel], [o.head, o.headModel]].map(([a, b]) => { const k = ok(a, b); k ? pass++ : (fail++); return k ? 'ผ่าน' : 'ไม่ผ่าน'; });
    if (wst === 'ไม่ผ่าน' || st.includes('ไม่ผ่าน')) fails.push(`${o.code} (${o.id})`);
    S.ops.push(`| ${o.code} | ${o.id} | ${o.op} | ${o.w} | ${o.wModel ?? '-'} | ${wst} | ${o.sill} | ${o.sillModel ?? '-'} | ${st[0]} | ${o.head} | ${o.headModel ?? '-'} | ${st[1]} |`);
  }
  for (const f of res.flights) {
    const k = f.risers === f.risersModel; k ? pass++ : (fail++, fails.push(`บันได ${f.id}`));
    S.st.push(`| ${f.id} | ${f.from} → ${f.to} | ${f.risers} | ${f.risersModel} | ${f.riser} | ${k ? 'ผ่าน' : 'ไม่ผ่าน'} |`);
  }
  L.push(`**สรุป: ผ่าน ${pass} · ไม่ผ่าน ${fail} · ไม่วัด ${na}**`, '');
  if (fails.length) L.push('รายการไม่ผ่าน: ' + fails.join(', '), '');
  L.push('## ห้อง', '', '| ห้อง | ชั้น | ระดับตามแบบ | ระดับโมเดล | ผล | X ตามแบบ | X โมเดล | ผล | Y ตามแบบ | Y โมเดล | ผล |', '|---|---|---|---|---|---|---|---|---|---|---|', ...S.rooms, '');
  L.push('## ประตู หน้าต่าง', '', '| รหัส | id | การเปิด | กว้างตามแบบ | กว้างโมเดล | ผล | sill ตามแบบ | sill โมเดล | ผล | head ตามแบบ | head โมเดล | ผล |', '|---|---|---|---|---|---|---|---|---|---|---|---|', ...S.ops, '');
  L.push('## บันได (A-40)', '', '| ช่วง | ระดับ | ลูกตั้งตามแบบ | ลูกตั้งโมเดล | สูงลูกตั้ง | ผล |', '|---|---|---|---|---|---|', ...S.st, '');
  fs.writeFileSync(path.join(ROOT, 'docs', 'check-dimensions.md'), L.join('\n'));
  console.log(`pass ${pass} fail ${fail} na ${na}`); console.log(fails.join('\n'));
})();
