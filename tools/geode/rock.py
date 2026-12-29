"""Порода жеоды для bake.py: высоты и цвет в каждой точке картинки (N × N). Снаружи — базальт с окаменелостями, ракушками и
трещинами, внутри — полосатый агат и щётка кристаллов. Высоты в px поля, к зрителю — плюс."""
import numpy as np
from math import tau, pi, cos, sin
from scipy.ndimage import gaussian_filter as blur
import plan
from plan import fbm, noise

rng = np.random.default_rng(5)
M = plan.maps(plan.P)
X, Y, ID, NEAR, EDGE, OUT = (M[k] for k in ('x', 'y', 'id', 'near', 'edge', 'out'))
LAYER, LOBE = plan.LAYER, plan.LOBE
IN = np.clip(OUT / 3 + 0.5, 0, 1)
mix = lambda a, b, f: a + (b - a) * f
def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def fissure():
    """Трещины между долями и вокруг сердцевины: 1 — на самой линии."""
    return np.where(LOBE[ID] != LOBE[NEAR], EDGE, 99.0)
def ridged(x, y, seed, scale, n=5):
    s, a, t = 0, 1, 0
    for i in range(n):
        s = s + a * (1 - np.abs(noise(x + 31.7 * i, y + 11.3 * i, seed + i, scale / 2 ** i))); t += a; a *= 0.52
    return s / t
def facets(x, y, seed, size, slope):
    """Сколы: плоские грани, каждая со своим наклоном."""
    r = np.random.default_rng(seed)
    n = int((plan.SIDE / size) ** 2 * 1.3)
    p = r.uniform((plan.X0 - 20, plan.Y0 - 20), (plan.X0 + plan.SIDE + 20, plan.Y0 + plan.SIDE + 20), (n, 2)); g = r.normal(0, slope, (n, 2)); h = r.uniform(-1, 1, n) * size * slope
    from scipy.spatial import cKDTree
    q = np.stack([x + 3 * noise(x, y, seed + 9, size * 0.6), y + 3 * noise(x, y, seed + 10, size * 0.6)], -1)
    d, i = cKDTree(p).query(q.reshape(-1, 2), k=3)
    # высшая из ближних плоскостей: получаются рёбра, а не ступеньки
    z = ((q.reshape(-1, 1, 2) - p[i]) * g[i]).sum(-1) + h[i] - d * slope * 0.35
    return z.max(1).reshape(x.shape)

def dome(top):
    d = np.clip(plan.depth(X, Y), 0, 1)
    return top * (1 - d ** 2.6) ** 0.6

def tilts(seed, slope, lift):
    r = np.random.default_rng(seed)
    g, h = r.normal(0, slope, (len(plan.P), 2)), r.uniform(-lift, lift, len(plan.P))
    c = plan.P[ID]
    return (X - c[..., 0]) * g[ID][..., 0] + (Y - c[..., 1]) * g[ID][..., 1] + h[ID]

def round_off(h):
    """Край глыбы загибается вниз, за ним — пусто."""
    e = np.clip(OUT / 20, 0, 1)
    return np.where(OUT < 0, -70, h - 26 * (1 - np.sqrt(np.clip(1 - (1 - e) ** 2, 0, 1))))

# ---------- Снаружи ----------
SHELLS = [(206, 246, 27, 0.4, 1), (520, 458, 31, 2.2, -1), (300, 508, 19, 4.0, 1), (470, 178, 20, 1.0, -1), (170, 402, 15, 3.0, -1)]     # аммониты
def fossils(h, col):
    """Аммониты и ракушки, вросшие в камень."""
    for x, y, r, turn, flip in SHELLS:
        dx, dy = (X - x) * flip, Y - y
        a, d = np.arctan2(dy, dx) - turn, np.hypot(dx, dy)
        g = 0.115                                                                # виток шире прошлого в e^(τ·g) ≈ 2 раза
        v = (np.log(np.maximum(d, 0.2) / r) / g - a) / tau
        f = v - np.floor(v)                                                      # поперёк витка
        turnd = ((a + pi) % tau) / tau
        inside = step(1.04, 0.96, d / (r * np.exp(g * (turnd - 1) * 2.2)))
        coil = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
        ribs = 0.5 + 0.5 * np.cos(a * 30 + 2.2 * f)
        z = coil * (0.34 * d + 0.9) * (1 + 0.16 * ribs * step(0.25, 0.5, d / r))
        h = mix(h, h * 0.25 + h[inside > 0.9].mean() * 0.75 + z - 3.0, inside * 0.95)
        pearl = 0.5 + 0.5 * np.cos(v * 9 + a * 2)[..., None]
        tone = mix(np.array([0.60, 0.44, 0.27]), np.array([0.62, 0.60, 0.58]), pearl) * (0.62 + 0.45 * ribs[..., None]) * (0.35 + 0.7 * coil[..., None])
        col = mix(col, tone, (inside * 0.88)[..., None])
    return h, col

def barnacles(h, col):
    """Морские жёлуди гроздьями и звёздочка кораллов."""
    r = np.random.default_rng(8)
    for cx, cy, n in [(150, 330, 11), (430, 548, 13), (566, 330, 9), (250, 150, 8), (560, 230, 5), (356, 110, 6)]:
        for _ in range(n):
            x, y, q = cx + r.normal(0, 17), cy + r.normal(0, 15), r.uniform(3.6, 8.2)
            s = (np.abs(X - x) < q * 1.4) & (np.abs(Y - y) < q * 1.4)
            dx, dy = X[s] - x, Y[s] - y
            d, a = np.hypot(dx, dy) / q, np.arctan2(dy, dx)
            d = d * (1 + 0.06 * np.cos(a * 6 + x))
            wall = np.clip(1 - d, 0, 1) / 0.62
            z = np.where(d > 0.38, wall ** 0.8, 0.12 + 0.35 * np.clip((0.3 - d) / 0.3, 0, 1)) * q * 0.62 * (1 + 0.1 * np.cos(a * 18))
            k = step(1.0, 0.9, d) * step(0, 4, OUT[s])
            base = h[s].mean()
            h[s] = mix(h[s], base + z, k)
            c = np.where((d > 0.38)[:, None], np.array([0.72, 0.68, 0.62]) * (0.8 + 0.25 * np.cos(a * 18))[:, None], np.array([0.10, 0.08, 0.09]))
            col[s] = mix(col[s], c, k[:, None] * 0.92)
    return h, col

def skin():
    f = fissure()
    h = dome(50) + tilts(3, 0.10, 4.0)
    h += 9 * (fbm(X, Y, 60, 90, 3) + 0.6 * facets(X, Y, 71, 30, 0.16) / 5)
    h += 0.75 * facets(X, Y, 72, 12, 0.24)
    r = ridged(X, Y, 80, 60)
    h += 5.5 * (r - 0.7) + 1.5 * fbm(X, Y, 90, 9, 4, 0.6)
    pores = np.clip(fbm(X, Y, 95, 5.5, 2) - 0.42, 0, 1)                          # пузырьки в лаве
    h -= 7 * pores
    # цвет: сине-чёрный базальт, ржавчина в складках, водоросли сверху, иней соли на гребнях
    t = fbm(X, Y, 100, 120, 4)[..., None]
    col = mix(np.array([0.115, 0.125, 0.165]), np.array([0.20, 0.185, 0.19]), np.clip(0.5 + t, 0, 1))
    rust = step(0.05, 0.5, fbm(X, Y, 110, 70, 5, 0.6))[..., None]
    col = mix(col, np.array([0.40, 0.17, 0.07]), rust * 0.6)
    weed = step(0.0, 0.45, fbm(X, Y, 120, 55, 5, 0.62) + 0.35 * (300 - Y) / 250)[..., None]
    col = mix(col, np.array([0.04, 0.24, 0.19]), weed * 0.68)
    pink = step(0.12, 0.42, fbm(X, Y, 125, 48, 5, 0.62) - 0.2 * (300 - Y) / 250)[..., None]     # корочки розовых водорослей
    col = mix(col, np.array([0.42, 0.13, 0.20]), pink * 0.6)
    salt = step(0.78, 0.92, r)[..., None]
    col = mix(col, np.array([0.50, 0.55, 0.60]), salt * 0.5)
    col = col * (1 + 0.35 * fbm(X, Y, 130, 4, 3)[..., None])
    h, col = fossils(h, col)
    h, col = barnacles(h, col)
    # прожилки золота
    v = np.abs(fbm(X + 16 * fbm(X, Y, 140, 40), Y, 143, 190, 4, 0.42))
    v = v / np.maximum(np.hypot(*np.gradient(blur(v, 1.5))) * plan.K, 2e-3)           # px до жилы: толщина у неё ровная
    vein = step(1.5, 0.6, v / (0.8 + 0.7 * fbm(X, Y, 147, 30, 2))) * step(-0.15, 0.15, fbm(X, Y, 146, 110, 2))
    h += 1.2 * vein
    metal = vein
    col = mix(col, np.array([0.95, 0.58, 0.20]), vein[..., None])
    # трещины: тонкие между кусками, глубокие со светом — между долями
    h -= 5.0 * np.exp(-(EDGE / 1.5) ** 2) + 3.0 * np.exp(-EDGE / 5)
    wide = 3.0 + 1.6 * fbm(X, Y, 150, 26, 3)
    g = np.exp(-(f / wide) ** 2)
    h -= 26 * g + 5 * np.exp(-f / 11)
    col = col * (1 - 0.75 * g[..., None])
    return round_off(h), np.clip(col, 0.004, 1), metal

# ---------- Внутри ----------
def heart():
    """Насколько далеко от кристаллов: 0 — их край, растёт наружу, px."""
    from scipy.ndimage import distance_transform_edt as edt
    c = LAYER[ID] == 2
    d = (edt(~c) - edt(c)) * plan.SIDE / plan.N
    return blur(d, 9)

# Полосы агата от кристаллов наружу: ширина, px, цвет и насколько пропускает свет изнутри
WHITE, MILK, AQUA, TEAL, DEEP, INK, PLUM, ROSE, AMBER = (0.86, 0.90, 0.88), (0.46, 0.66, 0.66), (0.10, 0.42, 0.45), (0.03, 0.22, 0.28), (0.015, 0.10, 0.16), (0.02, 0.035, 0.09), (0.13, 0.08, 0.24), (0.55, 0.36, 0.46), (0.78, 0.44, 0.20)
BANDS = [(3, WHITE, 0.9), (2, ROSE, 0.7), (5, PLUM, 0.5), (1.4, WHITE, 0.9), (9, TEAL, 0.7), (6, AQUA, 0.9), (1.2, WHITE, 1), (3, AQUA, 0.9), (11, DEEP, 0.4), (1.2, AMBER, 0.9), (2.4, INK, 0.2),
         (7, TEAL, 0.6), (2, MILK, 0.9), (3.5, AQUA, 0.8), (1.2, WHITE, 0.9), (4, AQUA, 0.8), (13, DEEP, 0.4), (5, TEAL, 0.6), (1.6, MILK, 0.8), (1.4, INK, 0.2), (4, PLUM, 0.4), (1.2, ROSE, 0.7), (9, INK, 0.2),
         (6, DEEP, 0.3), (1.4, MILK, 0.8), (12, TEAL, 0.5), (3, AQUA, 0.7), (1.2, WHITE, 0.8), (14, DEEP, 0.3), (1.2, AMBER, 0.8), (60, INK, 0.1)]
def agate():
    d = heart()
    w = d + 7 * fbm(X, Y, 200, 80, 3, 0.45) + 1.6 * fbm(X, Y, 210, 16, 3)
    ends = np.cumsum([b[0] for b in BANDS]); cols = np.array([b[1] for b in BANDS]); thru = np.array([b[2] for b in BANDS])
    q = np.maximum(w, 0)
    i = np.clip(np.searchsorted(ends, q), 0, len(BANDS) - 1)
    since = q - np.r_[0, ends][i]
    f = step(0, 1.1, since)
    prev = np.maximum(i - 1, 0)
    col = mix(cols[prev], cols[i], f[..., None])
    glow = mix(thru[prev], thru[i], f)
    fine = 0.5 + 0.5 * np.sin(w * 2.9 + 1.2 * fbm(X, Y, 220, 24, 2)) * np.sin(w * 0.83 + 1)       # тончайшие слои внутри полосы
    cloud = fbm(X, Y, 240, 26, 4)
    col = col * (0.80 + 0.32 * fine + 0.35 * cloud)[..., None]
    glow = glow * (0.7 + 0.3 * fine)
    gold = np.where((cols[i] == AMBER).all(-1), 0.75 * f, 0)
    h = dome(38) + tilts(4, 0.05, 2.0) + 1.0 * fbm(X, Y, 230, 60, 3) + 0.12 * fine
    h -= 5.5 * np.exp(-EDGE / 2.6) + 5 * np.exp(-(EDGE / 1.2) ** 2)
    f2 = fissure()
    h -= 14 * np.exp(-(f2 / 3.0) ** 2)
    return round_off(h), np.clip(col, 0.004, 1), gold, glow, d

def crystals():
    """Щётка кристаллов: растут от агатовой стенки к середине и к зрителю. Возвращает вершины, грани и цвет вершин."""
    d = heart()
    r = np.random.default_rng(17)
    inside = np.argwhere(d < 7)
    pts, vs, fs, cs = [], [], [], []
    n = 0
    for big in (21.0, 15.5, 11.5, 8.5, 6.0, 4.4, 3.4):
        for _ in range({21.0: 60, 15.5: 260, 11.5: 700, 8.5: 1500, 6.0: 3200, 4.4: 5200, 3.4: 6000}[big]):
            i, j = inside[r.integers(len(inside))]
            x, y = X[i, j], Y[i, j]
            q = big * r.uniform(0.8, 1.15)
            if big > 9 and d[i, j] > -0.5 * big: continue
            if any((x - a) ** 2 + (y - b) ** 2 < (0.62 * (q + c)) ** 2 for a, b, c in pts): continue
            pts.append((x, y, q))
            wall = np.exp(min(d[i, j], 0) / 34)                                    # у стенки лежат сильнее
            a = np.arctan2(plan.CY - y, plan.CX - x) + r.normal(0, 0.5)
            lean = r.uniform(0.12, 0.5) + 0.62 * wall
            ax = np.array([cos(a) * sin(lean), sin(a) * sin(lean), cos(lean)])
            u = np.cross(ax, [0.3, 0.8, 0.5]); u /= np.linalg.norm(u); w = np.cross(ax, u)
            l, tip = q * r.uniform(1.6, 3.4), q * r.uniform(0.9, 1.5)
            base = np.array([x, y, 6 - 0.55 * q]) - ax * q * 1.2
            t0 = r.uniform(0, tau)
            ring = [(cos(t0 + k * tau / 6) * (0.86 + 0.28 * r.random()), sin(t0 + k * tau / 6) * (0.86 + 0.28 * r.random())) for k in range(6)]
            low = [base + 0.5 * q * (c * u + s * w) * 1.02 for c, s in ring]
            top = [base + ax * (l + q * 0.16 * r.normal()) + 0.5 * q * (c * u + s * w) for c, s in ring]
            peak = base + ax * (l + tip) + 0.12 * q * (r.normal() * u + r.normal() * w)
            v0 = len(vs)
            vs += low + top + [peak]
            for k in range(6):
                k1 = (k + 1) % 6
                fs += [(v0 + k, v0 + k1, v0 + 6 + k1, v0 + 6 + k), (v0 + 6 + k, v0 + 6 + k1, v0 + 12, v0 + 12)]
            hue = r.random()
            c = mix(np.array([0.50, 0.26, 0.86]), np.array([0.78, 0.40, 0.80]), hue) if hue < 0.75 else np.array([0.42, 0.45, 0.95])
            pale = r.uniform(0, 0.45)
            c = mix(c, np.array([0.93, 0.86, 1.0]), pale)
            cs += [mix(c, np.array([0.96, 0.94, 1.0]), 0.55)] * 6 + [c] * 6 + [c * 0.92]
    return np.array(vs), fs, np.array(cs)

def needles():
    """Тонкие кристаллы, что затягивают пролом: от стенки к середине и друг другу навстречу, пучками. Возвращает вершины, грани,
    цвет вершин и когда вершина выросла (px роста от начала)."""
    d = heart()
    r = np.random.default_rng(29)
    rimmed, deep = np.argwhere(np.abs(d + 1) < 4), np.argwhere(d < -24)
    vs, fs, cs, ts = [], [], [], []
    def needle(root, ax, l, q, born, c):
        u = np.cross(ax, [0.31, 0.82, 0.48]); u /= np.linalg.norm(u); w = np.cross(ax, u)
        t0 = r.uniform(0, tau); ring = [(cos(t0 + k * tau / 6) * r.uniform(0.8, 1.15), sin(t0 + k * tau / 6) * r.uniform(0.8, 1.15)) for k in range(6)]
        v0, cuts = len(vs), np.linspace(0, 1, 5)
        tip = min(l * 0.3, q * 3.4)
        for f in cuts:
            o = root + ax * (l - tip) * f; k = q * (1 - 0.28 * f)
            for a, b in ring: vs.append(o + k * (a * u + b * w)); ts.append(born + (l - tip) * f); cs.append(c * (0.82 + 0.25 * f))
        vs.append(root + ax * l + 0.2 * q * (r.normal() * u + r.normal() * w)); ts.append(born + l); cs.append(c * 1.1)
        for i in range(4):
            for k in range(6): k1 = (k + 1) % 6; a = v0 + i * 6; fs.append((a + k, a + k1, a + 6 + k1, a + 6 + k))
        for k in range(6): a = v0 + 24; fs.append((a + k, a + (k + 1) % 6, v0 + 30, v0 + 30))
    def cluster(p, z, aim, spread, n, long, born):
        pale = r.random()
        for _ in range(n):
            a = aim + r.normal(0, spread); lean = r.uniform(1.0, 1.5) if r.random() < 0.8 else r.uniform(0.4, 1.0)
            ax = np.array([cos(a) * sin(lean), sin(a) * sin(lean), cos(lean)])
            l = long * r.uniform(0.4, 1.15) * (0.55 if lean < 1 else 1)
            hue = r.random()
            c = mix(np.array([0.62, 0.86, 1.0]), np.array([0.90, 0.72, 1.0]), np.clip(pale * 0.7 + hue * 0.3, 0, 1)) * r.uniform(0.85, 1.05)
            needle(np.array([p[0] + r.normal(0, 3), p[1] + r.normal(0, 3), z + r.uniform(-3, 5)]) - ax * 5, ax, l, r.uniform(0.75, 1.8) * (1 + long / 120), born + r.uniform(0, 14), c)
    pts = []
    for _ in range(4000):
        i, j = rimmed[r.integers(len(rimmed))]; x, y = X[i, j], Y[i, j]
        if any((x - a) ** 2 + (y - b) ** 2 < 19 ** 2 for a, b in pts): continue
        pts.append((x, y))
        cluster((x, y), 12, np.arctan2(plan.CY - y, plan.CX - x), 0.62, int(r.integers(13, 19)), r.uniform(46, 104), 0)
    pts = []
    for _ in range(4000):
        i, j = deep[r.integers(len(deep))]; x, y = X[i, j], Y[i, j]
        if any((x - a) ** 2 + (y - b) ** 2 < 25 ** 2 for a, b in pts): continue
        pts.append((x, y))
        cluster((x, y), 10, r.uniform(0, tau), 2.6, int(r.integers(15, 22)), r.uniform(32, 60), 34 + min(50, -d[i, j] * 0.6))
    return np.array(vs), fs, np.clip(np.array(cs), 0.01, 1), np.array(ts), d
