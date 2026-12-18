// World-space geometry helpers. Plan mm (x east, y south) + z mm up  ->  three metres (X, Y up, Z = plan y).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { XY } from './types';

export const M = 0.001;
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x * M, z * M, y * M);

/** Planar UVs in world metres scaled by 1/size, chosen by face normal. */
export function planarUV(g: THREE.BufferGeometry, size = 1, rotate = false) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); if (rotate) [u, v] = [v, u]; }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / size; uv[i * 2 + 1] = v / size;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export type Face = 'px' | 'nx' | 'py' | 'ny' | 'top' | 'bottom';
/** Axis-aligned box in plan mm; returns one geometry per face (non-indexed). px = +x (east), py = +y (south). */
export function boxFaces(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Record<Face, THREE.BufferGeometry> {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)], [e, f] = [Math.min(z0, z1), Math.max(z0, z1)];
  const q = (pts: THREE.Vector3[], nrm: THREE.Vector3) => {
    const g = new THREE.BufferGeometry();
    const P = [pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((v) => [v.x, v.y, v.z]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => [nrm.x, nrm.y, nrm.z]), 3));
    return g;
  };
  return {
    px: q([v3(b, d, e), v3(b, c, e), v3(b, c, f), v3(b, d, f)], new THREE.Vector3(1, 0, 0)),
    nx: q([v3(a, c, e), v3(a, d, e), v3(a, d, f), v3(a, c, f)], new THREE.Vector3(-1, 0, 0)),
    py: q([v3(a, d, e), v3(b, d, e), v3(b, d, f), v3(a, d, f)], new THREE.Vector3(0, 0, 1)),
    ny: q([v3(b, c, e), v3(a, c, e), v3(a, c, f), v3(b, c, f)], new THREE.Vector3(0, 0, -1)),
    top: q([v3(a, c, f), v3(a, d, f), v3(b, d, f), v3(b, c, f)], new THREE.Vector3(0, 1, 0)),
    bottom: q([v3(a, d, e), v3(a, c, e), v3(b, c, e), v3(b, d, e)], new THREE.Vector3(0, -1, 0)),
  };
}

/** Vertical prism from a plan polygon (mm), z0..z1 (mm). Optional rounded corners handled by caller via shape. */
export function prismFromShape(shape: THREE.Shape, z0: number, z1: number, curveSegments = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: (z1 - z0) * M, bevelEnabled: false, curveSegments });
  g.rotateX(Math.PI / 2); // shape (x,y) -> (x, 0, y), extrude goes -Y
  g.translate(0, z1 * M, 0);
  return g.index ? g.toNonIndexed() : g;
}
export function shapeFromPoly(p: XY[]) { return new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x * M, y * M))); }
export function roundedRectShape(x0: number, y0: number, x1: number, y1: number, r: number) {
  const a = Math.min(x0, x1) * M, b = Math.max(x0, x1) * M, c = Math.min(y0, y1) * M, d = Math.max(y0, y1) * M;
  const rr = Math.min(r * M, (b - a) / 2 - 1e-4, (d - c) / 2 - 1e-4);
  const s = new THREE.Shape();
  s.moveTo(a + rr, c); s.lineTo(b - rr, c); s.quadraticCurveTo(b, c, b, c + rr); s.lineTo(b, d - rr); s.quadraticCurveTo(b, d, b - rr, d);
  s.lineTo(a + rr, d); s.quadraticCurveTo(a, d, a, d - rr); s.lineTo(a, c + rr); s.quadraticCurveTo(a, c, a + rr, c);
  return s;
}

/** Collects geometry per (layer, material) and merges into meshes. */
export class Builder {
  layers = new Map<string, Map<THREE.Material, THREE.BufferGeometry[]>>();
  add(layer: string, m: THREE.Material, g: THREE.BufferGeometry) {
    if (!g.getAttribute('uv')) planarUV(g, (m.userData.uvSize as number) || 1);
    else planarUV(g, (m.userData.uvSize as number) || 1);
    let L = this.layers.get(layer); if (!L) this.layers.set(layer, (L = new Map()));
    let arr = L.get(m); if (!arr) L.set(m, (arr = []));
    arr.push(g.index ? g.toNonIndexed() : g);
  }
  box(layer: string, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip: Face[] = []) {
    if (Math.abs(x1 - x0) < 0.5 || Math.abs(y1 - y0) < 0.5 || Math.abs(z1 - z0) < 0.5) return;
    const f = boxFaces(x0, y0, z0, x1, y1, z1);
    for (const k of Object.keys(f) as Face[]) if (!skip.includes(k)) this.add(layer, m, f[k]);
  }
  /** Box with a material per face. */
  boxM(layer: string, mats: Partial<Record<Face, THREE.Material>>, def: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (Math.abs(x1 - x0) < 0.5 || Math.abs(y1 - y0) < 0.5 || Math.abs(z1 - z0) < 0.5) return;
    const f = boxFaces(x0, y0, z0, x1, y1, z1);
    for (const k of Object.keys(f) as Face[]) this.add(layer, mats[k] ?? def, f[k]);
  }
  /** Thin plane-like box between two plan points (for slats, rails). */
  bar(layer: string, m: THREE.Material, p0: XY, p1: XY, w: number, z0: number, z1: number) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy); if (L < 1) return;
    const g = new THREE.BoxGeometry(L * M, (z1 - z0) * M, w * M).toNonIndexed();
    g.rotateY(-Math.atan2(dy, dx));
    g.translate(((p0[0] + p1[0]) / 2) * M, ((z0 + z1) / 2) * M, ((p0[1] + p1[1]) / 2) * M);
    g.deleteAttribute('uv');
    this.add(layer, m, g);
  }
  cyl(layer: string, m: THREE.Material, x: number, y: number, z0: number, z1: number, r: number, seg = 20, r2?: number) {
    const g = new THREE.CylinderGeometry((r2 ?? r) * M, r * M, (z1 - z0) * M, seg).toNonIndexed();
    g.translate(x * M, ((z0 + z1) / 2) * M, y * M);
    this.add(layer, m, g);
  }
  sphere(layer: string, m: THREE.Material, x: number, y: number, z: number, r: number, sy = 1) {
    const g = new THREE.SphereGeometry(r * M, 14, 10).toNonIndexed();
    g.scale(1, sy, 1); g.translate(x * M, z * M, y * M);
    this.add(layer, m, g);
  }
  build(): Map<string, THREE.Group> {
    const out = new Map<string, THREE.Group>();
    for (const [layer, L] of this.layers) {
      const grp = new THREE.Group(); grp.name = layer;
      for (const [m, gs] of L) {
        const merged = mergeGeometries(gs.map(cleanAttrs), false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, m);
        const transparent = (m as THREE.MeshStandardMaterial).transparent;
        mesh.castShadow = !transparent && !(m instanceof THREE.MeshBasicMaterial);
        mesh.receiveShadow = true;
        // both faces go into the sun's shadow map: with back faces only (three's default) the occluder at an inside corner
        // is the room face itself, so a 2 cm strip beside it stayed sunlit (owner: light line in the bath 4 corner)
        // (shell layers only: the extra shadow-pass faces cost frame time)
        if (/\|(walls|structure|exterior|roof|ceiling)$/.test(layer)) m.shadowSide = THREE.DoubleSide;
        grp.add(mesh);
      }
      out.set(layer, grp);
    }
    return out;
  }
}
function cleanAttrs(g: THREE.BufferGeometry) {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {}; g.clearGroups();
  return g;
}
