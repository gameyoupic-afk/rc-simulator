"""Path-traces the club's oden kettle for the loading screen (Blender as a module).

Modelled from a photo of the real kettle: a polished steel dome over a sooty
base, black arched grip, short curved spout with a flap, folding wind guard,
fish cake folded around bamboo sticks. Sizes are read off the photo and
approximate. Nothing of the photo itself is used in the picture.

python render.py <folder with bg/f0..f3/fu.png> <output folder> <jobs> [samples] [scale%]
jobs: shadow, k0..kN (kettle holding that many skewers), s0.. (skewer alone),
b0.. (bitten), t0.. (bare stick), comma separated
"""
import sys, math, os, random
import numpy as np, bpy, bmesh
from mathutils import Vector, Matrix, Quaternion
SRC, OUT, JOBS = sys.argv[1:4]
SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 96
SCALE = int(sys.argv[5]) if len(sys.argv) > 5 else 100
COUNT = 10
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
col = S.collection

# ---------- materials ----------
def material(name, color=(.8, .8, .8), rough=.5, metal=0., **extra):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for k, v in extra.items(): b.inputs[k.replace('_', ' ')].default_value = v
    return m, m.node_tree, b
def node(t, kind, **values):
    n = t.nodes.new(kind)
    for k, v in values.items():
        if k in n.inputs: n.inputs[k].default_value = v
        else: setattr(n, k, v)
    return n
def ramp(t, source, stops):
    r = node(t, 'ShaderNodeValToRGB'); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for s, (p, c) in zip(e, stops): s.position = p; s.color = (*c, 1) if len(c) == 3 else c
    t.links.new(source, r.inputs[0]); return r.outputs[0]
def noise(t, scale, detail=5, rough=.6, stretch=None):
    n = node(t, 'ShaderNodeTexNoise', Scale=scale, Detail=detail, Roughness=rough)
    c = node(t, 'ShaderNodeTexCoord'); out = c.outputs['Object']
    if stretch:
        mp = node(t, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        t.links.new(out, mp.inputs[0]); out = mp.outputs[0]
    t.links.new(out, n.inputs['Vector']); return n.outputs[0]
def bump(t, b, source, strength, distance):
    n = node(t, 'ShaderNodeBump', Strength=strength, Distance=distance)
    t.links.new(source, n.inputs['Height'])
    prev = b.inputs['Normal'].links
    if prev: t.links.new(prev[0].from_socket, n.inputs['Normal'])
    t.links.new(n.outputs[0], b.inputs['Normal'])
g = lambda v: (v, v, v)

polished, t, b = material('polished steel', (.74, .73, .71), .07, 1)
t.links.new(ramp(t, noise(t, 9, 8, .7), [(.35, g(.045)), (.7, g(.19))]), b.inputs['Roughness'])
t.links.new(ramp(t, noise(t, 22, 6), [(.3, (.56, .53, .49)), (.55, (.77, .76, .74))]), b.inputs['Base Color'])
bump(t, b, noise(t, 7, 2), .25, .0016); bump(t, b, noise(t, 260, 2, .5, (1, 1, .08)), .05, .0002)
sooty, t, b = material('sooty steel', (.1, .095, .09), .4, .85)
t.links.new(ramp(t, noise(t, 14, 8, .7), [(.3, (.02, .018, .017)), (.75, (.17, .15, .13))]), b.inputs['Base Color'])
spoutsteel, t, b = material('spout steel', (.45, .43, .41), .2, 1)
t.links.new(ramp(t, noise(t, 18, 7, .7), [(.3, g(.13)), (.75, g(.38))]), b.inputs['Roughness'])
guard, t, b = material('wind guard', (.5, .49, .47), .36, 1)
t.links.new(ramp(t, noise(t, 7, 9, .75), [(.25, (.24, .19, .15)), (.42, (.52, .5, .47)), (.75, (.68, .67, .65))]), b.inputs['Base Color'])
t.links.new(ramp(t, noise(t, 30, 6, .7), [(.3, g(.26)), (.75, g(.5))]), b.inputs['Roughness'])
bump(t, b, noise(t, 300, 2, .5, (1, 1, .03)), .08, .0003); bump(t, b, noise(t, 5, 2), .3, .002)
grip, t, b = material('black grip', (.012, .012, .013), .42, 0)
bump(t, b, noise(t, 900, 2), .12, .0003)
bamboo, t, b = material('bamboo', (.72, .55, .33), .55, 0, Subsurface_Weight=.05, Subsurface_Scale=.001)
t.links.new(ramp(t, noise(t, 60, 5, .6, (1, 1, .05)), [(.3, (.60, .44, .20)), (.7, (.80, .67, .40))]), b.inputs['Base Color'])
cake, t, b = material('fish cake', (.72, .5, .25), .47, 0, Subsurface_Weight=.25, Subsurface_Scale=.004, Coat_Weight=.16, Coat_Roughness=.25)
b.inputs['Subsurface Radius'].default_value = (1, .55, .25)
skin = ramp(t, noise(t, 38, 9, .68), [(.32, (.33, .16, .04)), (.44, (.55, .345, .12)), (.66, (.72, .52, .25))])
t.links.new(skin, b.inputs['Base Color'])
bump(t, b, noise(t, 150, 8, .75), .8, .0018); bump(t, b, noise(t, 620, 3), .25, .0004)
# Bitten face: pale, moist inside.
inside, t, b = material('fish cake inside', (.86, .74, .54), .5, 0, Subsurface_Weight=.4, Subsurface_Scale=.006)
bump(t, b, noise(t, 420, 5, .8), .7, .0012)
broth, t, b = material('broth', (.36, .2, .055), .05, 0, Coat_Weight=.6, Coat_Roughness=.03)
bump(t, b, noise(t, 26, 3), .25, .002)
leek, t, b = material('spring onion', (.18, .36, .05), .4, 0, Subsurface_Weight=.2, Subsurface_Scale=.003)
ember, t, b = material('burner glow', (0, 0, 0), .5); b.inputs['Emission Color'].default_value = (1, .33, .07, 1); b.inputs['Emission Strength'].default_value = 5
asphalt, t, b = material('asphalt', (.1, .094, .088), .9)
t.links.new(ramp(t, noise(t, 160, 4, .8), [(.35, g(.045)), (.7, (.17, .16, .15))]), b.inputs['Base Color'])

# ---------- geometry helpers ----------
def mesh(name, verts, faces, mat, smooth=True, parent=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = parent
    return o
def lathe(name, profile, mat, parent, n=128, sub=2):
    v, f = [], []
    for r, z in profile:
        for i in range(n):
            a = 2 * math.pi * i / n; v.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n; f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    o = mesh(name, v, f, mat, parent=parent)
    m = o.modifiers.new('sub', 'SUBSURF'); m.render_levels = m.levels = sub
    return o
def spline(points, n):
    """Catmull-Rom through the points."""
    p = [Vector(q) for q in points]; p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]; out = []
    for s in np.linspace(0, len(points) - 1, n):
        i = min(int(s), len(points) - 2); u = s - i; a, b_, c, d = p[i:i + 4]
        out.append(.5 * (2 * b_ + (c - a) * u + (2 * a - 5 * b_ + 4 * c - d) * u * u + (3 * b_ - a - 3 * c + d) * u ** 3))
    return out
def sweep(name, points, section, mat, parent, n=64, side=Vector((0, 1, 0)), m=28, caps=True):
    """section(s, angle) gives the (along normal, along side) offset."""
    path = spline(points, n); v, f = [], []
    for i, p in enumerate(path):
        d = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        w = (side - d * side.dot(d)).normalized(); u = d.cross(w)
        for k in range(m):
            x, y = section(i / (n - 1), 2 * math.pi * k / m); v.append(p + u * x + w * y)
    for i in range(n - 1):
        for k in range(m):
            q = (k + 1) % m; f.append((i * m + k, i * m + q, (i + 1) * m + q, (i + 1) * m + k))
    if caps: f += [tuple(range(m - 1, -1, -1)), tuple(range((n - 1) * m, n * m))]
    return mesh(name, v, f, mat, parent=parent)
def superellipse(a, b, e=.5):
    sg = lambda x: math.copysign(abs(x) ** e, x)
    return lambda s, t: (a * sg(math.cos(t)), b * sg(math.sin(t)))

# ---------- kettle ----------
KETTLE = Vector((.190, .88, 0))
pot = bpy.data.objects.new('kettle', None); col.objects.link(pot); pot.location = KETTLE
body = lathe('dome', [(.1500, .1370), (.1525, .1385), (.1525, .1425), (.1500, .1440), (.1490, .1470), (.1470, .1570), (.1420, .1680),
    (.1330, .1795), (.1215, .1890), (.1110, .1950), (.1030, .1980), (.0985, .1995), (.0965, .2020), (.0962, .2085), (.0975, .2105),
    (.0970, .2125), (.0945, .2130), (.0928, .2110), (.0925, .2040), (.0935, .1970), (.1080, .1850), (.1300, .1660), (.1400, .1450), (.1380, .0900), (.1200, .0700), (0, .0690)], polished, pot)
lathe('lower body', [(0, .055), (.085, .055), (.105, .058), (.122, .068), (.136, .088), (.1445, .112), (.1480, .130), (.1495, .1375), (.146, .139)], sooty, pot)
lathe('broth', [(0, .1660), (.06, .1660), (.12, .1660)], broth, pot, sub=0)
rnd = random.Random(4)
for i in range(16):
    a, r = rnd.uniform(0, 6.28), .084 * math.sqrt(rnd.random()); s = rnd.uniform(.0028, .0045)
    o = lathe('onion', [(s * .55, 0), (s, 0), (s, .0022), (s * .55, .0022), (s * .55, 0)], leek, pot, 20, 1)
    o.location = (r * math.cos(a), r * math.sin(a), .1655); o.rotation_euler = (rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), 0)
# Burner under the kettle, mostly hidden by the guard.
lathe('burner', [(0, .03), (.05, .03), (.052, .026), (.05, .0), (0, 0)], sooty, pot)
lathe('flame', [(.046, .0315), (.052, .045), (.049, .0315)], ember, pot)

# Grip and straps: left end further back, right end nearer, as in the photo.
hold = bpy.data.objects.new('handle', None); col.objects.link(hold); hold.parent = pot; hold.rotation_euler = (math.radians(22), 0, math.radians(-24))
hold.location.z = .1935
strap = superellipse(.0011, .0095, .35)
HANDLE = [sweep('left strap', [(-.1135, 0, .1935), (-.1170, 0, .2080), (-.1270, 0, .2260), (-.1370, 0, .2480), (-.1390, 0, .2720), (-.1330, 0, .2900)], strap, polished, hold),
    sweep('right strap', [(.1135, 0, .1935), (.1190, 0, .2080), (.1330, 0, .2280), (.1430, 0, .2540), (.1400, 0, .2850), (.1230, 0, .3100), (.1000, 0, .3220)], strap, sooty, hold)]
def grip_section(s, t):
    k = min(1, math.sqrt(max(0, 1 - (1 - min(1, s / .06)) ** 2)) + .02) * min(1, math.sqrt(max(0, 1 - (1 - min(1, (1 - s) / .025)) ** 2)) * .6 + .42)
    return ((.0118 + .0022 * math.cos(s * 6.28 * 1.5)) * k * math.cos(t), .0148 * k * math.sin(t))
HANDLE.append(sweep('grip', [(-.1310, 0, .2780), (-.1350, 0, .2960), (-.1180, 0, .3190), (-.0800, 0, .3330), (-.0300, 0, .3370), (.0200, 0, .3360), (.0650, 0, .3300), (.1010, 0, .3200), (.1180, 0, .3130)], grip_section, grip, hold, 110, m=40))
for side in (-1, 1):
    plate = mesh('bracket', [(x, y, 0) for x, y in [(-.010, -.016), (.010, -.016), (.010, .016), (-.010, .016)]], [(0, 1, 2, 3)], polished, parent=hold)
    plate.location = (side * .1170, 0, .1935); plate.rotation_euler.y = side * math.radians(38)
    for k, md in (('s', plate.modifiers.new('solid', 'SOLIDIFY')), ('b', plate.modifiers.new('bevel', 'BEVEL'))):
        if k == 's': md.thickness = .0016; md.offset = 1
        else: md.width = .0007; md.segments = 2
    HANDLE.append(plate)
    for y in (-.0115, .0115):
        r = lathe('rivet', [(0, .0032), (.0022, .0029), (.0038, .0016), (.0042, 0)], polished, hold, 24)
        r.location = (side * .1180, y, .1942); r.rotation_euler.y = side * math.radians(38); HANDLE.append(r)
for o in HANDLE: o.location.z -= .1935
# Spout with its flap, towards the camera on the right.
nose = bpy.data.objects.new('spout', None); col.objects.link(nose); nose.parent = pot; nose.rotation_euler.z = math.radians(-20)
def tube(s, t):
    r = .0290 - .0135 * min(1, s * 1.35) ** .8; return r * math.cos(t), r * math.sin(t)
sweep('spout tube', [(.118, 0, .098), (.150, 0, .099), (.176, 0, .106), (.196, 0, .126), (.212, 0, .152), (.234, 0, .170), (.256, 0, .179)], tube, spoutsteel, nose, 80, m=40, caps=False)
flap = lathe('flap', [(0, .0030), (.0120, .0028), (.0185, .0020), (.0205, 0), (.0185, -.0012), (0, -.0012)], polished, nose, 48)
flap.location = (.259, 0, .1895); flap.rotation_euler.y = math.radians(-20); flap.scale = (1.35, 1.1, 1)
lathe('spout collar', [(.0165, -.003), (.0178, -.0025), (.0178, .0025), (.0165, .003)], polished, nose, 40).matrix_local = Matrix.Translation((.238, 0, .1715)) @ Matrix.Rotation(math.radians(66), 4, 'Y')

# Folding wind guard around the back and the front left.
W, H, angle = .094, .104, math.radians(196)
p = Vector((-.212, .100, 0)); heading = math.radians(-96)
for i in range(7):
    d = Vector((math.cos(heading), math.sin(heading), 0)); mid = p + d * W / 2
    wave = [0, .004, 0]
    panel = mesh('guard panel', [(-W / 2 + .0015, 0, .004), (W / 2 - .0015, 0, .004), (W / 2 - .0015, 0, H - .004), (W / 2 - .006, 0, H), (-W / 2 + .006, 0, H), (-W / 2 + .0015, 0, H - .004)], [(0, 1, 2, 3, 4, 5)], guard, False, pot)
    panel.location = mid; panel.rotation_euler.z = heading
    md = panel.modifiers.new('solid', 'SOLIDIFY'); md.thickness = .0011
    md = panel.modifiers.new('bevel', 'BEVEL'); md.width = .0004; md.segments = 2
    hinge = lathe('hinge', [(0, H - .006), (.0021, H - .006), (.0021, .006), (0, .006)], guard, pot, 16, 0); hinge.location = p + d * W
    p = p + d * W; heading += math.radians([30, 30, 26, 24, 28, 34, 34][i])

# ---------- skewers ----------
def skewer(i, rnd):
    root = bpy.data.objects.new(f'skewer{i}', None); col.objects.link(root); root.parent = pot
    layers, a, gap, th = rnd.choice([3, 3, 4]), rnd.uniform(.0215, .0245), .0084, .0058
    line = []
    for l in range(layers):
        y = (l - (layers - 1) / 2) * gap; s = 1 if l % 2 == 0 else -1
        w = a * rnd.uniform(.9, 1.04)
        line += [Vector((s * x, y + .0009 * math.sin(x * 190 + l + i))) for x in np.linspace(-w, w, 22)]
        if l < layers - 1:
            cx, cy = s * w, y + gap / 2
            line += [Vector((cx + s * gap * .62 * math.cos(q), cy + gap / 2 * math.sin(q))) for q in np.linspace(-1.35, 1.35, 9)]
    n = len(line); rows = 30; h = rnd.uniform(.066, .076); verts = []; faces = []
    ph = [rnd.uniform(0, 6.28) for _ in range(5)]
    ring = 2 * n
    for r in range(rows):
        z = r / (rows - 1); edge = min(z, 1 - z) * h / (th * .55); k = math.sqrt(max(0, 1 - (1 - min(1, edge)) ** 2)) * .93 + .07
        taper = 1 - .10 * (z - .45) ** 2 + .05 * math.sin(z * 5 + ph[0])
        for side in (1, -1):
            order = range(n) if side == 1 else range(n - 1, -1, -1)
            for j in order:
                d = (line[min(j + 1, n - 1)] - line[max(j - 1, 0)]).normalized(); nrm = Vector((-d.y, d.x))
                e = min(j, n - 1 - j) / 3.; round_ = math.sqrt(max(0, 1 - (1 - min(1, e)) ** 2)) * .85 + .15
                q = line[j] * taper + nrm * side * th / 2 * k * round_
                u = j / n
                up = h * z + (.0026 * math.sin(u * 17 + ph[1]) + .0018 * math.sin(u * 41 + ph[2])) * (2 * z - 1)
                bend = .0035 * math.sin(z * 3 + ph[3]) + .05 * q.x * q.x / .024
                verts.append((q.x + .0014 * math.sin(z * 9 + ph[4]), q.y + bend, up))
    for r in range(rows - 1):
        for j in range(ring):
            q = (j + 1) % ring; faces.append((r * ring + j, r * ring + q, (r + 1) * ring + q, (r + 1) * ring + j))
    for j in range(n - 1):
        faces.append((j + 1, j, ring - 1 - j, ring - 2 - j)); o = (rows - 1) * ring
        faces.append((o + j, o + j + 1, o + ring - 2 - j, o + ring - 1 - j))
    pad = mesh('pad', verts, faces, cake, parent=root); pad.location.z = -.012
    md = pad.modifiers.new('sub', 'SUBSURF'); md.levels = md.render_levels = 1
    tex = bpy.data.textures.new('lumps', 'CLOUDS'); tex.noise_scale = .012
    md = pad.modifiers.new('lumps', 'DISPLACE'); md.texture = tex; md.strength = .0022; md.texture_coords = 'GLOBAL'
    L = rnd.uniform(.235, .262)
    stick = lathe('stick', [(0, -.018), (.0016, -.018), (.0019, -.016), (.0019, L - .001), (.0016, L), (0, L)], bamboo, root, 14, 0)
    # A bite out of the lower corner: a prism with scalloped tooth marks.
    edge, out = [(-.017, -.030), (-.015, -.004), (-.005, .007), (.005, .013), (.011, .024), (.022, .032), (.036, .034)], []
    for (x0, z0), (x1, z1) in zip(edge, edge[1:]):
        for q in np.linspace(0, 1, 9)[:-1]:
            lift = .0028 * math.sin(math.pi * q); dx, dz = x1 - x0, z1 - z0; l = math.hypot(dx, dz)
            out.append((x0 + dx * q - dz / l * lift, z0 + dz * q + dx / l * lift))
    out += [edge[-1], (.06, .034), (.06, -.04), (-.017, -.04)]; n = len(out)
    bite = mesh('bite', [(x, y, z) for y in (-.05, .05) for x, z in out], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)], inside, False, root)
    bite.hide_render = True; bites = [bite]
    return dict(root=root, pad=pad, stick=stick, bites=bites)
rnd = random.Random(11)
spots = []
for k in range(7):
    q = math.radians(-90 + 360 / 7 * k + 8); spots.append((.0640 * math.cos(q), .0640 * math.sin(q), q + math.pi / 2, rnd.uniform(.04, .24), rnd.uniform(-.22, .22)))
spots += [(-.026, .010, .5, -.25, -.16), (.026, -.010, -.35, -.3, .2), (.004, .030, .2, -.2, .1)]
# Nearest first: each one that leaves was in front of the rest.
spots.sort(key=lambda s: s[1] + .0001 * s[0])
skewers = []
for i, (x, y, turn, lean_in, lean_side) in enumerate(spots):
    s = skewer(i, rnd); s['root'].location = (x, y, .180 + rnd.uniform(-.005, .008))
    # Sticks lean towards the middle and cross each other there.
    radial = Vector((-x, -y, 0)); tilt = Quaternion((0, 0, 1), turn + rnd.uniform(-.35, .35))
    axis = Vector((0, 0, 1)).cross(radial.normalized()) if radial.length > .001 else Vector((1, 0, 0))
    s['root'].rotation_mode = 'QUATERNION'
    s['root'].rotation_quaternion = Quaternion(axis, lean_in + .13) @ Quaternion(radial.normalized() if radial.length > .001 else (0, 1, 0), lean_side) @ tilt
    skewers.append(s)

# ---------- light and camera ----------
def linear(name):
    from PIL import Image
    a = np.asarray(Image.open(f'{SRC}/{name}.png').convert('RGB'), np.float32) / 255
    h, w = a.shape[:2]; a = a[:, (w - h) // 2:(w + h) // 2]; return np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
faces = [linear(n) for n in ('f0', 'f1', 'f2', 'f3', 'fu')]; N = faces[0].shape[0]
EW, EH = 2048, 1024
lon = (np.arange(EW) + .5) / EW * 2 * np.pi - np.pi; lat = (np.arange(EH) + .5) / EH * np.pi - np.pi / 2
lon, lat = np.meshgrid(lon, lat)
dx, dy, dz = np.cos(lat) * np.sin(lon), np.cos(lat) * np.cos(lon), np.sin(lat)
env = np.zeros((EH, EW, 3), np.float32); best = np.full((EH, EW), -9.)
for f, (fw, rt, up) in zip(faces, [((0, 1, 0), (1, 0, 0), (0, 0, 1)), ((1, 0, 0), (0, -1, 0), (0, 0, 1)), ((0, -1, 0), (-1, 0, 0), (0, 0, 1)), ((-1, 0, 0), (0, 1, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0), (0, -1, 0))]):
    d = [dx * v[0] + dy * v[1] + dz * v[2] for v in (fw, rt, up)]; ok = d[0] > best
    u = np.clip((d[1] / np.maximum(d[0], 1e-6) * .5 + .5) * N, 0, N - 1).astype(int); v = np.clip((.5 - d[2] / np.maximum(d[0], 1e-6) * .5) * N, 0, N - 1).astype(int)
    env[ok] = f[v, u][ok]; best = np.maximum(best, d[0])
env[dz < -.01] *= .8
lum = env.max(2, keepdims=True); env *= 1 + 2.2 * np.clip(lum - .62, 0, 1)   # give clouds and the evening glow back some range
# Evening warmth near the sun, the same grade as the backdrop gets.
glow = np.clip(dy * .97 - dx * .165 + dz * .1, 0, 1)[..., None] ** 7; env += glow * np.array([1., .5, .2]) * 1.5 * (dz[..., None] > 0)
img = bpy.data.images.new('env', EW, EH, float_buffer=True, alpha=False); img.colorspace_settings.name = 'Linear Rec.709'
img.pixels.foreach_set(np.dstack([env, np.ones((EH, EW), np.float32)]).astype(np.float32).ravel()); img.pack()
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; t = w.node_tree
e = node(t, 'ShaderNodeTexEnvironment'); e.image = img; mp = node(t, 'ShaderNodeMapping'); tc = node(t, 'ShaderNodeTexCoord')
# Blender's equirect centre looks along -X... turn it so that the middle is +Y.
mp.inputs['Rotation'].default_value = (0, 0, math.radians(90)); mp.vector_type = 'POINT'
t.links.new(tc.outputs['Generated'], mp.inputs[0]); t.links.new(mp.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], t.nodes['Background'].inputs[0]); t.nodes['Background'].inputs[1].default_value = 1.25
def sun(az, el, power, color, size):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.color = color; l.angle = math.radians(size); o = bpy.data.objects.new('sun', l); col.objects.link(o)
    a, q = math.radians(az), math.radians(el); d = Vector((math.sin(a) * math.cos(q), math.cos(a) * math.cos(q), math.sin(q))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); return o
sun(-16, 15, 4.2, (1, .72, .44), 1.2)
ground = mesh('ground', [(-6, -4, 0), (6, -4, 0), (6, 9, 0), (-6, 9, 0)], [(0, 1, 2, 3)], asphalt, False)
cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(46); cam.clip_start = .05
c = bpy.data.objects.new('cam', cam); col.objects.link(c); c.location = (0, 0, .55); c.rotation_euler = (math.radians(90 - 14), 0, 0); S.camera = c
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SPP; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .02
S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.seed = 7; S.cycles.max_bounces = 8; S.cycles.sample_clamp_indirect = 6
S.render.film_transparent = True; S.render.resolution_x, S.render.resolution_y = 1920, 1080; S.render.resolution_percentage = SCALE; S.render.use_persistent_data = True
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = .45
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.color_depth = '8'
S.render.use_border = True; S.render.use_crop_to_border = False

KET = [o for o in col.all_objects if o.type == 'MESH' and o is not ground and not any(o in (s['pad'], s['stick'], *s['bites']) for s in skewers)]
def boolean(s, on):
    for m in [m for m in s['pad'].modifiers if m.type in ('BOOLEAN', 'REMESH')]: s['pad'].modifiers.remove(m)
    if on:
        # One closed skin first: the folded layers touch each other.
        m = s['pad'].modifiers.new('skin', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .0008; m.use_smooth_shade = True
        for o in s['bites']:
            m = s['pad'].modifiers.new('bite', 'BOOLEAN'); m.object = o; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.material_mode = 'TRANSFER'
def render(job):
    kind, k = job[0], int(job[1:] or 0) if job != 'shadow' else 0
    alone = job[0] in 'bst' and job != 'shadow'
    for o in KET: o.hide_render = False; o.visible_camera = not alone; o.is_holdout = False
    for i, s in enumerate(skewers):
        inside_ = (kind == 'k' and i >= COUNT - k) or (alone and i == k)
        s['pad'].hide_render = not inside_ or kind == 't'; s['stick'].hide_render = not inside_
        boolean(s, kind == 'b' and i == k)
    for o in KET: o.hide_render = alone
    ground.visible_camera = False; ground.is_shadow_catcher = False
    if job == 'shadow':
        ground.visible_camera = True; ground.is_shadow_catcher = True
        for o in KET: o.visible_camera = False
        for s in skewers: s['pad'].hide_render = s['stick'].hide_render = False; s['pad'].visible_camera = s['stick'].visible_camera = False
    else:
        for s in skewers: s['pad'].visible_camera = s['stick'].visible_camera = True
    b_ = (.3, 1, 0, .5) if job == 'shadow' else (.44, .90, 0, .68)
    if job[0] == 'k' and job not in ('k0',): b_ = (.50, .80, .20, .68)
    S.cycles.samples = SPP // 2 if job == 'shadow' else SPP
    S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = b_
    S.render.filepath = f'{OUT}/{job}.png'; bpy.ops.render.render(write_still=True); print('DONE', job, flush=True)
for job in JOBS.split(','): render(job)
