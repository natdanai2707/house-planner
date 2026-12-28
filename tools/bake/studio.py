"""Studio shots of one procedural piece from tools/bake/furniture_blend.py, to check it against product photos.

    python tools/bake/studio.py OUT PIECE [VIEW ...]     PIECE = builder name, VIEW = front34 | back34 | side | front | high34
Env: SPP (default 32), PX (default 700), SEAT (hex, default cream).
"""
import math, os, sys, importlib.util
import bpy
from mathutils import Vector

OUT, PIECE = os.path.abspath(sys.argv[1]), sys.argv[2]
VIEWS = sys.argv[3:] or ['front34', 'side', 'back34']
os.makedirs(OUT, exist_ok=True)
spec = importlib.util.spec_from_file_location('F', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'furniture_blend.py'))
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = int(os.environ.get('SPP', '32')); sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = 0.0
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.6; sc.world = w

# seamless floor
bpy.ops.mesh.primitive_plane_add(size=30)
fl = bpy.context.object
fm = bpy.data.materials.new('floor'); fm.use_nodes = True
fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.75, 0.75, 0.74, 1)
fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7
fl.data.materials.append(fm)
for loc, e, s in [((-3, -3, 4), 900, 4), ((3, -2, 3), 400, 4), ((0, 4, 3), 300, 5)]:
    ld = bpy.data.lights.new('l', 'AREA'); ld.energy = e; ld.size = s
    o = bpy.data.objects.new('l', ld); o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.4)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)

wd = F.wood()
seat = os.environ.get('SEAT', 'd6cdbe')
st = F.felt('seat', tuple(int(seat[i:i + 2], 16) for i in (0, 2, 4)))
fn = getattr(F, PIECE)
ob = fn(wd, st) if 'chair' in PIECE else fn(wd, **({'w': float(os.environ['W'])} if os.environ.get('W') else {}))
sc.collection.objects.link(ob)
dims = ob.dimensions
big = max(dims.x, dims.y)
is_table = 'table' in PIECE
px = int(os.environ.get('PX', '700'))
sc.render.resolution_x = px; sc.render.resolution_y = int(px * (0.62 if is_table else 1.25))

# views: azimuth from the front (-Y), degrees; elevation of the eye, metres
V = {'front34': (-35, 0.62), 'back34': (150, 0.7), 'side': (90, 0.55), 'front': (0, 0.85), 'high34': (-30, 1.6),
     'tfront': (-12, 1.25), 'tfront34': (-25, 1.35)}
cam = bpy.data.cameras.new('c'); cam.lens = 40 if not is_table else 50
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
tz = dims.z * (0.45 if not is_table else 0.42)
for v in VIEWS:
    az, el = V[v]
    dist = (1.9 if not is_table else 5.2) * max(0.6, big) / (0.6 if not is_table else 2.4)
    a = math.radians(az)
    p = Vector((math.sin(a) * dist, -math.cos(a) * dist, el))
    co.location = p
    co.rotation_euler = (Vector((0, 0, tz)) - p).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(OUT, f'{PIECE}_{v}.png')
    bpy.ops.render.render(write_still=True)
    print('[studio]', PIECE, v)
