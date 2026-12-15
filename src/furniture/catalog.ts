// Parametric loose furniture. Each builder makes a Group in metres, origin at centre-bottom,
// front facing +Z (plan +y). w = width (x), d = depth (z), h = height.
import * as THREE from 'three';
import { CLIP } from '../materials';

const mcache = new Map<string, THREE.MeshStandardMaterial>();
export function fmat(hex: string, rough = 0.8, metal = 0, opacity = 1) {
  const k = `${hex}|${rough}|${metal}|${opacity}`;
  let m = mcache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, transparent: opacity < 1, opacity });
    m.clippingPlanes = CLIP.global; m.clipShadows = true; mcache.set(k, m);
  }
  return m;
}
const shade = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

function box(g: THREE.Group, m: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number) {
  if (w <= 0 || h <= 0 || d <= 0) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(cx, cy, cz); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); return mesh;
}
function cyl(g: THREE.Group, m: THREE.Material, cx: number, cy: number, cz: number, r: number, h: number, r2 = r, seg = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, seg), m);
  mesh.position.set(cx, cy, cz); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); return mesh;
}
function sph(g: THREE.Group, m: THREE.Material, cx: number, cy: number, cz: number, r: number, sy = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
  mesh.scale.y = sy; mesh.position.set(cx, cy, cz); mesh.castShadow = true; g.add(mesh); return mesh;
}
function legs(g: THREE.Group, m: THREE.Material, w: number, d: number, h: number, t = 0.04, inset = 0.05) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, m, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), t, h, t);
}

type Builder = (w: number, d: number, h: number, c: string, opt?: Record<string, number>) => THREE.Group;
export interface CatalogItem { type: string; category: string; label: string; w: number; d: number; h: number; color: string; build: Builder; }

const WOOD = '#C9AE88', DARK = '#3a332c';

const sofa: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fmat(c, 1);
  box(g, fmat(DARK), 0, 0.05, 0, w - 0.1, 0.1, d - 0.1);
  box(g, f, 0, 0.27, 0.05, w - 0.3, 0.34, d - 0.15);
  box(g, f, 0, h / 2 + 0.05, -d / 2 + 0.11, w, h - 0.1, 0.22);
  box(g, f, -w / 2 + 0.11, 0.33, 0, 0.22, 0.46, d); box(g, f, w / 2 - 0.11, 0.33, 0, 0.22, 0.46, d);
  const n = Math.max(1, Math.round((w - 0.3) / 0.7));
  for (let i = 0; i < n; i++) box(g, fmat(shade(c, 1.04), 1), -w / 2 + 0.15 + (w - 0.3) * (i + 0.5) / n, 0.5, 0.05, (w - 0.3) / n - 0.02, 0.12, d - 0.35);
  return g;
};
const sofaL: Builder = (w, d, h, c) => {
  const g = sofa(w, Math.min(d, 0.95), h, c); g.children.forEach((o) => (o.position.z -= (d - Math.min(d, 0.95)) / 2));
  const f = fmat(c, 1); const ch = d - 0.95; if (ch > 0.2) { box(g, f, w / 2 - 0.45, 0.27, d / 2 - ch / 2, 0.9, 0.34, ch); box(g, f, w / 2 - 0.11, 0.33, d / 2 - ch / 2, 0.22, 0.46, ch); }
  return g;
};
const armchair: Builder = (w, d, h, c) => sofa(w, d, h, c);
const armchairRound: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fmat(c, 1); const r = Math.min(w, d) / 2;
  cyl(g, f, 0, 0.22, 0, r, 0.44); const back = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h - 0.44, 24, 1, true, Math.PI * 0.6, Math.PI * 0.8), f);
  back.position.set(0, 0.44 + (h - 0.44) / 2, 0); back.material.side = THREE.DoubleSide; g.add(back); return g;
};
const bed: Builder = (w, d, h, c) => {
  const g = new THREE.Group();
  box(g, fmat(WOOD, 0.6), 0, 0.15, 0, w, 0.3, d);
  box(g, fmat('#f1eee8', 1), 0, 0.4, 0.05, w - 0.06, 0.22, d - 0.12);
  box(g, fmat(c, 1), 0, 0.53, d * 0.2, w - 0.02, 0.04, d * 0.6);
  box(g, fmat(WOOD, 0.6), 0, 0.55, -d / 2 + 0.04, w, 1.1, 0.08);
  for (const s of [-1, 1]) box(g, fmat('#faf8f5', 1), s * w / 4, 0.58, -d / 2 + 0.3, w / 2 - 0.12, 0.14, 0.4);
  return g;
};
const table: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.5), 0, h - 0.02, 0, w, 0.04, d); legs(g, fmat(DARK, 0.5), w, d, h - 0.04); return g; };
const tablePedestal: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); box(g, fmat(c, 0.5), 0, h - 0.02, 0, w, 0.04, d);
  for (const s of [-1, 1]) cyl(g, fmat(shade(c, 0.95), 0.6), s * w * 0.28, (h - 0.04) / 2, 0, 0.18, h - 0.04, 0.16, 32);
  return g;
};
const roundTable: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 0.5), 0, h - 0.02, 0, w / 2, 0.04); cyl(g, fmat(DARK), 0, (h - 0.04) / 2, 0, 0.03, h - 0.04); cyl(g, fmat(DARK), 0, 0.01, 0, 0.18, 0.02); return g; };
const chair: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fmat(c, 1);
  box(g, f, 0, 0.45, 0, w, 0.06, d); legs(g, fmat(WOOD, 0.6), w, d, 0.42, 0.03, 0.04);
  box(g, f, 0, 0.45 + (h - 0.45) / 2, -d / 2 + 0.03, w, h - 0.45, 0.05); return g;
};
const chairRow: Builder = (w, d, h, c, o) => {
  const g = new THREE.Group(); const n = Math.max(1, Math.round(o?.count ?? 3)); const cw = Math.min(0.55, w / n - 0.05);
  for (let i = 0; i < n; i++) { const ch = chair(cw, d, h, c); ch.position.x = -w / 2 + (w * (i + 0.5)) / n; g.add(ch); }
  return g;
};
const stool: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 1), 0, h / 2, 0, w / 2, h); return g; };
const bench: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 1), 0, h - 0.06, 0, w, 0.12, d); legs(g, fmat(DARK), w, d, h - 0.12, 0.04); return g; };
const cabinet: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); box(g, fmat(c, 0.6), 0, h / 2 + 0.05, 0, w, h - 0.1, d); box(g, fmat(DARK), 0, 0.025, 0, w - 0.06, 0.05, d - 0.06);
  const n = Math.max(1, Math.round(w / 0.5));
  for (let i = 1; i < n; i++) box(g, fmat(DARK), -w / 2 + (w * i) / n, h / 2 + 0.05, d / 2 + 0.001, 0.004, h - 0.14, 0.004);
  return g;
};
const shelf: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.6); const n = Math.max(2, Math.round(h / 0.35));
  for (let i = 0; i <= n; i++) box(g, m, 0, 0.01 + (h - 0.02) * i / n, 0, w, 0.02, d);
  box(g, m, -w / 2 + 0.01, h / 2, 0, 0.02, h, d); box(g, m, w / 2 - 0.01, h / 2, 0, 0.02, h, d); return g;
};
const rug: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 1), 0, 0.005, 0, w, 0.01, d); return g; };
const rugRound: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 1), 0, 0.005, 0, w / 2, 0.01, w / 2, 40); return g; };
const floorLamp: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); cyl(g, fmat(DARK, 0.4, 0.5), 0, 0.01, 0, 0.15, 0.02); cyl(g, fmat(DARK, 0.4, 0.5), 0, h / 2, 0, 0.012, h);
  const shadeM = new THREE.MeshStandardMaterial({ color: c, emissive: '#ffd9a0', emissiveIntensity: 0.6 }); shadeM.clippingPlanes = CLIP.global;
  cyl(g, shadeM, 0, h - 0.15, 0, w / 2, 0.28, w / 2.6); return g;
};
const tableLamp: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); cyl(g, fmat('#d9d2c6'), 0, h * 0.25, 0, w * 0.2, h * 0.5);
  const shadeM = new THREE.MeshStandardMaterial({ color: c, emissive: '#ffd9a0', emissiveIntensity: 0.7 }); shadeM.clippingPlanes = CLIP.global;
  cyl(g, shadeM, 0, h * 0.7, 0, w / 2, h * 0.45, w / 2); return g;
};
const plant: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); cyl(g, fmat('#d9d2c6', 0.8), 0, 0.18, 0, w * 0.35, 0.36, w * 0.4);
  const leaf = fmat(c, 0.9); cyl(g, fmat('#6b5a45'), 0, h * 0.45, 0, 0.02, h * 0.6);
  sph(g, leaf, 0, h * 0.72, 0, w / 2, (h * 0.55) / w); sph(g, leaf, w * 0.15, h * 0.55, 0.05, w * 0.3); return g;
};
const tv: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat('#111', 0.2), 0, h / 2, 0, w, h, d); return g; };
const fridge: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.3, 0.3), 0, h / 2, 0, w, h, d); box(g, fmat('#000'), 0, h * 0.62, d / 2 + 0.002, w - 0.02, 0.004, 0.004); return g; };
const washer: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.4), 0, h / 2, 0, w, h, d); const door = cyl(g, fmat('#333', 0.2), 0, h * 0.45, d / 2, w * 0.3, 0.02); door.rotation.x = Math.PI / 2; return g; };
const aircon: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.4), 0, h / 2, 0, w, h, d); return g; };
const car: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const body = fmat(c, 0.3, 0.4); const glass = fmat('#22303a', 0.1, 0.2);
  box(g, body, 0, 0.45, 0, w, 0.55, d); box(g, glass, 0, 0.95, -d * 0.05, w * 0.9, h - 0.95 - 0.02, d * 0.5);
  box(g, body, 0, h - 0.03, -d * 0.05, w * 0.88, 0.06, d * 0.48);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wh = cyl(g, fmat('#151515', 0.6), sx * (w / 2 - 0.12), 0.32, sz * (d / 2 - 0.65), 0.32, 0.22, 0.32, 20); wh.rotation.z = Math.PI / 2; }
  return g;
};
const desk: Builder = (w, d, h, c) => { const g = table(w, d, h, c); box(g, fmat(c, 0.5), w / 2 - 0.22, (h - 0.04) / 2, 0, 0.4, h - 0.04, d - 0.04); return g; };
const lounge: Builder = (w, d, h, c) => { const g = new THREE.Group(); const f = fmat(c, 1); box(g, f, 0, 0.2, 0.1, w, 0.18, d - 0.2); const b = box(g, f, 0, 0.45, -d / 2 + 0.25, w, 0.6, 0.12)!; b.rotation.x = -0.35; legs(g, fmat(WOOD), w, d, 0.11); return g; };
const sideRound: Builder = (w, d, h, c) => roundTable(w, d, h, c);
const console_: Builder = (w, d, h, c) => cabinet(w, d, h, c);

export const CATALOG: CatalogItem[] = [
  { type: 'sofa', category: 'โซฟา', label: 'โซฟา 3 ที่นั่ง', w: 2200, d: 900, h: 800, color: '#E6E0D6', build: sofa },
  { type: 'sofa_2', category: 'โซฟา', label: 'โซฟา 2 ที่นั่ง', w: 1600, d: 880, h: 800, color: '#E6E0D6', build: sofa },
  { type: 'sofa_l', category: 'โซฟา', label: 'โซฟาตัวแอล', w: 2600, d: 1700, h: 800, color: '#E6E0D6', build: sofaL },
  { type: 'armchair', category: 'โซฟา', label: 'อาร์มแชร์', w: 800, d: 800, h: 800, color: '#DCD4C8', build: armchair },
  { type: 'armchair_round', category: 'โซฟา', label: 'เก้าอี้กลม', w: 750, d: 750, h: 750, color: '#E8E2D8', build: armchairRound },
  { type: 'lounge_chair', category: 'โซฟา', label: 'เก้าอี้พักผ่อน', w: 700, d: 950, h: 800, color: '#D8CDBE', build: lounge },
  { type: 'bed', category: 'เตียง', label: 'เตียง 6 ฟุต', w: 1900, d: 2150, h: 450, color: '#C9C2B6', build: bed },
  { type: 'bed_5', category: 'เตียง', label: 'เตียง 5 ฟุต', w: 1600, d: 2100, h: 450, color: '#C9C2B6', build: bed },
  { type: 'bed_35', category: 'เตียง', label: 'เตียง 3.5 ฟุต', w: 1100, d: 2050, h: 450, color: '#C9C2B6', build: bed },
  { type: 'dining_table', category: 'โต๊ะ', label: 'โต๊ะอาหาร 8 ที่นั่ง', w: 2400, d: 950, h: 750, color: '#D9C2A0', build: tablePedestal },
  { type: 'table', category: 'โต๊ะ', label: 'โต๊ะสี่เหลี่ยม', w: 1600, d: 800, h: 750, color: '#D9C2A0', build: table },
  { type: 'coffee_table', category: 'โต๊ะ', label: 'โต๊ะกลาง', w: 1100, d: 600, h: 400, color: '#D9C2A0', build: table },
  { type: 'side_table_round', category: 'โต๊ะ', label: 'โต๊ะข้างกลม', w: 450, d: 450, h: 520, color: '#D9C2A0', build: sideRound },
  { type: 'desk', category: 'โต๊ะ', label: 'โต๊ะทำงาน', w: 1200, d: 600, h: 750, color: '#D9C2A0', build: desk },
  { type: 'desk_long', category: 'โต๊ะ', label: 'โต๊ะทำงานยาว', w: 3000, d: 600, h: 750, color: '#D9C2A0', build: table },
  { type: 'chair', category: 'เก้าอี้', label: 'เก้าอี้', w: 500, d: 520, h: 820, color: '#CFC7BB', build: chair },
  { type: 'chair_row', category: 'เก้าอี้', label: 'เก้าอี้ (แถว)', w: 2000, d: 500, h: 820, color: '#CFC7BB', build: chairRow },
  { type: 'stool', category: 'เก้าอี้', label: 'สตูล', w: 400, d: 400, h: 450, color: '#CFC7BB', build: stool },
  { type: 'bench', category: 'เก้าอี้', label: 'ม้านั่ง', w: 1400, d: 400, h: 450, color: '#CFC7BB', build: bench },
  { type: 'cabinet', category: 'ตู้', label: 'ตู้ลิ้นชัก', w: 1200, d: 450, h: 800, color: '#EAE3D8', build: cabinet },
  { type: 'wardrobe', category: 'ตู้', label: 'ตู้เสื้อผ้า', w: 1200, d: 600, h: 2200, color: '#EAE3D8', build: cabinet },
  { type: 'console', category: 'ตู้', label: 'คอนโซล/ตู้ทีวี', w: 1800, d: 400, h: 450, color: '#D9C2A0', build: console_ },
  { type: 'shelf', category: 'ชั้นวาง', label: 'ชั้นวางของ', w: 900, d: 350, h: 1800, color: '#D9C2A0', build: shelf },
  { type: 'shelf_low', category: 'ชั้นวาง', label: 'ชั้นวางเตี้ย', w: 1200, d: 350, h: 800, color: '#D9C2A0', build: shelf },
  { type: 'rug', category: 'พรม', label: 'พรม', w: 2000, d: 1400, h: 10, color: '#BDB3A4', build: rug },
  { type: 'rug_round', category: 'พรม', label: 'พรมกลม', w: 1500, d: 1500, h: 10, color: '#BDB3A4', build: rugRound },
  { type: 'floor_lamp', category: 'โคมไฟ', label: 'โคมไฟตั้งพื้น', w: 400, d: 400, h: 1600, color: '#F3EDE2', build: floorLamp },
  { type: 'table_lamp', category: 'โคมไฟ', label: 'โคมไฟตั้งโต๊ะ', w: 250, d: 250, h: 450, color: '#F3EDE2', build: tableLamp },
  { type: 'plant', category: 'ต้นไม้', label: 'ต้นไม้กระถาง', w: 600, d: 600, h: 1500, color: '#5d7a3e', build: plant },
  { type: 'plant_small', category: 'ต้นไม้', label: 'ต้นไม้เล็ก', w: 350, d: 350, h: 600, color: '#5d7a3e', build: plant },
  { type: 'tv', category: 'เครื่องใช้ไฟฟ้า', label: 'ทีวี 65"', w: 1450, d: 60, h: 830, color: '#111111', build: tv },
  { type: 'fridge', category: 'เครื่องใช้ไฟฟ้า', label: 'ตู้เย็น', w: 700, d: 700, h: 1800, color: '#2a2a2a', build: fridge },
  { type: 'washer', category: 'เครื่องใช้ไฟฟ้า', label: 'เครื่องซักผ้า', w: 600, d: 600, h: 850, color: '#e8e8e8', build: washer },
  { type: 'aircon', category: 'เครื่องใช้ไฟฟ้า', label: 'แอร์ติดผนัง', w: 900, d: 250, h: 300, color: '#f2f2f2', build: aircon },
  { type: 'car', category: 'รถยนต์', label: 'รถยนต์', w: 1800, d: 4500, h: 1500, color: '#7b8a7a', build: car },
  { type: 'car_van', category: 'รถยนต์', label: 'รถตู้/MPV', w: 1850, d: 4950, h: 1900, color: '#e9e9e6', build: car },
];
export const CATEGORIES = [...new Set(CATALOG.map((c) => c.category))];
export const byType = (t: string) => CATALOG.find((c) => c.type === t) ?? CATALOG.find((c) => c.type === 'cabinet')!;
