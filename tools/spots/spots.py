"""Прожекторы вокруг поля (js/lamps.js): строит их в объёме, считает свет и складывает кадры поворота в art/spot-*.webp.

    python3.13 -m venv venv && venv/bin/pip install bpy pillow numpy
    venv/bin/python tools/spots/spots.py <папка для черновиков> [имена через запятую] [сэмплов, 56 — чистовая]

Считает трассировкой лучей Blender (он ставится как обычный пакет Python). Один прожектор — минут шесть на двух ядрах.
Посчитанное остаётся в папке черновиков: что там уже есть, заново не считается.

Картинка — 8 × 6 клеток по 128 точек. Сверху корпус под студийным светом: кадры 0…20 — луч от 80° вверх до 80° вниз через
8°, 21-й — крепление у стены. На три ряда ниже — те же кадры, где горит только сама лампа, белая: игра красит её в цвет
ноты и прибавляет к корпусу. Камера катится вместе с лучом, поэтому в каждом кадре прожектор смотрит вправо и контур у
всех кадров почти один, а меняются блики и ракурс. Модели — в models.py, детали и материалы — в kit.py.
"""
import bpy  # первым: без него нет mathutils
import math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit, models

CELL, FINE, SIDE = 128, 2, 3.6  # клетка, точек; во сколько раз мельче считаем; сторона кадра в мерках модели (SPOT_W в renderer.js)
AHEAD, YAW, TILT = 1.35, math.radians(30), math.radians(6)  # середина кадра впереди шарнира; прожектор развёрнут к нам, а мы чуть сверху
ANGLES = range(-80, 81, 8)
FIRE = dict(brass=2.6, signal=4.2, deep=7.0, beacon=2.1, stage=2.6)  # яркость стекла: лампы и линзы у всех разные
BODY = dict(brass=0.95, signal=0.95, deep=1.1, beacon=0.95, stage=1.15)


def area(name, loc, size, power, color, tall=None):
    light = bpy.data.lights.new(name, 'AREA')
    light.energy, light.color, light.size, light.shape = power, color, size, 'RECTANGLE' if tall else 'SQUARE'
    if tall:
        light.size_y = tall
    o = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


class Studio:
    """Прожектор name, лампы вокруг и камера."""

    def __init__(self, name, samples):
        kit.reset()
        self.sc = sc = bpy.context.scene
        root = kit.empty('root')
        models.ALL[name](root)
        root.matrix_local = Matrix.Rotation(-YAW, 4, 'Z')
        self.head = bpy.data.objects['head']
        solid = [o for o in sc.objects if o.type in ('MESH', 'CURVE')]
        self.moving = [o for o in solid if self.in_head(o)]
        self.still = [o for o in solid if not self.in_head(o)]
        cam = bpy.data.cameras.new('cam')
        cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', SIDE, 100
        sc.camera = self.cam = bpy.data.objects.new('cam', cam)
        sc.collection.objects.link(self.cam)
        self.lights = [  # тёплый свет сверху-слева, холодный сзади, узкая полоса справа — ради бликов на кромках
            area('key', (-3.2, -5.2, 6.2), 2.6, 900, (1, 0.95, 0.88)),
            area('strip', (3.6, -4.6, 1.2), 0.7, 260, (0.8, 0.9, 1), 5.5),
            area('rim', (1.5, 5.2, 4.2), 3.2, 1700, (0.45, 0.7, 1)),
            area('low', (-1.5, -3.5, -5), 4, 80, (0.3, 0.55, 0.85)),
            area('side', (-6.5, 0.5, 1.5), 1.2, 320, (1, 0.8, 0.6), 4),
        ]
        self.sky()
        self.quality(samples)

    @staticmethod
    def in_head(o):
        while o:
            if o.name == 'head':
                return True
            o = o.parent
        return False

    def sky(self):
        """Небо, которое отражается в металле: тёмное море, полоска горизонта, синий верх."""
        self.sc.world = w = bpy.data.worlds.new('w')
        w.use_nodes = True
        t = w.node_tree
        t.nodes.clear()
        out, bg, at, xyz, far, ramp = (t.nodes.new('ShaderNode' + k) for k in ('OutputWorld', 'Background', 'TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
        far.inputs[1].default_value, far.inputs[2].default_value = -1, 1
        for a, b in ((at.outputs['Generated'], xyz.inputs[0]), (xyz.outputs[2], far.inputs[0]), (far.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bg.inputs[0]), (bg.outputs[0], out.inputs[0])):
            t.links.new(a, b)
        e = ramp.color_ramp.elements
        e[0].color, e[1].color = (0.004, 0.01, 0.02, 1), (0.10, 0.16, 0.24, 1)
        for pos, color in ((0.48, (0.01, 0.025, 0.05, 1)), (0.53, (0.09, 0.13, 0.18, 1)), (0.62, (0.03, 0.055, 0.09, 1))):
            e.new(pos).color = color
        self.bg = bg

    def quality(self, samples):
        r, c = self.sc.render, self.sc.cycles
        r.engine = 'CYCLES'
        c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', samples, True, 0.015
        c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
        c.max_bounces, c.transmission_bounces, c.glossy_bounces, c.transparent_max_bounces = 14, 12, 8, 16
        c.sample_clamp_indirect, c.blur_glossy = 12, 0.4
        r.resolution_x = r.resolution_y = CELL * FINE
        r.film_transparent, r.threads_mode, r.threads = True, 'FIXED', int(os.environ.get('THREADS', os.cpu_count()))
        self.sc.view_settings.view_transform = 'Raw'
        f = r.image_settings
        f.file_format, f.color_depth, f.color_mode = 'OPEN_EXR', '16', 'RGBA'

    def shoot(self, path):
        self.sc.render.filepath = path + '.exr'
        bpy.ops.render.render(write_still=True)
        im, n = bpy.data.images.load(path + '.exr', check_existing=False), CELL * FINE
        a = np.empty(n * n * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        np.save(path + '.npy', a.reshape(n, n, 4)[::-1])
        os.remove(path + '.exr')

    def frame(self, phi, path):
        """Кадр с лучом под углом phi на экране (вниз — плюс); None — одно крепление."""
        mount = phi is None
        for o in self.moving:
            o.hide_render = mount
        for o in self.still:
            o.hide_render = not mount
        turn = Matrix.Rotation(-YAW, 3, 'Z')
        flat = Matrix.Rotation(math.pi / 2 - TILT, 3, 'X')
        right, up = flat @ Vector((1, 0, 0)), flat @ Vector((0, 1, 0))
        lo, hi = -1.56, 1.56  # на сколько повернуть голову, чтобы на экране вышло phi
        for _ in range(0 if mount else 50):
            mid = (lo + hi) / 2
            d = turn @ Vector((math.cos(mid), 0, -math.sin(mid)))
            lo, hi = (mid, hi) if math.atan2(-d.dot(up), d.dot(right)) < phi else (lo, mid)
        self.head.rotation_euler = (0, 0 if mount else (lo + hi) / 2, 0)
        m = flat @ Matrix.Rotation(0 if mount else -phi, 3, 'Z')
        at = turn @ Vector((models.PIV, 0, 0)) + m @ Vector((0 if mount else AHEAD, 0, 20))
        self.cam.matrix_world = Matrix.Translation(at) @ m.to_4x4()
        for kind in ('body',) if mount else ('body', 'fire'):
            body = kind == 'body'
            for o in self.lights:
                o.hide_render = not body
            self.bg.inputs[1].default_value = 1.0 if body else 0.0
            for mat in bpy.data.materials:
                if mat.node_tree and (v := mat.node_tree.nodes.get('power')):
                    v.outputs[0].default_value = 0 if body else float(v.label)
            self.shoot(f'{path}-{kind}')


def tone(c):
    """Плёночная кривая (ACES): яркое уходит в белый плавно; на выходе sRGB."""
    into = np.array([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]])
    back = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])
    v = np.maximum(c, 0) @ into.T
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
    v = np.clip(v @ back.T, 0, 1)
    return np.where(v < 0.0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)


def small(path):
    a = np.load(path + '.npy').astype(float)
    return a.reshape(CELL, FINE, CELL, FINE, 4).mean((1, 3))


def pack(name, folder, out):
    sheet = np.zeros((6 * CELL, 8 * CELL, 4))
    sheet[3 * CELL:, :, 3] = 1
    path = lambda a, kind: os.path.join(folder, f'{name}{a:+d}-{kind}')
    white = np.mean([np.percentile(small(path(a, 'fire'))[..., :3].max(-1), 97) for a in ANGLES if abs(a) <= 40])
    for i, a in enumerate([*ANGLES, None]):
        y, x = i // 8 * CELL, i % 8 * CELL
        b = small(os.path.join(folder, name + '-mount-body') if a is None else path(a, 'body'))
        cover = np.clip(b[..., 3:], 0, 1)
        sheet[y:y + CELL, x:x + CELL] = np.concatenate([np.where(cover > 0.002, tone(b[..., :3] / np.maximum(cover, 0.002) * BODY[name]), 0), cover], -1)
        if a is not None:
            f = small(path(a, 'fire'))[..., :3]
            f = FIRE[name] * f * np.clip(f.max(-1, keepdims=True) / white, 0, 3) ** 0.45  # контрастнее: видны нить, грани линзы и решётка
            y += 3 * CELL
            sheet[y:y + CELL, x:x + CELL, :3] = np.clip(np.maximum(f - 0.004, 0) ** (1 / 2.2) / 1.5, 0, 1)
    Image.fromarray((sheet * 255 + 0.5).astype(np.uint8), 'RGBA').save(out, quality=80, method=6, alpha_quality=90)
    print(out, os.path.getsize(out) // 1024, 'КБ')


if __name__ == '__main__':
    folder = sys.argv[1]
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else list(models.ALL)
    os.makedirs(folder, exist_ok=True)
    for name in names:
        t0, studio = time.time(), None
        for a in [None, *ANGLES]:
            path = os.path.join(folder, name + ('-mount' if a is None else f'{a:+d}'))
            if os.path.exists(path + ('-body.npy' if a is None else '-fire.npy')):
                continue
            studio = studio or Studio(name, int(sys.argv[3]) if len(sys.argv) > 3 else 56)
            studio.frame(None if a is None else math.radians(a), path)
            print(name, a, f'{time.time() - t0:.0f} с', flush=True)
        pack(name, folder, os.path.join(HERE, '../../art', f'spot-{name}.webp'))
