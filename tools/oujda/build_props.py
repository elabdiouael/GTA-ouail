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
# ------------------------------------------------ what the gardens and the back streets need
def column(m, h, r, n, size, tint, y0=.5, tip=.25):           # cypress: a flame of foliage down to the ground
    for k in range(n):
        f = (k + rng.random()) / n; y = y0 + (h - y0) * f; w = r * min(1, .55 + f * 3) * (1 - max(0, f - .35) / .65 * (1 - tip) if f > .35 else 1); a = k * 2.39996; o = np.array([math.cos(a), .25, math.sin(a)]); p = np.array([math.cos(a) * w * .8, y, math.sin(a) * w * .8]); up = np.array([0, 1.0, 0]); sd = np.array([-math.sin(a), 0, math.cos(a)]); sh = size * .5; q = rng.uniform(.8, 1.1)
        u0, v0 = rng.choice((0, .25)), rng.choice((0, .5)); up = up * .95 + np.array([math.cos(a), 0, math.sin(a)]) * .25 * (1 if f < .8 else -.6)
        m.q([tuple(p + sd * i * sh + up * j * sh * 1.25) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], tuple(v * q * (.8 + .25 * f) for v in tint), [(u0, v0), (u0 + .25, v0), (u0 + .25, v0 + .5), (u0, v0 + .5)], 1, [tuple(o)] * 4)
for near in (True, False):
    sf = "_near" if near else ""; T_ = 10 if near else 6
    m = M("cypress" + sf); m.trunk([(0, 0, 0), (0, 1.2, 0), (0, 5, 0)], [.2, .15, .06], 1, T_, 1.2, (.9, .85, .8)); column(m, 9.6, .95, 240 if near else 80, .85 if near else 1.35, (.50, .66, .44)); m.build()
    m = M("pine" + sf); m.trunk([(0, 0, 0), (.1, .3, 0), (.25, 2.2, .1), (.1, 4.6, .2), (.2, 5.9, .1)], [.34, .24, .2, .15, .1], 1, T_, 1.4, (1.05, .86, .72)); crown(m, (.2, 7.1, .1), 2.9, 1.15, 34 if near else 22, 22 if near else 9, 1.0 if near else 1.5, (.62, .80, .52), near); m.build()
    m = M("fanpalm" + sf); H = 5.6; n = 20 if near else 6; m.trunk([(.1 * (y / H), y, 0) for y in np.linspace(0, H, n)], [.27 - .06 * y / H + (.014 if near and i % 2 else 0) + (.10 if y > H - .9 else 0) for i, y in enumerate(np.linspace(0, H, n))], 0, T_ + 2, 1.5)
    for k in range(34 if near else 20):                       # stiff round leaves on stalks
        f = k / (34 if near else 20); a = k * 2.39996; el = 1.35 - 2.1 * f; dr = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)]); sd = np.array([-math.sin(a), 0, math.cos(a)]); up = np.cross(sd, dr); p0 = np.array([.1, H, 0.0]); p1 = p0 + dr * rng.uniform(.8, 1.05); dead = f > .84; g = rng.uniform(.85, 1.1); col = tuple(v * g for v in ((.84, .68, .42) if dead else (.86, 1.0, .82)))
        m.tube([tuple(p0), tuple(p1)], [.018, .012], (.34, .36, .18), 3, 0, False); B_ = 9 if near else 5; R_ = .92
        for i in range(B_):
            t0, t1 = -1.9 + 3.8 * i / B_, -1.9 + 3.8 * (i + 1) / B_; tm = (t0 + t1) / 2; d0, d1, dm = [(dr * math.cos(t) + sd * math.sin(t)) for t in (t0, t1, tm)]; dp = -up * .16 * (1 if i % 2 else .4) + np.array([0, -.10, 0])
            m.q([tuple(p1), tuple(p1 + d0 * R_ * .96 + dp), tuple(p1 + dm * R_ * 1.06 + dp), tuple(p1 + d1 * R_ * .96 + dp)], col, [(.75, .05), (.52, .86), (.75, .99), (.98, .86)], 1, [tuple(up * .8 + np.array((0, .5, 0)))] * 4)
    m.build()
    m = M("orange" + sf); m.trunk([(0, 0, 0), (.02, .9, 0), (0, 1.7, .03)], [.15, .11, .09], 1, T_, 1.2, (.9, .9, .88)); crown(m, (0, 2.75, 0), 1.35, 1.2, 24 if near else 16, 18 if near else 8, .72 if near else 1.05, (.78, .96, .70), near)
    for k in range(46 if near else 16):
        a, u = k * 2.4, 1 - 1.6 * (k + .5) / (46 if near else 16); q = math.sqrt(1 - min(1, u * u)); c_ = (1.28 * q * math.cos(a), 2.72 + 1.1 * u, 1.28 * q * math.sin(a)); r_ = .055 if near else .085
        for s_ in range(4): t0, t1 = s_ * math.pi / 2, (s_ + 1) * math.pi / 2; [m.q([(c_[0] + r_ * math.cos(t0), c_[1], c_[2] + r_ * math.sin(t0)), (c_[0], c_[1] + y_ * r_, c_[2]), (c_[0] + r_ * math.cos(t1), c_[1], c_[2] + r_ * math.sin(t1))][::int(y_)], (.94, .46, .05), None, 0, [(math.cos(t0), 0, math.sin(t0)), (0, y_, 0), (math.cos(t1), 0, math.sin(t1))][::int(y_)]) for y_ in (1, -1)]
    m.build()
    m = M("cube" + sf); m.trunk([(0, 0, 0), (.02, .25, 0), (0, 2.5, 0)], [.24, .16, .13], 1, T_, 1.2, (.95, .93, .9))      # ficus clipped into a box, as along the avenues
    for k in range(520 if near else 130):
        ax = rng.randrange(3); s_ = rng.choice((-1, 1)); p = [rng.uniform(-.92, .92) for _ in range(3)]; p[ax] = s_ * rng.uniform(.86, 1.0); o = np.array([0., 0, 0]); o[ax] = s_; P_ = np.array([p[0] * 1.45, 3.45 + p[1] * 1.0, p[2] * 1.45]); a = np.array([rng.gauss(0, 1) for _ in range(3)]); a -= o * a.dot(o) * .75; a /= np.linalg.norm(a); b = np.cross(o, a); b /= np.linalg.norm(b); h_ = (.27 if near else .5) * rng.uniform(.8, 1.2); u0, v0 = rng.choice((0, .25)), rng.choice((0, .5)); g = rng.uniform(.82, 1.08) * (.72 + .28 * (p[1] * .5 + .5))
        nn = o * .9 + np.array((0, .35, 0)); m.q([tuple(P_ + a * i * h_ + b * j * h_) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], tuple(v * g for v in (.80, .98, .72)), [(u0, v0), (u0 + .25, v0), (u0 + .25, v0 + .5), (u0, v0 + .5)], 1, [tuple(nn)] * 4)
    m.build()
    m = M("euca" + sf); m.trunk([(0, 0, 0), (.06, .4, 0), (.2, 3.0, .1), (-.1, 6.5, .1), (.1, 9.4, 0)], [.40, .28, .23, .16, .07], 1, T_, 1.6, (1.7, 1.6, 1.45))
    for cx, cy, cz, rr in ((.9, 7.0, .3, 1.5), (-1.1, 8.0, -.4, 1.6), (.1, 9.8, .2, 1.8), (.5, 8.6, -1.1, 1.3)):
        for k in range(8 if near else 5): a = k * 2.4; w = rr * .55; m.cards((cx + w * math.cos(a), cy + rng.uniform(-.5, .5), cz + w * math.sin(a)), rr * .55, rr * .6, 15 if near else 6, .95 if near else 1.5, (.78, .92, .80))
        m.trunk([(0, cy - 2.2, 0), (cx * .6, cy - .9, cz * .6), (cx, cy, cz)], [.09, .06, .02], 1, 5 if near else 3, 1.4, (1.6, 1.5, 1.35))
    m.build()
# plants in beds: one module every metre of hedge, clumps of flowers, weeds
def face(m, L_, h, w, n, size, tint):
    for k in range(n):
        side = rng.choice((0, 0, 1, 1, 2)); x = rng.uniform(-L_ / 2, L_ / 2)
        p, o = ((x, rng.uniform(.06, h), w / 2), (0, .2, 1)) if side == 0 else ((x, rng.uniform(.06, h), -w / 2), (0, .2, -1)) if side == 1 else ((x, h, rng.uniform(-w / 2, w / 2)), (0, 1, 0)); o = np.array(o, float); a = np.array([rng.gauss(0, 1) for _ in range(3)]); a -= o * a.dot(o) * .6; a /= np.linalg.norm(a); b = np.cross(o, a); b /= np.linalg.norm(b); g = rng.uniform(.78, 1.1) * (.62 + .38 * p[1] / h); u0, v0 = rng.choice((0, .25)), rng.choice((0, .5)); s_ = size * rng.uniform(.8, 1.2) / 2; nn = o + np.array((0, .4, 0)); m.q([tuple(np.array(p) + a * i * s_ + b * j * s_) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], tuple(v * g for v in tint), [(u0, v0), (u0 + .25, v0), (u0 + .25, v0 + .5), (u0, v0 + .5)], 1, [tuple(nn)] * 4)
m = M("hedge"); face(m, 1.06, .82, .56, 120, .25, (.84, 1.02, .74)); m.build()
m = M("hedgelow"); face(m, .66, .42, .42, 52, .19, (.92, 1.06, .74)); m.build()
for i, cols in enumerate((((.86, .10, .12), (.95, .22, .16)), ((.98, .74, .10), (.98, .52, .08)), ((.94, .34, .60), (.98, .62, .78)), ((.96, .95, .92), (.62, .44, .82)))):
    m = M(f"flower{i}"); m.cards((0, .12, 0), .2, .12, 13, .15, (.92, 1.1, .72))
    for k in range(13):
        a, r_ = k * 2.4, .05 + .20 * math.sqrt(k / 13); x, z = r_ * math.cos(a), r_ * math.sin(a); y = .27 + rng.uniform(-.05, .08); R_ = rng.uniform(.032, .05); tl = np.array((rng.uniform(-.5, .5), 1, rng.uniform(-.5, .5))); tl /= np.linalg.norm(tl); e1 = np.cross(tl, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(e1, tl); c_ = cols[k % 2]; P_ = [tuple(np.array((x, y, z)) + (e1 * math.cos(q) + e2 * math.sin(q)) * R_ * (1 if j % 2 else .55)) for j, q in enumerate(np.linspace(0, -6.2832, 11)[:-1])]
        m.q(P_, tuple(v * rng.uniform(.85, 1.05) for v in c_), None, 0, [tuple(tl)] * 10); m.q([tuple(np.array(p) * .3 + np.array((x, y, z)) * .7 + tl * .006) for p in P_[::2]], (.95, .78, .18), None, 0, [tuple(tl)] * 5); m.q([(x - .004, .05, z), (x + .004, .05, z), (x + .004, y, z), (x - .004, y, z)], (.24, .40, .16))
    m.build()
m = M("tuft")                                                # dry grass of the empty plots
for k in range(26): a, r_ = k * 2.4, .03 + .11 * rng.random(); l_, t_ = rng.uniform(.18, .42), rng.uniform(.1, .5); x, z = r_ * math.cos(a), r_ * math.sin(a); dx, dz = math.cos(a) * t_ * l_, math.sin(a) * t_ * l_; c_ = tuple(v * rng.uniform(.8, 1.1) for v in ((.74, .64, .38) if k % 3 else (.52, .56, .28))); sx, sz = -math.sin(a) * .008, math.cos(a) * .008; m.q([(x - sx, 0, z - sz), (x + sx, 0, z + sz), (x + dx, l_, z + dz)], c_, None, 0, [(0, 1, 0)] * 3); m.q([(x + sx, 0, z + sz), (x - sx, 0, z - sz), (x + dx, l_, z + dz)], c_, None, 0, [(0, 1, 0)] * 3)
m.build()
m = M("weed")                                                # broad leaves in the cracks of the pavement
for k in range(15):
    a, l_, t_ = k * 2.4, rng.uniform(.10, .26), rng.uniform(.35, 1.0); d = np.array((math.cos(a), 0, math.sin(a))); sd = np.array((-math.sin(a), 0, math.cos(a))) * rng.uniform(.012, .026); p0 = d * .01; p1 = d * l_ * t_ * .55 + np.array((0, l_ * .7, 0)); p2 = d * l_ * t_ + np.array((0, l_ * (.95 - .5 * t_), 0)); c_ = tuple(v * rng.uniform(.8, 1.15) for v in ((.30, .42, .16) if k % 4 else (.56, .54, .26)))
    for o in (1, -1): m.q([tuple(p0 - sd * .4), tuple(p0 + sd * .4), tuple(p1 + sd), tuple(p1 - sd)][::o], c_, None, 0, [(0, 1, 0)] * 4); m.q([tuple(p1 - sd), tuple(p1 + sd), tuple(p2)][::o], tuple(v * 1.12 for v in c_), None, 0, [(0, 1, 0)] * 3)
m.build()
m = M("shrub"); m.cards((0, .32, 0), .5, .36, 30, .46, (.86, .88, .62)); m.build()
m = M("grave"); st = (.93, .92, .88); m.box(0, 0, 0, .84, .16, 2.0, (.80, .78, .73)); m.box(0, .16, 0, .66, .22, 1.8, st); m.box(0, .38, 0, .40, .02, 1.5, (.46, .38, .28)); m.box(0, .16, -.92, .58, .74, .1, st); m.box(0, .90, -.92, .36, .12, .1, st); m.box(0, .46, -.866, .42, .34, .01, (.62, .66, .62)); m.box(0, .16, .92, .4, .34, .09, st); m.build()
# posts and lamps
CON = (.66, .64, .60)
m = M("pole"); m.tube([(0, 0, 0), (0, 8.2, 0)], [.17, .10], CON, 8); m.box(0, 7.55, 0, .09, .1, 1.5, (.42, .40, .38)); m.box(0, 6.95, 0, .09, .1, 1.1, (.42, .40, .38))
for z_, y_ in ((-.66, 7.65), (-.22, 7.65), (.22, 7.65), (.66, 7.65), (-.46, 7.05), (.46, 7.05)): m.tube([(0, y_, z_), (0, y_ + .05, z_), (0, y_ + .09, z_), (0, y_ + .15, z_)], [.022, .045, .03, .045], (.36, .20, .13), 7)
m.box(.13, 1.5, 0, .1, .5, .32, (.58, .60, .60)); m.tube([(.12, 2.0, .05), (.11, 5.0, .05), (.09, 7.3, .05)], [.016] * 3, (.12, .12, .13), 4); [m.tube([(0, y_, 0), (0, y_ + .05, 0)], [.165 - y_ * .0085, .165 - y_ * .0085], (.5, .5, .5), 8, 0, False) for y_ in (1.6, 2.4, 6.6)]; m.build()
m = M("armlamp"); m.tube([(0, 6.15, 0), (0, 6.3, .35), (0, 6.5, .8), (0, 6.55, 1.35)], [.032] * 4, (.5, .52, .53), 6); m.tube([(0, 5.7, .1), (0, 6.42, .62)], [.018] * 2, (.5, .52, .53), 5); m.box(0, 6.47, 1.55, .24, .11, .62, (.62, .64, .65)); m.box(0, 6.445, 1.58, .17, .025, .46, (1, .9, .7), 2); m.build()
m = M("walllamp"); DK = (.13, .13, .14); m.tube([(0, 3.1, -.02), (0, 3.28, .2), (0, 3.36, .42), (0, 3.3, .56)], [.016] * 4, DK, 6); m.tube([(0, 2.95, .0), (0, 3.2, .3)], [.012] * 2, DK, 5); m.box(0, 2.9, -.01, .12, .5, .03, DK); [m.box(x, 2.88, .56 + z, .014, .28, .014, DK) for x in (-.085, .085) for z in (-.085, .085)]; m.box(0, 2.86, .56, .2, .025, .2, DK); m.tube([(0, 3.16, .56), (0, 3.2, .56), (0, 3.3, .56)], [.16, .13, .02], DK, 4); m.box(0, 2.9, .56, .1, .2, .1, (1, .88, .66), 2); m.build()
m = M("gardenlamp"); GR = (.10, .17, .15); m.tube([(0, 0, 0), (0, .12, 0), (0, .16, 0), (0, .75, 0), (0, .8, 0), (0, .9, 0), (0, 3.1, 0), (0, 3.2, 0)], [.17, .17, .11, .085, .11, .05, .04, .075], GR, 10)
for s_ in (1, -1): m.tube([(0, 2.85, 0), (s_ * .22, 2.98, 0), (s_ * .42, 2.9, 0), (s_ * .46, 3.05, 0)], [.022] * 4, GR, 6); m.tube([(s_ * .46, 3.05, 0), (s_ * .46, 3.12, 0)], [.05, .09], GR, 8); m.tube([(s_ * .46, 3.12, 0), (s_ * .46, 3.2, 0), (s_ * .46, 3.32, 0), (s_ * .46, 3.42, 0), (s_ * .46, 3.47, 0)], [.08, .14, .16, .11, .03], (1, .93, .8), 10, 2); m.tube([(s_ * .46, 3.46, 0), (s_ * .46, 3.53, 0)], [.06, .01], GR, 8)
m.build()
m = M("parkbench"); IR, WD = (.11, .14, .13), (.46, .28, .15)
for i in range(5): m.box(0, .44 + (.012 if i in (0, 4) else 0), -.2 + i * .1, 1.9, .035, .082, tuple(v * rng.uniform(.88, 1.1) for v in WD))
for i in range(4): a_ = .25; y = .56 + i * .105; z = -.255 - (y - .5) * a_; X = (-.95, .95); c_ = tuple(v * rng.uniform(.88, 1.1) for v in WD); [m.q([(X[0], y, z + o), (X[1], y, z + o), (X[1], y + .085, z + o - .085 * a_), (X[0], y + .085, z + o - .085 * a_)][::d_], c_) for o, d_ in ((.02, 1), (-.015, -1))]; m.q([(X[0], y + .085, z + .02 - .085 * a_), (X[1], y + .085, z + .02 - .085 * a_), (X[1], y + .085, z - .015 - .085 * a_), (X[0], y + .085, z - .015 - .085 * a_)], c_)
for x in (-.78, .78): m.tube([(x, 0, .3), (x, .22, .2), (x, .42, .24)], [.028, .022, .024], IR, 6); m.tube([(x, 0, -.38), (x, .25, -.24), (x, .44, -.24), (x, .98, -.38)], [.028, .022, .024, .016], IR, 6); m.tube([(x, .43, -.24), (x, .43, .24)], [.02, .02], IR, 6); m.tube([(x, .66, -.29), (x, .68, .05), (x, .62, .25), (x, .42, .24)], [.018] * 4, IR, 6)
m.build()
m = M("playground"); RD, BL, YL = (.84, .14, .12), (.12, .34, .70), (.96, .74, .10)
for x in (-2.3, 2.3): [m.tube([(x, 0, z), (x * .96, 2.5, 0)], [.05, .05], BL, 7) for z in (-.9, .9)]                       # swings
m.tube([(-2.3, 2.5, 0), (2.3, 2.5, 0)], [.05, .05], YL, 7)
for cx in (-1.0, 1.0): [m.tube([(cx + d_, 2.5, 0), (cx + d_, .55, .18)], [.008] * 2, (.4, .4, .42), 3, 0, False) for d_ in (-.22, .22)]; m.box(cx, .5, .18, .5, .04, .22, RD)
for x in (4.2, 5.4): [m.tube([(x, 0, z), (x, 2.9, z)], [.06, .06], YL, 7) for z in (-.6, .6)]                              # tower with a slide
m.box(4.8, 1.4, 0, 1.3, .08, 1.3, (.55, .40, .26)); [m.q([(4.1, 2.9, s_ * .75), (5.5, 2.9, s_ * .75), (5.5, 3.6, 0), (4.1, 3.6, 0)][::s_ * d_], RD) for s_ in (1, -1) for d_ in (1, -1)]; [m.box(4.02, .2 + i * .24, 0, .06, .05, .9, (.45, .45, .48)) for i in range(5)]
S_ = [(5.5 + 2.6 * t, 1.46 - 1.2 * t + .12 * math.sin(t * 6.28)) for t in np.linspace(0, 1, 9)]
for (x0, y0), (x1, y1) in zip(S_, S_[1:]): m.q([(x0, y0, .3), (x1, y1, .3), (x1, y1, -.3), (x0, y0, -.3)], BL); m.q([(x0, y0 - .03, -.3), (x1, y1 - .03, -.3), (x1, y1 - .03, .3), (x0, y0 - .03, .3)], BL); [m.q([(x0, y0, z), (x1, y1, z), (x1, y1 + .2, z), (x0, y0 + .2, z)][::d_], RD) for z in (-.3, .3) for d_ in (1, -1)]
m.tube([(-4.6, 0, 0), (-4.6, .55, 0)], [.07, .07], (.4, .4, .42), 8); m.box(-4.6, .55, 0, 3.0, .07, .22, YL); [m.box(x, .62, 0, .05, .3, .3, RD) for x in (-5.7, -3.5)]; m.build()
m = M("kiosk"); GN, CR = (.12, .36, .26), (.90, .86, .76); m.box(0, 0, 0, 2.5, .12, 2.1, (.5, .48, .45)); m.box(0, .12, -.98, 2.4, 2.4, .08, GN); [m.box(x, .12, 0, .08, 2.4, 1.96, GN) for x in (-1.16, 1.16)]; m.box(0, .12, .95, 2.4, .95, .08, GN); m.box(0, 1.07, 1.02, 2.4, .05, .4, (.72, .72, .72)); m.box(0, 2.52, 0, 2.9, .12, 2.5, CR); m.box(0, 2.64, 0, 2.3, .3, 1.9, GN); m.box(0, 2.1, .96, 2.4, .42, .09, CR)
[m.q([(a, 2.5, 1.0), (b, 2.5, 1.0), (b, 2.1, 1.9), (a, 2.1, 1.9)][::d_], (.90, .88, .82) if i % 2 else GN) for i, (a, b) in enumerate([(-1.2 + k * .3, -.9 + k * .3) for k in range(8)]) for d_ in (-1, 1)]
for j in range(4):
    m.box(0, .5 + j * .5, -.82, 2.2, .03, .25, (.7, .68, .62)); [m.box(-1.0 + i * .145, .53 + j * .5, -.8, .12, rng.uniform(.2, .36), .1, rng.choice([RD, BL, YL, (.9, .9, .88), (.2, .55, .3), (.85, .4, .1)])) for i in range(15)]
[m.box(-1.0 + i * .24, 1.12, 1.05, .2, .02, .28, rng.choice([(.9, .9, .88), (.85, .8, .7), RD, BL])) for i in range(9)]; [m.box(s_ * 1.215, .55 + j * .5, -.6 + i * .32, .02, .4, .26, rng.choice([(.9, .9, .88), RD, BL, YL])) for s_ in (-1, 1) for j in range(3) for i in range(4)]; m.build()
# trains of the ONCF
def wheels(m, L_, ax):
    for z in ax:
        m.box(0, .62, z, 2.3, .5, 2.9, (.13, .13, .14))
        for dz in (-.95, .95): [m.tube([(s_ * .76, .78, z + dz), (s_ * .66, .78, z + dz)], [.46, .46], (.22, .20, .19), 14) for s_ in (1, -1)]; m.tube([(.66, .78, z + dz), (-.66, .78, z + dz)], [.07, .07], (.2, .2, .2), 6)
    [m.box(s_ * .87, .95, e * (L_ / 2 + .2), .36, .36, .5, (.16, .16, .17)) for s_ in (1, -1) for e in (1, -1)]; m.box(0, .95, L_ / 2, 2.6, .35, .2, (.2, .2, .21)); m.box(0, .95, -L_ / 2, 2.6, .35, .2, (.2, .2, .21))
def shell(m, L_, prof, col, zs=None, ends=True):
    """body pulled along z; prof: [(x, y)] right half from the bottom up"""
    P_ = [(x, y) for x, y in prof] + [(-x, y) for x, y in reversed(prof)]; z0, z1 = zs or (-L_ / 2, L_ / 2)
    for i in range(len(P_) - 1): (xa, ya), (xb, yb) = P_[i], P_[i + 1]; m.q([(xa, ya, z1), (xa, ya, z0), (xb, yb, z0), (xb, yb, z1)], col(i, (ya + yb) / 2))
    if ends: m.q([(x, y, z1) for x, y in P_], col(0, 2)); m.q([(x, y, z0) for x, y in reversed(P_)], col(0, 2))
PR = [(1.42, 1.1), (1.45, 1.7), (1.45, 2.05), (1.45, 2.9), (1.43, 3.2), (1.2, 3.72), (.7, 3.95), (0, 4.02)]
m = M("loco"); wheels(m, 19, (-5.6, 5.6)); RO, GY, WH = (.74, .17, .10), (.34, .36, .38), (.90, .89, .85); shell(m, 19, PR, lambda i, y: GY if y > 3.3 else WH if 1.8 < y < 2.1 else RO)
for e in (1, -1):
    z = e * 9.52; [m.q([(x0, 2.45, z), (x1, 2.45, z), (x1, 3.3, z), (x0, 3.3, z)][::e], (.07, .09, .11)) for x0, x1 in ((-1.2, -.08), (.08, 1.2))]; [m.box(x, 1.5, e * 9.5, .34, .2, .08, (1, .95, .8), 2) for x in (-.95, .95)]; m.box(0, 3.35, e * 9.5, .3, .16, .08, (1, .95, .8), 2)
    for x in (1.46, -1.46): [m.box(x, 2.3, e * (8.2 - k * 2.3) if k == 0 else e * (6.6 - k * 1.5), .03, .8 if k == 0 else .7, 1.0, (.08, .10, .12) if k == 0 else (.22, .22, .23)) for k in range(4)]
m.box(0, 4.0, 4.5, 1.5, .18, 2.2, (.4, .4, .41)); m.box(0, 4.0, -3, 1.3, .14, 3.4, (.4, .4, .41)); m.build()
m = M("coach"); wheels(m, 24, (-8.6, 8.6)); CO, OR = (.90, .88, .83), (.82, .38, .12); shell(m, 24, PR, lambda i, y: (.55, .56, .57) if y > 3.3 else OR if y < 1.75 or 1.9 < y < 2.0 else CO)
for s_ in (1, -1):
    for k in range(11): m.box(s_ * 1.452, 2.2, -8.6 + k * 1.72, .02, .85, 1.25, (.06, .08, .10)); m.box(s_ * 1.46, 2.9, -8.6 + k * 1.72, .02, .03, 1.3, (.75, .76, .77))
    for e in (1, -1): m.box(s_ * 1.455, 1.25, e * 10.7, .03, 1.95, .8, (.62, .28, .10)); m.box(s_ * 1.475, 2.3, e * 10.7, .02, .7, .5, (.06, .08, .1))
m.build()
m = M("tankwagon"); wheels(m, 14, (-4.4, 4.4)); m.box(0, 1.1, 0, 2.3, .25, 13.6, (.24, .25, .26)); m.tube([(0, 2.55, z) for z in (-6.3, -6.1, -5.6, 5.6, 6.1, 6.3)], [.4, .95, 1.28, 1.28, .95, .4], (.58, .58, .55), 20); m.tube([(0, 3.7, 0), (0, 4.0, 0)], [.4, .36], (.5, .5, .48), 12); [m.box(0, 1.35, z, 2.2, .5, .3, (.24, .25, .26)) for z in (-4, 0, 4)]; [m.box(x, 1.35, 1.0, .04, 2.6, .05, (.3, .3, .3)) for x in (1.3, -1.3)]; m.build()
m = M("goodswagon"); wheels(m, 14, (-4.4, 4.4)); BR = (.40, .22, .15); m.box(0, 1.1, 0, 2.8, .15, 13.6, (.24, .25, .26)); shell(m, 13.6, [(1.4, 1.2), (1.4, 3.1), (1.25, 3.45), (0, 3.65)], lambda i, y: BR if y < 3.2 else (.44, .43, .42)); [m.box(s_ * 1.42, 1.25, -6.4 + k * 1.6, .06, 1.85, .09, tuple(v * .8 for v in BR)) for s_ in (1, -1) for k in range(9)]; [m.box(s_ * 1.44, 1.3, 0, .05, 1.8, 2.6, tuple(v * 1.15 for v in BR)) for s_ in (1, -1)]; m.build()
bpy.ops.export_scene.gltf(filepath=f"{WORK}/props_raw.glb", export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_animations=False, export_image_format="WEBP")
