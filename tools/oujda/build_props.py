"""Blender (bpy) street furniture + trees -> props_raw.glb   (python build_props.py <work dir>; leaf.png from leaf_sheet.py and bark.jpg from bark.py have to be there)"""
import sys, math, random
import numpy as np, bpy
from PIL import Image, ImageDraw
WORK = sys.argv[1]; rng = random.Random(7); lin = lambda c: tuple(((v + .055) / 1.055) ** 2.4 for v in c)
# leaf sheet: left = four twig cards, right = palm frond; bark sheet: left = palm, right = tree, both repeat upwards
bpy.ops.wm.read_factory_settings(use_empty=True)
solid = bpy.data.materials.new("solid"); leaf = bpy.data.materials.new("leaf"); leaf.use_nodes = True; nt = leaf.node_tree; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = bpy.data.images.load(f"{WORK}/leaf.png"); bs = nt.nodes["Principled BSDF"]
nt.links.new(tx.outputs[0], bs.inputs["Base Color"]); nt.links.new(tx.outputs[1], bs.inputs["Alpha"]); light = bpy.data.materials.new("light"); bark = bpy.data.materials.new("bark"); bark.use_nodes = True; tb = bark.node_tree.nodes.new("ShaderNodeTexImage"); tb.image = bpy.data.images.load(f"{WORK}/bark.jpg"); bark.node_tree.links.new(tb.outputs[0], bark.node_tree.nodes["Principled BSDF"].inputs["Base Color"]); tn = bark.node_tree.nodes.new("ShaderNodeTexImage"); tn.image = bpy.data.images.load(f"{WORK}/bark_normal.jpg"); tn.image.colorspace_settings.name = "Non-Color"; nm = bark.node_tree.nodes.new("ShaderNodeNormalMap"); bark.node_tree.links.new(tn.outputs[0], nm.inputs["Color"]); bark.node_tree.links.new(nm.outputs[0], bark.node_tree.nodes["Principled BSDF"].inputs["Normal"])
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
    def trunk(s, pts, rad, side, n=10, tile=1.0, c=(1, 1, 1)):
        """side 0 = palm bark, 1 = tree bark"""
        P = [np.array(p, float) for p in pts]; R = []; v = [0.]
        for i, p in enumerate(P):
            t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t); a = np.cross(t, (0, 0, 1) if abs(t[2]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(t, a); R.append([(tuple(p + rad[i] * (a * math.cos(q) + b * math.sin(q))), tuple(a * math.cos(q) + b * math.sin(q))) for q in np.linspace(0, 2 * math.pi, n + 1)])
            if i: v.append(v[-1] + np.linalg.norm(p - P[i - 1]) / tile)
        U = lambda j: side * .5 + .01 + .48 * (j / n)
        for i in range(len(R) - 1):
            for j in range(n): F = [R[i][j], R[i][j + 1], R[i + 1][j + 1], R[i + 1][j]]; s.q([f[0] for f in F], c, [(U(j), v[i]), (U(j + 1), v[i]), (U(j + 1), v[i + 1]), (U(j), v[i + 1])], 3, [f[1] for f in F])
    def box(s, x, y, z, w, h, d_, c, m=0):
        X, Y, Z = (x - w / 2, x + w / 2), (y, y + h), (z - d_ / 2, z + d_ / 2)
        for f in (((0,0,1),(1,0,1),(1,1,1),(0,1,1)), ((1,0,0),(0,0,0),(0,1,0),(1,1,0)), ((1,0,1),(1,0,0),(1,1,0),(1,1,1)), ((0,0,0),(0,0,1),(0,1,1),(0,1,0)), ((0,1,1),(1,1,1),(1,1,0),(0,1,0)), ((0,0,0),(1,0,0),(1,0,1),(0,0,1))): s.q([(X[a], Y[b], Z[e]) for a, b, e in f], c, None, m)
    def cards(s, c, rx, ry, n, size, tint):
        for _ in range(n):
            t, u = rng.random() * 6.28, rng.uniform(-.75, 1); r = rng.uniform(.62, .95); k = math.sqrt(1 - min(1, u * u) * .98); o = np.array([k * math.cos(t), u, k * math.sin(t)]); p = np.array(c) + o * (rx * r, ry * r, rx * r); a = np.array([rng.gauss(0, 1) for _ in range(3)]); a /= np.linalg.norm(a); b = np.cross(a, o); b /= np.linalg.norm(b) or 1; h = size * rng.uniform(.8, 1.2) / 2; v = .62 + .38 * (u + 1) / 2 + rng.uniform(-.08, .08); nn = o * .85 + np.array((0, .35, 0)); nn /= np.linalg.norm(nn)
            s.q([tuple(p + a * i * h + b * j * h) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], tuple(min(1, q * v) for q in tint), (lambda u0, v0: [(u0, v0), (u0 + .25, v0), (u0 + .25, v0 + .5), (u0, v0 + .5)])(rng.choice((0, .25)), rng.choice((0, .5))), 1, [tuple(nn)] * 4)
    def build(s):
        me = bpy.data.meshes.new(s.n); me.from_pydata([(x, -z, y) for x, y, z in s.v], [], s.f); me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(s.uv, "f4").ravel()); ca = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); ca.data.foreach_set("color", np.column_stack([np.array(s.c, "f4"), np.ones(len(s.v))]).astype("f4").ravel()); me.color_attributes.active_color = ca
        for m in (solid, leaf, light, bark): me.materials.append(m)
        me.polygons.foreach_set("material_index", np.array(s.m, "i4")); me.normals_split_custom_set([(x, -z, y) for x, y, z in s.nr]); o = bpy.data.objects.new(s.n, me); bpy.context.scene.collection.objects.link(o); print(s.n, len(s.v))
BARK = (.42, .34, .26)
def palm(name, near):
    m = M(name); H = 8.4; n = 26 if near else 7
    m.trunk([(.35 * (y / H) ** 2, y, 0) for y in np.linspace(0, H, n)], [(.36 - .10 * min(1, y / .7) - .04 * y / H + (.018 if near and i % 2 else 0)) + (.07 if y > H - .7 else 0) for i, y in enumerate(np.linspace(0, H, n))], 0, 14 if near else 7, 1.5)
    fronds, seg = (46, 7) if near else (24, 4)
    for k in range(fronds):
        f = k / fronds; a = k * 2.39996; el = 1.25 - 2.15 * f; L = (3.1 + .5 * math.sin(f * 3.1)) * rng.uniform(.92, 1.08); dr = np.array([math.cos(a), 0, math.sin(a)]); sd = np.array([-math.sin(a), 0, math.cos(a)]); p = np.array([.35, H - .05, 0.0]) + dr * .12; pts = [p]; e = el + .25; dead = f > .86
        for i in range(seg): p = p + (dr * math.cos(e) + np.array([0, math.sin(e), 0])) * L / seg; pts.append(p); e -= (1.25 - .45 * f) / seg * (1.2 if el > 0 else .6)
        g = rng.uniform(.86, 1.12)
        for i in range(seg):
            t = pts[i + 1] - pts[i]; t /= np.linalg.norm(t); up = np.cross(sd, t); up = up if up[1] > 0 else -up
            for s_ in (1, -1):
                w = .78; dn = -up * .34; u0, u1 = i / seg, (i + 1) / seg                     # the two halves of a leaf stand in a V
                m.q([tuple(q) for q in (pts[i], pts[i + 1], pts[i + 1] + (sd * s_ - dn) * w, pts[i] + (sd * s_ - dn) * w)], tuple(v * g for v in ((.86, .70, .44) if dead else (1.0, 1.0, .92))), [(.75, u0), (.75, u1), (.75 + s_ * .245, u1), (.75 + s_ * .245, u0)], 1, [tuple(up * .8 + np.array((0, .5, 0)))] * 4)
    m.build()
def crown(m, c, rx, ry, clumps, per, size, tint, near):       # many small clumps, so the outline is broken like a real tree
    for k in range(clumps):
        t = k * 2.4 + rng.uniform(-.3, .3); u = 1 - 1.55 * (k + .5) / clumps; q = math.sqrt(max(0, 1 - u * u)); r = rng.uniform(.56, .84); p = (c[0] + rx * r * q * math.cos(t), c[1] + ry * r * u, c[2] + rx * r * q * math.sin(t)); w = rng.uniform(.86, 1.10)
        if near or k % 3 == 0: m.trunk([(0, c[1] - ry * 1.0, 0), (p[0] * .5 + rng.uniform(-.1, .1), (c[1] - ry * 1.0 + p[1]) / 2 + .1, p[2] * .5 + rng.uniform(-.1, .1)), p], [.085, .045, .015], 1, 6 if near else 3, 1.2)
        m.cards(p, rx * .46, ry * .48, per, size, tuple(v * w * (.84 + .16 * u) for v in tint))
def tree(name, near):
    m = M(name); S_ = 12 if near else 7
    if name.startswith("ficus"): m.trunk([(0, 0, 0), (.02, .25, 0), (.03, 1.2, 0), (0, 2.1, .03), (0, 2.6, .05)], [.29, .2, .165, .15, .11], 1, S_, 1.2); crown(m, (0, 4.0, 0), 2.15, 1.6, 34 if near else 24, 24 if near else 9, 1.02 if near else 1.42, (1, 1, .95), near)
    else: m.trunk([(0, 0, 0), (.04, .22, 0), (.15, .8, .05), (-.05, 1.75, 0)], [.42, .31, .22, .16], 1, S_, 1.2, (.92, .92, .92)); crown(m, (0, 2.9, 0), 2.0, 1.2, 28 if near else 20, 20 if near else 8, .92 if near else 1.28, (1.10, 1.06, 1.25), near)
    m.build()
for near in (True, False):
    for n in ("palm", "ficus", "olive"): (palm if n == "palm" else tree)(n + ("_near" if near else ""), near)
m = M("bush"); [m.cards((x, .58, 0), .24, .26, 9, .62, (1.05, 1.1, .95)) for x in (-.28, 0, .28)]; m.build()
G = (.16, .19, .20)
m = M("lamp"); m.tube([(0, 0, 0), (0, .9, 0)], [.13, .1], G, 8); m.tube([(0, .9, 0), (0, 7.0, 0), (.25, 7.5, 0), (1.6, 7.75, 0)], [.07, .055, .05, .04], G, 7); m.box(1.75, 7.68, 0, .75, .12, .28, (.2, .22, .23)); m.box(1.78, 7.65, 0, .6, .03, .2, (1, .9, .7), 2); m.build()
m = M("signal"); m.tube([(0, 0, 0), (0, 3.4, 0)], [.07, .06], (.24, .26, .26), 7); m.box(0, 2.35, .14, .34, 1.02, .22, (.07, .08, .08)); m.box(0, 2.3, .02, .5, 1.12, .03, (.85, .85, .82)); [m.box(0, 2.62 + k * .3 - .1 + .02, .27, .02, .02, .02, (.1, .1, .1)) for k in range(3)]; m.build()
m = M("bench"); [m.box(0, .42, -.18 + i * .15, 1.8, .05, .12, (.45, .29, .17)) for i in range(4)]; [m.box(0, .62 + i * .17, -.29, 1.8, .12, .04, (.45, .29, .17)) for i in range(2)]; [m.box(x, 0, 0, .07, .45, .5, G) for x in (-.75, .75)]; [m.box(x, .42, -.27, .06, .5, .05, G) for x in (-.75, .75)]; m.build()
m = M("stop"); m.box(0, 2.45, 0, 4.2, .1, 1.6, (.15, .30, .42)); [m.box(x, 0, -.65, .08, 2.45, .08, G) for x in (-1.95, 0, 1.95)]; m.box(0, .5, -.68, 3.9, 1.8, .03, (.60, .72, .76)); m.box(-.3, .45, -.3, 2.6, .06, .4, (.7, .7, .7)); m.box(2.0, .3, .1, .08, 1.9, 1.1, (.86, .52, .22)); m.build()
m = M("cart"); m.box(0, .7, 0, 1.9, .12, 1.0, (.42, .27, .15)); [m.tube([(x, .35, z - .04), (x, .35, z + .04)], [.35, .35], (.1, .1, .1), 12) for x in (-.6, .6) for z in (-.5, .5)]
def fruit(m, x, y, z, r, c, n=5):
    k = rng.uniform(.84, 1.12); c = tuple(min(1, v * k) for v in c); ring = lambda t: [((x + r * math.sin(t) * math.cos(a), y - r * math.cos(t), z + r * math.sin(t) * math.sin(a)), (math.sin(t) * math.cos(a), -math.cos(t), math.sin(t) * math.sin(a))) for a in np.linspace(0, 6.2832, n + 1)[:-1]]
    R = [ring(t) for t in (1.1, 2.0, 3.0)]
    for A, B in zip(R, R[1:]):
        for i in range(n): j = (i + 1) % n; F = [A[j], A[i], B[i], B[j]]; m.q([f[0] for f in F], c, None, 0, [f[1] for f in F])
GOODS = [(.95, .48, .08), (.80, .12, .10), (.93, .78, .18), (.34, .56, .16), (.42, .16, .34), (.90, .62, .30), (.62, .74, .26), (.86, .30, .12)]
for i in range(4):                                          # shallow crates with a heap of fruit each
    for j in range(2):
        cx, cz = -.69 + i * .46, -.24 + j * .48; w = (.60, .46, .30); m.box(cx, .82, cz - .225, .44, .13, .02, w); m.box(cx, .82, cz + .225, .44, .13, .02, w); m.box(cx - .215, .82, cz, .02, .13, .45, w); m.box(cx + .215, .82, cz, .02, .13, .45, w); m.box(cx, .82, cz, .42, .05, .43, tuple(v * .5 for v in GOODS[i * 2 + j]))
        for u in range(4):
            for v in range(4): e = min(u, 3 - u, v, 3 - v); fruit(m, cx - .15 + u * .10 + rng.uniform(-.01, .01), .90 + e * .055 + rng.uniform(0, .015), cz - .16 + v * .105, .058, GOODS[i * 2 + j])
[m.box(x, .7, z, .05, 1.5, .05, (.4, .3, .2)) for x in (-.9, .9) for z in (-.45, .45)]; [m.q(P[::o], tuple(v * (1 if o > 0 else .7) for v in ((.78, .20, .15) if i % 2 else (.94, .92, .85)))) for o in (1, -1) for i in range(5) for a, b in [(-1 + i * .4, -.6 + i * .4)] for P in ([(a, 2.05, .75), (b, 2.05, .75), (b, 2.36, 0), (a, 2.36, 0)], [(a, 2.36, 0), (b, 2.36, 0), (b, 2.05, -.75), (a, 2.05, -.75)], [(a, 1.90, .76), (b, 1.90, .76), (b, 2.05, .75), (a, 2.05, .75)], [(b, 1.90, -.76), (a, 1.90, -.76), (a, 2.05, -.75), (b, 2.05, -.75)])]; m.build()
m = M("bin"); m.box(0, .12, 0, 1.3, 1.05, .85, (.13, .38, .22)); m.box(0, 1.17, 0, 1.36, .1, .9, (.10, .30, .18)); m.build()
bpy.ops.export_scene.gltf(filepath=f"{WORK}/props_raw.glb", export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_animations=False, export_image_format="WEBP")
