"""Собирает снимки hall.py в картинки игры (art/disco).

    venv/bin/python tools/disco/pack.py <папка со снимками>

paint.webp — краска стен (корень из цвета), a — где не окно: за окном игра рисует толщу воды сама. light.webp — корень из яркости
трёх светов: r — море за окнами, g — бра, b — точка на месте шара; a — где не вода: зал залит по самую ракетку, и гладь
игра тоже рисует сама. depth.png — глубина для пятен от зеркал: во сколько раз точка дальше от глаза, чем плоскость поля
(÷3, 16 бит: старший байт в r, младший в g). Нужен OpenEXR (pip install OpenEXR).
"""
import os, sys
import numpy as np
import OpenEXR
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
RAW, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.dirname(HERE)), 'art', 'disco')
os.makedirs(OUT, exist_ok=True)
CX, CY, EYE, UNIT = 360, 330, 16.0, 100           # как в hall.py
X0, X1, Y0, Y1 = -20, 740, -140, 1600
BACK, SIDE, WATER = -8.0, 5.0, -5.7
u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype('uint8')
total = 0
def save(im, name, **k):
    global total
    p = os.path.join(OUT, name); im.save(p, **k); n = os.path.getsize(p); total += n; print(f'{name:12} {im.size} {n / 1024:.0f} КБ')

def read(name):
    f = OpenEXR.File(os.path.join(RAW, name + '.exr'))
    return {k.split('.')[-1] if 'Depth' in k else k.split('.')[-1]: v.pixels for p in f.parts for k, v in p.channels.items()}
def rgb(name):
    d = read(name); a = next(v for v in d.values() if v.ndim == 3)
    return np.clip(np.nan_to_num(a[..., :3].astype(np.float32)), 0, 50)
sea, lamp, ball, aux = rgb('sea'), rgb('lamp'), rgb('ball'), read('aux')
H, W = ball.shape[:2]
fit = lambda a: a if a.shape[:2] == (H, W) else zoom(a, (H / a.shape[0], W / a.shape[1]) + (1,) * (a.ndim - 2), order=1)[:H, :W]
sea, lamp = fit(sea), fit(lamp)
albedo = fit(np.clip(aux['Diffuse Color'] + aux['Glossy Color'], 0, 1).astype(np.float32))
z = fit(np.where(aux['Z'] < 100, aux['Z'], 26).astype(np.float32))

# где точка в зале: x, y — как в игре, плоскость поля — z = 0
py, px = np.mgrid[0:H, 0:W].astype(np.float32)
fx, fy = X0 + (px + 0.5) / W * (X1 - X0), Y0 + (py + 0.5) / H * (Y1 - Y0)
s = z / EYE
wx, wy, wz = (fx - CX) / UNIT * s, (CY - fy) / UNIT * s, EYE - z

# окна: стекло стоит за проёмом
glass = (wz < BACK - 0.44) | (np.abs(wx) > SIDE + 0.44)
glass = np.clip(gaussian_filter(glass.astype(np.float32), 0.5), 0, 1)
# гладь: луч глаза встречает воду раньше, чем стену, и по эту сторону поля её ещё нет
qy = (CY - fy) / UNIT
hit = EYE - EYE * np.where(qy < -1e-3, WATER / np.minimum(qy, -1e-3), 1e9)
wet = (qy < 0) & (hit < 0) & (hit > BACK) & (wy < WATER + 0.004)
wet = np.clip(gaussian_filter(wet.astype(np.float32), 0.7), 0, 1)
print('окна', glass.mean().round(3), 'гладь', wet.mean().round(3))

# краска: где снимок ярче, чем позволяет цвет стены (светится сама, блик металла), цвет — из снимка
paint = np.clip(albedo, 0.012, 1)
def split(c, top):
    light = (c * paint).sum(-1) / np.maximum((paint ** 2).sum(-1), 1e-5)
    print('  яркость 50/95/99,5 %:', np.percentile(light[glass < 0.5], [50, 95, 99.5]).round(3), 'белое —', round(top, 3))
    return np.sqrt(np.clip(light / top, 0, 1))
dist = np.sqrt(wx ** 2 + wy ** 2 + wz ** 2)
fall = np.clip(dist / 5.5, 0.35, 2.2) ** 1.0        # пятно от зеркала гаснет медленнее, чем свет лампочки
glow = np.clip(lamp.max(-1) / 2.5, 0, 1)[..., None]  # сами бра
paint = paint * (1 - glow) + np.clip(lamp / np.maximum(lamp.max(-1, keepdims=True), 1e-3), 0, 1) * glow
auto = lambda c, p: float(np.percentile(((c * paint).sum(-1) / np.maximum((paint ** 2).sum(-1), 1e-5))[glass < 0.5], p))
R, G, B = split(sea, auto(sea, 99.3)), split(lamp, auto(lamp, 98.6)), split(ball * fall[..., None], auto(ball * fall[..., None], 98.5))
keep = dict(quality=84, method=6, alpha_quality=80, exact=True)
save(Image.fromarray(np.dstack([u8(np.sqrt(paint)), u8(1 - glass)])), 'paint.webp', **keep)
save(Image.fromarray(np.dstack([u8(R), u8(G), u8(B), u8(1 - wet)])), 'light.webp', **keep)
n = 3
small = s[:H // n * n, :W // n * n].reshape(H // n, n, W // n, n)
d = np.median(small.transpose(0, 2, 1, 3).reshape(H // n, W // n, n * n), -1)
d = np.round(np.clip(d / 3, 0, 1) * 65535).astype(np.uint32)
save(Image.fromarray(np.dstack([(d >> 8).astype('uint8'), (d & 255).astype('uint8'), np.zeros_like(d, 'uint8')])), 'depth.png', optimize=True)
print(f'всего {total / 1024:.0f} КБ')
