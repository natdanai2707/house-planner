// First-person walk: WASD + mouse (pointer lock) on desktop, joystick + drag on touch. Wall collision + stairs.
import * as THREE from 'three';
import { M } from '../geom';
import type { Collider } from '../build/house';
import type { XY } from '../types';

const RADIUS = 220, EYE = 1550, STEP = 450, SPEED = 1.6; // mm, mm, mm, m/s

export class Walk {
  cam: THREE.PerspectiveCamera;
  yaw = 0; pitch = 0;
  pos = new THREE.Vector3(); // feet position in plan mm: x, y(plan), z(height)
  keys = new Set<string>();
  joy: XY = [0, 0];
  active = false;
  private ray = new THREE.Raycaster();
  extraObstacles: () => { poly: XY[]; z0: number; z1: number }[] = () => [];

  constructor(private dom: HTMLElement, private colliders: Collider[], private walkables: () => THREE.Object3D[]) {
    this.cam = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
    this.cam.rotation.order = 'YXZ';
    window.addEventListener('keydown', (e) => { if (this.active && !(e.target instanceof HTMLInputElement)) this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    dom.addEventListener('click', () => { if (this.active && matchMedia('(pointer:fine)').matches && document.pointerLockElement !== dom) dom.requestPointerLock?.(); });
    document.addEventListener('mousemove', (e) => {
      if (!this.active || document.pointerLockElement !== dom) return;
      this.look(e.movementX, e.movementY);
    });
    // touch look: drag anywhere except joystick
    let last: XY | null = null, tid: number | null = null;
    dom.addEventListener('pointerdown', (e) => { if (this.active && e.pointerType !== 'mouse') { last = [e.clientX, e.clientY]; tid = e.pointerId; } });
    dom.addEventListener('pointermove', (e) => {
      if (!this.active || e.pointerId !== tid || !last) return;
      this.look((e.clientX - last[0]) * 2.2, (e.clientY - last[1]) * 2.2); last = [e.clientX, e.clientY];
    });
    const end = (e: PointerEvent) => { if (e.pointerId === tid) { last = null; tid = null; } };
    dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
    // desktop drag-look fallback (no pointer lock)
    let md: XY | null = null;
    dom.addEventListener('mousedown', (e) => { if (this.active && document.pointerLockElement !== dom) md = [e.clientX, e.clientY]; });
    window.addEventListener('mousemove', (e) => { if (md && this.active && document.pointerLockElement !== dom) { this.look(e.clientX - md[0], e.clientY - md[1]); md = [e.clientX, e.clientY]; } });
    window.addEventListener('mouseup', () => { md = null; });
  }
  look(dx: number, dy: number) {
    this.yaw -= dx * 0.0025; this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch - dy * 0.0025));
  }
  /** Place at plan point facing a target. */
  start(at: XY, z: number, look?: XY) {
    this.pos.set(at[0], at[1], z);
    if (look) this.yaw = Math.atan2(-(look[0] - at[0]), -(look[1] - at[1]));
    this.pitch = 0;
    this.ground(); this.apply();
  }
  apply() {
    this.cam.position.set(this.pos.x * M, (this.pos.z + EYE) * M, this.pos.y * M);
    this.cam.rotation.set(this.pitch, this.yaw, 0);
  }
  /** Find the floor under the player, allowing steps up to STEP. */
  ground(x = this.pos.x, y = this.pos.y, z = this.pos.z): number | null {
    this.ray.set(new THREE.Vector3(x * M, (z + STEP) * M, y * M), new THREE.Vector3(0, -1, 0));
    this.ray.far = (STEP + 1500) * M;
    const hits = this.ray.intersectObjects(this.walkables(), true).filter((h) => h.object.visible !== false);
    return hits.length ? hits[0].point.y / M : null;
  }
  blocked(x: number, y: number, z: number) {
    const zz0 = z + STEP - 50, zz1 = z + 1800;
    for (const c of this.colliders) {
      if (c.z1 <= zz0 || c.z0 >= zz1) continue;
      const [x0, y0, x1, y1] = c.rect;
      const cx = Math.max(x0, Math.min(x, x1)), cy = Math.max(y0, Math.min(y, y1));
      if (Math.hypot(x - cx, y - cy) < RADIUS) return true;
    }
    for (const o of this.extraObstacles()) {
      if (o.z1 <= zz0 || o.z0 >= zz1) continue;
      if (pointPolyDist(x, y, o.poly) < RADIUS) return true;
    }
    return false;
  }
  update(dt: number) {
    if (!this.active) return;
    let f = 0, s = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1;
    f += -this.joy[1]; s += this.joy[0];
    const run = this.keys.has('ShiftLeft') ? 2 : 1;
    if (f || s) {
      const L = Math.max(1, Math.hypot(f, s));
      const sp = (SPEED * run * dt * 1000) / L;
      // forward in plan: camera looks along -Z rotated by yaw
      const fx = -Math.sin(this.yaw), fy = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), ry = -Math.sin(this.yaw);
      const dx = (fx * f + rx * s) * sp, dy = (fy * f + ry * s) * sp;
      // axis-separated sliding (if already stuck inside something, let the player walk out)
      const stuck = this.blocked(this.pos.x, this.pos.y, this.pos.z);
      for (const [mx, my] of [[dx, 0], [0, dy]] as XY[]) {
        const nx = this.pos.x + mx, ny = this.pos.y + my;
        const g = this.ground(nx, ny, this.pos.z);
        if (g === null || g - this.pos.z > STEP) continue;
        if (!stuck && this.blocked(nx, ny, g)) continue;
        this.pos.x = nx; this.pos.y = ny;
      }
    }
    const g = this.ground();
    if (g !== null) this.pos.z += (g - this.pos.z) * Math.min(1, dt * 12);
    this.apply();
  }
}

function pointPolyDist(x: number, y: number, p: XY[]) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return 0;
  let d = Infinity;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
}
