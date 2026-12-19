// Built-in units transcribed from the dimensioned drawings (input/builtin-drawings, docs/builtins/*.md).
// Each element is a box in wall-local coordinates (u along wall, z up, d into room); see BuiltinUnit in types.ts.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BuiltinUnit, UnitElement, Rect, Room } from '../types';
import { Builder, M } from '../geom';
import { mat } from '../materials';
import { H } from '../data';

export interface UnitPart {
  id: string; unit: string; name: string; type: string; floor: string; rect: Rect; z0: number; z1: number;
  /** extent of the geometry actually emitted for this element, in wall-local mm (u, z, d) — used by the drawing check */
  geo?: B3;
}

const GAP = 1.5; // half of the 3 mm door/drawer gap
const GROOVE = 18; // handle groove height
export type B3 = [number, number, number, number, number, number]; // u0,u1,z0,z1,d0,d1

export function finishMat(f: string | undefined): THREE.Material {
  const P = H.materials.palette;
  switch (f) {
    case 'dark_wood': return mat('laminate:' + P.laminate_dark.hex);
    case 'light_wood': return mat('wood:' + P.light_wood.hex);
    case 'white': return mat('satin:' + P.door_white.hex);
    case 'cream': return mat('satin:' + P.backsplash_cream.hex);
    case 'stone_grey': return mat('veinstone:' + P.stone_panel.hex);
    case 'stone_white': return mat('stone:#e9e6e0');
    case 'stone_dark': return mat('stone:#3d3c3f'); // kitchen tops, final renders: charcoal quartz
    case 'stone_sand': return mat('stone:#8d8782'); // altar side panels, final renders: grey sandstone texture
    case 'glass_smoke': return mat('fluted:#4a4039'); // final renders: smoked fluted glass in bronze frames (kitchen display, wardrobes 02, 09, 14)
    case 'charcoal': return mat('satin:#3e3f46');
    case 'bronze': return mat('metal:#4b433c');
    case 'black': return mat('black');
    case 'glass_clear': return mat('clearglass');
    case 'glass_fluted': return mat('fluted');
    case 'mirror': return mat('mirror');
    case 'metal': return mat('metal:#b9bbbd');
    case 'fabric': return mat('fabric:#cfc6b8');
    case 'teak_wood': return mat('wood:#9b5d38'); // site photo 5: master bed headboard band
    case 'led': return mat('led');
    default: return mat('laminate:' + P.laminate_dark.hex);
  }
}

/** Subtract box c from box a (all in local coords); returns up to 6 boxes covering a \ c. */
function sub(a: B3, c: B3): B3[] {
  const [u0, u1, z0, z1, d0, d1] = a;
  const cu0 = Math.max(u0, c[0]), cu1 = Math.min(u1, c[1]), cz0 = Math.max(z0, c[2]), cz1 = Math.min(z1, c[3]), cd0 = Math.max(d0, c[4]), cd1 = Math.min(d1, c[5]);
  if (cu1 - cu0 < 0.5 || cz1 - cz0 < 0.5 || cd1 - cd0 < 0.5) return [a];
  const out: B3[] = [];
  if (cu0 > u0) out.push([u0, cu0, z0, z1, d0, d1]);
  if (cu1 < u1) out.push([cu1, u1, z0, z1, d0, d1]);
  if (cz0 > z0) out.push([cu0, cu1, z0, cz0, d0, d1]);
  if (cz1 < z1) out.push([cu0, cu1, cz1, z1, d0, d1]);
  if (cd0 > d0) out.push([cu0, cu1, cz0, cz1, d0, cd0]);
  if (cd1 < d1) out.push([cu0, cu1, cz0, cz1, cd1, d1]);
  return out;
}

export function buildUnit(B: Builder, u: BuiltinUnit, room: Room, parts: UnitPart[], colliders: { kind: string; id: string; floor: string; rect: Rect; z0: number; z1: number }[], floorGroup: (f: string) => string) {
  const lay = `${room.floor}|builtins`;
  const [ox, oy] = u.anchor.origin, [rx, ry] = u.anchor.right, nx = -ry, ny = rx;
  const lv = room.level + (u.z0 ?? 0);
  // local (u, z, d) in mm -> three.js world (m)
  const mx = new THREE.Matrix4().set(
    rx * M, 0, nx * M, ox * M,
    0, M, 0, lv * M,
    ry * M, 0, ny * M, oy * M,
    0, 0, 0, 1);
  const plan = (uu: number, dd: number): [number, number] => [ox + uu * rx + dd * nx, oy + uu * ry + dd * ny];
  const rectOf = (b: B3): Rect => { const p = plan(b[0], b[4]), q = plan(b[1], b[5]); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
  let cur: UnitPart | null = null;
  const grow = (b: B3) => {
    if (!cur) return; const g = cur.geo;
    cur.geo = g ? [Math.min(g[0], b[0]), Math.max(g[1], b[1]), Math.min(g[2], b[2]), Math.max(g[3], b[3]), Math.min(g[4], b[4]), Math.max(g[5], b[5])] : [...b];
  };
  let round = 0; // mm: edge radius for fronts and tops (phase C), so edges catch the light
  const box = (m: THREE.Material, b: B3, measure = true) => {
    const [u0, u1, z0, z1, d0, d1] = b; if (u1 - u0 < 0.5 || z1 - z0 < 0.5 || d1 - d0 < 0.5) return;
    if (measure) grow(b);
    const r = measure && m !== black ? Math.min(round, (u1 - u0) / 2 - 0.1, (z1 - z0) / 2 - 0.1, (d1 - d0) / 2 - 0.1) : 0;
    const g = (r > 0.3 ? new RoundedBoxGeometry(u1 - u0, z1 - z0, d1 - d0, 2, r) : new THREE.BoxGeometry(u1 - u0, z1 - z0, d1 - d0)).toNonIndexed();
    g.translate((u0 + u1) / 2, (z0 + z1) / 2, (d0 + d1) / 2); g.applyMatrix4(mx); g.deleteAttribute('uv');
    B.add(lay, m, g);
  };
  /** Prism with its outline rounded in the u-z plane (elevation), extruded along d. */
  const roundedUZ = (m: THREE.Material, b: B3, r: number, corners: string) => {
    const [u0, u1, z0, z1, d0, d1] = b; r = Math.min(r, (u1 - u0) / 2, (z1 - z0) / 2); grow(b);
    const has = (k: string) => corners === 'all' || corners.split(',').includes(k);
    const s = new THREE.Shape();
    const tl = has('tl') ? r : 0, tr = has('tr') ? r : 0, br = has('br') ? r : 0, bl = has('bl') ? r : 0;
    s.moveTo(u0 + bl, z0); s.lineTo(u1 - br, z0); if (br) s.quadraticCurveTo(u1, z0, u1, z0 + br);
    s.lineTo(u1, z1 - tr); if (tr) s.quadraticCurveTo(u1, z1, u1 - tr, z1);
    s.lineTo(u0 + tl, z1); if (tl) s.quadraticCurveTo(u0, z1, u0, z1 - tl);
    s.lineTo(u0, z0 + bl); if (bl) s.quadraticCurveTo(u0, z0, u0 + bl, z0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d1 - d0, bevelEnabled: false, curveSegments: 10 }).toNonIndexed();
    g.translate(0, 0, d0); g.applyMatrix4(mx); g.deleteAttribute('uv');
    B.add(lay, m, g);
  };
  /** Shape in plan (x = u, y = -d) extruded over the element height. */
  const planPrism = (m: THREE.Material, z0: number, z1: number, s: THREE.Shape) => {
    const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 12 }).toNonIndexed();
    // shape (u, -d, h) -> local (u, z0 + h, d)
    const toLocal = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, z0, 0, -1, 0, 0, 0, 0, 0, 1);
    g.applyMatrix4(toLocal); g.applyMatrix4(mx); g.deleteAttribute('uv');
    B.add(lay, m, g);
  };
  /** Rounded in plan (u-d): front corners (fl, fr) rounded; ru along u, rd along d (elliptical when they differ). */
  const roundedUD = (m: THREE.Material, b: B3, r: number, corners: string, rdIn?: number) => {
    const [u0, u1, z0, z1, d0, d1] = b; grow(b);
    const ru = Math.min(r, u1 - u0), rd = Math.min(rdIn ?? r, d1 - d0);
    const has = (k: string) => corners === 'all' || corners.split(',').includes(k);
    const fl = has('fl'), fr = has('fr');
    const s = new THREE.Shape();
    s.moveTo(u0, -d0); s.lineTo(u1, -d0); s.lineTo(u1, -(d1 - (fr ? rd : 0))); if (fr) s.quadraticCurveTo(u1, -d1, u1 - ru, -d1);
    s.lineTo(u0 + (fl ? ru : 0), -d1); if (fl) s.quadraticCurveTo(u0, -d1, u0, -(d1 - rd)); s.lineTo(u0, -d0);
    planPrism(m, z0, z1, s);
  };
  /** Concave fillet in plan: the box minus a quarter ellipse centred on corner c (fl = u0/d1, fr = u1/d1, bl = u0/d0, br = u1/d0). */
  const filletUD = (m: THREE.Material, b: B3, c: string) => {
    const [u0, u1, z0, z1, d0, d1] = b; grow(b);
    const cu = c.includes('l') ? u0 : u1, cd = c.includes('f') ? d1 : d0, ou = cu === u0 ? u1 : u0, od = cd === d0 ? d1 : d0;
    const s = new THREE.Shape();
    s.moveTo(cu, -od); s.lineTo(ou, -od); s.lineTo(ou, -cd); s.quadraticCurveTo(ou, -od, cu, -od);
    planPrism(m, z0, z1, s);
  };
  /** Concave cove in section (d-z): the box minus a quarter ellipse centred on the front-bottom edge, run along u. */
  const coveDZ = (m: THREE.Material, b: B3) => {
    const [u0, u1, z0, z1, d0, d1] = b; grow(b);
    const s = new THREE.Shape(); // x = d, y = z
    s.moveTo(d0, z0); s.lineTo(d0, z1); s.lineTo(d1, z1); s.quadraticCurveTo(d0, z1, d0, z0);
    const g = new THREE.ExtrudeGeometry(s, { depth: u1 - u0, bevelEnabled: false, curveSegments: 12 }).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, u0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)); g.applyMatrix4(mx); g.deleteAttribute('uv');
    B.add(lay, m, g);
  };
  const el3 = (e: UnitElement): B3 => [e.u[0], e.u[1], e.z[0], e.z[1], e.d[0], e.d[1]];
  const E = u.elements;
  const niches = E.filter((e) => e.type === 'open_niche').map(el3);
  const sinks = E.filter((e) => e.type === 'sink').map(el3);
  // ends rounded in plan: carcasses are cut back to them, worktops and caps that share the end take the same round
  const planCurves = E.filter((e) => e.type === 'curved' && e.round?.startsWith('plan:'));
  const sharedRound = (e: UnitElement) => planCurves.find((c) => {
    const k = c.round!.slice(5);
    return c.z[0] < e.z[1] && c.z[1] > e.z[0] && c.u[0] >= e.u[0] && c.u[1] <= e.u[1] && Math.abs(c.d[1] - e.d[1]) <= 15 && c.d[0] <= e.d[0] + 1
      && (k.includes('l') ? c.u[0] === e.u[0] : c.u[1] === e.u[1]);
  });
  // worktops sit in the carcass volume: carve them out so the top face never z-fights with the carcass top
  const tops = E.filter((e) => e.type === 'top').map(el3);
  // fronts and panels set into a carcass: carve them out so their faces do not z-fight with the carcass front
  const inset = E.filter((e) => ['door', 'drawer', 'glass_door', 'appliance', 'panel', 'mirror'].includes(e.type)).map(el3);
  const black = mat('black');
  // clear glass doors show the cabinet inside: hollow the carcass behind them (18 mm sides, top, bottom and back stay)
  const clear = E.filter((e) => e.type === 'glass_door' && e.finish === 'glass_clear').map(el3);
  const inClear = (b: B3) => clear.some((c) => b[0] >= c[0] - 20 && b[1] <= c[1] + 20 && b[2] >= c[2] && b[3] <= c[3]);

  for (const e of E) {
    const b = el3(e); const m = finishMat(e.finish);
    const z0w = lv + e.z[0], z1w = lv + e.z[1];
    cur = { id: e.id, unit: u.id, name: e.name, type: e.type, floor: room.floor, rect: rectOf(b), z0: z0w, z1: z1w };
    parts.push(cur);
    switch (e.type) {
      case 'shelf': if (inClear(b)) { box(m, b); box(mat('led'), [b[0] + 10, b[1] - 10, b[2] - 4, b[2], b[5] - 45, b[5] - 30], false); break; }
      // eslint-disable-next-line no-fallthrough
      case 'carcass': case 'panel': case 'top': case 'toe_kick': case 'bed_platform': case 'headboard': {
        let pieces: B3[] = [b];
        if (e.type === 'carcass') for (const n of [...niches, ...inset, ...tops]) pieces = pieces.flatMap((p) => sub(p, n));
        if (e.type === 'carcass') for (const c of clear) pieces = pieces.flatMap((p) => sub(p, [c[0] + 15, c[1] - 15, c[2] + 15, c[3] - 15, e.d[0] + 18, c[5] + 1]));
        // a frame panel is opened by smaller fronts inside it, or by a recessed panel directly behind it (e.g. the TV niche)
        if (e.type === 'panel') for (const o of E) {
          if (o === e || !['door', 'drawer', 'glass_door', 'appliance', 'panel', 'mirror'].includes(o.type)) continue;
          const inside = o.u[0] >= e.u[0] && o.u[1] <= e.u[1] && o.z[0] >= e.z[0] && o.z[1] <= e.z[1] && (o.u[1] - o.u[0]) * (o.z[1] - o.z[0]) < (e.u[1] - e.u[0]) * (e.z[1] - e.z[0]);
          const touch = (o.d[0] < e.d[1] && o.d[1] > e.d[0]) || o.d[1] === e.d[0];
          if (inside && touch) pieces = pieces.flatMap((p) => sub(p, [o.u[0], o.u[1], o.z[0], o.z[1], e.d[0] - 1, e.d[1] + 1]));
        }
        if (e.type === 'top') for (const s of sinks) pieces = pieces.flatMap((p) => sub(p, [s[0], s[1], -1e5, 1e5, s[4], s[5]]));
        if (e.type === 'carcass') for (const c of planCurves) pieces = pieces.flatMap((p) => sub(p, el3(c)));
        const shared = ['top', 'panel', 'carcass'].includes(e.type) && !e.radius ? sharedRound(e) : undefined;
        if (shared && pieces.length === 1 && e.type !== 'carcass') roundedUD(m, b, shared.radius ?? 100, shared.round!.slice(5), shared.radius_d);
        else if (e.radius && pieces.length === 1 && e.round?.startsWith('plan:')) roundedUD(m, b, e.radius, e.round.slice(5), e.radius_d);
        else if (e.radius && pieces.length === 1) roundedUZ(m, b, e.radius, e.round ?? 'all');
        else { round = e.type === 'top' ? 3 : e.type === 'headboard' && e.finish === 'fabric' ? 15 : 0; for (const p of pieces) box(m, p); round = 0; }
        if (['carcass', 'bed_platform'].includes(e.type) && e.z[0] < 1500)
          colliders.push({ kind: 'builtin', id: `${u.id}:${e.id}`, floor: floorGroup(room.floor), rect: rectOf(b), z0: z0w, z1: z1w });
        break;
      }
      case 'curved': {
        if (e.round?.startsWith('plan:')) roundedUD(m, b, e.radius ?? 100, e.round.slice(5), e.radius_d);
        else if (e.round?.startsWith('fillet:')) filletUD(m, b, e.round.slice(7));
        else if (e.round === 'cove') coveDZ(m, b);
        else roundedUZ(m, b, e.radius ?? 100, e.round ?? 'all');
        if (e.z[0] < 1500) colliders.push({ kind: 'builtin', id: `${u.id}:${e.id}`, floor: floorGroup(room.floor), rect: rectOf(b), z0: z0w, z1: z1w });
        break;
      }
      case 'open_niche': {
        // back panel of the niche in the niche finish (e.g. white back in the altar), carcass is already carved
        grow(b);
        if (e.finish) box(m, [b[0], b[1], b[2], b[3], b[4], b[4] + 2]); // dark wood niches too: final renders show wood backs in kitchen cubbies and the altar
        break;
      }
      case 'glass_door': if (e.finish === 'glass_clear') {
        // light-wood frame (40 mm) around a clear pane, bar handle at the meeting edge
        const [u0, u1, z0, z1, d0, d1] = b, F = 40, fm = finishMat('light_wood');
        const g: B3 = [u0 + GAP, u1 - GAP, z0 + GAP, z1 - GAP, d0, d1];
        round = 2;
        box(fm, [g[0], g[0] + F, g[2], g[3], d0, d1]); box(fm, [g[1] - F, g[1], g[2], g[3], d0, d1]);
        box(fm, [g[0] + F, g[1] - F, g[2], g[2] + F, d0, d1]); box(fm, [g[0] + F, g[1] - F, g[3] - F, g[3], d0, d1]);
        round = 0;
        box(mat('clearglass'), [g[0] + F, g[1] - F, g[2] + F, g[3] - F, d0 + 6, d0 + 12]);
        if ((e.handle ?? 'none') === 'bar_vertical') {
          const cu = e.handle_side === 'left' ? g[0] + 20 : g[1] - 20, zc = (g[2] + g[3]) / 2 - 150;
          box(black, [cu - 6, cu + 6, zc - 150, zc + 150, d1, d1 + 20]);
        }
        break;
      } // fluted glass falls through to the door code
      // eslint-disable-next-line no-fallthrough
      case 'door': case 'drawer': {
        round = e.type === 'glass_door' ? 0 : 2;
        const [u0, u1, z0, z1, d0, d1] = b;
        const dm = e.type === 'glass_door' ? finishMat(e.finish ?? 'glass_fluted') : m;
        // fluted glass is one thin pane at the door face: a full-thickness transparent box showed two striped layers
        const g: B3 = [u0 + GAP, u1 - GAP, z0 + GAP, z1 - GAP, e.type === 'glass_door' ? d1 - 4 : d0, d1];
        if (e.type !== 'glass_door') box(black, [u0, u1, z0, z1, d0 - 2, d0], false); // dark reveal seen through the 3 mm gaps
        if (e.type === 'glass_door' && e.frame !== 'none') {
          // final renders: fluted doors sit in a 30 mm frame (bronze in the wardrobes and kitchen, light wood / white where drawn)
          const fm = finishMat(e.frame ?? 'bronze'), F = 30;
          round = 1;
          box(fm, [g[0], g[0] + F, g[2], g[3], d1 - 20, d1]); box(fm, [g[1] - F, g[1], g[2], g[3], d1 - 20, d1]);
          box(fm, [g[0] + F, g[1] - F, g[2], g[2] + F, d1 - 20, d1]); box(fm, [g[0] + F, g[1] - F, g[3] - F, g[3], d1 - 20, d1]);
          round = 0;
          g[0] += F; g[1] -= F; g[2] += F; g[3] -= F; g[4] = d1 - 14; g[5] = d1 - 10;
        }
        const h = e.handle ?? 'none';
        if (h === 'groove_top' || h === 'j_pull') {
          box(dm, [g[0], g[1], g[2], g[3] - GROOVE, d0, d1]);
          box(black, [g[0], g[1], g[3] - GROOVE, g[3], d0, d1 - 12]);
        } else if (h === 'groove_bottom') {
          box(dm, [g[0], g[1], g[2] + GROOVE, g[3], d0, d1]);
          box(black, [g[0], g[1], g[2], g[2] + GROOVE, d0, d1 - 12]);
        } else if (h === 'groove_side') {
          // handle_len: a finger pull only that long from the bottom of the door (final renders 03, 07), else full height
          const right = (e.handle_side ?? 'right') === 'right';
          const gu0 = right ? g[1] - GROOVE : g[0], gu1 = right ? g[1] : g[0] + GROOVE;
          const gz1 = e.handle_len ? Math.min(g[3], g[2] + e.handle_len) : g[3];
          box(dm, right ? [g[0], g[1] - GROOVE, g[2], g[3], d0, d1] : [g[0] + GROOVE, g[1], g[2], g[3], d0, d1]);
          if (gz1 < g[3]) box(dm, [gu0, gu1, gz1, g[3], d0, d1]);
          box(black, [gu0, gu1, g[2], gz1, d0, d1 - 12]);
        } else {
          box(dm, g);
          const metal = e.handle_finish === 'black' ? black : mat('metal:#8d8e8f');
          const cu = e.handle_side === 'left' ? g[0] + 40 : g[1] - 40;
          if (h === 'bar_vertical') { const zc = Math.min(g[3] - 150, g[2] + (g[3] - g[2]) / 2 + 150); box(metal, [cu - 6, cu + 6, zc - 150, zc + 150, d1, d1 + 25]); }
          if (h === 'bar_horizontal') { const uc = (g[0] + g[1]) / 2, zc = g[3] - 50; box(metal, [uc - 100, uc + 100, zc - 6, zc + 6, d1, d1 + 25]); }
        }
        round = 0;
        break;
      }
      case 'led': box(mat('led'), b); break;
      case 'rod': { const zc = (b[2] + b[3]) / 2, dc = (b[4] + b[5]) / 2; box(mat('metal:#b9bbbd'), [b[0], b[1], zc - 12, zc + 12, dc - 12, dc + 12]); break; }
      case 'pants_rack': { const metal = mat('metal:#b9bbbd'); for (let k = 0; k < 6; k++) { const dd = b[4] + ((b[5] - b[4]) * (k + 0.5)) / 6; box(metal, [b[0], b[1], b[3] - Math.max(12, b[3] - b[2]), b[3], dd - 5, dd + 5]); } break; }
      case 'mirror': box(mat('mirror'), b); break;
      case 'appliance': box(e.finish ? m : mat('metal:#9a9c9e'), b); break;
      case 'sink': {
        const metal = e.finish === 'black' ? mat('stone:#2a2a2c') : mat('metal:#c4c6c8'); const [u0, u1, z0, z1, d0, d1] = b; const t = 2;
        box(metal, [u0, u1, z0, z0 + t, d0, d1]); box(metal, [u0, u0 + t, z0, z1, d0, d1]); box(metal, [u1 - t, u1, z0, z1, d0, d1]);
        box(metal, [u0, u1, z0, z1, d0, d0 + t]); box(metal, [u0, u1, z0, z1, d1 - t, d1]);
        break;
      }
      case 'dish_rack': {
        // stainless wire dish rack across an open niche: frame, cross wires, drip tray
        const st = mat('metal:#c9cbcd'), [u0, u1, z0, z1, d0, d1] = b;
        box(st, [u0, u1, z0, z0 + 15, d0, d1]);
        for (let u = u0 + 20; u < u1 - 10; u += 35) box(st, [u - 2.5, u + 2.5, z0 + 15, z0 + 160, d1 - 6, d1 - 1]);
        for (let u = u0 + 20; u < u1 - 10; u += 35) box(st, [u - 2.5, u + 2.5, z0 + 15, z0 + 120, d0 + 1, d0 + 6]);
        for (let dd = d0 + 30; dd < d1 - 20; dd += 30) box(st, [u0, u1, z0 + 15, z0 + 20, dd - 2, dd + 2]);
        for (const zz of [z0 + 160, z1 - 15]) box(st, [u0, u1, zz - 5, zz, d1 - 8, d1]);
        box(st, [u0, u0 + 10, z0, z1, d0, d1]); box(st, [u1 - 10, u1, z0, z1, d0, d1]);
        const z2 = z0 + Math.round((z1 - z0) * 0.6);
        for (let u = u0 + 25; u < u1 - 10; u += 50) box(st, [u - 2.5, u + 2.5, z2, z2 + 5, d0, d1]);
        break;
      }
      case 'socket': box(mat('plain:#f2f2f0'), b); break;
      default: box(m, b);
    }
  }
}
