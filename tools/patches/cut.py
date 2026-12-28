# Нашивка, вырезанная по рисунку: контур = рисунок + поле, впадины сглажены. Пустое место = намётка по тому же контуру.
import sys, math, numpy as np, contourpy, stitch
from stitch import *
from scipy.ndimage import label, distance_transform_edt as edt, gaussian_filter as gf, binary_fill_holes
import art1, art2
G = 13.0                                    # поле вокруг рисунка: кант 9.5 + просвет
OPT = {}                                    # n: dict(close=…, small=…, skip=[номера фигур], add=[(x,y,r)…])
real_put = Patch.put
DROP = (); WHOLE = False
def small_put(s, sl, a, col, h, tx, ty, gl, lift, clip=True):
    s.no = getattr(s, 'no', -1) + 1
    if s.no in DROP: return
    # мелочь (звёзды, пузыри, капли), которая попала бы под кант, не шьём вовсе
    m = a > .5; area = m.sum() / P / P
    if clip and 0 < area < 130 and not WHOLE and (s.sil[sl][m] < 11.5).any(): s.lost = getattr(s, 'lost', 0) + 1; return
    real_put(s, sl, a, col, h, tx, ty, gl, lift, clip)
def silhouette(n):
    o = OPT.get(n, {}); masks = []
    def rec(s, sl, a, col, h, tx, ty, gl, lift, clip=True):
        if clip: a = a * np.clip((s.sil[sl] - 5) * P, 0, 1)
        m = a > .5; i = len(masks); area = m.sum() / P / P; full = np.zeros((N, N), bool); full[sl] = m; masks.append((i, area, full))
    Patch.put = rec; q = art1.ALL[n](); Patch.put = small_put; base = q.sil > -4
    used = np.zeros((N, N), bool)
    for i, area, m in masks:
        if i not in o.get('skip', ()) and i not in o.get('drop', ()): used |= m
    lab, k = label(edt(~used) < 1.6 * P); keep = np.zeros_like(used)
    for j in range(1, k + 1):
        q = (lab == j) & used
        if q.sum() / P / P >= o.get('small', 150): keep |= q
    for x, y, r in o.get('add', ()): keep |= (X - x) ** 2 + (Y - y) ** 2 < r * r
    c = o.get('close', 15); w = int((c + G + 4) * P); m = edt(~np.pad(keep, w)) / P < G + c
    m = binary_fill_holes(m); m = (edt(m) / P > c)[w:-w, w:-w] & base
    f = gf(m.astype(np.float32), 3.2 * P); m = f > .5; lab, k = label(m); big = np.argmax(np.bincount(lab.ravel())[1:]) + 1; f = np.where(lab == big, f, 0)
    ls = contourpy.contour_generator(z=np.pad(f, 1)).lines(.5); c = max(ls, key=len) - 1; c = (c + .5) / P
    l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(c, axis=0).T))]); t = np.linspace(0, l[-1], 700, endpoint=False)
    return np.stack([np.interp(t, l, c[:, 0]), np.interp(t, l, c[:, 1])], 1)
def make(n, size):
    global DROP, WHOLE
    WHOLE = OPT.get(n, {}).get('whole', False)
    DROP = OPT.get(n, {}).get('drop', ())
    c = silhouette(n); lo, hi = c.min(0), c.max(0); w = (hi - lo); mid = (lo + hi) / 2; old = Patch.__init__
    def init(s, shape='round', bg='#12304f', edge='#e9b23a', seed=1):
        stitch.SHAPES['_'] = lambda: c; old(s, '_', bg, edge, seed)
    Patch.__init__ = init; Patch.put = small_put
    try: p = art1.ALL[n](); im = p.render(N, bare=False)
    finally: Patch.__init__ = old
    # намётка по тому же контуру
    Patch.put = real_put; stitch.SHAPES['_'] = lambda: c; q = Patch('_', '#13294b', '#13294b', seed=5); d = np.concatenate([c, c[:1]]); g = np.gradient(d, axis=0); g /= np.hypot(g[:, 0], g[:, 1])[:, None] + 1e-9
    d = d + np.stack([-g[:, 1], g[:, 0]], 1) * (4.5 if np.sum(d[:-1, 0] * d[1:, 1] - d[1:, 0] * d[:-1, 1]) > 0 else -4.5)
    l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(d, axis=0).T))]); k = round(l[-1] / 15)
    for i in range(k): t = np.linspace(i, i + .58, 6) * l[-1] / k; q.S(np.stack([np.interp(t, l, d[:, 0]), np.interp(t, l, d[:, 1])], 1), 3.6, '#a9bdd6', clip=False, slant=1)
    sil = q.sil.copy(); e = q.render(N, bare=True)
    s = min(190 / max(w), 1.32, math.sqrt(27500 / max((sil > 0).sum() / P / P, 1)) if max(w) < 190 else 9); s = min(s, 192 / max(w)); r = 100 / s
    box = tuple(float(v) * P for v in (mid[0] - r, mid[1] - r, mid[0] + r, mid[1] + r))
    def crop(im):
        a = np.asarray(im).astype(np.float32); a = a.copy(); a[..., :3] *= a[..., 3:] / 255; k = int(round(2 * r * P)); o = np.zeros((k, k, 4), np.float32); x0, y0 = int(round(box[0])), int(round(box[1]))
        sx, sy = max(0, x0), max(0, y0); ex, ey = min(N, x0 + k), min(N, y0 + k); o[sy - y0:ey - y0, sx - x0:ex - x0] = a[sy:ey, sx:ex]
        o = np.dstack([np.asarray(Image.fromarray(o[..., j]).resize((size, size), Image.LANCZOS)) for j in range(4)]); al = np.maximum(o[..., 3:], 1); o[..., :3] = o[..., :3] * 255 / al
        return Image.fromarray(np.clip(o, 0, 255).astype(np.uint8), 'RGBA')
    im = crop(im); im.save(f'cut/{n:02d}.png'); crop(e).save(f'cut/t{n:02d}.png')
    m = np.clip(sil, 0, 1) * 255; crop(Image.fromarray(np.dstack([np.zeros((N, N, 3)), m]).astype(np.uint8), 'RGBA')).save(f'cut/m{n:02d}.png')
    return getattr(p, 'lost', 0), round(s, 2)
try: from cutopt import OPT
except ImportError: pass
def index(n):
    L = []
    def rec(s, sl, a, col, *r, **k): m = a > .5; L.append((len(L), round(m.sum() / P / P), round((sl[1].start + sl[1].stop) / 2 / P), round((sl[0].start + sl[0].stop) / 2 / P)))
    Patch.put = rec; art1.ALL[n](); return L
if __name__ == '__main__' and sys.argv[1] == 'i':
    for n in map(int, sys.argv[2:]): print(n, index(n))
elif __name__ == '__main__':
    for n in map(int, sys.argv[2:]): print(n, make(n, int(sys.argv[1])), flush=True)
