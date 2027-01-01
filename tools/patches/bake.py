"""Нашивки для js/badges-ui.js: сорок вышитых картинок, пустые места под них и ткань страницы — папка art/patch.

    pip install numpy scipy pillow contourpy
    cd tools/patches && python3 bake.py <папка для черновиков> [номера]

NN.webp — нашивка, NNo.webp — её место: ткань потемнее и намётка по тому же контуру, cloth.webp — джинса.
Нашивка считается несколько секунд; посчитанное остаётся в папке черновиков, и заново собираются только картинки.

Как это сделано. Рисунок — из простых фигур: art1.py и art2.py, по функции на нашивку, координаты 0…200. stitch.py
застилает каждую фигуру нитками: у гладких кривых стежок идёт поперёк, у крупных пятен — рядами; у нитки есть высота,
скрутка и блик, а свет, как и в игре, сверху слева. cut.py вырезает нашивку по самому рисунку: силуэт, поле вокруг него,
сглаженные впадины и обмётка по краю — поэтому у каждой свой контур. cutopt.py — поправки к силуэту.
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as gf

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'art', 'patch')
SIZE, DRAFT, Q = 256, 512, 72


def small(path):  # уменьшить: цвет помножен на прозрачность, иначе край темнеет
    a = np.asarray(Image.open(path).convert('RGBA')).astype(np.float32).copy()
    a[..., :3] *= a[..., 3:] / 255
    return np.dstack([np.asarray(Image.fromarray(a[..., j]).resize((SIZE, SIZE), Image.LANCZOS)) for j in range(4)])


def save(a, name, q, alpha):
    a[..., :3] *= 255 / np.maximum(a[..., 3:], 1e-3)
    Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, name), quality=q, method=6, alpha_quality=alpha)


def cloth(n=768):  # саржа: косые рубчики, у каждой нитки свой оттенок; по краям сходится сама с собой
    y, x = np.mgrid[0:n, 0:n]
    r = np.random.default_rng(4)
    q = (x + y) / 8.
    f = q - np.floor(q) - .5
    w = (x - y) / 6. + np.floor(q) * .5
    h = np.sqrt(np.clip(1 - (2 * f) ** 2, 0, 1)) + .3 * np.cos(2 * np.pi * (w - np.floor(w) - .5))
    gy, gx = np.gradient(h)
    row = r.random(400)[(np.floor(q) % (n / 4)).astype(int) % 192]
    noise = lambda s: (lambda v: (v - v.mean()) / v.std())(gf(r.random((n, n)), s, mode='wrap'))
    v = (1 - .55 * (gx + gy)) * (.9 + .14 * row) + .045 * noise(1.2) + .03 * noise(60)
    return Image.fromarray(np.clip(v[..., None] * np.array([30, 44, 74]), 0, 255).astype(np.uint8))


if __name__ == '__main__':
    drafts = os.path.abspath(sys.argv[1])
    os.makedirs(os.path.join(drafts, 'cut'), exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    os.chdir(drafts)
    for n in map(int, sys.argv[2:]) if len(sys.argv) > 2 else range(1, 41):
        if not os.path.exists(f'cut/m{n:02d}.png'):
            import cut
            cut.make(n, DRAFT)
        save(small(f'cut/{n:02d}.png'), f'{n:02d}.webp', Q, 90)
        d, m = small(f'cut/t{n:02d}.png'), small(f'cut/m{n:02d}.png') * .34
        m[..., :3] = 0
        save(d + m * (1 - d[..., 3:] / 255), f'{n:02d}o.webp', 70, 70)
    cloth().save(os.path.join(OUT, 'cloth.webp'), quality=70, method=6)
