// 2D helpers in plan mm: convex polygons, SAT overlap, distances.
import type { XY, Rect } from '../types';

export const rectPoly = (r: Rect): XY[] => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];

/** Oriented box footprint. rot in degrees: front vector = (sin, cos). */
export function obb(cx: number, cy: number, w: number, d: number, rot: number): XY[] {
  const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // local x axis (width) = (cos, -sin), local z axis (depth/front) = (sin, cos)
  const ux: XY = [c, -s], uz: XY = [s, c];
  const hw = w / 2, hd = d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [cx + u * ux[0] + v * uz[0], cy + u * ux[1] + v * uz[1]] as XY);
}

function axes(p: XY[]): XY[] {
  const out: XY[] = [];
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
    const nx = -(by - ay), ny = bx - ax, L = Math.hypot(nx, ny);
    if (L > 1e-9) out.push([nx / L, ny / L]);
  }
  return out;
}
function project(p: XY[], a: XY): [number, number] {
  let mn = Infinity, mx = -Infinity;
  for (const [x, y] of p) { const d = x * a[0] + y * a[1]; if (d < mn) mn = d; if (d > mx) mx = d; }
  return [mn, mx];
}
/** Penetration depth (>0 means overlap) of two convex polygons. */
export function overlapDepth(a: XY[], b: XY[]): number {
  let depth = Infinity;
  for (const ax of [...axes(a), ...axes(b)]) {
    const [a0, a1] = project(a, ax), [b0, b1] = project(b, ax);
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return o;
    depth = Math.min(depth, o);
  }
  return depth;
}
function segDist(p: XY, a: XY, b: XY) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
/** Minimum distance between two convex polygons (0 if overlapping). */
export function polyDist(a: XY[], b: XY[]): number {
  if (overlapDepth(a, b) > 0) return 0;
  let d = Infinity;
  for (const [P, Q] of [[a, b], [b, a]] as [XY[], XY[]][])
    for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, segDist(p, Q[i], Q[(i + 1) % Q.length]));
  return d;
}
/** Closest pair of points between polygons (for drawing the clearance line). */
export function closestPair(a: XY[], b: XY[]): [XY, XY, number] {
  let best: [XY, XY, number] = [a[0], b[0], Infinity];
  const test = (p: XY, q0: XY, q1: XY, flip: boolean) => {
    const dx = q1[0] - q0[0], dy = q1[1] - q0[1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - q0[0]) * dx + (p[1] - q0[1]) * dy) / L2)) : 0;
    const q: XY = [q0[0] + t * dx, q0[1] + t * dy];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best[2]) best = flip ? [q, p, d] : [p, q, d];
  };
  for (const p of a) for (let i = 0; i < b.length; i++) test(p, b[i], b[(i + 1) % b.length], false);
  for (const p of b) for (let i = 0; i < a.length; i++) test(p, a[i], a[(i + 1) % a.length], true);
  return best;
}
export function bbox(p: XY[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}
/** Quarter-circle sector from hinge, through leafEnd (closed) to openEnd (open), as convex polygon. */
export function sector(h: XY, a: XY, b: XY, n = 8): XY[] {
  const r = Math.hypot(a[0] - h[0], a[1] - h[1]);
  const t0 = Math.atan2(a[1] - h[1], a[0] - h[0]);
  let t1 = Math.atan2(b[1] - h[1], b[0] - h[0]);
  let dt = t1 - t0; while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
  t1 = t0 + dt;
  const pts: XY[] = [h];
  for (let i = 0; i <= n; i++) { const t = t0 + (dt * i) / n; pts.push([h[0] + r * Math.cos(t), h[1] + r * Math.sin(t)]); }
  return pts;
}
