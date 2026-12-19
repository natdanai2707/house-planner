// Builds every static part of the house from data/house-data.json.
import * as THREE from 'three';
import { H, roomAt, roomById, pointInPoly, colourOf, polyBBox } from '../data';
import { buildUnit, type UnitPart } from './units';
import { Builder, M, v3, prismFromShape, shapeFromPoly, roundedRectShape } from '../geom';
import { mat, matForKey, wallMatForRoom } from '../materials';
import type { Rect, XY, Opening, Builtin, Room } from '../types';

/** 2D obstacle for collisions (first-person and furniture checks). */
export interface Collider { kind: 'wall' | 'column' | 'builtin' | 'rail' | 'fixture' | 'planter' | 'glass'; id: string; floor: string; rect: Rect; z0: number; z1: number; }

export interface HouseBuild {
  layers: Map<string, THREE.Group>;
  unitParts: UnitPart[];
  walkables: THREE.Object3D[];
  colliders: Collider[];
  planSymbols: THREE.Group; // door swings etc. (plan view only)
  doorSwings: { opening: Opening; hinge: XY; leafEnd: XY; openEnd: XY; floor: string }[];
}

const WALL_BASE: Record<string, number> = { FL1: 0, FL2: 3900 };
const WALL_TOP: Record<string, number> = { FL1: 4000, FL2: 7200 };
const floorGroup = (f: string) => (f === 'MEZZ' ? 'FL2' : f);
/** Top of the roof sheet (mm) at plan y. */
function roofZ(y: number) {
  const r = H.roof, ys = r.outline.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
  return r.high_side === 'south' ? r.level_low + t * (r.level_high - r.level_low) : r.level_high - t * (r.level_high - r.level_low);
}
const searchFloors = (f: string) => (floorGroup(f) === 'FL1' ? ['FL1'] : ['FL2', 'MEZZ']);
const P = H.materials.palette;

/** strip between the stair void and the mezzanine floor: beams there are the mezzanine edge, flush with its floor */
const MZ_EDGE: { r: Rect; top: number }[] = [{ r: [4800, 9450, 10800, 9710], top: 3280 }, { r: [4800, 12240, 10600, 12420], top: 3180 }];
/** FL1 walls under the mezzanine stop at its floor (or at its edge strip), not at the FL2 slab. */
function underMezzTop(fg: string, r: Rect): number {
  if (fg !== 'FL1') return Infinity;
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
  const mz = H.rooms.find((m) => m.floor === 'MEZZ' && pointInPoly(cx, cy, m.polygon));
  if (mz) return mz.level - 200;
  const e = MZ_EDGE.find(({ r: q }) => cx > q[0] && cx < q[2] && cy > q[1] && cy < q[3]);
  return e ? e.top : Infinity;
}
function overlap(a0: number, a1: number, b0: number, b1: number) { return Math.min(a1, b1) - Math.max(a0, b0); }
function subtract(segs: [number, number][], c0: number, c1: number) {
  const out: [number, number][] = [];
  for (const [s0, s1] of segs) {
    if (c1 <= s0 || c0 >= s1) { out.push([s0, s1]); continue; }
    if (c0 > s0) out.push([s0, c0]);
    if (c1 < s1) out.push([c1, s1]);
  }
  return out.filter(([a, b]) => b - a > 5);
}

/** distance from point to polygon boundary */
function distToPoly(x: number, y: number, p: XY[]) {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0;
    d = Math.min(d, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return d;
}

/** Which side of a box is its back (closest to the room boundary). Returns unit vector pointing to the FRONT. */
export function frontDir(box: Rect, room?: Room): XY {
  const [x0, y0, x1, y1] = box;
  const mids: [XY, XY][] = [[[x0, (y0 + y1) / 2], [1, 0]], [[x1, (y0 + y1) / 2], [-1, 0]], [[(x0 + x1) / 2, y0], [0, 1]], [[(x0 + x1) / 2, y1], [0, -1]]];
  if (!room) return [0, 1];
  let best = mids[0], bd = Infinity;
  for (const m of mids) { const d = distToPoly(m[0][0], m[0][1], room.polygon); if (d < bd) { bd = d; best = m; } }
  return best[1];
}

/**
 * Exterior plaster skin (owner: "a real house is plastered and painted smooth, no wall/column/beam joints show").
 * The shell is built from separate wall pieces, columns (inset 10 mm) and beams, so every joint showed as a line or a
 * 1-20 mm step on the facade. Per floor: rasterise the solids at 10 mm, close notches narrower than 300 mm, flood the
 * outside from the border, and lay one 12 mm painted sheet on every run of outside face (not where it looks into a roofed
 * room: those walls keep that room's finish), with holes for the openings.
 */
const STAIR_RECTS = (): Rect[] => [...H.stair.flights.map((f) => f.rect as Rect), ...H.stair.landings.map((l) => l.rect as Rect)];
function plasterSkin(B: Builder,pieces: { fg: string; rect: Rect; z0: number; z1: number; type: string; slope?: Slope }[]) {
  const C = 10, R = 15, T = 12, ext = mat('paint:' + P.ext_wall.hex, { wall: true });
  for (const fg of ['FL1', 'FL2']) for (const mode of ['ext', 'int'] as const) {
    const sol: { r: Rect; z0: number; z1: number; skip: boolean; beam?: boolean }[] = [];
    // walls that end under a stair landing are hidden by it: in the flat grid they made the end wall above look covered
    const underLanding = (p: { rect: Rect; z1: number }) => H.stair.landings.some((l) => p.z1 <= l.level - 150 && overlap(p.rect[0], p.rect[2], l.rect[0], l.rect[2]) > 1 && overlap(p.rect[1], p.rect[3], l.rect[1], l.rect[3]) > 1);
    for (const p of pieces) if (p.fg === fg && !underLanding(p)) sol.push({ r: p.rect, z0: p.z0, z1: p.z1, skip: !!p.slope || p.type === 'breeze_block' });
    // beams too: the wall under a beam stops at its underside, so the sheet stopped there and the beam face sat 22 mm back
    // (only where a wall or column stands under the beam: a beam across a void made the walls below it read as covered in the flat grid)
    for (const s of BEAMSEGS) if (s.fg === fg) sol.push({ r: s.r, z0: s.z0, z1: s.z1, skip: false, beam: true });
    for (const c of H.columns) if (floorGroup(c.floor) === fg) {
      const [x, y] = c.center, [w, d] = c.size;
      if (!glassCorner(c)) sol.push({ r: [x - w / 2, y - d / 2, x + w / 2, y + d / 2], z0: colBase(c), z1: (c as any).glass_from ?? c.top ?? WALL_TOP[fg], skip: false });
    }
    if (!sol.length) continue;
    const X0 = Math.min(...sol.map((s) => s.r[0])) - 600, Y0 = Math.min(...sol.map((s) => s.r[1])) - 600;
    const NX = Math.ceil((Math.max(...sol.map((s) => s.r[2])) + 600 - X0) / C), NY = Math.ceil((Math.max(...sol.map((s) => s.r[3])) + 600 - Y0) / C);
    const N = NX * NY, solid = new Uint8Array(N), zlo = new Int16Array(N).fill(32000), zhi = new Int16Array(N).fill(-32000), skip = new Uint8Array(N), flat = new Uint8Array(N);
    const ix = (x: number) => Math.round((x - X0) / C), iy = (y: number) => Math.round((y - Y0) / C);
    let base: Uint8Array | null = null;
    for (const s of [...sol.filter((q) => !q.beam), ...sol.filter((q) => q.beam)]) {
      if (s.beam && !base) base = solid.slice();
      for (let j = iy(s.r[1]); j < iy(s.r[3]); j++) for (let i = ix(s.r[0]); i < ix(s.r[2]); i++) {
        const k = j * NX + i;
        // beam cells count only on (or within 20 mm of) a wall or column
        if (s.beam && !(base![k] || [1, 2].some((q) => base![k + q] || base![k - q] || base![k + q * NX] || base![k - q * NX]))) continue;
        solid[k] = 1;
        if (s.skip) { if (!flat[k]) skip[k] = 1; continue; }
        // a flat solid in the cell wins over a sloped one (wall added over the sloped under-stair wall beside flight f3)
        if (!flat[k]) { zlo[k] = 32000; zhi[k] = -32000; } flat[k] = 1; skip[k] = 0;
        zlo[k] = Math.min(zlo[k], s.z0); zhi[k] = Math.max(zhi[k], s.z1);
      }
    }
    // closing with a (2R+1)^2 square: dilate, then erode (= dilate the complement)
    const dil = (src: Uint8Array, val: number) => {
      const a = new Uint8Array(N), b = new Uint8Array(N);
      for (let j = 0; j < NY; j++) { let run = -1e9; for (let i = 0; i < NX; i++) { if (src[j * NX + i] === val) run = i; a[j * NX + i] = i - run <= R ? 1 : 0; } run = 1e9; for (let i = NX - 1; i >= 0; i--) { if (src[j * NX + i] === val) run = i; if (run - i <= R) a[j * NX + i] = 1; } }
      for (let i = 0; i < NX; i++) { let run = -1e9; for (let j = 0; j < NY; j++) { if (a[j * NX + i]) run = j; b[j * NX + i] = j - run <= R ? 1 : 0; } run = 1e9; for (let j = NY - 1; j >= 0; j--) { if (a[j * NX + i]) run = j; if (run - j <= R) b[j * NX + i] = 1; } }
      return b;
    };
    const d1 = dil(solid, 1), notD = dil(d1, 0); // notD = cells near the outside of the dilated shape
    const closed = new Uint8Array(N); for (let k = 0; k < N; k++) closed[k] = d1[k] && !notD[k] ? 1 : 0;
    for (let k = 0; k < N; k++) if (solid[k]) closed[k] = 1;
    // outside = empty cells reached from the border
    const out = new Uint8Array(N), st: number[] = [];
    for (let i = 0; i < NX; i++) st.push(i, (NY - 1) * NX + i);
    for (let j = 0; j < NY; j++) st.push(j * NX, j * NX + NX - 1);
    while (st.length) {
      const k = st.pop()!; if (out[k] || closed[k]) continue; out[k] = 1;
      const i = k % NX, j = (k - i) / NX;
      if (i > 0) st.push(k - 1); if (i < NX - 1) st.push(k + 1); if (j > 0) st.push(k - NX); if (j < NY - 1) st.push(k + NX);
    }
    // z of a face cell: from the nearest real solid behind it (closed-only cells borrow from their neighbours inward)
    const zOf = (i: number, j: number, di: number, dj: number): [number, number] | null => {
      for (let s = 0; s <= 2 * R + 2; s++) {
        const k = (j - dj * s) * NX + (i - di * s); if (k < 0 || k >= N) return null;
        if (!solid[k]) continue;
        if (skip[k]) return null;
        // faces a few mm apart (a beam 3 mm proud of the wall under it) round to neighbouring cells: take both, or the sheet covered only the beam
        let lo = zlo[k], hi = zhi[k];
        for (let q = 1; q <= 2; q++) { const kk = (j - dj * (s + q)) * NX + (i - di * (s + q)); if (kk >= 0 && kk < N && solid[kk] && !skip[kk]) { lo = Math.min(lo, zlo[kk]); hi = Math.max(hi, zhi[kk]); } }
        return [lo, hi];
      }
      return null;
    };
    const fl = searchFloors(fg);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      const alongX = di === 0; // face normal along y -> runs along x
      const nA = alongX ? NX : NY, nB = alongX ? NY : NX;
      for (let b = 0; b < nB; b++) {
        let run: { a0: number; a1: number; z0: number; z1: number; m?: THREE.Material; lo?: number } | null = null;
        // a piece under 150 mm (where two solids of different height meet) joins its neighbour instead of being dropped: a dropped piece left a dark slit
        type Run = { a0: number; a1: number; z0: number; z1: number; m?: THREE.Material; lo?: number };
        let pend: Run | null = null;
        const short = (r: Run) => (r.a1 - r.a0) * C < 150;
        const flush = () => {
          if (!run) return;
          if (pend && pend.a1 === run.a0 && pend.m === run.m && (short(run) || short(pend))) {
            pend = { ...pend, a0: pend.a0, a1: run.a1, z0: Math.min(pend.z0, run.z0), z1: Math.max(pend.z1, run.z1), lo: pend.lo ?? run.lo };
          } else { if (pend) emit(pend, b); pend = run; }
          run = null;
        };
        const emit = (r: { a0: number; a1: number; z0: number; z1: number; m?: THREE.Material; lo?: number }, bb: number) => {
          if ((r.a1 - r.a0) * C < 150) return;
          // exact face plane: outermost real face behind the run
          const lineC = alongX ? Y0 + (bb + (dj > 0 ? 1 : 0)) * C : X0 + (bb + (di > 0 ? 1 : 0)) * C;
          const A0 = (alongX ? X0 : Y0) + r.a0 * C, A1 = (alongX ? X0 : Y0) + r.a1 * C;
          let F = di + dj > 0 ? -Infinity : Infinity;
          for (const s of sol) {
            const f = alongX ? (dj > 0 ? s.r[3] : s.r[1]) : (di > 0 ? s.r[2] : s.r[0]);
            const l0 = alongX ? s.r[0] : s.r[1], l1 = alongX ? s.r[2] : s.r[3];
            if (Math.abs(f - lineC) > 2 * R * C || overlap(l0, l1, A0, A1) < 1) continue;
            if ((di + dj > 0 && f > lineC + C) || (di + dj < 0 && f < lineC - C)) continue;
            F = di + dj > 0 ? Math.max(F, f) : Math.min(F, f);
          }
          if (!isFinite(F)) F = lineC;
          let z0 = r.z0, z1 = r.z1;
          if (mode === 'ext') { if (fg === 'FL1' && z1 >= 3880) z1 = 4000; if (fg === 'FL2') z0 = Math.max(z0, 4000); }
          else if (fg === 'FL1') z1 = Math.min(z1, 3950);
          else z0 = Math.max(z0, r.lo ?? 3900); // from the room's own floor: below it the FL1 sheet (capped 3950) or the slab
          if (z1 - z0 < 100) return;
          // convex ends grow by T so the corner closes
          // the cell just past the run end, in the solid's own row: outside there = outer corner
          const isOut = (a: number) => { const k = (alongX ? bb : a) * NX + (alongX ? a : bb); return k >= 0 && k < N && (mode === 'ext' ? out[k] === 1 : !closed[k]); };
          const e0 = isOut(r.a0 - 1) ? T : 0, e1 = isOut(r.a1) ? T : 0;
          const L0 = A0 - e0, L1 = A1 + e1;
          // holes for openings that sit behind this face
          const holes: { s0: number; s1: number; z0: number; z1: number }[] = [];
          for (const o of H.openings) {
            if (floorGroup(o.floor) !== fg && !(fg === 'FL1' && o.floor === 'MEZZ')) continue;
            const a = alongX ? [o.rect[1], o.rect[3]] : [o.rect[0], o.rect[2]], l = alongX ? [o.rect[0], o.rect[2]] : [o.rect[1], o.rect[3]];
            const behind = di + dj > 0 ? a[1] >= F - 450 && a[0] <= F + 1 : a[0] <= F + 450 && a[1] >= F - 1;
            if (!behind || overlap(l[0], l[1], L0, L1) < 1) continue;
            if (Math.min(o.head, z1) - Math.max(o.sill, z0) < 20) continue;
            holes.push({ s0: Math.max(l[0], L0), s1: Math.min(l[1], L1), z0: o.sill, z1: o.head });
          }
          const cuts = [...new Set([L0, L1, ...holes.flatMap((h) => [h.s0, h.s1])])].filter((v) => v >= L0 && v <= L1).sort((p, q) => p - q);
          const lay = `${fg}|walls`;
          for (let c = 0; c < cuts.length - 1; c++) {
            const s0 = cuts[c], s1 = cuts[c + 1]; if (s1 - s0 < 1) continue;
            let zs: [number, number][] = [[z0, z1]];
            for (const h of holes) if (h.s0 <= s0 + 0.5 && h.s1 >= s1 - 0.5) zs = subtract(zs, h.z0, h.z1);
            for (const [za, zb] of zs) {
              // FL2 sheet in the stairwell (lo 0) overlaps the FL1 sheet below +3.95: 2 mm proud so the two never z-fight
              const TT = fg === 'FL2' && r.lo === 0 ? T + 2 : T;
              const n0 = di + dj > 0 ? F : F - TT, n1 = di + dj > 0 ? F + TT : F;
              const m = mode === 'ext' ? ext : r.m!;
              if (alongX) B.box(lay, m, s0, n0, za, s1, n1, zb); else B.box(lay, m, n0, s0, za, n1, s1, zb);
            }
          }
        };
        for (let a = 0; a < nA; a++) {
          const i = alongX ? a : b, j = alongX ? b : a, k = j * NX + i;
          const ko = (j + dj) * NX + (i + di);
          let z: [number, number] | null = null, m: THREE.Material | undefined, lo: number | undefined;
          if (mode === 'ext' && closed[k] && ko >= 0 && ko < N && out[ko]) {
            const ox = X0 + (i + 0.5 + di * 15) * C, oy = Y0 + (j + 0.5 + dj * 15) * C;
            if (!roomAt(ox, oy, fl)?.ceiling_height) z = zOf(i, j, di, dj); // open yards count as outside (walls there take the exterior paint too)
          }
          // interior: one sheet per wall plane of a roofed room, so wall/column/beam joints are plastered over (owner)
          if (mode === 'int' && closed[k] && ko >= 0 && ko < N && !closed[ko]) {
            const ox = X0 + (i + 0.5 + di * 15) * C, oy = Y0 + (j + 0.5 + dj * 15) * C, rm = roomAt(ox, oy, fl);
            // stair flights and landings are no room, but their walls are indoor walls too (slit at the +2.56 landing corner)
            const inStair = !rm?.ceiling_height && STAIR_RECTS().some((q) => ox > q[0] - 100 && ox < q[2] + 100 && oy > q[1] - 100 && oy < q[3] + 100);
            if (rm?.ceiling_height || inStair) {
              z = zOf(i, j, di, dj); m = wallMatForRoom(rm?.ceiling_height ? rm.id : null);
              if (fg === 'FL2') lo = rm?.ceiling_height ? rm.level - 10 : 0;
            }
          }
          if (!z) { flush(); continue; }
          // columns run up past the wall top (parapets): clamp, or every column edge split the sheet and showed as a seam
          z = [z[0], Math.min(z[1], WALL_TOP[fg])];
          if (run && run.m === m && Math.abs(z[0] - run.z0) < 150 && Math.abs(z[1] - run.z1) < 150) { run.a1 = a + 1; run.z0 = Math.min(run.z0, z[0]); run.z1 = Math.max(run.z1, z[1]); if (lo != null) run.lo = Math.min(run.lo ?? 1e9, lo); }
          else { flush(); run = { a0: a, a1: a + 1, z0: z[0], z1: z[1], m, lo }; }
        }
        flush(); if (pend) emit(pend, b); pend = null;
      }
    }
  }
}

export function buildHouse(): HouseBuild {
  const B = new Builder();
  const colliders: Collider[] = [];
  const walkLayers = new Set<string>();
  const planSymbols = new THREE.Group(); planSymbols.name = 'planSymbols';
  const doorSwings: HouseBuild['doorSwings'] = [];
  const ceilingMat = mat('plain:' + P.ceiling.hex);
  const intPaint = mat('paint:' + P.wall_interior.hex, { wall: true });

  // ---------- floors & ceilings ----------
  // slit fillers between room floors and walls (tools/check/envelope.py), 3 mm under the lowest neighbouring floor
  for (const f of ((H as any).floor_fills ?? []) as { floor: string; room: string; rect: Rect; top: number }[]) {
    const r = roomById(f.room); const fg = floorGroup(f.floor);
    let code = r?.floor_finish == null ? 'concrete' : String(r.floor_finish);
    if (f.floor === 'MEZZ' && code === '6') code = 'mezz';
    const fm = code === 'concrete' ? mat('concrete:#bdb8b0') : mat('floor:' + code);
    const [x0, y0, x1, y1] = f.rect;
    B.add(`${f.floor}|floor`, fm, prismFromShape(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), f.top - (fg === 'FL1' ? 400 : 200), f.top));
  }
  // door thresholds: room floors stop at the wall line, so the floor under a door leaf (wall thickness) was missing
  // and walk mode found no ground there; fill it at the door's sill level
  for (const o of H.openings) {
    if (!/swing|slide|pocket|bifold|open/.test(o.operation) || o.operation === 'slide_partition') continue;
    const lvl = Math.min(...H.rooms.filter((r) => r.floor === o.floor || floorGroup(r.floor) === floorGroup(o.floor)).map((r) => Math.abs(r.level - o.sill)));
    if (lvl > 60) continue; // a window-door with a raised sill
    const [x0, y0, x1, y1] = o.rect, lay = `${o.floor}|floor`;
    B.box(lay, mat('stone:#d9d4ca'), x0, y0, o.sill - 150, x1, y1, o.sill);
    walkLayers.add(lay);
  }
  for (const r of H.rooms) {
    const fg = floorGroup(r.floor);
    const thick = fg === 'FL1' ? 400 : 200;
    let code = r.floor_finish == null ? 'concrete' : String(r.floor_finish);
    if (r.floor === 'MEZZ' && code === '6') code = 'mezz';
    const fm = code === 'concrete' ? mat('concrete:#bdb8b0') : mat('floor:' + code);
    const shape = shapeFromPoly(r.polygon);
    const lay = `${r.floor}|floor`;
    B.add(lay, fm, prismFromShape(shape, r.level - thick, r.level));
    walkLayers.add(lay);
    if (r.ceiling_height) {
      // ceiling_poly: the ceiling covers only part of the room (the rest is open to a double-height void)
      const cpoly: XY[] | undefined = (r as any).ceiling_poly;
      const csh = cpoly ? shapeFromPoly(cpoly) : shapeFromPoly(r.polygon as XY[]);
      for (const h of ((r as any).ceiling_holes ?? []) as Rect[]) csh.holes.push(new THREE.Path(shapeFromPoly([[h[0], h[1]], [h[2], h[1]], [h[2], h[3]], [h[0], h[3]]]).getPoints()));
      const g = new THREE.ShapeGeometry(csh); g.rotateX(Math.PI / 2); g.translate(0, (r.level + r.ceiling_height) * M, 0);
      if (cpoly) {
        const zc = r.level + r.ceiling_height, zt = (r as any).ceiling_edge_top ?? 3800;
        for (let i = 0; i < cpoly.length; i++) {
          const [a, b] = [cpoly[i], cpoly[(i + 1) % cpoly.length]], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, v = a[0] === b[0];
          if (!(pointInPoly(mx + (v ? 60 : 0), my + (v ? 0 : 60), r.polygon) && pointInPoly(mx - (v ? 60 : 0), my - (v ? 0 : 60), r.polygon))) continue;
          const rect: Rect = v ? [a[0] - 10, Math.min(a[1], b[1]), a[0] + 10, Math.max(a[1], b[1])] : [Math.min(a[0], b[0]), a[1] - 10, Math.max(a[0], b[0]), a[1] + 10];
          B.add(`${r.floor}|ceiling`, ceilingMat, prismFromShape(shapeFromPoly([[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]]), zc, zt));
        }
      }
      if ((r as any).ceiling_follows_roof) {
        // ceiling_height is taken at the true-north edge (plan max y, the road side; sheet is 180° from compass)
        const yN = Math.max(...r.polygon.map((p) => p[1])), pos = g.getAttribute('position');
        for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (roofZ(pos.getZ(i) / M) - roofZ(yN)) * M);
      }
      B.add(`${r.floor}|ceiling`, ceilingMat, g.toNonIndexed());
      // lowered ceiling zones (cover beams), with a fascia up to the main ceiling on the open edges
      const drops: { rect: Rect; height: number }[] = (r as any).ceiling_drops ?? [];
      const yN = Math.max(...r.polygon.map((p) => p[1]));
      const mainZ = (y: number) => r.level + r.ceiling_height! + ((r as any).ceiling_follows_roof ? roofZ(y) - roofZ(yN) : 0);
      for (const d of drops) {
        const [x0, y0, x1, y1] = d.rect, zd = r.level + d.height;
        const dg = new THREE.ShapeGeometry(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]));
        dg.rotateX(Math.PI / 2); dg.translate(0, zd * M, 0);
        B.add(`${r.floor}|ceiling`, ceilingMat, dg.toNonIndexed());
        // fascia on edges not shared with another drop
        const edges: [number, number, number, number, number, number][] = [[x0, y1, x1, y1, 0, 1], [x1, y0, x1, y1, 1, 0], [x0, y0, x0, y1, -1, 0], [x0, y0, x1, y0, 0, -1]];
        for (const [ax, ay, bx, by, nx, ny] of edges) {
          // fascia only where the room continues past this edge outside every drop zone
          const px = (ax + bx) / 2 + nx * 50, py = (ay + by) / 2 + ny * 50;
          const nb = H.rooms.find((o) => o.floor !== 'FL1' && pointInPoly(px, py, o.polygon));
          if (!nb && !pointInPoly(px, py, r.polygon)) continue;
          if (nb && nb !== r && nb.ceiling_height && Math.abs(nb.level + nb.ceiling_height - zd) < 30) continue;
          if (drops.some((o) => px > o.rect[0] && px < o.rect[2] && py > o.rect[1] && py < o.rect[3])) continue;
          const zt = Math.max(mainZ(ay), mainZ(by));
          if (zt - zd < 20) continue;
          const t = 20, rect: Rect = ax === bx ? [ax - t / 2, ay, ax + t / 2, by] : [ax, ay - t / 2, bx, ay + t / 2];
          B.add(`${r.floor}|ceiling`, ceilingMat, prismFromShape(shapeFromPoly([[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]]), zd, zt));
        }
      }
    }
  }

  // ---------- walls (cut by openings) ----------
  const opsByFloor = (fg: string) => H.openings.filter((o) => floorGroup(o.floor) === fg);
  BEAMSEGS.length = 0;
  const wallPieces: { fg: string; rect: Rect; z0: number; z1: number; id: string; type: string; slope?: Slope; fixed?: boolean }[] = []; PIECES = wallPieces;
  // a wall may stop lower than the storey (extension walls under a canopy): its own `top`
  const capOf = (w: any, fg: string) => Math.min(WALL_TOP[fg], w.top ?? Infinity);
  const openingCap = (o: Opening) => {
    const fg = floorGroup(o.floor);
    const hit = H.walls.filter((w) => floorGroup(w.floor) === fg && overlap(w.rect[0] - 1, w.rect[2] + 1, o.rect[0], o.rect[2]) > 1 && overlap(w.rect[1] - 1, w.rect[3] + 1, o.rect[1], o.rect[3]) > 1);
    return hit.length ? Math.max(...hit.map((w) => capOf(w, fg))) : WALL_TOP[fg];
  };
  const openingSlope = (o: Opening): Slope | undefined => {
    const fg = floorGroup(o.floor);
    return (H.walls.find((w) => floorGroup(w.floor) === fg && (w as any).top_slope && (w as any).top_slope.axis !== 'x' && overlap(w.rect[0] - 1, w.rect[2] + 1, o.rect[0], o.rect[2]) > 1 && overlap(w.rect[1] - 1, w.rect[3] + 1, o.rect[1], o.rect[3]) > 1) as any)?.top_slope;
  };
  for (const w of H.walls) {
    const fg = floorGroup(w.floor);
    let base = WALL_BASE[fg]; const top = capOf(w, fg);
    // FL2-group walls that enclose the mezzanine start under its slab, not at +3.90 (else a 0.6 m slot opens to outside)
    if (fg === 'FL2') {
      const [rx0, ry0, rx1, ry1] = w.rect, cx = (rx0 + rx1) / 2, cy = (ry0 + ry1) / 2, v = w.orient === 'v';
      const probes: XY[] = v ? [[rx0 - 150, cy], [rx1 + 150, cy]] : [[cx, ry0 - 150], [cx, ry1 + 150]];
      const mz = H.rooms.filter((r) => r.floor === 'MEZZ' && probes.some(([px, py]) => pointInPoly(px, py, r.polygon)));
      if (mz.length) base = Math.min(base, ...mz.map((r) => r.level - 200));
    }
    const [x0, y0, x1, y1] = w.rect;
    const vert = w.orient === 'v';
    const [a0, a1] = vert ? [y0, y1] : [x0, x1];
    let segs: [number, number][] = [[a0, a1]];
    for (const o of opsByFloor(fg)) {
      const [ox0, oy0, ox1, oy1] = o.rect;
      const along = vert ? overlap(oy0, oy1, y0, y1) : overlap(ox0, ox1, x0, x1);
      const across = vert ? overlap(ox0, ox1, x0, x1) : overlap(oy0, oy1, y0, y1);
      if (along > 1 && across > 1 && !(w as any).keep_under_opening) segs = subtract(segs, vert ? oy0 : ox0, vert ? oy1 : ox1);
    }
    for (const [s0, s1] of segs) {
      const r: Rect = vert ? [x0, s0, x1, s1] : [s0, y0, s1, y1];
      wallPieces.push({ fg, rect: r, z0: base, z1: top, id: w.id, type: w.type, slope: (w as any).top_slope, fixed: !!(w as any).full_height });
    }
  }
  // FL2 walls that start under the mezzanine slab overlap the FL1 wall below them: both had faces in one plane
  // (z-fighting, and in the bake each blocked the other's rays -> black). Stop the FL1 wall where the FL2 wall starts.
  for (const p2 of wallPieces.filter((w) => w.fg === 'FL2')) {
    for (let i = 0; i < wallPieces.length; i++) {
      const p1 = wallPieces[i];
      if (p1.fg !== 'FL1' || p1.z1 <= p2.z0 || p1.z0 >= p2.z0 || p1.slope || p1.fixed) continue;
      const a = p1.rect, b = p2.rect;
      if (overlap(a[0], a[2], b[0], b[2]) < 1 || overlap(a[1], a[3], b[1], b[3]) < 1) continue;
      const vert = a[3] - a[1] > a[2] - a[0], lo = vert ? a[1] : a[0], hi = vert ? a[3] : a[2];
      const o0 = Math.max(lo, vert ? b[1] : b[0]), o1 = Math.min(hi, vert ? b[3] : b[2]);
      const part = (s0: number, s1: number, z1: number) => ({ ...p1, rect: (vert ? [a[0], s0, a[2], s1] : [s0, a[1], s1, a[3]]) as Rect, z1 });
      const rep = [part(o0, o1, p2.z0)];
      if (o0 - lo > 1) rep.push(part(lo, o0, p1.z1));
      if (hi - o1 > 1) rep.push(part(o1, hi, p1.z1));
      wallPieces.splice(i, 1, ...rep); i += rep.length - 1;
    }
  }
  // jambs: close small gaps (< 400 mm) between an opening and the wall/column it sits in
  const columnsAt = (fg: string) => H.columns.filter((c) => floorGroup(c.floor) === fg).map((c) => [c.center[0] - c.size[0] / 2, c.center[1] - c.size[1] / 2, c.center[0] + c.size[0] / 2, c.center[1] + c.size[1] / 2] as Rect);
  for (const o of H.openings) {
    if (o.operation === 'open' && o.code !== 'OPEN') continue;
    const fg = floorGroup(o.floor);
    const base = WALL_BASE[fg], top = openingCap(o);
    const [x0, y0, x1, y1] = o.rect;
    const vert = y1 - y0 > x1 - x0;
    const [A0, A1] = vert ? [x0, x1] : [y0, y1], [L0, L1] = vert ? [y0, y1] : [x0, x1];
    const solids: [number, number][] = [];
    for (const w of wallPieces) if (w.fg === fg) {
      const r = w.rect; const a = vert ? [r[0], r[2]] : [r[1], r[3]], l = vert ? [r[1], r[3]] : [r[0], r[2]];
      if (overlap(a[0], a[1], A0, A1) > (A1 - A0) * 0.3) solids.push(l as [number, number]);
    }
    for (const r of columnsAt(fg)) {
      const a = vert ? [r[0], r[2]] : [r[1], r[3]], l = vert ? [r[1], r[3]] : [r[0], r[2]];
      if (overlap(a[0], a[1], A0, A1) > (A1 - A0) * 0.4) solids.push(l as [number, number]);
    }
    const others = opsByFloor(fg).filter((q) => q !== o);
    const free = (s0: number, s1: number) => !others.some((q) => {
      const r = q.rect; const a = vert ? [r[0], r[2]] : [r[1], r[3]], l = vert ? [r[1], r[3]] : [r[0], r[2]];
      return overlap(a[0], a[1], A0, A1) > 1 && overlap(l[0], l[1], s0, s1) > 1;
    });
    const before = solids.filter(([s0, s1]) => s1 <= L0 + 5 && s0 < L0 && L0 - s1 <= 400).map(([, s1]) => s1);
    const after = solids.filter(([s0, s1]) => s0 >= L1 - 5 && s1 > L1 && s0 - L1 <= 400).map(([s0]) => s0);
    const e0 = before.length ? Math.min(...before) : -Infinity, e1 = after.length ? Math.max(...after) : Infinity;
    const add = (s0: number, s1: number) => {
      if (s1 - s0 < 3 || s1 - s0 > 400 || !free(s0, s1)) return;
      wallPieces.push({ fg, rect: vert ? [A0, s0, A1, s1] : [s0, A0, s1, A1], z0: o.floor === 'MEZZ' ? 3180 : base, z1: top, id: o.id + '_jamb', type: 'jamb', slope: openingSlope(o) });
    };
    add(e0, L0); add(L1, e1);
  }
  // infill above/below every opening (in the opening's own thickness)
  for (const o of H.openings) {
    if (o.operation === 'open' && o.code !== 'OPEN') continue;
    const fg = floorGroup(o.floor);
    const base = WALL_BASE[fg], top = openingCap(o);
    const r: Rect = [...o.rect] as Rect;
    const sillBase = o.floor === 'MEZZ' ? 3180 : base;
    // openings stacked in one wall (storeroom door D3 under the landing glass): the infill of one stops at the other
    const others = H.openings.filter((q) => q !== o && floorGroup(q.floor) === fg && overlap(q.rect[0], q.rect[2], r[0], r[2]) > 1 && overlap(q.rect[1], q.rect[3], r[1], r[3]) > 1);
    const fill = (z0: number, z1: number, id: string, slope?: Slope) => {
      let segs: [number, number][] = [[z0, z1]];
      for (const q of others) segs = subtract(segs, q.sill, q.head);
      for (const [a, b] of segs) if (b - a > 20) wallPieces.push({ fg, rect: r, z0: a, z1: b, id, type: 'infill', slope });
    };
    if (o.sill - sillBase > 20) fill(sillBase, o.sill, o.id + '_sill');
    if (top - o.head > 20) fill(o.head, top, o.id + '_head', openingSlope(o));
  }
  for (const p of wallPieces) {
    if (!p.fixed) p.z1 = Math.min(p.z1, underMezzTop(p.fg, p.rect));
    // FL1 wall tops under an FL2 room sat flush with its floor (+4.00) and z-fought as white streaks: tuck them 10 below
    if (p.fg === 'FL1' && p.z1 >= 4000 && roomAt((p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2, ['FL2', 'MEZZ'])) p.z1 = 3990;
    if (p.z1 - p.z0 < 20) continue;
    const [x0, y0, x1, y1] = p.rect;
    const lay = `${p.fg}|walls`;
    if (p.type === 'breeze_block') { breeze(B, lay, p.rect, 300, p.z1); colliders.push({ kind: 'wall', id: p.id, floor: p.fg, rect: p.rect, z0: 300, z1: p.z1 }); continue; }
    if (p.slope) {
      // wall under a lean-to roof: its top follows the roof pitch (clamped under the slab above)
      // stair upstands get no plaster sheet (it is flat): thicken them by the sheet so their faces line up with the plastered column beside them
      const t = (p.slope as any).axis === 'x' ? 12 : 0, thinX = x1 - x0 < y1 - y0;
      const [q0, q1, q2, q3] = thinX ? [x0 - t, y0, x1 + t, y1] : [x0, y0 - t, x1, y1 + t];
      const g = prismFromShape(shapeFromPoly([[q0, q1], [q2, q1], [q2, q3], [q0, q3]]), p.z0, p.z0 + 100);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) > (p.z0 + 50) * M) pos.setY(i, slopeZ(p.slope, ((p.slope as any).axis === 'x' ? pos.getX(i) : pos.getZ(i)) / M) * M);
      g.computeVertexNormals();
      B.add(lay, (p.slope as any).axis === 'x' ? intPaint : mat('paint:' + P.ext_wall.hex, { wall: true }), g);
      colliders.push({ kind: 'wall', id: p.id, floor: p.fg, rect: p.rect, z0: p.z0, z1: p.z1 });
      continue;
    }
    const fl = searchFloors(p.fg);
    const side = (x: number, y: number) => { const r = roomAt(x, y, fl); return r && r.ceiling_height ? wallMatForRoom(r.id) : r ? wallMatForRoom(null) : wallMatForRoom(null); };
    const cy = (y0 + y1) / 2, cx = (x0 + x1) / 2;
    B.boxM(lay, {
      px: side(x1 + 150, cy), nx: side(x0 - 150, cy), py: side(cx, y1 + 150), ny: side(cx, y0 - 150),
    }, intPaint, x0, y0, p.z0, x1, y1, p.z1);
    colliders.push({ kind: 'wall', id: p.id, floor: p.fg, rect: p.rect, z0: p.z0, z1: p.z1 });
  }

  // ---------- columns & beams ----------
  // faces of the frame that look outside take the exterior paint (they read as part of the facade, not white bands)
  const extFaces = (r: Rect, floor: string, inner: THREE.Material) => {
    const fl = searchFloors(floorGroup(floor)), ext = mat('paint:' + P.ext_wall.hex, { wall: true });
    const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
    const f = (x: number, y: number) => { const rm = roomAt(x, y, fl); return rm && rm.ceiling_height && H.materials.per_room[rm.id]?.wall !== 'ext_wall' ? inner : ext; };
    return { px: f(r[2] + 150, cy), nx: f(r[0] - 150, cy), py: f(cx, r[3] + 150), ny: f(cx, r[1] - 150) };
  };
  // Columns and beams are inset 3 mm: where one is flush with a wall, the wall face now wins the depth test, and the
  // bake no longer sees two faces in one plane (each blocked the other's rays and both baked black).
  const IN = 10;
  for (const c of H.columns) {
    const [x, y] = c.center, [w, d] = c.size;
    const top = (c as any).top != null && (c as any).top < (c.floor === 'FL1' ? 3900 : 7200) ? (c as any).top : c.floor === 'FL1' ? 3900 : 7200;
    const rect: Rect = [x - w / 2, y - d / 2, x + w / 2, y + d / 2];
    if (glassCorner(c)) { // site photo 11: where two glass walls meet, the column reads as a bronze aluminium post
      B.box(`${c.floor}|structure`, mat('satin:' + P.frame_bronze.hex), rect[0] + IN, rect[1] + IN, colBase(c), rect[2] - IN, rect[3] - IN, top - IN);
      colliders.push({ kind: 'column', id: c.id, floor: c.floor, rect, z0: colBase(c), z1: top }); continue;
    }
    const gf = (c as any).glass_from as number | undefined;
    if (gf) { // column in a glass line above an upstand (C09 at the +2.56 landing): concrete below, bronze post between the glass panes above
      const paint = mat('paint:' + P.wall_interior.hex, { wall: true });
      B.boxM(`${c.floor}|structure`, extFaces(rect, c.floor, paint), paint, rect[0] + IN, rect[1] + IN, colBase(c), rect[2] - IN, rect[3] - IN, gf);
      B.box(`${c.floor}|structure`, mat('satin:' + P.frame_bronze.hex), rect[0] + IN, rect[1] + IN, gf, rect[2] - IN, rect[3] - IN, top - IN);
      colliders.push({ kind: 'column', id: c.id, floor: c.floor, rect, z0: colBase(c), z1: top }); continue;
    }
    B.boxM(`${c.floor}|structure`, extFaces(rect, c.floor, mat('paint:' + P.wall_interior.hex, { wall: true })), mat('paint:' + P.wall_interior.hex, { wall: true }), rect[0] + IN, rect[1] + IN, colBase(c), rect[2] - IN, rect[3] - IN, top - IN);
    colliders.push({ kind: 'column', id: c.id, floor: c.floor, rect, z0: colBase(c), z1: top });
  }
  for (const b of H.beams) {
    const [x0, y0, x1, y1] = b.rect;
    // a beam never runs through glass that is taller than its underside
    if (H.openings.some((o) => floorGroup(o.floor) === b.floor && o.head > b.bottom + 20 && o.sill < b.top &&
      overlap(o.rect[0], o.rect[2], x0, x1) > 1 && overlap(o.rect[1], o.rect[3], y0, y1) > 1)) continue;
    // FL1 beams under the mezzanine (+3.28) sit below its floor, not at the FL2 slab (+3.90): split along the beam
    // and drop the parts under the mezzanine; parts over the mezzanine stair (+2.56 -> +3.28) are left out.
    const along = x1 - x0 >= y1 - y0, L = along ? x1 - x0 : y1 - y0;
    const kind = (s: number): number => {
      if (b.floor !== 'FL1') return b.top;
      const cx = along ? x0 + s : (x0 + x1) / 2, cy = along ? (y0 + y1) / 2 : y0 + s;
      const inR = (r: number[], m: number) => cx > r[0] - m && cx < r[2] + m && cy > r[1] - m && cy < r[3] + m;
      if (H.stair.flights.some((f) => f.from_level >= 2000 && f.to_level <= 3300 && inR(f.rect, 150))) return -1;
      if (H.stair.landings.some((l) => l.level >= 2000 && l.level < 3280 && inR(l.rect, 0))) return -1;
      const mz = H.rooms.find((r) => r.floor === 'MEZZ' && pointInPoly(cx, cy, r.polygon));
      if (mz) return mz.level - 200;
      // on the slab edge between mezzanine rooms (e.g. under the mezzanine glass wall) the beam stays under the mezzanine floor
      const near = H.rooms.filter((r) => r.floor === 'MEZZ' && [[150, 0], [-150, 0], [0, 150], [0, -150]].some(([dx, dy]) => pointInPoly(cx + dx, cy + dy, r.polygon)));
      if (near.length) return Math.min(...near.map((r) => r.level)) - 200;
      const e = MZ_EDGE.find(({ r }) => cx > r[0] && cx < r[2] && cy > r[1] && cy < r[3]);
      if (e) return e.top;
      return b.top;
    };
    const STEP = 25;
    let s0 = 0, k0 = kind(STEP / 2);
    for (let s = STEP; ; s += STEP) {
      const end = s >= L, k = end ? NaN : kind(s + STEP / 2);
      if (k === k0) continue;
      if (k0 > 0) {
        const r: Rect = along ? [x0 + s0, y0, x0 + Math.min(s, L), y1] : [x0, y0 + s0, x1, y0 + Math.min(s, L)];
        // a beam dropped under the mezzanine is made shallower over a window rather than hanging in front of its glass
        // (landing window W1, owner screenshot 2026-12-19)
        const top = k0, bot = Math.max(top - (b.top - b.bottom), ...H.openings.filter((o) => floorGroup(o.floor) === b.floor && o.head < top - 60 &&
          overlap(o.rect[0], o.rect[2], r[0], r[2]) > 1 && overlap(o.rect[1], o.rect[3], r[1], r[3]) > 1).map((o) => o.head));
        BEAMSEGS.push({ fg: floorGroup(b.floor), r, z0: bot, z1: top });
        const cm = mat('paint:' + P.ceiling.hex), fm = extFaces(r, b.floor, cm);
        // a beam whose side is outside is a facade band: paint the whole beam (soffit too) the exterior colour
        const outside = Object.values(fm).some((m) => m !== cm);
        B.boxM(`${b.floor}|structure`, fm, outside ? mat('paint:' + P.ext_wall.hex, { wall: true }) : cm, r[0] + IN, r[1] + IN, bot, r[2] - IN, r[3] - IN, top - IN);
      }
      if (end) break;
      s0 = s; k0 = k;
    }
  }

  plasterSkin(B, wallPieces);

  // ---------- stair ----------
  const stairM = mat('wood:' + P.floor_wood_fl2.hex);
  for (const f of H.stair.flights) {
    const [x0, y0, x1, y1] = f.rect;
    const n = f.risers, rise = (f.to_level - f.from_level) / n;
    const lay = `${f.from_level >= 3280 ? 'MEZZ' : f.to_level > 3000 ? 'MEZZ' : 'FL1'}|stair`;
    walkLayers.add(lay);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      let r: Rect;
      if (f.dir === '+x') r = [x0 + (x1 - x0) * t0, y0, x0 + (x1 - x0) * t1, y1];
      else if (f.dir === '-x') r = [x1 - (x1 - x0) * t1, y0, x1 - (x1 - x0) * t0, y1];
      else if (f.dir === '+y') r = [x0, y0 + (y1 - y0) * t0, x1, y0 + (y1 - y0) * t1];
      else r = [x0, y1 - (y1 - y0) * t1, x1, y1 - (y1 - y0) * t0];
      const top = f.from_level + rise * (i + 1);
      B.box(lay, stairM, r[0], r[1], Math.max(400, top - rise - 220), r[2], r[3], top);
    }
    // raised flights: straight concrete waist slab under the treads, so the underside reads as one plastered slope, not steps
    if (f.from_level >= 760) {
      const g = prismFromShape(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), 0, 1), pos = g.getAttribute('position');
      const H0 = f.to_level - f.from_level;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i) / M, py = pos.getZ(i) / M;
        const t = f.dir === '+x' ? (px - x0) / (x1 - x0) : f.dir === '-x' ? (x1 - px) / (x1 - x0) : f.dir === '+y' ? (py - y0) / (y1 - y0) : (y1 - py) / (y1 - y0);
        const zb = f.from_level - 220 - rise + H0 * t;
        pos.setY(i, (pos.getY(i) > 0.0005 ? zb + rise + 200 : zb) * M);
      }
      g.computeVertexNormals(); B.add(lay, mat('paint:' + P.ext_wall.hex, { wall: true }), g);
    }
  }
  for (const l of H.stair.landings) {
    const lay = `${l.level > 2000 ? 'MEZZ' : 'FL1'}|stair`;
    B.box(lay, stairM, l.rect[0], l.rect[1], l.level - 200, l.rect[2], l.rect[3], l.level);
    walkLayers.add(lay);
  }

  // ---------- railings ----------
  const RAIL_TEAK = '#8f6440'; // site photo: oiled teak handrail
  for (const r of H.railings) {
    const lay = `${r.floor}|exterior`;
    const mid = r.path[0];
    const base = railBase(r.path, r.floor);
    const z1 = base + r.height;
    for (let i = 0; i < r.path.length - 1; i++) {
      const p0 = r.path[i], p1 = r.path[i + 1];
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const dir: XY = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
      const at = (s: number): XY => [p0[0] + dir[0] * s, p0[1] + dir[1] * s];
      const bronze = mat('metal:' + P.frame_bronze.hex), railGrey = mat('satin:#a59f99');
      const bl = (r as any).base_levels as [number, number] | undefined;
      if (r.type === 'timber_slat' && bl) {
        // raking rail beside a stair: slats stand on the treads' nosing line, top rail follows the pitch
        // site photo: warm-grey flat-bar balusters (50 face, 15 thick) under a teak handrail
        const wood = mat('wood:' + RAIL_TEAK), bz = (s: number) => bl[0] + ((bl[1] - bl[0]) * s) / L;
        for (let s = 0; s <= L; s += 105) B.bar(lay, railGrey, at(s), at(Math.min(L, s + 50)), 15, bz(s) - 60, bz(s) + r.height - 40);
        const dz = bl[1] - bl[0], g = new THREE.BoxGeometry(Math.hypot(L, dz) * M, 0.04, 0.06);
        g.rotateZ(Math.atan2(dz, L)); g.rotateY(-Math.atan2(dir[1], dir[0]));
        g.translate(((p0[0] + p1[0]) / 2) * M, ((bl[0] + bl[1]) / 2 + r.height - 20) * M, ((p0[1] + p1[1]) / 2) * M);
        B.add(lay, wood, g);
      } else if (r.type === 'timber_slat') {
        for (let s = 0; s <= L; s += 105) B.bar(lay, railGrey, at(s), at(Math.min(L, s + 50)), 15, base, z1 - 40);
        B.bar(lay, mat('wood:' + RAIL_TEAK), p0, p1, 60, z1 - 40, z1);
      } else if (r.type === 'acrylic_panel') {
        B.bar(lay, mat('glass'), p0, p1, 12, base + 100, z1);
        B.bar(lay, bronze, p0, p1, 50, z1 - 40, z1);
        for (let s = 0; s <= L; s += 1200) B.bar(lay, bronze, at(s), at(s + 50), 50, base, z1);
      } else if (r.type === 'steel_rail') {
        for (const h of [0.3, 0.6, 1]) B.bar(lay, bronze, p0, p1, 40, base + r.height * h - 75, base + r.height * h);
        for (let s = 0; s <= L; s += 1500) B.bar(lay, bronze, at(s), at(s + 40), 40, base, z1);
      } else { // steel flat bar balusters
        for (let s = 0; s <= L; s += 105) B.bar(lay, railGrey, at(s), at(Math.min(L, s + 50)), 15, base, z1 - 40);
        B.bar(lay, mat('wood:' + RAIL_TEAK), p0, p1, 60, z1 - 40, z1);
      }
      const t = 60;
      const rect: Rect = [Math.min(p0[0], p1[0]) - t, Math.min(p0[1], p1[1]) - t, Math.max(p0[0], p1[0]) + t, Math.max(p0[1], p1[1]) + t];
      colliders.push({ kind: 'rail', id: r.id, floor: floorGroup(r.floor), rect, z0: base, z1 });
      void mid;
    }
  }

  // wall handrail on brackets along the main flight's solid side (site photo: round teak rail, black brackets)
  for (const f of H.stair.flights) {
    if (!(f.from_level >= 700 && f.to_level <= 2600)) continue;
    const [fx0, y0, x1, y1] = f.rect, alongX = x1 - fx0 > y1 - y0;
    if (!alongX) continue;
    // site photo 12: the rail starts past the landing window W1 (x 7750) and runs to the +2.56 landing
    const x0 = 7900, wy = y1 - 70, h = 900, pz = (x: number) => f.from_level + ((f.to_level - f.from_level) * (x - fx0)) / (x1 - fx0);
    const za = pz(x0) + h, zb = f.to_level + h, L = x1 - x0;
    // CylinderGeometry stands on y; tilt it onto the pitch line
    const tilt = new THREE.CylinderGeometry(0.0225, 0.0225, Math.hypot(L, zb - za) * M, 12);
    tilt.rotateZ(-(Math.PI / 2 - Math.atan2(zb - za, L)));
    tilt.translate(((x0 + x1) / 2) * M, ((za + zb) / 2) * M, wy * M);
    B.add('FL1|stair', mat('wood:' + RAIL_TEAK), tilt);
    for (let s = 250; s < L - 100; s += 1000) {
      const z = za + ((zb - za) * s) / L;
      B.box('FL1|stair', mat('metal:#2b2a28'), x0 + s - 8, wy, z - 70, x0 + s + 8, y1, z - 22);
    }
  }

  // ---------- planters, canopies, roof, facade ----------
  // site photo: parapet planters are clad in small grey-white marble mosaic, front corner of the corner box rounded; no planting yet
  const mosaic = mat('mosaic');
  for (const p of H.planters) {
    const [x0, y0, x1, y1] = p.rect, lay = `${p.floor}|exterior`;
    const rr = (p as any).round_r as number | undefined;
    if (rr) {
      const s = new THREE.Shape(); // plan, rounded corner at (x1, y1) (front, west)
      const k = M; s.moveTo(x0 * k, y0 * k); s.lineTo(x1 * k, y0 * k); s.lineTo(x1 * k, (y1 - rr) * k); s.quadraticCurveTo(x1 * k, y1 * k, (x1 - rr) * k, y1 * k); s.lineTo(x0 * k, y1 * k); s.lineTo(x0 * k, y0 * k);
      B.add(lay, mosaic, prismFromShape(s, p.bottom, p.top));
    } else B.box(lay, mosaic, x0, y0, p.bottom, x1, y1, p.top);
    B.box(lay, mat('soil'), x0 + 100, y0 + 100, p.top - 80, x1 - 100, y1 - 100, p.top + 2, ['bottom']);
    colliders.push({ kind: 'planter', id: p.id, floor: floorGroup(p.floor), rect: p.rect, z0: p.bottom, z1: p.top });
  }
  // exterior FL2 walls rise to the underside of the sloping roof (A-18)
  for (const p of wallPieces) {
    if (p.fg !== 'FL2' || p.z1 !== WALL_TOP.FL2 || p.type === 'breeze_block') continue;
    const [x0, y0, x1, y1] = p.rect, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (!pointInPoly(cx, cy, H.roof.outline)) continue;
    const vert = y1 - y0 > x1 - x0;
    const sides: XY[] = vert ? [[x0 - 250, cy], [x1 + 250, cy]] : [[cx, y0 - 250], [cx, y1 + 250]];
    // interior wall: stops at the ceiling beam, unless a room beside it has a ceiling above the wall top (mezzanine study,
    // +7.90): then the attic over the other room let daylight in over the wall
    const rs = sides.map(([x, y]) => roomAt(x, y, ['FL2', 'MEZZ']));
    if (rs.every((r) => r && r.ceiling_height != null && r.level + r.ceiling_height <= WALL_TOP.FL2 + 50)) continue; // open balconies count as outside
    const g = prismFromShape(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), 0, 100);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const top = pos.getY(i) > 0.05;
      pos.setY(i, (top ? roofZ(pos.getZ(i) / M) - 140 : WALL_TOP.FL2) * M);
    }
    g.computeVertexNormals();
    B.add('FL2|walls', mat('paint:' + P.ext_wall.hex, { wall: true }), g);
  }
  // FL2 columns stop at the wall top too: carry them up to the roof (the corner column by the mezzanine balcony left a
  // gap there that put a sun stripe on the mezzanine wardrobe)
  for (const c of H.columns) {
    if (c.floor !== 'FL2') continue;
    const [x, y] = c.center, [w, d] = c.size, x0 = x - w / 2, y0 = y - d / 2, x1 = x + w / 2, y1 = y + d / 2;
    if (!pointInPoly(x, y, H.roof.outline) || Math.min(roofZ(y0), roofZ(y1)) - 140 < WALL_TOP.FL2 + 30) continue;
    const g = prismFromShape(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), 0, 100), pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, (pos.getY(i) > 0.05 ? roofZ(pos.getZ(i) / M) - 140 : WALL_TOP.FL2 - 20) * M);
    g.computeVertexNormals(); B.add('FL2|walls', mat('paint:' + P.ext_wall.hex, { wall: true }), g);
  }
  for (const o of H.openings) {
    if (floorGroup(o.floor) !== 'FL2' || o.head <= WALL_TOP.FL2 + 5 || o.operation === 'open') continue;
    const [x0, y0, x1, y1] = o.rect;
    if (!pointInPoly((x0 + x1) / 2, (y0 + y1) / 2, H.roof.outline)) continue;
    const g = prismFromShape(shapeFromPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), 0, 100), pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, (pos.getY(i) > 0.05 ? roofZ(pos.getZ(i) / M) - 140 : o.head) * M);
    g.computeVertexNormals(); B.add('FL2|walls', intPaint, g);
  }
  for (const c of H.canopies as any[]) {
    if (c.material !== 'acrylic') { B.add('ROOF|canopy', mat('roof'), prismFromShape(shapeFromPoly(c.polygon), c.level, c.level + 100)); continue; }
    // acrylic sheet on a steel frame: rafters across the depth, edge purlins, posts where no wall carries it
    if (c.slope) { leanTo(B, c, colliders); continue; }
    const [x0, y0, x1, y1] = polyBBox(c.polygon), z = c.level, steel = mat('metal:#3b3a38'), lay = 'ROOF|canopy';
    B.add(lay, mat('acrylic'), prismFromShape(shapeFromPoly(c.polygon), z + 100, z + 112));
    B.box(lay, steel, x0, y0, z, x1, y0 + 100, z + 100); B.box(lay, steel, x0, y1 - 100, z, x1, y1, z + 100);
    const step = c.frame?.rafter_step ?? 1000, n = Math.max(1, Math.round((x1 - x0) / step));
    for (let i = 0; i <= n; i++) { const x = Math.min(x1 - 50, Math.max(x0, x0 + ((x1 - x0) * i) / n - 25)); B.box(lay, steel, x, y0, z + 20, x + 50, y1, z + 100); }
    for (const [px, py] of c.frame?.posts ?? []) {
      B.box(lay, steel, px - 50, py - 50, 200, px + 50, py + 50, z);
      colliders.push({ kind: 'column', id: c.id + '_post', floor: 'FL1', rect: [px - 50, py - 50, px + 50, py + 50], z0: 200, z1: z });
    }
  }
  {
    const r = H.roof;
    const g = prismFromShape(shapeFromPoly(r.outline), 0, 150);
    const bb = polyBBox(r.outline);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const yPlan = pos.getZ(i) / M; const t = (yPlan - bb[1]) / (bb[3] - bb[1]);
      const lvl = r.high_side === 'south' ? r.level_low + t * (r.level_high - r.level_low) : r.level_high - t * (r.level_high - r.level_low);
      pos.setY(i, pos.getY(i) + (lvl - 150) * M);
    }
    g.computeVertexNormals();
    B.add('ROOF|roof', mat('roof'), g);
    // soffit underside (beige, cover image)
    const s = new THREE.ShapeGeometry(shapeFromPoly(r.outline)); s.rotateX(Math.PI / 2);
    const sp = s.getAttribute('position');
    for (let i = 0; i < sp.count; i++) {
      const t = (sp.getZ(i) / M - bb[1]) / (bb[3] - bb[1]);
      sp.setY(i, (r.level_low + t * (r.level_high - r.level_low) - 160) * M);
    }
    B.add('ROOF|roof', mat('plain:#e2d7c1'), s.toNonIndexed()); // site photo: cream soffit
    // fascia: tall board on the high (south) edge up to fascia_top, a 200 mm gutter elsewhere
    const o = r.outline, fm = mat('satin:#a39e97'); // site photo: thin light-grey roof edge
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length];
      const zA = roofZ(a[1]), zB = roofZ(b[1]);
      const south = Math.abs(a[1] - b[1]) < 1 && Math.abs(a[1] - bb[3]) < 1 && r.fascia_top;
      const top = south ? r.fascia_top! : Math.max(zA, zB) + 60;
      const bot = south ? top - 250 : Math.min(zA, zB) - 200; // site photo: the street edge reads as a thin board, not 780
      B.bar('ROOF|roof', fm, a, b, 40, bot, top);
    }
  }
  for (const f of H.facade) {
    const lay = 'FL2|exterior';
    const m = mat('satin:#a8957d'); // site photo: tan aluminium fins
    for (let i = 0; i < f.path.length - 1; i++) {
      const p0 = f.path[i], p1 = f.path[i + 1];
      for (let k = 0; k < f.slats; k++) {
        const z = f.base + 150 + k * ((f.height - 150) / (f.slats - 1));
        B.bar(lay, m, p0, p1, 260, z - 45, z); // deep horizontal fins (site photo)
      }
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const n = Math.max(1, Math.round(L / 800));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = p0[0] + (p1[0] - p0[0]) * t, y = p0[1] + (p1[1] - p0[1]) * t;
        // site photo: only the horizontal fins read from the street; thin hangers sit behind them
        B.box(lay, m, x - 12, y - 12, f.base, x + 12, y + 12, f.base + f.height);
      }
    }
  }

  // ---------- site ----------
  {
    const s = H.site;
    const ground = mat('grass');
    B.add('SITE|site', ground, prismFromShape(shapeFromPoly(s.boundary), -200, 90));
    walkLayers.add('SITE|site');
    for (const p of s.paving) B.add('SITE|site', mat('concrete:#cfc8bd'), prismFromShape(shapeFromPoly(p.polygon), 0, p.level));
    B.box('SITE|site', mat('concrete:#8a8782'), -8000, 16500, -100, 20000, 26000, 0);
    for (const f of s.fences) {
      for (let i = 0; i < f.path.length - 1; i++) {
        const p0 = f.path[i], p1 = f.path[i + 1];
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); const d: XY = [(p1[0] - p0[0]) / L, (p1[1] - p0[1]) / L];
        const at = (t: number): XY => [p0[0] + d[0] * t, p0[1] + d[1] * t];
        const bronze = mat('metal:' + colourOf(f.colour_key || 'ext_fence_bronze'));
        if (f.type === 'wall') B.bar('SITE|site', mat('paint:' + P.ext_wall.hex), p0, p1, 150, 0, f.height);
        else {
          const wh = f.wall_h ?? 0;
          if (wh) B.bar('SITE|site', mat('paint:' + P.ext_wall.hex), p0, p1, 200, 0, wh);
          for (let t = 0; t < L; t += 110) B.bar('SITE|site', bronze, at(t), at(t + 25), 25, wh || 50, f.height);
          B.bar('SITE|site', bronze, p0, p1, 50, f.height - 50, f.height);
          if (!wh) B.bar('SITE|site', bronze, p0, p1, 50, 30, 80);
        }
        colliders.push({ kind: 'wall', id: f.id, floor: 'FL1', rect: [Math.min(p0[0], p1[0]) - 100, Math.min(p0[1], p1[1]) - 100, Math.max(p0[0], p1[0]) + 100, Math.max(p0[1], p1[1]) + 100], z0: 0, z1: f.height });
      }
    }
  }

  // ---------- openings ----------
  for (const o of H.openings) buildOpening(B, o, planSymbols, doorSwings, colliders);

  // ---------- built-ins & fixtures ----------
  for (const b of H.builtins) {
    const room = roomById(b.room)!;
    buildBuiltin(B, b, room);
    colliders.push({ kind: 'builtin', id: b.id, floor: floorGroup(room.floor), rect: b.box, z0: room.level + b.z[0], z1: room.level + b.z[1] });
  }
  const unitParts: UnitPart[] = [];
  for (const u of H.builtin_units ?? []) buildUnit(B, u, roomById(u.room)!, unitParts, colliders as any, floorGroup);
  for (const f of H.fixtures) {
    const room = roomById(f.room)!;
    const r = buildFixture(B, f, room);
    if (r) colliders.push({ kind: 'fixture', id: f.id, floor: floorGroup(room.floor), rect: r, z0: room.level, z1: room.level + 800 });
  }

  // ---------- curtains / blinds ----------
  for (const d of H.dressings) buildDressing(B, d);

  const layers = B.build();
  const walkables: THREE.Object3D[] = [];
  for (const k of walkLayers) { const g = layers.get(k); if (g) walkables.push(g); }
  return { layers, walkables, colliders, planSymbols, doorSwings, unitParts };
}

function railBase(path: XY[], floor: string) {
  const [p0, p1] = [path[0], path[path.length - 1]];
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const nx = -(p1[1] - p0[1]) / L, ny = (p1[0] - p0[0]) / L;
  const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
  const fl = searchFloors(floor);
  const lv = [roomAt(mx + nx * 200, my + ny * 200, fl), roomAt(mx - nx * 200, my - ny * 200, fl)].filter(Boolean).map((r) => r!.level);
  return lv.length ? Math.max(...lv) : floor === 'MEZZ' ? 3280 : floor === 'FL2' ? 4000 : 400;
}

function breeze(B: Builder, lay: string, r: Rect, z0: number, z1: number) {
  const m = mat('plain:#d9d0c1');
  const [x0, y0, x1, y1] = r;
  for (let z = z0; z < z1; z += 180) B.box(lay, m, x0, y0, z, x1, y1, Math.min(z1, z + 90));
  const vert = y1 - y0 > x1 - x0;
  const L0 = vert ? y0 : x0, L1 = vert ? y1 : x1;
  for (let s = L0; s <= L1; s += 290) {
    if (vert) B.box(lay, m, x0, s, z0, x1, s + 40, z1); else B.box(lay, m, s, y0, z0, s + 40, y1, z1);
  }
}

// ---------------- lean-to roof ----------------
type Slope = { y0: number; z0: number; y1: number; z1: number; max?: number };
/** frame underside of a lean-to roof at plan y (linear between two plan-y lines, clamped by max) */
function slopeZ(s: Slope, y: number) {
  const z = s.z0 + ((s.z1 - s.z0) * (y - s.y0)) / (s.y1 - s.y0);
  return Math.min(s.max ?? Infinity, z);
}
/** acrylic lean-to: sheet on steel rafters, eave purlins, gutter with rain chain, posts set against the boundary wall */
function leanTo(B: Builder, c: any, colliders: Collider[]) {
  const s: Slope = c.slope, [x0, y0, x1, y1] = polyBBox(c.polygon), steel = mat('metal:#3b3a38'), lay = 'ROOF|canopy';
  const sloped = (poly: XY[], t0: number, t1: number, m: THREE.Material) => {
    const g = prismFromShape(shapeFromPoly(poly), 0, 1);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, (slopeZ({ ...s, max: undefined }, pos.getZ(i) / M) + (pos.getY(i) > 0.0005 ? t1 : t0)) * M);
    g.computeVertexNormals(); B.add(lay, m, g);
  };
  const R = (a: number, b: number, c2: number, d: number): XY[] => [[a, b], [c2, b], [c2, d], [a, d]];
  sloped(c.polygon, 100, 112, mat('acrylic'));
  // frame follows the outline, so an L-shaped sheet stays one continuous plane
  const poly: XY[] = c.polygon, inside = (x: number, y: number) => pointInPoly(x, y, poly);
  const spanAt = (x: number): [number, number] | null => {
    const ys: number[] = [];
    for (let i = 0; i < poly.length; i++) { const [a, b] = [poly[i], poly[(i + 1) % poly.length]]; if (a[1] === b[1] && x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0])) ys.push(a[1]); }
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
  };
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    if (a[1] === b[1]) { const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]), up = inside((lo + hi) / 2, a[1] - 40); sloped(up ? R(lo, a[1] - 80, hi, a[1]) : R(lo, a[1], hi, a[1] + 80), 0, 100, steel); }
    else { const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]), left = inside(a[0] - 25, (lo + hi) / 2); sloped(left ? R(a[0] - 50, lo, a[0], hi) : R(a[0], lo, a[0] + 50, hi), 0, 100, steel); }
  }
  const n = Math.max(1, Math.round((x1 - x0) / (c.frame?.rafter_step ?? 1000)));
  for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n, sp = spanAt(x); if (sp) sloped(R(x - 25, sp[0], x + 25, sp[1]), 0, 100, steel); }
  // gutter on the low edge (y0 side if that is lower)
  const low = slopeZ({ ...s, max: undefined }, y0) < slopeZ({ ...s, max: undefined }, y1) ? y0 : y1, zl = slopeZ({ ...s, max: undefined }, low);
  const gy0 = low === y0 ? y0 - (c.gutter ?? 120) : y1, gy1 = gy0 + (c.gutter ?? 120), gm = mat('metal:#8d8f91');
  if (c.gutter !== 0) { B.box(lay, gm, x0, gy0, zl - 30, x1, gy0 + 10, zl + 110); B.box(lay, gm, x0, gy1 - 10, zl - 30, x1, gy1, zl + 110); B.box(lay, gm, x0, gy0, zl - 40, x1, gy1, zl - 30); }
  for (const [cx, cy] of c.rain_chain ?? []) for (let z = 320; z < zl - 40; z += 110) B.box(lay, gm, cx - 30, cy - 30, z, cx + 30, cy + 30, z + 70);
  for (const [px, py] of c.frame?.posts ?? []) {
    B.box(lay, steel, px - 50, py - 50, 200, px + 50, py + 50, slopeZ(s, py));
    colliders.push({ kind: 'column', id: c.id + '_post', floor: 'FL1', rect: [px - 50, py - 50, px + 50, py + 50], z0: 200, z1: slopeZ(s, py) });
  }
}

// ---------------- openings ----------------
function buildOpening(B: Builder, o: Opening, sym: THREE.Group, swings: HouseBuild['doorSwings'], colliders: Collider[]) {
  if (o.operation === 'open') return;
  const fg = floorGroup(o.floor);
  const lay = `${o.floor}|openings`;
  const [x0, y0, x1, y1] = o.rect;
  const vert = y1 - y0 > x1 - x0;
  const L0 = vert ? y0 : x0, L1 = vert ? y1 : x1;
  const c = vert ? (x0 + x1) / 2 : (y0 + y1) / 2;
  const frameTxt = o.frame || '';
  const woodLeaf = /ไม้|HDF/.test(frameTxt);
  const steelLeaf = /เหล็ก/.test(frameTxt);
  const frameM = woodLeaf ? mat('wood:' + P.wood_oak.hex) : mat('metal:' + P.frame_bronze.hex);
  const glassM = mat(o.glass && /ฝ้าเรียบ/.test(o.glass) ? 'frosted' : o.glass && /ฝ้า/.test(o.glass) ? 'fluted' : 'glass');
  const z0 = o.sill, z1 = o.head;
  const seg = (a: number, b: number, off: number, w: number, za: number, zb: number, m: THREE.Material) => {
    if (vert) B.box(lay, m, c + off - w / 2, a, za, c + off + w / 2, b, zb); else B.box(lay, m, a, c + off - w / 2, za, b, c + off + w / 2, zb);
  };
  const fw = 50, depth = 80;
  // plastered reveal lining the wall thickness on both jambs and the head (and the sill of a window): the frame sat in a
  // bare cut, so light slipped between the wall end and the frame (light-leak scan), and the cut read as raw joints
  {
    const A0 = vert ? x0 : y0, A1 = vert ? x1 : y1, Rv = 12, fl = searchFloors(fg);
    const sideMat = (s: number) => {
      const p = vert ? [c + s * 300, (L0 + L1) / 2] : [(L0 + L1) / 2, c + s * 300];
      const r = roomAt(p[0], p[1], fl);
      return r && r.ceiling_height ? wallMatForRoom(r.id) : mat('paint:' + P.ext_wall.hex, { wall: true });
    };
    const halves: [number, number, THREE.Material][] = [[A0, c, sideMat(-1)], [c, A1, sideMat(1)]];
    const rv = (a: number, b: number, p: number, q: number, za: number, zb: number, m: THREE.Material) => {
      if (vert) B.box(lay, m, p, a, za, q, b, zb); else B.box(lay, m, a, p, za, b, q, zb);
    };
    // only where a wall really meets the opening: at a glass-to-glass corner or glass stacked on glass the lining showed
    // as white posts and beams in the glass (owner screenshot 2026-12-19)
    const solid = (la: number, lb: number, za: number, zb: number) => {
      const r: Rect = vert ? [A0 + 20, la, A1 - 20, lb] : [la, A0 + 20, lb, A1 - 20];
      return PIECES.some((w) => w.fg === fg && overlap(w.rect[0], w.rect[2], r[0], r[2]) > 5 && overlap(w.rect[1], w.rect[3], r[1], r[3]) > 5 && overlap(w.z0, w.z1, za, zb) > 5) ||
        H.columns.some((k) => floorGroup(k.floor) === fg && overlap(colBase(k), k.floor === 'FL1' ? 3900 : 7200, za, zb) > 5 && overlap(k.center[0] - k.size[0] / 2, k.center[0] + k.size[0] / 2, r[0], r[2]) > 5 && overlap(k.center[1] - k.size[1] / 2, k.center[1] + k.size[1] / 2, r[1], r[3]) > 5);
    };
    const jl = solid(L0 - 40, L0 - 2, z0, z1), jr = solid(L1 + 2, L1 + 40, z0, z1);
    const hd = solid(L0 + 20, L1 - 20, z1 + 2, z1 + 40), sl = solid(L0 + 20, L1 - 20, z0 - 40, z0 - 2);
    if (A1 - A0 > 60 && A1 - A0 < 450 && !/slide_partition/.test(o.operation)) for (const [p, q, m] of halves) {
      // jambs only over the height the wall or column beside them really has
      for (const [la, lb, on] of [[L0 - 40, L0 - 2, jl], [L1 + 2, L1 + 40, jr]] as [number, number, boolean][]) {
        if (!on) continue;
        let r0 = -1;
        for (let z = z0; z <= z1; z += 50) {
          const ok = z < z1 && solid(la, lb, z, Math.min(z1, z + 50));
          if (ok && r0 < 0) r0 = z;
          if (!ok && r0 >= 0) { rv(la < L0 ? L0 : L1 - Rv, la < L0 ? L0 + Rv : L1, p, q, r0, Math.min(z, z1), m); r0 = -1; }
        }
      }
      if (hd) rv(L0, L1, p, q, z1 - Rv, z1, m);
      if (sl && !/swing|slide|pocket|bifold/.test(o.operation)) rv(L0, L1, p, q, z0, z0 + Rv, m);
    }
  }
  // outer frame
  seg(L0, L0 + fw, 0, depth, z0, z1, frameM); seg(L1 - fw, L1, 0, depth, z0, z1, frameM);
  seg(L0, L1, 0, depth, z1 - fw, z1, frameM); if (z0 > (fg === 'FL1' ? 420 : 4020) || /awning|fixed$/.test(o.operation)) seg(L0, L1, 0, depth, z0, z0 + fw, frameM);
  const leafH = o.height_schedule && o.height_schedule < z1 - z0 - 50 ? o.height_schedule : z1 - z0;
  const transom = z1 - z0 - leafH > 60;
  if (transom) {
    seg(L0, L1, 0, depth, z0 + leafH, z0 + leafH + fw, frameM);
    if ((o as any).louvre) {
      // vertical aluminium louvre blades in the transom (site photo of D12)
      for (let s = L0 + fw + 25; s < L1 - fw - 20; s += 60) seg(s, s + 22, 0, 60, z0 + leafH + fw, z1 - fw, frameM);
      seg(L0 + fw, L1 - fw, -32, 6, z0 + leafH + fw, z1 - fw, mat('plain:#2b2925'));
    } else seg(L0 + fw, L1 - fw, 0, 8, z0 + leafH + fw, z1 - fw, /เกล็ด/.test(o.note || '') ? mat('wood:' + P.wood_oak.hex) : glassM);
  }
  const lz0 = z0, lz1 = z0 + leafH;
  const op = o.operation;
  const L = L1 - L0;
  const opaque = woodLeaf || steelLeaf;
  const leafM = woodLeaf ? mat('wood:' + P.wood_oak.hex) : steelLeaf ? mat('metal:#6d655a') : glassM;
  const pane = (a: number, b: number, off: number) => {
    seg(a, b, off, 40, lz1 - 40, lz1, frameM); seg(a, b, off, 40, lz0, lz0 + 40, frameM);
    seg(a, a + 40, off, 40, lz0, lz1, frameM); seg(b - 40, b, off, 40, lz0, lz1, frameM);
    seg(a + 40, b - 40, off, opaque ? 40 : 8, lz0 + 40, lz1 - 40, leafM);
  };
  if (/slide|pocket|partition/.test(op)) {
    const n = o.panels || 2;
    const pw = (L - 2 * fw) / n;
    for (let i = 0; i < n; i++) pane(L0 + fw + i * pw - (i ? 30 : 0), L0 + fw + (i + 1) * pw, (i % 2 ? 25 : -25));
  } else if (/bifold/.test(op)) {
    const n = 4, pw = (L - 2 * fw) / n;
    for (let i = 0; i < n; i++) pane(L0 + fw + i * pw, L0 + fw + (i + 1) * pw, 0);
  } else if (/swing/.test(op)) {
    const hinge = o.swing?.hinge;
    const leafW = op === 'swing+fixed' ? 1200 : L - 2 * fw;
    let a = L0 + fw, b = L0 + fw + leafW;
    if (hinge && Math.abs((vert ? hinge[1] : hinge[0]) - L1) < Math.abs((vert ? hinge[1] : hinge[0]) - L0)) { b = L1 - fw; a = b - leafW; }
    if (op === 'double_swing') { pane(L0 + fw, (L0 + L1) / 2, 0); pane((L0 + L1) / 2, L1 - fw, 0); }
    else pane(a, b, 0);
    if (op === 'swing+fixed') { // fixed glass beside the leaf
      if (a > L0 + fw + 10) seg(L0 + fw, a, 0, 8, lz0, lz1, glassM); else seg(b, L1 - fw, 0, 8, lz0, lz1, glassM);
    }
    // plan swing symbol
    const hingeAt = hinge ? (vert ? hinge[1] : hinge[0]) : a;
    const hingeEnd = Math.abs(hingeAt - a) < Math.abs(hingeAt - b) ? a : b;
    const freeEnd = hingeEnd === a ? b : a;
    const into = o.swing?.into ? roomById(o.swing.into) : undefined;
    let sign = 1;
    if (into) {
      const mid = (L0 + L1) / 2;
      const t = vert ? [c + 300, mid] : [mid, c + 300];
      sign = pointInPoly(t[0], t[1], into.polygon) ? 1 : -1;
    }
    const lvl = o.floor === 'FL1' ? 420 : 4020;
    const H2: XY = vert ? [c, hingeEnd] : [hingeEnd, c];
    const F: XY = vert ? [c, freeEnd] : [freeEnd, c];
    const R = Math.abs(freeEnd - hingeEnd);
    const O: XY = vert ? [c + sign * R, hingeEnd] : [hingeEnd, c + sign * R];
    const pts: THREE.Vector3[] = [];
    const a0 = Math.atan2(F[1] - H2[1], F[0] - H2[0]), a1 = Math.atan2(O[1] - H2[1], O[0] - H2[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let i = 0; i <= 24; i++) { const t = a0 + (da * i) / 24; pts.push(v3(H2[0] + Math.cos(t) * R, H2[1] + Math.sin(t) * R, lvl)); }
    pts.push(v3(H2[0], H2[1], lvl));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x1f6fd1, dashSize: 0.06, gapSize: 0.04 }));
    line.computeLineDistances(); line.userData.floor = o.floor; sym.add(line);
    swings.push({ opening: o, hinge: H2, leafEnd: F, openEnd: O, floor: fg });
  } else {
    // windows: fixed + awning panes, split ~ every 1.1 m
    const n = Math.max(1, Math.round(L / 1100));
    const pw = (L - 2 * fw) / n;
    for (let i = 0; i < n; i++) pane(L0 + fw + i * pw, L0 + fw + (i + 1) * pw, 0);
    for (const t of (o as any).transoms ?? []) seg(L0, L1, 0, depth, t - 25, t + 25, frameM);
    if (/awning/.test(op) && z1 - z0 > 1200) seg(L0, L1, 0, depth, z0 + (z1 - z0) * 0.55, z0 + (z1 - z0) * 0.55 + 40, frameM);
  }
  // glass that blocks walking: fixed panes and windows (doors are walkable)
  if (!/swing|slide|pocket|bifold|open/.test(op) || op === 'slide_partition') {
    colliders.push({ kind: 'glass', id: o.id, floor: fg, rect: o.rect, z0, z1 });
  }
}

// ---------------- built-ins ----------------
function frontSplit(B: Builder, lay: string, box: Rect, front: XY, z0: number, z1: number, doorW = 500) {
  const [x0, y0, x1, y1] = box;
  const gapM = mat('plain:#5a5248');
  const alongX = front[1] !== 0;
  const L0 = alongX ? x0 : y0, L1 = alongX ? x1 : y1;
  const n = Math.max(1, Math.round((L1 - L0) / doorW));
  const fpos = front[0] > 0 ? x1 : front[0] < 0 ? x0 : front[1] > 0 ? y1 : y0;
  for (let i = 1; i < n; i++) {
    const s = L0 + ((L1 - L0) * i) / n;
    if (alongX) B.box(lay, gapM, s - 2, fpos - 1, z0 + 10, s + 2, fpos + 1, z1 - 10);
    else B.box(lay, gapM, fpos - 1, s - 2, z0 + 10, fpos + 1, s + 2, z1 - 10);
  }
  // horizontal reveal near the top
  if (z1 - z0 > 1200) {
    const z = z0 + (z1 - z0) * 0.78;
    if (alongX) B.box(lay, gapM, x0 + 10, fpos - 1, z - 2, x1 - 10, fpos + 1, z + 2);
    else B.box(lay, gapM, fpos - 1, y0 + 10, z - 2, fpos + 1, y1 - 10, z + 2);
  }
}
function ledStrip(B: Builder, lay: string, box: Rect, front: XY, z: number) {
  const [x0, y0, x1, y1] = box; const m = mat('led');
  if (front[1] !== 0) { const y = front[1] > 0 ? y1 - 40 : y0 + 25; B.box(lay, m, x0 + 20, y, z - 8, x1 - 20, y + 15, z); }
  else { const x = front[0] > 0 ? x1 - 40 : x0 + 25; B.box(lay, m, x, y0 + 20, z - 8, x + 15, y1 - 20, z); }
}
function inset(box: Rect, front: XY, d: number): Rect {
  // shrink the box from the front by d
  const [x0, y0, x1, y1] = box;
  if (front[0] > 0) return [x0, y0, x1 - d, y1]; if (front[0] < 0) return [x0 + d, y0, x1, y1];
  if (front[1] > 0) return [x0, y0, x1, y1 - d]; return [x0, y0 + d, x1, y1];
}

function buildBuiltin(B: Builder, b: Builtin, room: Room) {
  const lay = `${room.floor}|builtins`;
  const lv = room.level;
  const [x0, y0, x1, y1] = b.box;
  const z0 = lv + b.z[0], z1 = lv + b.z[1];
  const front: XY = b.front ?? frontDir(b.box, room);
  const body = matForKey(b.colour_key, '#e9e2d6');
  const id = b.id;
  const isBed = /_bed$/.test(id);
  const isFluted = b.colour_key === 'fluted_glass_tinted';
  const rounded = (r: Rect, za: number, zb: number, m: THREE.Material) => {
    if (b.radius) B.add(lay, m, prismFromShape(roundedRectShape(r[0], r[1], r[2], r[3], b.radius), za, zb, 6));
    else B.box(lay, m, r[0], r[1], za, r[2], r[3], zb);
  };

  if (isBed) {
    const back = [-front[0], -front[1]] as XY;
    B.box(lay, mat('black'), x0 + 200, y0 + 200, lv, x1 - 200, y1 - 200, lv + 140);
    const plinthRect: Rect = [x0 + 200, y0 + 200, x1 - 200, y1 - 200];
    B.box(lay, mat('led'), plinthRect[0] - 5, plinthRect[1] - 5, lv + 2, plinthRect[2] + 5, plinthRect[3] + 5, lv + 12);
    B.box(lay, body, x0, y0, lv + 140, x1, y1, lv + 330);
    B.box(lay, mat('fabric:#efebe4'), x0 + 60, y0 + 60, lv + 330, x1 - 60, y1 - 60, lv + 540);
    // duvet (grey) on the foot 60 %
    const foot = (t: number): Rect => {
      if (back[0] > 0) return [x0 + 40, y0 + 40, x0 + (x1 - x0) * t, y1 - 40];
      if (back[0] < 0) return [x1 - (x1 - x0) * t, y0 + 40, x1 - 40, y1 - 40];
      if (back[1] > 0) return [x0 + 40, y0 + 40, x1 - 40, y0 + (y1 - y0) * t];
      return [x0 + 40, y1 - (y1 - y0) * t, x1 - 40, y1 - 40];
    };
    const d = foot(0.62); B.box(lay, mat('fabric:#bdb7ad'), d[0], d[1], lv + 540, d[2], d[3], lv + 570);
    // pillows
    const n = 2;
    for (let i = 0; i < n; i++) {
      const t0 = (i + 0.1) / n, t1 = (i + 0.9) / n;
      let r: Rect;
      if (back[0] !== 0) { const xa = back[0] > 0 ? x1 - 480 : x0 + 80; r = [xa, y0 + (y1 - y0) * t0, xa + 400, y0 + (y1 - y0) * t1]; }
      else { const ya = back[1] > 0 ? y1 - 480 : y0 + 80; r = [x0 + (x1 - x0) * t0, ya, x0 + (x1 - x0) * t1, ya + 400]; }
      B.box(lay, mat('fabric:#f5f3ef'), r[0], r[1], lv + 540, r[2], r[3], lv + 700);
    }
  } else if (/tv_wall/.test(id)) {
    rounded(b.box, z0, z1, body);
    frontSplit(B, lay, b.box, front, z0 + 600, z1, 600);
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const tvW = 1450, fx = front[0], fy = front[1];
    const fp = fx > 0 ? x1 : fx < 0 ? x0 : fy > 0 ? y1 : y0;
    if (fx !== 0) B.box(lay, mat('black'), fp, cy - tvW / 2, z0 + 900, fp + fx * 40, cy + tvW / 2, z0 + 1720);
    else B.box(lay, mat('black'), cx - tvW / 2, fp, z0 + 900, cx + tvW / 2, fp + fy * 40, z0 + 1720);
  } else if (/altar/.test(id)) {
    // concave curved wood wall made of slats + hidden LED
    const m = body;
    const N = 28, sag = 250;
    const alongX = front[1] !== 0;
    const L0 = alongX ? x0 : y0, L1 = alongX ? x1 : y1;
    const backPos = alongX ? (front[1] > 0 ? y0 : y1) : (front[0] > 0 ? x0 : x1);
    const sgn = alongX ? front[1] : front[0];
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N, s = L0 + (L1 - L0) * t, w = (L1 - L0) / N;
      const depth = 60 + sag * (1 - Math.pow(2 * t - 1, 2)) * 0 + sag * Math.pow(2 * t - 1, 2);
      const r: Rect = alongX ? [s - w / 2 + 3, Math.min(backPos, backPos + sgn * depth), s + w / 2 - 3, Math.max(backPos, backPos + sgn * depth)]
        : [Math.min(backPos, backPos + sgn * depth), s - w / 2 + 3, Math.max(backPos, backPos + sgn * depth), s + w / 2 - 3];
      B.box(lay, m, r[0], r[1], z0, r[2], r[3], z1);
    }
    ledStrip(B, lay, b.box, [-front[0], -front[1]], z1 - 20);
    const shelf = inset(b.box, front, 0);
    B.box(lay, body, shelf[0], shelf[1], z0 + 1150, shelf[2], shelf[3], z0 + 1190);
  } else if (/mirror/.test(id)) {
    B.box(lay, mat('mirror'), x0, y0, z0, x1, y1, z1);
  } else {
    // generic cabinet / counter / panel
    const hasTop = !!b.top;
    const topThk = b.top?.thk ?? 0;
    const bodyTop = z1 - topThk;
    const isLow = z1 - lv <= 1000 && z0 - lv < 200;
    const kick = isLow && z0 - lv < 50 && !/vanity/.test(id) ? 100 : 0;
    if (kick) B.box(lay, mat('black'), ...(inset(b.box, front, 60).slice(0, 2) as [number, number]), z0, ...(inset(b.box, front, 60).slice(2) as [number, number]), z0 + kick);
    const bodyM = isFluted ? mat('plain:#2b2824') : body;
    if (isFluted) {
      // dark frame carcass, shelves, fluted glass doors
      const inner = inset(b.box, front, 25);
      rounded(inner, z0, z1, mat('plain:#3a342d'));
      const fpos = front[0] > 0 ? x1 : front[0] < 0 ? x0 : front[1] > 0 ? y1 : y0;
      if (front[1] !== 0) B.box(lay, mat('fluted'), x0 + 15, fpos - front[1] * 22, z0 + 15, x1 - 15, fpos - front[1] * 4, z1 - 15);
      else B.box(lay, mat('fluted'), fpos - front[0] * 22, y0 + 15, z0 + 15, fpos - front[0] * 4, y1 - 15, z1 - 15);
      frontSplit(B, lay, b.box, front, z0, z1, 450);
    } else {
      rounded(b.box, z0 + kick, bodyTop, bodyM);
      if (!/headboard|panel/.test(id) && !/ผนัง|แผง/.test(b.name)) frontSplit(B, lay, b.box, front, z0 + kick, bodyTop, 500);
    }
    if (hasTop) {
      const tm = matForKey(b.top!.colour_key);
      const [a, c, bb, d] = b.box;
      const ov = 20; const t: Rect = [a - (front[0] < 0 ? ov : 0), c - (front[1] < 0 ? ov : 0), bb + (front[0] > 0 ? ov : 0), d + (front[1] > 0 ? ov : 0)];
      B.box(lay, tm, t[0], t[1], bodyTop, t[2], t[3], z1);
    }
    if (b.led) ledStrip(B, lay, b.box, front, z0 - lv > 1000 ? z0 + 8 : z0 + (z1 - z0) * 0.55);
    for (const a of b.appliances || []) {
      if (a.type === 'fridge' && a.box) B.box(lay, mat('black'), a.box[0], a.box[1], z0, a.box[2], a.box[3], z0 + 1850);
      else if (a.type === 'hob' && a.at) B.box(lay, mat('black'), a.at[0] - 260, a.at[1] - 300, z1, a.at[0] + 260, a.at[1] + 300, z1 + 8);
      else if (a.type === 'sink' && a.at) B.box(lay, mat('black'), a.at[0] - 220, a.at[1] - 380, z1 - 150, a.at[0] + 220, a.at[1] + 380, z1 + 2);
      else if (a.type === 'hood' && a.at && a.z) B.box(lay, mat('metal:#cfcac2'), a.at[0] - 250, a.at[1] - 400, lv + a.z[0], a.at[0] + 300, a.at[1] + 400, lv + a.z[1]);
    }
    if (b.mirror) {
      const fpos = front[0] > 0 ? x0 : front[0] < 0 ? x1 : front[1] > 0 ? y0 : y1;
      const r = b.mirror.d / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, zc = lv + b.mirror.z;
      const g = new THREE.CircleGeometry(r * M, 40);
      if (front[0] !== 0) g.rotateY(front[0] > 0 ? Math.PI / 2 : -Math.PI / 2); else if (front[1] < 0) g.rotateY(Math.PI);
      const px = front[0] !== 0 ? fpos + front[0] * 15 : cx, py = front[1] !== 0 ? fpos + front[1] * 15 : cy;
      g.translate(px * M, zc * M, py * M);
      B.add(lay, mat('mirror'), g.toNonIndexed());
    }
  }
  for (const p of b.parts || []) {
    const r = p.box ?? b.box;
    const pm = matForKey(p.colour_key ?? b.colour_key);
    if (!p.box && /ตู้บน|เคาน์เตอร์|ท็อป/.test(p.name)) {
      // part of the main body: only a coloured band on the front at that height
      const fr = front; const thin = 15;
      const fp = fr[0] > 0 ? r[2] : fr[0] < 0 ? r[0] : fr[1] > 0 ? r[3] : r[1];
      const band: Rect = fr[1] !== 0 ? [r[0], Math.min(fp, fp + fr[1] * thin), r[2], Math.max(fp, fp + fr[1] * thin)] : [Math.min(fp, fp + fr[0] * thin), r[1], Math.max(fp, fp + fr[0] * thin), r[3]];
      B.box(lay, /กระจก/.test(p.name) ? mat('clearglass') : pm, band[0], band[1], lv + p.z[0], band[2], band[3], lv + p.z[1]);
      continue;
    }
    B.box(lay, pm, r[0], r[1], lv + p.z[0], r[2], r[3], lv + p.z[1]);
    if (/ชั้นวางทีวี|คอนโซล/.test(p.name)) ledStrip(B, lay, r, front, lv + p.z[0] + 6);
  }
}

// ---------------- fixtures ----------------
function buildFixture(B: Builder, f: { id: string; type: string; at?: XY; box?: Rect; z?: number; zone?: Rect }, room: Room): Rect | null {
  const lay = `${room.floor}|builtins`;
  const lv = room.level;
  const white = mat('white');
  if (f.box) {
    const [x0, y0, x1, y1] = f.box;
    const g = f as any;
    if (f.type === 'wash_pit') {
      // floor-level wash basin built up in masonry: marble-clad curbs, tiled back walls, drain and a wall tap
      const marble = mat('stone:#ecebe8'), tile = mat('plain:#f4f3f0');
      for (const c of g.curbs ?? []) B.box(lay, marble, c[0], c[1], lv, c[2], c[3], lv + (g.curb_h ?? 250));
      for (const t of g.tiles ?? []) B.box(lay, tile, t[0], t[1], lv, t[2], t[3], lv + (g.tile_h ?? 1500));
      B.box(lay, mat('concrete:#b9b4ab'), x0, y0, lv, x1, y1, lv + 8);
      if (g.drain) B.box(lay, mat('metal:#8d8f91'), g.drain[0] - 75, g.drain[1] - 75, lv + 8, g.drain[0] + 75, g.drain[1] + 75, lv + 12);
      if (g.tap) { const [tx, ty, tz] = g.tap; B.box(lay, mat('metal:#c9cacc'), tx - 25, ty - 10, lv + tz - 25, tx + 25, ty + 110, lv + tz + 25); B.box(lay, mat('metal:#c9cacc'), tx - 15, ty + 90, lv + tz - 90, tx + 15, ty + 120, lv + tz); }
      return f.box;
    }
    if (f.type === 'drying_rail') {
      // wall-mounted stainless drying rack: brackets off the wall, round bars along its length
      const st = mat('metal:#c9cacc'), z = lv + (f.z ?? 1900), alongX = x1 - x0 >= y1 - y0, n = g.bars ?? 4;
      const L0 = alongX ? x0 : y0, L1 = alongX ? x1 : y1, D0 = alongX ? y0 : x0, D1 = alongX ? y1 : x1;
      const nb = Math.max(2, Math.round((L1 - L0) / 1200) + 1);
      for (let i = 0; i < nb; i++) { const a = L0 + ((L1 - L0 - 30) * i) / (nb - 1); if (alongX) B.box(lay, st, a, D0, z - 40, a + 30, D1, z); else B.box(lay, st, D0, a, z - 40, D1, a + 30, z); }
      for (let k = 0; k < n; k++) { const d = D0 + 80 + ((D1 - D0 - 120) * k) / Math.max(1, n - 1); if (alongX) B.box(lay, st, L0, d - 12, z, L1, d + 12, z + 24); else B.box(lay, st, d - 12, L0, z, d + 12, L1, z + 24); }
      return null;
    }
    if (f.type === 'bathtub') {
      B.add(lay, white, prismFromShape(roundedRectShape(x0, y0, x1, y1, 380), lv, lv + 560, 10));
      B.add(lay, mat('plain:#cfe0e3'), prismFromShape(roundedRectShape(x0 + 70, y0 + 70, x1 - 70, y1 - 70, 320), lv + 545, lv + 562, 10));
    } else {
      B.box(lay, mat('stone:' + P.black_stone.hex), x0, y0, lv + 780, x1, y1, lv + 850);
      B.box(lay, matForKey('bath_vanity_wood'), x0 + 20, y0 + 20, lv + 450, x1 - 20, y1 - 20, lv + 780);
      B.cyl(lay, white, (x0 + x1) / 2, (y0 + y1) / 2, lv + 850, lv + 990, 190, 24, 210);
    }
    return f.box;
  }
  if (!f.at) return null;
  const [x, y] = f.at;
  const fr = frontDir([x - 200, y - 200, x + 200, y + 200], room);
  if (f.type === 'wc') {
    const back: XY = [x - fr[0] * 250, y - fr[1] * 250];
    const tankC: XY = [back[0] + fr[0] * 90, back[1] + fr[1] * 90];
    B.bar(lay, white, [tankC[0] - fr[0] * 90, tankC[1] - fr[1] * 90], [tankC[0] + fr[0] * 90, tankC[1] + fr[1] * 90], 400, lv, lv + 780);
    const bowl: XY = [x + fr[0] * 80, y + fr[1] * 80];
    B.cyl(lay, white, bowl[0], bowl[1], lv, lv + 400, 190, 24, 210);
    return [x - 250, y - 330, x + 250, y + 330];
  }
  if (f.type === 'basin') { B.cyl(lay, white, x, y, lv + 850, lv + 990, 180, 24, 200); return null; }
  if (f.type === 'shower') {
    const z = lv + (f.z ?? 2200);
    B.cyl(lay, mat('black'), x, y, z, z + 15, 130, 24);
    B.cyl(lay, mat('black'), x, y, z + 15, z + 300, 12, 8);
    if (f.zone) { const [a, b2, c2, d] = f.zone; B.box(lay, mat('plain:#2b2926'), (a + c2) / 2 - 60, (b2 + d) / 2 - 60, lv + 1, (a + c2) / 2 + 60, (b2 + d) / 2 + 60, lv + 4); }
    return null;
  }
  return null;
}

// ---------------- curtains & blinds ----------------
function buildDressing(B: Builder, d: { id: string; opening: string; type: string; layers?: string[]; colour_key: string }) {
  const o = H.openings.find((q) => q.id === d.opening); if (!o) return;
  const [x0, y0, x1, y1] = o.rect;
  const vert = y1 - y0 > x1 - x0;
  const c = vert ? (x0 + x1) / 2 : (y0 + y1) / 2;
  const L0 = vert ? y0 : x0, L1 = vert ? y1 : x1, mid = (L0 + L1) / 2;
  const fl = searchFloors(o.floor);
  // room side = side with an interior room (has a ceiling)
  let sign = 1, room: Room | undefined;
  for (const s of [1, -1]) {
    const p: XY = vert ? [c + s * 400, mid] : [mid, c + s * 400];
    const r = roomAt(p[0], p[1], fl);
    if (r && r.ceiling_height) { sign = s; room = r; break; }
  }
  if (!room) return;
  const lay = `${room.floor}|dressings`;
  const off = c + sign * (d.type === 'blind' ? 90 : 170);
  if (d.type === 'roller') { // site photo 5: pale fabric roller blind in a slim cassette, a third drawn
    const p0: XY = vert ? [c + sign * 70, L0 + 20] : [L0 + 20, c + sign * 70], p1: XY = vert ? [c + sign * 70, L1 - 20] : [L1 - 20, c + sign * 70];
    B.bar(lay, mat('satin:#bdb8b0'), p0, p1, 70, o.head - 80, o.head);
    B.bar(lay, mat('fabric:#d9d6d0'), p0, p1, 4, o.head - 80 - (o.head - o.sill) * 0.3, o.head - 80);
    return;
  }
  if (d.type === 'blind') {
    const m = mat('wood:' + colourOf(d.colour_key));
    for (let z = o.sill + 40; z < o.head - 20; z += 55) {
      const p0: XY = vert ? [off, L0 + 40] : [L0 + 40, off], p1: XY = vert ? [off, L1 - 40] : [L1 - 40, off];
      B.bar(lay, m, p0, p1, 45, z, z + 4);
    }
    return;
  }
  const top = room.level + (room.ceiling_height ?? 2800) - 30, bot = room.level + 15;
  const ext = 200;
  const wav = (a: number, b: number, offset: number, m: THREE.Material, amp: number) => {
    const n = Math.max(4, Math.round((b - a) / 30));
    const pos: number[] = [], nor: number[] = [];
    for (let i = 0; i < n; i++) {
      const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
      const w0 = amp * Math.sin((s0 / 120) * Math.PI), w1 = amp * Math.sin((s1 / 120) * Math.PI);
      const P0 = vert ? v3(offset + w0, s0, bot) : v3(s0, offset + w0, bot);
      const P1 = vert ? v3(offset + w1, s1, bot) : v3(s1, offset + w1, bot);
      const Q0 = P0.clone(); Q0.y = top * M; const Q1 = P1.clone(); Q1.y = top * M;
      for (const v of [P0, P1, Q1, P0, Q1, Q0]) pos.push(v.x, v.y, v.z);
      const nx = vert ? 1 : 0, nz = vert ? 0 : 1;
      for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    B.add(lay, m, g);
  };
  if (d.layers?.includes('sheer')) wav(L0 - ext, L1 + ext, off, mat('curtain:#EEE9E1'), 30);
  if (d.layers?.includes('drape')) {
    const w = Math.min(600, (L1 - L0) * 0.18);
    const dm = mat('drape:#B9AC98');
    wav(L0 - ext, L0 - ext + w, off + sign * 80, dm, 45);
    wav(L1 + ext - w, L1 + ext, off + sign * 80, dm, 45);
  }
  // track
  const p0: XY = vert ? [off, L0 - ext] : [L0 - ext, off], p1: XY = vert ? [off, L1 + ext] : [L1 + ext, off];
  B.bar(lay, mat('metal:#cfcac2'), p0, p1, 30, top - 10, top + 20);
}

// FL2 columns with nothing below them stand on a beam at +4.00; beside the mezzanine (+3.28) that left an open slot
// under the column that let the sun onto the mezzanine floor (owner screenshot 2026-12-19): carry them down to the slab
function colBase(c: { floor: string; center: number[]; size: number[]; base: number }): number {
  if (c.floor !== 'FL2') return c.base;
  const [x, y] = c.center, [w, d] = c.size, g = 300;
  let b = c.base;
  for (const r of H.rooms) {
    if (r.floor !== 'MEZZ') continue;
    const P = (r as any).polygon as number[][]; if (!P) continue;
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    if (Math.min(...xs) < x + w / 2 + g && Math.max(...xs) > x - w / 2 - g && Math.min(...ys) < y + d / 2 + g && Math.max(...ys) > y - d / 2 - g) b = Math.min(b, r.level - 200);
  }
  return b;
}

let PIECES: { fg: string; rect: Rect; z0: number; z1: number }[] = []; // the wall pieces of the current build, for openings
const BEAMSEGS: { fg: string; r: Rect; z0: number; z1: number }[] = []; // beam pieces as built, for the plaster skin
function glassCorner(c: { floor: string; center: number[]; size: number[] }): boolean {
  const [x, y] = c.center, [w, d] = c.size, r = [x - w / 2 - 60, y - d / 2 - 60, x + w / 2 + 60, y + d / 2 + 60];
  return H.openings.filter((o) => floorGroup(o.floor) === floorGroup(c.floor) && o.head - o.sill > 2500 &&
    o.rect[0] < r[2] && o.rect[2] > r[0] && o.rect[1] < r[3] && o.rect[3] > r[1]).length >= 2;
}
