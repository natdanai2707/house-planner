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


def wood(name='walnut_dark', dark=(44, 24, 13), mid=(66, 38, 21), light=(86, 52, 30), rough=0.38):
    """Procedural straight-grain hardwood. Grain runs along object X; pass a mapping rotation per part if needed."""
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    nt = mt.node_tree; N = nt.nodes; L = nt.links
    bsdf = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.5, 6.0, 6.0)          # long streaks along X
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    wave = N.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Y'
    wave.inputs['Scale'].default_value = 1.0; wave.inputs['Distortion'].default_value = 4.0
    wave.inputs['Detail'].default_value = 3.0; wave.inputs['Detail Scale'].default_value = 1.5
    L.new(mp.outputs['Vector'], wave.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 10.0
    L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    mix = N.new('ShaderNodeMix'); mix.data_type = 'FLOAT'; mix.inputs['Factor'].default_value = 0.8
    L.new(wave.outputs['Fac'], mix.inputs['A']); L.new(nz.outputs['Fac'], mix.inputs['B'])
    ramp = N.new('ShaderNodeValToRGB'); E = ramp.color_ramp.elements
    E[0].position = 0.35; E[0].color = (*_srgb(dark), 1)
    E[1].position = 0.7; E[1].color = (*_srgb(light), 1)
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


# ---------------------------------------------------------------- owner's shortlist (Dec 2026)
def _sweep(bm, pts, rn, rb, seg=16, mat=0, centre=(0.0, 0.0), cap=True, sq=None):
    """Elliptic section swept along a 3D polyline. rn: half-size along the outward horizontal normal (from `centre`),
    rb: half-size along tangent x normal. rn/rb are lists (one per point)."""
    P = [Vector(p) for p in pts]; rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        n = Vector((p.x - centre[0], p.y - centre[1], 0.0))
        n = n - t * n.dot(t)
        n = n.normalized() if n.length > 1e-6 else t.orthogonal().normalized()
        b = t.cross(n).normalized()
        e = 1.0 if sq is None else sq[i]                  # 1 = ellipse, <1 = squarer section
        ring = []
        for k in range(seg):
            c, s_ = math.cos(2 * math.pi * k / seg), math.sin(2 * math.pi * k / seg)
            c = math.copysign(abs(c) ** e, c); s_ = math.copysign(abs(s_) ** e, s_)
            ring.append(bm.verts.new(p + n * (rn[i] * c) + b * (rb[i] * s_)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            bm.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k])).material_index = mat
    if cap:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat
        bm.faces.new(rings[-1]).material_index = mat


def _seat(bm, SH, apron, pad_t, front_w, back_w, y0, y1):
    """Wood seat frame (apron) and an upholstered pad with soft edges."""
    fr = [(-front_w / 2 + 0.01, y0 + 0.01), (front_w / 2 - 0.01, y0 + 0.01), (back_w / 2 - 0.01, y1 - 0.01), (-back_w / 2 + 0.01, y1 - 0.01)]
    _prism(bm, _rounded_poly(fr, 0.02), SH - pad_t - apron, SH - pad_t, 0)
    pd = [(-front_w / 2, y0), (front_w / 2, y0), (back_w / 2, y1), (-back_w / 2, y1)]
    # pad: three stacked rings so the edge rolls over
    lo = SH - pad_t
    rings = [(_rounded_poly(pd, 0.035), lo), (_rounded_poly(pd, 0.035), SH - 0.014)]
    inner = [(x * 0.96, y0 * 0.96 + (y - y0) * 0.96 if False else y * 0.96 + (y0 + y1) * 0.02) for x, y in pd]
    rings.append((_rounded_poly(inner, 0.03), SH))
    vs = [[bm.verts.new((x, y, z)) for x, y in poly] for poly, z in rings]
    n = len(vs[0])
    bm.faces.new(list(reversed(vs[0]))).material_index = 1
    for A, B in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k])).material_index = 1
    bm.faces.new(vs[-1]).material_index = 1


def _band_profile(i, nh, na, top_back, top_arm, bot_back, bot_arm, t_back, t_arm, w_arm):
    """Section of the arm/back stroke at index i: returns centre z, rn (horizontal half), rb (vertical half)."""
    u = (i - nh + 1) / (na + 1)                 # 0..1 along the back arc
    w = math.sin(math.pi * u) ** 0.8            # 1 at the back centre
    top = top_arm + (top_back - top_arm) * w
    bot = bot_arm + (bot_back - bot_arm) * w
    rn = w_arm + (t_back - w_arm) * min(1, w * 1.6)
    return (top + bot) / 2, rn, (top - bot) / 2


def armchair_curve(wood_mat, seat_mat, name='Armchair'):
    """Owner's photo chair A: each front leg rakes back as it rises and bends, in one piece, into the arm; the arms run
    into a thin curved back band; raked back legs meet the band where the arms start; deep apron, cream pad.
    About W 560 x D 540 x H 750, seat 450, arm 640. Front faces -Y, origin on the floor under the seat centre."""
    bm = bmesh.new()
    H, SH = 0.75, 0.45
    half = []
    foot, knee = Vector((-0.272, -0.28, 0.0)), Vector((-0.245, -0.185, 0.50))
    for i in range(8):
        half.append(foot.lerp(knee, i / 7))
    R = 0.09                                                     # bend: centre behind and above the knee
    c = Vector((-0.243, knee.y + R, knee.z))
    d0 = (knee - c).normalized()
    for i in range(1, 10):
        a = (math.pi / 2) * i / 9
        # rotate from 'forward' (-Y) to 'up' (+Z) in the Y-Z plane
        half.append(Vector((-0.243, c.y - R * math.cos(a), c.z + R * math.sin(a) * 1.4)))
    arm_end = Vector((-0.245, 0.06, half[-1].z + 0.01))
    st = half[-1]
    for i in range(1, 7):
        half.append(st.lerp(arm_end, i / 6))
    na = 25
    arc = []
    for i in range(1, na + 1):
        th = math.pi + math.pi * i / (na + 1)
        arc.append(Vector((0.245 * math.cos(th), 0.06 - 0.20 * math.sin(th), 0)))
    pts = half + arc + [Vector((-p.x, p.y, p.z)) for p in reversed(half)]
    nh = len(half); rn, rb, sq = [], [], []
    armz = arm_end.z
    for i, p in enumerate(pts):
        if nh <= i < nh + na:
            z, a_, b_ = _band_profile(i, nh, na, H, armz + 0.017, H - 0.11, armz - 0.017, 0.010, 0.017, 0.017)
            p.z = z; rn.append(a_); rb.append(b_); sq.append(0.75)
        else:
            j = i if i < nh else len(pts) - 1 - i
            r = 0.0135 + 0.0045 * min(1, j / 8)                   # leg thickens towards the bend
            rn.append(r); rb.append(r); sq.append(1.0)
    _sweep(bm, [tuple(p) for p in pts], rn, rb, seg=20, mat=0, centre=(0.0, 0.05), sq=sq)
    for sx in (1, -1):                                           # back legs meet the band at the arm ends
        _cyl(bm, (sx * 0.25, 0.26, 0), (sx * 0.240, 0.075, armz - 0.005), 0.0135, 0.0185, seg=18, mat=0)
    _seat(bm, SH, 0.065, 0.05, 0.495, 0.455, -0.215, 0.205)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _finish(name, bm, [wood_mat, seat_mat], bevel=0.0)
    ob['size_mm'] = 'W 560 x D 540 x H 750, seat 450, arm 640'
    return ob


def armchair_classic(wood_mat, seat_mat, name='Armchair'):
    """Owner's photo chair B: plumb round front legs carry a flat arm that runs back and sweeps up into a tall back band
    with a straight top edge; back legs rake forward to meet the arm; thin apron, thick cream pad.
    About W 560 x D 520 x H 765, seat 440, arm 665. Front faces -Y, origin on the floor under the seat centre."""
    bm = bmesh.new()
    H, SH, armz = 0.765, 0.44, 0.65
    yb = 0.09                                                      # arms run straight back to here
    half = [Vector((-0.25, -0.245 + 0.01 * i / 3, armz)) for i in range(4)]
    for i in range(1, 11):
        half.append(Vector((-0.25, -0.235 + (yb + 0.235) * i / 10, armz)))
    na = 29
    arc = [Vector((0.25 * math.cos(math.pi + math.pi * i / (na + 1)), yb - 0.165 * math.sin(math.pi + math.pi * i / (na + 1)), 0))
           for i in range(1, na + 1)]
    pts = half + arc + [Vector((-p.x, p.y, p.z)) for p in reversed(half)]
    nh = len(half); rn, rb, sq = [], [], []
    for i, p in enumerate(pts):
        if nh <= i < nh + na:
            u = (i - nh + 1) / (na + 1)
            w = max(0.0, min(1.0, (math.sin(math.pi * u) - 0.2) / 0.5)); w = w * w * (3 - 2 * w)   # flat top, quick wings
            top = armz + 0.016 + (H - armz - 0.016) * w
            bot = armz - 0.016 + (H - 0.16 - armz + 0.016) * w
            p.z = (top + bot) / 2; rb.append((top - bot) / 2); rn.append(0.027 + (0.011 - 0.027) * min(1, w * 1.5)); sq.append(0.55)
        else:
            j = i if i < nh else len(pts) - 1 - i
            rn.append(0.028); rb.append(0.016 if j > 0 else 0.013); sq.append(0.6)
    _sweep(bm, [tuple(p) for p in pts], rn, rb, seg=24, mat=0, centre=(0.0, 0.06), sq=sq)
    for sx in (1, -1):
        _cyl(bm, (sx * 0.255, -0.25, 0), (sx * 0.25, -0.222, armz - 0.01), 0.015, 0.021, seg=18, mat=0)    # front
        _cyl(bm, (sx * 0.232, 0.275, 0), (sx * 0.25, 0.07, armz - 0.01), 0.0135, 0.0185, seg=18, mat=0)    # back
    _seat(bm, SH, 0.045, 0.06, 0.48, 0.44, -0.225, 0.195)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _finish(name, bm, [wood_mat, seat_mat], bevel=0.0)
    ob['size_mm'] = 'W 560 x D 520 x H 765, seat 440, arm 665'
    return ob


def table_linden(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Linden'):
    """Linden (brochure): 40 mm top. Near each end a closed rectangular frame: two flat posts (75 x 45) standing on a
    floor rail and joined by a top rail; outer face 160 mm in from the end. A 60 mm apron runs flush with the post
    faces, 20 mm in from the top edge, with a small curved bracket inside each post."""
    bm = bmesh.new(); t = 0.04; pw, pt = 0.085, 0.06
    _top(bm, w, d, h, t, 0.006)
    fx = w / 2 - 0.16 - pw / 2; fy = d / 2 - 0.02 - pt / 2
    zt = h - t
    for sx in (1, -1):
        x = sx * fx
        for sy in (1, -1):
            _box(bm, (x - pw / 2, sy * fy - pt / 2, 0), (x + pw / 2, sy * fy + pt / 2, zt), 0)
        _box(bm, (x - pw / 2, -fy + pt / 2, 0), (x + pw / 2, fy - pt / 2, 0.07), 0)           # floor rail
        _box(bm, (x - pw / 2, -fy + pt / 2, zt - 0.06), (x + pw / 2, fy - pt / 2, zt), 0)     # top rail
    for sy in (1, -1):
        yo = sy * (fy + pt / 2 - 0.011)
        _box(bm, (-fx + pw / 2, yo - 0.011, zt - 0.08), (fx - pw / 2, yo + 0.011, zt), 0)
        for sx in (1, -1):                                       # 45-degree bracket under the apron at each post
            x0 = sx * (fx - pw / 2)
            _slab(bm, (x0, yo, zt - 0.08 - 0.045), (x0 - sx * 0.045, yo, zt - 0.08), 0.02, 0.022)
    ob = _finish(name, bm, [wood_mat], bevel=0.0025)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def _frustum(bm, x, w0, w1, d0, d1, z0, z1, mat=0, x1=None):
    """Block from w0 x d0 at z0 (centre x) to w1 x d1 at z1 (centre x1)."""
    x1 = x if x1 is None else x1
    vb = [bm.verts.new((x + sx * w0 / 2, sy * d0 / 2, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    vt = [bm.verts.new((x1 + sx * w1 / 2, sy * d1 / 2, z1)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(list(reversed(vb))).material_index = mat; bm.faces.new(vt).material_index = mat
    for i in range(4):
        bm.faces.new((vb[i], vb[(i + 1) % 4], vt[(i + 1) % 4], vt[i])).material_index = mat


def table_taper(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Taper', inset=0.30, thick=0.12):
    """Taper (brochure): 45 mm top with rounded corners on two solid slab legs that run across the depth of the table.
    Each slab is 100 mm thick and widens towards the floor: D - 460 mm deep under the top, D - 240 mm at the floor,
    so the front and back edges lean out. Outer face `inset` in from the end."""
    bm = bmesh.new(); t = 0.045
    _top(bm, w, d, h, t, 0.03)
    for sx in (1, -1):
        x = sx * (w / 2 - inset - thick / 2)
        _frustum(bm, x, thick, thick, d - 0.24, d - 0.46, 0, h - t, 0)
    ob = _finish(name, bm, [wood_mat], bevel=0.008)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def table_linea(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Linea'):
    """Linea (brochure): 25 mm top with large rounded corners and a bevelled edge. The base has 180-degree symmetry:
    at the left end the front leg is plumb and the back leg leans out towards the end, at the right end the back
    leg is plumb and the front leg leans out. A floor rail runs across the depth at each end and a diagonal floor
    stretcher joins the feet of the two plumb legs. 42 mm square sections."""
    bm = bmesh.new(); t = 0.025; rr = 0.11; s_ = 0.05
    _prism(bm, _rounded_poly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], rr, 8), h - 0.012, h, 0)
    i = 0.025
    _prism(bm, _rounded_poly([(-w / 2 + i, -d / 2 + i), (w / 2 - i, -d / 2 + i), (w / 2 - i, d / 2 - i), (-w / 2 + i, d / 2 - i)], rr - i, 8), h - t, h - 0.012, 0)
    xf, xl, y = w / 2 - 0.24, w / 2 - 0.115, d / 2 - 0.12         # feet, leaning-leg tops, leg line
    zr = 0.045                                                   # rail top
    for sx in (1, -1):
        plumb_y, lean_y = (-y, y) if sx < 0 else (y, -y)
        _slab(bm, (sx * xf, plumb_y, 0), (sx * xf, plumb_y, h - t), s_, s_)
        _slab(bm, (sx * xf, lean_y, 0.012), (sx * xl, lean_y, h - t), s_, s_)
        _box(bm, (sx * xf - s_ / 2, -y - s_ / 2, 0.012), (sx * xf + s_ / 2, y + s_ / 2, zr), 0)       # end rail
    _slab(bm, (-xf, -y, 0.03), (xf, y, 0.03), s_, 0.04)                                             # diagonal stretcher
    ob = _finish(name, bm, [wood_mat], bevel=0.004)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def matte_black(name='wood_black'):
    if name in _M:
        return _M[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.008, 0.008, 0.009, 1); b.inputs['Roughness'].default_value = 0.7
    _M[name] = mt
    return mt


def _slab(bm, a, b, sx, sy, mat=0):
    """Square-section bar from a to b, sx x sy section."""
    a, b = Vector(a), Vector(b); d = b - a
    M = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, d.length, 1))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=M)
    for v in res['verts']:
        for f in v.link_faces:
            f.material_index = mat


def _top(bm, w, d, h, t, r=0.006):
    _prism(bm, _rounded_poly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], r, 2), h - t, h, 0)


def table_atlas(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Atlas'):
    """Atlas (brochure): 20 mm wood top with a dark bevelled edge on a matte black base. At each end one node on the
    centre line, 620 mm in and 500 mm up. From it two flat arms rise outwards to the front and back of the top, and two
    flat legs splay down to the front and back feet. A deep channel beam joins the two nodes."""
    bm = bmesh.new(); t = 0.02
    _prism(bm, _rounded_poly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], 0.012, 2), h - 0.008, h, 0)
    _prism(bm, _rounded_poly([(-w / 2 + 0.012, -d / 2 + 0.012), (w / 2 - 0.012, -d / 2 + 0.012), (w / 2 - 0.012, d / 2 - 0.012), (-w / 2 + 0.012, d / 2 - 0.012)], 0.01, 2), h - t, h - 0.008, 1)
    nz = 0.50; nx = w / 2 - 0.50
    for sx in (1, -1):
        node = Vector((sx * nx, 0, nz))
        for sy in (1, -1):
            _slab(bm, node, (sx * (nx + 0.21), sy * (d / 2 - 0.06), 0), 0.085, 0.06, mat=1)          # legs
            _slab(bm, node, (sx * (nx + 0.22), sy * (d / 2 - 0.12), h - t - 0.035), 0.08, 0.055, mat=1)       # arms
        _box(bm, node - Vector((0.055, 0.06, 0.08)), node + Vector((0.055, 0.06, 0.04)), 1)
    _box(bm, (-nx, -0.05, nz - 0.08), (nx, 0.05, nz), 1)
    ob = _finish(name, bm, [wood_mat, matte_black()], bevel=0.006)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def table_nord(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Nord'):
    """Nord (brochure): 35 mm top with a chamfered underside, dark apron band 15 mm in from the edge, four round
    tapered legs set close to the corners and splayed slightly out (top 140 mm in, foot 70 mm in)."""
    bm = bmesh.new(); t = 0.035
    _prism(bm, _rounded_poly([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], 0.012, 2), h - 0.02, h, 0)
    i = 0.015
    _prism(bm, _rounded_poly([(-w / 2 + i, -d / 2 + i), (w / 2 - i, -d / 2 + i), (w / 2 - i, d / 2 - i), (-w / 2 + i, d / 2 - i)], 0.01, 2), h - t, h - 0.02, 0)
    ix, iy = w / 2 - 0.14, d / 2 - 0.10
    ax, ay = w / 2 - 0.03, d / 2 - 0.03
    for sy in (1, -1):
        _box(bm, (-ax, sy * ay - 0.02 * (sy > 0), h - t - 0.05), (ax, sy * ay + 0.02 * (sy < 0), h - t), 1)
    for sx in (1, -1):
        _box(bm, (sx * ax - 0.02 * (sx > 0), -ay, h - t - 0.05), (sx * ax + 0.02 * (sx < 0), ay, h - t), 1)
        for sy in (1, -1):
            _cyl(bm, (sx * (w / 2 - 0.02), sy * (d / 2 + 0.01), 0), (sx * ix, sy * iy, h - t - 0.05), 0.019, 0.034, seg=24, mat=0)
    ob = _finish(name, bm, [wood_mat, matte_black()], bevel=0.003)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob


def table_haven(wood_mat, w=2.4, d=1.0, h=0.75, name='Table Haven'):
    """Haven (brochure): 45 mm top. At each end two square legs (68 mm) lean out towards the end (top 360 mm in, foot
    200 mm in), joined by a rail under the top and a low rail at 235 mm. A centre brace parallel to the legs drops
    from under the top to the low rail, and one long stretcher joins the two low rails."""
    bm = bmesh.new(); t = 0.045; s_ = 0.08
    _top(bm, w, d, h, t, 0.004)
    zt, zr = h - t, 0.20
    xt, xf, y = w / 2 - 0.36, w / 2 - 0.20, d / 2 - 0.10
    xr = xf + (xt - xf) * zr / zt
    for sx in (1, -1):
        for sy in (1, -1):
            _slab(bm, (sx * xf, sy * y, 0), (sx * xt, sy * y, zt), s_, s_)
        _slab(bm, (sx * xr, -y, zr), (sx * xr, y, zr), 0.05, 0.06)                          # low end rail
        _slab(bm, (sx * xt, -y, zt - 0.04), (sx * xt, y, zt - 0.04), 0.045, 0.08)           # rail under top
        _slab(bm, (sx * xr, 0, zr), (sx * xt, 0, zt - 0.08), 0.055, 0.05)   # centre brace
    _slab(bm, (-xr, 0, zr), (xr, 0, zr), 0.05, 0.055)
    ob = _finish(name, bm, [wood_mat], bevel=0.003)
    ob['size_mm'] = f'{round(w * 1000)} x {round(d * 1000)} x {round(h * 1000)}'
    return ob
