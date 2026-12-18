import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { H, roomById, polyBBox, polyArea, polyCentroid, pointInPoly, SITE_ROOM } from './data';
import { M } from './geom';
import { CLIP, mat } from './materials';
import { buildHouse } from './build/house';
import { CATALOG, CATEGORIES, byType } from './furniture/catalog';
import { Furniture, defaultItems, floorGroup, type FItem } from './app/furniture';
import { Walk } from './app/walk';
import { Lighting, fmtHour, type LightMode } from './app/lighting';
import { Post, type Quality } from './app/post';
import { Review, REVIEW } from './app/review';
import { exportForBake, applyBake, probeMaterial, localProbe, SETTINGS, BAKE_U, type BakeInfo } from './app/bake';
import type { XY, Room } from './types';
import { designsFor, thumb, SWATCHES } from './app/designs';

type View = 'iso' | 'plan' | 'walk';
type FloorMode = 'FL1' | 'FL2' | 'ALL';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const isTouch = matchMedia('(pointer:coarse)').matches;
if (isTouch) document.body.classList.add('touch');

// ---------------- renderer & scene ----------------
const canvas = $<HTMLCanvasElement>('#c');
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const labelR = new CSS2DRenderer({ element: $('#labels') });

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e8edf0');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const hemi = new THREE.HemisphereLight('#fdfbf6', '#b8a98f', 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff4e2', 2.4);
sun.position.set(-8, 22, 20); sun.target.position.set(5, 0, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 2048 : 4096, isTouch ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

// ---------------- house ----------------
const hb = buildHouse();
const houseRoot = new THREE.Group(); houseRoot.name = 'house';
for (const g of hb.layers.values()) houseRoot.add(g);
scene.add(houseRoot);
hb.planSymbols.visible = false; scene.add(hb.planSymbols);
// surrounding land beyond the plot (road level), so eye-level views and the Blender renders have a horizon
const ctxGround = new THREE.Mesh(new THREE.CircleGeometry(160, 72).rotateX(-Math.PI / 2), mat('plain:#8b866c'));
ctxGround.position.set(5.2, -0.01, 8); ctxGround.receiveShadow = true; ctxGround.name = 'context-ground';
scene.add(ctxGround);

// section poché (dark fill where walls are cut)
const pocheMat = new THREE.MeshBasicMaterial({ color: '#3b3833', side: THREE.DoubleSide });
const poche = new THREE.Mesh(new THREE.BufferGeometry(), pocheMat); poche.renderOrder = 2; scene.add(poche);

// lighting: sun by time of day + luminaires from E-11 / E-15
const QUALITY: Quality = (localStorage.getItem('b8.quality') as Quality) || (isTouch ? 'low' : 'high');
const lights = new Lighting(scene, sun, hemi, renderer, QUALITY === 'high' ? 14 : 6, QUALITY === 'high' ? 6 : 2);
const LS = { markers: false, review: localStorage.getItem('b8.review') !== '0' };

// furniture
const furn = new Furniture(hb);
scene.add(furn.group);

// review pins (G-1 fit, G-2 drawing vs render) — temporary, see src/app/review.ts
const review = new Review((room) => { if (S.room !== room) flyToRoom(room); });
scene.add(review.group);

// ---------------- cameras ----------------
const CENTER = new THREE.Vector3(5.2, 2, 8);
const isoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 200);
isoCam.position.copy(CENTER).add(new THREE.Vector3(14, 13, 17));
isoCam.zoom = 1;
const isoCtl = new OrbitControls(isoCam, canvas);
isoCtl.target.copy(CENTER); isoCtl.enableDamping = true; isoCtl.dampingFactor = 0.12;
isoCtl.maxPolarAngle = Math.PI / 2 - 0.02; isoCtl.minZoom = 0.3; isoCtl.maxZoom = 12;
isoCtl.screenSpacePanning = true;

const planCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
planCam.up.set(0, 0, -1); planCam.position.set(5.2, 60, 8); planCam.lookAt(5.2, 0, 8);
const planCtl = new OrbitControls(planCam, canvas);
planCtl.target.set(5.2, 0, 8); planCtl.enableRotate = false; planCtl.screenSpacePanning = true;
planCtl.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
planCtl.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
planCtl.minZoom = 0.3; planCtl.maxZoom = 15; planCtl.enabled = false;

const walkColliders = hb.colliders.filter((c) => !(c.kind === 'glass' && H.openings.find((o) => o.id === c.id)?.operation === 'slide_partition'));
const walk = new Walk(canvas, walkColliders, () => hb.walkables.filter((w) => w.visible));
walk.extraObstacles = () => furn.items.filter((i) => !furn.isRug(i) && furnVisible(i)).map((i) => ({ poly: furn.footprint(i), z0: furn.level(i), z1: furn.level(i) + i.h }));

const post = new Post(renderer, scene, isoCam, QUALITY);
const HALF = 11; // iso/plan half height in metres at zoom 1
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); labelR.setSize(w, h); post?.setSize(w, h);
  const a = w / Math.max(1, h);
  for (const c of [isoCam, planCam]) { c.left = -HALF * a; c.right = HALF * a; c.top = HALF; c.bottom = -HALF; c.updateProjectionMatrix(); }
  walk.cam.aspect = a; walk.cam.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

// ---------------- state ----------------
const COUNTED = new Set(['chair_row', 'stepping_stones', 'solar_row']);
const S = {
  view: 'iso' as View, floor: 'ALL' as FloorMode, cut: 9500, low: false,
  builtins: true, furniture: true, curtains: true, roof: true, site: true,
  room: 'fl1_living', measure: false, cat: CATEGORIES[0], iso: false,
};
const activeCam = () => (S.view === 'iso' ? isoCam : S.view === 'plan' ? planCam : walk.cam);
const furnVisible = (it: FItem) => S.furniture && floorShown(it.floor);
function floorShown(f: string) {
  if (S.view === 'walk' || S.floor === 'ALL') return true;
  if (S.floor === 'FL1') return f === 'FL1' || f === 'SITE';
  return true;
}

// ---------------- isolate one room (clip box around it) ----------------
const ISO = [0, 1, 2, 3, 4].map(() => new THREE.Plane());
function isoRect(): [number, number, number, number] | null {
  if (!S.iso || S.view === 'walk' || S.room === SITE_ROOM.id) return null;
  const r = roomById(S.room); if (!r) return null;
  const b = polyBBox(r.polygon), p = 350;
  return [b[0] - p, b[1] - p, b[2] + p, b[3] + p];
}
const inIso = (x: number, y: number) => { const b = isoRect(); return !b || (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]); };
/** cut height that opens the isolated room from above: its ceiling, or over a roof/canopy for outdoor rooms */
function isoCut() {
  const r = roomById(S.room); if (!r) return S.cut;
  if (r.id === SITE_ROOM.id) return 9500;
  return r.ceiling_height ? r.level + r.ceiling_height - 20 : r.level + 3600;
}
function setIso(on: boolean) {
  S.iso = on; $('#btnIso').classList.toggle('on', on);
  if (on) {
    const r = roomById(S.room)!;
    if (S.view === 'walk') setView('iso');
    flyToRoom(r.id);
    const fl = floorGroup(r.floor) as FloorMode;
    setFloor(r.id === SITE_ROOM.id ? 'ALL' : fl);
    S.cut = isoCut(); ($('#cut') as HTMLInputElement).value = String(S.cut);
    hint(`แยกเฉพาะ ${r.name} · เลือกห้องอื่นจากรายการได้ · กด I หรือปุ่มอีกครั้งเพื่อกลับ`);
  } else hint('');
  applyVisibility();
}

function applyVisibility() {
  const cut = S.view === 'walk' ? 1e5 : S.cut;
  const ib = isoRect();
  CLIP.global.length = 1; CLIP.walls.length = 1;
  if (ib) {
    ISO[0].set(new THREE.Vector3(1, 0, 0), -ib[0] * M); ISO[1].set(new THREE.Vector3(-1, 0, 0), ib[2] * M);
    ISO[2].set(new THREE.Vector3(0, 0, 1), -ib[1] * M); ISO[3].set(new THREE.Vector3(0, 0, -1), ib[3] * M);
    ISO[4].set(new THREE.Vector3(0, 1, 0), -((roomById(S.room)?.level ?? 0) - 450) * M); // floors below stay hidden
    CLIP.global.push(...ISO); CLIP.walls.push(...ISO);
  }
  CLIP.cut.constant = cut * M;
  const lowAt = (S.floor === 'FL1' ? 400 : 4000) + 1000;
  CLIP.low.constant = lowAt * M;
  CLIP.walls[0] = S.low && S.view !== 'walk' ? CLIP.low : CLIP.cut;
  for (const [name, g] of hb.layers) {
    const [fl, cat] = name.split('|');
    let v = floorShown(fl);
    if (fl === 'ROOF') v = S.view === 'walk' || (!!ib && S.roof) || (S.roof && (cat === 'canopy'
      // lower roofs (laundry canopy, top ~3.9 m) stay while the cut is above them, so the roofs step down with the cut (owner)
      ? (S.floor === 'ALL' || S.floor === 'FL1') && cut >= 3900
      : S.floor === 'ALL' && cut >= 8700));
    if (fl === 'SITE') v = S.site || S.view === 'walk';
    if (cat === 'builtins') v &&= S.builtins;
    if (cat === 'dressings') v &&= S.curtains;
    if (cat === 'ceiling') v &&= S.view !== 'plan'; // faces down only (FrontSide): seen from inside, culled from above
    if (cat === 'exterior' && S.view === 'plan' && fl !== 'FL1') v &&= S.floor !== 'FL1';
    g.visible = v;
  }
  ctxGround.visible = (S.site || S.view === 'walk') && S.view !== 'plan' && !ib;
  furn.setVisibleFloors((f) => furnVisible({ floor: f } as FItem));
  if (!S.furniture || S.view === 'walk') furn.hideSel(); else furn.refreshSel();
  hb.planSymbols.visible = S.view === 'plan';
  for (const l of hb.planSymbols.children) l.visible = S.floor === 'FL1' ? l.userData.floor === 'FL1' : l.userData.floor !== 'FL1';
  planLabels.visible = S.view === 'plan';
  for (const c of planLabels.children) c.visible = S.view === 'plan' && inIso(c.position.x / M, c.position.z / M) && (c.userData.floor === '*' || (S.floor === 'FL1' ? c.userData.floor === 'FL1' : c.userData.floor !== 'FL1'));
  updatePoche(); updateFurnOutline();
  lights.setFloorFilter((f) => S.view === 'walk' || S.floor === 'ALL' || (f.floor === 'MEZZ' ? 'FL2' : f.floor) === S.floor);
  lights.refreshVisibility(S.view === 'walk' ? 1e5 : S.cut, S.view === 'walk', LS.markers, S.view);
  review.refresh(LS.review && !ib, (f) => S.view === 'walk' || S.floor === 'ALL' || f === S.floor, S.view === 'walk' ? 1e5 : S.cut);
  lightsDirty = true;
  // the bake is only valid for the closed house (walk, or the whole house with its roof)
  const opened = !(S.view === 'walk' || (S.view !== 'plan' && !ib && S.roof && S.floor === 'ALL' && cut >= 8700));
  ctxGround.visible &&= !opened; // eye-level context for the baked view only
  if (lights.opened !== opened) { lights.opened = opened; lights.apply(); if (lights.baked) post.setBaked(lights.bakeOn); }
  const out = $('#cutVal') as HTMLOutputElement;
  out.textContent = S.cut >= 9500 ? 'ทั้งหลัง' : `+${(S.cut / 1000).toFixed(2)} ม.`;
}

/** Dark fill on walls/columns where the section plane cuts them. */
function updatePoche() {
  const pts: number[] = [];
  const wallCut = S.low ? Math.min(S.cut, (S.floor === 'FL1' ? 400 : 4000) + 1000) : S.cut;
  if (S.view !== 'walk') for (const c of hb.colliders) {
    if (c.kind !== 'wall' && c.kind !== 'column') continue;
    if (!floorShown(c.floor)) continue;
    const z = c.kind === 'wall' ? wallCut : S.cut;
    if (!(z > c.z0 && z < c.z1)) continue;
    const [x0, y0, x1, y1] = c.rect, y = z * M - 0.001;
    pts.push(x0 * M, y, y0 * M, x1 * M, y, y0 * M, x1 * M, y, y1 * M, x0 * M, y, y0 * M, x1 * M, y, y1 * M, x0 * M, y, y1 * M);
  }
  poche.geometry.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  poche.geometry = g;
}

// furniture outlines in plan view
const furnOutline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x4a443c, depthTest: false }));
furnOutline.renderOrder = 5; scene.add(furnOutline);
function updateFurnOutline() {
  const v: number[] = [];
  if (S.view === 'plan' && S.furniture) for (const it of furn.items) {
    if (!furnVisible(it)) continue;
    const fp = furn.footprint(it), y = (furn.level(it) + Math.min(it.h, 1100) + 5) * M;
    for (let i = 0; i < 4; i++) { const a = fp[i], b = fp[(i + 1) % 4]; v.push(a[0] * M, y, a[1] * M, b[0] * M, y, b[1] * M); }
  }
  furnOutline.geometry.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  furnOutline.geometry = g;
}

// ---------------- plan labels ----------------
const planLabels = new THREE.Group(); scene.add(planLabels);
function tag(html: string, cls: string, x: number, y: number, z: number, floor: string) {
  const el = document.createElement('div'); el.className = 'tag ' + cls; el.innerHTML = html;
  const o = new CSS2DObject(el); o.position.set(x * M, z * M, y * M); o.userData.floor = floor; planLabels.add(o); return o;
}
function buildPlanLabels() {
  for (const r of H.rooms) {
    if (r.floor === 'MEZZ' && r.id === 'mz_balcony') continue;
    const b = polyBBox(r.polygon); let [cx, cy] = polyCentroid(r.polygon);
    if (!pointInPoly(cx, cy, r.polygon)) [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const w = (b[2] - b[0]) / 1000, d = (b[3] - b[1]) / 1000, a = polyArea(r.polygon) / 1e6;
    const lv = r.level >= 0 ? `+${(r.level / 1000).toFixed(2)}` : (r.level / 1000).toFixed(2);
    if (a < 5) { tag(`<b>${r.name}</b>`, 'tag-room small', cx, cy, r.level + 10, r.floor); continue; }
    tag(`<b>${r.name}</b><small>${w.toFixed(2)} × ${d.toFixed(2)} ม. · ${a.toFixed(1)} ม²<br>FFL ${lv}</small>`, 'tag-room', cx, cy, r.level + 10, r.floor);
  }
  for (const o of H.openings) {
    const [x0, y0, x1, y1] = o.rect;
    const L = Math.max(x1 - x0, y1 - y0);
    tag(`${o.code} ${(L / 1000).toFixed(2)}`, 'tag-op', (x0 + x1) / 2, (y0 + y1) / 2, o.sill + 20, o.floor);
  }
  // grid bubbles + chain dimensions
  const gx = Object.entries(H.grid.x).sort((a, b) => a[1] - b[1]);
  const gy = Object.entries(H.grid.y).sort((a, b) => a[1] - b[1]);
  const top = -1700, left = -3000, lines: number[] = [];
  for (const [n, x] of gx) { tag(n, 'tag-grid', x, top, 0, '*'); lines.push(x, -1450, x, 16500); }
  for (const [n, y] of gy) { tag(n, 'tag-grid', left, y, 0, '*'); lines.push(-2750, y, 12400, y); }
  for (let i = 0; i < gx.length - 1; i++) tag(`${gx[i + 1][1] - gx[i][1]}`, 'tag-dim', (gx[i][1] + gx[i + 1][1]) / 2, top + 350, 0, '*');
  for (let i = 0; i < gy.length - 1; i++) { if (gy[i + 1][1] - gy[i][1] < 300) continue; tag(`${gy[i + 1][1] - gy[i][1]}`, 'tag-dim', left + 650, (gy[i][1] + gy[i + 1][1]) / 2, 0, '*'); }
  tag(`รวม ${gx[gx.length - 1][1] - gx[0][1]}`, 'tag-dim', (gx[0][1] + gx[gx.length - 1][1]) / 2, top - 450, 0, '*');
  tag(`รวม ${gy[gy.length - 1][1] - gy[0][1]}`, 'tag-dim', left - 900, (gy[0][1] + gy[gy.length - 1][1]) / 2, 0, '*');
  const v: number[] = [];
  for (let i = 0; i < lines.length; i += 4) v.push(lines[i] * M, 9.6, lines[i + 1] * M, lines[i + 2] * M, 9.6, lines[i + 3] * M);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const gl = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: 0x9a8f80, dashSize: 0.25, gapSize: 0.12, transparent: true, opacity: 0.6 }));
  gl.computeLineDistances(); gl.userData.floor = '*'; planLabels.add(gl);
}
buildPlanLabels();

// ---------------- views & floors ----------------
function setView(v: View) {
  if (S.view === 'walk' && v !== 'walk' && document.pointerLockElement) document.exitPointerLock();
  if (v !== 'walk' && ptm?.active) stopPT();
  S.view = v;
  isoCtl.enabled = v === 'iso'; planCtl.enabled = v === 'plan'; walk.active = v === 'walk';
  document.body.classList.toggle('walk', v === 'walk');
  document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v === 'plan') { if (S.floor === 'ALL') setFloor('FL1', false); else setFloor(S.floor, false); }
  if (v === 'walk') {
    setMeasure(false);
    walkInRoom(S.room);
  }
  applyVisibility();
  hint(v === 'walk' ? (isTouch ? 'จอยซ้ายล่างเพื่อเดิน · ลากจอเพื่อหมุน' : 'คลิกจอเพื่อหมุนด้วยเมาส์ · WASD เดิน') : '');
}
function setFloor(f: FloorMode, setCut = true) {
  if (S.view === 'plan' && f === 'ALL') f = 'FL2';
  S.floor = f;
  if (setCut || S.view === 'plan') S.cut = f === 'FL1' ? 1600 : f === 'FL2' ? 5200 : 9500;
  ($('#cut') as HTMLInputElement).value = String(S.cut);
  document.querySelectorAll<HTMLButtonElement>('#floors button').forEach((b) => b.classList.toggle('on', b.dataset.floor === f));
  applyVisibility();
}
function interiorPoint(r: Room): XY {
  const [cx, cy] = polyCentroid(r.polygon);
  if (pointInPoly(cx, cy, r.polygon)) return [cx, cy];
  const b = polyBBox(r.polygon);
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
    const x = b[0] + ((b[2] - b[0]) * i) / 10, y = b[1] + ((b[3] - b[1]) * j) / 10;
    if (pointInPoly(x, y, r.polygon)) return [x, y];
  }
  return [cx, cy];
}

/** Walk start: the render camera of this room if any, else the room centre looking along its long side. */
function walkInRoom(id: string) {
  const r = roomById(id)!;
  const cam = H.render_cameras.find((c) => c.room === id);
  if (cam) { walk.start(cam.pos, r.level, cam.look); return; }
  const c = interiorPoint(r), b = polyBBox(r.polygon);
  const look: XY = b[2] - b[0] >= b[3] - b[1] ? [b[0], c[1]] : [c[0], b[3]];
  walk.start(c, r.level, look);
}

// fly animation
let fly: { t: number; from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; z0: number; z1: number; cam: THREE.OrthographicCamera; ctl: OrbitControls } | null = null;
function flyToRoom(id: string) {
  const r = roomById(id); if (!r) return;
  S.room = id; ($('#roomSel') as HTMLSelectElement).value = id;
  const fl = floorGroup(r.floor) as FloorMode;
  if (S.view !== 'walk' && S.floor !== fl) setFloor(fl);
  const b = polyBBox(r.polygon);
  const c = interiorPoint(r);
  const span = Math.max((b[2] - b[0]) * M, (b[3] - b[1]) * M, 3);
  if (S.view === 'walk') { walkInRoom(id); renderRoomPanel(); return; }
  const cam = S.view === 'plan' ? planCam : isoCam, ctl = S.view === 'plan' ? planCtl : isoCtl;
  const toT = new THREE.Vector3(((b[0] + b[2]) / 2) * M, r.level * M, ((b[1] + b[3]) / 2) * M);
  const off = cam.position.clone().sub(ctl.target);
  if (S.view === 'iso') off.setLength(30);
  const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  const z1 = Math.min(ctl.maxZoom, (2 * HALF * Math.min(1, aspect)) / (span * (S.iso ? 2.2 : 1.5)));
  fly = { t: 0, from: cam.position.clone(), to: toT.clone().add(off), fromT: ctl.target.clone(), toT, z0: cam.zoom, z1, cam, ctl };
  renderRoomPanel();
}

// ---------------- picking & dragging ----------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function setNdc(e: PointerEvent | MouseEvent) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, activeCam());
}
function shown(o: THREE.Object3D) { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; }
function pickFurniture(): string | null {
  const hits = ray.intersectObjects([...furn.meshes.values()], true).filter((h) => shown(h.object) && h.point.y <= S.cut * M + 0.01);
  return hits.length ? (hits[0].object.userData.itemId as string) : null;
}
function pickAny(): THREE.Intersection | null {
  const objs = [houseRoot, furn.group];
  const hits = ray.intersectObjects(objs, true).filter((h) => shown(h.object) && (h.object as THREE.Mesh).isMesh && h.point.y <= (S.view === 'walk' ? 1e3 : S.cut * M + 0.005));
  return hits[0] ?? null;
}

// Furniture is never dragged: a click selects it. Adding, moving and duplicating all go through a placement
// mode where the next click on a floor (any storey, or the garden) sets the spot.
type Place = { kind: 'add'; type: string } | { kind: 'move' | 'dup'; id: string };
let place: Place | null = null;
const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x1b7fd6, depthTest: false }));
ghost.renderOrder = 12; ghost.visible = false; scene.add(ghost);
function placeSize(): { w: number; d: number; h: number; rot: number } | null {
  if (!place) return null;
  if (place.kind === 'add') { const c = byType(place.type); return { w: c.w, d: c.d, h: c.h, rot: 0 }; }
  const it = furn.byId(place.id); return it ? { w: it.w, d: it.d, h: it.h, rot: it.rot } : null;
}
function startPlace(p: Place) {
  place = p; setMeasure(false); closePanels();
  if (!S.furniture) { S.furniture = true; ($('#tFurniture') as HTMLInputElement).checked = true; applyVisibility(); }
  canvas.style.cursor = 'crosshair';
  hint(p.kind === 'move' ? 'คลิกตำแหน่งใหม่ในบ้าน · Esc ยกเลิก' : 'คลิกเลือกตำแหน่งที่จะวางในบ้าน (เลือกชั้นที่ต้องการดูก่อนได้) · Esc ยกเลิก');
}
function endPlace() { place = null; ghost.visible = false; canvas.style.cursor = ''; hint(''); }
/** Room under the pointer: the floor the ray hit, so a click on the upper storey lands there, not on the room below. */
function placeTarget(): { room: Room; x: number; y: number } | null {
  const h = pickAny(); if (!h) return null;
  const x = h.point.x / M, y = h.point.z / M, z = h.point.y / M;
  const cands = [...H.rooms, SITE_ROOM].filter((r) => pointInPoly(x, y, r.polygon) && r.level <= z + 150);
  if (!cands.length) return null;
  const room = cands.reduce((a, b) => (b.level > a.level ? b : a));
  return { room, x, y };
}
function placeClick() {
  const t = placeTarget(), p = place!;
  if (!t) { hint('วางได้บนพื้นห้องหรือสวนเท่านั้น ลองคลิกที่พื้นอีกครั้ง · Esc ยกเลิก'); return; }
  let id: string;
  if (p.kind === 'add') id = furn.add(p.type, t.room.id, [t.x, t.y]).id;
  else if (p.kind === 'dup') {
    const o = furn.byId(p.id); if (!o) return endPlace();
    const n = furn.add(o.type, t.room.id, [t.x, t.y]); id = n.id;
    furn.update(id, { w: o.w, d: o.d, h: o.h, rot: o.rot, color: o.color, count: o.count, z: o.z, name: o.name }, false);
  } else { id = p.id; furn.update(id, { room: t.room.id, floor: t.room.floor, x: t.x, y: t.y }, false); }
  const it = furn.byId(id)!;
  const [x, y] = furn.snapPos(it, t.x, t.y); furn.update(id, { x, y }, false); furn.commit();
  endPlace(); select(id); applyVisibility();
}
let down: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', (e) => {
  if (!place || S.view === 'walk') return;
  setNdc(e);
  const t = placeTarget(), sz = placeSize();
  if (!t || !sz) { ghost.visible = false; return; }
  ghost.position.set(t.x * M, (t.room.level + sz.h / 2) * M, t.y * M);
  ghost.scale.set(sz.w * M, sz.h * M, sz.d * M); ghost.rotation.y = (sz.rot * Math.PI) / 180; ghost.visible = true;
});
canvas.addEventListener('pointerup', (e) => {
  const click = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
  down = null;
  if (!click || S.view === 'walk' || e.button !== 0) return;
  setNdc(e);
  if (place) placeClick();
  else if (S.measure) measureClick();
  else select(S.furniture ? pickFurniture() : null);
});

// ---------------- floating furniture toolbar: move · rotate · duplicate · size · colour · design · delete ----------------
// `var`: select() can run before this section is evaluated.
var FB: { move: boolean; pop: string | null; drag: { id: string; dx: number; dy: number; pid: number; moved: boolean; sx: number; sy: number } | null } = { move: false, pop: null, drag: null };
const _fbb = new THREE.Box3(), _fbv = new THREE.Vector3();
function updateFbar() {
  const bar = document.getElementById('fbar'); if (!bar) return;
  const it = furn.byId(furn.selected), g = it ? furn.meshes.get(it.id) : undefined;
  if (!it || !g || S.view === 'walk' || place || !S.furniture || !shown(g)) { bar.hidden = true; if (!it && FB.pop) closePop(); return; }
  _fbb.setFromObject(g); if (_fbb.isEmpty()) { bar.hidden = true; return; }
  _fbv.set((_fbb.min.x + _fbb.max.x) / 2, Math.min(_fbb.max.y, S.cut * M), (_fbb.min.z + _fbb.max.z) / 2).project(activeCam());
  if (_fbv.z > 1) { bar.hidden = true; return; }
  const W = canvas.clientWidth, Hh = canvas.clientHeight;
  bar.hidden = false;
  const w = bar.offsetWidth, h = bar.offsetHeight;
  const x = Math.min(W - w / 2 - 6, Math.max(w / 2 + 6, ((_fbv.x + 1) / 2) * W));
  const y = Math.min(Hh - 6, Math.max(h + 6, ((1 - _fbv.y) / 2) * Hh - 16));
  bar.style.left = `${x}px`; bar.style.top = `${y}px`;
  bar.querySelector('[data-fa="move"]')?.classList.toggle('on', FB.move);
  for (const k of ['size', 'color', 'design']) bar.querySelector(`[data-fa="${k}"]`)?.classList.toggle('on', FB.pop === k);
}
function setMoveMode(on: boolean) {
  if (FB.move === on) return;
  FB.move = on;
  if (on) { closePop(); hint('ลากชิ้นนี้ไปวางที่ใหม่ หรือแตะจุดบนพื้นที่จะวาง'); } else hint('');
}
function closePop() { FB.pop = null; const p = document.getElementById('fpop'); if (p) { p.hidden = true; p.innerHTML = ''; } }
/** Floor point under the pointer, ignoring furniture (so the piece being dragged never catches the ray). */
function floorTarget(): { room: Room; x: number; y: number } | null {
  const cut = S.view === 'walk' ? 1e3 : S.cut * M + 0.005;
  const h = ray.intersectObjects([houseRoot], true).find((h) => shown(h.object) && (h.object as THREE.Mesh).isMesh && h.point.y <= cut);
  if (!h) return null;
  const x = h.point.x / M, y = h.point.z / M, z = h.point.y / M;
  const cands = [...H.rooms, SITE_ROOM].filter((r) => pointInPoly(x, y, r.polygon) && r.level <= z + 150);
  if (!cands.length) return null;
  return { room: cands.reduce((a, b) => (b.level > a.level ? b : a)), x, y };
}
function dragTo(t: { room: Room; x: number; y: number }) {
  const d = FB.drag!, it = furn.byId(d.id); if (!it) return;
  const x = t.x + d.dx, y = t.y + d.dy;
  furn.update(it.id, { room: t.room.id, floor: t.room.floor, x, y }, false);
  const [sx, sy] = furn.snapPos(it, x, y); furn.update(it.id, { x: sx, y: sy }, false);
}
// capture phase: runs before the orbit controls, so dragging the selected piece never also turns the view
canvas.addEventListener('pointerdown', (e) => {
  if (S.view === 'walk' || place || S.measure || e.button !== 0) return;
  const it = furn.byId(furn.selected); if (!it) return;
  setNdc(e);
  const onItem = pickFurniture() === it.id;
  if (!FB.move && !onItem) return;
  const t = floorTarget();
  e.stopImmediatePropagation(); e.preventDefault();
  isoCtl.enabled = planCtl.enabled = false;
  canvas.setPointerCapture(e.pointerId);
  FB.drag = { id: it.id, dx: onItem && t ? it.x - t.x : 0, dy: onItem && t ? it.y - t.y : 0, pid: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY };
  if (!onItem && t) { dragTo(t); FB.drag.moved = true; }
}, { capture: true });
canvas.addEventListener('pointermove', (e) => {
  const d = FB.drag; if (!d || e.pointerId !== d.pid) return;
  e.stopImmediatePropagation();
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
  setNdc(e); const t = floorTarget(); if (t) { dragTo(t); d.moved = true; }
}, { capture: true });
const endDrag = (e: PointerEvent) => {
  const d = FB.drag; if (!d || e.pointerId !== d.pid) return;
  e.stopImmediatePropagation();
  FB.drag = null; down = null;
  isoCtl.enabled = S.view === 'iso'; planCtl.enabled = S.view === 'plan';
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  if (d.moved) { furn.commit(); setMoveMode(false); renderRoomPanel(); }
};
canvas.addEventListener('pointerup', endDrag, { capture: true });
canvas.addEventListener('pointercancel', endDrag, { capture: true });

function dupSel() {
  const o = furn.byId(furn.selected); if (!o) return;
  const off = Math.max(300, Math.min(o.w, o.d) + 100);
  const n = furn.add(o.type, o.room, [o.x + off, o.y + off]);
  furn.update(n.id, { w: o.w, d: o.d, h: o.h, rot: o.rot, color: o.color, count: o.count, z: o.z, name: o.name }, false);
  const [x, y] = furn.snapPos(n, n.x, n.y); furn.update(n.id, { x, y });
  select(n.id); setMoveMode(true); hint('สำเนาแล้ว · ลากไปวางที่ต้องการ');
}
function swapDesign(type: string) {
  const it = furn.byId(furn.selected); if (!it || it.type === type) return;
  const old = byType(it.type), nu = byType(type);
  const keepColor = it.color.toLowerCase() !== old.color.toLowerCase();
  furn.update(it.id, { type, w: nu.w, d: nu.d, h: nu.h, z: (it.z ?? 0) === (old.z ?? 0) ? nu.z : it.z, color: keepColor ? it.color : nu.color, name: undefined, count: it.count ?? (type === 'chair_row' ? 3 : type === 'stepping_stones' || type === 'solar_row' ? 5 : undefined) }, false);
  const [x, y] = furn.snapPos(it, it.x, it.y); furn.update(it.id, { x, y });
  renderRoomPanel(); openPop('design');
}
function openPop(kind: string | null) {
  const p = $('#fpop'), it = furn.byId(furn.selected);
  if (!kind || !it) { closePop(); return; }
  setMoveMode(false); FB.pop = kind; p.hidden = false;
  const head = (t: string) => `<div class="fp-h"><span>${t}</span><button data-fp="close" aria-label="ปิด">✕</button></div>`;
  if (kind === 'size') {
    const f = (k: string, label: string, v: number, min: number) => `<label>${label}<span class="fp-step"><button data-step="${k}:-50">−</button><input type="number" step="10" min="${min}" data-k="${k}" value="${Math.round(v)}"><button data-step="${k}:50">+</button></span></label>`;
    p.innerHTML = head(`ขนาด · ${esc(it.name || byType(it.type).label)} (มม.)`) + `<div class="fp-dims">${f('w', 'กว้าง', it.w, 50)}${f('d', 'ลึก', it.d, 10)}${f('h', 'สูง', it.h, 5)}</div>
      <div class="fp-dims" style="margin-top:8px">${f('z', 'ยกจากพื้น', it.z ?? 0, 0)}<span></span><button data-fp="reset" style="align-self:end">ขนาดมาตรฐาน</button></div>`;
  } else if (kind === 'color') {
    const cur = it.color.toLowerCase();
    p.innerHTML = head('สี') + `<div class="fp-sw">${SWATCHES.map((c) => `<button data-color="${c}" class="${c.toLowerCase() === cur ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
      <label class="fp-custom">สีอื่น <input type="color" data-k="color" value="${it.color}"></label>`;
  } else if (kind === 'design') {
    const list = [byType(it.type), ...designsFor(it.type)];
    p.innerHTML = head('เปลี่ยนดีไซน์') + (list.length > 1
      ? `<div class="fp-designs">${list.map((c, i) => `<button data-type="${c.type}" class="${i === 0 ? 'cur' : ''}"><img alt="" src="${thumb(c.type)}">${esc(c.label)}<small>${c.w}×${c.d}×${c.h}</small></button>`).join('')}</div>`
      : '<div class="msg info">ยังไม่มีดีไซน์อื่นสำหรับชิ้นนี้</div>');
  }
}
$('#fbar').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#fbar').addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('button')?.dataset.fa, it = furn.byId(furn.selected); if (!a || !it) return;
  if (a === 'move') setMoveMode(!FB.move);
  else if (a === 'rot') rotateSel(90);
  else if (a === 'dup') dupSel();
  else if (a === 'del') { closePop(); setMoveMode(false); furn.remove(it.id); renderRoomPanel(); hint('ลบแล้ว · กดย้อนกลับเพื่อเอาคืน'); }
  else openPop(FB.pop === a ? null : a);
});
$('#fpop').addEventListener('pointerdown', (e) => e.stopPropagation());
$('#fpop').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'), it = furn.byId(furn.selected); if (!b || !it) return;
  if (b.dataset.fp === 'close') { closePop(); return; }
  if (b.dataset.fp === 'reset') { const c = byType(it.type); furn.update(it.id, { w: c.w, d: c.d, h: c.h, z: c.z ?? 0 }); renderRoomPanel(); openPop('size'); return; }
  if (b.dataset.step) {
    const [k, dv] = b.dataset.step.split(':'), cur = Number((it as any)[k] ?? 0), min = k === 'z' ? 0 : k === 'w' ? 50 : k === 'd' ? 10 : 5;
    furn.update(it.id, { [k]: Math.max(min, cur + Number(dv)) } as Partial<FItem>); renderRoomPanel(); openPop('size'); return;
  }
  if (b.dataset.color) { furn.update(it.id, { color: b.dataset.color }); renderRoomPanel(); openPop('color'); return; }
  if (b.dataset.type) swapDesign(b.dataset.type);
});
$('#fpop').addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement, k = t.dataset.k, it = furn.byId(furn.selected); if (!k || !it) return;
  const v = k === 'color' ? t.value : k === 'z' ? Math.max(0, Number(t.value)) : Math.max(5, Number(t.value));
  furn.update(it.id, { [k]: v } as Partial<FItem>); renderRoomPanel(); openPop(FB.pop);
});

// ---------------- measure ----------------
const meas = new THREE.Group(); scene.add(meas);
let mPts: THREE.Vector3[] = [];
function setMeasure(on: boolean) {
  S.measure = on; $('#btnMeasure').classList.toggle('on', on);
  if (!on) { meas.clear(); mPts = []; }
  hint(on ? 'คลิก 2 จุดเพื่อวัดระยะ' : '');
}
function measureClick() {
  const h = pickAny(); if (!h) return;
  if (mPts.length >= 2) { meas.clear(); mPts = []; }
  const p = h.point.clone();
  if (S.view === 'plan' && mPts.length) p.y = mPts[0].y;
  mPts.push(p);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd1495b, depthTest: false }));
  dot.position.copy(p); dot.renderOrder = 20; meas.add(dot);
  if (mPts.length === 2) {
    const [a, b] = mPts;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xd1495b, depthTest: false }));
    line.renderOrder = 20; meas.add(line);
    const d = a.distanceTo(b) / M, dh = Math.hypot(a.x - b.x, a.z - b.z) / M, dz = Math.abs(a.y - b.y) / M;
    const el = document.createElement('div'); el.className = 'tag tag-meas';
    el.textContent = `${Math.round(d).toLocaleString()} มม.` + (dz > 20 && dh > 20 ? ` (ราบ ${Math.round(dh)} · ดิ่ง ${Math.round(dz)})` : '');
    const o = new CSS2DObject(el); o.position.copy(a).add(b).multiplyScalar(0.5); meas.add(o);
    hint(`ระยะ ${Math.round(d).toLocaleString()} มม. · คลิกใหม่เพื่อวัดอีกครั้ง`);
  }
}

// ---------------- UI: rooms ----------------
const roomSel = $<HTMLSelectElement>('#roomSel');
const FLOOR_NAME: Record<string, string> = { FL1: 'ชั้น 1', MEZZ: 'ชั้นลอย', FL2: 'ชั้น 2' };
for (const f of ['FL1', 'MEZZ', 'FL2']) {
  const og = document.createElement('optgroup'); og.label = FLOOR_NAME[f];
  for (const r of H.rooms.filter((r) => r.floor === f)) { const o = document.createElement('option'); o.value = r.id; o.textContent = r.name; og.appendChild(o); }
  roomSel.appendChild(og);
}
{ const og = document.createElement('optgroup'); og.label = 'ภายนอก'; const o = document.createElement('option'); o.value = SITE_ROOM.id; o.textContent = SITE_ROOM.name; og.appendChild(o); roomSel.appendChild(og); }
roomSel.value = S.room;
roomSel.addEventListener('change', () => { if (S.iso) { S.room = roomSel.value; setIso(true); } else flyToRoom(roomSel.value); });
$('#btnIso').addEventListener('click', () => setIso(!S.iso));

// ---------------- UI: library ----------------
function renderLib() {
  $('#cats').innerHTML = CATEGORIES.map((c) => `<button data-cat="${c}" class="${c === S.cat ? 'on' : ''}">${c}</button>`).join('');
  const q = ($('#libSearch') as HTMLInputElement).value.trim().toLowerCase();
  const items = CATALOG.filter((c) => (q ? (c.label + ' ' + c.category + ' ' + c.type).toLowerCase().includes(q) : c.category === S.cat));
  $('#cats').classList.toggle('dim', !!q);
  $('#lib').innerHTML = items.map((c) => `<button data-type="${c.type}" title="คลิกแล้วเลือกตำแหน่งวางในบ้าน">${c.label}<small>${c.w}×${c.d}×${c.h} มม.</small></button>`).join('') || '<div class="empty">ไม่พบ ลองคำอื่น</div>';
}
$('#libSearch').addEventListener('input', renderLib);
$('#cats').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.cat) { S.cat = b.dataset.cat; renderLib(); } });
$('#lib').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b?.dataset.type) return;
  startPlace({ kind: 'add', type: b.dataset.type });
});
renderLib();

// ---------------- UI: right panel ----------------
function select(id: string | null) {
  if (id !== furn.selected) { closePop(); setMoveMode(false); }
  furn.selected = id; furn.refreshSel();
  const it = furn.byId(id);
  if (it && it.room !== S.room) { S.room = it.room; roomSel.value = it.room; }
  renderRoomPanel();
}
function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); }
function renderEditor() {
  const it = furn.byId(furn.selected);
  const ed = $('#editor');
  if (!it) { ed.innerHTML = `<div class="msg info">แตะเฟอร์นิเจอร์เพื่อเลือก แล้วกด ย้าย / ทำสำเนา / ลบ · เพิ่มชิ้นใหม่จากคลังแล้วคลิกตำแหน่งวาง (สแนป 50 มม. และชิดผนัง)</div>`; return; }
  const cat = byType(it.type), c = furn.check(it);
  const msgs = [
    ...c.collisions.map((n) => `<div class="msg bad">ชน: ${esc(n)}</div>`),
    ...c.doors.map((d) => `<div class="msg door">บังวงเปิดประตู ${esc(d)}</div>`),
    isFinite(c.clearance) ? `<div class="msg ${c.clearance < 600 ? 'bad' : 'info'}">ระยะทางเดินเหลือ ${Math.round(c.clearance)} มม. ถึง ${esc(c.clearWith)}${c.clearance < 600 ? ' (น้อยกว่า 600)' : ''}</div>` : '',
    !c.collisions.length && !c.doors.length ? `<div class="msg ok">ไม่ชนสิ่งใด</div>` : '',
  ].join('');
  ed.innerHTML = `<div class="card">
    <h4>${esc(it.name || cat.label)}</h4>
    <div class="grid3">
      <label>กว้าง มม.<input type="number" step="10" min="50" data-k="w" value="${it.w}"></label>
      <label>ลึก มม.<input type="number" step="10" min="10" data-k="d" value="${it.d}"></label>
      <label>สูง มม.<input type="number" step="10" min="5" data-k="h" value="${it.h}"></label>
    </div>
    <div class="grid3">
      <label>X มม.<input type="number" step="10" data-k="x" value="${Math.round(it.x)}"></label>
      <label>Y มม.<input type="number" step="10" data-k="y" value="${Math.round(it.y)}"></label>
      <label>ยกจากพื้น มม.<input type="number" step="10" min="0" data-k="z" value="${Math.round(it.z ?? 0)}"></label>
    </div>
    <div class="row"><span class="fld">สี</span><input type="color" data-k="color" value="${it.color}">
      ${COUNTED.has(it.type) ? `<span class="fld">จำนวน</span><input type="number" min="1" max="40" data-k="count" value="${it.count ?? 3}" style="width:56px">` : ''}
</div>
    <div class="row"><button data-a="rl">⟲ 90°</button><button data-a="rr">⟳ 90°</button>
      <input type="range" min="0" max="359" step="1" data-k="rot" value="${Math.round(it.rot)}"><span class="fld" id="rotV">${Math.round(it.rot)}°</span></div>
    <div class="row"><button data-a="move">ย้าย</button><button data-a="dup">ทำสำเนา</button><button data-a="del" style="color:var(--warn)">ลบ</button></div>
    ${msgs}
  </div>`;
}
$('#editor').addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement, k = t.dataset.k, it = furn.byId(furn.selected); if (!k || !it) return;
  const v = k === 'color' ? t.value : k === 'x' || k === 'y' ? Number(t.value) : k === 'z' ? Math.max(0, Number(t.value)) : Math.max(1, Number(t.value));
  furn.update(it.id, { [k]: v } as Partial<FItem>); renderRoomPanel();
});
$('#editor').addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement, it = furn.byId(furn.selected);
  if (t.dataset.k === 'rot' && it) { furn.update(it.id, { rot: Number(t.value) }, false); $('#rotV').textContent = t.value + '°'; }
});
$('#editor').addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('button')?.dataset.a, it = furn.byId(furn.selected); if (!a || !it) return;
  if (a === 'rl' || a === 'rr') rotateSel(a === 'rr' ? 90 : -90);
  if (a === 'del') { furn.remove(it.id); renderRoomPanel(); }
  if (a === 'move') startPlace({ kind: 'move', id: it.id });
  if (a === 'dup') startPlace({ kind: 'dup', id: it.id });
});
function rotateSel(deg: number) {
  const it = furn.byId(furn.selected); if (!it) return;
  const rot = (((Math.round(it.rot / 90) * 90 + deg) % 360) + 360) % 360;
  furn.update(it.id, { rot }, false);
  const [x, y] = furn.snapPos(it, it.x, it.y); furn.update(it.id, { x, y }); renderRoomPanel();
}
function renderRoomPanel() {
  const r = roomById(S.room);
  $('#roomTitle').textContent = r ? `${r.name} · ${FLOOR_NAME[r.floor]}` : 'ห้อง';
  renderEditor();
  const items = furn.items.filter((i) => i.room === S.room);
  const bis = H.builtins.filter((b) => b.room === S.room);
  const li = (it: FItem) => {
    const c = furn.check(it), bad = c.collisions.length || c.doors.length;
    return `<li data-id="${it.id}" class="${it.id === furn.selected ? 'sel' : ''}"><span class="nm">${esc(it.name || byType(it.type).label)} ${bad ? '<span class="w">⚠</span>' : ''}<br><small>${it.w}×${it.d}×${it.h}</small></span><button data-del="${it.id}" title="ลบ">ลบ</button></li>`;
  };
  $('#roomList').innerHTML = `<h5>เฟอร์นิเจอร์ลอยตัว (${items.length})</h5><ul>${items.map(li).join('') || '<li><small>ยังไม่มี เพิ่มจากคลังด้านซ้าย</small></li>'}</ul>
    <h5>บิลท์อิน ล็อกตำแหน่ง (${bis.length})</h5><ul>${bis.map((b) => `<li><span class="nm">🔒 ${esc(b.name)}<br><small>${b.box[2] - b.box[0]}×${b.box[3] - b.box[1]}×${b.z[1] - b.z[0]}</small></span></li>`).join('')}</ul>`;
  $('#btnUndo').toggleAttribute('disabled', !furn.canUndo());
  $('#btnRedo').toggleAttribute('disabled', !furn.canRedo());
}
$('#roomList').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const del = t.closest('button')?.dataset.del;
  if (del) { furn.remove(del); renderRoomPanel(); return; }
  const id = t.closest('li')?.dataset.id; if (id) select(id);
});

// ---------------- toggles ----------------
const bindToggle = (sel: string, key: 'builtins' | 'furniture' | 'curtains' | 'roof' | 'low' | 'site') =>
  $(sel).addEventListener('change', (e) => { S[key] = (e.target as HTMLInputElement).checked; applyVisibility(); });
bindToggle('#tBuiltins', 'builtins'); bindToggle('#tFurniture', 'furniture'); bindToggle('#tCurtains', 'curtains');
bindToggle('#tRoof', 'roof'); bindToggle('#tLow', 'low'); bindToggle('#tSite', 'site');
$('#cut').addEventListener('input', (e) => { S.cut = Number((e.target as HTMLInputElement).value); applyVisibility(); });
// tick labels under the cut slider jump to a level
document.querySelectorAll<HTMLElement>('.ticks i').forEach((t, i) => t.addEventListener('click', (e) => {
  e.preventDefault();
  if (i === 0) setFloor('FL1'); else if (i === 2) setFloor('FL2'); else if (i === 3) setFloor('ALL');
  else { S.cut = 4500; ($('#cut') as HTMLInputElement).value = '4500'; applyVisibility(); }
}));
document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as View)));
document.querySelectorAll<HTMLButtonElement>('#floors button').forEach((b) => b.addEventListener('click', () => setFloor(b.dataset.floor as FloorMode)));
$('#btnMeasure').addEventListener('click', () => setMeasure(!S.measure));
$('#btnUndo').addEventListener('click', () => { furn.undo(); renderRoomPanel(); });
$('#btnRedo').addEventListener('click', () => { furn.redo(); renderRoomPanel(); });

// mobile panels
function closePanels() { document.querySelectorAll('.panel').forEach((p) => p.classList.remove('open')); }
$('#openLeft').addEventListener('click', () => { $('#right').classList.remove('open'); $('#left').classList.toggle('open'); });
$('#openRight').addEventListener('click', () => { $('#left').classList.remove('open'); $('#right').classList.toggle('open'); });
document.querySelectorAll<HTMLButtonElement>('.close').forEach((b) => b.addEventListener('click', closePanels));

// keyboard
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? furn.redo() : furn.undo(); renderRoomPanel(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); furn.redo(); renderRoomPanel(); return; }
  if (S.view === 'walk') { if (k === 'escape') setView('iso'); return; }
  const it = furn.byId(furn.selected);
  if (k === 'escape') { if (place) { endPlace(); return; } if (FB.pop) { closePop(); return; } if (FB.move) { setMoveMode(false); return; } select(null); setMeasure(false); }
  if (k === 'm') setMeasure(!S.measure);
  if (k === 'i' && !it) { setIso(!S.iso); return; }
  if (!it) return;
  if (k === 'delete' || k === 'backspace') { furn.remove(it.id); renderRoomPanel(); }
  if (k === 'r') rotateSel(e.shiftKey ? -90 : 90);
  const step = e.shiftKey ? 10 : 50;
  const mv: Record<string, XY> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
  if (mv[k]) { e.preventDefault(); furn.update(it.id, { x: it.x + mv[k][0], y: it.y + mv[k][1] }); renderEditor(); }
});

// joystick
{
  const joy = $('#joy'), knob = $('#joyKnob'); let pid: number | null = null;
  const setK = (e: PointerEvent) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const L = Math.hypot(dx, dy), R = r.width / 2 - 10; if (L > R) { dx *= R / L; dy *= R / L; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`; walk.joy = [dx / R, dy / R];
  };
  joy.addEventListener('pointerdown', (e) => { pid = e.pointerId; joy.setPointerCapture(e.pointerId); setK(e); e.stopPropagation(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === pid) setK(e); });
  const end = () => { pid = null; knob.style.transform = ''; walk.joy = [0, 0]; };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
}

// ---------------- layouts (localStorage / JSON / PNG) ----------------
const LS_LAYOUTS = 'b8.layouts', LS_CUR = 'b8.current';
type Saved = { items: FItem[]; at: string };
const readLayouts = (): Record<string, Saved> => { try { return JSON.parse(localStorage.getItem(LS_LAYOUTS) || '{}'); } catch { return {}; } };
function renderLayouts() {
  const L = readLayouts();
  $('#layouts').innerHTML = Object.entries(L).map(([n, s]) => `<li><span>${esc(n)}<br><small>${new Date(s.at).toLocaleString('th-TH')} · ${s.items.length} ชิ้น</small></span><button type="button" data-load="${esc(n)}">เปิด</button><button type="button" data-rm="${esc(n)}">ลบ</button></li>`).join('') || '<li><small>ยังไม่มีเลย์เอาต์ที่บันทึก</small></li>';
}
$('#btnFile').addEventListener('click', () => { renderLayouts(); ($('#fileDlg') as HTMLDialogElement).showModal(); });
$('#btnSave').addEventListener('click', () => {
  const n = ($('#layoutName') as HTMLInputElement).value.trim() || `เลย์เอาต์ ${new Date().toLocaleString('th-TH')}`;
  const L = readLayouts(); L[n] = { items: furn.items, at: new Date().toISOString() };
  localStorage.setItem(LS_LAYOUTS, JSON.stringify(L)); renderLayouts(); hint(`บันทึก "${n}" แล้ว`);
});
$('#layouts').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  const L = readLayouts();
  if (b.dataset.load && L[b.dataset.load]) { furn.load(L[b.dataset.load].items); applyVisibility(); renderRoomPanel(); hint(`เปิด "${b.dataset.load}"`); ($('#fileDlg') as HTMLDialogElement).close(); }
  if (b.dataset.rm) { delete L[b.dataset.rm]; localStorage.setItem(LS_LAYOUTS, JSON.stringify(L)); renderLayouts(); }
});
function download(name: string, href: string) { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
$('#btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ app: 'house-planner-b8', version: 1, saved: new Date().toISOString(), items: furn.items }, null, 1)], { type: 'application/json' });
  download('b8-layout.json', URL.createObjectURL(blob));
});
$('#btnImport').addEventListener('click', () => ($('#fileIn') as HTMLInputElement).click());
$('#fileIn').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); const items = Array.isArray(j) ? j : j.items;
    if (!Array.isArray(items)) throw new Error('no items');
    furn.load(items.filter((i: FItem) => i && i.type && roomById(i.room))); applyVisibility(); renderRoomPanel(); hint('นำเข้าแล้ว');
  } catch { hint('ไฟล์ไม่ถูกต้อง'); }
  (e.target as HTMLInputElement).value = '';
});
$('#btnPng').addEventListener('click', () => { post.render(activeCam()); download(`b8-${S.view}.png`, canvas.toDataURL('image/png')); });
$('#btnReset').addEventListener('click', () => { furn.load(defaultItems()); applyVisibility(); renderRoomPanel(); hint('คืนค่าตามแบบ A-15/A-16'); });
furn.onChange = () => { updateFurnOutline(); try { localStorage.setItem(LS_CUR, JSON.stringify(furn.items)); } catch { /* quota */ } };

let hintT = 0;
function hint(s: string) {
  const h = $('#hint'); h.textContent = s; h.style.display = s ? 'block' : 'none';
  clearTimeout(hintT); if (s) hintT = window.setTimeout(() => (h.style.display = 'none'), 4000);
}

// ---------------- boot ----------------
let saved: FItem[] | null = null;
try { saved = JSON.parse(localStorage.getItem(LS_CUR) || 'null'); } catch { saved = null; }
{ // when the default layout in house-data.json changes: keep the owner's current layout and add only the pieces that are
  // new in the defaults (a reset wiped pieces the owner had placed). Reset in the file dialog still gives the new defaults.
  const defs = defaultItems();
  const sig = JSON.stringify(defs.map((i) => [i.id, i.type, i.x, i.y, i.rot]));
  const prev = localStorage.getItem('b8.defaults');
  if (prev !== sig) {
    let prevIds: Set<string> | null = null;
    try { prevIds = prev ? new Set((JSON.parse(prev) as [string][]).map((r) => r[0])) : null; } catch { prevIds = null; }
    if (Array.isArray(saved) && saved.length && prevIds) {
      // default pieces dropped from the data go too (they were replaced by others), the owner's own pieces stay
      const now = new Set(defs.map((d) => d.id));
      saved = saved.filter((i) => !(prevIds!.has(i.id) && !now.has(i.id)));
      const have = new Set(saved.map((i) => i.id));
      for (const d of defs) if (!prevIds.has(d.id) && !have.has(d.id)) saved.push(d);
    } else saved = null;
    localStorage.setItem('b8.defaults', sig);
  }
}
furn.load(Array.isArray(saved) && saved.length ? saved : defaultItems());
resize();
{ const a = stage.clientWidth / Math.max(1, stage.clientHeight); isoCam.zoom = Math.min(1, a / 1.3); planCam.zoom = Math.min(1, a / 0.75); isoCam.updateProjectionMatrix(); planCam.updateProjectionMatrix(); }
setFloor('ALL');
setView('iso');
renderRoomPanel();

// ---------------- light & time of day ----------------
let lightsDirty = true, lightsT = 0;
const lbBody = $('.lb-body'), lbToggle = $('#lbToggle');
function setHour(h: number) {
  lights.setTime(h);
  if (lights.baked) post.setBaked(lights.bakeOn);
  ($('#tod') as HTMLInputElement).value = String(h);
  $('#todVal').textContent = fmtHour(h);
  $('#lightBox').classList.toggle('night', lights.night > 0.5);
  const s = (window as any).__sun = { h, on: lights.on, night: lights.night };
  const el = Math.round(lights.sunEl);
  $('#sunInfo').textContent = el > 0 ? `ดวงอาทิตย์สูง ${el}° · ${lights.on ? 'ไฟเปิด' : 'ไฟปิด'}` : `ดวงอาทิตย์ตกแล้ว · ${lights.on ? 'ไฟเปิด' : 'ไฟปิด'}`;
  void s; lightsDirty = true;
  if (ptm?.active) { lights.update(walk.cam.position); ptm.refreshLights(); }
}
lbToggle.addEventListener('click', () => { lbBody.hidden = !lbBody.hidden; lbToggle.setAttribute('aria-expanded', String(!lbBody.hidden)); });
$('#tod').addEventListener('input', (e) => setHour(Number((e.target as HTMLInputElement).value)));
document.querySelectorAll<HTMLElement>('#lightBox .ticks i').forEach((t) => t.addEventListener('click', () => setHour(Number(t.dataset.h))));
document.querySelectorAll<HTMLButtonElement>('#lightMode button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#lightMode button').forEach((x) => x.classList.toggle('on', x === b));
  lights.setMode(b.dataset.m as LightMode); setHour(lights.hour);
}));
document.querySelectorAll<HTMLButtonElement>('#quality button').forEach((b) => {
  b.classList.toggle('on', b.dataset.q === QUALITY);
  b.addEventListener('click', () => { localStorage.setItem('b8.quality', b.dataset.q!); location.reload(); });
});
$('#tReview').addEventListener('change', (e) => { LS.review = (e.target as HTMLInputElement).checked; localStorage.setItem('b8.review', LS.review ? '1' : '0'); applyVisibility(); });
($('#tReview') as HTMLInputElement).checked = LS.review;
$('#reviewList').innerHTML = REVIEW.map((p) => `<li><button data-rv="${p.unit}"><b>${p.label}</b><span>${p.notes.map((n) => `<em class="${n.kind}">${n.code}</em>`).join(' ')}</span></button></li>`).join('') || '<li class="rv-empty">ไม่มีจุดค้างตรวจ</li>';
$('#reviewList').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-rv]') as HTMLElement | null; if (!b) return;
  const pin = review.pins.find((p) => p.pin.unit === b.dataset.rv); if (!pin) return;
  if (!LS.review) { LS.review = true; ($('#tReview') as HTMLInputElement).checked = true; }
  flyToRoom(pin.room); applyVisibility(); review.open(pin.pin.unit);
});
$('#tLightMk').addEventListener('change', (e) => { LS.markers = (e.target as HTMLInputElement).checked; applyVisibility(); });
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest('input, select, textarea')) return;
  if (e.key === 'l' || e.key === 'L') lbToggle.click();
});
{
  const fo = (id: string) => { const r = roomById(id); return r ? (r.floor === 'FL1' ? 1 : 2) : 3; };
  const rows = [...lights.summary()].sort((a, b) => fo(a[0]) - fo(b[0]) || a[0].localeCompare(b[0]));
  const nm = (id: string) => { const r = roomById(id); return r ? `${r.floor === 'FL1' ? 'ชั้น 1' : 'ชั้น 2'} · ${r.name}` : id; };
  $('#lightSum').innerHTML = '<tr><td><b>ห้อง</b></td><td class="n"><b>ดวง</b></td><td class="n"><b>ลูเมน</b></td></tr>' +
    rows.map(([k, v]) => `<tr title="${[...v.types].join(', ')}"><td>${nm(k)}</td><td class="n">${v.n}</td><td class="n">${v.lm.toLocaleString()}</td></tr>`).join('');
}
setHour(Number(new URLSearchParams(location.search).get("t") ?? 10));

// ---------------- baked light (Blender/Cycles, see tools/bake and NOTES.md) ----------------
const NOBAKE = new URLSearchParams(location.search).has('nobake');
let bakeInfo: BakeInfo | null = null;
const OUTDOOR = /balcony|carport|porch|ramp|wash|terrace|garden|yard/;
/** Camera inside a room (not a balcony or the yard): interior exposure and white balance from the settings file. */
function camInside(cam: THREE.Camera) {
  if (!(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return false;
  const x = cam.position.x / M, y = cam.position.z / M, z = cam.position.y / M;
  return H.rooms.some((r) => !OUTDOOR.test(r.id) && z >= r.level - 50 && z < r.level + ((r as any).ceiling_height ?? 3000) + 400 && pointInPoly(x, y, r.polygon));
}
let evNow = NaN;
/** Fixed exposure per zone (no auto exposure): eases over ~0.4 s when the walk camera crosses a door. */
function applyExposure(cam: THREE.Camera, dt: number) {
  if (!lights.bakeOn) { post.wb.gain.set(1, 1, 1); evNow = NaN; return; }
  const inside = camInside(cam);
  const ev = inside ? SETTINGS.exposure.interior_ev : SETTINGS.exposure.exterior_ev;
  BAKE_U.uGlassSpec.value = inside ? 0.12 : 1; // from inside, glass reflects the dim room, not the sky map
  evNow = Number.isNaN(evNow) || dt <= 0 ? ev : evNow + (ev - evNow) * Math.min(1, dt / 0.4);
  renderer.toneMappingExposure = Math.pow(2, evNow);
  lights.compensateExposure(renderer.toneMappingExposure);
  const g = bakeInfo?.sky?.wb_gain?.[inside ? 'interior' : 'exterior'] ?? [1, 1, 1];
  post.wb.gain.set(g[0], g[1], g[2]);
}
async function loadBake() {
  const base = import.meta.env.BASE_URL + 'bake/';
  try {
    const r = await fetch(base + 'house-bake.json'); if (!r.ok) return;
    const info = (await r.json()) as BakeInfo;
    const bin = await (await fetch(base + 'house-bake.bin')).arrayBuffer();
    const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js');
    const hdr = await new HDRLoader().loadAsync(base + (info.sky.hdr ?? 'sky.hdr'));
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(hdr).texture;
    const res = applyBake(hb.layers, info, bin);
    bakeInfo = info;
    (window as any).__bake = { ...res, built: (info as any).built, bytes: bin.byteLength };
    lights.baked = { sky: info.sky, bg: hdr, env };
    lights.doy = SETTINGS.sun.doy; // the bake is valid for this date; the slider moves the hour
    setHour(Number(new URLSearchParams(location.search).get('t') ?? SETTINGS.sun.hour));
    console.info('[bake]', res, (info as any).built);
  } catch (e) { console.warn('[bake] not loaded', e); }
}
const bakeReady = NOBAKE ? Promise.resolve() : loadBake();

/**
 * Furniture moves, so it is never baked. It takes its ambient light from the bake around it instead: a 0.6 m grid of
 * the baked irradiance; each piece's environment light is scaled by (local irradiance / open-sky irradiance).
 */
const _bb = new THREE.Box3(), _c = new THREE.Vector3(), _sky = new THREE.Vector3();
function furnLight() {
  const b = lights.baked; if (!b || !bakeInfo) return;
  const skyE = bakeInfo.sky.sky_irr_horizontal / Math.PI;
  for (const item of furn.group.children) {
    _bb.setFromObject(item); if (_bb.isEmpty()) continue;
    _bb.getCenter(_c);
    const pr = localProbe(_c.x, _c.y, _c.z) ?? _sky.set(skyE, skyE, skyE);
    const lum = 0.2126 * pr.x + 0.7152 * pr.y + 0.0722 * pr.z;
    const k = lights.dayK;
    item.traverse((o) => {
      const mesh = o as THREE.Mesh; let m = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || !m?.isMeshStandardMaterial) return;
      if (!m.userData.probe) { m = probeMaterial(m); mesh.material = m; }
      (m.userData.probe as THREE.Vector3).copy(pr).multiplyScalar(k);
      if (lights.bakeOn) { if (m.envMap !== b.env) { m.envMap = b.env; m.needsUpdate = true; } m.envMapIntensity = Math.min(1.5, lum / skyE) * k; }
      else if (m.envMap) { m.envMap = null; m.envMapIntensity = 1; m.needsUpdate = true; }
    });
  }
}

// ---------------- photoreal mode (path tracing, phase E) ----------------
let ptm: import('./app/pathtrace').PathTrace | null = null;
let ptT = 0;
function stopPT() {
  ptm?.stop(); $('#btnPT').textContent = 'เริ่ม'; $('#btnPTpng').hidden = true; $('#ptStatus').hidden = true;
}
async function startPT() {
  const st = $('#ptStatus'); st.hidden = false; st.textContent = 'กำลังโหลด path tracer…';
  if (S.view !== 'walk') setView('walk');
  if (!ptm) { const { PathTrace } = await import('./app/pathtrace'); ptm = new PathTrace(renderer, scene); }
  ptm.onProgress = (p) => { st.textContent = `กำลังเตรียมฉาก ${Math.round(p * 100)}%`; };
  lights.update(walk.cam.position);
  await ptm.start(walk.cam, { top: hemi.color.clone(), bottom: hemi.groundColor.clone(), day: 1 - lights.night });
  $('#btnPT').textContent = 'หยุด'; $('#btnPTpng').hidden = false;
  st.textContent = 'นิ่งกล้องไว้ ภาพจะคมขึ้นเรื่อยๆ';
}
$('#btnPT').addEventListener('click', () => { if (ptm?.active) stopPT(); else startPT(); });
$('#btnPTpng').addEventListener('click', () => download(`b8-photoreal-${ptm?.samples ?? 0}spp.png`, canvas.toDataURL('image/png')));

const timer = new THREE.Timer();
function frame(t?: number) {
  timer.update(t);
  const dt = Math.min(0.05, timer.getDelta());
  $('#labels').classList.toggle('far', S.view === 'plan' && planCam.zoom < 1.7);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 0.6);
    const k = 1 - Math.pow(1 - fly.t, 3);
    fly.cam.position.lerpVectors(fly.from, fly.to, k);
    fly.ctl.target.lerpVectors(fly.fromT, fly.toT, k);
    fly.cam.zoom = fly.z0 + (fly.z1 - fly.z0) * k; fly.cam.updateProjectionMatrix();
    if (fly.t >= 1) fly = null;
  }
  if (S.view === 'walk') walk.update(dt);
  else (S.view === 'iso' ? isoCtl : planCtl).update();
  const cam = activeCam();
  lightsT += dt;
  if (lightsDirty || lightsT > 0.25) {
    lightsT = 0; lightsDirty = false;
    lights.update(S.view === 'walk' ? walk.cam.position : (S.view === 'iso' ? isoCtl : planCtl).target);
    furnLight();
  }
  applyExposure(cam, dt);
  if (!(ptm?.active && ptm.render(cam, dt))) post.render(cam, dt);
  if (ptm?.active && (ptT += dt) > 0.5) { ptT = 0; $('#ptStatus').textContent = `path tracing ${Math.floor(ptm.samples)} sample · นิ่งกล้องไว้ ภาพจะคมขึ้น`; }
  labelR.render(scene, cam);
  updateFbar();
  requestAnimationFrame(frame);
}
frame();

// test hooks (Playwright)
(window as any).__cam = activeCam;
(window as any).THREE = THREE;
(window as any).__data = H;
/** Test/export hook: render the scene with an orthographic camera to a PNG data URL of w x h pixels. */
function renderOrtho(o: { pos: number[]; target: number[]; up?: number[]; halfW: number; halfH: number; w: number; h: number }) {
  review.group.visible = false; // pins never show in exported images
  const cam = new THREE.OrthographicCamera(-o.halfW, o.halfW, o.halfH, -o.halfH, 0.1, 300);
  cam.position.fromArray(o.pos); if (o.up) cam.up.fromArray(o.up); cam.lookAt(new THREE.Vector3().fromArray(o.target));
  cam.updateProjectionMatrix();
  renderer.setPixelRatio(1); renderer.setSize(o.w, o.h, false); post.setSize(o.w, o.h);
  lights.update(cam.position);
  post.render(cam);
  const url = canvas.toDataURL('image/png');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); resize();
  review.group.visible = LS.review;
  return url;
}
/** Render from an eye point (plan mm) with horizontal FOV, like a render camera. */
function renderEye(o: { pos: number[]; look: number[]; eye: number; lookEye?: number; fovH: number; w: number; h: number }) {
  review.group.visible = false; // pins never show in exported images
  const a = o.w / o.h;
  const fovV = (2 * Math.atan(Math.tan((o.fovH * Math.PI) / 360) / a) * 180) / Math.PI;
  const cam = new THREE.PerspectiveCamera(fovV, a, 0.05, 200);
  cam.position.set(o.pos[0] * M, o.eye * M, o.pos[1] * M); cam.lookAt(o.look[0] * M, (o.lookEye ?? o.eye) * M, o.look[1] * M);
  renderer.setPixelRatio(1); renderer.setSize(o.w, o.h, false); post.setSize(o.w, o.h);
  lights.update(cam.position);
  furnLight();
  applyExposure(cam, 0);
  post.render(cam);
  const url = canvas.toDataURL('image/jpeg', 0.88);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); resize();
  review.group.visible = LS.review;
  return url;
}
/** Fitting hook: luminance (0..1) of a w x h render from an eye point, rendered off-screen without shadows. */
const fitRT = new THREE.WebGLRenderTarget(1, 1);
function renderGray(o: { pos: number[]; look: number[]; eye: number; fovH: number; w: number; h: number }) {
  review.group.visible = false; // pins never show in exported images
  const a = o.w / o.h;
  const fovV = (2 * Math.atan(Math.tan((o.fovH * Math.PI) / 360) / a) * 180) / Math.PI;
  const cam = new THREE.PerspectiveCamera(fovV, a, 0.05, 200);
  cam.position.set(o.pos[0] * M, o.eye * M, o.pos[1] * M); cam.lookAt(o.look[0] * M, o.eye * M, o.look[1] * M);
  fitRT.setSize(o.w, o.h);
  const sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setRenderTarget(fitRT); renderer.render(scene, cam); renderer.setRenderTarget(null);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = sh;
  const px = new Uint8Array(o.w * o.h * 4); renderer.readRenderTargetPixels(fitRT, 0, 0, o.w, o.h, px);
  const g = new Array(o.w * o.h);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const i = ((o.h - 1 - y) * o.w + x) * 4; g[y * o.w + x] = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255; }
  review.group.visible = LS.review;
  return g;
}
(window as any).__app = { bakeReady, bakeU: BAKE_U, exportBake: () => exportForBake(hb.layers, [{ tag: 'FURN', root: furn.group }, { tag: 'CTX', root: ctxGround }]), review, lights, post, setHour, startPT, stopPT, pt: () => ptm, renderGray, renderOrtho, renderEye, S, furn, setView, setFloor, flyToRoom, select, applyVisibility, renderRoomPanel, walk, hb };
