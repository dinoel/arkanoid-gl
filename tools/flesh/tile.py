# Плоть живого корабля («Инкубатор»): бесшовный лист 720 × 720 px поля. Запуск: python3 tools/flesh/tile.py → art/flesh.webp
# Рельеф складывается как у настоящей ткани: кишки — трубки постоянной толщины, которые петляют и ныряют под перепонку; на перепонке
# ветвятся сосуды, вздулись волдыри с жижей, местами — россыпи пор. По рельефу считаются затенение щелей и наклон поверхности; свет
# на лист не нарисован — его кладёт видеокарта (flesh-gl.js). В файле четыре четверти: краска с затенением, наклон по x, наклон по y и
# маска (выше половины — жижа в волдыре, ниже — кровь под кожей).
import sys, os
import numpy as np
from PIL import Image
P, N, OUT = 720.0, 2048, 1024
S = N / P
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
fx, fy = np.fft.rfftfreq(N, 1 / N), np.fft.fftfreq(N, 1 / N)
FR = np.sqrt(fx[None, :] ** 2 + fy[:, None] ** 2)           # волн на лист

def blur(a, r):                                              # r — px поля
    s = r * S / N
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * s * FR) ** 2), s=a.shape).astype(np.float32)
def noise(lam, width=0.5, seed=0):                           # шум с длиной волны около lam px поля, −1…1 примерно
    g = np.random.default_rng(seed + 100).standard_normal((N, N))
    f0 = P / lam
    a = np.fft.irfft2(np.fft.rfft2(g) * np.exp(-((np.log(np.maximum(FR, 1e-3) / f0)) / width) ** 2), s=(N, N))
    a[:] -= a.mean()
    return (a / a.std() / 1.7).astype(np.float32)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def warp(a, dx, dy):                                         # a в точке, сдвинутой на dx, dy px поля
    x, y = xx + dx * S, yy + dy * S
    i, j = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    u, v = x - i, y - j
    i0, i1, j0, j1 = i % N, (i + 1) % N, j % N, (j + 1) % N
    return ((a[j0, i0] * (1 - u) + a[j0, i1] * u) * (1 - v) + (a[j1, i0] * (1 - u) + a[j1, i1] * u) * v).astype(np.float32)
def patch(x, y, r):                                          # квадрат вокруг точки (px поля) и расстояния до неё
    cx, cy, R = x * S, y * S, int(r * S) + 2
    jj, ii = np.arange(int(cy) - R, int(cy) + R + 1), np.arange(int(cx) - R, int(cx) + R + 1)
    dx, dy = (ii - cx)[None, :] / S, (jj - cy)[:, None] / S
    return np.ix_(jj % N, ii % N), dx, dy
def smax(a, b, k): h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1); return b * (1 - h) + a * h + k * h * (1 - h)

# ---------- Кишки: фазорный шум — трубки одной толщины вдоль плавного поля направлений ----------
LAM = 62.0
def guts(LAM, R, count, turn=0.0, jit=0.35):
    re, im = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
    ang = np.pi * 1.25 * noise(430, 0.35, 3)
    for _ in range(count):
        x, y = rng.random(2) * P
        a = ang[int(y * S) % N, int(x * S) % N] + turn + jit * rng.standard_normal()
        ix, dx, dy = patch(x, y, R)
        w = np.exp(-3.2 * (dx * dx + dy * dy) / (R * R) * 2)
        ph = 2 * np.pi / LAM * (dx * np.cos(a) + dy * np.sin(a)) + rng.random() * 0.0 + 2 * np.pi / LAM * (x * np.cos(a) + y * np.sin(a))
        re[ix] += w * np.cos(ph); im[ix] += w * np.sin(ph)
    return np.arctan2(im, re) / np.pi, np.sqrt(re * re + im * im)
ph, amp = guts(LAM, 98.0, 1100)
bx, by = 9 * noise(88, 0.35, 5), 9 * noise(88, 0.35, 6)        # ни одной ровной щели
ph = np.arctan2(warp(np.sin(ph * np.pi), bx, by), warp(np.cos(ph * np.pi), bx, by)) / np.pi
fold, fa = guts(15.0, 26.0, 9000, np.pi / 2, 0.3)             # поперечные складки: тот же ход, но поперёк
t = np.abs(ph)                                               # 0 — хребет трубки, 1 — щель
tube = np.sqrt(np.clip(1 - (t * 0.985) ** 2, 0, 1))
# поперечные перетяжки: мелкие складки вдоль трубки
wr = warp(noise(15, 0.25, 7), 0, 0)
along = np.cos(fold * np.pi) * np.clip(fa / fa.mean() - 0.35, 0, 1.3)
tube_h = 27.0 * tube + 1.5 * tube * along * (0.45 + 0.55 * smooth(-0.6, 0.6, noise(60, 0.4, 9)))

# ---------- Перепонка ----------
region = noise(300, 0.3, 21) + 0.35 * noise(120, 0.3, 22)
skin = 15 + 6.5 * noise(120, 0.45, 31) + 2.6 * noise(44, 0.4, 32) - 1.5 * np.exp(-(noise(30, 0.25, 33) / 0.12) ** 2) + 0.10 * noise(6, 0.3, 34)
cover = smooth(-0.42, 0.30, region)                          # 1 — перепонка поверх кишок
h = smax(tube_h - 26 * smooth(0.0, 0.75, region), skin * cover + (1 - cover) * -4, 3.5)
mem = smooth(-1.5, 1.5, skin * cover + (1 - cover) * -4 - (tube_h - 26 * smooth(0.0, 0.75, region)))
# стяжки: перепонка тянется к кишкам тяжами
web = np.abs(noise(46, 0.28, 41)); cord = np.exp(-(web / 0.07) ** 2) * smooth(-0.55, -0.05, region) * (1 - smooth(0.15, 0.5, region))
h = smax(h, h * 0 + 20 * cord - 5 * (1 - cord), 2.5)
h -= 30 * smooth(0.55, 1.35, noise(230, 0.32, 43)) * (1 - 0.7 * cord)          # провалы вглубь

# ---------- Сосуды ----------
vein = np.zeros((N, N), np.float32); vr = np.zeros((N, N), np.float32); vh = np.zeros((N, N), np.float32); blue = np.zeros((N, N), np.float32)
fl = np.pi * noise(210, 0.35, 51)
def vessel(x, y, a, r, left, hue, depth=0):
    while left > 0 and r > 0.75:
        a += 0.10 * rng.standard_normal() + 0.05 * np.sin(fl[int(y * S) % N, int(x * S) % N] - a)
        x += np.cos(a) * 1.1; y += np.sin(a) * 1.1; left -= 1.1; r *= 0.9985
        ix, dx, dy = patch(x, y, r * 2.2)
        d = np.sqrt(dx * dx + dy * dy)
        cap = np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)) * r
        vh[ix] = np.maximum(vh[ix], cap); m = np.exp(-(d / r) ** 2 * 1.3)
        up = m > vein[ix]; vein[ix] = np.maximum(vein[ix], m); blue[ix] = np.where(up, hue, blue[ix])
        if depth < 4 and rng.random() < 0.016 + 0.004 * depth:
            vessel(x, y, a + rng.choice([-1, 1]) * rng.uniform(0.45, 0.95), r * rng.uniform(0.55, 0.78), left * rng.uniform(0.4, 0.8), hue, depth + 1)
            r *= 0.92
sys.setrecursionlimit(10000)
for i in range(30):
    for _ in range(40):
        x, y = rng.random(2) * P
        if region[int(y * S) % N, int(x * S) % N] > 0.1: break
    vessel(x, y, rng.uniform(0, 6.28), rng.uniform(3.0, 7.0), rng.uniform(200, 520), float(rng.random() < 0.45))
on = 0.35 + 0.65 * mem
h = h + vh * 0.85 * on

# ---------- Волдыри ----------
goo = np.zeros((N, N), np.float32); ring = np.zeros((N, N), np.float32); dome = np.full((N, N), -1e3, np.float32)
spots = []
for _ in range(4000):
    x, y = rng.random(2) * P; r = float(rng.choice([rng.uniform(4, 8), rng.uniform(9, 17), rng.uniform(22, 38)], p=[0.66, 0.24, 0.10]))
    if region[int(y * S) % N, int(x * S) % N] < 0.05: continue
    ok = True
    for (u, v, q) in spots:
        dx = (x - u + P / 2) % P - P / 2; dy = (y - v + P / 2) % P - P / 2; g = np.hypot(dx, dy)
        if g < (r + q) * (0.92 if min(r, q) < 12 else 1.12): ok = False; break
    # мелкие лепятся к крупным гроздьями
    if ok and r < 20 and spots and rng.random() < 0.97:
        near = min(np.hypot((x - u + P / 2) % P - P / 2, (y - v + P / 2) % P - P / 2) - q for (u, v, q) in spots)
        if near > r * 1.5: ok = False
    if ok: spots.append((x, y, r))
    if r > 20 and sum(q > 20 for (_, _, q) in spots) > 7: spots.pop()
    if len(spots) > 58: break
for (x, y, r) in spots:
    ix, dx, dy = patch(x, y, r * 1.7)
    a = np.arctan2(dy, dx); p1, p2 = rng.uniform(0, 6.28, 2)
    rr = r * (1 + 0.07 * np.sin(2 * a + p1) + 0.05 * np.sin(3 * a + p2)); d = np.sqrt(dx * dx + dy * dy) / rr
    b = h[ix].mean() * 0.3 + 8.5
    dm = b + 0.72 * r * np.sqrt(np.clip(1 - d * d, 0, 1)) - 1.5
    cup = b + 2.4 * np.exp(-((d - 1.10) / 0.13) ** 2) * min(1, r / 12)
    dome[ix] = np.maximum(dome[ix], np.where(d < 1, dm, -1e3))
    h[ix] = np.where(d < 1.55, np.maximum(h[ix], cup * (1 - smooth(1.15, 1.55, d)) + h[ix] * smooth(1.15, 1.55, d)), h[ix])
    goo[ix] = np.maximum(goo[ix], np.where(d < 1, np.sqrt(np.clip(1 - d * d, 0, 1)) * min(1, 0.55 + r / 40), 0)); ring[ix] = np.maximum(ring[ix], np.exp(-((d - 1.08) / 0.16) ** 2))
h = np.where(goo > 0, np.maximum(dome, h * 0 - 50), h)

# ---------- Поры ----------
pore = np.zeros((N, N), np.float32)
for _ in range(6):
    cx, cy = rng.random(2) * P
    for _ in range(44):
        x, y = cx + rng.standard_normal() * 24, cy + rng.standard_normal() * 18; r = rng.uniform(1.3, 3.9)
        ix, dx, dy = patch(x, y, r * 2.4); d = np.sqrt(dx * dx + (dy * 1.15) ** 2) / r
        if goo[ix].max() > 0 or pore[ix].max() > 0.3: continue
        h[ix] += -2.6 * r * 0.8 * np.exp(-d ** 4) + 0.9 * np.exp(-((d - 1.25) / 0.3) ** 2); pore[ix] = np.maximum(pore[ix], np.exp(-d ** 4))
h += 0.05 * noise(4.2, 0.3, 61) * (goo <= 0)

# ---------- Затенение щелей ----------
ao = np.ones((N, N), np.float32)
for r, k in [(3, 0.8), (8, 0.9), (20, 1.0), (50, 0.95)]: ao *= np.clip(1 - k * np.maximum(blur(h, r) - h, 0) / (r * 0.95), 0.05, 1)
ao = ao ** 1.15
# бугор светлее: его кожа тоньше
crest = np.clip((h - blur(h, 14)) / 10, -1, 1)

# ---------- Краска ----------
def col(*c): return np.array(c, np.float32)[None, None, :]
def mix(a, b, k): return a + (b - a) * k[..., None]
n1, n2, n3 = noise(120, 0.5, 71), noise(34, 0.5, 72), noise(11, 0.5, 73)
gut = mix(col(0.50, 0.17, 0.19) + 0 * ao[..., None], col(0.66, 0.34, 0.30), smooth(-0.3, 1.2, n2 + 0.5 * crest)); gut = mix(gut, col(0.34, 0.09, 0.17), smooth(0.0, 1.1, n1))
sk = mix(col(0.42, 0.11, 0.15) + 0 * ao[..., None], col(0.60, 0.25, 0.24), smooth(-0.2, 1.0, n2)); sk = mix(sk, col(0.28, 0.10, 0.25), smooth(0.1, 1.2, noise(85, 0.5, 74)))
c = mix(gut, sk, mem)
c = mix(c, col(0.74, 0.60, 0.40), 0.55 * smooth(0.35, 1.2, noise(58, 0.45, 75) + 0.3 * n3) * (0.4 + 0.6 * np.clip(crest + 0.3, 0, 1)))  # жир
c = mix(c, col(0.80, 0.66, 0.52), 0.75 * np.clip(cord * 1.1, 0, 1) * smooth(-0.55, 0.0, region))                                          # сухожилия
c = mix(c, col(0.13, 0.15, 0.07), 0.60 * smooth(0.45, 1.3, noise(70, 0.5, 76) + 0.4 * n3))                                              # гниль
c = mix(c, col(0.16, 0.05, 0.14), 0.50 * smooth(0.5, 1.2, noise(46, 0.5, 77)))                                                          # синяки
dot = smooth(0.95, 1.5, noise(8, 0.3, 78)); c = mix(c, col(0.52, 0.06, 0.07), 0.6 * dot * mem)                                          # лопнувшие сосудики
vc = np.where(blue[..., None] > 0.5, col(0.20, 0.10, 0.34), col(0.40, 0.03, 0.06)); c = mix(c, vc + 0.10 * np.clip(vh[..., None] / 5, 0, 1), np.clip(vein * 1.25, 0, 1) * 0.82 * on)
c = mix(c, col(0.72, 0.40, 0.34), 0.55 * ring); c = mix(c, col(0.05, 0.015, 0.02), 0.85 * pore)
g1 = np.clip(goo, 0, 1); c = np.where(goo[..., None] > 0, mix(col(0.46, 0.34, 0.14) + 0 * ao[..., None], col(0.34, 0.52, 0.12), smooth(0.1, 0.8, g1)), c)
c = c * (0.94 + 0.07 * n3[..., None]) * (0.16 + 0.84 * ao[..., None])
c = np.clip(c, 0, 1)

# ---------- Сложить ----------
def half(a): return a.reshape(OUT, N // OUT, OUT, N // OUT, *a.shape[2:]).mean((1, 3))
hh = half(h); d = 2 * P / OUT
sx, sy = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) / d, (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) / d
pack = lambda g: 0.5 + 0.5 * g / np.sqrt(1 + g * g)          # крутые стенки сжимаются, а не срезаются
blood = np.clip(vein * 0.9 * on + 0.25 * np.exp(-(noise(64, 0.3, 81) / 0.05) ** 2) * mem, 0, 1)
mask = half(np.where(goo > 0, 0.56 + 0.44 * g1, 0.46 * blood))
L = Image.fromarray; u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
sheet = np.zeros((OUT * 2, OUT * 2, 3), np.uint8)
sheet[:OUT, :OUT] = u8(half(c) ** (1 / 2.2)); sheet[:OUT, OUT:] = u8(pack(sx))[..., None]; sheet[OUT:, :OUT] = u8(pack(sy))[..., None]; sheet[OUT:, OUT:] = u8(mask)[..., None]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); f = os.path.join(root, 'art', 'flesh.webp')
L(sheet).save(f, quality=80, method=6); print('art/flesh.webp', os.path.getsize(f) // 1024, 'КБ')
if len(sys.argv) > 1:                                        # посмотреть, как он выглядит под светом
    A = np.asarray(Image.open(f).convert('RGB')).astype(np.float32) / 255; al = A[:OUT, :OUT] ** 2.2
    un = lambda v: (lambda q: q / np.sqrt(np.maximum(1 - q * q, 0.02)))(v * 2 - 1); gx, gy, mk = un(A[:OUT, OUT:, 0]), un(A[OUT:, :OUT, 0]), A[OUT:, OUT:, 0]
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    l = np.array([-0.5, -0.65, 0.6]); l /= np.linalg.norm(l); H = l + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
    dif = np.clip(n @ l, 0, 1); sp = np.clip(n @ H, 0, 1) ** 60
    im = al * (0.25 + 1.5 * dif[..., None]) + sp[..., None] * np.array([0.5, 0.55, 0.45]); im += np.where(mk > 0.53, (mk - 0.5) * 0.9, 0)[..., None] * np.array([0.25, 0.9, 0.1]) ** 1.0 * 0.5
    L(u8(np.clip(im, 0, 1) ** (1 / 2.2))).save(sys.argv[1])
