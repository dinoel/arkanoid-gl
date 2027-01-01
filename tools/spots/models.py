import math, random
from math import pi, cos, sin, tau, radians
from mathutils import Matrix, Vector
from kit import *

PIV = -1.78  # шарнир у стены


def base(root, mat, dark, boltm, wall=-2.42, r=0.5, cable=None):
    # фланец на стене, стойка, шарнир; возвращает «тело» — пустышку, внутри которой строится прожектор вокруг нуля
    head = empty('head', (PIV, 0, 0), root)
    body = empty('body', (-PIV, 0, 0), head)
    lathe(
        'gland',
        [(wall, 0), (wall, 0.2), (wall + 0.05, 0.2), (wall + 0.08, 0.13), (wall + 0.2, 0.11), (wall + 0.22, 0.08), (wall + 0.22, 0)],
        dark,
        root,
    ).location = (0, 0.05, -1.05)
    for q in (-0.15, 0.15):
        bolt(root, (wall + 0.05, 0.05 + q, -1.05), boltm, 0.03, 0.03)
    lathe(
        'flange',
        [
            (wall, 0),
            (wall, r),
            (wall + 0.07, r),
            (wall + 0.10, r * 0.93),
            (wall + 0.12, r * 0.5),
            (wall + 0.2, r * 0.36),
            (wall + 0.34, r * 0.32),
            (wall + 0.34, 0),
        ],
        mat,
        root,
        bevel=0.012,
    )
    for p, a in around(6, r * 0.76, wall + 0.09, 0.2):
        bolt(root, p, boltm, 0.052, 0.05, turn=a * 1.7)
    box('fork1', (0.42, 0.09, 0.3), mat, root, (PIV - 0.2, 0.17, 0), bevel=0.03)
    box('fork2', (0.42, 0.09, 0.3), mat, root, (PIV - 0.2, -0.17, 0), bevel=0.03)
    cyl('eye1', 0.19, 0.09, mat, root, (PIV, 0.17, 0), 'Y')
    cyl('eye2', 0.19, 0.09, mat, root, (PIV, -0.17, 0), 'Y')
    cyl('eye', 0.185, 0.22, dark, head, (0, 0, 0), 'Y')
    cyl('pin', 0.06, 0.56, dark, root, (PIV, 0, 0), 'Y')
    knob('hand', 0.17, 0.15, dark, root, (PIV, -0.31, 0), '-Y')
    return head, body


def yoke(body, mat, boltm, knobm, R=1.0, x0=-1.5, x1=-0.3, gap=0.17, w=0.34, th=0.075, rad=0.5):
    z = R + gap + th
    path = [(x0, 0)] + [(x0, v) for v in (0.2, 0.45)] + arc(x0 + rad, z - rad, rad, pi, pi / 2, 14) + [(x1 - 0.25, z), (x1, z), (x1 + 0.16, z)]
    for s in (1, -1):
        sweep('yoke', [(x, s * q) for x, q in path], lambda t: w * (1 - 0.18 * math.sin(pi * min(1, t * 1.4))), th, mat, body, bevel=0.018)
        cyl('trunnion', 0.13, gap + 0.1, boltm, body, (x1, 0, s * (R + gap / 2)), 'Z')
        cyl('wash', 0.2, 0.03, boltm, body, (x1, 0, s * (z + th / 2 + 0.015)), 'Z')
        knob('knob', 0.19, 0.17, knobm, body, (x1, 0, s * (z + th / 2 + 0.11)), 'Z' if s > 0 else '-Z')
    box('stem', (0.32, 0.2, 0.26), mat, body, (x0 - 0.13, 0, 0), bevel=0.04)
    for s in (1, -1):
        bolt(body, (x0 + 0.04, 0, s * 0.24), boltm, 0.06, 0.05)


def reflector(body, mat, x0=-0.75, x1=0.2, r=0.9, bulb_r=0.17, power=70, bulbx=None):
    f = (x1 - x0) / r**2
    lathe('reflector', [(x0 + f * (r * t) ** 2, r * t) for t in [i / 40 for i in range(41)]], mat, body, bevel=0, sharp=70)
    b = lamp_mat('bulb', power)
    bx = bulbx if bulbx is not None else x0 + 1 / (4 * f) * 0.85
    lathe(
        'bulb',
        [(bx - bulb_r, 0)] + [(bx - bulb_r * cos(pi * i / 14), bulb_r * sin(pi * i / 14)) for i in range(1, 14)] + [(bx + bulb_r, 0)],
        b,
        body,
        bevel=0,
        sharp=80,
        seg=48,
    )
    return bx


# ---------- 1. Латунный корабельный ----------
def brass(root):
    br = metal('brass', (0.80, 0.55, 0.25), (0.07, 0.04, 0.018), patina=(0.12, 0.33, 0.27), rough=(0.15, 0.4), pat_amt=0.62)
    bz = metal('bronze', (0.44, 0.27, 0.14), (0.05, 0.028, 0.014), patina=(0.10, 0.27, 0.22), rough=(0.24, 0.5), pat_amt=0.6)
    st = metal('steel', (0.62, 0.6, 0.57), (0.05, 0.045, 0.04), rough=(0.2, 0.45))
    head, b = base(root, bz, st, br)
    yoke(b, bz, st, br, R=1.02)
    # корпус: чаша, пояски, горловина
    prof = (
        [(-1.16, 0), (-1.16, 0.2), (-1.13, 0.25)]
        + [(-1.1 + 0.95 * (1 - cos(t)), 0.28 + 0.7 * sin(t)) for t in [pi / 2 * i / 24 for i in range(25)]]
        + [(0.2, 0.99), (0.24, 0.99), (0.24, 0.9), (-0.1, 0.9)]
    )
    lathe('bowl', prof, br, b, sharp=30)
    for x, r in ((-0.62, 0.905), (-0.12, 0.985), (0.06, 0.995)):
        ring('band', x, r, 0.035, 0.028, br, b)
    lathe(
        'rim',
        [(0.2, 0.9), (0.2, 1.06), (0.24, 1.1), (0.40, 1.1), (0.46, 1.06), (0.47, 0.98), (0.43, 0.92), (0.36, 0.89), (0.3, 0.88)],
        br,
        b,
        closed=True,
        bevel=0.012,
        sharp=28,
    )
    ring('bead', 0.32, 1.105, 0.022, 0.022, br, b)
    for p, a in around(12, 1.015, 0.462, 0.13):
        bolt(b, p, bz, 0.036, 0.03, turn=a)
    # защёлки на ободе
    for a in (radians(200), radians(320), radians(80)):
        m = radial(a)
        o = box('latch', (0.1, 0.34, 0.13), bz, b, bevel=0.025)
        o.matrix_local = Matrix.Translation((0.2, 1.09 * cos(a), 1.09 * sin(a))) @ m
        k = knob('wing', 0.085, 0.09, br, b, (0, 0, 0), 'X', teeth=12)
        k.matrix_local = Matrix.Translation((0.14, 1.2 * cos(a), 1.2 * sin(a))) @ m
    # колпак вентиляции сверху
    c = empty('cowl', (-0.42, 0, 0.93), b)
    c.rotation_euler = (0, -pi / 2, 0)
    lathe('neck', [(-0.1, 0.2), (0.1, 0.17), (0.16, 0.17), (0.16, 0)], br, c)
    lathe('hat', [(0.16, 0), (0.15, 0.27), (0.17, 0.3), (0.21, 0.28), (0.29, 0.17), (0.33, 0.06), (0.33, 0)], br, c)
    # задняя крышка
    lathe('back', [(-1.3, 0), (-1.3, 0.12), (-1.27, 0.16), (-1.16, 0.2), (-1.12, 0.3), (-1.09, 0.3)], bz, b)
    reflector(b, mirror(col=(0.97, 0.93, 0.84)), x0=-0.78, x1=0.22, r=0.9, power=140)
    # стекло и решётка
    gl = glass('glass', (0.99, 1, 0.98), 0.0, bump=(2.5, 2, 0.05), dust=0.05)
    R = 2.6
    lathe(
        'lens',
        [(0.43 - (R - math.sqrt(R * R - r * r)) * 0.9, r) for r in [0.89 * i / 24 for i in range(25)]][::1]
        + [(0.30 - (R - math.sqrt(R * R - r * r)) * 0.9, r) for r in [0.89 * i / 24 for i in range(24, -1, -1)]],
        gl,
        b,
        bevel=0,
        sharp=60,
    )
    dome = lambda r: 0.44 + 0.30 * math.sqrt(max(0, 1 - (r / 1.02) ** 2))
    for r in (0.34, 0.7):
        ring('cage', dome(r), r, 0.024, 0.024, br, b)
    for i in range(6):
        a = pi * i / 6 + 0.26
        if i % 2 == 0:
            tube('bar', [(dome(abs(r)), r * cos(a), r * sin(a)) for r in [1.0 * k / 8 for k in range(-8, 9)]], 0.024, br, b)
        else:
            for s in (1, -1):
                tube('bar', [(dome(r), s * r * cos(a), s * r * sin(a)) for r in [0.34 + 0.66 * k / 5 for k in range(6)]], 0.022, br, b)


# ---------- 2. Военный сигнальный: барабан и жалюзи ----------
def signal(root):
    pt = paint('navy', (0.15, 0.185, 0.19), chips=0.62, rough=0.4, coat=0.15)
    dk = paint('dark', (0.05, 0.055, 0.06), chips=0.45, rough=0.45, coat=0.1)
    st = metal('steel', (0.55, 0.54, 0.52), (0.06, 0.035, 0.02), rough=(0.25, 0.5))
    bl = metal('blade', (0.09, 0.095, 0.1), (0.02, 0.015, 0.012), rough=(0.35, 0.55), wear=3)
    red = paint('red', (0.42, 0.045, 0.025), chips=0.4)
    head, b = base(root, pt, st, st)
    yoke(b, pt, st, dk, R=1.03, x1=-0.35)
    lathe('drum', [(-1.2, 0), (-1.2, 0.5), (-1.17, 0.56), (-1.02, 0.94), (-0.96, 0.99), (0.16, 0.99), (0.16, 0.9), (0.0, 0.9)], pt, b, sharp=22)
    for x in (-0.86, -0.02):
        lathe('hoop', [(x - 0.05, 0.985), (x - 0.05, 1.025), (x + 0.05, 1.025), (x + 0.05, 0.985)], pt, b, closed=True)
    # обод со стяжками
    lathe(
        'rim',
        [(0.12, 0.9), (0.12, 1.12), (0.2, 1.12), (0.2, 1.06), (0.62, 1.06), (0.66, 1.03), (0.66, 0.97), (0.6, 0.95), (0.2, 0.95), (0.2, 0.9)],
        pt,
        b,
        closed=True,
        sharp=25,
    )
    for p, a in around(10, 1.0, 0, 0.31):
        m = radial(a)
        o = box('clip', (0.09, 0.3, 0.13), st, b, bevel=0.02)
        o.matrix_local = Matrix.Translation((0.08, 1.075 * cos(a), 1.075 * sin(a))) @ m
        h = bolt(b, (0, 0, 0), st, 0.05, 0.06)
    for p, a in around(10, 1.0, 0, 0.31):
        bolt(b, (0.21, 1.085 * cos(a), 1.085 * sin(a)), st, 0.034, 0.03, turn=a)
    # жалюзи
    n = 7
    for i in range(n):
        z = -0.78 + 1.56 * i / (n - 1)
        half = math.sqrt(max(0.02, 0.93**2 - z * z))
        o = box('blade', (0.24, 2 * half, 0.022), bl, b, (0.52, 0, z), (0, radians(12), 0), bevel=0.008)
        cyl('axle', 0.02, 2 * half + 0.03, st, b, (0.52, 0, z), 'Y')
    tube('link', [(0.645, -0.34, -0.72), (0.645, -0.34, 0.76)], 0.018, st, b, smooth=False)
    # рычаг жалюзи и ручки
    cyl('lev0', 0.09, 0.08, st, b, (0.42, -1.08, 0.1), 'Y')
    tube('lev', [(0.42, -1.13, 0.1), (0.3, -1.17, -0.12), (0.1, -1.2, -0.42)], 0.03, st, b)
    o = lathe('grip', [(-0.14, 0), (-0.14, 0.05), (-0.05, 0.065), (0.08, 0.055), (0.14, 0.04), (0.14, 0)], red, b)
    o.matrix_local = Matrix.Translation((0.04, -1.21, -0.5)) @ Matrix.Rotation(radians(127), 4, 'Y')
    tube('handle', [(-1.17, -0.36, 0.3), (-1.4, -0.36, 0.26), (-1.4, 0.36, 0.26), (-1.17, 0.36, 0.3)], 0.035, st, b)
    # труба вентиляции
    c = empty('cowl', (-0.55, 0, 0.96), b)
    c.rotation_euler = (0, -pi / 2, 0)
    lathe('neck', [(-0.1, 0.27), (0.12, 0.27), (0.12, 0)], pt, c)
    for i in range(3):
        lathe('fin', [(0.05 + i * 0.075, 0), (0.05 + i * 0.075, 0.33), (0.085 + i * 0.075, 0.33), (0.085 + i * 0.075, 0)], pt, c)
    lathe('hat', [(0.26, 0), (0.25, 0.36), (0.28, 0.37), (0.36, 0.2), (0.38, 0)], pt, c)
    random.seed(4)
    for i in range(16):
        a = tau * i / 16
        for x in (-0.86, -0.02):
            bolt(b, (x, 1.02 * cos(a), 1.02 * sin(a)), st, 0.022, 0.018, axis=radial(a))
    pl = metal('plate', (0.75, 0.55, 0.28), (0.06, 0.04, 0.02), rough=(0.25, 0.45))
    ink = paint('ink', (0.012, 0.014, 0.016), chips=0.05)
    box('plate', (0.56, 0.03, 0.3), pl, b, (-0.45, -0.99, 0.02), bevel=0.012)
    text('No 7', 0.15, 0.006, ink, b, Matrix.Translation((-0.45, -1.008, 0.075)) @ FACE)
    text('24 V  500 W', 0.07, 0.004, ink, b, Matrix.Translation((-0.45, -1.008, -0.065)) @ FACE)
    for q in (-1, 1):
        bolt(b, (-0.45 + q * 0.23, -1.005, 0.02), st, 0.016, 0.012, axis='-Y')
    reflector(b, mirror(rough=0.04), x0=-0.85, x1=0.15, r=0.9, bulb_r=0.15, power=160)
    gl = glass('glass', (0.97, 1, 1), 0.0, bump=(2, 2, 0.04), dust=0.04)
    lathe('lens', [(0.24, 0), (0.24, 0.93), (0.18, 0.93), (0.18, 0)], gl, b, bevel=0)


# ---------- 3. Глубоководный ----------
def deep(root):
    ti = metal('titan', (0.36, 0.37, 0.39), (0.03, 0.03, 0.035), rough=(0.28, 0.48), brushed=(90, 6, 6))
    an = metal('anod', (0.075, 0.08, 0.095), (0.004, 0.004, 0.005), rough=(0.3, 0.5), brushed=(90, 6, 6), wear=3)
    ye = paint('yellow', (0.86, 0.42, 0.015), chips=0.42, rough=0.34, coat=0.4, dirt=(0.05, 0.04, 0.02))
    st = metal('inox', (0.68, 0.67, 0.65), (0.06, 0.055, 0.05), rough=(0.16, 0.34))
    rb = rubber()
    head, b = base(root, an, st, st)
    yoke(b, ye, st, an, R=0.98, x1=-0.12, w=0.4, th=0.1)
    # корпус с рёбрами охлаждения
    lathe('core', [(-1.2, 0), (-1.2, 0.52), (-1.14, 0.6), (-1.0, 0.64), (0.1, 0.72), (0.1, 0)], an, b)
    for i in range(8):
        x = -0.98 + i * 0.118
        r = 0.84 + 0.1 * min(1, i / 4)
        lathe(
            'fin', [(x, 0.6), (x, r - 0.02), (x + 0.012, r), (x + 0.036, r), (x + 0.048, r - 0.02), (x + 0.048, 0.6)], an, b, closed=True, bevel=0.006
        )
    lathe('neck', [(-0.06, 0.6), (-0.06, 0.95), (-0.02, 0.98), (0.22, 0.98), (0.22, 0.6)], ti, b, closed=True)
    # толстый обод на винтах
    lathe(
        'bezel',
        [(0.2, 0.86), (0.2, 1.06), (0.23, 1.1), (0.42, 1.1), (0.5, 1.03), (0.5, 0.93), (0.44, 0.86)],
        ti,
        b,
        closed=True,
        bevel=0.016,
        sharp=25,
    )
    for p, a in around(8, 0.98, 0.5, 0.2):
        lathe(
            'cap', [(0, 0), (0, 0.062), (0.04, 0.062), (0.05, 0.052), (0.05, 0.034), (0.018, 0.034), (0.018, 0)], st, b, seg=32, bevel=0.004, sharp=25
        ).location = p
    ring('oring', 0.215, 1.055, 0.02, 0.03, rb, b)
    # бампер
    for s in (-1, 1):
        box('stop', (0.2, 0.3, 0.09), ye, b, (0.3, 0, s * 1.14), bevel=0.03)
    text(
        '6000 m',
        0.17,
        0.004,
        paint('ink', (0.01, 0.01, 0.012), chips=0.25),
        b,
        Matrix.Translation((-1.585, 0, 0.0)) @ Matrix.Rotation(-pi / 2, 4, 'Z') @ FACE,
    )
    # семь линз в чёрной чаше
    lathe(
        'dish',
        [(0.12, 0), (0.12, 0.8), (0.2, 0.87), (0.24, 0.87)],
        metal('black', (0.02, 0.02, 0.022), (0.005, 0.005, 0.005), rough=(0.35, 0.55)),
        b,
        bevel=0,
    )
    chrome = mirror('chrome', (0.93, 0.95, 0.97), 0.06)
    led = lamp_mat('led', 260, off=(0.9, 0.72, 0.12))
    lg = glass('lensg', (1, 1, 1), 0.0, 1.49, dust=0)
    for p, a in [((0, 0, 0), 0)] + around(6, 0.55, 0, pi / 6):
        c = empty('cell', (0.13, p[1], p[2]), b)
        lathe(
            'cup',
            [(0.01 + 0.16 * t * t, 0.255 * t) for t in [i / 16 for i in range(17)]] + [(0.17, 0.27), (0.13, 0.275), (0.0, 0.275)],
            chrome,
            c,
            seg=64,
            bevel=0,
            sharp=40,
        )
        lathe('die', [(0.012, 0), (0.02, 0.085), (0.032, 0.08), (0.036, 0)], led, c, seg=40, bevel=0)
        lathe(
            'bead',
            [(0.05, 0), (0.05, 0.225), (0.10, 0.235)] + [(0.10 + 0.13 * cos(t), 0.235 * sin(t)) for t in [pi / 2 * (1 - i / 14) for i in range(15)]],
            lg,
            c,
            seg=64,
            bevel=0,
            sharp=50,
        )
    gl = glass('port', (0.93, 1, 0.99), 0.0, 1.5, dust=0.03)
    lathe('port', [(0.47, 0), (0.47, 0.88), (0.38, 0.88), (0.38, 0)], gl, b, bevel=0.01)
    # разъём
    lathe('plug', [(-1.52, 0), (-1.52, 0.1), (-1.36, 0.13), (-1.36, 0.17), (-1.2, 0.17), (-1.2, 0)], rb, b).location = (0, -0.3, -0.26)
    knob('nut', 0.2, 0.12, st, b, (-1.26, -0.3, -0.26), 'X')


# ---------- 4. Маячный с линзой Френеля ----------
def beacon(root):
    cu = metal('copper', (0.72, 0.36, 0.2), (0.06, 0.03, 0.02), patina=(0.17, 0.47, 0.38), rough=(0.2, 0.46), pat_amt=1.05)
    br = metal('brass', (0.88, 0.62, 0.25), (0.10, 0.055, 0.02), patina=(0.13, 0.36, 0.29), rough=(0.1, 0.28), pat_amt=0.2)
    ir = paint('iron', (0.045, 0.06, 0.06), chips=0.45, rough=0.4, coat=0.2)
    head, b = base(root, ir, br, br)
    yoke(b, ir, br, br, R=1.02)
    prof = (
        [(-1.22, 0), (-1.22, 0.1)]
        + [(-1.2 + 0.85 * (1 - cos(t)), 0.12 + 0.86 * sin(t)) for t in [pi / 2 * i / 26 for i in range(27)]]
        + [(0.12, 0.98), (0.12, 0.9), (-0.2, 0.9)]
    )
    lathe('dome', prof, cu, b, sharp=30)
    for i in range(12):  # рёбра-фальцы на медном куполе
        a = tau * i / 12
        pts = [(-1.2 + 0.85 * (1 - cos(t)), 0.125 + 0.862 * sin(t)) for t in [pi / 2 * k / 12 for k in range(1, 13)]] + [(0.08, 0.985)]
        tube('seam', [(x, r * cos(a), r * sin(a)) for x, r in pts], 0.02, cu, b, res=4)
    lathe('final', [(-1.46, 0), (-1.44, 0.05), (-1.38, 0.075), (-1.32, 0.05), (-1.29, 0.05), (-1.27, 0.12), (-1.2, 0.14), (-1.17, 0.2)], br, b)
    lathe(
        'rim',
        [(0.05, 0.92), (0.05, 1.07), (0.1, 1.1), (0.2, 1.1), (0.24, 1.06), (0.36, 1.06), (0.4, 1.02), (0.4, 0.96), (0.3, 0.93)],
        br,
        b,
        closed=True,
        sharp=25,
    )
    for p, a in around(16, 1.03, 0.36, 0.1):
        bolt(b, p, br, 0.03, 0.025, turn=a)
    # линза: выпуклый «бычий глаз» и ступени колец
    gl = glass('fresnel', (0.93, 1.0, 0.97), 0.0, 1.52, dust=0.02)
    R = 1.05
    pr = []
    edges = [0, 0.34, 0.47, 0.58, 0.68, 0.77, 0.85, 0.93]
    sag = lambda r: R - math.sqrt(R * R - min(r, R * 0.985) ** 2)
    for k, (r0, r1) in enumerate(zip(edges, edges[1:])):
        top = 0.62 - 0.035 * k
        q = [(top - (sag(r) - sag(r0)) * (1.0 if k == 0 else 0.92), max(r, 0)) for r in [r0 + (r1 - r0) * i / 10 for i in range(11)]]
        pr += q
    lathe('fresnel', pr + [(0.2, 0.93), (0.2, 0)], gl, b, bevel=0, sharp=20, seg=180)
    for k in range(4):  # латунные стойки линзы
        a = pi / 4 + k * pi / 2
        o = box('claw', (0.16, 0.09, 0.1), br, b, bevel=0.02)
        o.matrix_local = Matrix.Translation((0.4, 0.98 * cos(a), 0.98 * sin(a))) @ radial(a)
    reflector(b, mirror(col=(0.98, 0.92, 0.8), rough=0.06), x0=-0.8, x1=0.05, r=0.9, bulb_r=0.16, power=150, bulbx=-0.42)
    c = empty('cowl', (-0.4, 0, 0.92), b)
    c.rotation_euler = (0, -pi / 2, 0)
    lathe('neck', [(-0.05, 0.16), (0.12, 0.14), (0.12, 0)], cu, c)
    lathe(
        'ball', [(0.1, 0.2), (0.14, 0.22)] + [(0.2 + 0.12 * sin(t), 0.22 * cos(t)) for t in [pi / 2 * i / 10 for i in range(10)]] + [(0.32, 0)], cu, c
    )
    lathe('tip', [(0.3, 0.05), (0.36, 0.06), (0.4, 0.04), (0.42, 0)], br, c)


# ---------- 5. Сценический со шторками ----------
def stage(root):
    bk = paint('black', (0.018, 0.019, 0.021), bare=(0.6, 0.58, 0.55), rust=(0.05, 0.03, 0.02), chips=0.5, rough=0.42, coat=0.12, orange=0.12)
    st = metal('steel', (0.66, 0.65, 0.63), (0.05, 0.045, 0.04), rough=(0.2, 0.4))
    head, b = base(root, bk, st, st)
    yoke(b, bk, st, bk, R=0.98)
    lathe(
        'can',
        [(-1.2, 0), (-1.2, 0.6), (-1.15, 0.7), (-1.0, 0.76), (-0.62, 0.78), (-0.5, 0.94), (0.2, 0.94), (0.2, 0.86), (0.0, 0.86)],
        bk,
        b,
        sharp=24,
    )
    for i in range(5):
        lathe('rib', [(-0.42 + i * 0.13, 0.93), (-0.42 + i * 0.13, 0.985), (-0.375 + i * 0.13, 0.985), (-0.375 + i * 0.13, 0.93)], bk, b, closed=True)
    for i in range(20):  # щели охлаждения на «горбе»
        a = tau * i / 20
        o = box('vent', (0.24, 0.02, 0.09), bk, b, bevel=0.01)
        o.matrix_local = (
            Matrix.Translation((-0.82, 0.785 * cos(a), 0.785 * sin(a))) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Rotation(radians(35), 4, 'X')
        )
    # рамка для светофильтра и шторки
    s = 1.0
    for z in (-s, s):
        box('frame', (0.13, 2 * s + 0.12, 0.1), bk, b, (0.3, 0, z), bevel=0.02)
    for y in (-s, s):
        box('frame', (0.13, 0.1, 2 * s + 0.12), bk, b, (0.3, y, 0), bevel=0.02)
    lathe('front', [(0.16, 0.84), (0.16, 1.0), (0.3, 1.0), (0.3, 0.84)], bk, b, closed=True)
    for z in (-1, 1):
        for y in (-1, 1):
            o = box('corner', (0.05, 0.5, 0.5), bk, b, (0.26, y * 0.84, z * 0.84), (0, 0, 0), bevel=0.01)

    def flap(ax, sg, ang, wide, tall):
        bm = bmesh.new()
        t = 0.022
        pts = [(-wide, 0), (wide, 0), (wide * 0.74, tall), (-wide * 0.74, tall)]
        lo = [bm.verts.new((v, u, -t / 2)) for u, v in pts]
        hi = [bm.verts.new((v, u, t / 2)) for u, v in pts]
        bm.faces.new(lo)
        bm.faces.new(hi)
        for i in range(4):
            bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
        o = obj('flap', bm, bk, b, bevel=0.007, seg=2)
        # лист лежит в плоскости (X вперёд, Y поперёк); поворачиваем к своей стороне и раскрываем
        turn = (
            Matrix.Rotation({'Z': pi / 2 if sg < 0 else -pi / 2, 'Y': 0 if sg > 0 else pi}[ax] if ax == 'Y' else (0 if sg > 0 else pi), 4, 'X')
            if ax == 'Z'
            else Matrix.Rotation(-pi / 2 if sg > 0 else pi / 2, 4, 'X')
        )
        o.matrix_local = Matrix.Translation((0.38, 0, 0)) @ turn @ Matrix.Translation((0, 0, s + 0.02)) @ Matrix.Rotation(-ang, 4, 'Y')
        for q in (-0.55, 0.55):
            h = cyl('hinge', 0.045, 0.3, st, b, (0, 0, 0), 'X')
            h.matrix_local = Matrix.Translation((0.38, 0, 0)) @ turn @ Matrix.Translation((0, q * wide, s + 0.02)) @ Matrix.Rotation(pi / 2, 4, 'Z')

    flap('Z', 1, radians(34), 0.96, 0.78)
    flap('Z', -1, radians(30), 0.96, 0.78)
    flap('Y', 1, radians(38), 0.8, 0.6)
    flap('Y', -1, radians(52), 0.8, 0.6)
    reflector(b, mirror(rough=0.12), x0=-0.8, x1=0.0, r=0.85, bulb_r=0.17, power=130, bulbx=-0.35)
    gl = glass('fresnel', (0.98, 1, 0.98), 0.05, 1.5, bump=(38, 1, 0.12), dust=0.03)
    R = 1.1
    pr = []
    edges = [0, 0.24] + [0.24 + 0.062 * i for i in range(1, 11)]
    sag = lambda r: R - math.sqrt(R * R - r * r)
    for k, (r0, r1) in enumerate(zip(edges, edges[1:])):
        pr += [(0.3 - 0.004 * k - (sag(r) - sag(r0)), r) for r in [r0 + (r1 - r0) * i / 6 for i in range(7)]]
    lathe('lens', pr + [(0.14, edges[-1]), (0.14, 0)], gl, b, bevel=0, sharp=20, seg=160)


ALL = dict(brass=brass, signal=signal, deep=deep, beacon=beacon, stage=stage)
