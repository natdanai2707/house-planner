// Loose furniture: state, meshes, checks (collision, door swing, clearance), undo/redo.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { H, roomById, roomAt } from '../data';
import { M } from '../geom';
import { CLIP } from '../materials';
import { byType } from '../furniture/catalog';
import { frontDir, type Collider, type HouseBuild } from '../build/house';
import { obb, overlapDepth, polyDist, closestPair, rectPoly, sector, bbox } from './geom2d';
import type { XY, Rect } from '../types';

export interface FItem {
  id: string; type: string; room: string; floor: string;
  x: number; y: number; w: number; d: number; h: number; rot: number; color: string; count?: number; name?: string; z?: number;
}
export interface Check { collisions: string[]; doors: string[]; clearance: number; clearWith: string; pair?: [XY, XY] }

export const floorGroup = (f: string) => (f === 'MEZZ' ? 'FL2' : f);
const SEARCH: Record<string, string[]> = { FL1: ['FL1'], MEZZ: ['MEZZ', 'FL2'], FL2: ['FL2', 'MEZZ'] };
const ORIENTED = /armchair|sofa|chair|desk|console|cabinet|wardrobe|shelf|tv|bed|lounge|car|fridge|washer|aircon/;
const FACING: Record<string, XY> = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };

const KIND_TH: Record<string, string> = { wall: 'ผนัง', column: 'เสา', builtin: 'บิลท์อิน', rail: 'ราวกันตก', fixture: 'สุขภัณฑ์', planter: 'กระบะต้นไม้', glass: 'กระจก/ประตู' };

/** Default layout from the data (A-15/A-16 + renders). */
export function defaultItems(): FItem[] {
  const out: FItem[] = [];
  for (const f of H.furniture) {
    if (f.enabled === false) continue;
    const room = roomById(f.room); if (!room) continue;
    const [x0, y0, x1, y1] = f.box;
    let front: XY = [0, 1];
    if (f.facing && FACING[f.facing]) front = FACING[f.facing];
    else if (f.headboard && FACING[f.headboard]) front = FACING[f.headboard].map((v) => -v) as XY;
    else if (/car/.test(f.type)) front = [0, 1];
    else if (ORIENTED.test(f.type)) front = frontDir(f.box, room);
    const quarter = Math.round((Math.atan2(front[0], front[1]) * 180) / Math.PI);
    const side = Math.abs(quarter) === 90;
    const cat = byType(f.type);
    out.push({
      id: f.id, type: f.type, room: f.room, floor: room.floor,
      x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: side ? y1 - y0 : x1 - x0, d: side ? x1 - x0 : y1 - y0, h: f.height,
      rot: (quarter + (f.rot ?? 0) + 360) % 360, color: cat.color, count: f.count, z: f.elev,
    });
  }
  return out;
}

export class Furniture {
  items: FItem[] = [];
  group = new THREE.Group();
  meshes = new Map<string, THREE.Group>();
  selected: string | null = null;
  private hist: string[] = [];
  private hi = -1;
  private seq = 1;
  onChange: () => void = () => {};
  colliders: Collider[];
  swings: HouseBuild['doorSwings'];
  // selection visuals
  private selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xff9f1c, depthTest: false }));
  private clearLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1b7fd6, depthTest: false }));
  private clearLabel: CSS2DObject;
  private swingMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xe63946, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthTest: false }));

  constructor(hb: HouseBuild) {
    this.colliders = hb.colliders; this.swings = hb.doorSwings;
    this.group.name = 'furniture';
    this.selBox.renderOrder = 10; this.selBox.visible = false;
    this.clearLine.renderOrder = 10; this.clearLine.visible = false;
    this.swingMesh.renderOrder = 9; this.swingMesh.visible = false;
    const el = document.createElement('div'); el.className = 'tag tag-clear';
    this.clearLabel = new CSS2DObject(el); this.clearLabel.visible = false;
    this.group.add(this.selBox, this.clearLine, this.clearLabel, this.swingMesh);
  }

  level(it: FItem) { return (roomById(it.room)?.level ?? 400) + (it.z ?? 0); }

  // ---------- state ----------
  load(items: FItem[], record = true) {
    for (const g of this.meshes.values()) this.group.remove(g);
    this.meshes.clear();
    this.items = items.map((i) => ({ ...i }));
    for (const it of this.items) this.makeMesh(it);
    const n = this.items.map((i) => Number(/^f(\d+)$/.exec(i.id)?.[1] ?? 0));
    this.seq = Math.max(this.seq, ...n, 0) + 1;
    if (this.selected && !this.byId(this.selected)) this.selected = null;
    if (record) this.commit(); else this.refreshSel();
  }
  byId(id: string | null) { return id ? this.items.find((i) => i.id === id) : undefined; }
  commit() {
    const s = JSON.stringify(this.items);
    if (this.hist[this.hi] === s) { this.refreshSel(); this.onChange(); return; }
    this.hist = this.hist.slice(0, this.hi + 1); this.hist.push(s);
    if (this.hist.length > 200) this.hist.shift();
    this.hi = this.hist.length - 1;
    this.refreshSel(); this.onChange();
  }
  canUndo() { return this.hi > 0; }
  canRedo() { return this.hi < this.hist.length - 1; }
  undo() { if (!this.canUndo()) return; this.hi--; this.load(JSON.parse(this.hist[this.hi]), false); this.onChange(); }
  redo() { if (!this.canRedo()) return; this.hi++; this.load(JSON.parse(this.hist[this.hi]), false); this.onChange(); }

  add(type: string, room: string, at?: XY): FItem {
    const cat = byType(type), r = roomById(room)!;
    let [x, y] = at ?? centroid(r.polygon);
    x = snap(x); y = snap(y);
    const it: FItem = { id: 'f' + this.seq++, type, room, floor: r.floor, x, y, w: cat.w, d: cat.d, h: cat.h, rot: 0, color: cat.color, z: cat.z, count: type === 'chair_row' ? 3 : type === 'stepping_stones' || type === 'solar_row' ? 5 : undefined };
    this.items.push(it); this.makeMesh(it); this.selected = it.id; this.commit();
    return it;
  }
  remove(id: string) {
    const i = this.items.findIndex((x) => x.id === id); if (i < 0) return;
    this.items.splice(i, 1);
    const g = this.meshes.get(id); if (g) this.group.remove(g); this.meshes.delete(id);
    if (this.selected === id) this.selected = null;
    this.commit();
  }
  /** Update fields; rebuild mesh if size/colour/type changed. */
  update(id: string, patch: Partial<FItem>, record = true) {
    const it = this.byId(id); if (!it) return;
    const rebuild = ['w', 'd', 'h', 'color', 'count', 'type'].some((k) => k in patch && (patch as any)[k] !== (it as any)[k]);
    Object.assign(it, patch);
    // re-home room when moved
    if ('x' in patch || 'y' in patch) {
      const r = roomAt(it.x, it.y, SEARCH[it.floor] ?? [it.floor]);
      if (r) { it.room = r.id; it.floor = r.floor; }
    }
    if (rebuild) { const g = this.meshes.get(id); if (g) this.group.remove(g); this.makeMesh(it); }
    else this.place(it);
    if (record) this.commit(); else this.refreshSel();
  }

  private makeMesh(it: FItem) {
    const cat = byType(it.type);
    const g = cat.build(it.w * M, it.d * M, it.h * M, it.color, { count: it.count ?? 3 });
    g.userData.itemId = it.id;
    // every part takes the sun's shadow: a part built without receiveShadow (stool seat) was sunlit through the roof and glowed
    g.traverse((o) => { o.userData.itemId = it.id; if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; });
    this.meshes.set(it.id, g); this.group.add(g); this.place(it);
  }
  private place(it: FItem) {
    const g = this.meshes.get(it.id); if (!g) return;
    g.position.set(it.x * M, this.level(it) * M, it.y * M);
    g.rotation.y = (it.rot * Math.PI) / 180;
  }

  // ---------- visibility ----------
  setVisibleFloors(fn: (floor: string) => boolean) {
    for (const it of this.items) { const g = this.meshes.get(it.id); if (g) g.visible = fn(it.floor); }
  }

  // ---------- geometry checks ----------
  footprint(it: FItem) { return obb(it.x, it.y, it.w, it.d, it.rot); }
  isRug(it: FItem) { return /rug/.test(it.type); }
  obstacles(it: FItem): { poly: XY[]; name: string; kind: string }[] {
    const fg = floorGroup(it.floor), lv = this.level(it), z0 = lv + 20, z1 = lv + Math.max(it.h, 30);
    const out: { poly: XY[]; name: string; kind: string }[] = [];
    for (const c of this.colliders) {
      if (c.floor !== fg || c.z1 <= z0 || c.z0 >= z1) continue;
      if (this.isRug(it) && c.kind !== 'wall' && c.kind !== 'column') continue;
      out.push({ poly: rectPoly(c.rect), name: `${KIND_TH[c.kind] ?? c.kind} ${c.id}`, kind: c.kind });
    }
    if (!this.isRug(it)) for (const o of this.items) {
      if (o.id === it.id || this.isRug(o) || floorGroup(o.floor) !== fg) continue;
      const ol = this.level(o); if (ol + o.h <= z0 || ol >= z1) continue;
      out.push({ poly: this.footprint(o), name: byType(o.type).label, kind: 'furniture' });
    }
    return out;
  }
  check(it: FItem): Check {
    const fp = this.footprint(it);
    const res: Check = { collisions: [], doors: [], clearance: Infinity, clearWith: '' };
    const bb = bbox(fp);
    for (const ob of this.obstacles(it)) {
      const ob_bb = bbox(ob.poly);
      if (ob_bb[0] > bb[2] + 3000 || ob_bb[2] < bb[0] - 3000 || ob_bb[1] > bb[3] + 3000 || ob_bb[3] < bb[1] - 3000) continue;
      const depth = overlapDepth(fp, ob.poly);
      if (depth > 5) { res.collisions.push(ob.name); continue; }
      const d = polyDist(fp, ob.poly);
      if (d > 5 && d < res.clearance) { res.clearance = d; res.clearWith = ob.name; res.pair = closestPair(fp, ob.poly).slice(0, 2) as [XY, XY]; }
    }
    if (!this.isRug(it)) for (const s of this.swings) {
      if (s.floor !== floorGroup(it.floor)) continue;
      const sec = sector(s.hinge, s.leafEnd, s.openEnd);
      if (overlapDepth(fp, sec) > 20) res.doors.push(s.opening.code);
    }
    return res;
  }

  // ---------- snapping ----------
  /** Snap item position to 50 mm grid then flush to nearby walls/built-ins (within 150 mm). */
  snapPos(it: FItem, x: number, y: number): XY {
    x = snap(x); y = snap(y);
    const q = ((it.rot % 360) + 360) % 360;
    if (q % 90 !== 0) return [x, y];
    const side = q % 180 !== 0;
    const hw = (side ? it.d : it.w) / 2, hd = (side ? it.w : it.d) / 2;
    const fg = floorGroup(it.floor), lv = this.level(it);
    let bx = Infinity, by = Infinity;
    for (const c of this.colliders) {
      if (c.floor !== fg || c.z1 <= lv + 20 || c.z0 >= lv + it.h) continue;
      if (c.kind !== 'wall' && c.kind !== 'column' && c.kind !== 'builtin' && c.kind !== 'glass') continue;
      const [cx0, cy0, cx1, cy1] = c.rect;
      if (cy1 > y - hd + 1 && cy0 < y + hd - 1) { // overlaps in y -> snap x
        for (const g of [cx0 - (x + hw), cx1 - (x - hw)]) if (Math.abs(g) < 150 && Math.abs(g) < Math.abs(bx)) bx = g;
      }
      if (cx1 > x - hw + 1 && cx0 < x + hw - 1) {
        for (const g of [cy0 - (y + hd), cy1 - (y - hd)]) if (Math.abs(g) < 150 && Math.abs(g) < Math.abs(by)) by = g;
      }
    }
    if (isFinite(bx)) x += bx; if (isFinite(by)) y += by;
    return [Math.round(x), Math.round(y)];
  }

  // ---------- selection visuals ----------
  refreshSel() {
    const it = this.byId(this.selected);
    this.selBox.visible = !!it; this.clearLine.visible = false; this.clearLabel.visible = false; this.swingMesh.visible = false;
    if (!it) return;
    const lv = this.level(it);
    this.selBox.position.set(it.x * M, (lv + it.h / 2) * M, it.y * M);
    this.selBox.scale.set(it.w * M + 0.02, it.h * M + 0.02, it.d * M + 0.02);
    this.selBox.rotation.y = (it.rot * Math.PI) / 180;
    const c = this.check(it);
    (this.selBox.material as THREE.LineBasicMaterial).color.set(c.collisions.length ? 0xe63946 : c.doors.length ? 0xf4a261 : 0x2a9d8f);
    if (c.pair && c.clearance < 2500) {
      const z = (lv + Math.min(it.h, 300)) * M;
      const [a, b] = c.pair;
      this.clearLine.geometry.dispose();
      this.clearLine.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0] * M, z, a[1] * M), new THREE.Vector3(b[0] * M, z, b[1] * M)]);
      this.clearLine.visible = true;
      this.clearLabel.position.set(((a[0] + b[0]) / 2) * M, z, ((a[1] + b[1]) / 2) * M);
      (this.clearLabel.element as HTMLElement).textContent = `${Math.round(c.clearance)} มม.`;
      (this.clearLabel.element as HTMLElement).classList.toggle('warn', c.clearance < 600);
      this.clearLabel.visible = true;
    }
    if (c.doors.length) {
      const pts: number[] = [];
      for (const s of this.swings) {
        if (!c.doors.includes(s.opening.code) || s.floor !== floorGroup(it.floor)) continue;
        const sec = sector(s.hinge, s.leafEnd, s.openEnd, 12);
        const z = (lv + 15) * M;
        for (let i = 1; i < sec.length - 1; i++) for (const p of [sec[0], sec[i], sec[i + 1]]) pts.push(p[0] * M, z, p[1] * M);
      }
      this.swingMesh.geometry.dispose();
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      this.swingMesh.geometry = g; this.swingMesh.visible = true;
    }
  }
  /** Hide labels etc (e.g. when furniture hidden). */
  hideSel() { this.selBox.visible = this.clearLine.visible = this.clearLabel.visible = this.swingMesh.visible = false; }
}

export const snap = (v: number) => Math.round(v / 50) * 50;
function centroid(p: XY[]): XY {
  const b = bbox(p); const c: XY = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  return c;
}
export { CLIP };
export type { Rect };
