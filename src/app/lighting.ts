import * as THREE from 'three';
import { H } from '../data';
import { M } from '../geom';
import { mat, CLIP } from '../materials';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { pointInPoly } from '../data';
import { BAKE_U } from './bake';

/** An exterior glazed opening seen from inside: centre on the inner wall face, normal into the room. */
interface Win { id: string; floor: string; c: [number, number]; n: [number, number]; w: number; z0: number; z1: number }
function windows(): Win[] {
  const out: Win[] = [];
  for (const o of H.openings as any[]) {
    if (!o.glass && !/slide|fixed|awning|bifold/.test(o.operation ?? '')) continue;
    if (o.operation === 'slide_partition') continue;
    const [x0, y0, x1, y1] = o.rect; const vert = x1 - x0 < y1 - y0;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = (vert ? x1 - x0 : y1 - y0) / 2;
    const fl = o.floor === 'MEZZ' ? ['MEZZ', 'FL2'] : [o.floor];
    const rooms = H.rooms.filter((r) => fl.includes(r.floor));
    const inside = (x: number, y: number) => rooms.find((r) => pointInPoly(x, y, r.polygon));
    for (const sgn of [1, -1]) {
      const n: [number, number] = vert ? [sgn, 0] : [0, sgn];
      const a = inside(cx + n[0] * (half + 300), cy + n[1] * (half + 300)), b = inside(cx - n[0] * (half + 300), cy - n[1] * (half + 300));
      if (a && !b && !/balcony|carport|porch|ramp|wash/.test(a.id)) {
        const ceil = a.level + ((a as any).ceiling_height ?? 2800);
        out.push({ id: o.id, floor: a.floor, c: [cx + n[0] * (half + 25), cy + n[1] * (half + 25)], n, w: vert ? y1 - y0 : x1 - x0,
          z0: Math.max(o.sill, a.level), z1: Math.min(o.head, ceil) });
      }
    }
  }
  return out;
}

/** One luminaire from the electrical drawings E-11 / E-15 (tools/lights.py). */
export interface LightFx {
  id: string; floor: string; room: string | null; type: string; at: [number, number]; z: number; drop: number;
  model: string; lm: number; k: number; beam: number; src: string; conf: string;
  /** linear_pendant: bar length (mm) and the plan axis it runs along */
  len?: number; axis?: 'x' | 'y';
}
export type LightMode = 'auto' | 'on' | 'off';

const LAT = 7.0 * (Math.PI / 180); // Hat Yai
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Keyframes by sun elevation (deg): sun, sky and fill colours. */
const KEYS: { e: number; sunI: number; sun: string; hemiI: number; sky: string; gnd: string; bg: string }[] = [
  { e: -14, sunI: 0, sun: '#ff9a50', hemiI: 0.1, sky: '#26304f', gnd: '#0c0d12', bg: '#0a0f1e' },
  { e: -5, sunI: 0, sun: '#ff9a50', hemiI: 0.16, sky: '#4a4f7c', gnd: '#2a2422', bg: '#363a63' },
  { e: 1, sunI: 0.5, sun: '#ffa35c', hemiI: 0.6, sky: '#f0b48e', gnd: '#6e5a48', bg: '#f0b48e' },
  { e: 8, sunI: 1.4, sun: '#ffd2a0', hemiI: 0.6, sky: '#f6dcc4', gnd: '#a8957c', bg: '#e9d9cb' },
  { e: 22, sunI: 2.2, sun: '#fff0dc', hemiI: 0.75, sky: '#fcfaf4', gnd: '#b8a98f', bg: '#e6ecf0' },
  { e: 60, sunI: 2.5, sun: '#fff7ec', hemiI: 0.8, sky: '#fdfbf6', gnd: '#b8a98f', bg: '#e3ebf2' },
];
const ca = new THREE.Color(), cb = new THREE.Color();
function lerpKey(e: number) {
  let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.min(1, Math.max(0, (e - a.e) / (b.e - a.e)));
  const col = (x: string, y: string) => ca.set(x).lerp(cb.set(y), t).clone();
  return { sunI: a.sunI + (b.sunI - a.sunI) * t, hemiI: a.hemiI + (b.hemiI - a.hemiI) * t, sun: col(a.sun, b.sun), sky: col(a.sky, b.sky), gnd: col(a.gnd, b.gnd), bg: col(a.bg, b.bg) };
}

/** Sun direction for local solar time `h` (hours) on day-of-year `doy`, true north = +Z (plan y toward the road; owner: sheet is 180° from compass). */
export function sunAt(h: number, doy: number) {
  const dec = -23.44 * (Math.PI / 180) * Math.cos(((2 * Math.PI) / 365) * (doy + 10));
  const ha = (15 * (h - 12)) * (Math.PI / 180);
  const se = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(ha);
  const el = Math.asin(se);
  let az = Math.acos(Math.min(1, Math.max(-1, (Math.sin(dec) - se * Math.sin(LAT)) / (Math.cos(el) * Math.cos(LAT)))));
  if (ha > 0) az = 2 * Math.PI - az;
  const dir = new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return { el: (el * 180) / Math.PI, az: (az * 180) / Math.PI, dir };
}

/** Kelvin to an sRGB colour (Tanner Helland approximation). */
function kelvin(k: number) {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const c = (v: number) => Math.min(255, Math.max(0, v)) / 255;
  return new THREE.Color(c(r), c(g), c(b));
}

export class Lighting {
  hour = 10; doy = 172; mode: LightMode = 'auto';
  readonly fixtures: LightFx[] = (H as any).lights ?? [];
  readonly group = new THREE.Group();        // ceiling discs, pendants, wall lights (3D)
  readonly markers = new THREE.Group();      // plan/iso symbols for planning
  private pool: THREE.SpotLight[] = [];
  private wins = windows();
  private winPool: THREE.RectAreaLight[] = [];
  private sunDir = new THREE.Vector3();
  private glow: THREE.MeshBasicMaterial;
  private glowOff = new THREE.Color('#d9d4cb');
  private glowOn = new THREE.Color('#fff1d6').multiplyScalar(6);
  private led: THREE.MeshBasicMaterial;
  private ledOff = new THREE.Color('#d6d0c6');
  private ledOn = new THREE.Color('#ffd9a0').multiplyScalar(4);
  private markerMat: THREE.MeshBasicMaterial;
  private markerFix = new Map<THREE.Object3D, LightFx>();
  on = false;
  night = 0;
  sunEl = 0;
  /** Baked mode (sky.json from Blender): physical sun + HDRI sky, bounce light from the per-vertex bake. */
  baked: { sky: any; bg: THREE.Texture; env: THREE.Texture } | null = null;
  bakeOn = false;
  /** House shown open (roof off, section cut, plan, isolated room): the bake assumed a closed house, so it is not valid. */
  opened = false;
  /** Daylight relative to the baked sun (1 at the hour in data/render-settings.json). */
  dayK = 1;

  constructor(private scene: THREE.Scene, private sun: THREE.DirectionalLight, private hemi: THREE.HemisphereLight,
    private renderer: THREE.WebGLRenderer, poolSize: number, winPoolSize = 6) {
    RectAreaLightUniformsLib.init();
    for (let i = 0; i < winPoolSize; i++) { const a = new THREE.RectAreaLight('#e4ecff', 0, 1, 1); a.visible = false; this.winPool.push(a); scene.add(a); }
    const now = new Date();
    this.doy = Math.floor((+now - +new Date(now.getFullYear(), 0, 0)) / 864e5);
    this.glow = new THREE.MeshBasicMaterial({ color: this.glowOff.clone(), side: THREE.DoubleSide });
    this.glow.clippingPlanes = CLIP.global;
    this.led = mat('led') as THREE.MeshBasicMaterial;
    this.markerMat = new THREE.MeshBasicMaterial({ color: '#f2b233', depthTest: false, transparent: true, opacity: 0.95 });
    const black = mat('black');
    const disc = new THREE.CircleGeometry(0.045, 20).rotateX(Math.PI / 2);   // faces down
    const rim = new THREE.RingGeometry(0.045, 0.055, 20).rotateX(Math.PI / 2);
    const ringMk = new THREE.RingGeometry(0.11, 0.16, 24).rotateX(-Math.PI / 2);
    const dotMk = new THREE.CircleGeometry(0.06, 16).rotateX(-Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.5 }); rimMat.clippingPlanes = CLIP.global;
    for (const f of this.fixtures) {
      const x = f.at[0] * M, y = f.at[1] * M, z = f.z * M;
      const g = new THREE.Group(); g.position.set(x, z - 0.004, y); g.userData.fx = f;
      if (f.type === 'downlight' || f.type === 'outdoor_downlight') {
        g.add(new THREE.Mesh(disc, this.glow), new THREE.Mesh(rim, rimMat));
      } else if (f.type === 'twin_spot') {
        for (const o of [-0.065, 0.065]) { const d = new THREE.Mesh(disc, this.glow); d.position.z = o; const r = new THREE.Mesh(rim, rimMat); r.position.z = o; g.add(d, r); }
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.006, 0.24), black); plate.position.y = 0.002; g.add(plate);
      } else if (f.type === 'ceiling_light') {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 28), this.glow); c.position.y = -0.025; g.add(c);
      } else if (f.type === 'chandelier') {
        const dr = f.drop * M;
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, dr, 6), black); cable.position.y = -dr / 2; g.add(cable);
        // site photo (stair void, 2026-12-19): thin rose-gold wire cage (onion shape) with a small warm bulb inside
        const prof = [[0.025, 0], [0.11, -0.07], [0.18, -0.2], [0.2, -0.31], [0.17, -0.43], [0.09, -0.52], [0.03, -0.55]];
        const slat = new THREE.MeshStandardMaterial({ color: '#c89a72', metalness: 0.85, roughness: 0.35 }); slat.clippingPlanes = CLIP.global;
        const top = -dr;
        for (let k = 0; k < 20; k++) {
          const a = (k / 20) * Math.PI * 2;
          const curve = new THREE.CatmullRomCurve3(prof.map(([r, h]) => new THREE.Vector3(Math.cos(a) * r, top + h, Math.sin(a) * r)));
          g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0035, 4, false), slat));
        }
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.004, 4, 32), slat); ring.rotation.x = Math.PI / 2; ring.position.y = top - 0.31; g.add(ring);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), this.glow); bulb.position.y = top - 0.3; g.add(bulb);      } else if (f.type === 'linear_pendant') {
        // long wooden LED bar on two thin cables, lit strip on the underside
        const dr = f.drop * M, L = (f.len ?? 1500) * M, ax = f.axis === 'y';
        const wood = new THREE.MeshStandardMaterial({ color: '#7a5a40', roughness: 0.6 }); wood.clippingPlanes = CLIP.global;
        for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, dr, 4), black); c.position.set(ax ? 0 : s * L * 0.4, -dr / 2, ax ? s * L * 0.4 : 0); g.add(c); }
        const bar = new THREE.Mesh(ax ? new THREE.BoxGeometry(0.035, 0.04, L) : new THREE.BoxGeometry(L, 0.04, 0.035), wood); bar.position.y = -dr - 0.02; g.add(bar);
        const strip = new THREE.Mesh(ax ? new THREE.BoxGeometry(0.018, 0.002, L - 0.04) : new THREE.BoxGeometry(L - 0.04, 0.002, 0.018), this.glow); strip.position.y = -dr - 0.041; g.add(strip);
      } else if (f.type === 'wall_light') {        g.position.y = z;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.09), black); g.add(body);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.07), this.glow); lens.position.y = -0.085; g.add(lens);
      }
      this.group.add(g);
      // planning marker: ring + dot, drawn on top in plan / iso
      const mk = new THREE.Group(); mk.position.set(x, 0, y); mk.userData.fx = f; mk.renderOrder = 10;
      const ring = new THREE.Mesh(ringMk, this.markerMat); const dot = new THREE.Mesh(dotMk, this.markerMat);
      ring.renderOrder = dot.renderOrder = 10; mk.add(ring, dot);
      this.markers.add(mk); this.markerFix.set(mk, f);
    }
    for (let i = 0; i < poolSize; i++) {
      const s = new THREE.SpotLight('#ffe2b8', 0, 7, 1, 0.65, 2);
      s.visible = false; this.pool.push(s); scene.add(s, s.target);
    }
    scene.add(this.group, this.markers);
    this.markers.visible = false;
  }

  /** Fixtures that may light the scene now (floor filter from the app). */
  private shown = (_f: LightFx) => true;
  setFloorFilter(fn: (f: LightFx) => boolean) { this.shown = fn; this.refreshVisibility(); }
  refreshVisibility(cut = 1e5, walk = false, showMarkers = false, view = 'iso') {
    for (const g of this.group.children) {
      const f = g.userData.fx as LightFx;
      g.visible = this.shown(f) && (walk || f.z - f.drop < cut);
    }
    this.markers.visible = showMarkers && !walk;
    for (const mk of this.markers.children) {
      const f = mk.userData.fx as LightFx;
      const lv = f.floor === 'FL1' ? 400 : 4000;
      // sit just under the cut plane (or on the ceiling when the cut is above it) so it reads from above
      mk.position.y = Math.min(f.z - f.drop, view === 'plan' ? cut - 50 : Math.max(lv + 50, Math.min(cut - 50, f.z))) * M;
      mk.visible = this.shown(f);
    }
  }

  setTime(h: number) { this.hour = h; this.apply(); }
  setMode(m: LightMode) { this.mode = m; this.apply(); }

  apply() {
    const s = sunAt(this.hour, this.doy);
    const k = lerpKey(s.el);
    this.night = 1 - smooth(-4, 10, s.el);
    this.sunEl = s.el;
    this.sun.intensity = k.sunI;
    this.sun.color.copy(k.sun);
    this.sun.visible = s.el > -1;
    this.sun.position.copy(this.sun.target.position).addScaledVector(s.dir, 30);
    this.sunDir.copy(s.dir);
    this.on = this.mode === 'on' || (this.mode === 'auto' && this.night > 0.35);
    // indoor fill: hemisphere dims with the sky, warm bounce added when the lamps are on
    this.hemi.intensity = k.hemiI + (this.on ? 0.16 * this.night : 0);
    this.hemi.color.copy(k.sky);
    this.hemi.groundColor.copy(k.gnd);
    if (this.on) this.hemi.groundColor.lerp(new THREE.Color('#7a5a3a'), 0.5 * this.night);
    if ((this.scene.background as THREE.Color)?.isColor) (this.scene.background as THREE.Color).copy(k.bg);
    this.scene.environmentIntensity = 0.02 + 0.45 * (1 - this.night);
    this.renderer.toneMappingExposure = 0.72 + 0.35 * this.night;
    this.glow.color.copy(this.on ? this.glowOn : this.glowOff);
    this.led.color.copy(this.on ? this.ledOn : this.ledOff);
    if (!this.on) for (const p of this.pool) { p.visible = false; p.intensity = 0; }
    this.applyBaked(s.el);
  }

  /** Unlit 'lamp off' surfaces must not glow when a fixed exposure lifts an interior: keep them at a fixed displayed grey. */
  compensateExposure(exposure: number) {
    if (this.on) return;
    const k = Math.min(1, 0.85 / Math.max(1e-3, exposure));
    this.glow.color.copy(this.glowOff).multiplyScalar(k);
    this.led.color.copy(this.ledOff).multiplyScalar(k);
  }

  private oldEnv: THREE.Texture | null = null;
  private applyBaked(el: number) {
    const b = this.baked;
    this.bakeOn = !!b && this.night < 0.5 && !this.opened;
    BAKE_U.uBakeOn.value = this.bakeOn ? 1 : 0;
    if (!b) return;
    if (this.oldEnv === null && this.scene.environment !== b.env) this.oldEnv = this.scene.environment;
    if (!this.bakeOn) {
      if (this.scene.environment === b.env) { this.scene.environment = this.oldEnv; this.scene.background = new THREE.Color(); this.apply(); }
      return;
    }
    const el0 = b.sky.sun_el_deg as number;
    // sky and bounce scale with the sun's height (relative to the baked hour), fading to zero at the horizon
    const k = Math.max(0, Math.min(1.6, Math.sin((Math.max(el, 0) * Math.PI) / 180) / Math.sin((el0 * Math.PI) / 180))) * smooth(-2, 6, el);
    this.dayK = k;
    BAKE_U.uBakeK.value = k;
    this.sun.intensity = b.sky.sun_strength * Math.min(1.25, Math.sqrt(k));
    const c = b.sky.sun_color_lin as number[];
    this.sun.color.setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
    if (Math.abs(el - el0) > 3) this.sun.color.lerp(lerpKey(el).sun, 0.5);
    this.hemi.intensity = 0;
    this.scene.background = b.bg; this.scene.backgroundIntensity = k;
    this.scene.environment = b.env; this.scene.environmentIntensity = k;
    for (const a of this.winPool) { a.visible = false; a.intensity = 0; }
  }

  /** Daylight through the nearest windows: a soft sky panel on the inner face, warmer and stronger where the sun falls. */
  private updateWindows(focus: THREE.Vector3) {
    if (this.bakeOn) return; // the bake already carries the daylight through the windows
    const day = 1 - this.night;
    const cand = day < 0.02 ? [] : this.wins.filter((w) => this.shown({ floor: w.floor } as LightFx))
      .map((w) => ({ w, d: (w.c[0] * M - focus.x) ** 2 + (w.c[1] * M - focus.z) ** 2 + (((w.z0 + w.z1) / 2) * M - focus.y) ** 2 * 2 }))
      .sort((a, b) => a.d - b.d);
    this.winPool.forEach((a, i) => {
      const c = cand[i]; if (!c) { a.visible = false; return; }
      const w = c.w; a.visible = true;
      a.width = w.w * M; a.height = (w.z1 - w.z0) * M;
      a.position.set(w.c[0] * M, ((w.z0 + w.z1) / 2) * M, w.c[1] * M);
      a.lookAt(a.position.x + w.n[0], a.position.y, a.position.z + w.n[1]);
      // sun on this facade: outward normal is -n
      const sunIn = Math.max(0, -(this.sunDir.x * w.n[0] + this.sunDir.z * w.n[1])) * Math.min(1, Math.max(0, this.sunEl / 20));
      a.color.set('#e4ecff').lerp(new THREE.Color('#ffe9cc'), Math.min(1, sunIn * 1.5));
      a.intensity = day * (0.7 + 1.6 * sunIn);
    });
  }

  /** Give the spotlight pool to the fixtures nearest `focus` (world metres) on shown floors. */
  update(focus: THREE.Vector3) {
    this.updateWindows(focus);
    if (!this.on) return;
    const cand = this.fixtures.filter((f) => this.shown(f))
      .map((f) => ({ f, d: (f.at[0] * M - focus.x) ** 2 + (f.at[1] * M - focus.z) ** 2 + ((f.z * M - focus.y) * 1.5) ** 2 }))
      .sort((a, b) => a.d - b.d);
    this.pool.forEach((p, i) => {
      const c = cand[i];
      if (!c) { p.visible = false; return; }
      const f = c.f;
      const x = f.at[0] * M, y = f.at[1] * M, z = (f.z - (f.type === 'chandelier' ? f.drop + 200 : f.type === 'linear_pendant' ? f.drop + 60 : f.type === 'wall_light' ? 100 : 30)) * M;
      p.visible = true;
      p.position.set(x, z, y);
      p.target.position.set(x, z - 2, y);
      p.angle = Math.min(1.45, ((f.beam / 2 + 15) * Math.PI) / 180);
      p.penumbra = 0.7;
      p.distance = f.type === 'wall_light' || f.type.startsWith('outdoor') ? 5 : 7;
      p.color.copy(kelvin(f.k));
      // lumen -> scene units: tuned so a 600 lm downlight reads like the renders at night
      p.intensity = (f.lm / 600) * (f.type === 'chandelier' || f.type === 'linear_pendant' ? 6 : 7) * (0.35 + 0.65 * this.night);
    });
  }

  /** Planning summary per room. */
  summary() {
    const by = new Map<string, { n: number; lm: number; types: Set<string> }>();
    for (const f of this.fixtures) {
      const k = f.room ?? 'ภายนอก';
      const e = by.get(k) ?? { n: 0, lm: 0, types: new Set() };
      e.n++; e.lm += f.lm; e.types.add(f.model); by.set(k, e);
    }
    return by;
  }
}

export function fmtHour(h: number) {
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  const t = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const p = h < 5 ? 'กลางคืน' : h < 9 ? 'เช้า' : h < 16 ? 'กลางวัน' : h < 19 ? 'เย็น' : 'กลางคืน';
  return `${t} ${p}`;
}
