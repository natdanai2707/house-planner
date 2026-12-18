import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import RS from '../../data/render-settings.json';

/**
 * Baked light (gizmo method): Blender/Cycles bakes, per vertex, the irradiance from the sky plus every bounce
 * (RGB, sun direct excluded) and ambient occlusion (A). The sun stays live in the browser with its shadow map.
 *
 * Pipeline: tools/bake/export.cjs calls `exportForBake` -> tools/bake/blender_house.py builds the same scene in
 * Blender, renders the cameras of data/render-settings.json and bakes -> public/bake/house-bake.{json,bin}
 * -> `applyBake` here. Both sides tessellate with `tessellate()` below so vertex order matches.
 */
export const SETTINGS = RS as any;

export interface BakeTarget { key: string; layer: string; mesh: THREE.Mesh; bake: boolean }

const isGlassy = (m: THREE.MeshStandardMaterial) => m.transparent && m.opacity < 0.95;

/** Every house mesh in a fixed order. `bake` = opaque standard material (glass and emissive discs are not baked). */
export function bakeTargets(layers: Map<string, THREE.Group>): BakeTarget[] {
  const out: BakeTarget[] = [];
  for (const [layer, grp] of layers) {
    let i = 0;
    for (const o of grp.children) {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const m = mesh.material as THREE.MeshStandardMaterial;
      out.push({ key: `${layer}#${i++}`, layer, mesh, bake: !!m.isMeshStandardMaterial && !isGlassy(m) });
    }
  }
  return out;
}

export function maxEdgeFor(layer: string) {
  const t = SETTINGS.bake.max_edge_m as Record<string, number>;
  const top = layer.split('|')[0];
  return t[top] ?? t.default;
}

/**
 * Deterministic tessellation: weld equal vertices, then split the longest edge of each triangle at its midpoint
 * until every edge is at most `maxEdge` metres. Midpoints are shared per edge, so a split edge never opens a crack.
 */
export function tessellate(src: THREE.BufferGeometry, maxEdge: number): THREE.BufferGeometry {
  let g = src.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  g = mergeVertices(g, 1e-5);
  const names = Object.keys(g.attributes);
  const arr: Record<string, number[]> = {}; const size: Record<string, number> = {};
  for (const n of names) { const a = g.attributes[n] as THREE.BufferAttribute; arr[n] = Array.from(a.array as ArrayLike<number>); size[n] = a.itemSize; }
  const P = arr.position;
  const L2 = maxEdge * maxEdge;
  const mids = new Map<number, number>();
  let nv = P.length / 3;
  const mid = (a: number, b: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 67108864 + hi;
    let m = mids.get(key);
    if (m !== undefined) return m;
    m = nv++;
    for (const n of names) {
      const s = size[n], A = arr[n];
      for (let k = 0; k < s; k++) A.push((A[lo * s + k] + A[hi * s + k]) / 2);
      if (n === 'normal') {
        const o = m * 3, l = Math.hypot(A[o], A[o + 1], A[o + 2]) || 1;
        A[o] /= l; A[o + 1] /= l; A[o + 2] /= l;
      }
    }
    mids.set(key, m);
    return m;
  };
  const d2 = (a: number, b: number) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  const out: number[] = [];
  const split = (a: number, b: number, c: number, depth: number) => {
    const ab = d2(a, b), bc = d2(b, c), ca = d2(c, a);
    const mx = Math.max(ab, bc, ca);
    if (mx <= L2 || depth > 24) { out.push(a, b, c); return; }
    if (mx === ab) { const m = mid(a, b); split(a, m, c, depth + 1); split(m, b, c, depth + 1); }
    else if (mx === bc) { const m = mid(b, c); split(a, b, m, depth + 1); split(a, m, c, depth + 1); }
    else { const m = mid(c, a); split(a, b, m, depth + 1); split(m, b, c, depth + 1); }
  };
  const idx = g.index!.array;
  for (let i = 0; i < idx.length; i += 3) split(idx[i], idx[i + 1], idx[i + 2], 0);
  const og = new THREE.BufferGeometry();
  for (const n of names) og.setAttribute(n, new THREE.Float32BufferAttribute(arr[n], size[n]));
  og.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(out, 1) : new THREE.Uint16BufferAttribute(out, 1));
  og.computeBoundingSphere(); og.computeBoundingBox();
  return og;
}

const b64 = (a: ArrayBufferView) => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

function textureData(t: THREE.Texture | null, cache: Map<string, string>) {
  if (!t || !t.image) return null;
  if (!cache.has(t.uuid)) {
    const img = t.image as HTMLCanvasElement | HTMLImageElement;
    const c = document.createElement('canvas'); c.width = (img as any).width; c.height = (img as any).height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    cache.set(t.uuid, c.toDataURL('image/jpeg', 0.92));
  }
  return t.uuid;
}

/** Export for Blender: world-space geometry (tessellated where baked), material parameters and colour maps. */
export function exportForBake(layers: Map<string, THREE.Group>, extra: { tag: string; root: THREE.Object3D }[] = []) {
  const tex = new Map<string, string>();
  const meshes: any[] = [];
  const add = (key: string, layer: string, mesh: THREE.Mesh, bake: boolean) => {
    mesh.updateWorldMatrix(true, false);
    const m = mesh.material as THREE.MeshStandardMaterial;
    let g = bake ? tessellate(mesh.geometry, maxEdgeFor(layer)) : mesh.geometry.clone();
    if (!g.index) g = mergeVertices(g, 1e-5);
    g.applyMatrix4(mesh.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    const map = (m as any).map as THREE.Texture | null;
    let uv: Float32Array | null = null;
    if (map && g.attributes.uv) {
      map.updateMatrix();
      const e = map.matrix.elements, src = g.attributes.uv.array as Float32Array;
      uv = new Float32Array(src.length);
      for (let i = 0; i < src.length; i += 2) {
        const u = src[i], v = src[i + 1];
        uv[i] = e[0] * u + e[3] * v + e[6]; uv[i + 1] = e[1] * u + e[4] * v + e[7];
        if (!map.flipY) uv[i + 1] = 1 - uv[i + 1];
      }
    }
    meshes.push({
      key, layer, bake, nv: g.attributes.position.count,
      pos: b64(g.attributes.position.array as Float32Array), nrm: b64(new Float32Array(g.attributes.normal.array)),
      idx: b64(new Uint32Array(g.index!.array)), uv: uv ? b64(uv) : null,
      mat: {
        type: m.type, color: '#' + (m.color?.getHexString() ?? 'cccccc'), rough: m.roughness ?? 1, metal: m.metalness ?? 0,
        opacity: m.transparent ? m.opacity : 1, map: textureData(map, tex),
        emissive: (m as any).emissive ? '#' + (m as any).emissive.getHexString() : '#000000',
      },
    });
  };
  for (const t of bakeTargets(layers)) add(t.key, t.layer, t.mesh, t.bake);
  for (const { tag, root } of extra) { let j = 0; root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !o.visible) return;
    let vis = true; o.traverseAncestors((p) => { if (!p.visible) vis = false; }); if (!vis) return;
    if (!(mesh.material as any).isMeshStandardMaterial) return;
    add(`${tag}#${j++}`, tag, mesh, false);
  }); }
  return { meshes, textures: Object.fromEntries(tex) };
}

// ---------------- applying a bake ----------------

/** Shared uniforms: k = bake strength (scaled with daylight), spec = specular occlusion from the baked AO, on = use the bake. */
export const BAKE_U = { uBakeK: { value: 1 }, uBakeSpec: { value: 1 }, uBakeOn: { value: 1 }, uSkyN: { value: 3 }, uGlassSpec: { value: 1 }, uGlassRefl: { value: 1 } };

function patch(m: THREE.MeshStandardMaterial) {
  const c = m.clone(); c.clippingPlanes = m.clippingPlanes; // share the live cut planes (clone() copies them)
  c.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, BAKE_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 bake;\nvarying vec4 vBake;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vBake;\nuniform float uBakeK;\nuniform float uBakeSpec;\nuniform float uBakeOn;\nuniform float uSkyN;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if ( uBakeOn > 0.5 ) { irradiance = vBake.rgb * uBakeK * PI; iblIrradiance = vec3( 0.0 ); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      if ( uBakeOn > 0.5 ) {
        // reflections come from the outdoor sky map: indoors they must be as dim as the room (local light / open sky)
        float lr = clamp( dot( vBake.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / uSkyN, 0.0, 1.0 );
        reflectedLight.indirectSpecular *= mix( 1.0, vBake.a * vBake.a * lr, uBakeSpec );
      }`);
  };
  c.customProgramCacheKey = () => 'bake1';
  c.userData = { ...m.userData, baked: true };
  return c;
}

export interface BakeInfo { meshes: { key: string; nv: number; off: number }[]; sky: any; enc?: { type: string; min: number; stops: number } }

/** Replace the geometry of each baked mesh by its tessellation with the baked attribute. Returns how many were applied. */
export function applyBake(layers: Map<string, THREE.Group>, info: BakeInfo, bin: ArrayBuffer) {
  const data = new Uint8Array(bin);
  const enc = info.enc ?? { type: 'log8', min: -9, stops: 14 };
  const lut = new Float32Array(256);
  for (let i = 1; i < 256; i++) lut[i] = Math.pow(2, enc.min + ((i - 1) / 254) * enc.stops);
  const byKey = new Map(bakeTargets(layers).map((t) => [t.key, t]));
  let ok = 0, miss = 0;
  // clear glass: in daylight it shows reflection + what is behind it, not a lit milky surface (Blender: thin glass)
  for (const t of byKey.values()) {
    const m = t.mesh.material as THREE.MeshStandardMaterial;
    if (t.bake || !m.isMeshStandardMaterial || !isGlassy(m) || m.roughness > 0.3 || m.userData.glass) continue;
    const c = m.clone(); c.clippingPlanes = m.clippingPlanes; // share the live cut planes (clone() copies them)
    c.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, BAKE_U);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBakeOn;\nuniform float uGlassSpec;\nuniform float uGlassRefl;')
        // reflection adds on top of what is behind the glass; alpha blending would scale it by opacity (grey, milky glass)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if ( uBakeOn > 0.5 ) { reflectedLight.directDiffuse *= 0.12; reflectedLight.indirectDiffuse *= 0.12; reflectedLight.indirectSpecular *= uGlassSpec * uGlassRefl / max( opacity, 0.05 ); }`);
    };
    c.customProgramCacheKey = () => 'glass1';
    c.userData = { ...m.userData, glass: true };
    t.mesh.material = c;
  }
  for (const e of info.meshes) {
    const t = byKey.get(e.key);
    if (!t || !t.bake) { miss++; continue; }
    const g = tessellate(t.mesh.geometry, maxEdgeFor(t.layer));
    if (g.attributes.position.count !== e.nv) { miss++; g.dispose(); continue; }
    const a = new Float32Array(e.nv * 4);
    for (let i = 0, j = e.off * 4; i < a.length; i += 4, j += 4) {
      a[i] = lut[data[j]]; a[i + 1] = lut[data[j + 1]]; a[i + 2] = lut[data[j + 2]]; a[i + 3] = data[j + 3] / 255;
    }
    g.setAttribute('bake', new THREE.BufferAttribute(a, 4));
    t.mesh.geometry.dispose();
    t.mesh.geometry = g;
    t.mesh.material = patch(t.mesh.material as THREE.MeshStandardMaterial);
    ok++;
  }
  BAKE_U.uSkyN.value = info.sky.sky_irr_horizontal / Math.PI;
  buildProbeGrid(layers);
  // sheer curtains, fluted and frosted panels: not baked (see-through), lit per vertex from the probe grid
  let soft = 0;
  for (const t of byKey.values()) {
    const m = t.mesh.material as THREE.MeshStandardMaterial;
    if (t.bake || !m.isMeshStandardMaterial || !isGlassy(m) || m.roughness <= 0.3 || m.userData.baked) continue;
    const g = t.mesh.geometry, p = g.getAttribute('position');
    const a = new Float32Array(p.count * 4);
    const sky = info.sky.sky_irr_horizontal / Math.PI;
    for (let i = 0; i < p.count; i++) {
      const v = localProbeIndoor(p.getX(i), p.getY(i), p.getZ(i));
      a[i * 4] = v ? v.x : sky; a[i * 4 + 1] = v ? v.y : sky; a[i * 4 + 2] = v ? v.z : sky; a[i * 4 + 3] = 1;
    }
    g.setAttribute('bake', new THREE.BufferAttribute(a, 4));
    t.mesh.material = patch(m); soft++;
  }
  return { ok, miss, soft };
}

// ---------------- probe grid: baked light anywhere in the house ----------------
const PC = 0.6;
let grid: Map<string, THREE.Vector3> | null = null;
export function buildProbeGrid(layers: Map<string, THREE.Group>) {
  const acc = new Map<string, number[]>();
  for (const g of layers.values()) for (const o of g.children) {
    const geo = (o as THREE.Mesh).geometry; const b = geo?.getAttribute('bake'); if (!b) continue;
    const p = geo.getAttribute('position');
    for (let i = 0; i < b.count; i++) {
      if (b.getW(i) < 0.05) continue; // buried vertices
      const key = `${Math.floor(p.getX(i) / PC)},${Math.floor(p.getY(i) / PC)},${Math.floor(p.getZ(i) / PC)}`;
      const a = acc.get(key); if (a) { a[0] += b.getX(i); a[1] += b.getY(i); a[2] += b.getZ(i); a[3]++; } else acc.set(key, [b.getX(i), b.getY(i), b.getZ(i), 1]);
    }
  }
  grid = new Map([...acc].map(([k, a]) => [k, new THREE.Vector3(a[0] / a[3], a[1] / a[3], a[2] / a[3])]));
}
const _pv = new THREE.Vector3();
/** Mean baked irradiance (per pi) in the 3x3x3 cells around p (world metres), or null outside the baked volume. Reused vector. */
export function localProbe(x: number, y: number, z: number) {
  if (!grid) return null;
  const ix = Math.floor(x / PC), iy = Math.floor(y / PC), iz = Math.floor(z / PC);
  _pv.set(0, 0, 0); let n = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const v = grid.get(`${ix + dx},${iy + dy},${iz + dz}`); if (v) { _pv.add(v); n++; }
  }
  return n ? _pv.multiplyScalar(1 / n) : null;
}

const _cells: THREE.Vector3[] = [];
const lum = (v: THREE.Vector3) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
/**
 * Like localProbe, but the mean of the darker half of the cells. For sheers hung just inside the glass: the 1.8 m
 * neighbourhood also holds the facade and balcony outside, about 10x brighter, which made curtains glow white
 * behind the glass seen from the street (Blender: dark, reflective glass). Reused vector.
 */
export function localProbeIndoor(x: number, y: number, z: number) {
  if (!grid) return null;
  const ix = Math.floor(x / PC), iy = Math.floor(y / PC), iz = Math.floor(z / PC);
  _cells.length = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const v = grid.get(`${ix + dx},${iy + dy},${iz + dz}`); if (v) _cells.push(v);
  }
  if (!_cells.length) return null;
  _cells.sort((a, b) => lum(a) - lum(b));
  const n = Math.ceil(_cells.length / 2);
  _pv.set(0, 0, 0);
  for (let i = 0; i < n; i++) _pv.add(_cells[i]);
  return _pv.multiplyScalar(1 / n);
}

/** Kelvin white point -> per-channel gain (linear), normalised to luminance 1. Written by Blender to sky.json when available. */
export function wbGain(info: BakeInfo | null, kind: 'interior' | 'exterior'): [number, number, number] {
  const g = info?.sky?.wb_gain?.[kind];
  return g ?? [1, 1, 1];
}

/**
 * Loose furniture (never baked): ambient light from a probe uniform = the baked irradiance around the piece
 * (RGB, same units as the bake), a little stronger on top faces. Specular keeps the sky reflection, scaled.
 */
export function probeMaterial(m: THREE.MeshStandardMaterial) {
  const c = m.clone(); c.clippingPlanes = m.clippingPlanes; // share the live cut planes (clone() copies them)
  const u = { uProbe: { value: new THREE.Vector3(1, 1, 1) } };
  c.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, BAKE_U, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uProbe;\nuniform float uBakeOn;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if ( uBakeOn > 0.5 ) { irradiance = uProbe * PI * ( 0.8 + 0.35 * inverseTransformDirection( normal, viewMatrix ).y ); iblIrradiance = vec3( 0.0 ); }`);
  };
  c.customProgramCacheKey = () => 'probe1';
  c.userData = { ...m.userData, probe: u.uProbe.value };
  return c;
}
