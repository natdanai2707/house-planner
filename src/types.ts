// Shapes of data/house-data.json (only the fields the app uses).
export type XY = [number, number];
export type Rect = [number, number, number, number]; // x0,y0,x1,y1 (mm)

export interface Room {
  id: string; floor: string; name: string; polygon: XY[]; level: number;
  ceiling_height: number | null; floor_finish: number | null; ceiling_finish: number | null;
  dims_on_drawing?: Record<string, number>; conf: string; note?: string;
}
export interface Wall { id: string; floor: string; rect: Rect; orient: 'v' | 'h'; thk: number; base: number; top: number; type: string; conf: string; }
export interface Column { id: string; floor: string; center: XY; size: XY; base: number; top: number; }
export interface Beam { id: string; floor: string; rect: Rect; top: number; bottom: number; }
export interface Opening {
  id: string; code: string; floor: string; rect: Rect; sill: number; head: number; operation: string;
  width_schedule?: number; height_schedule?: number; panels?: number; frame?: string; glass?: string;
  swing?: { hinge?: XY; dir?: string; into?: string }; stack_at?: Rect; note?: string; conf: string;
}
export interface Flight { id: string; from_level: number; to_level: number; risers: number; dir: '+x' | '-x' | '+y' | '-y'; rect: Rect; }
export interface Stair { flights: Flight[]; landings: { level: number; rect: Rect }[]; handrail: { height: number }; }
export interface Railing { id: string; floor: string; path: XY[]; height: number; type: string; }
export interface Planter { id: string; floor: string; rect: Rect; top: number; bottom: number; }
export interface Canopy { id: string; floor: string; polygon: XY[]; level: number; }
export interface Roof { outline: XY[]; level_low: number; level_high: number; slope_deg: number; high_side: string; fascia_top?: number; fascia_s_h?: number; }
export interface Facade { id: string; type: string; path: XY[]; base: number; height: number; slats: number; spacing: number; colour_key: string; }
export interface Part { name: string; box?: Rect; z: [number, number]; colour_key?: string; }
export interface Builtin {
  id: string; room: string; name: string; box: Rect; z: [number, number]; material: string; colour_key: string | null;
  radius?: number; parts?: Part[]; led?: string; top?: { thk: number; colour_key: string }; curve?: string;
  appliances?: { type: string; at?: XY; box?: Rect; z?: [number, number]; colour?: string }[];
  mirror?: { shape: string; d: number; z: number }; conf: string; src: string;
  /** Explicit front direction (unit XY) when the back is not against the room boundary, e.g. a headboard on a glass partition. */
  front?: XY;
}
/** One element of a built-in unit, in wall-local mm: u along the wall from the left end (as seen from the room),
 *  z up from the room floor, d out from the wall face into the room. See docs/builtins/SCHEMA.md. */
export interface UnitElement {
  id: string; name: string; type: string; u: [number, number]; z: [number, number]; d: [number, number];
  finish?: string; handle?: string; handle_side?: 'left' | 'right'; handle_len?: number; radius_d?: number; handle_finish?: string; frame?: string; radius?: number; round?: string; src?: string; note?: string; est?: boolean;
}
export interface BuiltinUnit {
  id: string; room: string; file: string; title: string;
  /** origin = plan point of u=0,d=0 (wall face, left end); right = unit vector of +u in plan. */
  anchor: { origin: XY; right: XY };
  z0?: number; elements: UnitElement[]; conf?: string;
}
export interface Fixture { id: string; room: string; type: string; at?: XY; box?: Rect; z?: number; zone?: Rect; }
export interface FurnitureSrc { id: string; room: string; type: string; box: Rect; height: number; enabled?: boolean; count?: number; facing?: string; rot?: number; headboard?: string; note?: string; elev?: number; }
export interface Fence { id: string; type: string; path: XY[]; height: number; wall_h?: number; colour_key?: string; }
export interface Dressing { id: string; opening: string; type: 'curtain' | 'blind'; layers?: string[]; colour_key: string; }
export interface Camera { render: string; room: string; pos: XY; look: XY; eye: number; fov_h: number; mirrored?: boolean; }
export interface PaletteEntry { hex: string; opacity?: number; raw?: string; src: string; }
export interface HouseData {
  meta: any; grid: { x: Record<string, number>; y: Record<string, number> };
  floors: any[]; levels: Record<string, number>;
  rooms: Room[]; walls: Wall[]; columns: Column[]; beams: Beam[]; openings: Opening[]; stair: Stair;
  voids: { id: string; floor: string; polygon: XY[] }[]; railings: Railing[]; planters: Planter[]; canopies: Canopy[];
  roof: Roof; facade: Facade[]; builtins: Builtin[]; builtin_units?: BuiltinUnit[]; fixtures: Fixture[]; furniture: FurnitureSrc[];
  materials: { palette: Record<string, PaletteEntry>; render_samples: Record<string, { hex: string }>; per_room: Record<string, Record<string, string>> };
  render_cameras: Camera[];
  site: { boundary: XY[]; ground_level: number; road_level: number; fences: Fence[]; paving: { id: string; polygon: XY[]; level: number }[] };
  dressings: Dressing[];
}
