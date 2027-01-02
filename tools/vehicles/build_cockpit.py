"""Driver's view of a car: dashboard, instruments, steering wheel, console and mirror, for the first-person camera.

python build_cockpit.py <out.glb>       (needs bpy, numpy)
Frame: metres, x to the left, y up, z ahead. The dashboard stands in the middle of the car, 1.40 m wide, and is stretched at run time;
everything in the group "driver" belongs to the driver's seat (0, 0, 0 = the spec's seat point).
Nodes: dash, driver, wheel (turns about its own axis), needle_l, needle_r, gauges, screen. Vertex colour = ambient occlusion.
"""
import bpy, math, sys
import numpy as np
from mathutils import Vector, Matrix

OUT = sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
C = bpy.context; SC = C.scene
MAT = {}
def mat(n, col, rough=.6, metal=0.):
    if n not in MAT:
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; MAT[n] = m
    return MAT[n]
SOFT = mat("soft", (.030, .030, .033), .72); HARD = mat("hard", (.045, .045, .05), .5); LEATHER = mat("leather", (.022, .021, .021), .55)
ALU = mat("alu", (.55, .56, .58), .28, 1.); GLOSS = mat("gloss", (.006, .006, .008), .08); BTN = mat("button", (.07, .07, .078), .45); MIRROR = mat("mirror", (.85, .87, .9), .03, 1.)
GAUGE = mat("gauge", (1, 1, 1), .4); SCREEN = mat("screen", (1, 1, 1), .25); RED = mat("needle", (.9, .12, .05), .4); STITCH = mat("stitch", (.35, .33, .30), .8)
B = lambda p: Vector((p[0], -p[2], p[1]))

def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None); SC.collection.objects.link(o); o.location = B(loc); o.parent = parent; return o
def obj(name, V, F, m, parent, bevel=0, sub=0, smooth=True, seg=3):
    me = bpy.data.meshes.new(name); me.from_pydata([B(v) for v in V], [], F); me.materials.append(m); o = bpy.data.objects.new(name, me); SC.collection.objects.link(o); o.parent = parent
    import bmesh; b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    for p in me.polygons: p.use_smooth = smooth
    if bevel: q = o.modifiers.new("b", "BEVEL"); q.width = bevel; q.segments = seg; q.limit_method = "ANGLE"; q.angle_limit = .5; q.harden_normals = True
    if sub: q = o.modifiers.new("s", "SUBSURF"); q.levels = q.render_levels = sub
    return o
def box(name, c, s, m, parent, bevel=.006, rot=(0, 0, 0), taper=1.):
    x, y, z = (k / 2 for k in s); V = [(-x, -y, -z), (x, -y, -z), (x, y * 1, -z), (-x, y, -z), (-x * taper, -y * taper, z), (x * taper, -y * taper, z), (x * taper, y * taper, z), (-x * taper, y * taper, z)]
    R = Matrix.Rotation(rot[1], 3, "Y") @ Matrix.Rotation(rot[0], 3, "X") @ Matrix.Rotation(rot[2], 3, "Z"); V = [R @ Vector(v) + Vector(c) for v in V]
    return obj(name, V, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)], m, parent, min(bevel, min(s) * .45))
def grid(name, P, m, parent, **k):
    n, q = len(P), len(P[0]); return obj(name, [p for r in P for p in r], [(i * q + j, i * q + j + 1, (i + 1) * q + j + 1, (i + 1) * q + j) for i in range(n - 1) for j in range(q - 1)], m, parent, **k)
def tube(name, path, r, m, parent, seg=14, closed=False, squash=1.):
    P = [Vector(p) for p in path]; n = len(P); rings = []
    for i, p in enumerate(P):
        t = (P[(i + 1) % n] - P[i - 1] if closed else P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((0, 1, 0))).normalized(); b = t.cross(a); rr = r(i / (n - 1)) if callable(r) else r
        rings.append([p + a * math.cos(2 * math.pi * k / seg) * rr + b * math.sin(2 * math.pi * k / seg) * rr * squash for k in range(seg + 1)])
    if closed: rings.append(rings[0])
    return grid(name, rings, m, parent)
def lathe(name, prof, m, parent, c=(0, 0, 0), axis=(0, 0, -1), seg=40):
    """prof: (radius, height along the axis)"""
    w = Vector(axis).normalized(); u = w.orthogonal().normalized(); v = w.cross(u); c = Vector(c)
    return grid(name, [[c + w * h + (u * math.cos(2 * math.pi * k / seg) + v * math.sin(2 * math.pi * k / seg)) * r for k in range(seg + 1)] for r, h in prof], m, parent)
S = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0., min(1., (x - a) / (b - a))))

dash = empty("dash"); driver = empty("driver")
DX = .38                                                          # the driver sits this far left of the middle in the model
# ---------------------------------------------------------------- dashboard skin: a profile swept from door to door
PROF = [(1.22, .475), (1.02, .492), (.90, .497), (.80, .492), (.735, .478), (.700, .452), (.694, .425), (.712, .400), (.735, .385), (.742, .340), (.735, .290), (.715, .262), (.690, .235), (.676, .190), (.680, .130), (.705, .060), (.78, -.02), (.92, -.08)]
def skin(x):
    d = x - DX; hood = S(.235, .15, abs(d)); mid = S(.20, .125, abs(x + .0)); end = S(.56, .70, abs(x)); out = []
    for i, (z, y) in enumerate(PROF):
        t = i / (len(PROF) - 1)
        top = S(1.05, .80, z) if i <= 5 else 0
        y2 = y + hood * .050 * top * (1 if i <= 5 else 0) * (1 - .25 * (d / .2) ** 2); z2 = z
        if 3 <= i <= 6: z2 -= hood * .070 * [0, 0, 0, .5, .9, 1, .9][i]
        if 7 <= i <= 10: z2 += hood * .030
        if i >= 6: z2 -= mid * .050 * S(6, 8, i) * (1 - S(15, 17, i))
        z2 -= end * .05 * (1 if i < 12 else .4); y2 += end * .008
        y2 -= .010 * (x / .7) ** 2 * (i < 6)
        out.append((x, y2, z2))
    return out
xs = np.linspace(-.72, .72, 97); grid("skin", [skin(x) for x in xs], SOFT, dash, sub=1)
# trim strip, stitched seam, glovebox
def along(i0, k, dz, x0, x1, n=40): return [tuple(Vector(skin(x)[i0]).lerp(Vector(skin(x)[i0 + 1]), k) + Vector((0, 0, dz))) for x in np.linspace(x0, x1, n)]
for a, b in ((-.69, -.145),): grid("strip", [[p, q] for p, q in zip(along(7, .9, -.004, a, b), along(9, .55, -.004, a, b))], ALU, dash)
for x in np.arange(-.69, .69, .012):
    a = Vector(skin(x)[4]).lerp(Vector(skin(x)[3]), .35); b = Vector(skin(x + .007)[4]).lerp(Vector(skin(x + .007)[3]), .35); tube("st", [a + Vector((0, .0018, -.001)), b + Vector((0, .0018, -.001))], .0011, STITCH, dash, seg=4)
box("glove", (-.44, .165, .668), (.40, .150, .012), HARD, dash, .008, (-.02, 0, 0)); box("gloveh", (-.44, .222, .660), (.10, .014, .012), BTN, dash, .004)
# ---------------------------------------------------------------- vents, screen, switches
def vent(c, w, h, par, tilt=0.):
    box("vf", c, (w, h, .020), GLOSS, par, .010, (tilt, 0, 0)); box("vb", (c[0], c[1], c[2] - .006), (w - .018, h - .018, .012), HARD, par, .006, (tilt, 0, 0))
    for k in range(4): box("vs", (c[0], c[1] + (k - 1.5) * (h - .02) / 4, c[2] - .014), (w - .020, .0035, .012), BTN, par, .001, (.35 + tilt, 0, 0))
    box("vk", (c[0], c[1], c[2] - .021), (.014, .012, .006), ALU, par, .002, (tilt, 0, 0))
vent((.645, .345, .655), .085, .075, dash); vent((-.645, .345, .668), .085, .075, dash)
for sx in (-1, 1): vent((sx * .062, .292, .664), .108, .050, dash)
box("scr", (0, .395, .672), (.246, .140, .016), GLOSS, dash, .007, (-.14, 0, 0))
scr = grid("screen", [[(.113, .395 + .060 * math.cos(.14), .6612 + .060 * math.sin(.14) * 1), (.113, .395 - .060 * math.cos(.14), .6612 - .060 * math.sin(.14))], [(-.113, .395 + .060 * math.cos(.14), .6612 + .060 * math.sin(.14)), (-.113, .395 - .060 * math.cos(.14), .6612 - .060 * math.sin(.14))]], SCREEN, dash, smooth=False)
box("clim", (0, .205, .655), (.225, .070, .018), HARD, dash, .006)
for sx in (-.078, 0, .078):
    lathe("kn", [(.0001, .030), (.016, .030), (.0185, .027), (.0195, .002), (.023, 0)], BTN, dash, (sx, .205, .648)); lathe("kr", [(.0195, .012), (.0208, .012), (.0208, .007), (.0195, .007)], ALU, dash, (sx, .205, .648)); box("km", (sx, .219, .6175), (.0025, .010, .002), STITCH, dash, .0005)
for k in range(6): box("bt", (-.0875 + k * .035, .256, .656), (.030, .016, .014), BTN, dash, .003)
box("haz", (0, .2405, .6525), (.026, .010, .010), RED, dash, .002)
# ---------------------------------------------------------------- console, gear lever, handbrake
grid("cons", [[(x, y, z) for x, y in ((.115, -.10), (.112, .055), (.100, .082), (.070, .090), (-.070, .090), (-.100, .082), (-.112, .055), (-.115, -.10))] for z in np.linspace(.74, -.30, 9)], HARD, dash, sub=1)
box("gplate", (0, .092, .395), (.110, .010, .200), GLOSS, dash, .005)
lathe("boot", [(.046, 0), (.044, .012), (.034, .030), (.030, .038), (.020, .052), (.012, .066)], LEATHER, dash, (0, .096, .40), (0, 1, -.12)); tube("stick", [(0, .15, .394), (0, .225, .385)], .0065, ALU, dash, 12)
lathe("knob", [(.0001, .062), (.014, .060), (.0235, .050), (.0262, .034), (.022, .014), (.012, 0)], LEATHER, dash, (0, .215, .386), (0, 1, -.12), 28); lathe("knobr", [(.0125, .008), (.0165, .006), (.0165, -.002), (.0125, -.004)], ALU, dash, (0, .215, .386), (0, 1, -.12), 28)
tube("brake", [(.055, .095, .02), (.055, .135, .12), (.055, .160, .22)], lambda t: .013 + .004 * math.sin(t * 3.1), LEATHER, dash, 14); lathe("brakeb", [(.0001, .012), (.007, .011), (.008, 0)], ALU, dash, (.055, .1635, .234), (0, .24, 1), 16)
for z in (.215, .125): lathe("cup", [(.036, .002), (.038, .004), (.040, .001), (.0375, -.002), (.035, -.03), (.0001, -.032)], HARD, dash, (-.045, .094, z), (0, 1, 0), 32)
# ---------------------------------------------------------------- mirror
box("mir", (0, .865, .545), (.245, .070, .026), HARD, dash, .012, (.10, -.28, 0)); box("mirg", (.0035, .8635, .5305), (.228, .056, .003), MIRROR, dash, .0012, (.10, -.28, 0)); tube("mira", [(0, .88, .56), (0, .915, .59), (0, .93, .63)], .008, HARD, dash, 10)
# ---------------------------------------------------------------- instruments behind the wheel
GC = Vector((0, .418, .674)); T = .30; up = Vector((0, math.cos(T), math.sin(T))); out = Vector((0, math.sin(T), -math.cos(T)))
def gp(x, y, d=0.): return tuple(GC + Vector((x, 0, 0)) + up * y + out * d)
grid("gback", [[gp(x, y, -.004) for y in (.060, -.062)] for x in (.165, -.165)], GLOSS, driver, smooth=False)
g = grid("gauges", [[gp(x, y, .0) for y in (.0560, -.0560)] for x in (.150, -.150)], GAUGE, driver, smooth=False)
for sx in (.082, -.082): lathe("ring", [(.0535, 0), (.0560, .010), (.0585, .010), (.0600, 0)], ALU, driver, gp(sx, 0), tuple(out), 56)
for n, sx in (("needle_l", .082), ("needle_r", -.082)):
    e = empty(n, gp(sx, 0, .006), driver); e.rotation_euler = (0, 0, 0); q = Vector(gp(sx, 0, .006)); pts = [(-.0016, -.010), (.0016, -.010), (.0007, .043), (-.0007, .043)]
    o = obj(n + "_m", [tuple(Vector((x, 0, 0)) + up * y) for x, y in pts] + [tuple(Vector((x, 0, 0)) + up * y + out * .0015) for x, y in pts], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], RED, e, smooth=False)
    lathe(n + "_c", [(.0001, .006), (.006, .005), (.0075, 0)], GLOSS, e, (0, 0, 0), tuple(out), 20)
# ---------------------------------------------------------------- steering wheel: modelled flat, then tilted; the node turns about its own z
WC = (0, .315, .445); TILT = .42; W = empty("wheel", WC, driver); R0 = .182
tilt = Matrix.Rotation(-TILT, 3, "X")                              # top leans ahead
def wv(x, y, d): return tuple(tilt.inverted() @ Vector((x, y, -d))) # d: towards the driver
def W3(P): return [[wv(*p) for p in r] for r in P]
rim = []
for i in range(73):
    a = 2 * math.pi * i / 72; grip = .0024 * (S(.5, .2, abs(math.sin(a) - .28)) if abs(math.cos(a)) > .7 else 0); r = R0 * (1 - .045 * S(-.80, -1, math.sin(a))); rim.append([((r + (.0158 + grip) * math.cos(b)) * math.cos(a), (r + (.0158 + grip) * math.cos(b)) * math.sin(a), (.0175 + grip) * math.sin(b)) for b in np.linspace(0, 2 * math.pi, 17)])
grid("rim", W3(rim), LEATHER, W)
for i in range(150):
    a = 2 * math.pi * i / 150; r = (R0 - .0155) * (1 - .045 * S(-.80, -1, math.sin(a))); tube("rs", [wv(r * math.cos(a), r * math.sin(a), .006), wv(r * math.cos(a + .024), r * math.sin(a + .024), .0005)], .0009, STITCH, W, seg=4)
hub = []
for t in np.linspace(0, 1, 8):
    k = .30 + .70 * math.sqrt(t); d = .026 * (1 - t ** 3) ** .6 + .004; row = []
    for j in range(49): a = 2 * math.pi * j / 48; c, s = math.cos(a), math.sin(a); q = (abs(c) ** 3.2 + abs(s) ** 3.2) ** (-1 / 3.2); row.append((.072 * q * c * k * (1 + .12 * (s > 0) * s), .056 * q * s * k - .004, d))
    hub.append(row)
grid("hub", W3([[(0, -.004, .030)] * 49] + hub + [[(x, y, -.02) for x, y, _ in hub[-1]]]), SOFT, W)
lathe("badge", [(.0001, .0335), (.010, .0333), (.0135, .0318), (.0142, .029)], ALU, W, (0, 0, 0), wv(0, 0, 1), 32)
for a0, wd in ((.10, .030), (math.pi - .10, .030), (-math.pi / 2, .036)):
    P = []
    for t in np.linspace(0, 1, 9):
        r = .050 + (.172 - .050) * t; w = wd * (1.15 - .55 * math.sin(t * math.pi * .55)); c, s = math.cos(a0), math.sin(a0); dd = .012 - .010 * t
        P.append([(r * c - e * s, r * s + e * c, dd + h) for e, h in ((-w, -.006), (-w * .92, .004), (-w * .6, .008), (w * .6, .008), (w * .92, .004), (w, -.006))])
    grid("spoke", W3(P), HARD if a0 > 0 else ALU, W)
for sx in (1, -1):
    for k, (bx, by) in enumerate(((.098, .022), (.098, .002), (.120, .012))):
        c = wv(sx * bx, by, .020); o = box("wb", c, (.018, .014, .008), BTN, W, .003, (-TILT, 0, 0))
# column and stalks stay still
o = lathe("col", [(.050, .0), (.056, .03), (.060, .16)], HARD, driver, tuple(Vector(WC) + Vector(wv(0, 0, -.025))), wv(0, 0, -1), 32)
for sx in (1, -1):
    b = Vector(WC) + Vector(wv(sx * .045, .018, -.045)); e = Vector(WC) + Vector(wv(sx * .165, .050, -.040)); tube("stalk", [b, b.lerp(e, .5) + Vector((0, .002, 0)), e], lambda t: .0062 + .0035 * S(.45, .7, t), HARD, driver, 12); lathe("stalke", [(.0001, .004), (.008, .003), (.0098, -.004)], BTN, driver, tuple(e), tuple((e - b).normalized()), 16)
for x, w, z in ((-.105, .050, .80), (.02, .075, .815)): box("pedal", (x, -.06, z), (w, .075, .014), HARD, driver, .004, (-.5, 0, 0)); [box("pr", (x, -.06 + k * .014 - .021, z - .012 - k * .006 + .009), (w * .8, .004, .004), BTN, driver, .001, (-.5, 0, 0)) for k in range(4)]

# ---------------------------------------------------------------- modifiers, joining per node and material, occlusion, uv
DG = C.evaluated_depsgraph_get(); C.view_layer.update(); meshes = [o for o in SC.objects if o.type == "MESH"]; groups = {}
for o in meshes:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(DG)); nm = o.name.split(".")[0]; key = nm if nm in ("gauges", "screen") else "part"; groups.setdefault((o.parent.name, key), []).append((me, o))
import mathutils
bvh_v, bvh_f = [], []
for (par, key), L in groups.items():
    for me, o in L: n = len(bvh_v); M = o.matrix_world; bvh_v += [M @ v.co for v in me.vertices]; bvh_f += [tuple(n + i for i in p.vertices) for p in me.polygons]
tree = mathutils.bvhtree.BVHTree.FromPolygons(bvh_v, bvh_f); rng = np.random.default_rng(3); DIR = [Vector(v) / np.linalg.norm(v) for v in rng.normal(size=(40, 3))]
for (par, key), L in groups.items():
    V, F, N_, MI, mats = [], [], [], [], []
    me = bpy.data.meshes.new(key + "_" + par); import bmesh; bm = bmesh.new(); slots = []
    for m_, o in L:
        mt = m_.materials[0]
        if mt not in slots: slots.append(mt)
        k = slots.index(mt); n0 = len(bm.faces); m_.transform(o.matrix_local); bm.from_mesh(m_); bm.faces.ensure_lookup_table()
        for f in bm.faces[n0:]: f.material_index = k
    bm.to_mesh(me); bm.free(); [me.materials.append(m) for m in slots]; ob = bpy.data.objects.new(key + "_" + par if key == "part" else key, me); SC.collection.objects.link(ob); ob.parent = bpy.data.objects[par]
    ao = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); C.view_layer.update(); MW = ob.matrix_world
    for v in me.vertices:
        p, n = MW @ v.co, (MW.to_3x3() @ v.normal).normalized(); occ = tot = 0
        for d in DIR:
            c = d.dot(n); d2 = d if c > 0 else -d; c = abs(c); tot += c; h = tree.ray_cast(p + n * .0015, d2, .16)
            if h[0] is not None: occ += c * (1 - h[3] / .16)
        a = max(.12, 1 - occ / tot * 1.15); ao.data[v.index].color = (a, a, a, 1)
    uv = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices: co = MW @ me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = ((co.y, co.z), (co.x, co.z), (co.x, co.y))[ax]
    if key in ("gauges", "screen"):
        xs_ = [v.co.x for v in me.vertices]; zs_ = [v.co.z for v in me.vertices]
        for l in me.loops: v = me.vertices[l.vertex_index].co; uv.data[l.index].uv = ((max(xs_) - v.x) / (max(xs_) - min(xs_)), (v.z - min(zs_)) / (max(zs_) - min(zs_)))
for o in meshes: bpy.data.objects.remove(o)
print("triangles", sum(len(p.vertices) - 2 for o in SC.objects if o.type == "MESH" for p in o.data.polygons))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=False, export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_tangents=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7)
