"""Картинки для головоломки «Жеода» (js/geode-gl.js): конёк, порода снаружи и внутри, мурена, мальки и
тонкие кристаллы, трассировкой лучей в Blender.

    python3.13 -m venv venv && venv/bin/pip install bpy pillow numpy scipy scikit-image
    venv/bin/python tools/geode/bake.py <папка для черновиков> horse|skin|core|roots|beasts|fry|frost [сэмплов]
    venv/bin/python tools/geode/pack.py <папка для черновиков>

Каждый слой снят пять раз: свет слева, справа, сверху, снизу и рассеянный. Игра складывает эти снимки с весами от того,
откуда на самом деле светит, — мяч, лава, прожекторы, — и рельеф освещён честно, с тенями и бликами, без счёта в игре.
"""
import bpy  # первым: без него нет mathutils
import math, os, sys, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import plan

SIDES = dict(left=(-1, 0), right=(1, 0), top=(0, 1), bottom=(0, -1))


def reset(w, h, scale, samples):
    """Чистая сцена; картинка w × h px поля, scale точек на px."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    r, c = sc.render, sc.cycles
    r.engine = 'CYCLES'
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', samples, True, 0.02
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.transmission_bounces, c.glossy_bounces, c.diffuse_bounces, c.transparent_max_bounces = 14, 12, 6, 4, 16
    c.sample_clamp_indirect, c.blur_glossy, c.caustics_refractive = 10, 0.5, True
    r.resolution_x, r.resolution_y, r.resolution_percentage = round(w * scale), round(h * scale), int(os.environ.get('PERCENT', 100))
    r.film_transparent, r.threads_mode, r.threads = True, 'FIXED', int(os.environ.get('THREADS', os.cpu_count()))
    sc.view_settings.view_transform = 'Raw'
    f = r.image_settings
    f.file_format, f.color_depth, f.color_mode = 'OPEN_EXR', '16', 'RGBA'
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', max(w, h) / 100, 100
    o = sc.camera = bpy.data.objects.new('cam', cam)
    o.location = (0, 0, 20)
    sc.collection.objects.link(o)
    sc.world = wd = bpy.data.worlds.new('w')
    wd.use_nodes = True
    return sc


def area(name, loc, size, power, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy, l.color, l.size = power, color, size
    o = bpy.data.objects.new(name, l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def lamps(size=2.6, power=620, rise=0.62, far=7):
    """Четыре боковых света; rise — насколько они подняты к зрителю."""
    out = {}
    for name, (x, y) in SIDES.items():
        l = math.hypot(1, rise)
        out[name] = area(name, (x / l * far, y / l * far, rise / l * far), size, power)
    return out


def dome(strength, stops=((0, 0.25), (0.4, 0.5), (0.5, 0.9), (0.56, 0.45), (0.75, 0.7), (1, 1.3))):
    """Небо для рассеянного снимка: сверху светлее, у горизонта полоса — металлу и кристаллам есть что отражать."""
    t = bpy.context.scene.world.node_tree
    t.nodes.clear()
    out, bg, at, xyz, far, ramp = (t.nodes.new('ShaderNode' + k) for k in ('OutputWorld', 'Background', 'TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
    far.inputs[1].default_value, far.inputs[2].default_value = -1, 1
    for a, b in ((at.outputs['Generated'], xyz.inputs[0]), (xyz.outputs[1], far.inputs[0]), (far.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bg.inputs[0]), (bg.outputs[0], out.inputs[0])): t.links.new(a, b)
    e = ramp.color_ramp.elements
    e[0].color, e[1].color = ((v, v, v, 1) for v in (stops[0][1], stops[-1][1]))
    for pos, v in stops[1:-1]: e.new(pos).color = (v, v, v, 1)
    bg.inputs[1].default_value = strength
    return bg


def shoot(path):
    sc = bpy.context.scene
    sc.render.filepath = path + '.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path + '.exr', check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    np.save(path + '.npy', a.reshape(h, w, 4)[::-1])
    bpy.data.images.remove(im)
    os.remove(path + '.exr')


def stage(folder, name, lights, bg, strength, only=None):
    """Пять снимков: четыре стороны и рассеянный."""
    for k in [*SIDES, 'soft']:
        if only and k not in only: continue
        t0 = time.time()
        for n, o in lights.items(): o.hide_render = n != k
        bg.inputs[1].default_value = strength if k == 'soft' else 0
        shoot(os.path.join(folder, f'{name}-{k}'))
        print(name, k, f'{time.time() - t0:.0f} с', flush=True)


def nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    return m, t, next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')


def gold():
    m, t, p = nodes('gold')
    new, link = t.nodes.new, t.links.new
    p.inputs['Metallic'].default_value = 1
    ao = new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.09; ao.samples = 8
    ramp = new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[1].position = 0.32, 0.8
    e[0].color, e[1].color = (0.16, 0.065, 0.018, 1), (1.0, 0.69, 0.27, 1)
    link(ao.outputs['AO'], ramp.inputs[0]); link(ramp.outputs[0], p.inputs['Base Color'])
    noise = new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 9; noise.inputs['Detail'].default_value = 6
    at = new('ShaderNodeTexCoord'); link(at.outputs['Object'], noise.inputs['Vector'])
    rough = new('ShaderNodeMapRange'); rough.inputs[3].default_value, rough.inputs[4].default_value = 0.2, 0.42
    link(noise.outputs[0], rough.inputs[0]); link(rough.outputs[0], p.inputs['Roughness'])
    fine = new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 42; fine.inputs['Detail'].default_value = 4
    link(at.outputs['Object'], fine.inputs['Vector'])
    bump = new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.16; bump.inputs['Distance'].default_value = 0.012
    link(fine.outputs[0], bump.inputs['Height']); link(bump.outputs[0], p.inputs['Normal'])
    return m


HORSE = (200, 336, 2.0)   # px поля и точек на px


def horse(folder, samples, only=None):
    import horse as model
    w, h, k = HORSE
    reset(w, h, k, samples)
    model.build(gold())
    bpy.context.scene.camera.location = (0, 0.03, 20)
    stage(folder, 'horse', lamps(3.2, 560, 0.75, 6), dome(1, ((0, 0.03), (0.3, 0.3), (0.42, 0.06), (0.52, 0.75), (0.6, 0.1), (0.78, 0.45), (0.86, 1.5), (1, 0.5))), 1, only)


# ---------- Порода ----------
def grid(name, h, mat, **colors):
    """Рельеф: вершина на каждую точку картинки; colors — её краски (RGB)."""
    n = h.shape[0]
    me = bpy.data.meshes.new(name)
    q = (np.arange(n) + 0.5) / n * plan.SIDE / 100 - plan.SIDE / 200
    x, y = np.meshgrid(q, -q)
    me.vertices.add(n * n)
    me.vertices.foreach_set('co', np.stack([x, y, h / 100], -1).astype(np.float32).ravel())
    i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing='ij')
    k = i * n + j
    f = np.stack([k, k + n, k + n + 1, k + 1], -1).astype(np.int32).ravel()
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f)
    me.polygons.add(f.size // 4); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(f.size // 4, bool))
    me.update(calc_edges=True)
    for key, c in colors.items():
        c = np.broadcast_to(c if c.ndim == 3 else c[..., None], (n, n, 3))
        a = me.color_attributes.new(key, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([c, np.ones((n, n, 1))], -1).astype(np.float32).ravel())
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def stone(name, rough, spec=0.5, coat=0.0):
    """Камень: цвет из краски col, золото — где краска metal."""
    m, t, p = nodes(name)
    link = t.links.new
    col, metal = t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeVertexColor')
    col.layer_name, metal.layer_name = 'col', 'metal'
    link(col.outputs[0], p.inputs['Base Color'])
    link(metal.outputs[0], p.inputs['Metallic'])
    r = t.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value, r.inputs[4].default_value = rough, 0.3
    link(metal.outputs[0], r.inputs[0]); link(r.outputs[0], p.inputs['Roughness'])
    p.inputs['Specular IOR Level'].default_value = spec
    p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.08
    return m, t, p


def skin(folder, samples, only=None):
    import rock
    reset(plan.SIDE, plan.SIDE, plan.N / plan.SIDE, samples)
    h, col, metal = rock.skin()
    grid('skin', h, stone('skin', 0.62, 0.45)[0], col=col, metal=metal)
    stage(folder, 'skin', lamps(2.2, 900, 0.72, 9), dome(1), 1, only)


def roots(folder, samples, only=None):
    import roots as model
    reset(model.W, model.H, model.SCALE, samples)
    x, y, z, lobe, along, col = model.model()
    h, w = z.shape
    v = np.stack([(x - model.X0 - model.W / 2) / 100, -(y - model.Y0 - model.H / 2) / 100, z / 100], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(h - 1), np.arange(w - 1), indexing='ij'); k = i * w + j
    f = np.stack([k, k + w, k + w + 1, k + 1], -1).reshape(-1, 4)
    f = f[(lobe.ravel()[f] > 0).all(1)]                                                # мимо корней — пусто
    me = bpy.data.meshes.new('roots')
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); me.update(calc_edges=True)
    for key, c in (('col', col), ('metal', col * 0)):
        a = me.color_attributes.new(key, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.dstack([c, np.ones((h, w))]).astype(np.float32).ravel())
    me.materials.append(stone('bark', 0.7, 0.4)[0])
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('roots', me))
    stage(folder, 'roots', lamps(2.2, 900, 0.72, 9), dome(1), 1, only)
    np.save(os.path.join(folder, 'roots-id.npy'), np.dstack([lobe, along]))


def spot(box, scale, samples):
    """Сцена под кадр box = (x0, x1, y0, y1): камера смотрит в его середину."""
    x0, x1, y0, y1 = box
    sc = reset(x1 - x0, y1 - y0, scale, samples)
    sc.camera.location = ((x0 + x1) / 200, -(y0 + y1) / 200, 20)
    return sc


def beasts(folder, samples, only=None):
    """Мурена и магнитная руда: каждая фигура отдельным кадром, в один лист их складывает pack.py."""
    import beasts as model
    sky = ((0, 0.12), (0.35, 0.35), (0.5, 0.75), (0.56, 0.4), (0.78, 0.7), (0.88, 1.5), (1, 0.9))
    for name, box, build in [*[(f'eel{i}', model.HEAD, lambda a=a: model.eel_head(a, nodes)) for i, a in enumerate(model.JAWS)],
                             ('eel', model.TRUNK, lambda: model.eel_trunk(nodes)), ('ore', model.ORE, lambda: model.ore(nodes))]:
        if only and name not in only: continue
        spot(box, 2.4, samples)
        build()
        stage(folder, name, lamps(2.2, 760, 0.8, 8), dome(1, sky), 1)


def fry(folder, samples, only=None):
    """Малёк конька со всех сторон: полный оборот, свет сразу в картинке — он мелкий и сам светится."""
    import beasts as model
    spot(model.FRY, 2.2, samples)
    root = model.fry(gold(), nodes)
    lamps(3.0, 260, 0.75, 6)['bottom'].data.energy = 90
    dome(1.15, ((0, 0.1), (0.3, 0.4), (0.42, 0.12), (0.52, 0.9), (0.6, 0.2), (0.78, 0.6), (0.86, 1.7), (1, 0.7)))
    for i in range(model.VIEWS):
        if only and str(i) not in only: continue
        root.rotation_euler = (0, i * math.tau / model.VIEWS, 0)
        shoot(os.path.join(folder, f'fry{i}'))
    print('fry', flush=True)


def gems(vs, fs, cs, mat):
    c = np.array([plan.X0 + plan.SIDE / 2, plan.Y0 + plan.SIDE / 2, 0])
    me = bpy.data.meshes.new('gems')
    me.from_pydata([tuple(v) for v in (vs - c) * (0.01, -0.01, 0.01)], [], [f if f[2] != f[3] else f[:3] for f in fs])
    a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([cs, np.ones((len(cs), 1))], 1).astype(np.float32).ravel())
    me.materials.append(mat)
    o = bpy.data.objects.new('gems', me)
    bpy.context.scene.collection.objects.link(o)


def core(folder, samples, only=None):
    """Агат и кристаллы; шестой снимок — свет изнутри: под кристаллами горит то, что в них спрятано."""
    import rock
    reset(plan.SIDE, plan.SIDE, plan.N / plan.SIDE, samples)
    h, col, metal, glow, d = rock.agate()
    pit = np.clip(-d / 7, 0, 1)                                                      # под кристаллами яма
    h = np.where(d < 8, h - 34 * pit, h)
    col = np.where((d < 0)[..., None], (0.10, 0.045, 0.17), col)
    s, c, r = plan.spine(200)
    from scipy.spatial import cKDTree
    q = cKDTree(c + plan.STATUE).query(np.stack([rock.X, rock.Y], -1).reshape(-1, 2))[0].reshape(d.shape)
    fire = np.exp(-(q / 33) ** 1.6)[..., None] * np.array([1.0, 0.50, 0.13]) + 0.05 * np.array([0.6, 0.3, 0.9])
    m, t, p = stone('agate', 0.16, 0.6, 0.5)
    fc = t.nodes.new('ShaderNodeVertexColor'); fc.layer_name = 'fire'
    t.links.new(fc.outputs[0], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 0
    grid('agate', h, m, col=col, metal=metal, fire=np.where((d < 0)[..., None], fire, 0))
    g, t, b = nodes('gem')
    vc = t.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'col'
    t.links.new(vc.outputs[0], b.inputs['Base Color'])
    b.inputs['Transmission Weight'].default_value, b.inputs['IOR'].default_value, b.inputs['Roughness'].default_value = 0.88, 1.5, 0.05
    gems(*rock.crystals(), g)
    bg = dome(1, ((0, 0.05), (0.35, 0.35), (0.45, 0.1), (0.52, 0.9), (0.6, 0.15), (0.8, 0.6), (0.88, 1.6), (1, 0.6)))
    lights = lamps(1.8, 900, 0.85, 9)
    stage(folder, 'core', lights, bg, 1, only)
    if not only or 'glow' in only:
        for o in lights.values(): o.hide_render = True
        bg.inputs[1].default_value = 0
        p.inputs['Emission Strength'].default_value = 6
        shoot(os.path.join(folder, 'core-glow'))
        np.save(os.path.join(folder, 'agate-glow.npy'), np.where(d > 0, glow * np.exp(-np.maximum(d, 0) / 42), 0)[..., None] * (0.25 + 0.75 * col))
        print('glow', flush=True)


def frost(folder, samples, only=None):
    """Тонкие кристаллы, которыми зарастает пролом. Шестой снимок — когда какая точка выросла."""
    import rock
    spot(plan.FROST, 2.0, samples)
    vs, fs, cs, ts, _ = rock.needles()
    m, t, p = nodes('ice')
    vc = t.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'col'
    t.links.new(vc.outputs[0], p.inputs['Base Color'])
    p.inputs['Transmission Weight'].default_value, p.inputs['IOR'].default_value, p.inputs['Roughness'].default_value = 0.8, 1.42, 0.04
    me = bpy.data.meshes.new('ice')
    me.from_pydata([tuple(v) for v in np.asarray(vs) * (0.01, -0.01, 0.01)], [], [f if f[2] != f[3] else f[:3] for f in fs])
    for name, c in (('col', cs), ('born', np.repeat((ts / plan.GROW)[:, None], 3, 1))):
        a = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([c, np.ones((len(cs), 1))], 1).astype(np.float32).ravel())
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('ice', me))
    bg = dome(1, ((0, 0.1), (0.35, 0.4), (0.45, 0.15), (0.52, 1.0), (0.6, 0.2), (0.8, 0.7), (0.88, 1.8), (1, 0.8)))
    lights = lamps(1.8, 900, 0.85, 9)
    stage(folder, 'frost', lights, bg, 1, only)
    if not only or 'born' in only:
        for o in lights.values(): o.hide_render = True
        bg.inputs[1].default_value = 0
        e, t, _ = nodes('born')
        em, vc, out = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeVertexColor'), next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
        vc.layer_name = 'born'
        t.links.new(vc.outputs[0], em.inputs[0]); t.links.new(em.outputs[0], out.inputs[0])
        me.materials[0] = e
        bpy.context.scene.cycles.samples, bpy.context.scene.cycles.use_denoising = 16, False
        shoot(os.path.join(folder, 'frost-born'))


if __name__ == '__main__':
    folder, what = sys.argv[1:3]
    os.makedirs(folder, exist_ok=True)
    only = sys.argv[4].split(',') if len(sys.argv) > 4 else None
    globals()[what](folder, int(sys.argv[3]) if len(sys.argv) > 3 else 96, only)
