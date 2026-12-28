"""Собирает снимки bake.py в картинки игры (art/geode) и чертёж глыбы (js/geode-art.js).

    venv/bin/python tools/geode/pack.py <папка с черновиками>

Слой — это краска (webp, цвет при ровном свете) и свет (серый webp): насколько яркой точка выходит при свете слева, справа,
сверху и снизу — четыре клетки 1024², а под ними рассеянный снимок вчетверо меньше. Краска общая для всех пяти, поэтому
вместо пяти цветных картинок — одна. field.webp — расстояния (px поля): до края куска, до трещины между долями, до края глыбы;
id.png — номер куска и номер соседа за ближайшей границей.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import plan, rock, roots
from bake import HORSE, SIDES

RAW, ROOT = sys.argv[1], os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'art', 'geode')
os.makedirs(OUT, exist_ok=True)
load = lambda n: np.load(os.path.join(RAW, n + '.npy')).astype(np.float64)
u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype('uint8')
total = 0
def save(im, name, **k):
    global total
    p = os.path.join(OUT, name); im.save(p, **k); n = os.path.getsize(p); total += n; print(f'{name:18} {im.size} {n / 1024:.0f} КБ')
def shrink(a, n):
    k = a.shape[0] // n
    return a[:n * k, :a.shape[1] // k * k].reshape(n, k, -1, k, *a.shape[2:]).mean((1, 3))

GAMMA = 2.0         # свет хранится корнем: в тенях больше ступеней
def layer(name, q, ql, top):
    """Делит пять снимков на общую краску и пять карт света; top — какая яркость станет белой."""
    shots = [load(f'{name}-{k}') for k in [*SIDES, 'soft']]
    alpha = shots[-1][..., 3]
    c = np.stack([np.clip(s[..., :3], 0, None) for s in shots])
    w = np.array([1, 1, 1, 1, 0.9])[:, None, None, None]
    paint = (np.minimum(c, 1.2) * w).sum(0)                                          # блики не должны выбелить краску
    paint = paint / np.maximum(paint.max(-1, keepdims=True), 1e-4)
    grey = (np.minimum(c, 1.2) * w).sum(0).max(-1)
    paint = np.where((grey < 0.004)[..., None], gaussian_filter(paint, (3, 3, 0)), paint)
    light = (c * paint).sum(-1) / np.maximum((paint ** 2).sum(-1), 1e-6)
    print(name, 'яркость 50/95/99,5 %:', np.percentile(light[:4][:, alpha > 0.5], [50, 95, 99.5]).round(2), 'рассеянный', np.percentile(light[4][alpha > 0.5], [50, 99.5]).round(2))
    light = np.clip(light / top, 0, 1) ** (1 / GAMMA)
    im = u8(paint ** (1 / 2.2))
    if alpha.min() < 0.99:
        im = np.dstack([im, u8(alpha)])
    save(Image.fromarray(im), name + '.webp', quality=q, method=6, alpha_quality=90)
    h, w0 = light.shape[1:]
    soft = light[4][:h // 2 * 2, :w0 // 2 * 2].reshape(h // 2, 2, w0 // 2, 2).mean((1, 3))
    sheet = np.zeros((h * 2 + h // 2, w0 * 2))
    for i in range(4): sheet[h * (i // 2):h * (i // 2 + 1), w0 * (i % 2):w0 * (i % 2 + 1)] = light[i]
    sheet[h * 2:, :w0 // 2] = soft
    save(Image.fromarray(u8(sheet)), name + '-light.webp', quality=ql, method=6)
    return paint, light, alpha

m = plan.maps(plan.P)
inside = m['out'] > 0
GLOW = 4.0
# Только чертёж, без картинок: PLAN=1 (цвета кусков — примерные)
if os.environ.get('PLAN'):
    tone, gold = np.array([(0.5, 0.55, 0.7), (0.3, 0.9, 1.0), (0.8, 0.5, 1.0)])[plan.LAYER], np.zeros(len(plan.P))
else:
    skin = layer('skin', 80, 62, 2.2)
    core = layer('core', 82, 66, 3.0)
    layer('horse', 88, 80, 4.0)
    layer('roots', 84, 72, 1.6)
    rid = np.load(os.path.join(RAW, 'roots-id.npy'))                                    # доля 0 — в красном, доля 1 — в зелёном: 1 у потолка, меньше к кончику
    save(Image.fromarray(u8(np.dstack([np.where(rid[..., 0] == n, 1 - 0.9 * rid[..., 1], 0) for n in (1, 2, 3)]))), 'roots-id.png', optimize=True)
    g = load('core-glow')[..., :3] + load('agate-glow')
    g = g / (1 + 0.16 * g.max(-1, keepdims=True))                                      # середину не выжигать
    print('свет изнутри 50/95/99,5 %:', np.percentile(g.max(-1)[m['out'] > 0], [50, 95, 99.5]).round(2))
    save(Image.fromarray(u8((np.clip(shrink(g, 512), 0, None) / GLOW) ** (1 / 2.2))), 'glow.webp', quality=84, method=6)

    # ---------- Куски ----------
    ident = np.where(inside, m['id'] + 1, 0)
    beyond = np.where(m['out'] < m['edge'], 0, m['near'] + 1)
    save(Image.fromarray(np.dstack([ident, beyond, np.zeros_like(ident)]).astype('uint8')), 'id.png', optimize=True)
    fiss = np.full(inside.shape, 1e9)
    lob = plan.LOBE
    crack = inside & (m['edge'] < 0.8) & (lob[m['id']] != lob[m['near']])
    fiss = distance_transform_edt(~crack) / plan.K
    field = np.stack([np.clip(m['edge'] / 24, 0, 1), np.clip(fiss / 48, 0, 1), np.clip((m['out'] + 8) / 48, 0, 1)])
    save(Image.fromarray(u8(np.concatenate([shrink(f, 512) for f in field], 1))), 'field.webp', quality=92, method=6)

    # Средний цвет куска (для искр и пыли) и сколько в нём золота
    def mean(l):
        p, li, _ = l
        c = p * (li[:4].mean(0) ** GAMMA)[..., None]
        return np.stack([c[(m['id'] == i) & inside].mean(0) for i in range(len(plan.P))])
    tone = np.where((plan.LAYER == 0)[:, None], mean(skin), mean(core))
    tone = tone / np.maximum(tone.max(-1, keepdims=True), 1e-3)
    metal = rock.skin()[2]
    gold = np.array([(metal[(m['id'] == i) & inside] > 0.4).mean() for i in range(len(plan.P))])
polys, near = plan.polygons(plan.P)
shells = [int(m['id'][int((y - plan.Y0) * plan.K), int((x - plan.X0) * plan.K)]) for x, y, *_ in rock.SHELLS]

# ---------- Хребет конька ----------
s, c, r = plan.spine(1200)
at = 8.0                                                                             # до неё — голова, она не гнётся
start = int(np.argmin(np.hypot(c[:, 0] - at, c[:, 1] + 100)))
idx = np.linspace(start, len(s) - 1, 72).astype(int)
t = np.gradient(c, axis=0); t /= np.hypot(*t.T)[:, None]
nrm = np.stack([-t[:, 1], t[:, 0]], 1)                                               # вправо от хода хребта
bone = []
for i in idx:
    w = []
    for side in (-1, 1):
        d = 0
        while d < 80:
            q = c[i] + nrm[i] * side * (d + 2)
            k = int(np.argmin(np.hypot(*(c[start:] - q).T))) + start
            if abs(s[k] - s[i]) > 24 and d > 0.75 * r[i]: break
            d += 2
        w.append(d)
    bone.append([*c[i].round(1).tolist(), *w, round(float(r[i]), 1)])

flat = lambda q: [round(float(v), 1) for p in q for v in p]
js = lambda v: json.dumps(v, separators=(',', ':'))
rows = ',\n    '.join(js([int(plan.LAYER[i]), int(plan.LOBE[i]), round(float(gold[i]), 2), [round(float(v), 2) for v in tone[i]], flat(p)]) for i, p in enumerate(polys))
with open(os.path.join(ROOT, 'js', 'geode-art.js'), 'w') as f:
    f.write(f"""'use strict';
// Чертёж глыбы для головоломки «Жеода» (geode.js). Файл собран tools/geode/pack.py — руками не править.
(function (AK) {{
  AK.GeodeArt = {{
    x: {plan.X0:g}, y: {plan.Y0:g}, side: {plan.SIDE:g}, cx: {plan.CX:g}, cy: {plan.CY:g}, rx: {plan.RX:g}, ry: {plan.RY:g}, lobes: {plan.LOBES}, // картинка на поле и сама глыба
    max: {{ skin: 2.2, core: 3, horse: 4, roots: 1.6, glow: {GLOW:g} }},          // какая яркость в картинках света — белая
    statue: {js([float(v) for v in plan.STATUE])}, horse: {js(HORSE[:2])},   // где стоит конёк и размер его картинки, px
    roots: {js([roots.X0, roots.Y0, roots.W, roots.H])},   // картинка корней на поле
    // куски: слой (0 базальт, 1 агат, 2 кристаллы), доля (−1 — середина), сколько в нём золота, цвет, углы
    cells: [
    {rows},
    ],
    near: {js([v for a in near for v in a])}, // соседи: кусок, кусок, длина общего края
    shells: {js(shells)}, // куски с аммонитами
    bone: {js(bone)}, // хребет конька от шеи к кончику хвоста: x, y от середины статуи, сколько тела слева и справа, полутолщина
  }};
}})(window.AK);
""")
print('всего', total // 1024, 'КБ; аммониты', shells, '; золото', [i for i in range(len(gold)) if gold[i] > 0.02])
