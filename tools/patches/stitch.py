# Вышивка: из простых фигур — нашивка с нитками, саржей и обмёткой. Координаты 0…200, y вниз.
import math
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as gf, map_coordinates
from scipy.spatial import cKDTree

TAU = 2 * math.pi
N = 960                 # точек на сторону при расчёте
P = N / 200
yy, xx = np.mgrid[0:N, 0:N]
X = ((xx + .5) / P).astype(np.float32); Y = ((yy + .5) / P).astype(np.float32)

def hx(c):
    c = c.lstrip('#'); v = np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)
    return v ** 2.2
def rnd(i, s=0.):
    v = np.sin(np.asarray(i, np.float64) * 12.9898 + s * 78.233 + 4.1) * 43758.5453
    return (v - np.floor(v)).astype(np.float32)

# ---------- фигуры ----------
def sm(pts, closed=True, k=14, t=.5):          # плавная кривая через точки
    p = np.asarray(pts, float); n = len(p); out = []
    for i in range(n if closed else n - 1):
        a, b, c, d = (p[(i + j) % n] if closed else p[min(max(i + j, 0), n - 1)] for j in (-1, 0, 1, 2))
        for u in np.linspace(0, 1, k, endpoint=False):
            m1, m2 = (c - a) * t, (d - b) * t
            out.append((2 * u**3 - 3 * u * u + 1) * b + (u**3 - 2 * u * u + u) * m1 + (-2 * u**3 + 3 * u * u) * c + (u**3 - u * u) * m2)
    if not closed: out.append(p[-1])
    return np.array(out)
def ell(cx, cy, rx, ry=None, rot=0, a0=0, a1=360, n=90):
    ry = rx if ry is None else ry; a = np.radians(np.linspace(a0, a1, n, endpoint=abs(a1 - a0) < 360))
    x, y = rx * np.cos(a), ry * np.sin(a); r = math.radians(rot)
    return np.stack([cx + x * math.cos(r) - y * math.sin(r), cy + x * math.sin(r) + y * math.cos(r)], 1)
def T(pts, cx=0, cy=0, s=1, rot=0, flip=False):
    p = np.asarray(pts, float) * s
    if flip: p = p * [-1, 1]
    r = math.radians(rot); c, d = math.cos(r), math.sin(r)
    return np.stack([cx + p[:, 0] * c - p[:, 1] * d, cy + p[:, 0] * d + p[:, 1] * c], 1)
def star(cx, cy, R, r=None, n=5, rot=-90, soft=.3):
    r = R * .5 if r is None else r; p = []
    for i in range(2 * n):
        a = math.radians(rot + i * 180 / n); q = R if i % 2 == 0 else r; p.append((cx + q * math.cos(a), cy + q * math.sin(a)))
    return sm(p, t=soft * .5, k=8)
def rr(cx, cy, w, h, r=6, rot=0, bow=.6):      # «прямоугольник» с круглыми углами и чуть выпуклыми сторонами
    p = []; w2, h2 = w / 2, h / 2; r = min(r, w2, h2)
    for sx, sy, a in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for d in np.linspace(0, 90, 7): b = math.radians(a + d); p.append((sx * (w2 - r) + r * math.cos(b), sy * (h2 - r) + r * math.sin(b)))
    q = np.array(p); f = np.stack([q[:, 0] + np.sign(q[:, 0]) * bow * (1 - (q[:, 1] / h2) ** 2), q[:, 1] + np.sign(q[:, 1]) * bow * (1 - (q[:, 0] / w2) ** 2)], 1)
    return T(f, cx, cy, 1, rot)
def sea(y, amp=4, per=38, ph=0, y1=204):
    x = np.linspace(-4, 204, 80); return np.concatenate([np.stack([x, y + amp * np.sin(x / per * TAU + ph)], 1), [[204, y1], [-4, y1]]])
def crest(y, amp=4, per=38, ph=0, x0=8, x1=192):
    x = np.linspace(x0, x1, 80); return np.stack([x, y + amp * np.sin(x / per * TAU + ph)], 1)
def heart(cx, cy, s, rot=0):
    a = np.linspace(0, TAU, 80, endpoint=False); x = 16 * np.sin(a) ** 3; y = -(13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a))
    return T(np.stack([x, y], 1), cx, cy, s / 17, rot)
def drop(cx, cy, s, rot=0): return T(sm([(0, -14), (6, -2), (7, 6), (0, 12), (-7, 6), (-6, -2)], t=.45), cx, cy, s / 12, rot)

SHAPES = {
    'round': lambda: ell(100, 100, 91),
    'scallop': lambda: np.array([(100 + (88 + 3.6 * math.cos(16 * a)) * math.cos(a), 100 + (88 + 3.6 * math.cos(16 * a)) * math.sin(a)) for a in np.linspace(0, TAU, 480, endpoint=False)]),
    'shield': lambda: sm([(100, 9), (138, 17), (181, 21), (184, 80), (172, 128), (144, 168), (100, 193), (56, 168), (28, 128), (16, 80), (19, 21), (62, 17)], t=.46),
    'soft': lambda: np.array([(100 + 88 * np.sign(math.cos(a)) * abs(math.cos(a)) ** .56, 100 + 88 * np.sign(math.sin(a)) * abs(math.sin(a)) ** .56) for a in np.linspace(0, TAU, 360, endpoint=False)]),
    'hex': lambda: np.array([(100 + r * math.cos(a), 100 + r * math.sin(a)) for a in np.linspace(0, TAU, 360, endpoint=False) for r in [87 / sum(abs(math.cos(a - i * TAU / 6)) ** 14 for i in range(3)) ** (1 / 14)]]),
    'oval': lambda: ell(100, 100, 94, 80),
    'arch': lambda: sm([(100, 8), (152, 25), (184, 72), (188, 130), (183, 180), (145, 190), (100, 192), (55, 190), (17, 180), (12, 130), (16, 72), (48, 25)], t=.5),
}

class Patch:
    BAND = 9.5
    def __init__(s, shape='round', bg='#12304f', edge='#e9b23a', seed=1):
        s.seed = seed; s.k = 0; s.out = SHAPES[shape]()
        s.sil = s.sdf([s.out], full=True)
        s.alb = np.broadcast_to(hx(bg), (N, N, 3)).copy(); s.h = np.zeros((N, N), np.float32)
        s.tx = np.full((N, N), .7, np.float32); s.ty = np.full((N, N), .7, np.float32); s.gl = np.full((N, N), .12, np.float32)
        # саржа: диагональный рубчик, в нём косые стежки
        q = (X + Y * 1.0) / 2.5; f = q - np.floor(q) - .5; w = (X - Y) / 1.7 + np.floor(q) * .5; g = w - np.floor(w) - .5
        s.h += .55 * np.sqrt(np.clip(1 - (2 * f) ** 2, 0, 1)) + .16 * np.cos(TAU * g)
        s.alb *= (.86 + .2 * rnd(np.floor(q) * 57 + np.floor(w)))[..., None]
        s.xf = None; s.edge = edge; s.used = np.zeros((N, N), np.float32)
    def sdf(s, cs, full=False):
        lo = np.min([c.min(0) for c in cs], 0); hi = np.max([c.max(0) for c in cs], 0); m = 5
        x0, y0 = (0, 0) if full else np.maximum(((lo - m) * P).astype(int), 0); x1, y1 = (N, N) if full else np.minimum(((hi + m) * P).astype(int) + 1, N)
        im = np.zeros((y1 - y0, x1 - x0), bool)
        for c in cs:                                   # чёт-нечёт: внутренний контур — дырка
            t = Image.new('1', (x1 - x0, y1 - y0)); ImageDraw.Draw(t).polygon([(px * P - x0, py * P - y0) for px, py in c], fill=1); im ^= np.array(t)
        d = (edt(im) - edt(~im)) / P
        return d.astype(np.float32) if full else (d.astype(np.float32), (slice(y0, y1), slice(x0, x1)))
    def put(s, sl, a, col, h, tx, ty, gl, lift, clip=True):
        if clip: a = a * np.clip((s.sil[sl] - 5) * P, 0, 1)
        s.used[sl] = np.maximum(s.used[sl], a); under = gf(s.h[sl], 1.4 * P); H = under + lift + h; b = a[..., None]
        s.alb[sl] = s.alb[sl] * (1 - b) + col * b; s.h[sl] = s.h[sl] * (1 - a) + H * a
        s.tx[sl] = s.tx[sl] * (1 - a) + tx * a; s.ty[sl] = s.ty[sl] * (1 - a) + ty * a; s.gl[sl] = s.gl[sl] * (1 - a) + gl * a
    # Гладь или застил: нитки под углом ang; col2 — второй цвет, во сколько он входит к концу фигуры (растяжка)
    def F(s, c, col, ang=20, tw=1.7, L=19, bulge=1.5, col2=None, grad=90, lift=.55, bend=1.6, rag=.7):
        cs = c if isinstance(c, list) else [c]; s.k += 1
        if s.xf: cs = [s.move(q) for q in cs]
        sd = s.seed * 17 + s.k * 3.7
        d, sl = s.sdf(cs); x, y = X[sl], Y[sl]; big = min(np.ptp(cs[0], 0)); tw, rag, L = (tw, rag, L) if big > 19 else (1.4, .4, 40) if big > 9 else (1.15, .22, 40); r = math.radians(ang); ca, sa = math.cos(r), math.sin(r)
        u = x * ca + y * sa; v0 = -x * sa + y * ca; ph = rnd(s.k, s.seed) * TAU; v = v0 + bend * np.sin(u * .045 + ph)
        row = np.floor(v / tw); f = v / tw - row - .5; j = rnd(row, sd)
        off = (j - .5) * 2 * rag; iy, ix = np.mgrid[0:d.shape[0], 0:d.shape[1]]
        dd = map_coordinates(d, [iy + off * sa * P, ix + off * ca * P], order=1, mode='nearest')
        a = np.clip(dd * P + .5, 0, 1)
        q = u / L + (row % 3) / 3 + (j - .5) * .22; st = np.floor(q); e = (q - st) * L; e = np.minimum(e, L - e)
        h = np.sqrt(np.clip(1 - (2 * f) ** 2, 0, 1)) * .95 * (1 - .4 * np.exp(-(e / .5) ** 2)) + .07 * np.sin(TAU * (f * 1.6 + u / 1.5))
        h = h + bulge * np.sqrt(np.clip(dd / 6, 0, 1)) - .5 * np.clip(1 - dd / 1.1, 0, 1)
        base = hx(col)
        if col2 is not None:
            g = math.radians(grad); w = x * math.cos(g) + y * math.sin(g); lo, hi = w[a > .5].min(), w[a > .5].max(); m = (w - lo) / (hi - lo + 1e-6)
            m = np.clip((m - .5) * 1.5 + .5 + (rnd(row * 7 + st, sd) - .5) * .5, 0, 1)[..., None]; base = base * (1 - m) + hx(col2) * m
        base = base * (.92 + .1 * rnd(row, sd + 6) + .06 * rnd(row * 3.3 + st * 1.7, sd))[..., None]
        sh = bend * .045 * np.cos(u * .045 + ph); tx, ty = ca + sa * sh, sa - ca * sh
        s.put(sl, a, base, h, tx, ty, .85, lift); return s
    # Стежок поперёк линии: w — ширина (число, пара — сужение, или функция доли пути); slant больше — виток, как у шнура
    def S(s, c, w, col, closed=False, slant=.28, tw=1.6, lift=.7, bulge=None, col2=None, clip=True, gl=.75):
        c = np.asarray(c, float)
        if s.xf: c = s.move(c); w = np.asarray(w, float) * s.xf[2]; w = float(w) if w.ndim == 0 else list(w)
        s.k += 1; sd = s.seed * 11 + s.k * 5.1
        if closed: c = np.concatenate([c, c[:1]])
        l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(c, axis=0).T))]); n = max(int(l[-1] / .35), 4); t = np.linspace(0, l[-1], n)
        p = np.stack([np.interp(t, l, c[:, 0]), np.interp(t, l, c[:, 1])], 1); g = np.gradient(p, axis=0); g /= np.hypot(g[:, 0], g[:, 1])[:, None] + 1e-9
        W = np.full(n, float(w)) if np.isscalar(w) else np.interp(t / l[-1], np.linspace(0, 1, len(w)), w) if not callable(w) else np.array([w(z) for z in t / l[-1]])
        m = W.max() / 2 + 2; lo = np.maximum(((p.min(0) - m) * P).astype(int), 0); hi = np.minimum(((p.max(0) + m) * P).astype(int) + 1, N); sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
        x, y = X[sl], Y[sl]; dist, i = cKDTree(p).query(np.stack([x.ravel(), y.ravel()], 1), distance_upper_bound=m); i = np.minimum(i, n - 1); dist = np.minimum(dist, m)
        i = i.reshape(x.shape); dist = dist.reshape(x.shape).astype(np.float32); dx, dy = x - p[i, 0], y - p[i, 1]; gx, gy = g[i, 0].astype(np.float32), g[i, 1].astype(np.float32)
        q = (gx * dy - gy * dx).astype(np.float32); half = (W[i] / 2).astype(np.float32); along = dx * gx + dy * gy
        if closed: tw = l[-1] / max(round(l[-1] / tw), 1)
        v = (t[i] + along + q * slant).astype(np.float32); row = np.floor(v / tw + 1e-4); f = v / tw - row - .5
        dd = half + (rnd(row, sd) - .5) * .7 - dist; a = np.clip(dd * P + .5, 0, 1) * (half > .15)
        b = (min(W.max() * .3, 2.6) if bulge is None else bulge); z = np.clip(1 - (dist / np.maximum(half, .3)) ** 2, 0, 1)
        h = np.sqrt(np.clip(1 - (2 * f) ** 2, 0, 1)) * .85 + b * np.sqrt(z) + .05 * np.sin(TAU * (f * 1.6 + q / 1.4))
        base = hx(col)
        if col2 is not None: e = np.clip(t[i] / l[-1] + (rnd(row, sd + 2) - .5) * .25, 0, 1)[..., None]; base = base * (1 - e) + hx(col2) * e
        base = base * (.9 + .2 * rnd(row, sd + 1))[..., None]; nx, ny = -gy + gx * -slant, gx + gy * -slant; nn = np.hypot(nx, ny) + 1e-6
        s.put(sl, a.astype(np.float32), base, h, nx / nn, ny / nn, gl, lift, clip); return s
    def O(s, c, col, w=2.3): return s.S(c, w, col, closed=True, slant=1.0, lift=.35, bulge=.5)
    # Крестики по клеткам: rows — строки, буква — цвет
    def cross(s, rows, pal, cx, cy, cell):
        nr, nc = len(rows), max(map(len, rows)); x0, y0 = cx - nc * cell / 2, cy - nr * cell / 2
        for r, line in enumerate(rows):
            for k, ch in enumerate(line):
                if ch not in pal: continue
                x, y = x0 + (k + .5) * cell, y0 + (r + .5) * cell; e = cell * .44; j = (float(rnd(r * 31 + k, 2)) - .5) * .8
                for g in (-1, 1): s.S(sm([(x - e, y + g * e + j), (x + .3 * g, y + j), (x + e, y - g * e)], False), cell * .46, pal[ch], tw=9, slant=0, lift=.45, bulge=1.3)
        return s
    def move(s, c): dx, dy, k, ox, oy = s.xf; return (np.asarray(c, float) - [ox, oy]) * k + [ox + dx, oy + dy]
    def inside(s, x, y, m=14): return 0 <= x < 200 and 0 <= y < 200 and s.sil[int(y * P), int(x * P)] > m
    def render(s, size=480, bare=False):       # bare — только нитки, без ткани и обмётки (намётка пустого места)
        # обмётка по краю
        c = s.out; B = s.BAND; l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.concatenate([c, c[:1]]), axis=0).T))]); ln = l[-1]
        t = np.linspace(0, ln, 2400, endpoint=False); cc = np.concatenate([c, c[:1]]); p = np.stack([np.interp(t, l, cc[:, 0]), np.interp(t, l, cc[:, 1])], 1)
        g = np.roll(p, -4, 0) - np.roll(p, 4, 0); g /= np.hypot(g[:, 0], g[:, 1])[:, None]
        if bare: s.sil = np.full_like(s.sil, -9)
        m = (s.sil > -3) & (s.sil < B + 1); pts = np.stack([X[m], Y[m]], 1); _, i = cKDTree(p).query(pts); d = s.sil[m]; q = (d - B / 2 + .8) / (B / 2 + .6)
        al = (pts[:, 0] - p[i, 0]) * g[i, 0] + (pts[:, 1] - p[i, 1]) * g[i, 1]; tw = ln / round(ln / 2.7); v = t[i] + al + q * 2.6; row = np.floor(v / tw); f = v / tw - row - .5
        row = row % round(ln / tw); jag = (rnd(row, s.seed) - .5) * .13; z = np.clip(1 - (q + jag) ** 2, 0, 1); a = np.clip(z * 14, 0, 1)
        h = 3.6 * np.sqrt(z) + 1.0 * np.sqrt(np.clip(1 - (2 * f) ** 2, 0, 1)) + .6; col = hx(s.edge) * (.88 + .24 * rnd(row, 3))[:, None]
        nx, ny = -g[i, 1] - g[i, 0] * .5, g[i, 0] - g[i, 1] * .5; nn = np.hypot(nx, ny)
        for k in range(3): z_ = s.alb[..., k]; z_[m] = z_[m] * (1 - a) + col[:, k] * a
        for buf, val in ((s.h, h), (s.tx, nx / nn), (s.ty, ny / nn), (s.gl, .6)): buf[m] = buf[m] * (1 - a) + val * a
        alpha = np.clip((s.sil + .7) * P, 0, 1); alpha[m] = np.maximum(alpha[m] * (s.sil[m] > B / 2), a)
        if bare: alpha = s.used
        H = s.h * alpha
        gy, gx = np.gradient(H * P); k = 1.0; gx, gy = np.clip(gx * k, -2.2, 2.2), np.clip(gy * k, -2.2, 2.2); nz = 1 / np.sqrt(1 + gx * gx + gy * gy); nx, ny = -gx * nz, -gy * nz
        L = np.array([-.52, -.62, .59]); hv = L + [0, 0, 1]; hv /= np.linalg.norm(hv)
        dif = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1); wrap = np.clip((nx * L[0] + ny * L[1] + nz * L[2] + .45) / 1.45, 0, 1)
        # тень соседних ниток и слоёв, затенение впадин
        sh = np.zeros_like(H)
        for r in (.6, 1.2, 2.1, 3.2): sx, sy = int(r * .75 * P), int(r * .9 * P); sh = np.maximum(sh, np.roll(np.roll(H, sx, 1), sy, 0) - H - r * .75)
        sh = 1 - .5 * np.clip(gf(sh, .35 * P) / 1.6, 0, 1); ao = np.clip(1 - .16 * np.clip(gf(H, .9 * P) - H, 0, 3) - .1 * np.clip(gf(H, 3 * P) - H, 0, 3), .35, 1)
        th = s.tx * hv[0] + s.ty * hv[1]; ka = np.sqrt(np.clip(1 - th * th, 0, 1)); nh = np.clip(nx * hv[0] + ny * hv[1] + nz * hv[2], 0, 1)
        spec = (ka ** 26 * .5 + nh ** 24 * .5) * s.gl * sh
        lin = s.alb * ((.30 * ao + .78 * wrap * sh * .55 + .78 * dif * sh * .62)[..., None]) * np.array([1.04, 1., .95]) * 1.22 + (spec * .62)[..., None] * (s.alb * .7 + .3)
        lin = lin / (1 + .16 * lin); img = np.clip(lin, 0, 1) ** (1 / 2.2)
        rgba = np.dstack([img * alpha[..., None], alpha]); out = Image.fromarray((np.clip(rgba, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
        # уменьшаем с заранее умноженной прозрачностью
        q = np.asarray(out.resize((size, size), Image.LANCZOS)).astype(np.float32); aa = np.maximum(q[..., 3:], 1); q[..., :3] = np.clip(q[..., :3] * 255 / aa, 0, 255)
        return Image.fromarray(q.astype(np.uint8), 'RGBA')
