"""Light-leak scan: sunlight (and low sky light) that reaches the inside of a roofed room without passing any glass.

    python tools/check/leaks.py WORK [STEP_MM]    # WORK = folder written by tools/bake/export.cjs (scene.json)

For each test direction a dense grid of parallel rays (STEP mm apart, default 15) is cast at the house, like a fine shadow
map. A ray whose first hit is an opaque surface inside a roofed room got in through a gap in the shell (a ray through a
window hits the glass first). Hits are clustered by the point where the ray last crossed the room's boundary.
Needs the `bpy` module (same as the bake) for mathutils' BVH tree.
"""
import json, math, os, sys, base64, collections
import numpy as np
import bpy  # noqa: F401  (loads mathutils)
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = sys.argv[1]
STEP = float(sys.argv[2]) / 1000 if len(sys.argv) > 2 else 0.015
H = json.load(open(os.path.join(ROOT, 'data', 'house-data.json'), encoding='utf8'))
RS = json.load(open(os.path.join(ROOT, 'data', 'render-settings.json')))
S = json.load(open(os.path.join(WORK, 'scene.json')))
dec = lambda s, dt: np.frombuffer(base64.b64decode(s), dtype=dt)

verts, tris, clear = [], [], []
off = 0
for m in S['meshes']:
    if m['layer'] in ('FURN', 'CTX'):  # loose furniture, site context
        continue
    P = dec(m['pos'], np.float32).reshape(-1, 3)
    I = dec(m['idx'], np.uint32).reshape(-1, 3)
    verts.append(P); tris.append(I + off); off += len(P)
    clear.append(np.full(len(I), float(m['mat']['opacity']) < 0.95))
V = np.concatenate(verts); T = np.concatenate(tris); CLEAR = np.concatenate(clear)
# glass and solid in separate trees: BVHTree drops degenerate triangles, so a polygon index cannot be mapped back to a mesh
cl = CLEAR[:]
bvh = BVHTree.FromPolygons(V.tolist(), T[~cl].tolist(), all_triangles=True)
bvh_clear = BVHTree.FromPolygons(V.tolist(), T[cl].tolist(), all_triangles=True)
lo, hi = V.min(0), V.max(0)
print('tris', len(T), flush=True)

# plan lookup of roofed rooms, 50 mm cells
SKIP = {'fl1_carport', 'fl1_porch'}
rooms = [r for r in H['rooms'] if r.get('ceiling_height') and r['id'] not in SKIP]
C = 50
gx0, gy0 = int(lo[0] * 1000) - 500, int(lo[2] * 1000) - 500
NX, NY = int((hi[0] - lo[0]) * 1000 / C) + 20, int((hi[2] - lo[2]) * 1000 / C) + 20
grid = -np.ones((len(rooms) and 3, NY, NX), dtype=np.int16)  # up to 3 rooms stacked per cell
cx = gx0 + (np.arange(NX) + 0.5) * C; cy = gy0 + (np.arange(NY) + 0.5) * C
XX, YY = np.meshgrid(cx, cy)
def pip(px, py, poly):
    c = np.zeros(px.shape, bool)
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[i - 1]
        if ay == by:
            continue
        m = (ay > py) != (by > py)
        c ^= m & (px < (bx - ax) * (py - ay) / (by - ay) + ax)
    return c


for ri, r in enumerate(rooms):
    inside = np.ones_like(XX, bool)
    for dx, dy in ((0, 0), (2 * C, 0), (-2 * C, 0), (0, 2 * C), (0, -2 * C)):  # 100 mm inside the outline
        inside &= pip(XX + dx, YY + dy, r['polygon'])
    for layer in range(3):
        free = inside & (grid[layer] < 0)
        grid[layer][free] = ri; inside &= ~free


def room_at(x, y, z):
    i, j = int((x - gx0) / C), int((y - gy0) / C)
    if not (0 <= i < NX and 0 <= j < NY):
        return None
    for layer in range(3):
        ri = grid[layer, j, i]
        if ri < 0:
            return None
        r = rooms[ri]
        if r['level'] + 20 < z < r['level'] + r['ceiling_height'] - 20:
            return r
    return None


LAT = math.radians(RS['site']['lat_deg'])


def sun(h, doy):
    dec_ = math.radians(-23.44) * math.cos(2 * math.pi / 365 * (doy + 10))
    ha = math.radians(15 * (h - 12))
    se = math.sin(LAT) * math.sin(dec_) + math.cos(LAT) * math.cos(dec_) * math.cos(ha)
    el = math.asin(se)
    az = math.acos(max(-1, min(1, (math.sin(dec_) - se * math.sin(LAT)) / (math.cos(el) * math.cos(LAT)))))
    if ha > 0:
        az = 2 * math.pi - az
    return Vector((-math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))


DIRS = [('sun %02d:00 doy%d' % (h, d), sun(h, d)) for d in (80, 172, 355) for h in (7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.5)]
DIRS += [('sky az%d' % a, Vector((math.cos(math.radians(a)) * 0.9, 0.42, math.sin(math.radians(a)) * 0.9)).normalized()) for a in range(7, 360, 45)]  # off-axis: an exactly axis-aligned ray grazes coplanar faces and slips through numerically
center = Vector(((lo + hi) / 2).tolist())
corners = [Vector((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
found = collections.defaultdict(lambda: [0, None, set()])
for name, d in DIRS:
    if d.y <= 0.02:
        continue
    u = d.cross(Vector((0, 1, 0))).normalized() if abs(d.y) < 0.99 else Vector((1, 0, 0)); v = d.cross(u).normalized()
    us = [(c - center).dot(u) for c in corners]; vs = [(c - center).dot(v) for c in corners]
    base = center + d * 40
    n = 0
    for a in np.arange(min(us), max(us), STEP):
        for b in np.arange(min(vs), max(vs), STEP):
            o = base + u * a + v * b
            loc, nrm, idx, dist = bvh.ray_cast(o, -d, 80)
            if loc is None:
                continue
            gl = bvh_clear.ray_cast(o, -d, 80)
            if gl[0] is not None and gl[3] <= dist + 1e-4:
                continue
            r = room_at(loc.x * 1000, loc.z * 1000, loc.y * 1000)
            if not r:
                continue
            # walk back toward the sun to the point where the ray entered this room
            e = loc
            for s in np.arange(0.01, 6, 0.01):
                p = loc + d * s
                if room_at(p.x * 1000, p.z * 1000, p.y * 1000) is not r:
                    e = p; break
            key = (r['id'], int(round(e.x * 10)) * 100, int(round(e.z * 10)) * 100, int(round(e.y * 10)) * 100)
            f = found[key]; f[0] += 1; f[2].add(name)
            if f[1] is None:
                f[1] = (round(loc.x * 1000), round(loc.z * 1000), round(loc.y * 1000))
            n += 1
    print(f'{name}: {n} leaking rays', flush=True)
rows = sorted(found.items(), key=lambda kv: -kv[1][0])
print('clusters', len(rows))
for (rid, x, y, z), (c, hit, names) in rows[:120]:
    print(f'{c:6d}  {rid:16s} enters x={x} y={y} z={z}  lands {hit}  [{", ".join(sorted(names))[:60]}]')
