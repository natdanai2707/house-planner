import raw from '../data/house-data.json';
import type { HouseData, Room, XY, Rect } from './types';

export const H = raw as unknown as HouseData;

/** Floor groups used for visibility. MEZZ belongs to the upper storey view. */
export const FLOOR_FFL: Record<string, number> = { FL1: 400, MEZZ: 3280, FL2: 4000 };

export function pointInPoly(x: number, y: number, poly: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The garden: the whole plot at ground level. Not in H.rooms (no floor, walls or lights); found last by roomAt on FL1. */
export const SITE_ROOM: Room = {
  id: 'site_garden', floor: 'FL1', name: 'สวน/ลานรอบบ้าน', polygon: (H as any).site.boundary, level: 90, // grass top (house.ts SITE layer)
  ceiling_height: null, floor_finish: null,
} as unknown as Room;

/** Room containing (x,y). floors: list of floor ids to search, first match wins. */
export function roomAt(x: number, y: number, floors: string[]): Room | undefined {
  for (const f of floors) for (const r of H.rooms) if (r.floor === f && pointInPoly(x, y, r.polygon)) return r;
  if (floors.includes('FL1') && pointInPoly(x, y, SITE_ROOM.polygon)) return SITE_ROOM;
  return undefined;
}

export const roomById = (id: string) => (id === SITE_ROOM.id ? SITE_ROOM : H.rooms.find((r) => r.id === id));

export function polyBBox(p: XY[]): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

export function polyArea(p: XY[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

export function polyCentroid(p: XY[]): XY {
  // label point: centroid, nudged inside for L-shapes
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1) return [p[0][0], p[0][1]];
  const c: XY = [cx / (3 * a), cy / (3 * a)];
  if (pointInPoly(c[0], c[1], p)) return c;
  const b = polyBBox(p); // fallback: scan for an inside point
  for (let t = 0.5; t < 1; t += 0.05) for (const s of [t, 1 - t]) {
    const x = b[0] + (b[2] - b[0]) * s, y = b[1] + (b[3] - b[1]) * 0.5;
    if (pointInPoly(x, y, p)) return [x, y];
  }
  return c;
}

/** Hex colour for a colour key: palette key, render sample key or literal #hex. */
const SAMPLE_TO_PALETTE: Record<string, string> = {
  cabinet_white_cream: 'cabinet_white', tv_wall_white: 'cabinet_white', wood_oak_laminate: 'wood_oak',
  fluted_glass_tinted: 'fluted_glass', kitchen_top_quartz: 'quartz_top', bath_top_black_stone: 'black_stone',
  altar_wood: 'altar_wood', frame_bronze: 'frame_bronze', ext_fence_bronze: 'fence_bronze', ext_soffit_beige: 'ext_soffit_louvre',
  ext_planter_white: 'ext_planter', curtain_sheer: '__curtain',
};
export function colourOf(key: string | null | undefined, fallback = '#cccccc'): string {
  if (!key) return fallback;
  if (key.startsWith('#')) return key;
  const pal = H.materials.palette;
  if (pal[key]) return pal[key].hex;
  const m = SAMPLE_TO_PALETTE[key];
  if (m === '__curtain') return '#E4DED3';
  if (m && pal[m]) return pal[m].hex;
  const s = H.materials.render_samples[key];
  return s ? s.hex : fallback;
}
