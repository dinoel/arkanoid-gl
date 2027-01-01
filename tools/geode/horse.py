"""Золотой морской конёк для bake.py: туловище с костяными кольцами вдоль хребта из plan.py, голова с короной, плавники.
Мерки — px поля от середины статуи, x вправо, y вниз; в Blender всё делится на 100, y переворачивается, z — к зрителю."""
import bpy, math
import numpy as np
from math import tau, pi
from skimage import measure
import plan

HEAD = (-20.0, -112.0)
EYE = (-27.0, -115.0)                # где глаз: игра откроет его, когда конёк проснётся
RIDGES = np.radians([0, 40, 88, 132, 180, 228, 272, 320])


def mesh(name, verts, faces, mat, smooth=True):
    v = np.asarray(verts, float) * (0.01, -0.01, 0.01)
    f = np.asarray(faces, int)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    n = f.shape[1]
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, n, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(f), smooth))
    me.update(calc_edges=True); me.validate()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def sheet(name, p, mat, wrap=False):
    """Поверхность из сетки точек p[i, j]; wrap — замкнута по j."""
    a, b = p.shape[:2]
    i, j = np.meshgrid(np.arange(a - 1), np.arange(b if wrap else b - 1), indexing='ij')
    k = lambda u, v: (u * b + v % b).ravel()
    return mesh(name, p.reshape(-1, 3), np.stack([k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)], 1), mat)


def frame():
    s, c, r = plan.spine(1500)
    t = np.gradient(c, s, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
    n = np.stack([-t[:, 1], t[:, 0]], 1) * -1       # к спине: справа от направления вниз
    step = 0.5 * r + 3.2                            # расстояние между кольцами
    u = np.r_[0, np.cumsum(np.diff(s) / step[1:])]
    return s, c, r, t, n, u


def body(mat):
    s, c, r, t, n, u = frame()
    th = np.linspace(0, tau, 420, endpoint=False)
    U, TH = u[:, None], th[None]
    f = np.abs(U - np.round(U))                     # 0 — на кольце, 0.5 — между
    ang = lambda a: np.angle(np.exp(1j * (TH - a)))
    trunk = np.clip((r[:, None] - 12) / 14, 0, 1)
    k = 1 + (0.085 - 0.02 * trunk) * np.exp(-(f / 0.15) ** 2) - 0.045 * np.sin(pi * f) ** 2
    for a in RIDGES:
        d = ang(a)
        k = k + 0.045 * np.exp(-(d / 0.09) ** 2) * (0.5 + 0.5 * trunk)
        k = k + (0.13 + 0.05 * (abs(a - RIDGES[1]) < 0.1)) * np.exp(-(f / 0.17) ** 2 - (d / 0.17) ** 2)
        # бусина на пластине между кольцами и рёбрами
    for i, a in enumerate(RIDGES):
        b = a + (np.angle(np.exp(1j * (RIDGES[(i + 1) % 8] - a)))) / 2
        k = k + 0.035 * trunk * np.exp(-((f - 0.5) / 0.13) ** 2 - (ang(b) / 0.12) ** 2)
        for q in (-1, 1): k = k + 0.012 * trunk * np.exp(-((f - 0.5) / 0.05) ** 2) * np.exp(-((ang(b) - q * 0.21) / 0.07) ** 2)
    end = np.clip((s - 6) / 10, 0, 1)[:, None]      # у шеи кольца сходят на нет
    k = 1 + (k - 1) * end
    R = r[:, None] * k
    x = c[:, None, 0] + R * np.cos(TH) * n[:, None, 0]
    y = c[:, None, 1] + R * np.cos(TH) * n[:, None, 1]
    z = R * np.sin(TH) * 0.92 + 0
    # виток хвоста уходит чуть вглубь, чтобы кончик лежал поверх
    z = z + np.interp(s, [s[-1] * 0.72, s[-1]], [0, 7])[:, None]
    sheet('body', np.stack([np.broadcast_to(x, z.shape), np.broadcast_to(y, z.shape), z], -1), mat, wrap=True)
    m = len(s) - 1
    ball('tip', (*c[m], 7), r[m] * 1.05, mat)


def ball(name, c, r, mat, squash=(1, 1, 1)):
    a, b = np.meshgrid(np.linspace(0, pi, 60), np.linspace(0, tau, 90, endpoint=False), indexing='ij')
    p = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1) * np.array(squash) * r + np.array(c)
    return sheet(name, p, mat, wrap=True)


def head(mat):
    h = 0.55
    ax = [np.arange(-98, 34, h), np.arange(-172, -66, h), np.arange(-26, 30, h)]
    X, Y, Z = np.meshgrid(*ax, indexing='ij')
    def ell(c, r, a=0):
        co, si = math.cos(a), math.sin(a)
        x, y = X - c[0], Y - c[1]
        x, y = x * co + y * si, y * co - x * si
        q = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + ((Z - (c[2] if len(c) > 2 else 0)) / r[2]) ** 2)
        g = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + ((Z - (c[2] if len(c) > 2 else 0)) / r[2] ** 2) ** 2) + 1e-6
        return q * (q - 1) / g
    def cone(a, b, ra, rb):
        a, b = np.array(a, float), np.array(b, float)
        d = b - a; l = d @ d
        q = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / l, 0, 1)
        return np.sqrt((X - a[0] - d[0] * q) ** 2 + (Y - a[1] - d[1] * q) ** 2 + (Z - a[2] - d[2] * q) ** 2) - (ra + (rb - ra) * q)
    def join(a, b, k):
        q = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b + (a - b) * q - k * q * (1 - q)
    d = ell((-20, -113), (24, 19, 16.5), -0.15)
    d = join(d, ell((-2, -104, 0), (18, 19.5, 17.5), 0.5), 7)                        # щека
    d = join(d, cone((-34, -107, 0), (-72, -87, 0), 10.5, 6.2), 9)                   # рыльце
    d = join(d, cone((-72, -87, 0), (-80, -83, 0), 6.0, 8.2), 3)
    d = join(d, cone((0, -104, 0), (17, -91, 0), 16, 17.5), 7)                       # шея
    d = join(d, cone((-14, -126, 0), (-7, -143, 0), 9.5, 6.2), 6)                    # корона
    top = np.array((-6, -146, 0.0))
    for i, (a, up, l) in enumerate([(-0.2, 13, 10), (0.9, 12, 11), (2.0, 11, 10), (3.1, 13, 10), (4.2, 10, 9), (5.3, 10, 9)]):
        e = top + np.array((math.cos(a) * l, -up, math.sin(a) * l * 0.9))
        d = join(d, cone(top + (0, 3, 0), e, 3.4, 1.15), 2.4)
        d = join(d, cone(e, e + (0, 0, 0.01), 1.9, 1.9), 1.0)
    for a, b, ra, rb in [((-38, -122, 0), (-45, -132, 0), 5, 1.2), ((-24, -128, 8), (-28, -139, 11), 5, 1.2), ((-24, -128, -8), (-28, -139, -11), 5, 1.2),
                         ((-52, -103, 0), (-56, -110, 0), 4, 1.1), ((12, -112, 0), (21, -120, 0), 5, 1.2), ((2, -92, 13), (-3, -84, 18), 5, 1.2), ((18, -100, 0), (29, -104, 0), 5, 1.2)]:
        d = join(d, cone(a, b, ra, rb), 4)
    # складки на щеке: дуги, как рёбра раковины
    q = np.hypot(X + 14, Y + 100)
    cheek = np.exp(-((q - 14) / 11) ** 2) * (Z > 0) * np.clip((X + 12) / 10, 0, 1)
    d = d - 0.75 * cheek * np.cos((np.arctan2(Y + 100, X + 14)) * 17)
    # кольца на рыльце
    v = ((X + 34) * -38 + (Y + 107) * 20) / 42.9
    d = d - 0.55 * np.exp(-((v - 26) / 14) ** 2) * (np.cos(v * tau / 6.2) ** 3) * (X < -44)
    # рот
    d = np.maximum(d, -(ell((-88.5, -79, 0), (6, 3.2, 5.2), -0.45)))
    # глазница с ободком и сомкнутое веко
    e = np.hypot(X - EYE[0], Y - EYE[1])
    d = np.maximum(d, -ell((EYE[0], EYE[1], 17.5), (8.6, 8.6, 7)))
    rim = np.sqrt((e - 9.2) ** 2 + (Z - 14.2) ** 2) - 2.1
    d = join(d, rim, 1.6)
    lid = np.sqrt((X - EYE[0]) ** 2 + (Y - EYE[1]) ** 2 + (Z - 9.5) ** 2) - 8.3
    slit = np.abs((Y - EYE[1] - 2.2) - 0.045 * ((X - EYE[0]) ** 2) * -1 - 0.4)
    lid = lid + 1.5 * np.exp(-(slit / 0.75) ** 2) * (e < 8)
    d = np.minimum(d, lid)
    v, f, _, _ = measure.marching_cubes(d, 0, spacing=(h, h, h))
    v += [a[0] for a in ax]
    o = mesh('head', v, f, mat)
    m = o.modifiers.new('s', 'SMOOTH'); m.factor, m.iterations = 0.5, 2
    return o


def fin(name, mat, base, out, length, rays, wave, thick=1.1, depth=0.0, tilt=0.0):
    """Плавник-веер: base(u) — точка у основания, out(u) — куда растёт, length(u) — на сколько; rays лучей, край волной."""
    a, b = 260, 90
    U, V = np.meshgrid(np.linspace(0, 1, a), np.linspace(0, 1, b), indexing='ij')
    B, O, Ln = base(U), out(U), length(U)
    ray = np.abs(np.sin(U * pi * rays)) ** 0.5       # 0 — на луче
    Ln = Ln * (1 - 0.13 * (1 - np.abs(np.cos(U * pi * rays))) ** 1.0)
    z = depth + tilt * V * Ln + wave * V * np.sin(U * rays * 0.9 + V * 2.4)
    h = thick * (1.0 - 0.75 * V) * (1 + 1.5 * (1 - ray)) + 0.35
    h = h + 0.35 * (np.cos(V * 26 + 0.8 * np.sin(U * pi * rays)) > 0.8) * (V > 0.1)
    for side in (1, -1):
        p = np.stack([B[0] + O[0] * V * Ln, B[1] + O[1] * V * Ln, z + side * h], -1)
        sheet(name + str(side), p, mat)


def fins(mat):
    s, c, r, t, n, u = frame()
    lo, hi = np.searchsorted(c[:900, 1], 2), np.searchsorted(c[:900, 1], 74)   # спинной
    at = lambda q: (lo + (hi - lo) * q)
    I = np.arange(len(s))
    f = lambda arr, q: np.interp(at(q), I, arr)
    fin('dorsal', mat, lambda q: (f(c[:, 0], q) + f(n[:, 0], q) * f(r, q) * 0.92, f(c[:, 1], q) + f(n[:, 1], q) * f(r, q) * 0.92),
        lambda q: (np.cos(0.5 - 1.15 * q) * 1.0, -np.sin(0.5 - 1.15 * q)), lambda q: 9 + 36 * np.sin(pi * np.clip(q * 0.92 + 0.05, 0, 1)) ** 0.7, 13, 2.4, 1.2)
    fin('pectoral', mat, lambda q: (9 + 5 * q, -97 + 13 * q), lambda q: (np.cos(0.55 - 1.5 * q), -np.sin(0.55 - 1.5 * q)), lambda q: 12 + 15 * np.sin(pi * np.clip(q * 0.9 + 0.08, 0, 1)) ** 0.7,
        7, 1.2, 0.9, depth=17, tilt=0.12)


def build(mat):
    body(mat); head(mat); fins(mat)
