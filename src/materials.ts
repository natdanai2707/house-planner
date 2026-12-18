import * as THREE from 'three';
import { H, colourOf } from './data';
import * as T from './textures';

/** Global section plane (y up). walls use their own array so "low walls" mode can swap the plane. */
export const CLIP = {
  cut: new THREE.Plane(new THREE.Vector3(0, -1, 0), 100),
  low: new THREE.Plane(new THREE.Vector3(0, -1, 0), 100),
  global: [] as THREE.Plane[],
  walls: [] as THREE.Plane[],
};
CLIP.global.push(CLIP.cut);
CLIP.walls.push(CLIP.cut);

const cache = new Map<string, THREE.Material>();
const loader = new THREE.TextureLoader();
/** Seamless patch cut from the site photos (tools/materials/patches.py); size in metres (w, h). */
function photo(name: string, size: [number, number]) {
  const base = import.meta.env.BASE_URL;
  const ld = (f: string, srgb: boolean) => {
    const t = loader.load(`${base}textures/${f}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(1, size[0] / size[1]);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: ld(name, true), normalMap: ld(name + '_n', false), size: size[0] };
}
/** Bump strength per kind for normal maps derived from the colour canvas. */
const NORMAL: Record<string, number> = { tile: 2.5, bathtile: 2.5, wood: 0.5, laminate: 0.35, paint: 0.6, concrete: 1.2, fabric: 1.2, veinstone: 0.3 };
type Opts = { wall?: boolean; kind?: string };

function std(p: THREE.MeshStandardMaterialParameters, uvSize = 1, o: Opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...p });
  m.clippingPlanes = o.wall ? CLIP.walls : CLIP.global;
  m.clipShadows = true;
  const k = o.kind ? NORMAL[o.kind] : 0;
  if (k && p.map && !p.normalMap && (p.map.image as any) instanceof HTMLCanvasElement) {
    m.normalMap = T.normalFromCanvas(p.map.image as HTMLCanvasElement, k);
    m.normalScale.set(1, 1);
  }
  m.userData.uvSize = uvSize;
  return m;
}

/** Material by name. Names: 'paint:#hex', 'extpaint:#hex', 'tile:<floorcode>', 'wood', 'glass', etc. */
export function mat(name: string, o: Opts = {}): THREE.Material {
  const key = name + (o.wall ? '|w' : '');
  const hit = cache.get(key); if (hit) return hit;
  const P = H.materials.palette;
  let m: THREE.Material;
  const [kind, arg] = name.split(':');
  o = { ...o, kind };
  switch (kind) {
    case 'paint': { const t = T.paintTexture(arg); m = std({ map: t.map, roughness: 0.92 }, t.size, o); break; }
    case 'plain': m = std({ color: arg, roughness: 0.7 }, 1, o); break;
    case 'satin': {
      if (arg === P.door_white.hex) { const t = photo('white_door', [0.4, 0.4]); m = std({ map: t.map, roughness: 0.42 }, t.size, o); break; }
      m = std({ color: arg, roughness: 0.45 }, 1, o); break;
    }
    case 'floor': { // room floor finish code (A-03 legend)
      const code = arg;
      if (code === '6' || code === '2') { const t = T.woodPlankTexture(P.floor_wood_fl2.hex); m = std({ map: t.map, roughness: 0.6 }, t.size, o); }
      else if (code === 'mezz') { const t = T.woodPlankTexture(P.floor_wood_mezz.hex, [1220, 180], 9); m = std({ map: t.map, roughness: 0.6 }, t.size, o); }
      else if (code === '5') { const t = T.tileTexture(P.floor_bath.hex, [600, 600], '#2a2723', 7); m = std({ map: t.map, roughness: 0.5 }, t.size, o); }
      else if (code === '4') { const t = T.tileTexture('#C9C0B4', [300, 600], '#b8b0a4', 8); m = std({ map: t.map, roughness: 0.8 }, t.size, o); }
      else if (code === '1') { const t = T.tileTexture('#D9D3CB', [600, 600], '#c9c2b8', 10); m = std({ map: t.map, roughness: 0.85 }, t.size, o); }
      else { const t = T.marbleTileTexture(P.floor_tile_fl1.hex, [800, 800], 11); m = std({ map: t.map, roughness: 0.3 }, t.size, o); }
      break;
    }
    case 'bathtile': { const t = T.tileTexture(P.wall_bath_tile.hex, [300, 600], '#8f897e', 12); m = std({ map: t.map, roughness: 0.5 }, t.size, o); break; }
    case 'wood': { const t = T.woodGrainTexture(arg || P.wood_oak.hex); m = std({ map: t.map, roughness: 0.55 }, t.size, o); break; }
    case 'stone': { const t = T.noiseTexture(arg, 0.08, 13, 0.8); m = std({ map: t.map, roughness: 0.35 }, t.size, o); break; }
    case 'mosaic': { const t = T.mosaicTexture(arg || '#c9c7c3'); m = std({ map: t.map, roughness: 0.45 }, t.size, o); break; }
    case 'concrete': { const t = T.noiseTexture(arg || '#bdb8b0', 0.1, 14, 2); m = std({ map: t.map, roughness: 0.95 }, t.size, o); break; }
    case 'grass': { const t = T.grassTexture(); m = std({ map: t.map, roughness: 1 }, t.size, o); break; }
    case 'metal': m = std({ color: arg, roughness: 0.4, metalness: 0.6 }, 1, o); break;
    case 'roof': m = std({ color: P.roof_metal.hex, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }, 1, o); break;
    case 'glass': {
      const g = P.glass_green;
      m = std({ color: g.hex, transparent: true, opacity: g.opacity ?? 0.3, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }, 1, o); break;
    }
    case 'acrylic': m = std({ color: '#eef3f2', transparent: true, opacity: 0.35, roughness: 0.15, depthWrite: false, side: THREE.DoubleSide }, 1, o); break;
    case 'clearglass': m = std({ color: '#dfe8e6', transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }, 1, o); break;
    case 'frosted': m = std({ color: '#e9ecea', transparent: true, opacity: 0.94, roughness: 0.75, depthWrite: false, side: THREE.DoubleSide }, 1, o); break;
    case 'mirror': m = std({ color: '#cfd6d8', roughness: 0.02, metalness: 0.95 }, 1, o); break;
    case 'fluted': {
      const t = T.flutedTexture(arg || P.fluted_glass.hex);
      // colour flutes only: a bump map this fine aliased into moire stripes at a distance
      m = std({ map: t.map, transparent: true, opacity: arg ? 0.75 : P.fluted_glass.opacity ?? 0.55, roughness: 0.25, depthWrite: false }, t.size, o); break;
    }
    case 'led': { const mm = new THREE.MeshBasicMaterial({ color: '#ffd9a0' }); mm.clippingPlanes = CLIP.global; mm.userData.uvSize = 1; m = mm; break; }
    case 'laminate': {
      if (!arg || arg === P.laminate_dark.hex) { const t = photo('laminate_dark', [0.3, 0.42]);
        // final renders (Sawad Decor): a mid greyish walnut; the site-photo patch alone reads near black, so lift it
        m = std({ map: t.map, color: new THREE.Color(1.8, 1.78, 1.95), normalMap: t.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.55 }, t.size, o); break; }
      const t = T.laminateTexture(arg); m = std({ map: t.map, roughness: 0.6 }, t.size, o); break;
    }
    case 'veinstone': {
      if (!arg || arg === P.stone_panel.hex) { const t = photo('stone_panel', [0.32, 1.28]); m = std({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.2, 0.2), roughness: 0.35 }, t.size, o); break; }
      const t = T.veinStoneTexture(arg); m = std({ map: t.map, roughness: 0.4 }, t.size, o); break;
    }
    case 'black': m = std({ color: '#1d1d1d', roughness: 0.35 }, 1, o); break;
    case 'fabric': { const t = T.noiseTexture(arg, 0.07, 15, 0.3); m = std({ map: t.map, roughness: 1 }, t.size, o); break; }
    case 'curtain': m = std({ color: arg, transparent: true, opacity: 0.55, roughness: 1, side: THREE.DoubleSide, depthWrite: false }, 1, o); break;
    case 'drape': m = std({ color: arg, roughness: 1, side: THREE.DoubleSide }, 1, o); break;
    case 'soil': m = std({ color: '#5b4632', roughness: 1 }, 1, o); break;
    case 'leaf': m = std({ color: arg || '#5d7a3e', roughness: 0.9 }, 1, o); break;
    case 'white': m = std({ color: '#f4f2ee', roughness: 0.3 }, 1, o); break;
    default: m = std({ color: colourOf(name), roughness: 0.7 }, 1, o);
  }
  cache.set(key, m);
  return m;
}

/** Material for a colour key coming from the data (builtins, furniture). */
export function matForKey(key: string | null | undefined, fallback = '#cccccc'): THREE.Material {
  if (!key) return mat('plain:' + fallback);
  if (key === 'fluted_glass_tinted' || key === 'fluted_glass') return mat('fluted');
  if (/wood|altar|vanity/.test(key)) return mat('wood:' + colourOf(key));
  if (/black_stone/.test(key)) return mat('stone:' + colourOf(key));
  if (/quartz/.test(key)) return mat('stone:' + colourOf(key));
  return mat('satin:' + colourOf(key, fallback));
}

/** Wall finish material for a room side. */
export function wallMatForRoom(roomId: string | null): THREE.Material {
  const P = H.materials.palette;
  if (!roomId) return mat('paint:' + P.ext_wall.hex, { wall: true });
  const pr = H.materials.per_room[roomId];
  if (pr?.wall === 'wall_bath_tile') return mat('bathtile', { wall: true });
  if (pr?.wall === 'ext_wall') return mat('paint:' + P.ext_wall.hex, { wall: true });
  return mat('paint:' + P.wall_interior.hex, { wall: true });
}
