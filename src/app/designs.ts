// Alternative designs for a piece of furniture, and small thumbnails of each catalog item.
import * as THREE from 'three';
import { CATALOG, byType, type CatalogItem } from '../furniture/catalog';

/** Pieces that can stand in for one another (same use, different design). */
const GROUPS: string[][] = [
  ['sofa', 'sofa_2', 'sofa_l'],
  ['armchair_wood', 'armchair', 'armchair_round', 'lounge_chair'],
  ['bed', 'bed_5', 'bed_35', 'bedding'],
  ['dining_table_walnut', 'dining_table', 'table', 'desk_long'],
  ['coffee_table', 'side_table_round'],
  ['desk', 'table', 'desk_long'],
  ['dining_armchair', 'chair', 'stool', 'bench', 'chair_row'],
  ['cabinet', 'wardrobe', 'console', 'shelf', 'shelf_low'],
  ['rug', 'rug_round'],
  ['floor_lamp', 'table_lamp'],
  ['plant', 'plant_small', 'pot_round', 'pot_tall', 'pot_bowl'],
  ['tree_round', 'tree_umbrella', 'tree_cone', 'tree_column', 'palm', 'shrub_ball', 'grass_clump'],
  ['stepping_stones', 'stone_slab', 'gravel', 'pebbles_white', 'pebbles_river'],
  ['washer_stack', 'dryer', 'washer'],
  ['ext_wall', 'ext_breeze'],
  ['ext_door', 'ext_slide'],
  ['car', 'car_van'],
];

/** Other designs for this type: its group (first match), else the same catalog category. */
export function designsFor(type: string): CatalogItem[] {
  const g = GROUPS.find((x) => x.includes(type));
  const types = g ?? CATALOG.filter((c) => c.category === byType(type).category).map((c) => c.type);
  return types.filter((t) => t !== type).map((t) => byType(t)).filter((c, i, a) => a.indexOf(c) === i);
}

export const SWATCHES = ['#F1EDE6', '#E6E0D6', '#C9C2B6', '#BDB3A4', '#8A8178', '#4A4740', '#23221E', '#D9C2A0', '#B08B5E', '#7A5A3A', '#56683F', '#2F5F8F', '#9E4A3A', '#D8B4A0'];

let r: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string>();
/** PNG data URL of a catalog item built at its default size (cached). */
export function thumb(type: string, color?: string, px = 96): string {
  const c = byType(type), col = color ?? c.color, key = `${type}|${col}|${px}`;
  const hit = cache.get(key); if (hit) return hit;
  if (!r) { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.outputColorSpace = THREE.SRGBColorSpace; }
  r.setSize(px, px, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a847a', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(2, 4, 3); scene.add(sun);
  const g = c.build(c.w / 1000, c.d / 1000, c.h / 1000, col, { count: 3 });
  g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) for (const x of Array.isArray(m) ? m : [m]) x.clippingPlanes = null; });
  scene.add(g);
  const box = new THREE.Box3().setFromObject(g), ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const rad = Math.max(size.length() / 2, 0.05);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  cam.position.copy(ctr).add(new THREE.Vector3(1, 0.8, 1.25).normalize().multiplyScalar(rad / Math.sin((15 * Math.PI) / 180)));
  cam.lookAt(ctr);
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
  cache.set(key, url);
  return url;
}
