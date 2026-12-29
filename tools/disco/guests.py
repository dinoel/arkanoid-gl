"""Гости бального зала для «Последнего танца» (js/disco-guests.js), трассировкой лучей в Blender: призрачная пара в вальсе,
осьминог с граммофоном, люстра.

    venv/bin/python tools/disco/guests.py <папка для черновиков> <кто> [сэмплов] [px снимка на px поля] [кадры через запятую]
    venv/bin/python tools/disco/guests.py pack <папка для черновиков> art/disco        # собрать кадры в листы для игры

Мерки — px поля, x вправо, y вниз, z — к зрителю. Каждый кадр — два снимка: краска с прозрачностью и свет (r — рассеянный, со
всех сторон; g — сверху, от зеркального шара; b — край, на который смотрят вскользь: им светятся призраки).
"""
import bpy, math, os, sys, time
import numpy as np
from math import tau, pi, cos, sin

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'geode'))
from beasts import Clay, join, mesh, ball


def scene(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r, c = sc.render, sc.cycles
    r.engine = 'CYCLES'
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', samples, True, 0.03
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.transparent_max_bounces, c.sample_clamp_indirect = 4, 4, 4
    r.threads_mode, r.threads = 'FIXED', int(os.environ.get('THREADS', os.cpu_count()))
    r.film_transparent = True
    sc.view_settings.view_transform = 'Raw'
    f = r.image_settings
    f.file_format, f.color_depth, f.color_mode = 'OPEN_EXR', '16', 'RGBA'
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'
    o = sc.camera = bpy.data.objects.new('cam', cam); sc.collection.objects.link(o)
    return sc


def frame(sc, box, scale):
    """box: x0, x1, y0, y1 — что в кадре, px поля."""
    x0, x1, y0, y1 = box
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = round((x1 - x0) * scale), round((y1 - y0) * scale), 100
    cam = sc.camera
    cam.data.ortho_scale = max(x1 - x0, y1 - y0) / 100
    cam.location = ((x0 + x1) / 200, -(y0 + y1) / 200, 12)


# ---------- Краска: цвет вершин, у каждой детали свой блеск ----------
def paint(name='paint', rough=0.6, metal=0.0, coat=0.0, thin=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; p = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    c = t.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'col'
    t.links.new(c.outputs[0], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, p.inputs['Coat Weight'].default_value = rough, metal, coat
    m['kind'] = 'paint'
    return m


def swap(kind):
    """kind: 'col' — голая краска, 'white' — белая глина (в ней виден один свет), 'edge' — край. Возвращает, чем заменить обратно."""
    m = bpy.data.materials.new(kind); m.use_nodes = True
    t = m.node_tree; N, L = t.nodes, t.links
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    if kind == 'col':
        c, e = N.new('ShaderNodeVertexColor'), N.new('ShaderNodeEmission'); c.layer_name = 'col'
        L.new(c.outputs[0], e.inputs[0]); L.new(e.outputs[0], out.inputs[0])
    elif kind == 'edge':
        w, e = N.new('ShaderNodeLayerWeight'), N.new('ShaderNodeEmission'); w.inputs[0].default_value = 0.45
        L.new(w.outputs['Facing'], e.inputs[0]); L.new(e.outputs[0], out.inputs[0])
    old = [(o, list(o.data.materials)) for o in bpy.data.objects if o.type == 'MESH']
    if kind != 'keep':
        for o, _ in old: o.data.materials.clear(); o.data.materials.append(m)
    return old


def back(old):
    for o, ms in old:
        o.data.materials.clear()
        for m in ms: o.data.materials.append(m)


def shoot(sc, path, samples):
    sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1]


def world(sc, k):
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value, bg.inputs[1].default_value = (1, 1, 1, 1), k


def lamp(sc, at, size, power):
    d = bpy.data.lights.new('key', 'AREA'); d.size, d.energy = size, power
    o = bpy.data.objects.new('key', d); sc.collection.objects.link(o)
    o.location = (at[0] / 100, -at[1] / 100, at[2] / 100)
    o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
    return o


def takes(sc, out, samples, real=False):
    """Кадр как есть: краска с прозрачностью и три света. real — блеск настоящий, а не белая глина."""
    old = swap('col'); world(sc, 0); key = [o for o in bpy.data.objects if o.type == 'LIGHT']
    for o in key: o.hide_render = True
    col = shoot(sc, out + '-col.exr', 16); back(old)
    old = swap('edge'); edge = shoot(sc, out + '-edge.exr', 8); back(old)
    clay = (lambda: swap('white')) if not real else (lambda: swap('keep'))
    old = clay(); world(sc, 1.0); amb = shoot(sc, out + '-amb.exr', samples)
    world(sc, 0)
    for o in key: o.hide_render = False
    top = shoot(sc, out + '-top.exr', samples); back(old)
    return col, edge, amb, top


def clear():
    for o in list(bpy.data.objects):
        if o.type == 'MESH': bpy.data.objects.remove(o)


# ---------- Призрачная пара ----------
GHOSTS = (-80, 80, -90, 84)               # кадр
TURNS = 24
BONE, COAT, SHIRT, GOWN, HAIR, HOLE = (0.92, 0.95, 0.93), (0.30, 0.36, 0.42), (0.95, 0.97, 1.0), (0.80, 0.90, 0.95), (0.55, 0.62, 0.66), (0.02, 0.03, 0.04)


def part(box, h, build, mat, col):
    g = Clay(box, h); v, f, n = g.mesh(build(g)); return v, f, mat, col


def moved(box, h, build, mat, col, at, a, by=(0, 0)):
    """Та же лепка, но часть тела наклонена на a вокруг точки at и сдвинута на by."""
    c, s = cos(a), sin(a)
    go = lambda x, y: (c * (x - at[0]) - s * (y - at[1]) + at[0] + by[0], s * (x - at[0]) + c * (y - at[1]) + at[1] + by[1])
    q = [go(x, y) for x in box[0] for y in box[1]]
    b2 = tuple((min(k) - 1, max(k) + 1) for k in zip(*q)) + (box[2],)
    def shifted(g):
        k = Clay.__new__(Clay); x, y = g.X - at[0] - by[0], g.Y - at[1] - by[1]
        k.X, k.Y, k.Z = c * x + s * y + at[0], c * y - s * x + at[1], g.Z
        return build(k)
    return part(b2, h, shifted, mat, col), go


def skull(at, face, tilt, m, hat=False):
    """Череп: face — куда смотрит по x (+1/-1), tilt — запрокинут."""
    x0, y0, z0 = at
    parts = []
    def local(g):
        q = Clay.__new__(Clay); x, y = (g.X - x0) * face, g.Y - y0
        q.X, q.Y, q.Z = x * cos(tilt) - y * sin(tilt), x * sin(tilt) + y * cos(tilt), g.Z - z0
        return q
    def holes(q):
        d = np.minimum(q.ell((7.2, 0.6, 3.1), (3.6, 2.5, 2.3)), q.ell((7.2, 0.6, -3.1), (3.6, 2.5, 2.3)))
        return np.minimum(d, q.ell((8.6, 4.6, 0), (2.2, 1.7, 1.1)))
    def bone(g):
        q = local(g)
        d = join(q.ell((0, -1.5, 0), (8.6, 7.8, 6.9)), q.ell((4.2, 4.5, 0), (4.6, 5.0, 4.6)), 2.6)          # свод и лицо
        d = join(d, q.cone((5.4, 1.8, -4.6), (5.4, 1.8, 4.6), 1.9, 1.9), 1.6)                                    # скулы
        jaw = join(q.cone((-0.5, 5, 4.2), (6.4, 10.4, 1.2), 1.6, 1.9), q.cone((-0.5, 5, -4.2), (6.4, 10.4, -1.2), 1.6, 1.9), 1.4)
        d = join(d, jaw, 0.9)
        d = np.maximum(d, -holes(q))
        teeth = np.maximum(np.abs(q.Y - 7.7) - 0.34, 4.2 - q.X)
        return np.maximum(d, -np.maximum(teeth, np.abs(q.Z) - 3.2))
    box = tuple((c - 13, c + 13) for c in at)
    parts.append(part(box, 0.42, bone, m, BONE))
    parts.append(part(box, 0.6, lambda g: local(g).ell((1.5, 0.5, 0), (6.6, 6.2, 5.0)), m, HOLE)) # в глазницах темно
    if hat:
        def topper(g):
            q = local(g); r = np.hypot(q.X + 0.5, q.Z)
            tube = np.maximum(r - (7.4 + 0.05 * (q.Y + 14) ** 2 * 0.12), np.abs(q.Y + 14.5) - 7.5)
            brim = np.maximum(r - 12.0, np.abs(q.Y + 7.0 + 0.012 * q.Z ** 2) - 0.8)
            return join(tube, brim, 0.8)
        b2 = ((x0 - 17, x0 + 17), (y0 - 27, y0 + 2), (z0 - 15, z0 + 15))
        parts.append(part(b2, 0.55, topper, m, COAT))
    return parts


def couple(m, b=0.0):
    """b — поклон, 0…1: пара расступается, он сгибается, рука у пояса, она приседает и придерживает платье."""
    P = []
    mix = lambda p, q: tuple(x + (y - x) * b for x, y in zip(p, q))
    HIP, HIM, HER, WAIST, LOW = (-13, -7), (-50 * b, 0), (18 * b, 17 * b), (14, -11), 17 * b
    def his(box, h, build, col): P.append(moved(box, h, build, m, col, HIP, 0.86 * b, HIM)[0])
    def hers(box, h, build, col): P.append(moved(box, h, build, m, col, WAIST, -0.30 * b, HER)[0])
    him = lambda x, y: (HIP[0] + cos(0.86 * b) * (x - HIP[0]) - sin(0.86 * b) * (y - HIP[1]) + HIM[0], HIP[1] + sin(0.86 * b) * (x - HIP[0]) + cos(0.86 * b) * (y - HIP[1]))
    her = lambda x, y: (WAIST[0] + cos(0.30 * b) * (x - WAIST[0]) + sin(0.30 * b) * (y - WAIST[1]) + HER[0], WAIST[1] - sin(0.30 * b) * (x - WAIST[0]) + cos(0.30 * b) * (y - WAIST[1]) + HER[1])
    # Кавалер: стоит слева, смотрит вправо
    E1, W1, E2, W2 = mix((-3, -26, 20), (-13, -19, 20)), mix((13, -24, 12), (-2, -17, 8)), mix((-10, -31, -26), (-27, -27, -21)), mix((-1, -44, -37), (-39, -13, -27))
    def coat(g):
        d = join(g.cone((-14, -38, 0), (-13, -8, 0), 9.0, 7.4), g.cone((-14, -37, -9.5), (-14, -37, 9.5), 4.6, 4.6), 5)     # грудь и плечи
        d = join(d, g.cone((-14, -37, 10), E1, 4.2, 3.4), 2.5); d = join(d, g.cone(E1, W1, 3.3, 2.5), 1.5) # правая рука — у неё на спине
        d = join(d, g.cone((-14, -37, -10), E2, 4.2, 3.3), 2.5); d = join(d, g.cone(E2, W2, 3.2, 2.4), 1.5)
        return d
    his(((-50 if b else -34, 22), (-52, 6), (-46, 32)), 0.6, coat, COAT)
    def tails(g): # фалды: летят назад и в сторону поворота
        s = np.clip((g.Y + 12) / 62, 0, 1)
        cx, cz = -14 - 15 * s ** 1.3, 11 * s ** 1.6
        a = np.arctan2(g.Z - cz, g.X - cx); r = np.hypot((g.X - cx) / (0.85 + 0.25 * s), (g.Z - cz) / (1.05 + 0.25 * s))
        R = 8.0 + 3.5 * s + (0.6 + 2.0 * s) * np.cos(5 * a + 2.4 * s + 0.7)
        d = np.abs(r - R) - 0.9
        d = np.maximum(d, (g.X - cx) - 2.5 + 8 * s)                       # спереди открыты
        return np.maximum(d, np.maximum(-12 - g.Y, g.Y - 48 - 5 * np.cos(2 * a))) * 0.75
    P.append(moved(((-52, 4), (-14, 58), (-26, 36)), 0.7, tails, m, COAT, HIP, 0.22 * b, HIM)[0])
    def legs(g):
        return np.minimum(join(g.cone((-13, -8, 4), (-9, 34, 7), 6.0, 4.4), g.cone((-9, 34, 7), (-15, 76, 9), 4.4, 3.4), 2),
                          join(g.cone((-13, -8, -4), (-17, 32, -5), 6.0, 4.4), g.cone((-17, 32, -5), (-24, 74, -8), 4.4, 3.4), 2))
    P.append(moved(((-34, 4), (-16, 82), (-16, 18)), 0.8, legs, m, tuple(0.8 * c for c in COAT), HIP, 0, HIM)[0])
    his(((-12, 2), (-44, -8), (-10, 10)), 0.5, lambda g: np.maximum(g.ell((-9.6, -27, 0), (5.4, 15, 5.6)), 0 * g.X + (-g.X - 11)), SHIRT)
    P += skull((*him(-11, -57), 0), 1, -0.06 - 1.10 * b, m, hat=True)
    for a, e in [(W1, mix((18, -23, 9), (3, -18, 4))), (W2, mix((3, -47, -38), (-44, -12, -28)))]:
        his(tuple((min(p, q) - 5, max(p, q) + 5) for p, q in zip(a, e)), 0.5, lambda g: g.cone(a, e, 2.2, 1.7), BONE)
    # Дама: справа, запрокинула голову
    def bodice(g):
        d = join(g.cone((15, -33, 0), (14, -10, 0), 6.8, 5.0), g.cone((15, -34, -6), (15, -34, 6), 3.4, 3.4), 3)
        return join(d, g.ell((9.5, -27, 0), (5, 5, 6.2)), 3)
    hers(((2, 28), (-42, 0), (-14, 14)), 0.5, bodice, GOWN)
    F1, H1, F2, H2 = mix((14, -34, -24), (22, -21, -21)), mix((2, -45, -37), (17, -3, -29)), mix((5, -30, 15), (20, -21, 21)), mix((-11, -39, 12), (12, -3, 28))
    def arms(g):
        d = join(g.cone((15, -35, -8), F1, 2.6, 2.1), g.cone(F1, H1, 2.1, 1.6), 1.2)
        return np.minimum(d, join(g.cone((15, -35, 8), F2, 2.6, 2.1), g.cone(F2, H2, 2.1, 1.6), 1.2))
    hers(((-16, 32 if b else 22), (-50, 4 if b else -24), (-42, 32 if b else 20)), 0.5, arms, BONE)
    hers(((8, 22), (-50, -30), (-6, 6)), 0.5, lambda g: g.cone((15, -46, 0), (15, -34, 0), 2.6, 3.0), BONE)
    def skirt(g): # колокол со складками, закручен вслед повороту
        s = np.clip((g.Y + 12 - LOW) / (88 - LOW), 0, 1)
        cx, cz = 14 + HER[0] + 7 * s, -6 * s ** 1.5
        a = np.arctan2(g.Z - cz, g.X - cx); r = np.hypot(g.X - cx, g.Z - cz)
        tw = a + 0.9 * s
        fold = 0.6 * np.cos(11 * tw) + 0.35 * np.cos(17 * tw + 1.3) + 0.45 * np.cos(4 * tw + 0.6)
        R = 5.4 + (33 + 5 * b) * (1 - (1 - s) ** (1.9 + 0.8 * b)) ** 1.05 + fold * (0.4 + 4.6 * s ** 1.2)
        d = np.abs(r - R + 0.9) - 0.9
        return np.maximum(d, np.maximum(LOW - 12 - g.Y, g.Y - 76 - 2.5 * fold)) * 0.6
    P.append(part(((-28, 64 + 18 * b), (-14, 84), (-50 - 5 * b, 42 + 5 * b)), 0.8, skirt, m, GOWN))
    P += skull((*her(15, -55), 0), -1, -0.30 - 0.62 * b, m)
    def hair(g):
        d = join(g.ell((20, -60, 0), (6.5, 6.0, 6.6)), g.ell((26, -60, 0), (4.6, 4.6, 4.6)), 2)
        return np.maximum(d, -g.ell((13.5, -53, 0), (7.6, 8.4, 7.0)))
    def head(box, h, build, col): # волосы и вуаль — вместе с головой
        a, at, (x, y) = -0.62 * b, (15, -55), her(15, -55)
        P.append(moved(box, h, build, m, col, at, a, (x - at[0], y - at[1]))[0])
    head(((8, 34), (-70, -48), (-10, 10)), 0.5, hair, HAIR)
    def veil(g): # вуаль от пучка волос — тонкая волнистая лента
        u = np.clip((g.X - 24) / 34, 0, 1)
        cy, cz = -58 + 46 * u ** 1.15 + 3 * np.sin(u * 7), -16 * u ** 1.4 + 3.5 * np.sin(u * 9 + 1)
        w = 3 + 10 * u
        d = np.hypot(np.maximum(np.abs(g.Y - cy) - w, 0), np.maximum(np.abs(g.Z - cz - 1.8 * np.sin(g.Y * 0.55 + u * 4)) - 0.7, 0)) - 0.5
        return np.maximum(d, np.maximum(24 - g.X, g.X - 57)) * 0.7
    head(((22, 60), (-72, 10), (-30, 10)), 0.6, veil, GOWN)
    return P


def ghosts(sc, out, samples, scale, only):
    m = paint()
    P = couple(m)
    lamp(sc, (0, -260, 170), 1.2, 60)
    frame(sc, GHOSTS, scale)
    for k in only if only is not None else range(TURNS):
        t = time.time(); clear()
        a = k / TURNS * tau; c, s = cos(a), sin(a)
        for i, (v, f, mt, col) in enumerate(P):
            w = np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], v[:, 2] * c - v[:, 0] * s], -1)
            mesh(f'g{i}', w, f, mt, col)
        col, edge, amb, top = takes(sc, f'{out}/ghosts', samples)
        np.savez_compressed(f'{out}/ghosts-{k:02d}.npz', col=col, edge=edge[..., 0], amb=amb[..., 0], top=top[..., 0])
        print('кадр', k, f'{time.time() - t:.1f} с', flush=True)


BOW, TURNED, WIDE = 8, 1, (-104, 96, -90, 84) # кадров в поклоне; на каком повороте пара остановилась (кадр вальса); кадр: пара расступилась
def bow(sc, out, samples, scale, only):
    m = paint()
    lamp(sc, (0, -260, 170), 1.2, 60)
    frame(sc, WIDE, scale)
    a = TURNED / TURNS * tau; c, s = cos(a), sin(a)
    for k in only if only is not None else range(BOW):
        t = time.time(); clear(); u = k / (BOW - 1)
        for i, (v, f, mt, col) in enumerate(couple(m, u)):
            mesh(f'g{i}', np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], v[:, 2] * c - v[:, 0] * s], -1), f, mt, col)
        col, edge, amb, top = takes(sc, f'{out}/bow', samples)
        np.savez_compressed(f'{out}/bow-{k:02d}.npz', col=col, edge=edge[..., 0], amb=amb[..., 0], top=top[..., 0])
        print('поклон', k, f'{time.time() - t:.1f} с', flush=True)


# ---------- Осьминог с граммофоном ----------
OCTO = (-104, 92, -116, 34)               # кадр; вода — на y = 0
SCRATCH = 12


def noise(p, seed=0):
    """Плавный шум по точкам (n, 3)."""
    r = np.random.default_rng(seed); s = np.zeros(len(p))
    for k in range(14):
        d = r.normal(size=3); d /= np.linalg.norm(d); s += np.sin(p @ d * r.uniform(0.6, 1.6) + r.uniform(0, tau))
    return s / 3.7


def flesh(v, up=None):
    """Кожа: багровая с фиолетовым, в светлых крапинах; снизу бледнее."""
    n = noise(v * 0.16, 1); q = noise(v * 0.62, 2)
    a, b = np.array([0.42, 0.045, 0.10]), np.array([0.16, 0.030, 0.22])
    c = a + (b - a) * np.clip(0.5 + 0.55 * n, 0, 1)[:, None]
    c = c + (np.array([0.85, 0.42, 0.30]) - c) * (np.clip((q - 0.55) * 2.2, 0, 1) * 0.55)[:, None]
    if up is not None: c = c + (np.array([0.80, 0.42, 0.42]) - c) * np.clip(up, 0, 1)[:, None] * 0.75
    return c


def tube(name, path, rad, mat, color, sides=18, belly=None):
    """Щупальце: труба вдоль точек path; belly — куда смотрит брюшко (там бледно и сидят присоски)."""
    p = np.asarray(path, float); n = len(p)
    t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
    u = np.array(belly if belly is not None else (0, 1, 0), float)
    V, N = [], []
    for i in range(n):
        u = u - t[i] * (u @ t[i]); u /= np.linalg.norm(u); w = np.cross(t[i], u)
        a = np.linspace(0, tau, sides, endpoint=False)
        r = rad[i] * (1 - 0.16 * np.maximum(0, np.cos(a)) ** 2)           # брюшко площе
        V.append(p[i] + (np.cos(a) * r)[:, None] * u + (np.sin(a) * r)[:, None] * w); N.append((u.copy(), w))
    V = np.array(V); i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij')
    k = lambda x, y: (x * sides + y % sides).ravel()
    f = np.stack([k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)], 1)
    a = np.tile(np.cos(np.linspace(0, tau, sides, endpoint=False)), n)
    v = V.reshape(-1, 3)
    mesh(name, v, f, mat, color(v, np.clip((a - 0.35) * 2, 0, 1)))
    # присоски — два ряда плоских чашечек
    s, step = 0, []
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    while s < L[-1] * 0.97:
        i = int(np.searchsorted(L, s)); i = min(i, n - 1); step.append(i); s += max(1.6, rad[i] * 0.95)
    vs, fs = [], []
    for m, i in enumerate(step):
        if rad[i] < 0.9: continue
        u, w = N[i]; side = 1 if m % 2 else -1; q = rad[i] * 0.36
        d = u * cos(0.5) + w * side * sin(0.5); c = p[i] + d * rad[i] * 0.90
        e1 = np.cross(d, t[i]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1)
        for h, (rr, up) in enumerate([(1.0, 0.0), (1.0, 0.5), (0.72, 0.62), (0.40, 0.18), (0.05, 0.12)]):
            for z in range(10):
                g = z / 10 * tau; vs.append(c + (e1 * cos(g) + e2 * sin(g)) * q * rr + d * q * up)
        b = len(vs) - 50
        for h in range(4):
            for z in range(10): fs.append((b + h * 10 + z, b + h * 10 + (z + 1) % 10, b + h * 10 + 10 + (z + 1) % 10, b + h * 10 + 10 + z))
    if vs: mesh(name + '-cups', vs, fs, mat, (0.88, 0.62, 0.55))


def curve(pts, n=70):
    """Гладкая кривая через точки (Катмулл — Ром)."""
    p = np.array(pts, float); p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for x in np.linspace(0, len(pts) - 1 - 1e-6, n):
        i = int(x); t = x - i; a, b, c, d = p[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def lathe(name, prof, mat, col, at=(0, 0, 0), turn=None, sides=96, petal=0.0):
    """Тело вращения: prof — (радиус, высота вниз); petal — волна по краю (лепестки раструба)."""
    pr = np.array(prof, float); n = len(pr); a = np.linspace(0, tau, sides, endpoint=False)
    k = np.linspace(0, 1, n)[:, None]
    r = pr[:, :1] * (1 + petal * k ** 3 * np.abs(np.cos(a * 4))[None])
    v = np.stack([r * np.cos(a), np.repeat(pr[:, 1:2], sides, 1), r * np.sin(a)], -1).reshape(-1, 3)
    if turn is not None: v = v @ np.array(turn).T
    i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij'); q = lambda x, y: (x * sides + y % sides).ravel()
    return mesh(name, v + np.array(at, float), np.stack([q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)], 1), mat, col)


def rot(ax, a):
    c, s = cos(a), sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])


def box(name, c, size, mat, col, turn=None, bevel=1.0):
    x, y, z = [q / 2 for q in size]
    v = np.array([(a * x, b * y, d * z) for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)], float)
    if turn is not None: v = v @ np.array(turn).T
    o = mesh(name, v + np.array(c, float), [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, col, smooth=False)
    b = o.modifiers.new('b', 'BEVEL'); b.width, b.segments = bevel / 100, 3
    return o


HEAD_MESH = None
def octopus(k, M):
    global HEAD_MESH
    lost = k == SCRATCH                                                   # лишний кадр: пластинку выбили — глаза круглые, лапа над головой
    ph = 0 if lost else k / SCRATCH * tau; sc = sin(ph)
    skin, brass, wood, vinyl, eye = M['skin'], M['brass'], M['wood'], M['vinyl'], M['eye']
    tilt = rot('x', -0.42)                                                # граммофон чуть наклонён к зрителю: видно пластинку
    base = np.array([-26.0, -14.0, 22.0])
    put = lambda p: np.array(p, float) @ tilt.T + base
    # ящик
    box('case', put((0, 6, 0)), (58, 15, 46), wood, (0.20, 0.075, 0.030), tilt, 1.6)
    box('lid', put((0, -2.4, 0)), (62, 3.4, 50), wood, (0.27, 0.105, 0.040), tilt, 1.2)
    box('foot', put((0, 14, 0)), (64, 3.6, 52), wood, (0.15, 0.055, 0.022), tilt, 1.2)
    for x in (-17, 0, 17): box(f'inlay{x}', put((x, 6, 23.4)), (12, 7, 1.0), brass, (0.80, 0.52, 0.18), tilt, 0.6)
    # пластинка: край, канавки, красный ярлык с меткой — видно, как её дёргают
    prof = [(0.4, -6.6)] + [(r, -6.6 - (0.16 if i % 2 else 0)) for i, r in enumerate(np.linspace(8, 21, 27))] + [(21.6, -6.2), (21.4, -5.4), (0.4, -5.2)]
    spin = 0.9 * sc
    if lost: lathe('plate', [(0.4, -5.6), (15, -5.6), (15.6, -5.0), (0.4, -4.6)], wood, (0.10, 0.03, 0.028), put((0, 0, 0)), tilt)
    else:
        lathe('disc', prof, vinyl, (0.018, 0.018, 0.022), put((0, 0, 0)), tilt)
        lathe('label', [(0.3, -7.0), (7.4, -7.0), (7.6, -6.7)], wood, (0.62, 0.045, 0.040), put((0, 0, 0)), tilt)
    for a in () if lost else (0, pi):
        q = np.array([4.8 * cos(a + spin), -7.3, 4.8 * sin(a + spin)]); lathe('dot', [(0.1, -0.2), (1.5, -0.2), (1.6, 0.1)], brass, (0.95, 0.80, 0.45), put(q), tilt, 16)
    lathe('pin', [(0.1, -9.0), (0.9, -8.8), (0.9, -6.6)], brass, (0.9, 0.7, 0.3), put((0, 0, 0)), tilt, 16)
    # шея и раструб: растёт из заднего угла ящика, смотрит влево вверх на зрителя
    neck = curve([put((-20, -2, -20)), put((-24, -18, -20)), (-52, -44, 6), (-56, -58, 14)], 40)
    tube('neck', neck, np.linspace(2.6, 4.2, 40), brass, lambda v, a: np.tile((0.83, 0.55, 0.20), (len(v), 1)))
    u = np.linspace(0, 1, 40); horn = [(4.2 + 5 * q + 24 * q ** 3.2, -40 * q + 7 * max(0, q - 0.86) / 0.14 * 0.6) for q in u]
    T = rot('z', -0.50) @ rot('x', -0.95)
    lathe('horn', horn, brass, (0.86, 0.58, 0.22), neck[-1], T, 128, 0.10)
    lathe('throat', [(4.4, -1.0), (3.6, -0.6), (0.2, -0.4)], vinyl, (0.02, 0.015, 0.01), neck[-1], T, 32)
    # иголка
    arm = curve([put((-20, -4, -16)), put((-16, -13, -8)), put((-8, -13, 4)), put((-9, -8, 9))], 30)
    tube('arm', arm, np.linspace(1.3, 1.0, 30), brass, lambda v, a: np.tile((0.85, 0.62, 0.28), (len(v), 1)), 12)
    # осьминог: мантия и голова
    if HEAD_MESH is None:
        g = Clay(((-20, 88), (-112, 30), (-44, 34)), 1.0)
        d = join(g.ell((30, -28, -4), (22, 19, 19)), g.ell((44, -72, -10), (22, 34, 21), 0.34), 13)
        d = join(d, g.cone((30, -20, -4), (30, 14, -4), 19, 25), 9)
        for x in (18, 41): d = join(d, g.ell((x, -37, 11.5), (8.4, 8.0, 7.6)), 5)
        P = np.stack([g.X, g.Y, g.Z], -1).reshape(-1, 3); near = np.abs(d.ravel()) < 5
        bump = np.zeros(d.size); bump[near] = noise(P[near] * 0.42, 5) * 0.55 + np.maximum(0, noise(P[near] * 0.75, 6)) * 0.6
        d = d - bump.reshape(d.shape)
        for x in (18, 41): d = np.maximum(d, -g.ell((x + 0.2, -37, 17), (5.6, 5.0, 6.5)))
        HEAD_MESH = g.mesh(d)[:2]
    v, f = HEAD_MESH; w = v.copy(); q = np.clip((-46 - w[:, 1]) / 50, 0, 1); br = 1 + 0.035 * sin(ph * 1.0 + 0.6) * q
    w[:, 0] = 44 + (w[:, 0] - 44) * br + 2.4 * q * sin(ph); w[:, 2] = -10 + (w[:, 2] + 10) * br
    mesh('head', w, f, skin, flesh(v))
    for x in (18, 41):
        ball('ball', (x, -37, 12.2), 5.7, eye, (0.95, 0.66, 0.16))
        ball('pupil', (x - 0.9 - 0.9 * sc, -38.4 if lost else -36.6, 17.0), 0.8 if lost else 1.0, vinyl, (0.01, 0.01, 0.01), (3.5, 1.35, 1.0))
        for up in () if lost else (1, 0): # тяжёлые веки
            g = Clay(((x - 9, x + 9), (-47, -27), (3, 21)), 0.6)
            d = np.maximum(np.abs(g.ell((x, -37, 11.8), (7.0, 6.7, 7.0))) - 0.7, (g.Y + (40.2 if up else 33.2) - 0.10 * (g.X - x) * (1 if x < 30 else -1)) * (1 if up else -1))
            v2, f2, _ = g.mesh(np.maximum(d, 8.5 - g.Z)); mesh('lid', v2, f2, skin, flesh(v2) * 0.8)
    # щупальца: одно дёргает пластинку, одно обнимает раструб, остальные уходят в воду и качаются
    arc = lambda n, r0, r1: r0 + (r1 - r0) * np.linspace(0, 1, n) ** 0.8
    tip = put((13 * cos(0.6 + spin), -8.6, 13 * sin(0.6 + spin)))
    a1 = curve([(26, -4, 14), (24 + 2 * sc, -14, 34), (10 + 3 * sc, -30, 42), tip + (5, -8, 3), tip, tip + (-5 + 2 * sc, -0.6, 2.5)], 90) if not lost else curve([(26, -4, 14), (12, -16, 34), (-4, -40, 36), (-2, -70, 26), (12, -92, 14), (22, -104, 4), (17, -109, 0)], 90)
    tube('hand', a1, arc(90, 7.4, 1.5), skin, flesh, belly=(-0.6, 1, 0))
    b = sin(ph + 1.2)
    a2 = curve([(16, -8, -10), (-6, -34, -16), (-28, -52 + b, -12), (-44, -62 + b, 2), (-54, -52, 14), (-46, -43, 18), (-40, -50, 12)], 110)
    tube('hug', a2, arc(110, 6.6, 1.1), skin, flesh, belly=(-0.3, 1, 0.4))
    for i, (x, z, dx, up, p0) in enumerate([(46, 14, 34, 22, 0.0), (44, -18, 40, 34, 1.7), (8, 24, -18, 6, 3.1), (34, 26, 12, 9, 4.4)]):
        q = sin(ph + p0); r = cos(ph + p0)
        a = curve([(x * 0.7 + 8, 2, z * 0.4), (x + dx * 0.35, -up * 0.55 + 2 * q, z), (x + dx * 0.72 + q, -up + 3 * r, z + 5), (x + dx + 2 * r, -up * 0.35 + 2 * q, z + 9), (x + dx * 0.95 + 3 * q, 14, z + 10), (x + dx * 0.7, 30, z + 8)], 80)
        tube(f'leg{i}', a, arc(80, 8.0, 2.2), skin, flesh, belly=(-0.8 if dx > 0 else 0.8, 0.6, 0.3))


# ---------- Люстра ----------
LUSTRE = (-60, 60, -62, 62)               # кадр; цепь входит сверху посередине
def gem(name, at, r, h, mat, spin=0.0, sides=6):
    """Гранёная подвеска: шестигранная капля остриём вниз."""
    a = np.arange(sides) / sides * tau + spin
    ring = lambda y, q: np.stack([q * np.cos(a), np.full(sides, y), q * np.sin(a)], 1)
    v = np.concatenate([[(0, -h * 0.35, 0)], ring(-h * 0.10, r), ring(h * 0.12, r * 0.92), [(0, h * 0.65, 0)]]) + np.array(at)
    f = [(0, 1 + i, 1 + (i + 1) % sides, 1 + (i + 1) % sides) for i in range(sides)] + [(1 + i, 1 + sides + i, 1 + sides + (i + 1) % sides, 1 + (i + 1) % sides) for i in range(sides)] \
        + [(1 + sides + i, 1 + 2 * sides, 1 + 2 * sides, 1 + sides + (i + 1) % sides) for i in range(sides)]
    b = bpy.data.meshes.new(name); b.from_pydata([tuple(p * (0.01, -0.01, 0.01)) for p in v], [], [tuple(dict.fromkeys(q)) for q in f]); b.update()
    c = b.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.tile((0.80, 0.90, 1.0, 1.0), (len(v), 1)).astype(np.float32).ravel())
    b.materials.append(mat); o = bpy.data.objects.new(name, b); bpy.context.scene.collection.objects.link(o); return o


def chandelier(M):
    brass, glass, wax, fire = M['brass'], M['glass'], M['wax'], M['fire']
    gold = lambda v, a=None: np.tile((0.80, 0.53, 0.20), (len(v), 1))
    lathe('stem', [(0.3, -60), (2.4, -59), (2.4, -56), (1.4, -54), (1.6, -44), (5.0, -41), (6.6, -37), (4.6, -33), (2.0, -30), (2.2, -16), (5.6, -12), (8.4, -5), (8.8, 1), (6.0, 8), (2.6, 12), (3.4, 15), (2.2, 19), (0.2, 21)], brass, (0.80, 0.53, 0.20), (0, 0, 0), None, 48)
    for tier, (n, r, y0, rise, start) in enumerate([(8, 45, -2, 15, 0.2), (5, 25, -32, 10, 0.55)]):
        for i in range(n):
            a = i / n * tau + start; d = np.array([cos(a), 0, sin(a)]); at = lambda q, y: d * q + np.array([0, y, 0])
            arm = curve([at(4, y0), at(r * 0.30, y0 + rise * 0.75), at(r * 0.68, y0 + rise * 0.8), at(r * 0.97, y0 + 1), at(r, y0 - 7)], 36)
            tube(f'arm{tier}{i}', arm, np.linspace(1.7, 1.2, 36), brass, gold, 12)
            curl = curve([at(r * 0.55, y0 + rise * 0.86), at(r * 0.70, y0 + rise * 0.3), at(r * 0.56, y0 - 1), at(r * 0.44, y0 + rise * 0.25), at(r * 0.53, y0 + rise * 0.42)], 30)
            tube(f'curl{tier}{i}', curl, np.linspace(1.0, 0.5, 30), brass, gold, 8)
            lathe('cup', [(0.4, 0), (4.6, -2.0), (5.4, -3.2), (4.4, -3.0), (0.4, -1.6)], brass, (0.80, 0.53, 0.20), at(r, y0 - 5), None, 24)
            lathe('candle', [(0.2, 0), (1.7, 0), (1.6, -10), (0.9, -10.6), (0.2, -10.3)], wax, (0.93, 0.88, 0.76), at(r, y0 - 7), None, 16)
            lathe('flame', [(0.1, 0), (1.25, -1.6), (1.35, -2.8), (0.8, -5.0), (0.1, -7.4)], fire, (1.0, 0.78, 0.40), at(r, y0 - 18), None, 12)
            gem('drop', at(r, y0 + 4.5), 2.3, 9.5, glass, a)
            gem('drop2', at(r * 0.70, y0 + rise * 0.84 + 5), 1.9, 7.5, glass, a)
            # гирлянда подвесок к соседнему рожку
            b = a + tau / n; e = np.array([cos(b), 0, sin(b)]) * r + np.array([0, y0, 0]); s = at(r, y0)
            for k in range(1, 7 if tier == 0 else 5):
                u = k / (7 if tier == 0 else 5); p = s + (e - s) * u + np.array([0, 13 * 4 * u * (1 - u) * 0.8, 0]); gem('bead', p + (0, 1.2, 0), 1.35, 3.6, glass, u * 5)
        # нити от верха к рожкам
        for i in range(n if tier == 0 else 0):
            a = (i + 0.5) / n * tau + start; s, e = np.array([5 * cos(a), -40, 5 * sin(a)]), np.array([r * 0.92 * cos(a), y0 - 2, r * 0.92 * sin(a)])
            for k in range(1, 12): u = k / 12; gem('string', s + (e - s) * u + np.array([0, 16 * u * (1 - u) * 1.6, 0]), 1.25, 3.4, glass, u * 7 + i)
    for i in range(10): a = i / 10 * tau; gem('low', np.array([6.4 * cos(a), 10, 6.4 * sin(a)]), 1.9, 9, glass, a)
    gem('last', (0, 25, 0), 4.6, 15, glass, 0.3, 8)


def lustre(sc, out, samples, scale, only):
    M = materials(); groups = rig(sc); frame(sc, LUSTRE, scale); clear(); chandelier(M)
    a, b = real_takes(sc, f'{out}/lustre', samples, groups)
    np.savez_compressed(f'{out}/lustre-00.npz', hall=a, top=b)


def rig(sc):
    """Мягкий свет зала: окна сзади и сбоку, темнота снизу. Возвращает две группы: зал и свет от шара."""
    hall = [lamp(sc, (-420, -120, 260), 3.0, 120), lamp(sc, (460, -160, 120), 2.4, 90), lamp(sc, (0, -60, 640), 4.0, 90), lamp(sc, (60, -200, -420), 3.0, 110)]
    return hall, [lamp(sc, (150, -420, 230), 1.4, 330)]


def real_takes(sc, out, samples, groups):
    """Кадр в настоящих красках: под светом зала и под светом от шара."""
    pics = []
    world(sc, 0.10)
    for g in range(2):
        for i, ls in enumerate(groups):
            for o in ls: o.hide_render = i != g
        if g: world(sc, 0.0)
        pics.append(shoot(sc, f'{out}-{g}.exr', samples))
    return pics


def crystal():
    """Хрусталь: не прозрачный (под ним всё равно зал), а гранёный — зеркалит и чуть светится гранями."""
    m = bpy.data.materials.new('glass'); m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (0.62, 0.74, 0.86, 1); p.inputs['Roughness'].default_value = 0.05; p.inputs['Metallic'].default_value = 0.75; p.inputs['Coat Weight'].default_value = 1.0
    return m


def flame():
    m = bpy.data.materials.new('fire'); m.use_nodes = True; t = m.node_tree
    e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (1.0, 0.62, 0.22, 1); e.inputs[1].default_value = 3.0
    t.links.new(e.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
    return m


def materials():
    return {'skin': paint('skin', 0.36, 0, 0.6), 'brass': paint('brass', 0.24, 1.0), 'wood': paint('wood', 0.35, 0, 0.5), 'vinyl': paint('vinyl', 0.22, 0, 0.6), 'eye': paint('eye', 0.12, 0, 1.0), 'glass': crystal(), 'wax': paint('wax', 0.5), 'fire': flame()}


def octo(sc, out, samples, scale, only):
    M = materials(); groups = rig(sc); frame(sc, OCTO, scale)
    for k in only if only is not None else range(SCRATCH + 1):
        t = time.time(); clear(); octopus(k, M)
        a, b = real_takes(sc, f'{out}/octo', samples, groups)
        np.savez_compressed(f'{out}/octo-{k:02d}.npz', hall=a, top=b)
        print('кадр', k, f'{time.time() - t:.1f} с', flush=True)


# ---------- Листы для игры ----------
# Цвета хранятся корнем (в игре возводятся в квадрат). Призраки — один лист: r — рассеянный свет, g — край силуэта, b — свет от шара, a — форма.
# Осьминог и люстра — два: в зале (a — форма) и в свете от шара (a — что светится само)
def sheet(out, who, cols, keys):
    n = len(__import__('glob').glob(f'{out}/{who}-??.npz')); pics = [np.load(f'{out}/{who}-{k:02d}.npz') for k in range(n)]
    return [np.concatenate([np.concatenate([row[i] if i < len(row) else np.zeros_like(row[0]) for i in range(cols)], 1) for row in [[keys[j](z) for z in pics][q:q + cols] for q in range(0, n, cols)]], 0) for j in range(len(keys))]


def bleed(a, turns=6):
    """Цвет под прозрачным — от соседей: иначе край у формы темнеет."""
    c, m = a[..., :3] * (a[..., 3:] > 0.5), (a[..., 3] > 0.5).astype(np.float32)
    for _ in range(turns):
        s, w = np.zeros_like(c), np.zeros_like(m)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)): q = np.roll(m, (dy, dx), (0, 1)); s += np.roll(c, (dy, dx), (0, 1)) * q[..., None]; w += q
        new = (m == 0) & (w > 0); c[new] = s[new] / w[new][:, None]; m[new] = 1
    return np.concatenate([c, a[..., 3:]], -1)


def pack(src, dst):
    from PIL import Image
    root = lambda x: np.sqrt(np.clip(x, 0, 1))
    def put(name, a, q): im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA'); im.save(f'{dst}/{name}.webp', quality=q, method=6, exact=True, alpha_quality=90); print(name, im.size, os.path.getsize(f'{dst}/{name}.webp') // 1024, 'КБ')
    straight = lambda a: np.concatenate([a[..., :3] / np.maximum(a[..., 3:], 1e-3), a[..., 3:]], -1)
    lum = lambda z: (z['col'][..., :3] / np.maximum(z['col'][..., 3:], 1e-3)) @ [0.3, 0.5, 0.2]
    for who, cols, q in (('ghosts', 6, 84), ('bow', 4, 72)):
        if not os.path.exists(f'{src}/{who}-00.npz'): continue
        put(who, bleed(sheet(src, who, cols, [lambda z: np.stack([root(z['amb'] * lum(z)), np.clip(z['edge'], 0, 1), root(z['top'] * lum(z)), z['col'][..., 3]], -1)])[0]), q)
    for who, cols in (('octo', 5), ('lustre', 1)):
        if not os.path.exists(f'{src}/{who}-00.npz'): continue
        hall, top = sheet(src, who, cols, [lambda z: straight(z['hall']), lambda z: np.concatenate([straight(z['top'])[..., :3], z['hall'][..., 3:]], -1)])
        glow = np.clip((hall[..., 0] - 0.8) * 5, 0, 1) * np.clip((0.75 - hall[..., 2]) * 5, 0, 1) * np.clip((hall[..., 1] - 0.5) * 5, 0, 1) if who == 'lustre' else np.zeros(hall.shape[:2])
        put(who, bleed(np.concatenate([root(hall[..., :3]), hall[..., 3:]], -1)), 88)
        put(who + '-lit', np.concatenate([bleed(np.concatenate([root(top[..., :3]), hall[..., 3:]], -1))[..., :3], 1 - 0.5 * glow[..., None]], -1), 86)


if __name__ == '__main__' and sys.argv[1] == 'pack': pack(sys.argv[2], sys.argv[3]); sys.exit()
if __name__ == '__main__':
    out, who = sys.argv[1], sys.argv[2]
    samples, scale = int(sys.argv[3]) if len(sys.argv) > 3 else 48, float(sys.argv[4]) if len(sys.argv) > 4 else 1.7
    only = [int(k) for k in sys.argv[5].split(',')] if len(sys.argv) > 5 else None
    os.makedirs(out, exist_ok=True)
    {'ghosts': ghosts, 'bow': bow, 'octo': octo, 'lustre': lustre}[who](scene(samples), out, samples, scale, only)
