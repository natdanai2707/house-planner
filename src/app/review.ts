// Review pins: built-in units to check on site (docs/issues.md G-1 fit, G-2 drawing vs render).
// Temporary layer. To remove: delete this file, its import/calls in main.ts and #tReview / #reviewList in index.html.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { H, roomById } from '../data';
import { M } from '../geom';

export interface ReviewNote { code: string; kind: 'fit' | 'render'; text: string }
export interface ReviewPin { unit: string; label: string; notes: ReviewNote[] }

const fit = (diff: number, text: string): ReviewNote => ({
  code: `G-1 ${diff > 0 ? '+' : '−'}${Math.abs(diff)}`, kind: 'fit', text,
});
const rnd = (code: string, text: string): ReviewNote => ({ code: `G-2 ${code}`, kind: 'render', text });

export const REVIEW: ReviewPin[] = [
  { unit: 'bu_02', label: '02 ตู้กระจกห้องแต่งตัว', notes: [fit(190, 'ตู้ 2100 ช่องผนัง 2290 เหลือช่อง 190 (วางกึ่งกลาง)')] },
  { unit: 'bu_04', label: '04 ผนังทีวีห้องนั่งเล่นชั้น 2', notes: [fit(210, 'ตู้ 2750 ผนัง 2960 เหลือซ้าย 210')] },
  { unit: 'bu_05', label: '05 โต๊ะเครื่องแป้ง', notes: [fit(-33, 'ตู้ 2050 ช่อง 2017 ยาวเกิน 33 ชนตู้ 07')] },
  { unit: 'bu_06_back', label: '06 ซอกโต๊ะห้องนอนใหญ่', notes: [rnd('G5', 'แบบ: โต๊ะเข้ามุม + ตู้แขวนตัว L / render 11: ตู้เสื้อผ้าราวแขวน (render 12, 13 ตรงแบบ)')] },
  { unit: 'bu_07', label: '07 ตู้เสื้อผ้าห้องนอนใหญ่', notes: [fit(-110, 'ตู้ 2000 ช่อง 1890 เสาโค้งยื่นเลยขอบซอก 110')] },
  { unit: 'bu_08', label: '08 ผนังหัวเตียงห้องนอนใหญ่', notes: [fit(97, 'ตู้ 4000 ผนัง 4097 แผงซ้ายเกินมุม 203')] },
  { unit: 'bu_09', label: '09 ตู้เสื้อผ้าห้องนอน 2', notes: [rnd('G4', 'แบบ: ตู้กระจกลอน 1050 ข้างประตูห้องน้ำ 3 / render 18, 20: ตู้ยาวตามผนัง (เดิม 2.30 ม.)')] },
  { unit: 'bu_11', label: '11 โต๊ะห้องนอน 2', notes: [fit(-49, 'ตู้ 1250 ช่อง 1201 ยาวเกิน 49')] },
  { unit: 'bu_12', label: '12 ผนังหัวเตียงห้องนอน 2', notes: [fit(53, 'ตู้ 3550 ผนัง 3603 เหลือ 53')] },
  { unit: 'bu_13', label: '13 ชั้นลอย', notes: [
    fit(-640, 'ตู้ 3200 ผนัง 2560 ยาวเกิน 640 ตู้ขาวขวาทับเสา c10'),
    rnd('G6', 'แบบ: ท็อปโต๊ะสูง 900 / render 10: ดูต่ำกว่า ~750'),
  ] },
  { unit: 'bu_14', label: '14 ตู้เสื้อผ้าห้องนอน 1', notes: [fit(-319, 'ตู้ 3500 ผนัง 3181 ยาวเกิน 319')] },
  { unit: 'bu_16', label: '16 ครัวผนังเตา', notes: [
    fit(99, 'ตู้ 4000 ผนัง 4099 เหลือ 99'),
    rnd('G1', 'แบบ: ไม้อ่อน ใช้ไม้เข้มตามภาพหน้างาน 03 / render 04: ไม้อ่อน'),
  ] },
  { unit: 'bu_17', label: '17 ครัวผนังซิงก์', notes: [
    fit(149, 'ตู้ 2750 ผนัง 2899 เหลือ 149'),
    rnd('G7', 'แบบ: ตู้แขวน 577/898/575 / ภาพหน้างาน 02 แบ่งช่องต่างกัน (ยึดแบบ)'),
  ] },
  { unit: 'bu_18', label: '18 ตู้ห้องทานข้าว', notes: [fit(40, 'ตู้ 2500 ช่อง 2540 เหลือ 40')] },
  { unit: 'bu_20', label: '20 ผนังทีวีชั้น 1', notes: [
    fit(260, 'ตู้ 2750 ผนัง 3010 เหลือซ้าย 260'),
    rnd('G2', 'แบบ: ตู้โชว์กระจก 450 ข้างเดียว + ม้านั่งลิ้นชัก / render 01, 02: ตู้กระจกลอนสูงสองข้าง'),
  ] },
  { unit: 'bu_21', label: '21 หิ้งพระ', notes: [
    fit(-300, 'แผงหินรวม 1900 ผนัง 1600 ยื่นเลยข้างละ 150'),
    rnd('G3', 'แบบ: ไม้เข้ม + แผงหินเทา (ภาพหน้างาน 01) / render 09: ไม้อ่อน โค้งเว้า'),
  ] },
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
      const col = hasR ? '#7b3fb0' : '#c2433f';
      // box outline of the unit
      const sx = Math.abs(rx) * w + Math.abs(nx) * d, sy = Math.abs(ry) * w + Math.abs(ny) * d;
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(sx * M, h * M, sy * M));
      const box = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.85 }));
      box.position.set(cx * M, (lv + h / 2) * M, cy * M); box.renderOrder = 10;
      this.group.add(box);
      // pin label
      const el = document.createElement('div');
      el.className = 'tag tag-review' + (hasFit && hasR ? ' both' : hasR ? ' render' : ' fit');
      const codes = pin.notes.map((n) => n.code.split(' ')[1]).join(' · ');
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
