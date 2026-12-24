// Parametric loose furniture. Each builder makes a Group in metres, origin at centre-bottom,
// front facing +Z (plan +y). w = width (x), d = depth (z), h = height.
import * as THREE from 'three';
import { CLIP } from '../materials';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Fine woven fabric: colour noise + normal map, shared by every upholstered piece (phase D). */
let weave: { map: THREE.Texture; normal: THREE.Texture } | null = null;
function fabricMaps() {
  if (weave) return weave;
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!;
  const nc = document.createElement('canvas'); nc.width = nc.height = n; const ng = nc.getContext('2d')!;
  const img = g.createImageData(n, n), nim = ng.createImageData(n, n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, wx = Math.sin((x / n) * Math.PI * 2 * 64), wy = Math.sin((y / n) * Math.PI * 2 * 64);
    const v = 235 + (wx * wy) * 10 + (rnd() - 0.5) * 18;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    const nx = Math.cos((x / n) * Math.PI * 2 * 64) * wy * 0.35, ny = Math.cos((y / n) * Math.PI * 2 * 64) * wx * 0.35;
    const l = 1 / Math.hypot(nx, ny, 1);
    nim.data[i] = (nx * l * 0.5 + 0.5) * 255; nim.data[i + 1] = (ny * l * 0.5 + 0.5) * 255; nim.data[i + 2] = (l * 0.5 + 0.5) * 255; nim.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); ng.putImageData(nim, 0, 0);
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  weave = { map: mk(c, true), normal: mk(nc, false) };
  return weave;
}
const fcache = new Map<string, THREE.MeshStandardMaterial>();
/** Upholstery: soft, rough, woven. */
export function fabric(hex: string) {
  let m = fcache.get(hex);
  if (!m) {
    const w = fabricMaps();
    m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.95, map: w.map, normalMap: w.normal, normalScale: new THREE.Vector2(0.6, 0.6) });
    m.clippingPlanes = CLIP.global; m.clipShadows = true; fcache.set(hex, m);
  }
  return m;
}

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
/** Rounded box (radius in metres, clamped to the smallest half-size). */
function rbox(g: THREE.Group, m: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number, r = 0.02, seg = 3) {
  if (w <= 0 || h <= 0 || d <= 0) return;
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, Math.max(0.001, rr)), m);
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
/** z: default height above the floor in mm (wall-mounted pieces). */
export interface CatalogItem { type: string; category: string; label: string; w: number; d: number; h: number; color: string; build: Builder; z?: number; }

const WOOD = '#C9AE88', DARK = '#3a332c';

const sofa: Builder = (w, d, h, c) => {
  // plinth, seat base, separate seat and back cushions, rounded arms (render 02, 11)
  const g = new THREE.Group(); const f = fabric(c), f2 = fabric(shade(c, 1.05));
  const arm = 0.18, seatH = 0.44, backT = 0.2;
  rbox(g, fmat(DARK, 0.6), 0, 0.03, 0, w - 0.06, 0.06, d - 0.08, 0.01);
  rbox(g, f, 0, 0.2, 0.02, w - 2 * arm, 0.26, d - 0.06, 0.03);
  rbox(g, f, 0, (h + 0.06) / 2, -d / 2 + backT / 2, w, h - 0.06, backT, 0.05);
  for (const s of [-1, 1]) rbox(g, f, s * (w / 2 - arm / 2), 0.32, 0.01, arm, 0.58, d - 0.02, 0.06);
  const n = Math.max(1, Math.round((w - 2 * arm) / 0.75)), cw = (w - 2 * arm) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + arm + cw * (i + 0.5);
    rbox(g, f2, x, seatH - 0.07, 0.06, cw - 0.015, 0.14, d - backT - 0.06, 0.05, 4);
    const b = rbox(g, f2, x, seatH + 0.2, -d / 2 + backT + 0.08, cw - 0.03, 0.42, 0.17, 0.07, 4)!; b.rotation.x = -0.12;
  }
  return g;
};
const sofaL: Builder = (w, d, h, c) => {
  const D = Math.min(d, 0.95);
  const g = sofa(w, D, h, c); g.children.forEach((o) => (o.position.z -= (d - D) / 2));
  const f = fabric(c), f2 = fabric(shade(c, 1.05)); const ch = d - D;
  if (ch > 0.2) {
    rbox(g, f, w / 2 - 0.45 - 0.09, 0.2, d / 2 - ch / 2, 0.9, 0.26, ch, 0.03);
    rbox(g, f2, w / 2 - 0.45 - 0.09, 0.37, d / 2 - ch / 2, 0.88, 0.14, ch - 0.02, 0.05, 4);
    rbox(g, f, w / 2 - 0.09, 0.32, d / 2 - ch / 2, 0.18, 0.58, ch, 0.06);
  }
  return g;
};
const armchair: Builder = (w, d, h, c) => sofa(w, d, h, c);
/** Timber-frame lounge armchair with loose seat and back cushions and a scatter cushion (render 10). */
const armchairWood: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fabric(c), f2 = fabric(shade(c, 1.04)), wd = fmat('#D9C3A0', 0.55);
  const t = 0.035, armH = 0.58, seatH = 0.40;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - t / 2);
    rbox(g, wd, x, armH / 2, d / 2 - 0.06, t, armH, t, 0.008);              // front leg
    rbox(g, wd, x, armH / 2 - 0.04, -d / 2 + 0.08, t, armH - 0.08, t, 0.008); // back leg
    rbox(g, wd, x, armH + 0.015, 0.03, 0.06, 0.03, d - 0.02, 0.01);          // arm rest
    rbox(g, wd, x, 0.2, 0, t, 0.04, d - 0.12, 0.008);                         // side rail
  }
  for (const z of [d / 2 - 0.06, -d / 2 + 0.08]) rbox(g, wd, 0, 0.24, z, w - 2 * t, 0.04, t, 0.008);
  rbox(g, f, 0, seatH - 0.07, 0.04, w - 2 * t - 0.02, 0.14, d - 0.2, 0.05, 4);           // seat cushion
  const b = rbox(g, f2, 0, seatH + 0.25, -d / 2 + 0.16, w - 2 * t - 0.04, 0.5, 0.16, 0.07, 4)!; b.rotation.x = -0.2; // back cushion
  const p = rbox(g, fabric('#F4F1EC'), -w * 0.08, seatH + 0.2, -d / 2 + 0.3, 0.42, 0.34, 0.12, 0.05, 4)!; p.rotation.set(-0.25, 0.25, 0.08); // scatter cushion
  void h; return g;
};
const armchairRound: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fmat(c, 1); const r = Math.min(w, d) / 2;
  cyl(g, f, 0, 0.22, 0, r, 0.44); const back = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h - 0.44, 24, 1, true, Math.PI * 0.6, Math.PI * 0.8), f);
  back.position.set(0, 0.44 + (h - 0.44) / 2, 0); back.material.side = THREE.DoubleSide; g.add(back); return g;
};
/** Mattress, duvet folded back, pillows and a throw: on a bed frame or on a built-in platform (h = mattress top). */
function bedding(g: THREE.Group, w: number, d: number, base: number, c: string) {
  const white = fabric('#f4f1ec'), duvet = fabric('#ebe6de'), throwM = fabric(c);
  rbox(g, fabric('#f1eee8'), 0, base + 0.11, 0.02, w - 0.04, 0.22, d - 0.06, 0.05, 4);
  rbox(g, duvet, 0, base + 0.235, d * 0.12, w + 0.02, 0.05, d * 0.72, 0.025, 3);
  rbox(g, duvet, 0, base + 0.27, -d * 0.24, w - 0.02, 0.05, 0.28, 0.025, 3); // folded edge
  for (const s of [-1, 1]) {
    rbox(g, white, s * w / 4, base + 0.3, -d / 2 + 0.25, w / 2 - 0.1, 0.14, 0.42, 0.07, 4);
    const p = rbox(g, fabric(shade(c, 1.15)), s * w / 4.6, base + 0.36, -d / 2 + 0.4, w / 2 - 0.3, 0.13, 0.12, 0.05, 3)!; p.rotation.x = -0.4;
  }
  const t = rbox(g, throwM, w * 0.12, base + 0.265, d * 0.3, w * 0.55, 0.03, 0.55, 0.015, 2)!; t.rotation.y = 0.18;
}
const bed: Builder = (w, d, h, c) => {
  const g = new THREE.Group();
  rbox(g, fmat(WOOD, 0.6), 0, 0.14, 0, w, 0.22, d, 0.02);
  rbox(g, fmat(DARK, 0.7), 0, 0.015, 0, w - 0.2, 0.03, d - 0.2, 0.005);
  const hb = fabric(shade(c, 1.08));
  const n = Math.max(3, Math.round(w / 0.3));
  for (let i = 0; i < n; i++) rbox(g, hb, -w / 2 + (w * (i + 0.5)) / n, 0.62, -d / 2 + 0.05, w / n - 0.01, 1.0, 0.1, 0.04, 4);
  bedding(g, w - 0.06, d - 0.12, 0.25, c);
  return g;
};
/** Bedding only, for the built-in platforms of drawings 08 and 12. */
const beddingOnly: Builder = (w, d, h, c) => { const g = new THREE.Group(); bedding(g, w, d, 0, c); return g; };
const table: Builder = (w, d, h, c) => { const g = new THREE.Group(); rbox(g, fmat(c, 0.5), 0, h - 0.02, 0, w, 0.04, d, 0.01, 2); legs(g, fmat(DARK, 0.5), w, d, h - 0.04); return g; };
/** Fluted column: a cylinder with rounded vertical reeds (render 01: fluted dining table legs). */
function fluted(g: THREE.Group, m: THREE.Material, cx: number, cz: number, r0: number, r1: number, h: number, flutes = 24) {
  const pts: THREE.Vector2[] = [];
  const shape = new THREE.Shape();
  for (let i = 0; i <= flutes * 8; i++) {
    const a = (i / (flutes * 8)) * Math.PI * 2, k = Math.abs(Math.sin((a * flutes) / 2));
    const r = 1 - 0.06 * (1 - Math.sqrt(k));
    const p = new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); pts.push(p);
    if (i === 0) shape.moveTo(p.x, p.y); else shape.lineTo(p.x, p.y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  // taper from r0 (bottom) to r1 (top)
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), s = r0 + (r1 - r0) * (y / h); pos.setX(i, pos.getX(i) * s); pos.setZ(i, pos.getZ(i) * s); }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(cx, 0, cz); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
}
const tablePedestal: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const top = fmat(c, 0.45);
  rbox(g, top, 0, h - 0.02, 0, w, 0.04, d, 0.012, 2);
  for (const s of [-1, 1]) fluted(g, fmat(shade(c, 0.96), 0.55), s * w * 0.28, 0, 0.17, 0.2, h - 0.04);
  return g;
};
const roundTable: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 0.5), 0, h - 0.02, 0, w / 2, 0.04); cyl(g, fmat(DARK), 0, (h - 0.04) / 2, 0, 0.03, h - 0.04); cyl(g, fmat(DARK), 0, 0.01, 0, 0.18, 0.02); return g; };
const chair: Builder = (w, d, h, c) => {
  // upholstered tub chair: padded seat, curved back shell wrapping the sides, four tapered wooden legs (render 01, 02)
  const g = new THREE.Group(); const f = fabric(c); const wood = fmat(WOOD, 0.55);
  rbox(g, f, 0, 0.44, 0.02, w - 0.04, 0.09, d - 0.06, 0.035, 4);
  const R = Math.min(w, d) / 2, t = 0.05, bh = Math.max(0.2, h - 0.46);
  const sh = new THREE.Shape();
  const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92; // shape -y = rear (-Z) after the rotation below
  sh.absarc(0, 0, R, a0, a1, false); sh.absarc(0, 0, R - t, a1, a0, true);
  const back = new THREE.ExtrudeGeometry(sh, { depth: bh, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 24 });
  back.rotateX(Math.PI / 2); back.translate(0, 0.46 + bh, 0.03);
  const bm = new THREE.Mesh(back, f); bm.castShadow = bm.receiveShadow = true; g.add(bm);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(g, wood, sx * (w / 2 - 0.07), 0.2, sz * (d / 2 - 0.08), 0.014, 0.4, 0.019, 10)!;
    leg.rotation.z = sx * 0.06; leg.rotation.x = -sz * 0.06;
  }
  return g;
};
const chairRow: Builder = (w, d, h, c, o) => {
  const g = new THREE.Group(); const n = Math.max(1, Math.round(o?.count ?? 3)); const cw = Math.min(0.55, w / n - 0.05);
  for (let i = 0; i < n; i++) { const ch = chair(cw, d, h, c); ch.position.x = -w / 2 + (w * (i + 0.5)) / n; g.add(ch); }
  return g;
};
const stool: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const f = fabric(c);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2 - 0.02, 0.1, 32), f); top.position.y = h - 0.05; top.castShadow = true; g.add(top);
  const cap = new THREE.Mesh(new THREE.TorusGeometry(w / 2 - 0.03, 0.03, 8, 32), f); cap.rotation.x = Math.PI / 2; cap.position.y = h - 0.01; g.add(cap);
  cyl(g, fmat(DARK, 0.4, 0.6), 0, (h - 0.1) / 2, 0, 0.02, h - 0.1); cyl(g, fmat(DARK, 0.4, 0.6), 0, 0.01, 0, w * 0.35, 0.02, w * 0.35, 28);
  return g;
};
const bench: Builder = (w, d, h, c) => { const g = new THREE.Group(); rbox(g, fabric(c), 0, h - 0.07, 0, w, 0.14, d, 0.05, 4); legs(g, fmat(WOOD, 0.55), w, d, h - 0.14, 0.035, 0.06); return g; };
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


// ---------------- garden (สวน) ----------------
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const BARK = '#6b5640';
/** scattered small stones on a thin base (gravel, pebbles, washed stones) */
function scatter(g: THREE.Group, w: number, d: number, base: string, stone: string, size: number, density: number, seed: number) {
  box(g, fmat(base, 1), 0, 0.01, 0, w, 0.02, d);
  const n = Math.min(1500, Math.round((w * d) / (size * size) * density));
  const geo = new THREE.SphereGeometry(1, 6, 4);
  const inst = new THREE.InstancedMesh(geo, fmat(stone, 0.9), n);
  const r = rnd(seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = size * (0.6 + r() * 0.8);
    q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
    m.compose(new THREE.Vector3((r() - 0.5) * (w - s), 0.02 + s * 0.3, (r() - 0.5) * (d - s)), q, new THREE.Vector3(s, s * 0.6, s * 0.8));
    inst.setMatrixAt(i, m); inst.setColorAt(i, col.set(stone).multiplyScalar(0.8 + r() * 0.35));
  }
  inst.receiveShadow = true; g.add(inst);
}
const gravel: Builder = (w, d, h, c) => { const g = new THREE.Group(); scatter(g, w, d, shade(c, 0.7), c, 0.02, 0.9, 7); return g; };
const pebbles: Builder = (w, d, h, c) => { const g = new THREE.Group(); scatter(g, w, d, shade(c, 0.8), c, 0.05, 0.75, 11); return g; };
const steppingStones: Builder = (w, d, h, c, o) => {
  const g = new THREE.Group(); const n = Math.max(1, Math.round(o?.count ?? 5)); const r = rnd(3); const sd = Math.min(0.45, d / n - 0.12);
  for (let i = 0; i < n; i++) {
    const z = -d / 2 + (d * (i + 0.5)) / n;
    const st = rbox(g, fmat(shade(c, 0.9 + r() * 0.2), 0.9), (r() - 0.5) * 0.06, Math.max(0.02, h) / 2, z, w * (0.85 + r() * 0.15), Math.max(0.02, h), sd, 0.02, 2);
    if (st) st.rotation.y = (r() - 0.5) * 0.15;
  }
  return g;
};
const stoneSlab: Builder = (w, d, h, c) => { const g = new THREE.Group(); rbox(g, fmat(c, 0.9), 0, h / 2, 0, w, h, d, 0.015, 2); return g; };
function canopyBall(g: THREE.Group, leaf: THREE.Material, x: number, y: number, z: number, r: number, sy = 1) {
  sph(g, leaf, x, y, z, r, sy);
  const rr = rnd(Math.round((x + 3) * 1000 + (z + 3) * 77));
  for (let i = 0; i < 6; i++) { const a = rr() * 6.28; sph(g, leaf, x + Math.cos(a) * r * 0.55, y + (rr() - 0.3) * r * 0.5 * sy, z + Math.sin(a) * r * 0.55, r * (0.45 + rr() * 0.2), sy); }
}
const treeRound: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const t = Math.max(0.06, w * 0.04);
  cyl(g, fmat(BARK, 0.9), 0, h * 0.25, 0, t, h * 0.5, t * 0.7, 10);
  canopyBall(g, fmat(c, 0.9), 0, h * 0.68, 0, Math.min(w, d) / 2 * 0.8, (h * 0.32) / (Math.min(w, d) / 2 * 0.8));
  return g;
};
const treeCone: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const leaf = fmat(c, 0.9);
  cyl(g, fmat(BARK, 0.9), 0, h * 0.08, 0, w * 0.05, h * 0.16, w * 0.04, 8);
  for (let i = 0; i < 4; i++) { const y0 = h * (0.12 + i * 0.2), hh = h * (0.4 - i * 0.05); cyl(g, leaf, 0, y0 + hh / 2, 0, (w / 2) * (1 - i * 0.22), hh, 0.01, 16); }
  return g;
};
const treeColumn: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); cyl(g, fmat(BARK, 0.9), 0, h * 0.06, 0, w * 0.06, h * 0.12, w * 0.05, 8);
  sph(g, fmat(c, 0.9), 0, h * 0.55, 0, w / 2, (h * 0.45) / (w / 2)); return g;
};
const treeUmbrella: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const bark = fmat(BARK, 0.9), leaf = fmat(c, 0.9); const r = rnd(5);
  cyl(g, bark, 0, h * 0.3, 0, w * 0.035, h * 0.6, w * 0.025, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + r(); const bx = Math.cos(a) * w * 0.28, bz = Math.sin(a) * d * 0.28;
    const br = cyl(g, bark, bx / 2, h * 0.68, bz / 2, w * 0.015, Math.hypot(bx, bz, h * 0.2), w * 0.012, 6);
    br.lookAt(bx, h * 0.8, bz); br.rotateX(Math.PI / 2);
    sph(g, leaf, bx, h * 0.84, bz, w * 0.24, 0.45);
  }
  sph(g, leaf, 0, h * 0.9, 0, w * 0.3, 0.4); return g;
};
const palm: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const t = fmat('#8a7a63', 0.9), leaf = fmat(c, 0.85);
  for (let i = 0; i < 8; i++) cyl(g, t, Math.sin(i * 0.35) * 0.03, (h * 0.85 * (i + 0.5)) / 8, 0, 0.11 - i * 0.004, (h * 0.85) / 8 + 0.01, 0.1 - i * 0.004, 10);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.28; const f = new THREE.Group(); f.position.set(0, h * 0.86, 0); f.rotation.y = a;
    const fr = box(f, leaf, 0, 0, w * 0.25, 0.22, 0.015, w * 0.5)!; fr.rotation.x = 0.35 + (i % 2) * 0.25; fr.position.y = -0.05 - (i % 2) * 0.08;
    g.add(f);
  }
  return g;
};
const shrubBall: Builder = (w, d, h, c) => { const g = new THREE.Group(); canopyBall(g, fmat(c, 0.95), 0, h / 2, 0, Math.min(w, d) / 2 * 0.85, h / Math.min(w, d)); return g; };
const hedge: Builder = (w, d, h, c) => { const g = new THREE.Group(); rbox(g, fmat(c, 0.95), 0, h / 2, 0, w, h, d, 0.12, 3); return g; };
const grassClump: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const leaf = fmat(c, 0.9); const r = rnd(9);
  for (let i = 0; i < 14; i++) { const bl = cyl(g, leaf, (r() - 0.5) * w * 0.4, h / 2, (r() - 0.5) * d * 0.4, 0.012, h * (0.7 + r() * 0.3), 0.001, 4); bl.rotation.set((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7); }
  return g;
};
function potPlant(g: THREE.Group, top: number, w: number, leafHex = '#5d7a3e') {
  box(g, fmat('#4a3a2c', 1), 0, top - 0.03, 0, w * 0.82, 0.02, w * 0.82);
  canopyBall(g, fmat(leafHex, 0.9), 0, top + w * 0.35, 0, w * 0.4, 1.1);
}
const potRound: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 0.8), 0, h * 0.25, 0, w * 0.38, h * 0.5, w * 0.5, 28); potPlant(g, h * 0.5, w); return g; };
const potTall: Builder = (w, d, h, c) => { const g = new THREE.Group(); rbox(g, fmat(c, 0.8), 0, h * 0.3, 0, w, h * 0.6, d, 0.02, 2); potPlant(g, h * 0.6, w); return g; };
const potBowl: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const b = sph(g, fmat(c, 0.8), 0, h * 0.35, 0, w / 2, (h * 0.7) / w)!; b.scale.y = (h * 0.7) / w;
  cyl(g, fmat(c, 0.8), 0, 0.03, 0, w * 0.18, 0.06, w * 0.2, 20); potPlant(g, h * 0.45, w * 0.8); return g;
};
const planterConcrete: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.95); const t = 0.1;
  box(g, m, 0, h / 2, -d / 2 + t / 2, w, h, t); box(g, m, 0, h / 2, d / 2 - t / 2, w, h, t);
  box(g, m, -w / 2 + t / 2, h / 2, 0, t, h, d - 2 * t); box(g, m, w / 2 - t / 2, h / 2, 0, t, h, d - 2 * t);
  box(g, fmat('#4a3a2c', 1), 0, h - 0.06, 0, w - 2 * t, 0.02, d - 2 * t);
  const n = Math.max(1, Math.round(w / 0.45)); const leaf = fmat('#58783c', 0.95);
  for (let i = 0; i < n; i++) canopyBall(g, leaf, -w / 2 + (w * (i + 0.5)) / n, h + 0.12, 0, Math.min(0.22, (d - 2 * t) / 2), 0.9);
  return g;
};
function solarLamp(g: THREE.Group, x: number, h: number, c: string) {
  const metal = fmat(c, 0.4, 0.6);
  cyl(g, metal, x, h * 0.35, 0, 0.012, h * 0.7, 0.008, 8);
  const glow = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd58a', emissiveIntensity: 1.2, transparent: true, opacity: 0.9 });
  glow.clippingPlanes = CLIP.global;
  cyl(g, glow, x, h * 0.8, 0, 0.045, h * 0.2, 0.045, 16);
  cyl(g, metal, x, h * 0.93, 0, 0.06, 0.03, 0.06, 16);
  box(g, fmat('#1b2a44', 0.2, 0.3), x, h * 0.955, 0, 0.08, 0.006, 0.08);
}
const solarLight: Builder = (w, d, h, c) => { const g = new THREE.Group(); solarLamp(g, 0, h, c); return g; };
const solarRow: Builder = (w, d, h, c, o) => {
  const g = new THREE.Group(); const n = Math.max(1, Math.round(o?.count ?? 5));
  for (let i = 0; i < n; i++) solarLamp(g, -w / 2 + (w * (i + 0.5)) / n, h, c);
  return g;
};

// ---------------- extension planning (ต่อเติม) + laundry (ซักล้าง) ----------------
const extWall: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.95), 0, h / 2, 0, w, h, d); return g; };
const extBreeze: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.95); const cell = 0.2; const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell));
  for (let i = 0; i <= nx; i++) box(g, m, -w / 2 + (w * i) / nx, h / 2, 0, 0.03, h, d);
  for (let j = 0; j <= ny; j++) box(g, m, 0, (h * j) / ny, 0, w, 0.03, d);
  return g;
};
const extDoor: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const fr = fmat('#3a3631', 0.5, 0.4); const t = 0.05;
  box(g, fr, -w / 2 + t / 2, h / 2, 0, t, h, d); box(g, fr, w / 2 - t / 2, h / 2, 0, t, h, d); box(g, fr, 0, h - t / 2, 0, w, t, d);
  box(g, fmat(c, 0.6), 0, (h - t) / 2, 0, w - 2 * t, h - t, 0.04);
  box(g, fmat('#222', 0.3, 0.8), w / 2 - t - 0.08, h * 0.47, 0.04, 0.02, 0.15, 0.03); return g;
};
const extSlide: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const fr = fmat(c, 0.4, 0.5); const t = 0.05;
  const glass = new THREE.MeshStandardMaterial({ color: '#cfe0dd', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }); glass.clippingPlanes = CLIP.global;
  box(g, fr, 0, t / 2, 0, w, t, d); box(g, fr, 0, h - t / 2, 0, w, t, d); box(g, fr, -w / 2 + t / 2, h / 2, 0, t, h, d); box(g, fr, w / 2 - t / 2, h / 2, 0, t, h, d);
  for (const s of [-1, 1]) { box(g, fr, s * 0.002, h / 2, s * 0.02, 0.04, h - 2 * t, 0.03); box(g, glass, s * (w / 4), h / 2, s * 0.02, w / 2 - t, h - 2 * t, 0.008); }
  return g;
};
const extRoof: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.5, 0.5); const n = Math.max(2, Math.round(w / 0.25));
  box(g, m, 0, h - 0.01, 0, w, 0.008, d);
  for (let i = 0; i < n; i++) box(g, m, -w / 2 + (w * (i + 0.5)) / n, h + 0.012, 0, 0.03, 0.03, d);
  const purlin = fmat('#5b5d60', 0.5, 0.6);
  for (const z of [-d / 2 + 0.1, 0, d / 2 - 0.1]) box(g, purlin, 0, h - 0.06, z, w, 0.1, 0.05);
  return g;
};
const extPost: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.5, 0.6), 0, h / 2, 0, w, h, d); box(g, fmat(c, 0.5, 0.6), 0, 0.005, 0, w + 0.1, 0.01, d + 0.1); return g; };
const washerStack: Builder = (w, d, h, c) => { const g = new THREE.Group(); const a = washer(w, d, h / 2, c); const b = washer(w, d, h / 2, c); b.position.y = h / 2; g.add(a, b); return g; };
const laundrySink: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.4); const t = 0.03;
  box(g, m, 0, h - 0.15, 0, w, 0.3, d); box(g, fmat('#9aa3a8', 0.3, 0.6), 0, h - 0.13, 0, w - 2 * t, 0.26, d - 2 * t);
  legs(g, fmat('#9aa3a8', 0.4, 0.6), w, d, h - 0.3, 0.035);
  cyl(g, fmat('#c9ced2', 0.2, 0.9), 0, h + 0.1, -d / 2 + 0.05, 0.012, 0.2); return g;
};
const waterTank: Builder = (w, d, h, c) => { const g = new THREE.Group(); cyl(g, fmat(c, 0.6), 0, h / 2, 0, w / 2, h, w / 2, 32); cyl(g, fmat(c, 0.6), 0, h + 0.05, 0, w * 0.15, 0.1, w * 0.2, 16); return g; };
const pump: Builder = (w, d, h, c) => { const g = new THREE.Group(); box(g, fmat(c, 0.5, 0.3), 0, h * 0.35, 0, w, h * 0.7, d); cyl(g, fmat('#888', 0.4, 0.6), 0, h * 0.85, 0, w * 0.2, h * 0.3, w * 0.2); return g; };
const dryingRack: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = fmat(c, 0.3, 0.8);
  for (const s of [-1, 1]) { cyl(g, m, s * w / 2, h / 2, 0, 0.012, h); box(g, m, s * w / 2, 0.01, 0, 0.03, 0.02, d); }
  for (let i = 0; i < 5; i++) box(g, m, 0, h - 0.02, -d / 2 + (d * (i + 0.5)) / 5, w, 0.012, 0.012);
  return g;
};

/** Built-up masonry wash pit in a corner: wall at the back (-z) and on the +x side, marble curbs on the front and -x side
 *  (25 cm), white tiles on the two walls (full height h), concrete floor, drain and a wall tap. c = curb colour. */
const washPit: Builder = (w, d, h, c) => {
  const g = new THREE.Group(), marble = fmat(c, 0.45), tile = fmat('#f4f3f0', 0.35), steel = fmat('#c9cacc', 0.25, 0.85);
  const cb = Math.min(0.25, h), ct = 0.1, tt = 0.01;
  box(g, fmat('#b9b4ab', 0.9), 0, 0.004, 0, w, 0.008, d);
  box(g, marble, 0, cb / 2, d / 2 - ct / 2, w, cb, ct);
  box(g, marble, -w / 2 + ct / 2, cb / 2, -ct / 2 + tt / 2, ct, cb, d - ct - tt);
  box(g, tile, 0, h / 2, -d / 2 + tt / 2, w, h, tt);
  box(g, tile, w / 2 - tt / 2, h / 2, tt / 2, tt, h, d - tt);
  box(g, fmat('#8d8f91', 0.4, 0.6), w / 2 - 0.3, 0.01, Math.min(0.06, d / 2 - 0.2), 0.15, 0.004, 0.15);
  const tz = Math.min(0.65, h - 0.05), bz = -d / 2 + tt;
  box(g, steel, 0, tz, bz + 0.05, 0.05, 0.05, 0.12);
  box(g, steel, 0, tz - 0.045, bz + 0.105, 0.03, 0.09, 0.03);
  return g;
};
/** Wall-mounted stainless drying rail: brackets off the wall (back, -z) about every 1.2 m, round bars along the length. */
const wallRail: Builder = (w, d, h, c) => {
  const g = new THREE.Group(), m = fmat(c, 0.25, 0.85), bh = h * 0.625, nb = Math.max(2, Math.round(w / 1.2) + 1), n = 4;
  for (let i = 0; i < nb; i++) box(g, m, -w / 2 + 0.015 + ((w - 0.03) * i) / (nb - 1), bh / 2, 0, 0.03, bh, d);
  for (let k = 0; k < n; k++) box(g, m, 0, bh + (h - bh) / 2, -d / 2 + 0.08 + ((d - 0.12) * k) / (n - 1), w, h - bh, 0.024);
  return g;
};

/** Dark walnut: canvas grain (long streaks along local X of each part), one shared material. */
let walnutM: THREE.MeshStandardMaterial | null = null;
export function walnut() {
  if (walnutM) return walnutM;
  const W = 512, Hh = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d')!;
  g.fillStyle = '#7a5539'; g.fillRect(0, 0, W, Hh);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * Hh, a = 0.04 + rnd() * 0.12, dark = rnd() < 0.6;
    g.strokeStyle = dark ? `rgba(40,22,12,${a * 1.6})` : `rgba(150,108,76,${a})`; g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x / 90 + i) * 2 + (rnd() - 0.5) * 1.5);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace;
  walnutM = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
  walnutM.clippingPlanes = CLIP.global; walnutM.clipShadows = true;
  return walnutM;
}
/** Tapered round bar between two points (metres, group space). */
function bar(g: THREE.Group, m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 14) {
  const d = b.clone().sub(a), L = d.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, L, seg), m);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); return mesh;
}
/** Solid wood dining table: 30 mm top, slim apron, four tapered round legs (owner's photos: dark walnut). */
const tableWalnut: Builder = (w, d, h) => {
  const g = new THREE.Group(); const m = walnut(); const t = 0.03;
  rbox(g, m, 0, h - t / 2, 0, w, t, d, 0.008, 2);
  const ix = w / 2 - 0.12, iz = d / 2 - 0.1, ah = 0.075, ay = h - t - ah / 2;
  box(g, m, 0, ay, -iz, 2 * ix, ah, 0.022); box(g, m, 0, ay, iz, 2 * ix, ah, 0.022);
  box(g, m, -ix, ay, 0, 0.022, ah, 2 * iz); box(g, m, ix, ay, 0, 0.022, ah, 2 * iz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    bar(g, m, new THREE.Vector3(sx * (ix + 0.02), 0, sz * (iz + 0.015)), new THREE.Vector3(sx * ix, h - t, sz * iz), 0.021, 0.029, 20);
  return g;
};
/** Dining armchair: one continuous arm + back rail, tapered legs, upholstered pad (colour = seat fabric).
 *  About W 568 x D 530 x H 765, seat 425, arm 655: the bentwood armchair in the owner's photos (generic stand-in). */
const diningArmchair: Builder = (w, d, h, c) => {
  const g = new THREE.Group(); const m = walnut(); const f = fabric(c);
  const sx = w / 0.568, sz = d / 0.53, sy = h / 0.765;                 // keep proportions when resized
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x * sx, y * sy, z * sz); // z = +front
  const armZ = 0.655, fx = 0.235, fz = 0.205, bx = 0.205, bz = -0.15;
  for (const s of [-1, 1]) {
    bar(g, m, P(s * (fx + 0.012), 0, fz + 0.025), P(s * fx, armZ - 0.03, fz), 0.0145, 0.0185);
    bar(g, m, P(s * (bx + 0.012), 0, bz - 0.11), P(s * bx, armZ + 0.02, bz), 0.0145, 0.019);
    box(g, m, s * fx * sx, 0.355 * sy, (fz + bz) / 2 * sz, 0.022, 0.04, (fz - bz) * sz);
  }
  box(g, m, 0, 0.355 * sy, fz * sz, 2 * fx * sx, 0.04, 0.024); box(g, m, 0, 0.355 * sy, (bz - 0.025) * sz, 2 * bx * sx, 0.04, 0.024);
  // seat board + pad (trapezoid, wider at the front)
  const trap = (fw: number, bw: number, z0: number, z1: number, r: number) => {
    // rounded trapezoid: straight edges, corner radius r
    const pts = [[-fw, z0], [fw, z0], [bw, z1], [-bw, z1]].map(([x, z]) => new THREE.Vector2(x * sx, z * sz));
    const sh = new THREE.Shape();
    for (let i = 0; i < 4; i++) {
      const p0 = pts[(i + 3) % 4], p1 = pts[i], p2 = pts[(i + 1) % 4];
      const a = p0.clone().sub(p1).normalize(), b = p2.clone().sub(p1).normalize();
      const s0 = p1.clone().addScaledVector(a, r), s1 = p1.clone().addScaledVector(b, r);
      if (i === 0) sh.moveTo(s0.x, s0.y); else sh.lineTo(s0.x, s0.y);
      sh.quadraticCurveTo(p1.x, p1.y, s1.x, s1.y);
    }
    sh.closePath(); return sh;
  };
  const board = new THREE.ExtrudeGeometry(trap(0.245, 0.215, 0.235, -0.175, 0.05), { depth: 0.018, bevelEnabled: false, curveSegments: 6 });
  board.rotateX(Math.PI / 2); board.translate(0, 0.393 * sy, 0);
  const bmesh = new THREE.Mesh(board, m); bmesh.castShadow = bmesh.receiveShadow = true; g.add(bmesh);
  const pad = new THREE.ExtrudeGeometry(trap(0.232, 0.203, 0.222, -0.16, 0.06), { depth: 0.022, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 3, curveSegments: 6 });
  pad.rotateX(Math.PI / 2); pad.translate(0, (0.425 - 0.01) * sy, 0);
  const pm = new THREE.Mesh(pad, f); pm.castShadow = pm.receiveShadow = true; g.add(pm);
  // arm + back rail swept along a U (plan), section 4 verts: inner-bottom, outer-bottom, outer-top, inner-top
  const path: [number, number][] = [];
  const zs = Array.from({ length: 9 }, (_, i) => 0.232 - i * (0.06 + 0.232) / 8);
  for (const z of zs) path.push([-0.25, z]);
  for (let i = 1; i < 24; i++) { const th = Math.PI + (Math.PI * i) / 24; path.push([0.25 * Math.cos(th), -0.06 + 0.205 * Math.sin(th)]); }
  for (const z of [...zs].reverse()) path.push([0.25, z]);
  const Ls = [0]; for (let i = 1; i < path.length; i++) Ls.push(Ls[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const mid = Ls[Ls.length - 1] / 2, pos: number[] = [], idx: number[] = [];
  path.forEach((p, i) => {
    const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
    let nx = tz, nz = -tx; if (nx * p[0] + nz * (p[1] + 0.06) < 0) { nx = -nx; nz = -nz; }
    const u = Math.abs(Ls[i] - mid) / mid; let wv = Math.max(0, Math.min(1, (0.62 - u) / 0.42)); wv = wv * wv * (3 - 2 * wv);
    let hg = 0.032 + 0.103 * wv; const th = 0.046 - 0.024 * wv, top = armZ + (0.765 - armZ) * wv, lean = 0.03 * wv;
    if (u > 0.92) hg *= 1 - (u - 0.92) * 2.5;
    const ib = [p[0] - nx * th / 2, p[1] - nz * th / 2], ob = [p[0] + nx * th / 2, p[1] + nz * th / 2];
    for (const [q, y, l] of [[ib, top - hg, 0], [ob, top - hg, 0], [ob, top, lean], [ib, top, lean]] as [number[], number, number][])
      pos.push((q[0] + nx * l) * sx, y * sy, (q[1] + nz * l) * sz);
  });
  const n = path.length;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c2 = (i + 1) * 4 + ((k + 1) % 4), d2 = (i + 1) * 4 + k;
    idx.push(a, d2, c2, a, c2, b);
  }
  idx.push(0, 1, 2, 0, 2, 3); const e = (n - 1) * 4; idx.push(e, e + 2, e + 1, e, e + 3, e + 2);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  // UV along the rail so the grain follows it
  const uv: number[] = []; path.forEach((_, i) => { for (let k = 0; k < 4; k++) uv.push(Ls[i] * 2, k * 0.05); });
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  const rail = new THREE.Mesh(geo, m); rail.castShadow = rail.receiveShadow = true; g.add(rail);
  return g;
};

export const CATALOG: CatalogItem[] = [
  { type: 'sofa', category: 'โซฟา', label: 'โซฟา 3 ที่นั่ง', w: 2200, d: 900, h: 800, color: '#E6E0D6', build: sofa },
  { type: 'sofa_2', category: 'โซฟา', label: 'โซฟา 2 ที่นั่ง', w: 1600, d: 880, h: 800, color: '#E6E0D6', build: sofa },
  { type: 'sofa_l', category: 'โซฟา', label: 'โซฟาตัวแอล', w: 2600, d: 1700, h: 800, color: '#E6E0D6', build: sofaL },
  { type: 'armchair_wood', category: 'โซฟา', label: 'อาร์มแชร์โครงไม้', w: 720, d: 800, h: 800, color: '#F1EDE6', build: armchairWood },
  { type: 'armchair', category: 'โซฟา', label: 'อาร์มแชร์', w: 800, d: 800, h: 800, color: '#DCD4C8', build: armchair },
  { type: 'armchair_round', category: 'โซฟา', label: 'เก้าอี้กลม', w: 750, d: 750, h: 750, color: '#E8E2D8', build: armchairRound },
  { type: 'lounge_chair', category: 'โซฟา', label: 'เก้าอี้พักผ่อน', w: 700, d: 950, h: 800, color: '#D8CDBE', build: lounge },
  { type: 'bed', category: 'เตียง', label: 'เตียง 6 ฟุต', w: 1900, d: 2150, h: 450, color: '#C9C2B6', build: bed },
  { type: 'bed_5', category: 'เตียง', label: 'เตียง 5 ฟุต', w: 1600, d: 2100, h: 450, color: '#C9C2B6', build: bed },
  { type: 'bedding', category: 'เตียง', label: 'ที่นอน+ชุดเครื่องนอน (วางบนฐานบิลท์อิน)', w: 1800, d: 2000, h: 350, color: '#B9AE9E', build: beddingOnly },
  { type: 'bed_35', category: 'เตียง', label: 'เตียง 3.5 ฟุต', w: 1100, d: 2050, h: 450, color: '#C9C2B6', build: bed },
  { type: 'dining_table_walnut', category: 'โต๊ะ', label: 'โต๊ะอาหารไม้วอลนัท 2.00x1.00', w: 2000, d: 1000, h: 750, color: '#4A3122', build: tableWalnut },
  { type: 'dining_table', category: 'โต๊ะ', label: 'โต๊ะอาหาร 8 ที่นั่ง', w: 2400, d: 950, h: 750, color: '#D9C2A0', build: tablePedestal },
  { type: 'table', category: 'โต๊ะ', label: 'โต๊ะสี่เหลี่ยม', w: 1600, d: 800, h: 750, color: '#D9C2A0', build: table },
  { type: 'coffee_table', category: 'โต๊ะ', label: 'โต๊ะกลาง', w: 1100, d: 600, h: 400, color: '#D9C2A0', build: table },
  { type: 'side_table_round', category: 'โต๊ะ', label: 'โต๊ะข้างกลม', w: 450, d: 450, h: 520, color: '#D9C2A0', build: sideRound },
  { type: 'desk', category: 'โต๊ะ', label: 'โต๊ะทำงาน', w: 1200, d: 600, h: 750, color: '#D9C2A0', build: desk },
  { type: 'desk_long', category: 'โต๊ะ', label: 'โต๊ะทำงานยาว', w: 3000, d: 600, h: 750, color: '#D9C2A0', build: table },
  { type: 'dining_armchair', category: 'เก้าอี้', label: 'อาร์มแชร์ทานข้าว ไม้วอลนัท', w: 568, d: 530, h: 765, color: '#5A6B3C', build: diningArmchair },
  { type: 'chair', category: 'เก้าอี้', label: 'เก้าอี้', w: 500, d: 520, h: 820, color: '#B5AEA4', build: chair },
  { type: 'chair_row', category: 'เก้าอี้', label: 'เก้าอี้ (แถว)', w: 2000, d: 500, h: 820, color: '#B5AEA4', build: chairRow },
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
  { type: 'tree_round', category: 'สวน: ต้นไม้', label: 'ต้นไม้ทรงพุ่มกลม', w: 2500, d: 2500, h: 4000, color: '#55773a', build: treeRound },
  { type: 'tree_umbrella', category: 'สวน: ต้นไม้', label: 'ต้นไม้ทรงร่ม (ลีลาวดี/หูกระจง)', w: 3000, d: 3000, h: 3500, color: '#62843f', build: treeUmbrella },
  { type: 'tree_cone', category: 'สวน: ต้นไม้', label: 'ต้นไม้ทรงกรวย (สนฉัตร)', w: 1200, d: 1200, h: 3000, color: '#3f6232', build: treeCone },
  { type: 'tree_column', category: 'สวน: ต้นไม้', label: 'ต้นไม้ทรงกระบอกสูง (โมก/สนโคน)', w: 800, d: 800, h: 3000, color: '#4b6e35', build: treeColumn },
  { type: 'palm', category: 'สวน: ต้นไม้', label: 'ปาล์ม', w: 3000, d: 3000, h: 4500, color: '#5f8a3a', build: palm },
  { type: 'shrub_ball', category: 'สวน: ต้นไม้', label: 'ไม้พุ่มตัดกลม', w: 800, d: 800, h: 800, color: '#5a7d3c', build: shrubBall },
  { type: 'hedge', category: 'สวน: ต้นไม้', label: 'แนวไม้พุ่มตัดแต่ง (รั้วต้นไม้)', w: 2000, d: 500, h: 1000, color: '#4f7236', build: hedge },
  { type: 'grass_clump', category: 'สวน: ต้นไม้', label: 'หญ้าประดับ', w: 500, d: 500, h: 600, color: '#7b9a4a', build: grassClump },
  { type: 'stepping_stones', category: 'สวน: พื้น/หิน', label: 'ทางเดินหิน (ปรับจำนวนแผ่น)', w: 600, d: 3000, h: 30, color: '#b9b2a6', build: steppingStones },
  { type: 'stone_slab', category: 'สวน: พื้น/หิน', label: 'แผ่นหินเดี่ยว', w: 600, d: 400, h: 40, color: '#b9b2a6', build: stoneSlab },
  { type: 'gravel', category: 'สวน: พื้น/หิน', label: 'หินกรวดโรย', w: 2000, d: 1500, h: 30, color: '#9b958b', build: gravel },
  { type: 'pebbles_white', category: 'สวน: พื้น/หิน', label: 'หินเกล็ด/หินโรยขาว', w: 1500, d: 1000, h: 30, color: '#eceae4', build: pebbles },
  { type: 'pebbles_river', category: 'สวน: พื้น/หิน', label: 'หินแม่น้ำ', w: 1500, d: 1000, h: 40, color: '#8d8579', build: pebbles },
  { type: 'pot_round', category: 'สวน: กระถาง', label: 'กระถางกลม + ต้นไม้', w: 500, d: 500, h: 600, color: '#cfc6b8', build: potRound },
  { type: 'pot_tall', category: 'สวน: กระถาง', label: 'กระถางเหลี่ยมทรงสูง + ต้นไม้', w: 400, d: 400, h: 900, color: '#3d3b38', build: potTall },
  { type: 'pot_bowl', category: 'สวน: กระถาง', label: 'กระถางทรงชาม + ต้นไม้', w: 700, d: 700, h: 500, color: '#a39a8c', build: potBowl },
  { type: 'planter_concrete', category: 'สวน: กระถาง', label: 'แนวกระบะต้นไม้ก่อ/คสล.', w: 3000, d: 500, h: 600, color: '#bdb8b0', build: planterConcrete },
  { type: 'solar_light', category: 'สวน: ไฟ', label: 'ไฟโซล่าเซลล์ปักดิน', w: 120, d: 120, h: 450, color: '#2b2b2b', build: solarLight },
  { type: 'solar_row', category: 'สวน: ไฟ', label: 'ไฟโซล่าปักดินแนว (ปรับจำนวน)', w: 3000, d: 120, h: 450, color: '#2b2b2b', build: solarRow },
  { type: 'ext_wall', category: 'ต่อเติม', label: 'ผนังก่ออิฐฉาบ หนา 100', w: 2000, d: 100, h: 2800, color: '#e9e4dc', build: extWall },
  { type: 'ext_breeze', category: 'ต่อเติม', label: 'ผนังบล็อกช่องลม', w: 2000, d: 100, h: 2800, color: '#ddd6cb', build: extBreeze },
  { type: 'ext_door', category: 'ต่อเติม', label: 'ประตูบานเปิด', w: 900, d: 100, h: 2100, color: '#cdbfa8', build: extDoor },
  { type: 'ext_slide', category: 'ต่อเติม', label: 'ประตูบานเลื่อนอลูมิเนียม', w: 1800, d: 100, h: 2100, color: '#4a3f35', build: extSlide },
  { type: 'ext_roof', category: 'ต่อเติม', label: 'หลังคาเมทัลชีท + แป (ยกระดับได้)', w: 3000, d: 3000, h: 2900, color: '#8e9193', build: extRoof },
  { type: 'ext_post', category: 'ต่อเติม', label: 'เสาเหล็ก 100x100', w: 100, d: 100, h: 2900, color: '#4b4d50', build: extPost },
  { type: 'washer_stack', category: 'ซักล้าง', label: 'เครื่องซัก + อบผ้า ซ้อน', w: 600, d: 650, h: 1750, color: '#e8e8e8', build: washerStack },
  { type: 'dryer', category: 'ซักล้าง', label: 'เครื่องอบผ้า', w: 600, d: 650, h: 850, color: '#e8e8e8', build: washer },
  { type: 'laundry_sink', category: 'ซักล้าง', label: 'อ่างซักล้างสแตนเลส', w: 600, d: 500, h: 850, color: '#c9ced2', build: laundrySink },
  { type: 'water_tank', category: 'ซักล้าง', label: 'ถังเก็บน้ำ 1000 ลิตร', w: 1000, d: 1000, h: 1400, color: '#e9e3d4', build: waterTank },
  { type: 'pump', category: 'ซักล้าง', label: 'ปั๊มน้ำ', w: 450, d: 350, h: 550, color: '#2f5f9a', build: pump },
  { type: 'wash_pit', category: 'ซักล้าง', label: 'ที่ซักล้างก่อพื้น (เข้ามุม)', w: 1500, d: 825, h: 1500, color: '#ecebe8', build: washPit },
  { type: 'wall_drying_rail', category: 'ซักล้าง', label: 'ราวตากผ้าสแตนเลสติดผนัง', w: 1250, d: 400, h: 64, z: 1860, color: '#c9cacc', build: wallRail },
  { type: 'drying_rack', category: 'ซักล้าง', label: 'ราวตากผ้า', w: 1500, d: 600, h: 1600, color: '#c9ced2', build: dryingRack },
  { type: 'washer', category: 'เครื่องใช้ไฟฟ้า', label: 'เครื่องซักผ้า', w: 600, d: 600, h: 850, color: '#e8e8e8', build: washer },
  { type: 'aircon', category: 'เครื่องใช้ไฟฟ้า', label: 'แอร์ติดผนัง', w: 900, d: 250, h: 300, color: '#f2f2f2', build: aircon },
  { type: 'car', category: 'รถยนต์', label: 'รถยนต์', w: 1800, d: 4500, h: 1500, color: '#7b8a7a', build: car },
  { type: 'car_van', category: 'รถยนต์', label: 'รถตู้/MPV', w: 1850, d: 4950, h: 1900, color: '#e9e9e6', build: car },
];
export const CATEGORIES = [...new Set(CATALOG.map((c) => c.category))];
export const byType = (t: string) => CATALOG.find((c) => c.type === t) ?? CATALOG.find((c) => c.type === 'cabinet')!;
