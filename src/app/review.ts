// Review pins: built-in units to check on site (docs/issues.md G-1 fit, G-2 drawing vs render).
// Temporary layer. To remove: delete this file, its import/calls in main.ts and #tReview / #reviewList in index.html.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { H, roomById } from '../data';
import { M } from '../geom';

export interface ReviewNote { code: string; kind: 'fit' | 'gap' | 'render'; text: string }
export interface ReviewPin { unit: string; label: string; notes: ReviewNote[] }

const fit = (diff: number, text: string): ReviewNote => ({
  code: diff ? `G-1 ${diff > 0 ? '+' : '−'}${Math.abs(diff)}` : 'G-1 ตรวจ', kind: 'fit', text,
});
const gap = (left: number, text: string): ReviewNote => ({ code: `เหลือ ${left}`, kind: 'gap', text });

export const REVIEW: ReviewPin[] = [
  // re-checked in 3D by tools/check/fit.py; see docs/builtins/fit-recheck.md
  // owner decisions: 14 and 16 as drawn; every drawing vs render item (G-2) as drawn, the renders are not the latest
  { unit: 'bu_02', label: '02 ตู้กระจกห้องแต่งตัว', notes: [gap(190, 'วางได้ ผนังยาวกว่าตู้ 190 วางกึ่งกลาง ต้องเลือกแผงปิดข้างละ 95 หรือชิดข้างใดข้างหนึ่ง')] },
  { unit: 'bu_04', label: '04 ผนังทีวีห้องนั่งเล่นชั้น 2', notes: [gap(210, 'วางได้ ผนังยาวกว่าตู้ 210 ตอนนี้ชิดปลายขวา เหลือซ้าย 210 (แบบมีแผงไม้อ่อน ไม่มีตัวเลข)')] },
  { unit: 'bu_08', label: '08 ผนังหัวเตียงห้องนอนใหญ่', notes: [fit(0, 'วางได้ ไม่ชนอะไร ข้อสังเกตเดียว: โต๊ะข้างเตียงขวาอยู่ห่างแนวกระจก D13 300 และอยู่หน้าบานฝั่งตะวันตก 400 ถ้าบานที่เลื่อนเปิดเป็นฝั่งตะวันตก ช่องเดินเหลือราว 750')] },
  { unit: 'bu_13', label: '13 ชั้นลอย', notes: [fit(0, 'วางได้ แต่บันไดขึ้นชั้น 2 ในแบบห่างผนัง 500 ตู้ลึก 600 จึงเลื่อนบันไดไปทางตะวันออก 100 ตรวจหน้างาน')] },
  { unit: 'bu_17', label: '17 ครัวผนังซิงก์', notes: [gap(149, 'วางได้ ผนังยาวกว่าตู้ 149 ต้องเลือกแผงปิด')] },
  { unit: 'bu_20', label: '20 ผนังทีวีชั้น 1', notes: [gap(260, 'วางได้ ผนังยาวกว่าตู้ 260 ชิดปลายขวา เหลือซ้าย 260 (แผงไม้แคบในแบบ ไม่มีตัวเลข)')] },
];

export class Review {
  group = new THREE.Group();
  pins: { pin: ReviewPin; floor: string; room: string; z0: number; obj: CSS2DObject; box: THREE.LineSegments; el: HTMLElement }[] = [];
  constructor(onOpen: (room: string) => void) {
    this.group.name = 'review';
    for (const pin of REVIEW) {
      const u = H.builtin_units?.find((x) => x.id === pin.unit) as any; if (!u) continue;
      const room = roomById(u.room); if (!room) continue;
      const [ox, oy] = u.anchor.origin, [rx, ry] = u.anchor.right, nx = -ry, ny = rx;
      const { w, h } = u.overall; const d = Math.min(u.overall.d, 700);
      const lv = room.level;
      const cx = ox + rx * w / 2 + nx * d / 2, cy = oy + ry * w / 2 + ny * d / 2;
      const hasFit = pin.notes.some((n) => n.kind === 'fit'), hasR = pin.notes.some((n) => n.kind === 'render');
      const hasGap = !hasFit && pin.notes.some((n) => n.kind === 'gap');
      const col = hasR && !hasFit && !hasGap ? '#7b3fb0' : hasFit ? '#c2433f' : '#b86e18';
      // box outline of the unit
      const sx = Math.abs(rx) * w + Math.abs(nx) * d, sy = Math.abs(ry) * w + Math.abs(ny) * d;
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(sx * M, h * M, sy * M));
      const box = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.85 }));
      box.position.set(cx * M, (lv + h / 2) * M, cy * M); box.renderOrder = 10;
      this.group.add(box);
      // pin label
      const el = document.createElement('div');
      const k1 = hasFit ? 'fit' : hasGap ? 'gap' : '';
      el.className = 'tag tag-review ' + (k1 && hasR ? 'both-' + k1 : k1 || 'render');
      const codes = pin.notes.map((n) => n.code.replace(/^G-[12] /, '')).join(' · ');
      el.innerHTML = `<b>${pin.label.split(' ')[0]}</b><span class="c">${codes}</span><div class="rv-body"><b>${pin.label}</b>${pin.notes
        .map((n) => `<p><em class="${n.kind}">${n.code}</em> ${n.text}</p>`).join('')}</div>`;
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => { e.stopPropagation(); const was = el.classList.contains('open'); this.closeAll(); if (!was) { el.classList.add('open'); onOpen(u.room); } });
      const obj = new CSS2DObject(el);
      obj.position.set(cx * M, (lv + Math.min(h, 2200) + 250) * M, cy * M);
      this.group.add(obj);
      this.pins.push({ pin, floor: room.floor === 'MEZZ' ? 'FL2' : room.floor, room: u.room, z0: lv, obj, box, el });
    }
  }
  closeAll() { for (const p of this.pins) p.el.classList.remove('open'); }
  open(unit: string) { this.closeAll(); this.pins.find((p) => p.pin.unit === unit)?.el.classList.add('open'); }
  refresh(on: boolean, floorOk: (f: string) => boolean, cut: number) {
    this.group.visible = on;
    for (const p of this.pins) { const v = on && floorOk(p.floor) && p.z0 < cut; p.obj.visible = v; p.box.visible = v; p.el.style.display = v ? '' : 'none'; }
  }
}
