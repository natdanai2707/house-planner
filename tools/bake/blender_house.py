"""Blender side of the bake pipeline (gizmo method). Runs headless with the `bpy` module (Blender 5.3, pip install bpy).

    python tools/bake/blender_house.py sky    WORK OUT        # physical sky + aligned sun, HDRI, sky.json
    python tools/bake/blender_house.py render WORK OUT CAM   # Cycles render of a camera in data/render-settings.json
    python tools/bake/blender_house.py bake   WORK OUT        # per-vertex AO + sky/bounce irradiance -> house-bake.{json,bin}
    python tools/bake/blender_house.py scene  WORK OUT NAME   # save a .blend of one area (SCENES below), cameras, sun + sky

WORK = folder written by tools/bake/export.cjs (scene.json + tex/). OUT = public/bake (web files) or a scratch folder.
Axes: three (X, Y up, Z) -> Blender (X, -Z, Y). Units are metres on both sides.
"""
import json, math, os, sys, time, base64
import numpy as np
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RS = json.load(open(os.path.join(ROOT, 'data', 'render-settings.json')))
CMD, WORK, OUT = sys.argv[1], os.path.abspath(sys.argv[2]), os.path.abspath(sys.argv[3])  # Blender resolves relative output paths itself
os.makedirs(OUT, exist_ok=True)
LAT = math.radians(RS['site']['lat_deg'])


def log(*a):
    print('[bake]', *a, flush=True)


# ---------------- sun (same formula as src/app/lighting.ts sunAt) ----------------
def sun_three(h, doy):
    dec = math.radians(-23.44) * math.cos(2 * math.pi / 365 * (doy + 10))
    ha = math.radians(15 * (h - 12))
    se = math.sin(LAT) * math.sin(dec) + math.cos(LAT) * math.cos(dec) * math.cos(ha)
    el = math.asin(se)
    az = math.acos(max(-1, min(1, (math.sin(dec) - se * math.sin(LAT)) / (math.cos(el) * math.cos(LAT)))))
    if ha > 0:
        az = 2 * math.pi - az
    return el, (-math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el))


def t2b(v):
    return (v[0], -v[2], v[1])


EL, SUN3 = sun_three(RS['sun']['hour'], RS['sun']['doy'])
SUNB = t2b(SUN3)


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip('#')
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


# ---------------- scene setup ----------------
def use_gpu():
    """Env DEVICE: AUTO (default: OPTIX, then CUDA/HIP/ONEAPI/METAL, else CPU), CPU, or one backend name.
    Must run after read_factory_settings, which resets the Cycles preferences."""
    want = os.environ.get('DEVICE', 'AUTO').upper()
    if want == 'CPU':
        return 'CPU'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    order = ['OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'] if want == 'AUTO' else [want]
    for backend in order:
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if not gpus:
            continue
        for d in prefs.devices:
            d.use = d.type == backend
        log('device', backend, ', '.join(d.name for d in gpus))
        return 'GPU'
    if want != 'AUTO':
        raise SystemExit(f'DEVICE={want}: no such GPU backend/device')
    log('device CPU (no GPU found)')
    return 'CPU'


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = use_gpu()
    sc.cycles.use_light_tree = True
    sc.render.threads_mode = 'AUTO'
    sc.view_settings.view_transform = RS['tone']['view']
    sc.view_settings.look = 'None' if RS['tone']['look'] == 'None' else RS['tone']['look']
    sc.unit_settings.system = 'METRIC'
    return sc


def make_world(sc, disc=False, strength=1.0):
    w = bpy.data.worlds.new('sky')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    sky = nt.nodes.new('ShaderNodeTexSky')
    S = RS['sky']
    sky.sky_type = S['type']
    sky.sun_disc = disc
    sky.sun_elevation = EL
    sky.sun_rotation = math.atan2(SUNB[0], SUNB[1])  # measured: 0 -> sun toward +Y, 90deg -> +X
    sky.altitude = S['altitude_m']
    sky.air_density = S['air']
    sky.aerosol_density = S['aerosol']
    sky.ozone_density = S['ozone']
    bg = nt.nodes['Background']
    bg.inputs['Strength'].default_value = strength
    nt.links.new(sky.outputs[0], bg.inputs[0])
    return w


def equirect(sc, w, h, path, samples=16):
    cam = bpy.data.cameras.new('pano')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('pano', cam)
    sc.collection.objects.link(co)
    # three's equirect: u=0.5 looks at -Z(three) = +Y(Blender) ... we orient so the centre looks at Blender +Y? see note below
    co.rotation_euler = (math.pi / 2, 0, math.pi / 2)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.exposure = 0
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]  # top row first
    bpy.data.images.remove(im)
    bpy.data.objects.remove(co)
    return px


def pano_dirs(w, h):
    """Unit direction (Blender axes) of each pixel of the equirect rendered by `equirect`, plus solid angle."""
    v = (np.arange(h) + 0.5) / h
    u = (np.arange(w) + 0.5) / w
    lat = (0.5 - v) * math.pi
    lon = (u - 0.5) * 2 * math.pi
    LON, LAT_ = np.meshgrid(lon, lat)
    return LON, LAT_, (2 * math.pi / w) * (math.pi / h) * np.cos(LAT_)


def write_hdr(path, img):
    """Radiance .hdr (RGBE, flat scanlines) for THREE.HDRLoader."""
    h, w, _ = img.shape
    mx = img.max(axis=2)
    e = np.where(mx > 1e-32, np.floor(np.log2(np.maximum(mx, 1e-32))) + 1, 0)
    sc_ = np.where(mx > 1e-32, 256.0 / np.power(2.0, e), 0)
    rgb = np.clip(img * sc_[..., None], 0, 255).astype(np.uint8)
    ex = np.where(mx > 1e-32, e + 128, 0).astype(np.uint8)
    rgbe = np.concatenate([rgb, ex[..., None]], axis=2)
    with open(path, 'wb') as f:
        f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n')
        f.write(f'-Y {h} +X {w}\n'.encode())
        f.write(rgbe.tobytes())


def cmd_sky():
    sc = reset()
    W, Hh = 2048, 1024  # measured at this size; the web HDRI is written at half size
    w0 = make_world(sc, disc=False)
    a = equirect(sc, W, Hh, os.path.join(WORK, 'sky_nodisc.exr'))
    sc.world = make_world(sc, disc=True)
    b = equirect(sc, W, Hh, os.path.join(WORK, 'sky_disc.exr'), samples=64)
    LON, LATG, dA = pano_dirs(W, Hh)
    # camera rotation (pi/2, 0, pi/2): image centre looks toward Blender -X?  derive the true mapping from the disc
    diff = np.clip(b - a, 0, None).sum(axis=2)
    iy, ix = np.unravel_index(np.argmax(diff), diff.shape)
    lon_s, lat_s = LON[iy, ix], LATG[iy, ix]
    log('disc pixel', ix, iy, 'lat', math.degrees(lat_s), 'expected elevation', math.degrees(EL))
    # irradiance on a horizontal plane from the sky (no disc), and normal irradiance from the disc
    up = np.sin(LATG)
    lum = a @ np.array([0.2126, 0.7152, 0.0722])
    E_sky = float((lum * up * dA)[up > 0].sum())
    E_sky_rgb = [float((a[..., c] * up * dA)[up > 0].sum()) for c in range(3)]
    disc = np.clip(b - a, 0, None)
    E_sun_rgb = [float((disc[..., c] * dA).sum()) for c in range(3)]
    E_sun = 0.2126 * E_sun_rgb[0] + 0.7152 * E_sun_rgb[1] + 0.0722 * E_sun_rgb[2]
    sun_col = [c / max(E_sun, 1e-9) for c in E_sun_rgb]
    log('E_sky horizontal', E_sky, 'E_sun normal', E_sun, 'sun colour', sun_col)
    # Resample to three's equirect layout: u = atan2(z, x)/2pi + 0.5, row 0 = straight up (HDRLoader flips Y).
    hu = (np.arange(W) + 0.5) / W
    hv = (np.arange(Hh) + 0.5) / Hh
    U, V = np.meshgrid(hu, hv)
    phi = (U - 0.5) * 2 * math.pi
    lat = (0.5 - V) * math.pi
    dx, dz, dy = np.cos(lat) * np.cos(phi), np.cos(lat) * np.sin(phi), np.sin(lat)
    bx, by, bz = dx, -dz, dy  # three -> Blender
    blat = np.arcsin(np.clip(bz, -1, 1))
    sy = np.clip(((0.5 - blat / math.pi) * Hh).astype(int), 0, Hh - 1)
    best = None
    for sgn in (1, -1):  # the pano camera's longitude direction is found from where the disc lands
        off = lon_s - sgn * math.atan2(SUNB[1], SUNB[0])
        blon = sgn * np.arctan2(by, bx) + off
        sx = np.clip(((((blon / (2 * math.pi)) + 0.5) % 1.0) * W).astype(int), 0, W - 1)
        d2 = diff[sy, sx]
        jy, jx = np.unravel_index(np.argmax(d2), d2.shape)
        got = (dx[jy, jx], dy[jy, jx], dz[jy, jx])
        dot = sum(g * s_ for g, s_ in zip(got, SUN3))
        log('sgn', sgn, 'disc after remap . sun =', round(float(dot), 5))
        if best is None or dot > best[0]:
            best = (dot, a[sy, sx])
    out = best[1]
    # ground below the horizon: dark warm earth (the site has its own ground mesh; this only feeds reflections)
    small = out.reshape(Hh // 2, 2, W // 2, 2, 3).mean(axis=(1, 3))
    write_hdr(os.path.join(OUT, 'sky.hdr'), small.astype(np.float32))
    # white balance gains (linear sRGB) measured from Blender's own view transform
    wb = {}
    for kind in ('exterior', 'interior'):
        wb[kind] = measure_wb(RS['white_balance'][kind + '_k'])
    info = {
        'sun_dir_three': SUN3, 'sun_el_deg': math.degrees(EL), 'sun_strength': E_sun, 'sun_color_lin': sun_col,
        'sky_irr_horizontal': E_sky, 'sky_irr_rgb': E_sky_rgb, 'wb_gain': wb, 'hdr': 'sky.hdr',
        'check_disc_lat_deg': math.degrees(lat_s),
    }
    json.dump(info, open(os.path.join(OUT, 'sky.json'), 'w'), indent=1)
    log(json.dumps(info))


def measure_wb(k):
    """Per-channel gain Blender applies for a camera white point of k kelvin (Standard view, linear readback)."""
    sc = reset()
    w = bpy.data.worlds.new('flat'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.18, 0.18, 0.18, 1)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    sc.render.resolution_x = sc.render.resolution_y = 4
    sc.cycles.samples = 1
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    res = []
    for on in (False, True):
        sc.view_settings.use_white_balance = on
        sc.view_settings.white_balance_temperature = k
        p = os.path.join(WORK, f'wb_{int(on)}.png')
        sc.render.image_settings.file_format = 'PNG'
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(p); px = np.array(im.pixels[:]).reshape(-1, 4)[0, :3]; bpy.data.images.remove(im)
        res.append([srgb_to_lin(float(c)) for c in px])
    g = [res[1][i] / max(res[0][i], 1e-6) for i in range(3)]
    y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]
    return [x / y for x in g]


# ---------------- house ----------------
def dec(s, dt):
    return np.frombuffer(base64.b64decode(s), dtype=dt)


_mats = {}
_imgs = {}


def material(m):
    key = json.dumps(m, sort_keys=True)
    if key in _mats:
        return _mats[key]
    mt = bpy.data.materials.new('m%d' % len(_mats))
    mt.use_nodes = True
    nt = mt.node_tree
    bsdf = nt.nodes['Principled BSDF']
    out = nt.nodes['Material Output']
    col = hex_lin(m['color'])
    bsdf.inputs['Base Color'].default_value = (*col, 1)
    bsdf.inputs['Roughness'].default_value = float(m['rough'])
    bsdf.inputs['Metallic'].default_value = float(m['metal'])
    if m.get('map'):
        p = os.path.join(WORK, 'tex', m['map'] + '.jpg')
        if os.path.exists(p):
            img = _imgs.get(p) or bpy.data.images.load(p)
            _imgs[p] = img
            tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; tx.interpolation = 'Linear'
            uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
            nt.links.new(uvn.outputs[0], tx.inputs[0])
            if col != (1.0, 1.0, 1.0):
                mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
                mix.inputs['Factor'].default_value = 1
                nt.links.new(tx.outputs['Color'], mix.inputs[6]); mix.inputs[7].default_value = (*col, 1)
                nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
            else:
                nt.links.new(tx.outputs['Color'], bsdf.inputs['Base Color'])
    op = float(m['opacity'])
    if m['type'] == 'MeshBasicMaterial':
        em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (*col, 1); em.inputs[1].default_value = 0.0
        df = nt.nodes.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value = (*col, 1)
        nt.links.new(df.outputs[0], out.inputs['Surface'])
    elif op < 0.95:
        # thin architectural glass / sheer fabric: transparent (passes shadow rays) mixed with the surface by opacity
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        tint = tuple(0.55 + 0.45 * c for c in col) if float(m['rough']) < 0.3 else (1, 1, 1)
        tr.inputs[0].default_value = (*tint, 1)
        mix = nt.nodes.new('ShaderNodeMixShader')
        fac = op if float(m['rough']) > 0.3 else min(0.25, op * 0.5)
        mix.inputs[0].default_value = fac
        if float(m['rough']) < 0.3:
            gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.02
            nt.links.new(gl.outputs[0], mix.inputs[2])
        else:
            nt.links.new(bsdf.outputs[0], mix.inputs[2])
        nt.links.new(tr.outputs[0], mix.inputs[1])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    _mats[key] = mt
    return mt


def build_house(with_furniture=True):
    S = json.load(open(os.path.join(WORK, 'scene.json')))
    objs = []
    for m in S['meshes']:
        if m['layer'] == 'FURN' and not with_furniture:  # loose furniture moves: never in the bake
            continue
        P = dec(m['pos'], np.float32).reshape(-1, 3)
        N = dec(m['nrm'], np.float32).reshape(-1, 3)
        I = dec(m['idx'], np.uint32).reshape(-1, 3)
        V = np.stack([P[:, 0], -P[:, 2], P[:, 1]], axis=1)
        NB = np.stack([N[:, 0], -N[:, 2], N[:, 1]], axis=1)
        me = bpy.data.meshes.new(m['key'])
        me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
        me.loops.add(I.size); me.loops.foreach_set('vertex_index', I.ravel().astype(np.int32))
        me.polygons.add(len(I)); me.polygons.foreach_set('loop_start', np.arange(0, I.size, 3, dtype=np.int32))
        me.update(calc_edges=True)
        me.validate(clean_customdata=False)
        if len(me.vertices) != len(V):
            log('vertex count changed by validate', m['key'], len(V), len(me.vertices))
        me.normals_split_custom_set_from_vertices(NB)
        if m.get('uv'):
            UV = dec(m['uv'], np.float32).reshape(-1, 2)
            uvl = me.uv_layers.new(name='UVMap')
            li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
            uvl.data.foreach_set('uv', UV[li].ravel())
        me.materials.append(material(m['mat']))
        ob = bpy.data.objects.new(m['key'], me)
        ob['bake'] = bool(m['bake']); ob['nv'] = int(m['nv']); ob['layer'] = m['layer']
        bpy.context.scene.collection.objects.link(ob)
        objs.append(ob)
    log('built', len(objs), 'objects')
    return objs, S


def add_sun(sc, sky):
    ld = bpy.data.lights.new('sun', 'SUN')
    ld.energy = sky['sun_strength']
    ld.color = tuple(sky['sun_color_lin'])
    ld.angle = math.radians(0.545)
    ob = bpy.data.objects.new('sun', ld)
    from mathutils import Vector
    ob.rotation_euler = Vector(SUNB).to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(ob)
    return ob


def add_camera(sc, c):
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'HORIZONTAL'
    cam.angle = math.radians(c['fov_h'])
    cam.clip_start = 0.05; cam.clip_end = 300
    ob = bpy.data.objects.new('cam', cam)
    p = (c['pos'][0] / 1000, -c['pos'][1] / 1000, c['eye'] / 1000)
    t = (c['look'][0] / 1000, -c['look'][1] / 1000, c.get('look_eye', c['eye']) / 1000)
    from mathutils import Vector
    ob.location = p
    ob.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(ob)
    sc.camera = ob
    return ob


def cmd_render(name):
    sky = json.load(open(os.path.join(OUT, 'sky.json')))
    sc = reset()
    make_world(sc, disc=False)
    add_sun(sc, sky)
    build_house(with_furniture=True)
    c = RS['cameras'][name]
    kind = c['kind']
    add_camera(sc, c)
    sc.render.resolution_x, sc.render.resolution_y = c['w'], c['h']
    sc.render.resolution_percentage = int(os.environ.get('PCT', '100'))
    sc.cycles.samples = int(os.environ.get('SPP', RS['samples'][kind]))
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = RS['samples']['denoise']
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.sample_clamp_indirect = 10.0 * sky['sun_strength'] / 3
    sc.view_settings.view_transform = RS['tone']['view']
    sc.view_settings.exposure = RS['exposure'][kind + '_ev']
    sc.view_settings.use_white_balance = True
    sc.view_settings.white_balance_temperature = RS['white_balance'][kind + '_k']
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_depth = '8'
    sc.render.filepath = os.path.join(OUT, f'blender_{name}.png')
    t = time.time()
    bpy.ops.render.render(write_still=True)
    log('rendered', name, 'in', round(time.time() - t), 's ->', sc.render.filepath)


def cmd_bake():
    sky = json.load(open(os.path.join(OUT, 'sky.json')))
    sc = reset()
    make_world(sc, disc=False)
    sun = add_sun(sc, sky)
    objs, S = build_house(with_furniture=False)
    targets = [o for o in objs if o['bake']]
    only = os.environ.get('ONLY')
    if only:
        targets = [o for o in targets if o.name.startswith(only)]
    for o in targets:
        a = o.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = a
    sc.render.bake.target = 'VERTEX_COLORS'
    sc.cycles.samples = int(os.environ.get('SPP', RS['samples']['bake']))
    sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 1
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.sample_clamp_indirect = 0
    bpy.ops.object.select_all(action='DESELECT')
    for o in targets:
        o.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]

    def grab():
        res = {}
        for o in targets:
            arr = np.empty(len(o.data.vertices) * 4, dtype=np.float32)
            o.data.color_attributes['bake'].data.foreach_get('color', arr)
            res[o.name] = arr.reshape(-1, 4).copy()
        return res

    t = time.time()
    # pass A: sky only, direct + indirect (everything the browser's sun lamp does not provide)
    sun.hide_render = True
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    A = grab(); log('pass A (sky) done', round(time.time() - t), 's')
    # pass B: sun only, indirect (bounce of the sun)
    sun.hide_render = False
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'}, target='VERTEX_COLORS')
    B = grab(); log('pass B (sun bounce) done', round(time.time() - t), 's')
    # pass C: ambient occlusion
    sc.world.light_settings.distance = RS['bake']['ao_distance_m']
    sc.cycles.samples = max(32, sc.cycles.samples // 4)
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    C = grab(); log('pass C (AO) done', round(time.time() - t), 's')

    def dilate(o, v):
        # vertices buried in other geometry (floor edges under walls, plinths) bake black; give them their
        # visible neighbours' value so triangles reaching into a wall do not smear a dark band (texture 'margin').
        me = o.data
        E = np.empty(len(me.edges) * 2, dtype=np.int32); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2)
        bad = (v[:, :3].sum(1) <= 1e-6) & (v[:, 3] <= 0.02)
        for _ in range(12):
            if not bad.any():
                break
            acc = np.zeros((len(v), 4)); cnt = np.zeros(len(v))
            for a_, b_ in ((0, 1), (1, 0)):
                ok = bad[E[:, a_]] & ~bad[E[:, b_]]
                np.add.at(acc, E[ok, a_], v[E[ok, b_]]); np.add.at(cnt, E[ok, a_], 1)
            fix = cnt > 0
            v[fix] = acc[fix] / cnt[fix, None]
            bad &= ~fix
        return v

    order = [m for m in S['meshes'] if m['bake'] and m['key'] in A]
    chunks, index, off = [], [], 0
    for m in order:
        rgb = A[m['key']][:, :3] + B[m['key']][:, :3]
        ao = C[m['key']][:, :1]
        v = dilate(bpy.data.objects[m['key']], np.concatenate([rgb, ao], axis=1)).astype(np.float16)
        chunks.append(v.ravel())
        index.append({'key': m['key'], 'nv': int(m['nv']), 'off': off})
        off += int(m['nv'])
    data = np.concatenate(chunks)
    data.tofile(os.path.join(WORK, 'house-bake-f16.bin'))
    meta = {'meshes': index, 'sky': sky, 'samples': sc.cycles.samples, 'settings': RS['sun'],
            'built': time.strftime('%Y-%m-%d %H:%M')}
    json.dump(meta, open(os.path.join(WORK, 'house-bake-f16.json'), 'w'))
    encode(data, meta)
    log('wrote', off, 'vertices in', round(time.time() - t), 's')


SMOOTH_IT = int(os.environ.get('SMOOTH', '6'))


def smooth(v, meta):
    """Denoise: average each vertex with its edge neighbours (same welded mesh, so hard edges stay apart).
    Monte Carlo noise at 128 samples/vertex shows as blotches indoors; 6 passes blur light over ~0.5 m."""
    S = json.load(open(os.path.join(WORK, 'scene.json')))
    M = {m['key']: m for m in S['meshes']}
    out = v.copy()
    for e in meta['meshes']:
        I = dec(M[e['key']]['idx'], np.uint32).reshape(-1, 3).astype(np.int64)
        E = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
        E = np.concatenate([E, E[:, ::-1]])
        x = out[e['off']:e['off'] + e['nv']]
        live = x[:, 3] > 0.02
        for _ in range(SMOOTH_IT):
            acc = np.zeros_like(x); cnt = np.zeros(len(x))
            ok = live[E[:, 1]]
            np.add.at(acc, E[ok, 0], x[E[ok, 1]]); np.add.at(cnt, E[ok, 0], 1)
            m = (cnt > 0) & live
            x[m] = 0.5 * x[m] + 0.5 * acc[m] / cnt[m, None]
        out[e['off']:e['off'] + e['nv']] = x
    return out


ENC = {'type': 'log8', 'min': -9, 'stops': 14}


def encode(data=None, meta=None):
    """4 bytes per vertex: RGB = log2 irradiance/pi in 1/18-stop steps over [2^-9, 2^5] (0 = black), A = AO 0..255."""
    if data is None:
        data = np.fromfile(os.path.join(WORK, 'house-bake-f16.bin'), dtype=np.float16)
        meta = json.load(open(os.path.join(WORK, 'house-bake-f16.json')))
    v = data.astype(np.float32).reshape(-1, 4)
    v = smooth(v, meta)
    rgb = v[:, :3]
    q = np.where(rgb > 0, np.round((np.log2(np.maximum(rgb, 2.0 ** ENC['min'])) - ENC['min']) / ENC['stops'] * 254) + 1, 0)
    a = np.round(np.clip(v[:, 3], 0, 1) * 255)
    out = np.concatenate([np.clip(q, 0, 255), a[:, None]], axis=1).astype(np.uint8)
    out.tofile(os.path.join(OUT, 'house-bake.bin'))
    meta = dict(meta); meta['enc'] = ENC
    json.dump(meta, open(os.path.join(OUT, 'house-bake.json'), 'w'))
    log('encoded', len(v), 'vertices,', out.nbytes, 'bytes')


# ---------------- area scenes for product renders (.blend you open in Blender) ----------------
# box: plan mm [x0, y0, x1, y1] + z mm [z0, z1] of geometry kept (a margin around the room so light still enters the
# way it does in the house); cameras in plan mm like data/render-settings.json; mark = where the new piece goes.
SCENES = {
    'mezzanine': {
        'title': 'ชั้นลอย (mz_study) · ผนังทิศตะวันตกที่ยังไม่มีบิลท์อิน',
        'box': [3000, 7500, 13000, 17000], 'z': [-200, 9500],
        'floor_mm': 3280,
        'ev': -0.3,  # bright: two-storey glass to the south (D17) beside the wall
        'mark': {'name': 'NEW_FURNITURE_west_wall', 'at': [10690, 10910], 'note': 'ผิวผนังด้านใน x=10.70 m, ช่วง y 9.68 to 12.14 m, พื้น +3.28'},
        'cameras': {
            'cam_wall_front': {'pos': [6400, 10910], 'look': [10700, 10910], 'eye': 4830, 'look_eye': 4580, 'fov_h': 62, 'w': 1600, 'h': 1100},
            'cam_wall_angle': {'pos': [7000, 10000], 'look': [10700, 11500], 'eye': 4850, 'look_eye': 4500, 'fov_h': 70, 'w': 1600, 'h': 1100},
            'cam_wide': {'pos': [6200, 11900], 'look': [10700, 10600], 'eye': 4950, 'look_eye': 4500, 'fov_h': 84, 'w': 1600, 'h': 1100},
        },
    },
    # dining room (fl1_dining, floor +0.40, ceiling +3.30): built-in 18 on the south wall, sliding glass west, open to living east.
    # The current loose dining set is dropped and a new one is built in collection 'New dining set' (tools/bake/furniture_blend.py).
    'dining': {
        'title': 'ห้องทานข้าว (fl1_dining) · โต๊ะ 2000x1000 + อาร์มแชร์ 6 ตัว ไม้วอลนัทเข้ม',
        'box': [-2500, 0, 8100, 8600], 'z': [-200, 3700],
        'floor_mm': 400,
        'ev': 0.0,
        'drop_furn': [100, 2500, 3850, 6300],
        'mark': {'name': 'TABLE_CENTRE', 'at': [1900, 4125], 'note': 'กลางโต๊ะใต้โคมแขวน lt_28 (E-11) พื้น +0.40 ฝ้า +3.30 หน้าตู้บิ้วอิน 18 อยู่ที่ plan y 5.70'},
        'dining_set': {'table': {'at': [1900, 4125], 'w': 2000, 'd': 1000, 'h': 750},
                       'chairs': [[1250, 3395, 0], [1900, 3395, 0], [2550, 3395, 0], [1250, 4855, 180], [1900, 4855, 180], [2550, 4855, 180]],
                       'pendant': {'at': [1900, 4125], 'ceiling': 3300, 'drop': 1360, 'len': 1500}},
        'cameras': {
            'cam_from_living': {'pos': [5300, 3150], 'look': [600, 4700], 'eye': 1950, 'look_eye': 1300, 'fov_h': 72, 'w': 1600, 'h': 1100},
            'cam_to_builtin': {'pos': [1900, 2650], 'look': [1900, 6000], 'eye': 1900, 'look_eye': 1350, 'fov_h': 84, 'w': 1600, 'h': 1100},
            'cam_from_glass': {'pos': [350, 2750], 'look': [3400, 5300], 'eye': 1900, 'look_eye': 1300, 'fov_h': 80, 'w': 1600, 'h': 1100},
            'cam_top': {'pos': [3700, 2750], 'look': [1900, 4125], 'eye': 3150, 'look_eye': 600, 'fov_h': 70, 'w': 1600, 'h': 1100},
            'cam_chair': {'pos': [3350, 2950], 'look': [2500, 3500], 'eye': 1350, 'look_eye': 850, 'fov_h': 48, 'w': 1100, 'h': 1400},
        },
    },
}


# owner's shortlist (Dec 2026): curved-arm chair, cream seat; tables Linden / Taper / Linea at 2400 x 1000 (catalogue size)
SCENES['dining_options'] = dict(SCENES['dining'], **{
    'title': 'ห้องทานข้าว (fl1_dining) · โต๊ะ 6 แบบ (Linden Taper Linea Atlas Nord Haven) 2400x1000 x เก้าอี้ 2 แบบ (Curve Classic) เบาะครีม ไม้วอลนัทเข้ม',
    'dining_set': {'table': {'at': [1900, 4125], 'w': 2400, 'd': 1000, 'h': 750},
                   'tables': {'Linden': 'table_linden', 'Taper': 'table_taper', 'Linea': 'table_linea',
                              'Atlas': 'table_atlas', 'Nord': 'table_nord', 'Haven': 'table_haven'},
                   'chair_sets': {'Curve': 'armchair_curve', 'Classic': 'armchair_classic'}, 'seat_mat': 'seat_fabric_cream', 'seat_rgb': [226, 219, 204],
                   'chairs': [[1200, 3395, 0], [1900, 3395, 0], [2600, 3395, 0], [1200, 4855, 180], [1900, 4855, 180], [2600, 4855, 180]],
                   'pendant': {'at': [1900, 4125], 'ceiling': 3300, 'drop': 1360, 'len': 1500}},
    'cameras': dict(SCENES['dining']['cameras'], cam_side={'pos': [3750, 2700], 'look': [1500, 4500], 'eye': 1500, 'look_eye': 900, 'fov_h': 72, 'w': 1600, 'h': 1100},
                    cam_wide={'pos': [4600, 2950], 'look': [1300, 4500], 'eye': 1650, 'look_eye': 850, 'fov_h': 76, 'w': 1600, 'h': 1100},
                    cam_wide_b={'pos': [5300, 3000], 'look': [1200, 4500], 'eye': 1650, 'look_eye': 850, 'fov_h': 74, 'w': 1600, 'h': 1100}),
    'variant_cams': ['cam_side', 'cam_wide'],
})


def build_dining_set(A, coll):
    import importlib.util
    spec = importlib.util.spec_from_file_location('furniture_blend', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'furniture_blend.py'))
    F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
    D = A['dining_set']; fz = A['floor_mm'] / 1000
    wd = F.wood()
    st = F.felt(D.get('seat_mat', 'seat_felt_green'), tuple(D.get('seat_rgb', (74, 88, 52))))
    t = D['table']
    tables = D.get('tables') or {'Dining table': 'dining_table'}
    for i, (tname, fn) in enumerate(tables.items()):
        tc = coll if len(tables) == 1 else bpy.data.collections.new('Table ' + tname)
        if tc is not coll:
            coll.children.link(tc)
            if i:
                tc.hide_render = True; tc.hide_viewport = True   # one table at a time: toggle the collections
        tb = getattr(F, fn)(wd, t['w'] / 1000, t['d'] / 1000, t['h'] / 1000, name='Table ' + tname)
        tb.location = (t['at'][0] / 1000, -t['at'][1] / 1000, fz); tc.objects.link(tb)
    sets = D.get('chair_sets') or {'': D.get('chair', 'armchair_bentwood')}
    for k, (cname, fn) in enumerate(sets.items()):
        cc = coll if len(sets) == 1 else bpy.data.collections.new('Chairs ' + cname)
        if cc is not coll:
            coll.children.link(cc)
            if k:
                cc.hide_render = True; cc.hide_viewport = True
        proto = None
        for i, (x, y, rot) in enumerate(D['chairs']):
            nm = ('Armchair ' + cname).strip()
            if proto is None:
                proto = getattr(F, fn)(wd, st, name=nm); ob = proto
            else:
                ob = proto.copy(); ob.name = f'{nm}.{i:03d}'   # linked duplicate: edit one mesh, all chairs follow
            ob.location = (x / 1000, -y / 1000, fz); ob.rotation_euler = (0, 0, math.radians(rot))
            cc.objects.link(ob)
    p = D['pendant']
    pd = F.linear_pendant(wd, p['len'] / 1000, p['drop'] / 1000)
    pd.location = (p['at'][0] / 1000, -p['at'][1] / 1000, p['ceiling'] / 1000); coll.objects.link(pd)
    ld = bpy.data.lights.new('pendant_led', 'AREA'); ld.shape = 'RECTANGLE'
    ld.size = p['len'] / 1000 - 0.06; ld.size_y = 0.024; ld.energy = 25; ld.color = (1.0, 0.78, 0.55)
    lo = bpy.data.objects.new('pendant_led', ld)
    lo.location = (p['at'][0] / 1000, -p['at'][1] / 1000, (p['ceiling'] - p['drop']) / 1000 - 0.006); coll.objects.link(lo)
    log('dining set: table', t['w'], 'x', t['d'], ',', len(D['chairs']), 'chairs, pendant')


def cmd_scene(name):
    from mathutils import Vector
    A = SCENES[name]
    sky = json.load(open(os.path.join(OUT if os.path.exists(os.path.join(OUT, 'sky.json')) else os.path.join(ROOT, 'public', 'bake'), 'sky.json')))
    sc = reset()
    make_world(sc, disc=False)
    sun = add_sun(sc, sky)
    S = json.load(open(os.path.join(WORK, 'scene.json')))
    x0, y0, x1, y1 = [v / 1000 for v in A['box']]; z0, z1 = [v / 1000 for v in A['z']]
    cols = {}

    def col(n):
        if n not in cols:
            c = bpy.data.collections.new(n); sc.collection.children.link(c); cols[n] = c
        return cols[n]

    kept = 0
    for m in S['meshes']:
        P = dec(m['pos'], np.float32).reshape(-1, 3)
        N = dec(m['nrm'], np.float32).reshape(-1, 3)
        I = dec(m['idx'], np.uint32).reshape(-1, 3)
        C = P[I].mean(axis=1)  # three coords: x, y(up), z(plan y)
        keep = (C[:, 0] > x0) & (C[:, 0] < x1) & (C[:, 2] > y0) & (C[:, 2] < y1) & (C[:, 1] > z0) & (C[:, 1] < z1)
        if m['layer'] == 'CTX':
            keep[:] = True  # context ground disc stays whole
        if m['layer'] == 'FURN' and A.get('drop_furn'):
            fx0, fy0, fx1, fy1 = [v / 1000 for v in A['drop_furn']]
            keep &= ~((C[:, 0] > fx0) & (C[:, 0] < fx1) & (C[:, 2] > fy0) & (C[:, 2] < fy1))
        if not keep.any():
            continue
        I = I[keep]
        used, inv = np.unique(I.ravel(), return_inverse=True)
        I = inv.reshape(-1, 3)
        P, N = P[used], N[used]
        V = np.stack([P[:, 0], -P[:, 2], P[:, 1]], axis=1)
        NB = np.stack([N[:, 0], -N[:, 2], N[:, 1]], axis=1)
        me = bpy.data.meshes.new(m['key'])
        me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
        me.loops.add(I.size); me.loops.foreach_set('vertex_index', I.ravel().astype(np.int32))
        me.polygons.add(len(I)); me.polygons.foreach_set('loop_start', np.arange(0, I.size, 3, dtype=np.int32))
        me.update(calc_edges=True); me.validate(clean_customdata=False)
        me.normals_split_custom_set_from_vertices(NB)
        if m.get('uv'):
            UV = dec(m['uv'], np.float32).reshape(-1, 2)[used]
            uvl = me.uv_layers.new(name='UVMap')
            li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
            uvl.data.foreach_set('uv', UV[li].ravel())
        me.materials.append(material(m['mat']))
        ob = bpy.data.objects.new(m['key'], me)
        layer = m['layer']
        cname = 'Loose furniture (current layout)' if layer == 'FURN' else 'Ground' if layer == 'CTX' else 'House ' + layer.split('|')[0]
        col(cname).objects.link(ob)
        kept += 1
    log('scene', name, 'kept', kept, 'meshes')
    # lights and cameras
    lc = col('Lights + cameras')
    sc.collection.objects.unlink(sun); lc.objects.link(sun)
    first = None
    for cn, c in A['cameras'].items():
        ob = add_camera(sc, c); ob.name = cn; ob.data.name = cn
        sc.collection.objects.unlink(ob); lc.objects.link(ob)
        first = first or ob
    sc.camera = first
    if A.get('dining_set'):
        build_dining_set(A, col('New dining set'))
    mk = A['mark']
    e = bpy.data.objects.new(mk['name'], None); e.empty_display_type = 'ARROWS'; e.empty_display_size = 0.5
    e.location = (mk['at'][0] / 1000, -mk['at'][1] / 1000, A['floor_mm'] / 1000); e['note'] = mk['note']
    lc.objects.link(e)
    # render settings: interior exposure + white balance from data/render-settings.json, Cycles + denoise
    c0 = next(iter(A['cameras'].values())); sc.render.resolution_x, sc.render.resolution_y = c0['w'], c0['h']
    sc.cycles.samples = RS['samples']['interior']
    sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 4; sc.cycles.glossy_bounces = 3; sc.cycles.transparent_max_bounces = 16
    sc.cycles.sample_clamp_indirect = 10.0 * sky['sun_strength'] / 3
    sc.view_settings.view_transform = RS['tone']['view']
    sc.view_settings.exposure = A.get('ev', RS['exposure']['interior_ev'])
    sc.view_settings.use_white_balance = True
    sc.view_settings.white_balance_temperature = RS['white_balance']['interior_k']
    sc.frame_end = 1
    sc['about'] = (A['title'] + ' | sun ' + str(RS['sun']) + ' | units: metres, Blender X = plan x, Blender Y = -plan y, Z = height')
    bpy.ops.file.pack_all()
    path = os.path.join(OUT, f'{name}.blend')
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    log('saved', path, round(os.path.getsize(path) / 1e6, 1), 'MB')
    if os.environ.get('PREVIEW'):
        sc.cycles.samples = int(os.environ.get('SPP', '64'))
        sc.render.resolution_percentage = int(os.environ.get('PCT', '50'))
        sc.render.image_settings.file_format = 'PNG'
        tcols = [c for c in bpy.data.collections if c.name.startswith('Table ')]
        ccols = [c for c in bpy.data.collections if c.name.startswith('Chairs ')] or [None]
        only = os.environ.get('ONLY', '')
        if tcols and A.get('variant_cams'):
            for ch in ccols:
                for o in ccols:
                    if o: o.hide_render = o is not ch
                for c in tcols:
                    tag = c.name[6:].lower() + ('_' + ch.name[7:].lower() if ch else '')
                    if only and only not in tag:
                        continue
                    for o in tcols:
                        o.hide_render = o is not c
                    for cn in [x for x in os.environ.get('VCAMS', ','.join(A['variant_cams'])).split(',') if x]:
                        sc.camera = bpy.data.objects[cn]
                        sc.render.filepath = os.path.join(OUT, f"{name}_{tag}_{cn}.png")
                        t = time.time(); bpy.ops.render.render(write_still=True); log('preview', tag, cn, round(time.time() - t), 's')
                # chair close-up for this chair
                for cn in [x for x in os.environ.get('CAMS', 'cam_chair').split(',') if x]:
                    sc.camera = bpy.data.objects[cn]
                    sc.render.filepath = os.path.join(OUT, f"{name}_{ch.name[7:].lower() if ch else ''}_{cn}.png")
                    t = time.time(); bpy.ops.render.render(write_still=True); log('preview', cn, round(time.time() - t), 's')
            for o in tcols:
                o.hide_render = o is not tcols[0]
            for o in ccols:
                if o: o.hide_render = o is not ccols[0]
            cams = []
        else:
            cams = list(A['cameras'])
        for cn in cams:
            sc.camera = bpy.data.objects[cn]
            sc.render.filepath = os.path.join(OUT, f'{name}_{cn}.png')
            t = time.time(); bpy.ops.render.render(write_still=True); log('preview', cn, round(time.time() - t), 's')

if CMD == 'sky':
    cmd_sky()
elif CMD == 'render':
    cmd_render(sys.argv[4])
elif CMD == 'bake':
    cmd_bake()
elif CMD == 'scene':
    cmd_scene(sys.argv[4])
elif CMD == 'encode':
    encode()
