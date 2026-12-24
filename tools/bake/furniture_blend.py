"""Procedural furniture for the area scenes in blender_house.py (bpy, Blender 5.x).

Everything is in metres, Blender axes (X = plan x, Y = -plan y, Z up). Each builder returns one object whose origin sits on
the floor at the piece's centre, so it can be moved and rotated in Blender like a bought model.

  armchair_bentwood()  dining armchair: one continuous arm + back rail, tapered round legs, upholstered seat pad
                       (about W 568 x D 530 x H 765, seat 425), a generic stand-in for the chair in the owner's photos
  dining_table(w, d)   solid wood top 30 mm, slim apron, four tapered round legs
  linear_pendant(len)  wood bar pendant on two brass rods (matches lt_28 in data/house-data.json)
"""
import math
import bmesh
import bpy
from mathutils import Vector, Matrix

_M = {}


def _srgb(c):
    return tuple(((v / 255) / 12.92) if (v / 255) <= 0.04045 else (((v / 255) + 0.055) / 1.055) ** 2.4 for v in c)


def _inp(bsdf, *names):
    for n in names:
        if n in bsdf.inputs:
            return bsdf.inputs[n]
    return None


def wood(name='walnut_dark', dark=(46, 30, 20), mid=(66, 44, 30), light=(86, 60, 42), rough=0.4):
    """Procedural straight-grain hardwood. Grain runs along object X; pass a mapping rotation per part if needed."""
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    nt = mt.node_tree; N = nt.nodes; L = nt.links
    bsdf = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.8, 22.0, 22.0)          # long streaks along X
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    wave = N.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Y'
    wave.inputs['Scale'].default_value = 1.0; wave.inputs['Distortion'].default_value = 4.0
    wave.inputs['Detail'].default_value = 3.0; wave.inputs['Detail Scale'].default_value = 1.5
    L.new(mp.outputs['Vector'], wave.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 10.0
    L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    mix = N.new('ShaderNodeMix'); mix.data_type = 'FLOAT'; mix.inputs['Factor'].default_value = 0.55
    L.new(wave.outputs['Fac'], mix.inputs['A']); L.new(nz.outputs['Fac'], mix.inputs['B'])
    ramp = N.new('ShaderNodeValToRGB'); E = ramp.color_ramp.elements
    E[0].position = 0.3; E[0].color = (*_srgb(dark), 1)
    E[1].position = 0.75; E[1].color = (*_srgb(light), 1)
    e = E.new(0.55); e.color = (*_srgb(mid), 1)
    L.new(mix.outputs['Result'], ramp.inputs['Fac'])
    L.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    c = _inp(bsdf, 'Coat Weight')
    if c is not None:
        c.default_value = 0.15; _inp(bsdf, 'Coat Roughness').default_value = 0.35
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.04; bump.inputs['Distance'].default_value = 0.0004
    L.new(mix.outputs['Result'], bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    _M[name] = mt
    return mt


def felt(name='seat_felt_green', col=(74, 88, 52)):
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    nt = mt.node_tree; N = nt.nodes; L = nt.links
    bsdf = N['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*_srgb(col), 1)
    bsdf.inputs['Roughness'].default_value = 0.95
    s = _inp(bsdf, 'Sheen Weight')
    if s is not None:
        s.default_value = 0.6; _inp(bsdf, 'Sheen Roughness').default_value = 0.4
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900.0; nz.inputs['Detail'].default_value = 4.0
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.0003
    L.new(nz.outputs['Fac'], bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    _M[name] = mt
    return mt


def brass(name='brass_brushed'):
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*_srgb((200, 160, 95)), 1); b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.3
    _M[name] = mt
    return mt


def emit(name='led_warm', k_rgb=(255, 190, 120), strength=6.0):
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1)
    _inp(b, 'Emission Color').default_value = (*_srgb(k_rgb), 1)
    _inp(b, 'Emission Strength').default_value = strength
    _M[name] = mt
    return mt


# ---------------------------------------------------------------- mesh helpers
def _cyl(bm, a, b, r0, r1, seg=20, mat=0):
    """Tapered round bar from point a (radius r0) to b (radius r1)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    M = Matrix.Translation(a) @ rot
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=d.length,
                                matrix=M @ Matrix.Translation((0, 0, d.length / 2)))
    for v in res['verts']:
        for f in v.link_faces:
            f.material_index = mat
    return res


def _box(bm, lo, hi, mat=0):
    lo, hi = Vector(lo), Vector(hi)
    c = (lo + hi) / 2; s = hi - lo
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1)))
    for v in res['verts']:
        for f in v.link_faces:
            f.material_index = mat
    return res


def _rounded_poly(pts, r, n=6):
    """Round the corners of a convex polygon (list of 2D) with radius r."""
    out = []
    k = len(pts)
    for i in range(k):
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % k])
        a = (p0 - p1).normalized(); b = (p2 - p1).normalized()
        ang = math.acos(max(-1, min(1, a.dot(b))))
        t = r / math.tan(ang / 2)
        s, e = p1 + a * t, p1 + b * t
        bis = (a + b).normalized(); c = p1 + bis * (r / math.sin(ang / 2))
        a0 = math.atan2(s.y - c.y, s.x - c.x); a1 = math.atan2(e.y - c.y, e.x - c.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for j in range(n + 1):
            th = a0 + da * j / n
            out.append((c.x + r * math.cos(th), c.y + r * math.sin(th)))
    return out


def _prism(bm, poly, z0, z1, mat=0, crown=0.0):
    """Extrude a 2D polygon from z0 to z1; crown lifts the top centre (seat pad)."""
    vb = [bm.verts.new((x, y, z0)) for x, y in poly]
    cx = sum(p[0] for p in poly) / len(poly); cy = sum(p[1] for p in poly) / len(poly)
    vt = [bm.verts.new((x, y, z1)) for x, y in poly]
    fb = bm.faces.new(list(reversed(vb))); fb.material_index = mat
    n = len(poly)
    for i in range(n):
        f = bm.faces.new((vb[i], vb[(i + 1) % n], vt[(i + 1) % n], vt[i])); f.material_index = mat
    if crown:
        # fan to a raised centre, with one inner ring so the pad reads soft
        ring = [bm.verts.new((cx + (x - cx) * 0.8, cy + (y - cy) * 0.8, z1 + crown * 0.8)) for x, y in poly]
        top = bm.verts.new((cx, cy, z1 + crown))
        for i in range(n):
            f = bm.faces.new((vt[i], vt[(i + 1) % n], ring[(i + 1) % n], ring[i])); f.material_index = mat
            f = bm.faces.new((ring[i], ring[(i + 1) % n], top)); f.material_index = mat
    else:
        f = bm.faces.new(vt); f.material_index = mat


def _finish(name, bm, mats, bevel=0.004, smooth_angle=40):
    me = bpy.data.meshes.new(name)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.normal_update(); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    for p in me.polygons:
        p.use_smooth = True
    if bevel:
        bv = ob.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = 2; bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(smooth_angle); bv.harden_normals = False
    wn = ob.modifiers.new('normals', 'WEIGHTED_NORMAL'); wn.keep_sharp = True
    return ob


# ---------------------------------------------------------------- pieces
def armchair_bentwood(wood_mat, seat_mat, name='Armchair'):
    """Local axes: front faces -Y, origin on the floor under the seat centre."""
    bm = bmesh.new()
    W = 0.568; SH = 0.425; H = 0.765
    arm_z = 0.655                        # top of the arm
    fx, fy = 0.235, -0.205               # front leg tops
    bx, by = 0.205, 0.150                # back leg tops (under the back rail)
    # legs: slight outward splay, back legs rake back at the foot
    _cyl(bm, (fx + 0.012, fy - 0.025, 0), (fx, fy, arm_z - 0.03), 0.0145, 0.0185, mat=0)
    _cyl(bm, (-fx - 0.012, fy - 0.025, 0), (-fx, fy, arm_z - 0.03), 0.0145, 0.0185, mat=0)
    _cyl(bm, (bx + 0.012, by + 0.11, 0), (bx, by, arm_z + 0.02), 0.0145, 0.0190, mat=0)
    _cyl(bm, (-bx - 0.012, by + 0.11, 0), (-bx, by, arm_z + 0.02), 0.0145, 0.0190, mat=0)
    # seat rails (frame under the pad)
    rz0, rz1 = 0.335, 0.375
    _box(bm, (-fx + 0.01, fy - 0.012, rz0), (fx - 0.01, fy + 0.012, rz1), 0)
    _box(bm, (-bx + 0.01, by + 0.025 - 0.012, rz0), (bx - 0.01, by + 0.025 + 0.012, rz1), 0)
    for sx in (1, -1):
        _box(bm, (sx * fx - 0.011, fy, rz0), (sx * fx + 0.011, by + 0.03, rz1), 0)
    # seat board + upholstered pad (trapezoid plan, wider at the front)
    seat = [(-0.245, -0.235), (0.245, -0.235), (0.215, 0.175), (-0.215, 0.175)]
    _prism(bm, _rounded_poly(seat, 0.05), rz1, rz1 + 0.018, 0)
    pad = [(-0.232, -0.222), (0.232, -0.222), (0.203, 0.160), (-0.203, 0.160)]
    _prism(bm, _rounded_poly(pad, 0.06), rz1 + 0.018, SH - 0.012, 1, crown=0.012)

    # one continuous arm + back rail swept along a U in plan
    path = []
    ys = [-0.232 + i * (0.06 + 0.232) / 8 for i in range(9)]           # straight arm, front to back
    for y in ys:
        path.append((-0.250, y))
    cy, rx, ry = 0.06, 0.250, 0.205                                      # back arc (half ellipse)
    for i in range(1, 24):
        th = math.pi + math.pi * i / 24
        path.append((rx * math.cos(th), cy - ry * math.sin(th)))
    for y in reversed(ys):
        path.append((0.250, y))
    # distance along the path from the back centre, for the profile blend
    P = [Vector((x, y)) for x, y in path]
    L = [0.0]
    for i in range(1, len(P)):
        L.append(L[-1] + (P[i] - P[i - 1]).length)
    mid = L[-1] / 2
    loops = []
    for i, p in enumerate(P):
        a = P[max(i - 1, 0)]; b = P[min(i + 1, len(P) - 1)]
        t = (b - a).normalized(); n = Vector((t.y, -t.x))                 # outward normal (path runs clockwise seen from above)
        if n.dot(p - Vector((0, 0.0))) < 0:
            n = -n
        u = abs(L[i] - mid) / mid                                         # 0 at back centre, 1 at arm ends
        w = max(0.0, min(1.0, (0.62 - u) / 0.42)); w = w * w * (3 - 2 * w)  # 1 on the back, 0 on the arms
        hgt = 0.032 + (0.135 - 0.032) * w                                  # section height
        thk = 0.046 + (0.022 - 0.046) * w                                  # section thickness (arm wide, back thin)
        top = arm_z + (H - arm_z) * w
        if u > 0.92:                                                       # arm tip: slight taper
            hgt *= 1 - (u - 0.92) * 2.5
        lean = 0.03 * w                                                    # back rail top leans outward
        zb, zt = top - hgt, top
        c = Vector((p.x, p.y))
        ib = c - n * thk / 2; ob_ = c + n * thk / 2
        it = ib + n * lean; ot = ob_ + n * lean
        loops.append([bm.verts.new((ib.x, ib.y, zb)), bm.verts.new((ob_.x, ob_.y, zb)),
                      bm.verts.new((ot.x, ot.y, zt)), bm.verts.new((it.x, it.y, zt))])
    for i in range(len(loops) - 1):
        A, B = loops[i], loops[i + 1]
        for k in range(4):
            bm.faces.new((A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k])).material_index = 0
    bm.faces.new(list(reversed(loops[0]))).material_index = 0
    bm.faces.new(loops[-1]).material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _finish(name, bm, [wood_mat, seat_mat], bevel=0.005)
    ob['size_mm'] = 'W 568 x D 530 x H 765, seat 425, arm 655'
    return ob


def dining_table(wood_mat, w=2.0, d=1.0, h=0.75, name='Dining table'):
    bm = bmesh.new()
    t = 0.03
    _prism(bm, _rounded_poly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], 0.012, 3), h - t, h, 0)
    ix, iy = w / 2 - 0.12, d / 2 - 0.10                                   # leg centres
    az0 = h - t - 0.075
    _box(bm, (-ix, -iy - 0.011, az0), (ix, -iy + 0.011, h - t), 0)
    _box(bm, (-ix, iy - 0.011, az0), (ix, iy + 0.011, h - t), 0)
    _box(bm, (-ix - 0.011, -iy, az0), (-ix + 0.011, iy, h - t), 0)
    _box(bm, (ix - 0.011, -iy, az0), (ix + 0.011, iy, h - t), 0)
    for sx in (1, -1):
        for sy in (1, -1):
            _cyl(bm, (sx * (ix + 0.02), sy * (iy + 0.015), 0), (sx * ix, sy * iy, h - t), 0.021, 0.029, seg=28, mat=0)
    ob = _finish(name, bm, [wood_mat], bevel=0.003)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def linear_pendant(wood_mat, length=1.5, drop=1.36, name='Linear pendant'):
    """Origin at the ceiling, bar hangs `drop` below it along local X."""
    bm = bmesh.new()
    bz = -drop
    _box(bm, (-length / 2, -0.03, bz), (length / 2, 0.03, bz + 0.045), 0)
    _box(bm, (-length / 2 + 0.03, -0.012, bz - 0.004), (length / 2 - 0.03, 0.012, bz), 2)     # LED strip underneath
    for sx in (1, -1):
        _cyl(bm, (sx * length * 0.3, 0, bz + 0.045), (sx * length * 0.3, 0, -0.02), 0.0015, 0.0015, seg=8, mat=1)
    _box(bm, (-length * 0.33, -0.03, -0.025), (length * 0.33, 0.03, 0), 1)                     # brass canopy
    ob = _finish(name, bm, [wood_mat, brass(), emit()], bevel=0.002)
    return ob
