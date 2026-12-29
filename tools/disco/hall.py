"""Бальный зал затонувшего лайнера для «Последнего танца» (js/disco.js), трассировкой лучей в Blender.

    python3.13 -m venv venv && venv/bin/pip install bpy pillow numpy scipy
    venv/bin/python tools/disco/hall.py <папка для черновиков> [сэмплов] [процент размера]
    venv/bin/python tools/disco/pack.py <папка для черновиков>

Начало координат — середина зеркального шара, 1 единица — 100 px поля, x вправо, y вверх, z к зрителю; камера в (0, 0, EYE)
и видит плоскость z = 0 ровно как поле. Зал снят сухим, воду наливает шейдер (js/disco-gl.js). Снимки: краска (paint), глубина и
окна (aux) и три света по отдельности — море за окнами (sea), бра (lamp) и точка на месте шара (ball): этим снимком игра
умножает пятна от зеркал, поэтому на колоннах и лепнине они лежат честно, с тенями.
"""
import bpy, bmesh
import math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix

CX, CY = 360, 330                       # середина шара, px поля
EYE = 16.0                              # расстояние от камеры до плоскости поля
BOX = (-20, 740, -140, 1600)            # что снято, px поля (x0, x1, y0, y1)
BACK, SIDE, TOP, FLOOR, WATER = -8.0, 5.0, 2.55, -11.3, -5.7   # стены, потолок, пол, уровень воды
GALLERY = -5.15                         # пол галереи: вода не дошла до него ладонь

tau = math.tau


def scene(samples, percent):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r, c = sc.render, sc.cycles
    r.engine = 'CYCLES'
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', samples, True, 0.03
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.glossy_bounces, c.diffuse_bounces, c.transmission_bounces = 6, 3, 4, 2
    c.sample_clamp_indirect, c.blur_glossy = 6, 1.0
    w, h = BOX[1] - BOX[0], BOX[3] - BOX[2]
    r.resolution_x, r.resolution_y, r.resolution_percentage = round(w * 1.6), round(h * 1.6), percent
    r.threads_mode, r.threads = 'FIXED', int(os.environ.get('THREADS', os.cpu_count()))
    sc.view_settings.view_transform = 'Raw'
    f = r.image_settings
    f.file_format, f.color_depth, f.color_mode = 'OPEN_EXR', '16', 'RGBA'
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit, cam.sensor_height, cam.sensor_width = 'VERTICAL', 36, 36
    cam.lens = 36 * EYE / (h / 100)
    cam.shift_y = (CY - (BOX[2] + BOX[3]) / 2) / h
    cam.shift_x = ((BOX[0] + BOX[1]) / 2 - CX) / h
    cam.clip_end = 100
    o = sc.camera = bpy.data.objects.new('cam', cam)
    o.location = (0, 0, EYE)
    sc.collection.objects.link(o)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    return sc


# ---------- Краски ----------
MATS = {}
def mat(name, base, rough=0.6, metal=0.0, grime=0.5, scale=1.0, build=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; N, L = t.nodes, t.links
    p = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Metallic'].default_value, p.inputs['Roughness'].default_value = metal, rough
    geo = N.new('ShaderNodeNewGeometry'); at = geo.outputs['Position']
    def noise(s, detail=6, stretch=(1, 1, 1), rough_=0.6):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L.new(at, mp.inputs[0])
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = s, detail, rough_
        L.new(mp.outputs[0], n.inputs['Vector']); return n.outputs[0]
    def ramp(f, *stops):
        r = N.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
        e[0].position, e[1].position = stops[0][0], stops[-1][0]
        for el, s in ((e[0], stops[0]), (e[1], stops[-1])): el.color = (*(s[1] if hasattr(s[1], '__len__') else (s[1],) * 3), 1)
        for s in stops[1:-1]: e.new(s[0]).color = (*(s[1] if hasattr(s[1], '__len__') else (s[1],) * 3), 1)
        L.new(f, r.inputs[0]); return r.outputs[0]
    def mix(a, b, f, mode='MIX'):
        x = N.new('ShaderNodeMix'); x.data_type, x.blend_type = 'RGBA', mode
        for s, v in ((x.inputs[0], f), (x.inputs[6], a), (x.inputs[7], b)):
            if hasattr(v, 'node'): L.new(v, s)
            else: s.default_value = v if isinstance(v, (int, float)) else (*v, 1)
        return x.outputs[2]
    col = build(N, L, at, noise, ramp, mix) if build else base
    # потёки сверху вниз, пятна сырости, у воды и под ней — водоросли и ил
    streak = ramp(noise(1.5 * scale, 8, (3.2, 0.35, 3.2)), (0.38, 1 - 0.62 * grime), (0.62, 1.0))
    blot = ramp(noise(0.55, 9), (0.35, 1 - 0.55 * grime), (0.6, 1.0))
    col = mix(col, streak, 1.0, 'MULTIPLY'); col = mix(col, blot, 1.0, 'MULTIPLY')
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(at, sep.inputs[0])
    wob = N.new('ShaderNodeMath'); wob.operation = 'MULTIPLY_ADD'; L.new(noise(1.1, 5), wob.inputs[0]); wob.inputs[1].default_value = 1.3; L.new(sep.outputs[1], wob.inputs[2])
    mr = N.new('ShaderNodeMapRange'); mr.inputs[1].default_value, mr.inputs[2].default_value = WATER - 0.2, WATER + 1.1; L.new(wob.outputs[0], mr.inputs[0])
    weed = ramp(noise(4, 8), (0.3, (0.05, 0.085, 0.045)), (0.7, (0.15, 0.2, 0.1)))
    fw = N.new('ShaderNodeMath'); fw.operation = 'MULTIPLY_ADD'; L.new(mr.outputs[0], fw.inputs[0]); fw.inputs[1].default_value = -0.62; fw.inputs[2].default_value = 0.62
    col = mix(col, weed, fw.outputs[0])
    L.new(col, p.inputs['Base Color'])
    b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = 0.35, 0.03
    L.new(noise(7 * scale, 8), b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
    MATS[name] = m
    return m


def paints():
    mat('plaster', (0.50, 0.56, 0.54), 0.75, grime=0.45)
    mat('panel', (0.24, 0.36, 0.38), 0.6, grime=0.5, build=lambda N, L, at, noise, ramp, mix: ramp(noise(2.2, 4), (0.3, (0.17, 0.28, 0.31)), (0.7, (0.28, 0.41, 0.42))))
    mat('gold', (0.86, 0.58, 0.24), 0.42, 0.75, grime=0.55)
    def marble(N, L, at, noise, ramp, mix):
        w = N.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value, w.inputs['Distortion'].default_value, w.inputs['Detail'].default_value, w.inputs['Detail Scale'].default_value = 0.55, 9, 6, 1.6
        w.bands_direction = 'DIAGONAL'; L.new(at, w.inputs['Vector'])
        return ramp(w.outputs[1], (0.0, (0.22, 0.2, 0.22)), (0.10, (0.5, 0.47, 0.46)), (0.35, (0.66, 0.63, 0.6)), (1, (0.72, 0.69, 0.65)))
    mat('marble', (0.7, 0.68, 0.65), 0.28, grime=0.35, build=marble)
    def parquet(N, L, at, noise, ramp, mix):
        mp = N.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (math.pi / 2, 0, math.pi / 4); L.new(at, mp.inputs[0])
        k = N.new('ShaderNodeTexBrick'); L.new(mp.outputs[0], k.inputs['Vector'])
        k.inputs['Scale'].default_value = 1.5; k.inputs['Color1'].default_value = (0.30, 0.17, 0.09, 1); k.inputs['Color2'].default_value = (0.19, 0.10, 0.05, 1); k.inputs['Mortar'].default_value = (0.03, 0.02, 0.015, 1)
        k.inputs['Mortar Size'].default_value = 0.012; k.inputs['Brick Width'].default_value, k.inputs['Row Height'].default_value = 0.9, 0.2
        return k.outputs[0]
    mat('parquet', (0.3, 0.17, 0.09), 0.4, grime=0.5, build=parquet)
    mat('wood', (0.22, 0.10, 0.05), 0.45, grime=0.4)
    mat('sand', (0.42, 0.37, 0.27), 0.9, grime=0.3)
    mat('weed', (0.07, 0.13, 0.05), 0.7, grime=0.2)
    mat('velvet', (0.30, 0.035, 0.06), 0.85, grime=0.4)
    m = bpy.data.materials.new('sea'); m.use_nodes = True   # стекло окон: светится само, рисунок воды — дело шейдера
    m.node_tree.nodes.clear(); e = m.node_tree.nodes.new('ShaderNodeEmission'); o = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    m.node_tree.links.new(e.outputs[0], o.inputs[0]); e.inputs[1].default_value = 0; MATS['sea'] = m
    g = bpy.data.materials.new('globe'); g.use_nodes = True
    g.node_tree.nodes.clear(); e = g.node_tree.nodes.new('ShaderNodeEmission'); o = g.node_tree.nodes.new('ShaderNodeOutputMaterial')
    g.node_tree.links.new(e.outputs[0], o.inputs[0]); e.inputs[1].default_value = 0; MATS['globe'] = g


# ---------- Детали ----------
def obj(name, me, m, smooth=False):
    if m: me.materials.append(MATS[m])
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def box(x0, x1, y0, y1, z0, z1, m, bevel=0.02):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)), verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, abs(x1 - x0) / 3, abs(y1 - y0) / 3, abs(z1 - z0) / 3), segments=2, affect='EDGES')
    me = bpy.data.meshes.new('box'); bm.to_mesh(me); bm.free(); return obj('box', me, m)

def lathe(profile, at, m, n=40, axis=(0, 1, 0), scale=1.0, flutes=0, depth=0.0):
    """Тело вращения: profile — пары (радиус, высота) снизу вверх."""
    vs, fs = [], []
    for r, y in profile:
        for i in range(n):
            a = i / n * tau; k = 1 - depth * (0.5 + 0.5 * math.cos(a * flutes)) if flutes else 1
            vs.append((r * k * math.cos(a) * scale, y * scale, r * k * math.sin(a) * scale))
    for j in range(len(profile) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n; fs.append((a, a + n, b + n, b))
    me = bpy.data.meshes.new('lathe'); me.from_pydata(vs, [], fs); me.update()
    o = obj('lathe', me, m, True); o.location = at
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 1, 0)).rotation_difference(Vector(axis).normalized())
    return o

def outline(points, m, r=0.03, closed=False, bevel_res=3):
    c = bpy.data.curves.new('path', 'CURVE'); c.dimensions, c.bevel_depth, c.bevel_resolution = '3D', r, bevel_res
    s = c.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = closed
    for p, q in zip(s.points, points): p.co = (*q, 1)
    c.materials.append(MATS[m]); o = bpy.data.objects.new('path', c); bpy.context.scene.collection.objects.link(o); return o

def arch(cx, y0, y1, w, n=28):
    """Контур арочного окна: подоконник y0, пята полукруга y1, полуширина w."""
    return [(cx - w, y0), (cx + w, y0), (cx + w, y1)] + [(cx + w * math.cos(a), y1 + w * math.sin(a)) for a in np.linspace(0, math.pi, n)[1:-1]] + [(cx - w, y1)]

def wall(outer, holes, z, depth, m, turn=None, bevel=0.03):
    """Плита с проёмами. Контуры — в её плоскости; turn — куда плоскость повернуть."""
    c = bpy.data.curves.new('wall', 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', depth / 2, bevel, 2
    for pts in [outer, *holes]:
        s = c.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
        for p, q in zip(s.points, pts): p.co = (*q, 0, 1)
    c.materials.append(MATS[m]); o = bpy.data.objects.new('wall', c); bpy.context.scene.collection.objects.link(o)
    o.matrix_world = turn if turn else Matrix.Translation((0, 0, z)); return o

def column(x, z):
    shaft = [(0.30, 0), (0.30, 0.1), (0.36, 0.16), (0.36, 0.3), (0.29, 0.36), (0.31, 0.44), (0.25, 0.55), (0.245, 2), (0.24, 4), (0.225, 6), (0.215, 6.9)]
    h = TOP - GALLERY - 0.35
    k = h / 8.4
    lathe([(r, y * (h - 1.0) / 6.9 + 0) for r, y in shaft], (x, GALLERY, z), 'marble', 72, flutes=18, depth=0.10)
    cap = [(0.23, 0), (0.29, 0.05), (0.27, 0.1), (0.22, 0.14), (0.24, 0.3), (0.32, 0.55), (0.46, 0.8), (0.48, 0.86), (0.44, 0.9), (0.46, 1.0)]
    lathe(cap, (x, TOP - 1.35, z), 'gold', 56, flutes=14, depth=0.08)
    box(x - 0.5, x + 0.5, TOP - 0.36, TOP, z - 0.5, z + 0.5, 'plaster', 0.05)
    # опора под галереей, уходит в воду до пола
    box(x - 0.42, x + 0.42, FLOOR, GALLERY - 0.35, z - 0.42, z + 0.42, 'marble', 0.07)
    box(x - 0.52, x + 0.52, FLOOR, FLOOR + 0.7, z - 0.52, z + 0.52, 'plaster', 0.06)
    box(x - 0.52, x + 0.52, GALLERY - 0.75, GALLERY - 0.35, z - 0.52, z + 0.52, 'gold', 0.05)

BALUSTER = [(0.05, 0), (0.05, 0.05), (0.03, 0.09), (0.06, 0.2), (0.062, 0.27), (0.03, 0.42), (0.025, 0.5), (0.045, 0.56), (0.045, 0.6)]
def railing(a, b, y, step=0.24, posts=True):
    a, b = Vector(a), Vector(b); d = b - a; n = max(2, round(d.length / step))
    for i in range(n + 1):
        if (i * 7919 + round(a.x * 31 + b.y * 17)) % 11 == 0: continue                  # выломаны
        p = a + d * (i / n); lathe(BALUSTER, (p.x, y, p.y), 'gold', 12)
    for h, r in ((0.63, 0.05), (0.02, 0.04)): outline([(a.x, y + h, a.y), (b.x, y + h, b.y)], 'gold' if h < 0.1 else 'wood', r)

def sconce(x, y, z, out):
    """Бра: рожок с матовым шаром; out — куда смотрит от стены."""
    o = Vector(out)
    p = Vector((x, y, z))
    outline([p, p + o * 0.12 + Vector((0, -0.12, 0)), p + o * 0.24 + Vector((0, -0.06, 0)), p + o * 0.26 + Vector((0, 0.05, 0))], 'gold', 0.022)
    lathe([(0.0, -0.2), (0.05, -0.17), (0.07, 0), (0.05, 0.17), (0.0, 0.2)], p, 'gold', 16)
    q = p + o * 0.26 + Vector((0, 0.17, 0))
    lathe([(0.0, -0.11), (0.06, -0.09), (0.11, 0), (0.09, 0.08), (0.0, 0.12)], q, 'globe', 20)
    l = bpy.data.lights.new('sconce', 'POINT'); l.energy, l.shadow_soft_size = 34, 0.12
    s = bpy.data.objects.new('sconce', l); s.location = q + o * 0.05; bpy.context.scene.collection.objects.link(s); LAMPS.append(s)

LAMPS, SEAS, BALL = [], [], []
def sealight(loc, size, look, power):
    l = bpy.data.lights.new('sea', 'AREA'); l.shape, l.size, l.size_y, l.energy = 'RECTANGLE', *size, power
    s = bpy.data.objects.new('sea', l); s.location = loc; s.rotation_euler = Vector(look).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(s); SEAS.append(s)


def hall():
    rng = np.random.default_rng(7)
    paints()
    # ---- задняя стена: три окна, под галереей двери ----
    W3 = [(-3.05, 0.95), (0, 1.35), (3.05, 0.95)]
    holes = [arch(x, GALLERY + 0.95, (0.35 if x == 0 else -0.25), w) for x, w in W3]
    low = [arch(x, FLOOR + 0.02, FLOOR + 3.2, 0.95) for x in (-3.2, 3.2)]
    wall([(-SIDE, FLOOR), (SIDE, FLOOR), (SIDE, TOP), (-SIDE, TOP)], holes + low, BACK, 0.5, 'plaster')
    for (x, w), h in zip(W3, holes):
        for r, dz, g in ((0.075, 0.3, 'gold'), (0.045, 0.36, 'gold')):
            k = 1 + (0.09 if r > 0.05 else 0.2) / w
            pts = arch(x, GALLERY + 0.95 - (0.09 if r > 0.05 else 0.2), (0.35 if x == 0 else -0.25), w * k)
            outline([(a, b, BACK + dz) for a, b in pts], g, r, True)
        y1 = 0.35 if x == 0 else -0.25; y0 = GALLERY + 0.95; z = BACK - 0.02
        for i in range(1, 4 if x == 0 else 3):                              # переплёт
            u = x - w + 2 * w * i / (4 if x == 0 else 3); outline([(u, y0, z), (u, y1, z)], 'gold', 0.032)
        for v in np.linspace(y0, y1, 5 if x == 0 else 4)[1:]: outline([(x - w, v, z), (x + w, v, z)], 'gold', 0.03)
        for a in np.linspace(0, math.pi, 7)[1:-1]: outline([(x + 0.32 * w * math.cos(a), y1 + 0.32 * w * math.sin(a), z), (x + w * math.cos(a), y1 + w * math.sin(a), z)], 'gold', 0.028)
        outline([(x + 0.32 * w * math.cos(a), y1 + 0.32 * w * math.sin(a), z) for a in np.linspace(0, math.pi, 20)], 'gold', 0.03)
        lathe([(0, -0.12), (0.2, -0.1), (0.24, 0), (0.14, 0.1), (0, 0.14)], (x, y1 + w * 1.13, BACK + 0.34), 'gold', 24, axis=(0, 0.2, 1))  # замковый камень-раковина
        sealight((x, (y0 + y1 + w) / 2, BACK - 0.05), (2 * w, y1 + w - y0), (0, -0.15, 1), 250 * w)
    box(-SIDE, SIDE, FLOOR, TOP, BACK - 0.62, BACK - 0.5, 'sea', 0)          # море за стеклом
    # ---- боковые стены: окна между колоннами ----
    zs = [-6.7, -4.2, -1.7, 0.8, 3.3]
    mid = [(a + b) / 2 for a, b in zip(zs, zs[1:])]
    for s in (-1, 1):
        turn = Matrix(((0, 0, s, s * SIDE), (0, 1, 0, 0), (-s, 0, 0, 0), (0, 0, 0, 1)))
        hs = [arch(-s * z, GALLERY + 0.95, -0.25, 0.75) for z in mid]
        wall([(-9, FLOOR), (9, FLOOR), (9, TOP), (-9, TOP)], hs, 0, 0.5, 'plaster', turn)
        for z in mid:
            outline([(s * (SIDE - 0.3), b, -s * a) for a, b in arch(-s * z, GALLERY + 0.86, -0.25, 0.84)], 'gold', 0.07, True)
            for v in np.linspace(GALLERY + 0.95, -0.25, 4)[1:]: outline([(s * SIDE, v, z - 0.75), (s * SIDE, v, z + 0.75)], 'gold', 0.03)
            outline([(s * SIDE, GALLERY + 0.95, z), (s * SIDE, 0.5, z)], 'gold', 0.03)
            sealight((s * (SIDE + 0.05), -1.9, z), (1.5, 4.4), (-s, -0.15, 0), 120)
        box(s * (SIDE + 0.5), s * (SIDE + 0.62), FLOOR, TOP, -9, 9, 'sea', 0)
    # ---- колонны, галерея, перила ----
    for z in zs[:-1]:
        for s in (-1, 1):
            column(s * 3.75, z)
            sconce(s * 3.75, -1.35, z + 0.24, (0, 0, 1)); sconce(s * (3.75 - 0.24), -1.35, z, (-s, 0, 0))
    for s in (-1, 1):
        box(s * 3.2 if s > 0 else -SIDE, SIDE if s > 0 else -3.2, GALLERY - 0.35, GALLERY, BACK, 5, 'plaster', 0.04)
        outline([(s * 3.2, GALLERY - 0.08, BACK + 1.7), (s * 3.2, GALLERY - 0.08, 5)], 'gold', 0.06)
        railing((s * 3.3, BACK + 1.75), (s * 3.3, 4), GALLERY)
    box(-3.3, 3.3, GALLERY - 0.35, GALLERY, BACK, BACK + 1.75, 'plaster', 0.04)
    outline([(-3.2, GALLERY - 0.08, BACK + 1.77), (3.2, GALLERY - 0.08, BACK + 1.77)], 'gold', 0.06)
    railing((-3.2, BACK + 1.68), (-1.25, BACK + 1.68), GALLERY); railing((1.25, BACK + 1.68), (3.2, BACK + 1.68), GALLERY)
    # ---- карниз и потолок с кессонами ----
    for y, d, r in ((TOP - 0.42, 0.34, 0.07), (TOP - 0.2, 0.44, 0.1), (TOP - 0.62, 0.3, 0.035)):
        outline([(-SIDE + d, y, 6), (-SIDE + d, y, BACK + d), (SIDE - d, y, BACK + d), (SIDE - d, y, 6)], 'gold', r)
    for i in range(24): lathe([(0, 0), (0.05, 0.02), (0.07, 0.12), (0.04, 0.2), (0, 0.2)], (-SIDE + 0.6 + i * (2 * SIDE - 1.2) / 23, TOP - 0.62, BACK + 0.32), 'plaster', 10)
    box(-SIDE, SIDE, TOP, TOP + 0.2, BACK, 10, 'panel', 0)
    for x in np.linspace(-SIDE, SIDE, 9): box(x - 0.09, x + 0.09, TOP - 0.2, TOP + 0.05, BACK, 10, 'plaster', 0.03); outline([(x, TOP - 0.21, BACK), (x, TOP - 0.21, 10)], 'gold', 0.03)
    for z in np.arange(BACK, 10, 1.25): box(-SIDE, SIDE, TOP - 0.2, TOP + 0.05, z - 0.09, z + 0.09, 'plaster', 0.03); outline([(-SIDE, TOP - 0.21, z), (SIDE, TOP - 0.21, z)], 'gold', 0.03)
    for x in np.linspace(-SIDE, SIDE, 9)[:-1] + SIDE / 8:
        for z in np.arange(BACK, 8, 1.25) + 0.625: lathe([(0, -0.09), (0.05, -0.08), (0.1, -0.03), (0.2, -0.03), (0.22, 0)], (x, TOP, z), 'gold', 20)
    lathe([(0.0, -0.42), (0.10, -0.40), (0.14, -0.3), (0.3, -0.25), (0.42, -0.24), (0.48, -0.17), (0.62, -0.17), (0.7, -0.08), (0.7, 0)], (0, TOP, 0), 'gold', 72, flutes=24, depth=0.05)  # розетка, на ней висит шар
    # ---- нижний зал, под водой: паркет, лестница, занесённая мебель ----
    box(-SIDE, SIDE, FLOOR - 0.2, FLOOR, BACK, 12, 'parquet', 0)
    for i in range(11):                                                    # парадная лестница на галерею
        y = GALLERY - 0.35 - (i + 1) * 0.54; w = 1.25 + 0.05 * i + 0.9 * max(0, i - 6) / 4
        box(-w, w, FLOOR, y, BACK + 1.7 + i * 0.42, BACK + 1.7 + (i + 1) * 0.42 + 0.02, 'marble', 0.03)
        box(-0.75, 0.75, y, y + 0.02, BACK + 1.7 + i * 0.42, BACK + 1.7 + (i + 1) * 0.42 + 0.04, 'velvet', 0.008)
    for s in (-1, 1):
        pts = [(s * (1.2 + 0.05 * i + 0.9 * max(0, i - 6) / 4), GALLERY - 0.35 - i * 0.54 + 0.62, BACK + 1.9 + i * 0.42) for i in range(12)]
        outline(pts, 'wood', 0.06)
        for p in pts: lathe(BALUSTER, (p[0], p[1] - 0.62, p[2]), 'gold', 12)
        lathe([(0.2, 0), (0.2, 0.15), (0.12, 0.25), (0.15, 0.8), (0.2, 0.95), (0.1, 1.05), (0.16, 1.2), (0.2, 1.35), (0.14, 1.5), (0, 1.55)], (pts[-1][0], FLOOR, pts[-1][2] + 0.1), 'gold', 28)
    n = 110                                                                # занесло песком
    x, z = np.meshgrid(np.linspace(-SIDE, SIDE, n), np.linspace(BACK, 7, n))
    f = sum(a * np.sin(x * k * math.cos(b) + z * k * math.sin(b) + c) for a, k, b, c in zip((0.35, 0.22, 0.12, 0.07), (0.7, 1.3, 2.6, 4.7), rng.uniform(0, 6, 4), rng.uniform(0, 6, 4)))
    y = FLOOR - 0.25 + f + 0.75 * np.clip((np.abs(x) - 2.2) / 2.8, 0, 1) ** 1.5 + 0.02 * np.sin(x * 9 + z * 5 + 3 * np.sin(z)) 
    k = np.arange(n * n).reshape(n, n)
    me = bpy.data.meshes.new('sand'); me.from_pydata(np.stack([x, y, z], -1).reshape(-1, 3).tolist(), [], np.stack([k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]], -1).reshape(-1, 4).tolist()); me.update()
    obj('sand', me, 'sand', True)
    def table(at, axis):
        lathe([(0, 0), (0.42, 0.02), (0.4, 0.08), (0.12, 0.16), (0.07, 0.3), (0.08, 0.9), (0.16, 1.05), (0.75, 1.08), (0.78, 1.12), (0.75, 1.16), (0, 1.16)], at, 'wood', 40, axis)
    table((-2.35, FLOOR + 0.35, 0.4), (0.85, 0.5, 0.2)); table((2.7, FLOOR + 0.1, -2.2), (-0.12, 1, 0.1)); table((-2.7, FLOOR + 0.05, -3.4), (0.1, 1, -0.05))
    def chair(at, rot, k=1.0):
        parts = [box(-0.24, 0.24, 0.42, 0.48, -0.24, 0.24, 'velvet', 0.03)]
        for a in (-0.2, 0.2):
            for b in (-0.2, 0.2): parts.append(outline([(a, 0.43, b), (a * 1.15, 0, b * 1.15)], 'wood', 0.022))
        parts.append(outline([(-0.21, 0.45, -0.22), (-0.24, 0.95, -0.3), (-0.12, 1.08, -0.32), (0.12, 1.08, -0.32), (0.24, 0.95, -0.3), (0.21, 0.45, -0.22)], 'wood', 0.025))
        for a in (-0.1, 0, 0.1): parts.append(outline([(a, 0.46, -0.22), (a, 1.06, -0.32)], 'wood', 0.014))
        T = Matrix.Translation(at) @ Vector((0, 0, 1)).rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4() @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Scale(k, 4)
        for o in parts: o.matrix_world = T @ o.matrix_world
    chair((1.7, FLOOR + 0.05, -1.2), (0, -0.7, 0), 1.25); chair((2.35, FLOOR + 0.35, 1.0), (1.45, 2.2, 0.2), 1.25); chair((-1.55, FLOOR + 0.0, -2.6), (0, 0.6, 0), 1.25); chair((-3.1, FLOOR + 0.55, 1.9), (-1.35, 0.9, 0.3), 1.25)
    for _ in range(60):                                                    # камешки и обломки лепнины
        a, b = rng.uniform(-4.6, 4.6), rng.uniform(-6, 4.5); r = rng.uniform(0.04, 0.17)
        o = lathe([(0, -1), (0.8, -0.6), (1, 0), (0.7, 0.7), (0, 0.9)], (a, FLOOR + 0.05 + 0.5 * max(0, abs(a) - 2.4) / 2.6, b), rng.choice(['plaster', 'marble', 'sand']), 6, tuple(rng.normal(size=3)), r)
        o.data.polygons.foreach_set('use_smooth', np.zeros(len(o.data.polygons), bool))
    # водоросли свисают с галереи и карниза
    def weed(x, y, z, l, k):
        ps = [(x + 0.05 * math.sin(i * 0.9 + k) * i / 6, y - l * i / 14, z + 0.04 * math.cos(i * 1.1 + k)) for i in range(15)]
        c = outline(ps, 'weed', 0.02, bevel_res=1).data
        for i, q in enumerate(c.splines[0].points): q.radius = (1.6 - 1.4 * i / 14) * (1 + 0.5 * math.sin(i * 2.3 + k))
    for _ in range(150):
        s, z = rng.choice([-1, 1]), rng.uniform(BACK + 1.8, 3.6)
        if math.sin(z * 2.3 + s) + math.sin(z * 5.1) < 0.1: continue
        weed(s * 3.17, GALLERY - rng.uniform(0, 0.3), z, rng.uniform(0.2, 0.9), rng.uniform(0, 6))
    for _ in range(60):
        x = rng.uniform(-3.2, 3.2)
        if abs(x) > 1.2 and math.sin(x * 3.1) > -0.2: weed(x, GALLERY - rng.uniform(0, 0.3), BACK + 1.8, rng.uniform(0.2, 0.8), rng.uniform(0, 6))
    for _ in range(70):
        x = rng.uniform(-SIDE, SIDE)
        if math.sin(x * 2.2 + 1) > 0: weed(x, TOP - 0.45, BACK + 0.45, rng.uniform(0.15, 0.7), rng.uniform(0, 6))
    # точка на месте шара
    l = bpy.data.lights.new('ball', 'POINT'); l.energy, l.shadow_soft_size = 900, 0.18
    b = bpy.data.objects.new('ball', l); b.location = (0, 0, 0); bpy.context.scene.collection.objects.link(b); BALL.append(b)


def shoot(folder, name, passes=False):
    sc = bpy.context.scene; vl = sc.view_layers[0]
    vl.use_pass_diffuse_color = vl.use_pass_z = vl.use_pass_glossy_color = passes
    f = sc.render.image_settings; path = os.path.join(folder, name)
    if hasattr(f, 'media_type'): f.media_type = 'MULTI_LAYER_IMAGE' if passes else 'IMAGE'
    f.file_format = 'OPEN_EXR_MULTILAYER' if passes else 'OPEN_EXR'
    f.color_depth = '32' if passes else '16'
    sc.render.filepath = path + '.exr'
    t = time.time(); bpy.ops.render.render(write_still=True); print(name, f'{time.time() - t:.0f} с', flush=True)


def show(what):
    for k, ls in (('lamp', LAMPS), ('sea', SEAS), ('ball', BALL)):
        for o in ls: o.hide_render = k != what
    for m, k in (('globe', 'lamp'), ('sea', 'sea')):
        e = next(n for n in MATS[m].node_tree.nodes if n.type == 'EMISSION'); e.inputs[1].default_value = 6 if k == what and m == 'globe' else 0


if __name__ == '__main__':
    folder, samples, percent = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 64, int(sys.argv[3]) if len(sys.argv) > 3 else 100
    only = sys.argv[4:] or ['sea', 'lamp', 'ball', 'aux']
    os.makedirs(folder, exist_ok=True)
    scene(samples, percent); hall()
    for n in only:
        if n == 'aux': bpy.context.scene.cycles.samples = 24; show('sea'); shoot(folder, 'aux', True)
        else: show(n); shoot(folder, n)
