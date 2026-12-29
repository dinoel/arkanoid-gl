"""Обитатели глыбы для bake.py: мурена (голова с раскрытой пастью в четырёх кадрах и прямое туловище), малёк конька и кусок
магнитной руды. Мерки — px поля, x вправо, y вниз, z — к зрителю; в Blender всё делится на 100, y переворачивается."""
import bpy, math
import numpy as np
from math import tau, pi, cos, sin
from scipy.spatial import cKDTree
from skimage import measure


def mesh(name, v, f, mat, col=None, smooth=True):
    v = np.asarray(v, float) * (0.01, -0.01, 0.01); f = np.asarray(f, int)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    n = f.shape[1]
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, n, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(f), smooth))
    me.update(calc_edges=True); me.validate()
    if col is not None:
        a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([np.broadcast_to(col, (len(v), 3)), np.ones((len(v), 1))], 1).astype(np.float32).ravel())
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def ball(name, c, r, mat, col=None, squash=(1, 1, 1)):
    a, b = np.meshgrid(np.linspace(0, pi, 48), np.linspace(0, tau, 72, endpoint=False), indexing='ij')
    p = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1) * np.array(squash) * r + np.array(c)
    i, j = np.meshgrid(np.arange(47), np.arange(72), indexing='ij')
    k = lambda u, v: (u * 72 + v % 72).ravel()
    return mesh(name, p.reshape(-1, 3), np.stack([k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)], 1), mat, col)


class Clay:
    """Поле расстояний на сетке: формы сливаются мягко (join)."""
    def __init__(self, box, h):
        self.h, self.box = h, box
        self.X, self.Y, self.Z = np.meshgrid(*[np.arange(a, b, h) for a, b in box], indexing='ij')
    def cone(self, a, b, ra, rb, flat=1.0):
        """flat — во сколько раз форма тоньше к зрителю."""
        a, b = np.array(a, float), np.array(b, float); d = b - a; l = d @ d + 1e-9
        X, Y, Z = self.X, self.Y, self.Z
        q = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / l, 0, 1)
        return np.sqrt((X - a[0] - d[0] * q) ** 2 + (Y - a[1] - d[1] * q) ** 2 + ((Z - a[2] - d[2] * q) / flat) ** 2) - (ra + (rb - ra) * q)
    def ell(self, c, r, a=0):
        x, y, z = self.X - c[0], self.Y - c[1], self.Z - c[2]
        x, y = x * cos(a) + y * sin(a), y * cos(a) - x * sin(a)
        q = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        return q * (q - 1) / (np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2) + 1e-6)
    def mesh(self, d):
        v, f, n, _ = measure.marching_cubes(d, 0, spacing=(self.h,) * 3)
        return v + [a for a, _ in self.box], f, n


def join(a, b, k):
    q = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * q - k * q * (1 - q)


# ---------- Мурена ----------
JAWS = (0.0, 0.22, 0.5, 0.86)             # раскрытие пасти в кадрах, рад
HEAD = (-74, 12, -40, 46)                 # кадр головы: x0, x1, y0, y1; шея — в точке (0, 0), смотрит влево
TRUNK = (0, 236, -34, 26)                 # туловище: шея слева
EYE = (-37.0, -11.5, 9.4)
HINGE = np.array([-15.0, 5.0])
GIRTH, FLAT = 18.0, 0.82
NET, SPOT = np.array([0.95, 0.68, 0.26]), np.array([0.030, 0.035, 0.085])
FLESH = np.array([0.80, 0.30, 0.30])


def turn(p, a, c=HINGE):
    x, y = p[..., 0] - c[0], p[..., 1] - c[1]
    return np.stack([c[0] + x * cos(a) - y * sin(a), c[1] + x * sin(a) + y * cos(a), p[..., 2]], -1)


SEEDS = None
def pattern(v):
    """Сетка леопардовой мурены: тёмные пятна, между ними золотистая сеть; к морде пятна мельче, брюхо светлее."""
    global SEEDS
    if SEEDS is None:
        r = np.random.default_rng(4); pts = []
        def fill(x0, x1, step):
            n = int((x1 - x0) * 80 * 60 / step ** 3 * 1.5)
            c = r.uniform((x0, -40, -26), (x1, 40, 26), (n, 3)); keep = []
            t = np.zeros(n, bool)
            tree = cKDTree(c)
            for i in range(n):
                if t[i]: continue
                keep.append(c[i]); t[tree.query_ball_point(c[i], step * 0.8)] = True
            return keep
        pts = fill(-80, -46, 5.6) + fill(-46, -22, 7.0) + fill(-22, 6, 8.8) + fill(6, 250, 11.0)
        SEEDS = cKDTree(np.array(pts))
    w = v + 1.3 * np.stack([np.sin(v[:, 1] * 0.7 + v[:, 0] * 0.31), np.sin(v[:, 0] * 0.6 + 1), np.sin(v[:, 1] * 0.5 + v[:, 0] * 0.4 + 2)], -1)
    d, _ = SEEDS.query(w, k=2)
    size = np.interp(v[:, 0], [-60, -30, 10], [0.9, 1.25, 1.7])
    net = 1 - np.clip(((d[:, 1] - d[:, 0]) - size * 0.55) / (size * 0.9), 0, 1)
    belly = np.clip((v[:, 1] - 6) / 12, 0, 1)
    c = SPOT + (NET - SPOT) * (net ** 1.2)[:, None]
    c = c * (1 - 0.35 * belly[:, None]) + np.array([0.55, 0.34, 0.16]) * 0.35 * belly[:, None]
    return c * (0.86 + 0.14 * np.sin(v[:, :1] * 0.23) * np.sin(v[:, 1:2] * 0.31))


def skin_mat(nodes):
    m, t, p = nodes('eel')
    c = t.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'col'
    t.links.new(c.outputs[0], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.34; p.inputs['Coat Weight'].default_value = 0.55; p.inputs['Coat Roughness'].default_value = 0.12
    p.inputs['Subsurface Weight'].default_value = 0.06; p.inputs['Subsurface Radius'].default_value = (0.05, 0.02, 0.01)
    return m


def eel_head(jaw, nodes):
    m = skin_mat(nodes)
    g = Clay(((-74, 12), (-40, 48), (-22, 22)), 0.45)
    X, Y, Z = g.X, g.Y, g.Z
    up, low = -0.34 * jaw, 0.66 * jaw                                     # верхняя челюсть приподнимается, нижняя опускается
    P = np.stack([X, Y, Z], -1)
    def in_frame(a):
        q = turn(P, a); c = Clay.__new__(Clay); c.X, c.Y, c.Z = q[..., 0], q[..., 1], q[..., 2]; return c
    u, l = in_frame(-up), in_frame(low)
    neck = g.cone((40, 0, 0), (-4, 0, 0), GIRTH, GIRTH + 0.5, FLAT)
    top = u.cone((-4, -1.5, 0), (-30, -7, 0), GIRTH, 13.5, FLAT)
    top = join(top, u.cone((-30, -7, 0), (-55, -5, 0), 13, 7.2, 0.86), 6)
    top = join(top, u.cone((-55, -5, 0), (-63, -3.4, 0), 7, 5.0, 0.95), 3)
    top = join(top, u.cone((-22, -15, 0), (-38, -14.5, 0), 6.5, 5, 1.2), 7)                   # лоб
    top = np.maximum(top, (u.Y - np.interp(u.X, [-70, -58, -40, -18, 0, 30], [0.4, 1.2, 2.2, 4.6, 30, 40])))   # нёбо
    bot = l.cone((-2, 8, 0), (-22, 10.5, 0), 12.5, 9.2, 0.98)
    bot = join(bot, l.cone((-22, 10.5, 0), (-50, 8.6, 0), 8.6, 5.6, 1.0), 4)
    bot = join(bot, l.cone((-50, 8.6, 0), (-60, 7.0, 0), 5.6, 4.0, 1.05), 3)
    bot = np.maximum(bot, -(l.Y - np.interp(l.X, [-70, -58, -40, -18, -8, 0, 30], [1.8, 2.2, 3.2, 5.0, -4, -30, -40])))
    gap = 0.9
    throat = g.cone((2, 5, 0), (-15, 7, 0), 13.5, 10.5, 0.9)
    d = join(join(top, neck, 5), join(bot, throat, 5), 1.0 + 1.6 * jaw)
    # угол пасти затянут мясом: насквозь её не видно
    if jaw > 0.05:
        mid, half = (up * -0.5 + low * 0.5) * 0.5, (low - up) * 0.5
        a = np.arctan2(Y - HINGE[1], -(X - HINGE[0])) - (low + up) * 0.5
        q = np.hypot(X - HINGE[0], Y - HINGE[1])
        web = np.maximum(np.maximum(np.abs(a) * q - half * q - 2.5, q - (15 + 11 * (np.abs(a) / half) ** 2)), np.abs(Z) - 7.5)
        web = np.where(X < HINGE[0] + 4, web, 9)
        d = join(d, web, 1.5)
    # жаберная дыра, складки у неё, ноздри
    d = np.maximum(d, -g.ell((-1.5, 4.0, 14.5), (3.6, 2.6, 5)))
    for k in range(4): d = d + 0.5 * np.exp(-((np.hypot(X + 1.5 - 5 - 4.2 * k, Y - 4 - 0.5 * k) - 5 - 1.5 * k) / 0.8) ** 2) * (Z > 0) * (X > 2)
    for s in (-1, 1):
        a = turn(np.array([[-61, -6.5, 3.2 * s], [-66.5, -10.5, 4.6 * s], [-41, -18.5, 5.2 * s], [-42, -23, 6.4 * s]]), up)
        d = join(d, g.cone(a[0], a[1], 1.9, 1.35), 1.2); d = join(d, g.cone(a[2], a[3], 1.9, 1.3), 1.4)
    e = turn(np.array(EYE), up)
    for s in (-1, 1):
        c = (e[0], e[1], s * e[2])
        rim = np.sqrt((np.hypot(X - c[0], Y - c[1]) - 5.0) ** 2 + (Z - c[2] - s * 0.6) ** 2) - 1.15
        d = join(d, rim, 1.2)
        d = np.maximum(d, -(np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - 4.5))
    # плавник по хребту начинается за затылком
    fin = np.maximum(np.maximum(np.abs(Z) - np.interp(Y, [-30, -18, -10], [0.5, 1.8, 3]), -(Y + np.interp(X, [-16, 0, 14], [15, 25.5, 28]) + 0.8 * np.sin(X * 0.9))), Y + 10)
    d = join(d, np.where(X > -17, fin, 9), 1.6)
    v, f, n = g.mesh(d)
    # краска: узор кожи; внутри пасти — мясо; край плавника светлый
    rest = v.copy()
    a = turn(v, -up); b = turn(v, low)
    isup = v[:, 1] < HINGE[1] + (v[:, 0] - HINGE[0]) * math.tan((low - up) * -0.16)
    rest = np.where(((v[:, 0] < -15))[:, None], np.where(isup[:, None], a, b), v)
    c = pattern(rest)
    ny = n[:, 1]
    ang = np.where(isup, -up, low)
    away = np.where(isup, ny, -ny)                                        # смотрит ли грань в пасть
    lip = np.where(isup, np.interp(a[:, 0], [-70, -58, -40, -18, 0], [0.4, 1.2, 2.2, 4.6, 8]) - a[:, 1], b[:, 1] - np.interp(b[:, 0], [-70, -58, -40, -18, 0], [1.8, 2.2, 3.2, 5.0, 2]))
    inside = np.clip((1.6 - np.abs(lip)) / 0.8, 0, 1) * (v[:, 0] < -12)
    q = np.hypot(v[:, 0] - HINGE[0], v[:, 1] - HINGE[1])
    deep = (np.abs(v[:, 2]) < 8.2) & (q < 28) & (a[:, 1] > np.interp(a[:, 0], [-40, -18], [2.6, 5.0])) & (b[:, 1] < np.interp(b[:, 0], [-40, -18], [2.8, 4.6])) & (v[:, 0] < HINGE[0] + 3) if jaw > 0.05 else np.zeros(len(v), bool)
    k = np.maximum(inside, deep.astype(float))
    c = c * (1 - k[:, None]) + FLESH * (0.22 + 0.78 * np.clip((q - 12) / 24, 0, 1))[:, None] * k[:, None]
    edge = np.clip((-v[:, 1] - 20.5) / 3, 0, 1) * (v[:, 0] > -14)
    c = c * (1 - 0.7 * edge[:, None]) + NET * 0.7 * edge[:, None]
    o = mesh('head', v, f, m, np.clip(c, 0.004, 1))
    s = o.modifiers.new('s', 'SMOOTH'); s.factor, s.iterations = 0.5, 2
    # глаза: белёсый белок, жёлтая радужка, чёрный зрачок под блестящей роговицей
    em, t, p = nodes('eye')
    vc = t.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'col'
    t.links.new(vc.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = 0.06; p.inputs['Coat Weight'].default_value = 1
    for s in (-1, 1):
        o = ball('eye', (e[0], e[1], s * (e[2] + 0.2)), 4.3, em)
        q = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', q); q = q.reshape(-1, 3) * (100, -100, 100)
        r = np.hypot(q[:, 0] - e[0] + 0.5, q[:, 1] - e[1])
        c = np.where((r < 1.75)[:, None], (0.004, 0.004, 0.01), np.where((r < 3.3)[:, None], np.array([1.0, 0.72, 0.10]) * (0.55 + 0.45 * (r[:, None] / 3.3)), (0.10, 0.05, 0.03)))
        at = o.data.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel())
    # зубы: иглы, загнутые к глотке
    tm, t, p = nodes('tooth'); p.inputs['Base Color'].default_value = (0.95, 0.90, 0.74, 1); p.inputs['Roughness'].default_value = 0.18; p.inputs['Coat Weight'].default_value = 0.6
    r = np.random.default_rng(6)
    def tooth(x, side, isup, l):
        half = np.interp(x, [-63, -56, -40, -20], [1.8, 4.6, 7.6, 9.0]) * 0.88
        y0 = np.interp(x, [-70, -58, -40, -18], [0.2, 1.0, 2.0, 4.2]) if isup else np.interp(x, [-70, -58, -40, -18], [2.0, 2.4, 3.4, 5.2])
        n, s = 10, np.linspace(0, 1, 9)
        pts = []
        for q in s:
            c = np.array([x + 2.0 * q * q + 0.0, y0 + (1 if isup else -1) * l * q, side * half * (1 - 0.12 * q)])
            for k in range(n): pts.append(c + (1 - q) ** 0.8 * 0.95 * np.array([cos(k * tau / n), 0, sin(k * tau / n)]))
        pts = turn(np.array(pts), up if isup else -low)
        i, j = np.meshgrid(np.arange(8), np.arange(n), indexing='ij'); k = lambda a, b: (a * n + b % n).ravel()
        mesh('t', pts, np.stack([k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)], 1), tm)
    for isup in (True, False):
        for q in range(11):
            x = -60.5 + q * 3.7 + (0 if isup else 1.8)
            for side in (-1, 1): tooth(x, side, isup, (6.6 if q in (1, 2, 5) else 4.4) * r.uniform(0.85, 1.15) * (0.75 if not isup else 1) * (1 - 0.035 * q))


def eel_trunk(nodes):
    x0, x1 = TRUNK[0] - 14, TRUNK[1] + 6
    g = Clay(((x0, x1), (-34, 26), (-20, 20)), 0.55)
    X, Y, Z = g.X, g.Y, g.Z
    r = np.interp(X, [-14, 0, 60, 240], [GIRTH, GIRTH, GIRTH + 0.8, GIRTH - 1])
    d = np.sqrt(Y ** 2 + (Z / FLAT) ** 2) - r
    top = np.interp(X, [-14, 0, 14, 60, 240], [16, 25.5, 28, 29.5, 28.5])
    fin = np.maximum(np.maximum(np.abs(Z - 1.2 * np.sin(X * 0.11) * np.clip((-Y - 17) / 10, 0, 1)) - np.interp(Y, [-30, -18, -10], [0.5, 1.8, 3]), -(Y + top + 0.8 * np.sin(X * 0.9))), Y + 10)
    d = join(d, fin, 1.6)
    d = d + 0.35 * np.exp(-((Y - 1.5) / 0.9) ** 2) * (Z > 0)                                    # боковая линия
    v, f, n = g.mesh(d)
    c = pattern(v)
    edge = np.clip((-v[:, 1] - 20.5) / 3, 0, 1)
    c = c * (1 - 0.7 * edge[:, None]) + NET * 0.7 * edge[:, None]
    ray = np.clip((-v[:, 1] - 18.5) / 2, 0, 1) * (np.sin(v[:, 0] * 1.15) > 0.55)
    c = c * (1 - 0.3 * ray[:, None])
    mesh('trunk', v, f, skin_mat(nodes), np.clip(c, 0.004, 1))


# ---------- Магнитная руда ----------
ORE = (-34, 34, -34, 34)
def ore(nodes):
    m, t, p = nodes('ore')
    c = t.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'col'
    t.links.new(c.outputs[0], p.inputs['Base Color'])
    p.inputs['Metallic'].default_value = 0.92; p.inputs['Roughness'].default_value = 0.2
    r = np.random.default_rng(12)
    OCT = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
    F = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    n = 0
    for ring, size in ((0, 17), (13, 11.5), (20, 8.5), (25, 6), (28, 4)):
        cnt = 1 if not ring else int(tau * ring / (size * 0.95))
        for i in range(cnt):
            a = tau * i / cnt + r.uniform(-0.2, 0.2) + ring
            q = r.normal(size=4); q /= np.linalg.norm(q); w, x, y, z = q
            R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            s = size * r.uniform(0.85, 1.15)
            v = (OCT * s) @ R.T + (cos(a) * ring, sin(a) * ring, 9 - ring * 0.5)
            hue = r.random()
            col = np.array([0.13, 0.15, 0.20]) if hue < 0.55 else np.array([0.10, 0.20, 0.46]) if hue < 0.85 else np.array([0.36, 0.15, 0.42])
            # каждая грань своя: рёбра острые
            vs = np.concatenate([v[list(f)] for f in F]); fs = np.arange(24).reshape(8, 3)
            o = mesh(f'o{n}', vs, fs, m, col, smooth=False); n += 1
            b = o.modifiers.new('b', 'BEVEL'); b.width, b.segments = 0.004, 1


# ---------- Малёк ----------
FRY = (-26, 26, -38, 38)
VIEWS = 16
def fry(gold, nodes):
    """Маленький конёк: большая голова, круглое брюшко, хвост крючком. Возвращает корень, который можно крутить."""
    g = Clay(((-26, 24), (-37, 37), (-13, 13)), 0.36)
    X, Y, Z = g.X, g.Y, g.Z
    d = g.ell((-2, -20, 0), (10.2, 9.0, 8.4), -0.1)
    d = join(d, g.cone((-9, -18.5, 0), (-19.5, -14.6, 0), 4.0, 2.7), 4)
    d = join(d, g.cone((-19.5, -14.6, 0), (-22, -13.6, 0), 2.6, 3.5), 1.4)
    d = join(d, g.cone((3, -15, 0), (5, -7, 0), 6.0, 6.4), 4)
    d = join(d, g.ell((2.0, 1.5, 0), (8.6, 10.4, 7.6), 0.12), 5)
    for a, b in (((-1, -27.5, 0), (0, -32.5, 0)), ((-4.5, -27, 0), (-6.5, -31, 0)), ((2.5, -26.5, 0), (5.6, -30.6, 0))): d = join(d, g.cone(a, b, 2.4, 1.2), 1.8); d = join(d, g.cone(b, b, 1.5, 1.5), 0.5)
    # хвост: крючок вперёд
    pts, rad = [], []
    for q in np.linspace(0, 1, 46):
        a = 0.25 + 5.3 * q ** 1.55
        pts.append((a, q)); rad.append(6.4 * (1 - q) ** 0.75 + 1.25)
    x, y = 3.2, 9.5; line = [(x, y)]
    for a, q in pts[1:]:
        st = 1.12 * (1 - 0.35 * q); x += -sin(a) * st * 1.02; y += cos(a) * st * 1.02; line.append((x, y))
    line = np.array(line); s = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    tail = np.full(X.shape, 1e3)
    for i in range(len(line) - 1):
        k = 0.42 * (0.5 + 0.5 * cos(s[i] * tau / 3.6)) * min(1, s[i] / 5)
        tail = np.minimum(tail, g.cone((*line[i], 0), (*line[i + 1], 0), rad[i] + k, rad[i + 1] + k))
    d = join(d, tail, 3)
    rings = np.exp(-((X - 2) ** 2 / 110 + (Y - 1) ** 2 / 90))
    d = d - 0.42 * rings * np.cos((Y - 0.12 * X) * tau / 4.0) ** 3
    for q in (-1, 1): d = np.maximum(d, -(np.sqrt((X + 5.4) ** 2 + (Y + 21.2) ** 2 + (Z - q * 8.0) ** 2) - 4.0))
    v, f, _ = g.mesh(d)
    root = bpy.data.objects.new('root', None); bpy.context.scene.collection.objects.link(root)
    parts = [mesh('fry', v, f, gold)]
    sm = parts[0].modifiers.new('s', 'SMOOTH'); sm.factor, sm.iterations = 0.5, 3
    # глаз: тёмный, живой, с синим отсветом
    em, t, p = nodes('fryeye'); p.inputs['Base Color'].default_value = (0.008, 0.02, 0.05, 1); p.inputs['Roughness'].default_value = 0.04; p.inputs['Coat Weight'].default_value = 1
    gl, t, p = nodes('glint'); p.inputs['Emission Color'].default_value = (1, 1, 1, 1); p.inputs['Emission Strength'].default_value = 4
    for q in (-1, 1):
        parts.append(ball('e', (-5.4, -21.2, q * 7.0), 4.1, em)); parts.append(ball('g', (-6.6, -22.9, q * 10.6), 0.95, gl))
    # плавники: веера из тонких лучей
    fm, t, p = nodes('fin'); p.inputs['Base Color'].default_value = (1, 0.62, 0.22, 1); p.inputs['Metallic'].default_value = 0.55; p.inputs['Roughness'].default_value = 0.3
    p.inputs['Transmission Weight'].default_value = 0.25
    def fan(name, at, a0, a1, r0, r1, z=0.0, tilt=0.0, n=9):
        U, V = np.meshgrid(np.linspace(0, 1, 90), np.linspace(0, 1, 24), indexing='ij')
        a = a0 + (a1 - a0) * U; L = r0 + (r1 - r0) * V * (0.86 + 0.14 * np.abs(np.cos(U * pi * n)))
        h = 0.35 + 0.35 * (1 - np.abs(np.sin(U * pi * n))) * (1 - 0.6 * V)
        for q in (1, -1):
            p_ = np.stack([at[0] + np.cos(a) * L, at[1] + np.sin(a) * L, z + tilt * V * (r1 - r0) + q * h], -1)
            i, j = np.meshgrid(np.arange(89), np.arange(23), indexing='ij'); k = lambda u, w: (u * 24 + w).ravel()
            parts.append(mesh(name, p_.reshape(-1, 3), np.stack([k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)], 1), fm))
    fan('dorsal', (3, -1), -0.75, 0.62, 7.5, 17)
    for q in (-1, 1): fan('ear', (4, -15), -0.9, 0.5, 2, 9.5, z=q * 6.4, tilt=q * 0.75, n=6)
    for o in parts: o.parent = root
    return root
