"""Корни, на которых глыба висит под потолком: витые, с корой и мхом. Кончики лежат поверх камня. Мерки — px поля."""
import numpy as np
from math import tau
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
import plan
from plan import fbm

X0, Y0, W, H, SCALE = 140.0, 64.0, 440.0, 160.0, 1.8           # область картинки и точек на px
CELLS = [(81, 0), (89, 0), (31, 1), (76, 1), (59, 1), (95, 1)]    # куски, что держатся за потолок (geode.js root), и их доли
rng = np.random.default_rng(5)


def strands():
    """Каждый корень: осевая линия, полутолщина, высота над камнем, доля, насколько далеко от потолка (0…1)."""
    out = []
    polys, _ = plan.polygons(plan.P)
    for i, lobe in CELLS:
        q = np.array(polys[i]); cx, top = plan.P[i][0], q[:, 1].min(); half = np.ptp(q[:, 0]) / 2
        for n in range(2):
            x1 = cx + (n - 0.5) * half * 1.05 + rng.uniform(-5, 5)
            y1 = 336 - 252 * np.sqrt(max(0.05, 1 - ((x1 - 360) / 262) ** 2)) + 6         # где корень ложится на камень
            x0 = x1 + (x1 - 360) * rng.uniform(0.02, 0.24) + rng.uniform(-16, 16)
            reach = rng.uniform(40, 84)
            x2 = x1 + rng.uniform(-22, 22) - (x1 - 360) * 0.1
            p = np.array([(x0, 40), (x0 + rng.uniform(-6, 6), 62), ((x0 + x1) / 2 + rng.uniform(-9, 9), (66 + y1) / 2), (x1, y1), ((x1 + x2) / 2 + rng.uniform(-9, 9), y1 + reach * 0.5), (x2, y1 + reach)])
            keep = np.r_[True, np.diff(p[:, 1]) > 3]; p = p[keep]
            r = rng.uniform(9, 13.5)
            add(out, p, r, rng.uniform(3, 9), lobe, 0, 1)
            for k in range(rng.integers(2, 4)):                                       # отростки
                c, rr, *_ = out[-1 - k]
                j = int(len(c) * rng.uniform(0.35, 0.75)); a = rng.choice((-1, 1)) * rng.uniform(0.5, 1.15); l = rng.uniform(16, 44)
                t = c[j] - c[j - 8]; t = t / np.hypot(*t); d = np.array((t[0] * np.cos(a) - t[1] * np.sin(a), t[0] * np.sin(a) + t[1] * np.cos(a)))
                b = np.array([c[j], c[j] + d * l * 0.4 + t * 3, c[j] + d * l * 0.75 + rng.uniform(-4, 4, 2) + (0, 5), c[j] + d * l + (0, 11)])
                add(out, b, rr[j] * 0.55, 2.5, lobe, j / len(c), 1)
    return out


def add(out, p, r, z, lobe, a, b):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    u = np.linspace(0, s[-1], 420)
    c = CubicSpline(s, p)(u)
    c[:, 0] += 3.2 * fbm(u, 0 * u + 31 * len(out), 8, 26, 3)
    f = u / s[-1]
    out.append((c, r * (1 - 0.88 * f ** 1.5) * (1 + 0.16 * fbm(u, 0 * u + 17 * len(out), 9, 15, 3)), z * (1 - 0.7 * f), lobe, a + (b - a) * f, u))


def model():
    w, h = round(W * SCALE), round(H * SCALE)
    x, y = np.meshgrid(X0 + (np.arange(w) + 0.5) / SCALE, Y0 + (np.arange(h) + 0.5) / SCALE)
    z = np.full(x.shape, -9.0); lobe = np.zeros(x.shape, int); along = np.zeros(x.shape); col = np.zeros((*x.shape, 3))
    pts = np.stack([x, y], -1)
    for n, (c, r, up, l, f, u) in enumerate(strands()):
        m = (x > c[:, 0].min() - 14) & (x < c[:, 0].max() + 14) & (y > c[:, 1].min() - 14) & (y < c[:, 1].max() + 14)
        d, i = cKDTree(c).query(pts[m])
        t = np.gradient(c, axis=0)[i]; q = pts[m] - c[i]
        side = np.sign(t[:, 0] * q[:, 1] - t[:, 1] * q[:, 0]); k = np.clip(d / r[i], 0, 1); a = side * np.arcsin(k)
        on = d < r[i]
        ridge = np.sin(a * 4.2 + u[i] * 0.10 + 2.2 * fbm(u[i], a * 9, 40 + n, 17, 3)) ** 2                    # кора вьётся вокруг корня
        e = up[i] + r[i] * (np.sqrt(1 - k * k) * (0.80 + 0.26 * ridge)) + 0.5 * fbm(pts[m][:, 0], pts[m][:, 1], 50, 4, 3)
        zz, ll, aa, cc = z[m], lobe[m], along[m], col[m]
        win = on & (e > zz)
        moss = np.clip(0.5 + 1.5 * fbm(pts[m][:, 0], pts[m][:, 1], 60, 26, 4) - 0.4, 0, 1)[:, None]
        bark = np.array([0.12, 0.066, 0.045]) + (np.array([0.62, 0.42, 0.27]) - np.array([0.12, 0.066, 0.045])) * (ridge ** 2)[:, None]
        paint = bark * (1 - 0.7 * moss) + np.array([0.08, 0.44, 0.27]) * 0.7 * moss * (0.5 + 0.6 * ridge[:, None])
        zz[win], ll[win], aa[win] = e[win], l + 1, f[i][win]; cc[win] = paint[win]
        z[m], lobe[m], along[m], col[m] = zz, ll, aa, cc
    return x, y, z, lobe, along, col
