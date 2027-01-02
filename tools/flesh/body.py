# Стены тела живого корабля («Инкубатор»): желудок, кладка, лёгкие — и рана изнутри: четыре бесшовных листа 720 × 720 px поля.
# Запуск: python3 tools/flesh/body.py [папка для просмотра] → art/body.webp. Устроено как главный лист (tile.py): по рельефу считаются
# затенение щелей и наклон, свет кладёт видеокарта (flesh-gl.js). В файле четыре квадрата подряд, в каждом четыре четверти: краска,
# наклон по x, наклон по y, маска (выше половины — то, что светится изнутри: желчь, яйцо, пузырёк лёгкого; ниже — кровь под кожей).
import sys, os
import numpy as np
from PIL import Image
P, N, OUT = 720.0, 1536, 512
S = N / P
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
fx, fy = np.fft.rfftfreq(N, 1 / N), np.fft.fftfreq(N, 1 / N)
FR = np.sqrt(fx[None, :] ** 2 + fy[:, None] ** 2)
def blur(a, r): s = r * S / N; return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * s * FR) ** 2), s=a.shape).astype(np.float32)
def noise(lam, width=0.5, seed=0, ax=1.0, ay=1.0):           # ax, ay — вытянуть пятна
    g = np.random.default_rng(seed + 900).standard_normal((N, N)); fr = np.sqrt((fx[None, :] * ax) ** 2 + (fy[:, None] * ay) ** 2)
    a = np.fft.irfft2(np.fft.rfft2(g) * np.exp(-((np.log(np.maximum(fr, 1e-3) / (P / lam))) / width) ** 2), s=(N, N)); a -= a.mean(); return (a / a.std() / 1.7).astype(np.float32)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def warp(a, dx, dy):
    x, y = xx + dx * S, yy + dy * S; i, j = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32); u, v = x - i, y - j; i0, i1, j0, j1 = i % N, (i + 1) % N, j % N, (j + 1) % N
    return ((a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v).astype(np.float32)
def patch(x, y, r):
    cx, cy, R = x * S, y * S, int(r * S) + 2; jj, ii = np.arange(int(cy) - R, int(cy) + R + 1), np.arange(int(cx) - R, int(cx) + R + 1)
    return np.ix_(jj % N, ii % N), (ii - cx)[None, :] / S, (jj - cy)[:, None] / S
def smax(a, b, k): h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1); return b * (1 - h) + a * h + k * h * (1 - h)
def col(*c): return np.array(c, np.float32)[None, None, :]
def mix(a, b, k): return a + (b - a) * np.asarray(k)[..., None]
def far(x, y, u, v): return np.hypot((x - u + P / 2) % P - P / 2, (y - v + P / 2) % P - P / 2)
def shade(h, table): # насколько щель закрыта соседними буграми
    ao = np.ones((N, N), np.float32)
    for r, k in table: ao *= np.clip(1 - k * np.maximum(blur(h, r) - h, 0) / (r * 0.95), 0.05, 1)
    return ao
def vessels(rng, count, width, length, twist=0.10, fork=0.016, aim=None): # ветвистые сосуды: сила, высота, синева
    v, hi, blue = (np.zeros((N, N), np.float32) for _ in range(3)); fl = np.pi * noise(210, 0.35, 51 + count)
    def go(x, y, a, r, left, hue, depth):
        while left > 0 and r > 0.7:
            a += twist * rng.standard_normal() + 0.05 * np.sin(fl[int(y * S) % N, int(x * S) % N] - a) + (0.06 * np.sin(aim - a) if aim is not None else 0)
            x += np.cos(a) * 1.3; y += np.sin(a) * 1.3; left -= 1.3; r *= 0.998; ix, dx, dy = patch(x, y, r * 2.2); d = np.sqrt(dx * dx + dy * dy)
            hi[ix] = np.maximum(hi[ix], np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)) * r); m = np.exp(-(d / r) ** 2 * 1.3); up = m > v[ix]; v[ix] = np.maximum(v[ix], m); blue[ix] = np.where(up, hue, blue[ix])
            if depth < 4 and rng.random() < fork: go(x, y, a + rng.choice([-1, 1]) * rng.uniform(0.4, 0.95), r * rng.uniform(0.55, 0.78), left * rng.uniform(0.4, 0.8), hue, depth + 1); r *= 0.92
    for i in range(count): go(*(rng.random(2) * P), rng.uniform(0, 6.28) if aim is None else aim + rng.uniform(-0.5, 0.5), rng.uniform(*width), rng.uniform(*length), float(rng.random() < 0.45), 0)
    return v, hi, blue
sys.setrecursionlimit(10000)

# ---------- Желудок: толстые складки сверху вниз, ямки, в щелях стоит желчь ----------
def stomach():
    rng = np.random.default_rng(3)
    # складки: полосы переменной ширины; извиваются, сливаются и расходятся
    u = xx / S + 46 * noise(330, 0.35, 1, 1, 1.5) + 20 * noise(120, 0.35, 2, 1, 1.4) + 5 * noise(42, 0.3, 3)
    ph = (u / P * 9) % 1.0 * 2 - 1; t = np.abs(ph); lump = noise(95, 0.4, 4, 1, 0.7)
    fold = np.sqrt(np.clip(1 - (t * 0.99) ** 2.4, 0, 1)) * (24 + 8 * lump)
    v2 = xx / S + 30 * noise(170, 0.35, 7) + yy / S * 0; small = np.sqrt(np.clip(1 - (np.abs((v2 / P * 22) % 1.0 * 2 - 1)) ** 2, 0, 1)) * 5   # мелкие складки поверх
    cross = np.exp(-(noise(64, 0.28, 8, 1, 2.4) / 0.10) ** 2)                                                                                # поперечные перетяжки
    h = fold + small * smooth(2, 14, fold) - 7 * cross * smooth(4, 16, fold) + 1.6 * noise(30, 0.4, 9)
    pit = smooth(0.75, 1.5, noise(8.5, 0.28, 10)); h -= 2.0 * pit                                                                            # желудочные ямки
    ulcer = np.zeros((N, N), np.float32); rim = np.zeros((N, N), np.float32)
    for _ in range(7):
        x, y = rng.random(2) * P; r = rng.uniform(13, 30); ix, dx, dy = patch(x, y, r * 1.9); a = np.arctan2(dy, dx); d = np.sqrt(dx * dx + dy * dy) / (r * (1 + 0.16 * np.sin(3 * a + x) + 0.10 * np.sin(5 * a + y)))
        k = smooth(1.05, 0.72, d); h[ix] = h[ix] * (1 - 0.75 * k) - 7 * k + 5 * np.exp(-((d - 1.12) / 0.16) ** 2); ulcer[ix] = np.maximum(ulcer[ix], k); rim[ix] = np.maximum(rim[ix], np.exp(-((d - 1.1) / 0.17) ** 2))
    vn, vh, blue = vessels(rng, 16, (2.0, 4.2), (160, 380), aim=1.57); h += 0.6 * vh
    pool = smooth(7.0, 1.5, h) * smooth(-0.3, 0.6, noise(150, 0.4, 12)); pool = np.maximum(pool, smooth(0.5, 0.95, ulcer) * 0.9); level = h * (1 - pool) + pool * np.maximum(h, 3.0)
    ao = shade(level, [(3, 0.8), (8, 0.95), (20, 1.0), (44, 0.9)]) ** 1.1; crest = np.clip((level - blur(level, 16)) / 11, -1, 1); n2, n3 = noise(40, 0.5, 72), noise(11, 0.5, 73)
    c = mix(col(0.56, 0.20, 0.15) + 0 * ao[..., None], col(0.82, 0.47, 0.34), smooth(-0.5, 0.9, crest + 0.4 * n2)); c = mix(c, col(0.42, 0.10, 0.12), 0.7 * smooth(0.1, 1.2, noise(130, 0.5, 74)))
    c = mix(c, col(0.86, 0.66, 0.42), 0.50 * smooth(0.4, 1.2, noise(62, 0.45, 75) + 0.5 * crest)); c = mix(c, col(0.34, 0.07, 0.08), 0.55 * pit)
    c = mix(c, col(0.20, 0.02, 0.03), 0.85 * ulcer); c = mix(c, col(0.88, 0.74, 0.40), 0.7 * rim); c = mix(c, np.where(blue[..., None] > 0.5, col(0.34, 0.12, 0.30), col(0.44, 0.03, 0.05)), np.clip(vn * 1.1, 0, 1) * 0.6)
    c = mix(c, col(0.42, 0.44, 0.06), 0.85 * pool) * (0.94 + 0.07 * n3[..., None]) * (0.14 + 0.86 * ao[..., None])
    return c, level, np.where(pool > 0.25, 0.56 + 0.40 * smooth(0.25, 1, pool), 0.44 * np.clip(vn * 0.9 + 0.4 * ulcer, 0, 1))

# ---------- Кладка: яйца под плёнкой, в каждом просвечивает свернувшийся зародыш ----------
def brood():
    rng = np.random.default_rng(8); spots = []
    for k in range(12000):
        x, y = rng.random(2) * P; r = rng.uniform(40, 74) if k < 900 else rng.uniform(20, 38) if k < 6000 else rng.uniform(7, 15)
        if all(far(x, y, a, b) > (r + q) * (0.93 if r > 18 else 0.86) for a, b, q in spots): spots.append((x, y, r))
        if len(spots) > 190: break
    h = -7 + 3 * noise(70, 0.4, 1); goo, ring, emb, rim = (np.zeros((N, N), np.float32) for _ in range(4)); tone = np.zeros((N, N), np.float32)
    web = np.exp(-(np.abs(noise(58, 0.28, 2)) / 0.09) ** 2); h = smax(h, 9 * web - 6, 2.5)
    for x, y, r in spots:
        ix, dx, dy = patch(x, y, r * 1.7); a = np.arctan2(dy, dx); p1, p2, turn = rng.uniform(0, 6.28, 3); st = rng.uniform(1.0, 1.28) if r > 18 else 1.05; ex, ey = (dx * np.cos(turn) + dy * np.sin(turn)) / st, (-dx * np.sin(turn) + dy * np.cos(turn)) * st ** 0.6
        d = np.sqrt(ex * ex + ey * ey) / (r * (1 + 0.05 * np.sin(2 * a + p1) + 0.035 * np.sin(3 * a + p2))); dome = 0.56 * r * np.sqrt(np.clip(1 - d * d, 0, 1)) + 2
        h[ix] = np.where(d < 1, np.maximum(h[ix], dome), np.maximum(h[ix], 5.5 * np.exp(-((d - 1.05) / 0.12) ** 2) + h[ix] * 0.6)); goo[ix] = np.where(d < 1, np.sqrt(np.clip(1 - d * d, 0, 1)), goo[ix])
        ring[ix] = np.maximum(ring[ix], np.exp(-((d - 1.03) / 0.10) ** 2)); tone[ix] = np.where(d < 1, rng.random(), tone[ix]); rim[ix] = np.where(d < 1, np.exp(-((d - 0.90) / 0.10) ** 2) * (0.5 + 0.5 * np.sin(a - 0.9)), rim[ix])
        if r > 18: # зародыш: голова, хребет дугой, по нему рёбра, хвостик; виден сквозь муть, поэтому размыт
            b = rng.uniform(0, 6.28); s0, sg = rng.uniform(0.75, 1.15), rng.choice([-1, 1]); m = np.zeros(d.shape, np.float32); bend = rng.uniform(3.0, 4.9); cx, cy = rng.uniform(-0.1, 0.1, 2) * r
            for i in range(44):
                w = i / 43; an = b + sg * bend * w; R = r * (0.47 - 0.16 * w ** 1.4) * s0; q = r * (0.20 * np.exp(-(w / 0.10) ** 2) + 0.145 * np.sin(np.pi * min(1, 0.12 + w * 0.95)) ** 0.8 + 0.02) * s0; e = np.hypot(dx - cx - R * np.cos(an), dy - cy - R * np.sin(an)) / q
                m = np.maximum(m, np.exp(-e ** 2.6 * 0.9) * (0.70 + 0.30 * np.cos(i * 1.45)))
            for i in range(7): # лапки и усики внутрь
                w = 0.12 + 0.09 * i; an = b + sg * bend * w; R = r * (0.47 - 0.16 * w ** 1.4) * s0; L = np.linspace(0, 1, 7)
                for l in L: q = r * 0.030 * (1.3 - l); m = np.maximum(m, 0.6 * np.exp(-(np.hypot(dx - cx - R * (1 - 0.62 * l) * np.cos(an + 0.35 * l), dy - cy - R * (1 - 0.62 * l) * np.sin(an + 0.35 * l)) / q) ** 2))
            hx, hy = cx + r * 0.49 * s0 * np.cos(b - sg * 0.05), cy + r * 0.49 * s0 * np.sin(b - sg * 0.05); emb[ix] = np.maximum(emb[ix], np.where(d < 0.96, np.clip(m + 0.9 * np.exp(-(np.hypot(dx - hx, dy - hy) / (r * 0.055)) ** 2), 0, 1.4) * smooth(1.0, 0.8, d), 0))
    emb = np.clip(blur(emb, 0.9) * 0.7 + blur(emb, 3.0) * 0.45, 0, 1.2)
    vn, vh, blue = vessels(rng, 44, (1.0, 3.2), (140, 360), 0.14, 0.024); over = np.clip(1 - 0.10 * goo, 0, 1); film = np.exp(-(np.abs(noise(74, 0.26, 5)) / 0.045) ** 2) * smooth(-0.4, 0.4, noise(190, 0.4, 6)); h += 0.8 * vh * over + 2.2 * film
    ao = shade(h, [(3, 0.8), (8, 0.95), (20, 1.0), (40, 0.9)]) ** 1.15; n2, n3 = noise(36, 0.5, 72), noise(10, 0.5, 73)
    c = mix(col(0.34, 0.11, 0.14) + 0 * ao[..., None], col(0.58, 0.29, 0.24), smooth(-0.3, 1, n2)); c = mix(c, col(0.76, 0.58, 0.42), 0.7 * web * (goo <= 0)); c = mix(c, col(0.74, 0.46, 0.34), 0.6 * ring)
    egg = mix(col(0.58, 0.28, 0.10) + 0 * ao[..., None], col(0.66, 0.46, 0.18), tone); egg = mix(egg, col(0.40, 0.14, 0.08), 0.55 * smooth(-0.2, 1.1, noise(24, 0.5, 79))); egg = mix(egg, col(0.95, 0.74, 0.44), 0.5 * rim); egg = mix(egg, col(0.13, 0.03, 0.025), 0.86 * np.clip(emb, 0, 1))
    c = np.where(goo[..., None] > 0, egg, c); c = mix(c, np.where(blue[..., None] > 0.5, col(0.22, 0.07, 0.26), col(0.46, 0.03, 0.05)), np.clip(vn * 1.25, 0, 1) * 0.80 * over); c = mix(c, col(0.80, 0.62, 0.50), 0.45 * film)
    lit = np.clip((0.35 + 0.65 * goo) * (1 - 0.90 * np.clip(emb, 0, 1)) * (1 - 0.6 * np.clip(vn, 0, 1)) + 0.25 * rim, 0, 1); return c * (0.94 + 0.07 * n3[..., None]) * (0.15 + 0.85 * ao[..., None]), h, np.where(goo > 0, 0.55 + 0.43 * lit, 0.46 * np.clip(vn, 0, 1))

# ---------- Лёгкие: дольки из пузырьков, между ними тонут и ветвятся бронхи, всё оплетено капиллярами ----------
def lungs():
    rng = np.random.default_rng(21); lob = noise(135, 0.30, 1); septa = np.exp(-(np.abs(noise(128, 0.24, 9)) / 0.085) ** 2); base = 17 * lob + 6 * noise(50, 0.4, 4) - 15 * septa
    h = base - 9; tip, idn = (np.zeros((N, N), np.float32) for _ in range(2)); M = 7200; pts = rng.random((M, 2)) * P; big = noise(90, 0.4, 2)
    for x, y in pts: # пузырёк поверх пузырька: выше тот, чей купол выше
        j, i = int(y * S) % N, int(x * S) % N; r = (5.4 + 4.4 * np.clip(0.5 + 0.6 * big[j, i], 0, 1.3)) * rng.uniform(0.72, 1.30) * (1 - 0.35 * septa[j, i]); ix, dx, dy = patch(x, y, r * 1.1); d = np.sqrt(dx * dx + dy * dy) / r; z = base[j, i] + 0.92 * r * np.sqrt(np.clip(1 - d * d, 0, 1)) - 0.25 * r; on = (d < 1) & (z > h[ix])
        h[ix] = np.where(on, z, h[ix]); tip[ix] = np.where(on, np.sqrt(np.clip(1 - d * d, 0, 1)), tip[ix]); idn[ix] = np.where(on, rng.random(), idn[ix])
    # бронхи выныривают из ткани, ветвятся и снова тонут; кольца хряща
    tube, ringed = np.full((N, N), -90, np.float32), np.zeros((N, N), np.float32); fl = np.pi * noise(260, 0.35, 6)
    def bronchus(x, y, a, r, left, depth=0, s=0.0):
        full = left
        while left > 0 and r > 1.7:
            a += 0.045 * rng.standard_normal() + 0.03 * np.sin(fl[int(y * S) % N, int(x * S) % N] - a) + 0.02 * np.sin(1.57 - a); x += np.cos(a) * 1.5; y += np.sin(a) * 1.5; left -= 1.5; s += 1.5; r *= 0.998; j, i = int(y * S) % N, int(x * S) % N
            up = (1 if depth else min(1, (full - left) / 90)) * min(1, left / 60); step = 4.2 + r * 0.55; ix, dx, dy = patch(x, y, r * 1.15); d = np.sqrt(dx * dx + dy * dy) / r; z = base[ix] * 0.35 - 10 + 17 * up + 1.15 * r * np.sqrt(np.clip(1 - d * d, 0, 1)) + (1.1 * np.cos(s * 6.283 / step) if r > 3.5 else 0)
            on = (d < 1) & (z > tube[ix]); tube[ix] = np.where(on, z, tube[ix]); ringed[ix] = np.where(on, 0.5 + 0.5 * np.cos(s * 6.283 / step), ringed[ix])
            if depth < 6 and rng.random() < 0.017: k = rng.choice([-1, 1]); bronchus(x, y, a + k * rng.uniform(0.45, 0.85), r * 0.74, left * 0.75, depth + 1, s); a -= k * rng.uniform(0.2, 0.45); r *= 0.86
    for x, y, a in [(150, 0, 1.2), (520, 40, 1.9), (330, 360, 1.4), (690, 400, 1.8), (60, 420, 1.0)]: bronchus(x, y, a, rng.uniform(10, 14), rng.uniform(330, 480))
    sink = tube - h; br = smooth(-2.0, 1.0, sink); h = np.maximum(h, smax(tube, h, 2.0))
    vn, vh, blue = vessels(rng, 70, (0.9, 2.6), (90, 300), 0.18, 0.034); h += 0.6 * vh * (1 - 0.8 * br)
    ao = shade(h, [(2.5, 0.8), (6, 0.95), (15, 1.0), (34, 0.9)]) ** 1.1; n2, n3 = noise(70, 0.5, 72), noise(10, 0.5, 73)
    c = mix(col(0.40, 0.19, 0.27) + 0 * ao[..., None], col(0.64, 0.38, 0.44), smooth(0.1, 0.95, tip)); c = mix(c, col(0.28, 0.22, 0.42), 0.70 * smooth(-0.1, 1.0, n2)); c = mix(c, col(0.56, 0.13, 0.18), 0.50 * smooth(0.60, 0.95, idn)); c = mix(c, col(0.10, 0.06, 0.10), 0.55 * smooth(0.3, 1.3, noise(95, 0.5, 75))); c = mix(c, col(0.20, 0.07, 0.11), 0.55 * septa)
    bc = mix(col(0.46, 0.25, 0.28) + 0 * ao[..., None], col(0.70, 0.54, 0.50), ringed); c = mix(c, bc, br)
    c = mix(c, np.where(blue[..., None] > 0.5, col(0.18, 0.10, 0.42), col(0.50, 0.03, 0.06)), np.clip(vn * 1.25, 0, 1) * (0.85 - 0.5 * br))
    glow = (1 - br) * smooth(0.35, 1.0, tip) * (0.35 + 0.65 * idn) * (1 - 0.7 * septa); return c * (0.95 + 0.06 * n3[..., None]) * (0.15 + 0.85 * ao[..., None]), h, np.where((glow > 0.12) & (vn < 0.35), 0.54 + 0.44 * glow, 0.46 * np.clip(vn, 0, 1))

# ---------- Рана: рваное мясо изнутри — пучки волокон, оборванные поперёк, жир, плёнки, торчащие сосуды, сгустки ----------
# В маске — не свечение, а «рваность»: по ней край раны расползается языками (flesh-gl.js gore)
def gore():
    rng = np.random.default_rng(11); nb = 12
    u = xx / S + 52 * noise(430, 0.3, 101, 1, 0.9) + 15 * noise(170, 0.3, 102, 1, 0.8) + 3.4 * noise(56, 0.3, 103, 1, 0.8)
    q = u / P * nb; ph = np.abs(q % 1.0 * 2 - 1); ib = np.floor(q).astype(int) % nb; off = rng.uniform(-1, 1, nb)[ib]; tone = rng.uniform(0, 1, nb)[ib]
    bundle = np.sqrt(np.clip(1 - ph ** 2.5, 0, 1)) * (19 + 5 * off) + 7 * off * (1 - ph ** 4)
    nf = nb * 7; fq = q * 7 + 0.35 * noise(70, 0.4, 104, 1, 1.5); fp = np.abs(fq % 1.0 * 2 - 1); fid = rng.uniform(0, 1, nf)[np.floor(fq).astype(int) % nf]
    fib = np.sqrt(np.clip(1 - fp ** 2, 0, 1)); fine = (0.5 + 0.5 * np.sin(fq * 6.283 * 3 + 2.5 * noise(40, 0.4, 105))) * smooth(-0.4, 0.8, noise(60, 0.4, 121))
    # пучки оборваны: у каждого волокна свой конец, за ним — провал
    gap = warp(noise(112, 0.33, 106, 0.8, 1.4), 0 * xx, (fid - 0.5) * 62); torn = smooth(0.34, 0.50, gap); end = np.exp(-((gap - 0.34) / 0.10) ** 2)
    pit = smooth(0.95, 1.5, noise(85, 0.35, 107)); h = bundle + 2.6 * fib * (0.5 + 0.9 * fid) + 0.8 * fine - 17 * torn - 15 * pit + 2.2 * end * fid + 1.5 * noise(24, 0.4, 108)
    # жир — дольками по щелям, плёнки — белёсые перепонки поперёк
    lob = noise(26, 0.25, 109); fatty = smooth(0.35, 1.0, noise(200, 0.4, 110)) * smooth(0.35, 0.8, ph) * (1 - pit); h += fatty * (5 + 4 * np.abs(lob))
    web = np.exp(-(noise(105, 0.3, 111, 1, 1.8) / 0.045) ** 2) * smooth(-0.3, 0.6, noise(170, 0.4, 112)); h = h + 2.6 * web * (1 - fatty)
    ring, hole, blue = (np.zeros((N, N), np.float32) for _ in range(3))
    for _ in range(13): # перерезанные сосуды: валик и чёрное нутро
        x, y = rng.random(2) * P; r = rng.uniform(8, 17); e = rng.uniform(0.6, 1.0); w = rng.uniform(0, 3.14); ix, dx, dy = patch(x, y, r * 1.7); a, b = dx * np.cos(w) + dy * np.sin(w), (-dx * np.sin(w) + dy * np.cos(w)) / e; d = np.sqrt(a * a + b * b) / r
        d = d * (1 + 0.05 * np.sin(2 * np.arctan2(b, a) + x) + 0.035 * np.sin(3 * np.arctan2(b, a) + y)); k = np.exp(-((d - 0.80) / 0.20) ** 2); ring[ix] = np.maximum(ring[ix], k); hole[ix] = np.maximum(hole[ix], smooth(0.66, 0.50, d)); blue[ix] = np.where(d < 1.3, rng.random() < 0.35, blue[ix]); z = h[ix]; h[ix] = np.where(d < 1.3, z * smooth(0.95, 1.3, d) + (8 + 11 * k - 16 * smooth(0.66, 0.45, d)) * (1 - smooth(0.95, 1.3, d)), z)
    clot = smooth(0.95, 1.5, noise(38, 0.3, 113)) * smooth(0.2, 0.9, noise(190, 0.4, 114)) * (1 - ring); h += 6 * clot
    h = blur(h, 0.85); ao = shade(h, [(2.2, 0.8), (5, 0.95), (13, 1.0), (32, 0.9)]) ** 1.15; h = 0.82 * h; lift = smooth(-4, 26, h)
    c = mix(col(0.30, 0.012, 0.014) + 0 * ao[..., None], col(0.66, 0.085, 0.060), lift * (0.55 + 0.45 * fib)); c = mix(c, col(0.55, 0.16, 0.13), 0.45 * tone * lift); c = mix(c, col(0.78, 0.34, 0.26), 0.55 * end * fid)
    c = mix(c, col(0.80, 0.50, 0.26), 0.80 * fatty); c = mix(c, col(0.80, 0.56, 0.50), 0.55 * web * (1 - 0.5 * torn)); c = mix(c, np.where(blue[..., None] > 0.5, col(0.20, 0.09, 0.26), col(0.62, 0.11, 0.09)), ring); c = mix(c, col(0.016, 0.001, 0.003), np.maximum(hole, 0.55 * pit)); c = mix(c, col(0.13, 0.004, 0.010), 0.85 * clot)
    w1, w2 = 26 * noise(120, 0.4, 115), 26 * noise(120, 0.4, 116); ridge = lambda lam, sd: 1 - np.clip(np.abs(noise(lam, 0.32, sd)) * 1.5, 0, 1); rag = warp(0.55 * ridge(120, 117) + 0.30 * ridge(52, 118) + 0.15 * ridge(23, 119), w1, w2)
    rag = (rag - rag.mean()) / rag.std() * 0.21 + 0.5; return c * (0.94 + 0.07 * noise(9, 0.5, 120)[..., None]) * (0.10 + 0.90 * ao[..., None]), h, np.clip(rag, 0.02, 0.98)

# ---------- Сложить ----------
def half(a): return a.reshape(OUT, N // OUT, OUT, N // OUT, *a.shape[2:]).mean((1, 3))
pack = lambda g: 0.5 + 0.5 * g / np.sqrt(1 + g * g); u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
only = os.environ.get('ONLY'); sheet = np.zeros((OUT * 2, OUT * 8, 3), np.uint8); views = {}
for i, make in enumerate([stomach, brood, lungs, gore]):
    if only and make.__name__ != only: continue
    c, h, mask = make(); hh = half(h); d = 2 * P / OUT; sx, sy = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) / d, (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) / d; x = i * OUT * 2
    big = mask > 0.5 if make is not gore else np.ones_like(mask, bool); m = half(np.where(big, mask, 0)); w = half(big.astype(np.float32)); mk = np.where(w > 0.5, m / np.maximum(w, 1e-3), half(np.where(big, 0, mask)) / np.maximum(1 - w, 1e-3))
    sheet[:OUT, x:x + OUT] = u8(half(np.clip(c, 0, 1)) ** (1 / 2.2)); sheet[:OUT, x + OUT:x + 2 * OUT] = u8(pack(sx))[..., None]; sheet[OUT:, x:x + OUT] = u8(pack(sy))[..., None]; sheet[OUT:, x + OUT:x + 2 * OUT] = u8(mk)[..., None]; views[make.__name__] = x
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); f = os.path.join(root, 'art', 'body.webp')
Image.fromarray(sheet).save(f, quality=int(os.environ.get('Q', 46)), method=6); print('art/body.webp', os.path.getsize(f) // 1024, 'КБ')
if len(sys.argv) > 1:                                        # посмотреть под светом
    A = np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255; un = lambda v: (lambda q: q / np.sqrt(np.maximum(1 - q * q, 0.02)))(v * 2 - 1); GLOW = dict(stomach=(0.75, 0.9, 0.08), brood=(1.0, 0.52, 0.12), lungs=(0.25, 0.75, 1.0), gore=(0, 0, 0))
    for name, x in views.items():
        al = A[:OUT, x:x + OUT] ** 2.2; gx, gy, mk = un(A[:OUT, x + OUT:x + 2 * OUT, 0]), un(A[OUT:, x:x + OUT, 0]), A[OUT:, x + OUT:x + 2 * OUT, 0]; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); l = np.array([-0.5, -0.65, 0.6]); l /= np.linalg.norm(l); H = l + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
        im = al * (0.25 + 1.5 * np.clip(n @ l, 0, 1)[..., None]) + (np.clip(n @ H, 0, 1) ** 60)[..., None] * 0.45 + np.where(mk > 0.53, (mk - 0.5) * 0.8, 0)[..., None] * np.array(GLOW[name]) * 0.45
        Image.fromarray(u8(np.clip(im, 0, 1) ** (1 / 2.2))).resize((1024, 1024), Image.LANCZOS).save(os.path.join(sys.argv[1], name + '.png'))
