"""Жеода: из каких кусков сложена глыба и как изогнут спящий в ней конёк. Общий чертёж для bake.py (картинки) и игры (js/geode-art.js).

Область картинки — квадрат SIDE px поля с углом (X0, Y0). Куски — ячейки Вороного вокруг семян; граница на картинке чуть
изломана шумом (warp), а для мяча кусок — тот же многоугольник без шума. Слои по глубине: базальт, агат, кристаллы.
Базальт с агатом поделены на глыбы-доли (lobe) — каждая может оторваться целиком; трещины между долями светятся лавой.
"""
import numpy as np
from math import tau, hypot
from scipy.interpolate import CubicSpline

X0, Y0, SIDE, N = 72.0, 66.0, 576.0, 1024      # угол и сторона области, px поля; точек картинки
CX, CY, RX, RY = 360.0, 336.0, 262.0, 252.0     # глыба
K = N / SIDE                                    # точек картинки на px поля
rng = np.random.default_rng(11)

FROST = (206.0, 518.0, 146.0, 514.0)            # где растут тонкие кристаллы: x0, x1, y0, y1
GROW = 170.0                                     # px роста от первой иглы до последней

# ---------- Шум ----------
def noise(x, y, seed, scale):
    """Гладкий шум −1…1 (значения в узлах решетки, между ними сглажено)."""
    x, y = np.asarray(x) / scale, np.asarray(y) / scale
    r = np.random.default_rng(seed).uniform(-1, 1, (256, 256))
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    u, v = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
    g = lambda a, b: r[(j + b) & 255, (i + a) & 255]
    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v

def fbm(x, y, seed, scale, n=5, gain=0.5):
    s, a, t = 0, 1, 0
    for i in range(n):
        s = s + a * noise(x + 37.1 * i, y - 19.7 * i, seed + i, scale / 2 ** i); t += a; a *= gain
    return s / t

# ---------- Глыба ----------
def rim(a):
    """Насколько контур глыбы в направлении a дальше эллипса."""
    return 1 + 0.012 * np.sin(2 * a + 0.6) + 0.02 * np.sin(3 * a - 1.4) + 0.018 * np.sin(5 * a + 2.0) + 0.012 * np.sin(8 * a + 1)
def depth(x, y):
    """0 — середина, 1 — край глыбы."""
    dx, dy = (np.asarray(x) - CX) / RX, (np.asarray(y) - CY) / RY
    return np.hypot(dx, dy) / rim(np.arctan2(dy, dx))

# ---------- Конёк ----------
# Хребет: точки от шеи к кончику хвоста (px от середины глыбы) и полутолщина в них
SPINE = np.array([(-16, -108), (4, -103), (20, -88), (27, -66), (24, -42), (13, -18), (4, 6), (2, 30), (8, 54), (19, 76), (27, 98), (25, 120), (11, 136),
                  (-9, 141), (-27, 133), (-36, 117), (-33, 100), (-20, 92), (-8, 97), (-5, 108), (-12, 114)], float)
GIRTH = np.array([17, 17.5, 18.5, 21, 26, 32, 35, 33, 27, 21, 17.5, 15, 13.2, 11.6, 10.2, 8.8, 7.4, 6.2, 5.2, 4.2, 2.6])
STATUE = (CX + 6, CY - 2)                        # где стоит
def spine(n=600):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(SPINE, axis=0).T))]
    s = np.linspace(0, d[-1], n)
    return s, CubicSpline(d, SPINE)(s), CubicSpline(d, GIRTH)(s)

# ---------- Семена ----------
def seeds():
    """Около сотни точек, разложенных ровно (Ллойд), крупнее к середине."""
    p = []
    while len(p) < 104:
        x, y = rng.uniform(CX - RX * 1.1, CX + RX * 1.1), rng.uniform(CY - RY * 1.1, CY + RY * 1.1)
        if depth(x, y) < 0.97: p.append((x, y))
    p = np.array(p)
    g = np.stack(np.meshgrid(np.arange(CX - 300, CX + 300, 3.0), np.arange(CY - 290, CY + 290, 3.0)), -1).reshape(-1, 2)
    g = g[depth(g[:, 0], g[:, 1]) < 1]
    w = 1 + 0.5 * depth(g[:, 0], g[:, 1]) ** 2
    for _ in range(26):
        i = np.argmin(((g[:, None] - p[None]) ** 2).sum(-1), 1)
        for k in range(len(p)):
            m = i == k
            if m.any(): p[k] = np.average(g[m], 0, w[m])
    return p + rng.uniform(-6, 6, p.shape)

LOBES = 7
def layer_of(p):
    x, y = p[:, 0] - CX, p[:, 1] - CY
    return np.where(np.hypot(x / 122, y / 166) < 1, 2, np.where(np.hypot(x / 196, y / 216) < 1, 1, 0))
def lobe_of(p, layer):
    a = np.arctan2((p[:, 1] - CY) / RY, (p[:, 0] - CX) / RX) + 0.1 * noise(p[:, 0], p[:, 1], 5, 70)
    cut = np.array([-2.62, -1.57 - 0.12, -0.55, 0.32, 1.12, 1.95, 2.72])          # границы долей, рад (вверх — −π/2)
    k = np.searchsorted(cut, np.where(a < cut[0], a + tau, a)) - 1
    return np.where(layer == 2, -1, k % LOBES)

def clip(poly, a, b, c):
    """Часть многоугольника, где a·x + b·y <= c."""
    out = []
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        u, v = a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c
        if u <= 0: out.append(p)
        if (u < 0 < v) or (v < 0 < u): t = u / (u - v); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out

def polygons(p):
    out, near = [], []
    for i, (x, y) in enumerate(p):
        cell = [(x + 200 * np.cos(a), y + 200 * np.sin(a)) for a in np.linspace(0, tau, 24, endpoint=False)]
        for j, (u, v) in enumerate(p):
            if j == i or hypot(u - x, v - y) > 220: continue
            cell = clip(cell, u - x, v - y, ((u * u + v * v) - (x * x + y * y)) / 2)
        for a in np.linspace(0, tau, 64, endpoint=False):                             # край глыбы — касательными
            q = [np.array((CX + RX * rim(b) * np.cos(b), CY + RY * rim(b) * np.sin(b))) for b in (a - 0.05, a + 0.05)]
            n = np.array((q[1][1] - q[0][1], q[0][0] - q[1][0])); n /= np.hypot(*n)
            m = (q[0] + q[1]) / 2
            if abs(np.angle(np.exp(1j * (a - np.arctan2((y - CY) / RY, (x - CX) / RX))))) < 0.42: cell = clip(cell, *n, n @ m)
        # слишком короткие рёбра только мешают мячу
        keep = [q for k, q in enumerate(cell) if hypot(q[0] - cell[k - 1][0], q[1] - cell[k - 1][1]) > 3]
        out.append(keep)
    for i, a in enumerate(out):                                                          # соседи: общее ребро и его длина
        for j in range(i):
            nx, ny = p[j] - p[i]; c = ((p[j] ** 2).sum() - (p[i] ** 2).sum()) / 2; l = hypot(nx, ny)
            on = [q for q in a if abs(nx * q[0] + ny * q[1] - c) / l < 1.2]
            if len(on) >= 2:
                e = max(hypot(q[0] - r[0], q[1] - r[1]) for q in on for r in on)
                if e > 6: near.append((j, i, round(float(e), 1)))
    return out, near

def maps(p, n=N):
    """Для каждой точки картинки: кусок, сосед за ближайшей границей, расстояние до неё (px поля), до края глыбы (px, внутри > 0)."""
    c = (np.arange(n) + 0.5) * SIDE / n
    x, y = np.meshgrid(X0 + c, Y0 + c)
    wx = x + 5.0 * fbm(x, y, 21, 34, 4, 0.55); wy = y + 5.0 * fbm(x, y, 31, 34, 4, 0.55)
    best = np.full(x.shape, 1e9); sec = best.copy(); i1 = np.zeros(x.shape, int); i2 = i1.copy()
    for k, (u, v) in enumerate(p):
        d = (wx - u) ** 2 + (wy - v) ** 2
        m = d < best
        sec = np.where(m, best, np.minimum(sec, d)); i2 = np.where(m, i1, np.where(d < np.where(m, best, sec) + 1e-9, np.where(d == sec, k, i2), i2))
        i1 = np.where(m, k, i1); best = np.where(m, d, best)
    # расстояние до границы с каждым соседом: ближайшая и есть край куска
    edge = np.full(x.shape, 1e9); i2 = np.zeros(x.shape, int)
    for k, (u, v) in enumerate(p):
        a = p[i1]
        l = np.hypot(a[..., 0] - u, a[..., 1] - v)
        with np.errstate(divide='ignore', invalid='ignore'):
            e = np.where(i1 == k, 1e9, ((wx - u) ** 2 + (wy - v) ** 2 - best) / (2 * l))
        m = e < edge
        edge = np.where(m, e, edge); i2 = np.where(m, k, i2)
    rough = 0.016 * fbm(x, y, 41, 46, 5, 0.6)
    out = (1 - depth(x, y) + rough) * 0.5 * (RX + RY)
    return dict(x=x, y=y, id=i1, near=i2, edge=edge, out=out)

P = seeds()
LAYER = layer_of(P)
LOBE = lobe_of(P, LAYER)

if __name__ == '__main__':
    import sys
    from PIL import Image, ImageDraw
    polys, near = polygons(P)
    m = maps(P, 768)
    col = np.array([(70, 74, 90), (40, 120, 130), (150, 110, 210)])[LAYER[m['id']]] + rng.integers(-14, 14, (len(P), 3))[m['id']]
    lob = (LOBE[m['id']] != LOBE[m['near']]) & (m['edge'] < 2.4)
    col = np.where((m['edge'] < 0.8)[..., None], 10, col); col = np.where(lob[..., None], (255, 130, 30), col)
    col = np.where((m['out'] < 0)[..., None], (12, 18, 34), col)
    im = Image.fromarray(np.clip(col, 0, 255).astype('uint8')); d = ImageDraw.Draw(im); k = 768 / SIDE
    for q in polys: d.line([((x - X0) * k, (y - Y0) * k) for x, y in q + q[:1]], fill=(255, 255, 255), width=1)
    s, c, r = spine()
    for (x, y), g in zip(c[::3], r[::3]): x, y = (x + STATUE[0] - X0) * k, (y + STATUE[1] - Y0) * k; d.ellipse([x - g * k, y - g * k, x + g * k, y + g * k], outline=(255, 210, 90))
    im.save(sys.argv[1])
    print(len(P), 'layers', np.bincount(LAYER), 'lobes', np.bincount(LOBE + 1), 'near', len(near), 'area', np.mean([len(q) for q in polys]))
