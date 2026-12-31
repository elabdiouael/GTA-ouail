"""Blender (bpy) street furniture + trees -> props_raw.glb   (python build_props.py <work dir>)"""
import sys, math, random
import numpy as np, bpy
from PIL import Image, ImageDraw
WORK = sys.argv[1]; rng = random.Random(7); lin = lambda c: tuple(((v + .055) / 1.055) ** 2.4 for v in c)
# leaf sheet: left = broadleaf cluster, right = palm frond
S = 512; im = Image.new("RGBA", (S * 2, S), (70, 92, 44, 0)); d = ImageDraw.Draw(im)
for _ in range(520):
    r = 225 * math.sqrt(rng.random()); a = rng.random() * 6.28; x, y = 256 + r * math.cos(a), 256 + r * math.sin(a); t = rng.random() * 6.28; l = rng.uniform(16, 30); w = l * .42; v = rng.uniform(.55, 1.25)
    d.polygon([(x + math.cos(t) * l, y + math.sin(t) * l), (x + math.cos(t + 1.57) * w, y + math.sin(t + 1.57) * w), (x - math.cos(t) * l, y - math.sin(t) * l), (x - math.cos(t + 1.57) * w, y - math.sin(t + 1.57) * w)], fill=(int(104 * v), int(138 * v), int(62 * v), 255))
d.line([(S + 256, 0), (S + 256, S)], fill=(128, 128, 70, 255), width=9)
for k in range(54):
    y = 8 + k * 9.3; L = 215 * math.sin(math.pi * (k + 6) / 66) ** .6
    for s in (1, -1): v = rng.uniform(.7, 1.15); d.polygon([(S + 256, y), (S + 256 + s * L, y + 52), (S + 256 + s * L * .9, y + 57), (S + 256, y + 9)], fill=(int(112 * v), int(144 * v), int(68 * v), 255))
im.save(f"{WORK}/leaf.png")
bpy.ops.wm.read_factory_settings(use_empty=True)
solid = bpy.data.materials.new("solid"); leaf = bpy.data.materials.new("leaf"); leaf.use_nodes = True; nt = leaf.node_tree; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = bpy.data.images.load(f"{WORK}/leaf.png"); bs = nt.nodes["Principled BSDF"]
nt.links.new(tx.outputs[0], bs.inputs["Base Color"]); nt.links.new(tx.outputs[1], bs.inputs["Alpha"]); light = bpy.data.materials.new("light")
class M:
    def __init__(s, n): s.n, s.v, s.f, s.uv, s.c, s.m, s.nr = n, [], [], [], [], [], []
    def q(s, p, c=(1, 1, 1), uv=None, m=0, nr=None):
        i = len(s.v); s.v += p; s.f.append(tuple(range(i, i + len(p)))); s.uv += uv or [(0, 0)] * len(p); s.c += [lin(c)] * len(p); s.m.append(m); a, b, d_ = (np.array(x) for x in p[:3]); n = np.cross(b - a, d_ - a); n = n / (np.linalg.norm(n) or 1); s.nr += nr or [tuple(n)] * len(p)
    def tube(s, pts, rad, c, n=7, m=0, cap=True):
        P = [np.array(p, float) for p in pts]; R = []
        for i, p in enumerate(P):
            t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t); a = np.cross(t, (0, 1, 0) if abs(t[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(t, a); R.append([(tuple(p + rad[i] * (a * math.cos(q) + b * math.sin(q))), tuple(a * math.cos(q) + b * math.sin(q))) for q in np.linspace(0, 2 * math.pi, n + 1)[:-1]])
        for i in range(len(R) - 1):
            for j in range(n): k = (j + 1) % n; F = [R[i][j], R[i][k], R[i + 1][k], R[i + 1][j]]; s.q([f[0] for f in F], c if not callable(c) else c(i), None, m, [f[1] for f in F])
        if cap: s.q([r[0] for r in R[-1]], c if not callable(c) else c(len(R) - 1), None, m)
    def box(s, x, y, z, w, h, d_, c, m=0):
        X, Y, Z = (x - w / 2, x + w / 2), (y, y + h), (z - d_ / 2, z + d_ / 2)
        for f in (((0,0,1),(1,0,1),(1,1,1),(0,1,1)), ((1,0,0),(0,0,0),(0,1,0),(1,1,0)), ((1,0,1),(1,0,0),(1,1,0),(1,1,1)), ((0,0,0),(0,0,1),(0,1,1),(0,1,0)), ((0,1,1),(1,1,1),(1,1,0),(0,1,0)), ((0,0,0),(1,0,0),(1,0,1),(0,0,1))): s.q([(X[a], Y[b], Z[e]) for a, b, e in f], c, None, m)
    def cards(s, c, rx, ry, n, size, tint):
        for _ in range(n):
            t, u = rng.random() * 6.28, rng.uniform(-.75, 1); r = rng.uniform(.62, .95); k = math.sqrt(1 - min(1, u * u) * .98); o = np.array([k * math.cos(t), u, k * math.sin(t)]); p = np.array(c) + o * (rx * r, ry * r, rx * r); a = np.array([rng.gauss(0, 1) for _ in range(3)]); a /= np.linalg.norm(a); b = np.cross(a, o); b /= np.linalg.norm(b) or 1; h = size * rng.uniform(.8, 1.2) / 2; v = .62 + .38 * (u + 1) / 2 + rng.uniform(-.08, .08); nn = o * .85 + np.array((0, .35, 0)); nn /= np.linalg.norm(nn)
            s.q([tuple(p + a * i * h + b * j * h) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], tuple(min(1, q * v) for q in tint), [(0, 0), (.5, 0), (.5, 1), (0, 1)], 1, [tuple(nn)] * 4)
    def build(s):
        me = bpy.data.meshes.new(s.n); me.from_pydata([(x, -z, y) for x, y, z in s.v], [], s.f); me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(s.uv, "f4").ravel()); ca = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); ca.data.foreach_set("color", np.column_stack([np.array(s.c, "f4"), np.ones(len(s.v))]).astype("f4").ravel()); me.color_attributes.active_color = ca
        for m in (solid, leaf, light): me.materials.append(m)
        me.polygons.foreach_set("material_index", np.array(s.m, "i4")); me.normals_split_custom_set([(x, -z, y) for x, y, z in s.nr]); o = bpy.data.objects.new(s.n, me); bpy.context.scene.collection.objects.link(o); print(s.n, len(s.v))
BARK = (.42, .34, .26)
m = M("palm"); H = 8.4; m.tube([(.35 * (y / H) ** 2, y, 0) for y in np.linspace(0, H, 10)], [.34 if y < .5 else .25 - .05 * y / H + (.03 if i % 2 else 0) for i, y in enumerate(np.linspace(0, H, 10))], lambda i: (.46, .38, .28) if i % 2 else (.36, .29, .22), 8)
for k in range(24):
    a = k * 2.4; el = .95 - 1.35 * (k / 24); L = 3.3 + rng.uniform(-.3, .3); dr = np.array([math.cos(a), 0, math.sin(a)]); sd = np.array([-math.sin(a), 0, math.cos(a)]); p = np.array([.35, H + .1, 0.0]); pts = [p]; e = el + .35
    for i in range(5): p = p + (dr * math.cos(e) + np.array([0, math.sin(e), 0])) * L / 5; pts.append(p); e -= .34
    for i in range(5):
        for s_ in (1, -1):
            w0, w1 = .8 * math.sin(math.pi * (i + .5) / 6), .8 * math.sin(math.pi * (i + 1.5) / 6); dn = np.array([0, -.35, 0]); u0, u1 = i / 5, (i + 1) / 5
            m.q([tuple(q) for q in (pts[i], pts[i + 1], pts[i + 1] + (sd * s_ + dn) * w1, pts[i] + (sd * s_ + dn) * w0)], (1.0, 1.0, .92) if k < 15 else (.80, .70, .45), [(.75, 1 - u0), (.75, 1 - u1), (.75 + s_ * .245, 1 - u1), (.75 + s_ * .245, 1 - u0)], 1, [(0, .95, .3)] * 4)
m.build()
m = M("ficus"); m.tube([(0, 0, 0), (.03, 1.2, 0), (0, 2.5, .05)], [.2, .15, .13], BARK, 7)
for a in (0, 2.1, 4.2): m.tube([(0, 2.2, 0), (math.cos(a) * .9, 3.5, math.sin(a) * .9)], [.1, .05], BARK, 5, 0, False)
m.cards((0, 4.0, 0), 2.0, 1.55, 62, 1.7, (1, 1, .95)); m.build()
m = M("olive"); m.tube([(0, 0, 0), (.15, .8, .05), (-.05, 1.7, 0)], [.3, .2, .16], (.40, .36, .32), 7)
for a in (.4, 2.5, 4.6): m.tube([(0, 1.5, 0), (math.cos(a) * 1.0, 2.5, math.sin(a) * 1.0)], [.12, .04], (.40, .36, .32), 5, 0, False)
m.cards((0, 2.9, 0), 1.9, 1.15, 46, 1.6, (1.0, 1.0, 1.0)); m.v = m.v; m.c = [(c[0] * 1.15, c[1] * 1.1, c[2] * 1.5) if q else c for c, q in zip(m.c, [m.m[i] for i, f in enumerate(m.f) for _ in f])]; m.build()
G = (.16, .19, .20)
m = M("lamp"); m.tube([(0, 0, 0), (0, .9, 0)], [.13, .1], G, 8); m.tube([(0, .9, 0), (0, 7.0, 0), (.25, 7.5, 0), (1.6, 7.75, 0)], [.07, .055, .05, .04], G, 7); m.box(1.75, 7.68, 0, .75, .12, .28, (.2, .22, .23)); m.box(1.78, 7.65, 0, .6, .03, .2, (1, .9, .7), 2); m.build()
m = M("signal"); m.tube([(0, 0, 0), (0, 3.4, 0)], [.07, .06], (.24, .26, .26), 7); m.box(0, 2.35, .14, .34, 1.02, .22, (.07, .08, .08)); m.box(0, 2.3, .02, .5, 1.12, .03, (.85, .85, .82)); [m.box(0, 2.62 + k * .3 - .1 + .02, .27, .02, .02, .02, (.1, .1, .1)) for k in range(3)]; m.build()
m = M("bench"); [m.box(0, .42, -.18 + i * .15, 1.8, .05, .12, (.45, .29, .17)) for i in range(4)]; [m.box(0, .62 + i * .17, -.29, 1.8, .12, .04, (.45, .29, .17)) for i in range(2)]; [m.box(x, 0, 0, .07, .45, .5, G) for x in (-.75, .75)]; [m.box(x, .42, -.27, .06, .5, .05, G) for x in (-.75, .75)]; m.build()
m = M("stop"); m.box(0, 2.45, 0, 4.2, .1, 1.6, (.15, .30, .42)); [m.box(x, 0, -.65, .08, 2.45, .08, G) for x in (-1.95, 0, 1.95)]; m.box(0, .5, -.68, 3.9, 1.8, .03, (.60, .72, .76)); m.box(-.3, .45, -.3, 2.6, .06, .4, (.7, .7, .7)); m.box(2.0, .3, .1, .08, 1.9, 1.1, (.86, .52, .22)); m.build()
m = M("cart"); m.box(0, .7, 0, 1.9, .12, 1.0, (.42, .27, .15)); [m.tube([(x, .35, z - .04), (x, .35, z + .04)], [.35, .35], (.1, .1, .1), 12) for x in (-.6, .6) for z in (-.5, .5)]
for i in range(6):
    for j in range(3): m.box(-.75 + i * .3, .82, -.32 + j * .32, .26, .12 + .05 * ((i + j) % 3), .28, [(.95, .55, .12), (.85, .2, .14), (.95, .82, .25), (.35, .6, .2)][(i + j) % 4])
[m.box(x, .7, z, .05, 1.5, .05, (.4, .3, .2)) for x in (-.9, .9) for z in (-.45, .45)]; [m.box(-.8 + i * .4, 2.2, 0, .4, .04, 1.4, (.80, .22, .16) if i % 2 else (.95, .93, .86)) for i in range(5)]; m.build()
m = M("bin"); m.box(0, .12, 0, 1.3, 1.05, .85, (.13, .38, .22)); m.box(0, 1.17, 0, 1.36, .1, .9, (.10, .30, .18)); m.build()
bpy.ops.export_scene.gltf(filepath=f"{WORK}/props_raw.glb", export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_animations=False, export_image_format="WEBP")
