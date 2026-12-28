# kit.py — детали и материалы для прожекторов. Ось прожектора — +X, вверх — Z, зритель смотрит вдоль +Y
import bpy, bmesh, math
from mathutils import Vector, Matrix
from math import pi, cos, sin, tau


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------- Сетки ----------
def obj(name, bm, mat, parent=None, bevel=0.012, seg=2, sharp=32, loc=None, rot=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = seg
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(sharp)
        b.harden_normals = True
    if loc:
        o.location = loc
    if rot:
        o.rotation_euler = rot
    if parent:
        o.parent = parent
    return o


def lathe(name, prof, mat, parent=None, seg=128, closed=False, **k):
    # prof — [(x, r)…]; вращается вокруг X
    bm = bmesh.new()
    rings = []
    for x, r in prof:
        rings.append(
            [bm.verts.new((x, 0, 0))] if r < 1e-5 else [bm.verts.new((x, r * cos(tau * i / seg), r * sin(tau * i / seg))) for i in range(seg)]
        )
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], b[i], b[j], a[j]))
    return obj(name, bm, mat, parent, **k)


def ring(name, x, r, a, b, mat, parent=None, n=20, **k):
    # валик: эллиптическое сечение a (вдоль) × b (вширь)
    return lathe(name, [(x + a * cos(tau * i / n), r + b * sin(tau * i / n)) for i in range(n)], mat, parent, closed=True, bevel=0, sharp=60, **k)


def box(name, size, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02, seg=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return obj(name, bm, mat, parent, bevel=bevel, seg=seg, loc=loc, rot=rot)


def sweep(name, path, width, thick, mat, parent=None, bevel=0.015, axis='Y', loc=None):
    # полоса шириной width (вдоль Y) и толщиной thick вдоль плоского пути в XZ
    bm = bmesh.new()
    rows = []
    for i, p in enumerate(path):
        a, b = Vector(path[max(0, i - 1)]), Vector(path[min(len(path) - 1, i + 1)])
        d = (b - a).normalized()
        n = Vector((-d.y, d.x))
        w = width(i / (len(path) - 1)) if callable(width) else width
        rows.append(
            [bm.verts.new((p[0] + n.x * s * thick / 2, q * w / 2, p[1] + n.y * s * thick / 2)) for s, q in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
        )
    for a, b in zip(rows, rows[1:]):
        for i in range(4):
            bm.faces.new((a[i], b[i], b[(i + 1) % 4], a[(i + 1) % 4]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return obj(name, bm, mat, parent, bevel=bevel, seg=3, loc=loc)


def tube(name, pts, r, mat, parent=None, cyclic=False, smooth=True, res=10):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 6
    cu.resolution_u = res
    cu.use_fill_caps = True
    if smooth:
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(pts) - 1)
        for bp, p in zip(sp.bezier_points, pts):
            bp.co = p
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
    else:
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for q, p in zip(sp.points, pts):
            q.co = (*p, 1)
    sp.use_cyclic_u = cyclic
    o = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(o)
    cu.materials.append(mat)
    if parent:
        o.parent = parent
    return o


def cyl(name, r, h, mat, parent=None, loc=(0, 0, 0), axis='X', seg=48, bevel=0.015, sides=None, taper=1):
    s = sides or seg
    o = lathe(name, [(-h / 2, 0), (-h / 2, r), (h / 2, r * taper), (h / 2, 0)], mat, parent, seg=s, bevel=bevel, sharp=25)
    o.location = loc
    o.rotation_euler = {'X': (0, 0, 0), 'Y': (0, 0, -pi / 2), 'Z': (0, -pi / 2, 0)}[axis]
    return o


def text(s, size, depth, mat, parent, matrix):
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body = s
    cu.size = size
    cu.extrude = depth
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.bevel_depth = depth * 0.3
    o = bpy.data.objects.new('text', cu)
    bpy.context.scene.collection.objects.link(o)
    cu.materials.append(mat)
    o.parent = parent
    o.matrix_local = matrix
    return o


FACE = Matrix.Rotation(pi / 2, 4, 'X')  # надпись лицом к зрителю (−Y)


def knob(name, r, h, mat, parent, loc, axis='Y', teeth=22):
    # барашек с накаткой
    bm = bmesh.new()
    n = teeth * 4
    prev = None
    ringsv = []
    for x, k in ((-h / 2, 0.0), (-h / 2, 0.86), (-h * 0.36, 1), (h * 0.36, 1), (h / 2, 0.86), (h / 2, 0.45), (h * 0.36, 0.38), (h * 0.36, 0)):
        if k == 0:
            ringsv.append([bm.verts.new((x, 0, 0))])
            continue
        row = []
        for i in range(n):
            a = tau * i / n
            q = r * k * (1 + (0.055 if k > 0.8 and i % 4 < 2 else 0))
            row.append(bm.verts.new((x, q * cos(a), q * sin(a))))
        ringsv.append(row)
    for a, b in zip(ringsv, ringsv[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], b[i], b[j], a[j]))
    o = obj(name, bm, mat, parent, bevel=0.006, seg=2, sharp=28)
    o.location = loc
    o.rotation_euler = {'X': (0, 0, 0), 'Y': (0, 0, -pi / 2), '-Y': (0, 0, pi / 2), 'Z': (0, -pi / 2, 0), '-Z': (0, pi / 2, 0)}[axis]
    return o


def bolt(parent, loc, mat, r=0.06, h=0.05, axis='X', washer=None, turn=0.0):
    A = (
        {
            'X': Matrix.Identity(4),
            '-X': Matrix.Rotation(pi, 4, 'Z'),
            'Y': Matrix.Rotation(pi / 2, 4, 'Z'),
            '-Y': Matrix.Rotation(-pi / 2, 4, 'Z'),
            'Z': Matrix.Rotation(-pi / 2, 4, 'Y'),
            '-Z': Matrix.Rotation(pi / 2, 4, 'Y'),
        }[axis]
        if isinstance(axis, str)
        else axis
    )
    b = lathe('bolt', [(0, 0), (0, r), (h, r), (h, 0)], mat, parent, seg=6, bevel=r * 0.18, sharp=25)
    b.matrix_local = Matrix.Translation(loc) @ A @ Matrix.Rotation(turn, 4, 'X')
    w = lathe('washer', [(-0.004, 0), (-0.004, r * 1.45), (h * 0.25, r * 1.45), (h * 0.25, 0)], washer or mat, parent, seg=40, bevel=0.004)
    w.matrix_local = Matrix.Translation(loc) @ A


def around(n, r, x=0.0, phase=0.0):
    return [((x, r * cos(phase + tau * i / n), r * sin(phase + tau * i / n)), phase + tau * i / n) for i in range(n)]


def radial(a):  # матрица: X — наружу от оси под углом a, для деталей на боку барабана
    d = Vector((0, cos(a), sin(a)))
    t = Vector((1, 0, 0))
    n = d.cross(t)
    return Matrix((d, t, n)).transposed().to_4x4()


def arc(cx, cy, r, a0, a1, n=10):
    return [(cx + r * cos(a0 + (a1 - a0) * i / n), cy + r * sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if parent:
        o.parent = parent
    return o


# ---------- Материалы ----------
class N:
    # короткая запись узлов: n = N(mat); n.noise(scale) …
    def __init__(s, name):
        s.m = bpy.data.materials.new(name)
        s.m.use_nodes = True
        s.t = s.m.node_tree
        s.t.nodes.clear()
        s.out = s.t.nodes.new('ShaderNodeOutputMaterial')
        s.co = s.t.nodes.new('ShaderNodeTexCoord').outputs['Object']

    def new(s, kind, inp=None, **k):
        n = s.t.nodes.new('ShaderNode' + kind)
        for a, v in k.items():
            setattr(n, a, v)
        for a, v in (inp or {}).items():
            s.put(n.inputs[a], v)
        return n

    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            s.t.links.new(v, sock)
        elif isinstance(v, tuple) and len(v) == 3 and sock.type == 'RGBA':
            sock.default_value = (*v, 1)
        elif sock.type == 'RGBA':
            sock.default_value = (v, v, v, 1)
        else:
            sock.default_value = v

    def noise(s, scale, detail=6, rough=0.6, vec=None, dist=0.0):
        return s.new('TexNoise', {'Vector': vec or s.co, 'Scale': scale, 'Detail': detail, 'Roughness': rough, 'Distortion': dist}).outputs[0]

    def ramp(s, v, a, b, lo=0.0, hi=1.0):
        return s.new('MapRange', {'Value': v, 'From Min': a, 'From Max': b, 'To Min': lo, 'To Max': hi}, interpolation_type='SMOOTHSTEP').outputs[0]

    def math(s, op, a, b=0.0, clamp=False):
        return s.new('Math', {0: a, 1: b}, operation=op, use_clamp=clamp).outputs[0]

    def mix(s, f, a, b):
        n = s.t.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        s.put(n.inputs[0], f)
        s.put(n.inputs[6], a)
        s.put(n.inputs[7], b)
        return n.outputs[2]

    def stretch(s, x, y, z):
        return s.new('Mapping', {'Vector': s.co, 'Scale': (x, y, z)}).outputs[0]

    def edge(s, r=0.03):  # кромки: где скруглённая нормаль расходится с настоящей
        b = s.new('Bevel', {'Radius': r}, samples=6).outputs[0]
        g = s.new('NewGeometry').outputs['True Normal']
        return s.math('SUBTRACT', 1.0, s.new('VectorMath', {0: b, 1: g}, operation='DOT_PRODUCT').outputs['Value'], True)

    def cavity(s, d=0.25):
        return s.math('SUBTRACT', 1.0, s.new('AmbientOcclusion', {'Distance': d}, samples=6).outputs['AO'], True)

    def bump(s, h, k=0.1, d=0.02, normal=None):
        i = {'Height': h, 'Strength': k, 'Distance': d}
        if normal:
            i['Normal'] = normal
        return s.new('Bump', i).outputs[0]

    def bsdf(s, **k):
        names = {
            'color': 'Base Color',
            'metal': 'Metallic',
            'rough': 'Roughness',
            'normal': 'Normal',
            'coat': 'Coat Weight',
            'coat_rough': 'Coat Roughness',
            'trans': 'Transmission Weight',
            'ior': 'IOR',
            'spec': 'Specular IOR Level',
            'aniso': 'Anisotropic',
            'sheen': 'Sheen Weight',
            'emit': 'Emission Color',
            'power': 'Emission Strength',
            'alpha': 'Alpha',
        }
        return s.new('BsdfPrincipled', {names[a]: v for a, v in k.items()}).outputs[0]

    def done(s, sh):
        s.t.links.new(sh, s.out.inputs['Surface'])
        return s.m


def metal(name, col, dark, patina=None, rough=(0.16, 0.42), wear=1.0, pat_amt=0.5, brushed=None):
    # полированный металл: разводы, царапины, потемнение в углах, налёт
    n = N(name)
    cav = n.cavity(0.3)
    big = n.noise(1.7, 5)
    mid = n.noise(7, 8, 0.65)
    fine = n.noise(60, 4)
    scr = n.noise(1, 3, 0.5, n.stretch(*(brushed or (50, 50, 50))))
    c = n.mix(n.ramp(mid, 0.35, 0.72), col, tuple(v * 0.78 for v in col))
    grime = n.math('MULTIPLY', n.ramp(cav, 0.15, 0.75), n.ramp(mid, 0.2, 0.6), True)
    c = n.mix(n.math('MULTIPLY', grime, 0.85), c, dark)
    r = n.math('ADD', n.ramp(big, 0.3, 0.75, rough[0], rough[1]), n.ramp(scr, 0.45, 0.8, 0.0, 0.16 if brushed else 0.05))
    r = n.math('ADD', r, n.math('MULTIPLY', grime, 0.35), True)
    met = 1.0
    if patina:
        pm = n.math(
            'MULTIPLY',
            n.ramp(n.math('ADD', n.math('MULTIPLY', cav, 0.85), n.math('MULTIPLY', mid, 0.8)), 0.98 - pat_amt * 0.5, 1.16 - pat_amt * 0.5),
            n.ramp(fine, 0.25, 0.5, 0.55, 1.0),
            True,
        )
        c = n.mix(pm, c, n.mix(n.ramp(fine, 0.3, 0.7), patina, tuple(v * 0.55 for v in patina)))
        r = n.math('ADD', r, n.math('MULTIPLY', pm, 0.5), True)
        met = n.math('SUBTRACT', 1.0, n.math('MULTIPLY', pm, 0.92))
    e = n.ramp(n.edge(0.035), 0.012, 0.09)
    c = n.mix(n.math('MULTIPLY', e, 0.5 * wear), c, tuple(min(1, v * 1.25) for v in col))
    r = n.math('SUBTRACT', r, n.math('MULTIPLY', e, 0.12 * wear), True)
    nb = n.bump(mid, 0.05, 0.02, n.bump(scr, 0.05 if brushed else 0.012, 0.01, n.bump(fine, 0.03, 0.01)))
    return n.done(n.bsdf(color=c, metal=met, rough=r, normal=nb))


def paint(name, col, bare=(0.5, 0.48, 0.45), rust=(0.17, 0.055, 0.02), chips=0.5, rough=0.36, coat=0.25, dirt=(0.03, 0.028, 0.025), orange=0.06):
    # краска по металлу: сколы на кромках, ржавчина вокруг сколов, грязь в углах, потёки
    n = N(name)
    cav = n.cavity(0.35)
    mid = n.noise(5, 9, 0.68, dist=0.3)
    fine = n.noise(22, 8, 0.7)
    micro = n.noise(140, 2)
    e = n.ramp(n.edge(0.045), 0.012, 0.085)
    amount = n.math('ADD', n.math('MULTIPLY', e, 0.5), n.ramp(mid, 0.34, 0.66, 0.0, 0.42))
    amount = n.math('ADD', amount, n.ramp(fine, 0.32, 0.68, 0.0, 0.36))
    lim = 1.0 - 0.52 * chips
    chip = n.ramp(amount, lim, lim + 0.02)
    halo = n.ramp(amount, lim - 0.12, lim + 0.01)
    streak = n.math('MULTIPLY', n.ramp(n.noise(1, 6, 0.7, n.stretch(7, 7, 0.8)), 0.52, 0.78), 0.5 * chips)
    c = n.mix(n.ramp(mid, 0.3, 0.75), col, tuple(v * 0.8 for v in col))
    c = n.mix(n.math('MULTIPLY', n.ramp(cav, 0.12, 0.8), 0.85), c, dirt)
    c = n.mix(streak, c, tuple(0.45 * a + 0.55 * b for a, b in zip(col, rust)))
    c = n.mix(n.math('MULTIPLY', halo, 0.8), c, n.mix(n.ramp(fine, 0.35, 0.65), rust, tuple(v * 2.2 for v in rust)))
    shiny = n.math('MULTIPLY', chip, n.ramp(fine, 0.46, 0.56), True)
    c = n.mix(shiny, c, bare)
    r = n.math('ADD', n.ramp(fine, 0.3, 0.75, rough - 0.08, rough + 0.14), n.math('MULTIPLY', halo, 0.3))
    r = n.mix(shiny, r, 0.32)
    h = n.math('SUBTRACT', n.math('MULTIPLY', micro, orange), chip)
    return n.done(
        n.bsdf(
            color=c,
            metal=n.math('MULTIPLY', shiny, 0.95),
            rough=r,
            normal=n.bump(h, 0.35, 0.012, n.bump(mid, 0.05, 0.03)),
            coat=n.math('MULTIPLY', n.math('SUBTRACT', 1.0, halo, True), coat),
            coat_rough=0.12,
        )
    )


def rubber(name='rubber', col=(0.012, 0.012, 0.013)):
    n = N(name)
    f = n.noise(40, 6)
    return n.done(
        n.bsdf(
            color=n.mix(n.ramp(n.cavity(0.2), 0.1, 0.8), col, (0.03, 0.027, 0.024)),
            rough=n.ramp(f, 0.3, 0.7, 0.42, 0.62),
            normal=n.bump(f, 0.12, 0.01),
        )
    )


def mirror(name='mirror', col=(0.95, 0.94, 0.92), rough=0.05, facets=False):
    n = N(name)
    return n.done(n.bsdf(color=col, metal=1.0, rough=rough, normal=n.bump(n.noise(9, 3), 0.03, 0.02)))


def glass(name='glass', col=(1, 1, 1), rough=0.0, ior=1.5, bump=None, dust=0.05):
    # для теневых лучей стекло прозрачно, иначе свет лампы наружу не выйдет
    n = N(name)
    nb = None
    k = dict(color=col, trans=1.0, rough=rough, ior=ior)
    if bump:
        k['normal'] = n.bump(n.noise(*bump[:2]), bump[2], 0.02)
    g = n.bsdf(**k)
    if dust:  # пыль и соль по краям и пятнами
        d = n.math('MULTIPLY', n.ramp(n.noise(3.2, 9, 0.75), 0.42, 0.85), n.ramp(n.noise(55, 4), 0.3, 0.7), True)
        dsh = n.new('BsdfDiffuse', {'Color': (0.75, 0.78, 0.8)}).outputs[0]
        g = n.new('MixShader', {0: n.math('MULTIPLY', d, dust * 4, True), 1: g, 2: dsh}).outputs[0]
    lp = n.new('LightPath').outputs['Is Shadow Ray']
    tr = n.new('BsdfTransparent', {'Color': (0.93, 0.95, 0.95)}).outputs[0]
    return n.done(n.new('MixShader', {0: lp, 1: g, 2: tr}).outputs[0])


def lamp_mat(name='bulb', power=60.0, off=(0.75, 0.72, 0.62)):
    # свет: сила — в значении узла «power», чтобы включать и выключать
    n = N(name)
    v = n.new('Value')
    v.name = 'power'
    v.outputs[0].default_value = power
    v.label = str(power)
    return n.done(n.bsdf(color=off, rough=0.25, emit=(1, 1, 1), power=v.outputs[0], trans=0.3))
