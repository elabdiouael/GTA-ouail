"""Detailed service pistol, carbine and pump shotgun, seen from centimetres away in first person.

python build_guns.py <out.glb> [preview.png]      (needs bpy, numpy)
Frame: metres, origin = grip, z = muzzle, y up, x = left. Nodes: pistol, carbine, shotgun. Vertex colour = occlusion with worn edges.
"""
import bpy, bmesh, math, sys
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[1:]; OUT = args[0]; PREVIEW = args[1] if len(args) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene
def mat(n, col, rough, metal):
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; return m
STEEL = mat("gun_steel", (.050, .052, .057), .36, .85); BLUED = mat("gun_blued", (.028, .030, .036), .24, .9); POLY = mat("gun_polymer", (.020, .020, .022), .62, 0); RUB = mat("gun_rubber", (.012, .012, .013), .85, 0)
WOOD = mat("gun_wood", (.16, .062, .024), .42, 0); BRASS = mat("gun_brass", (.75, .48, .16), .3, 1); BORE = mat("gun_bore", (.002, .002, .002), .9, 0); WHITE = mat("gun_dot", (.9, .9, .85), .5, 0); LENS = mat("gun_lens", (.02, .05, .06), .05, .2)
B = lambda p: Vector((p[0], -p[2], p[1])); PART = {}; cur = None
def start(n):
    global cur; cur = []; PART[n] = cur
def obj(V, F, m, bevel=0., seg=2, smooth=True):
    me = bpy.data.meshes.new("m"); me.from_pydata([B(v) for v in V], [], F); me.materials.append(m); b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-6); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new("m", me); SC.collection.objects.link(o)
    if bevel: q = o.modifiers.new("b", "BEVEL"); q.width = bevel; q.segments = seg; q.limit_method = "ANGLE"; q.angle_limit = .6; q.harden_normals = True
    cur.append(o); return o
def slab(P, w, m, bevel=.0015, x=0., round_=0, seg=2):
    """outline P = [(z, y), ...] pulled out to width w"""
    for _ in range(round_):
        P = [q for a, b in zip(P, P[1:] + P[:1]) for q in ((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))]
    n = len(P); V = [(x + s * w / 2, y, z) for s in (-1, 1) for z, y in P]
    return obj(V, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], m, min(bevel, w * .45), seg)
def box(x, y, z, w, h, d, m, bevel=.001, rx=0.):
    c, s = math.cos(rx), math.sin(rx); return slab([(z + a * c - b * s, y + a * s + b * c) for a, b in ((-d / 2, -h / 2), (d / 2, -h / 2), (d / 2, h / 2), (-d / 2, h / 2))], w, m, bevel, x)
def lathe(prof, m, y=0., x=0., axis="z", at=0., seg=28):
    """prof = [(radius, along)]"""
    V = []
    for r, l in prof:
        for k in range(seg):
            a = 2 * math.pi * k / seg; c, s = r * math.cos(a), r * math.sin(a); V.append((x + c, y + s, l) if axis == "z" else (x + l, y + s, at + c))
    return obj(V, [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(len(prof) - 1) for k in range(seg)], m)
def barrel(r, bore, z0, z1, y, m, crown=.0012): lathe([(r, z0), (r, z1 - crown), (r - crown, z1), (bore, z1), (bore, z1 - .03), (.00001, z1 - .03)], m, y); lathe([(bore - .0002, z1 - .004), (.00001, z1 - .0045)], BORE, y)
def sweep(R, m, bevel=0.):
    """R = rings of points"""
    n, k = len(R), len(R[0]); return obj([p for r in R for p in r], [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)] + [tuple(range(k)), tuple(range(n * k - 1, (n - 1) * k - 1, -1))], m, bevel)
def oval(cz, cy, rx, rl, tilt, n=24, p=2.6):
    """section across a grip or stock; tilt: direction of the section's long axis in the z-y plane"""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n; c, s = math.cos(a), math.sin(a); q = (abs(c) ** p + abs(s) ** p) ** (-1 / p); u = rl * q * s; out.append((rx * q * c, cy + u * math.sin(tilt), cz + u * math.cos(tilt)))
    return out
def rail(z0, z1, y, w=.0212):
    slab([(z0, y), (z1, y), (z1, y + .0035), (z0, y + .0035)], w * .78, STEEL, .0006)
    for z in np.arange(z0 + .005, z1 - .003, .010): box(0, y + .0055, z, w, .0042, .0052, STEEL, .0007)
def pin(y, z, w, r=.0022, m=BLUED): lathe([(.00001, -w / 2 - .0004), (r, -w / 2 - .0004), (r, w / 2 + .0004), (.00001, w / 2 + .0004)], m, y, 0, "x", z, 12)
def guard(z0, z1, ytop, ylow, w=.010, t=.0032, m=POLY):
    P = [(z0, ytop), (z0 + .002, ylow + .008), (z0 + .012, ylow), (z1 - .012, ylow), (z1, ylow + .010), (z1 + .002, ytop)]
    for _ in range(2): P = [P[0]] + [q for a, b in zip(P, P[1:]) for q in ((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))] + [P[-1]]
    sweep([[(sx * w / 2, y + n[0] * sy * t / 2, z + n[1] * sy * t / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for (z, y), n in zip(P, [(lambda d: (d[0] / (math.hypot(*d) or 1), -d[1] / (math.hypot(*d) or 1)))((P[min(i + 1, len(P) - 1)][0] - P[max(i - 1, 0)][0], P[min(i + 1, len(P) - 1)][1] - P[max(i - 1, 0)][1])) for i in range(len(P))])], m)
def trigger(z, y, m=POLY): slab([(z - .004, y), (z + .004, y), (z + .0045, y - .008), (z + .009, y - .020), (z + .006, y - .0225), (z + .0005, y - .012)], .0062, m, .0012, round_=1)

# ================================================================ pistol: slide, frame, grip
start("pistol")
slab([(-.036, .0405), (.150, .0405), (.150, .0575), (.146, .0705), (-.030, .0705), (-.036, .066)], .0255, STEEL, .0032, seg=3)
for s in (-1, 1):
    for k in range(7): box(s * .0127, .0555, -.030 + k * .0044, .0012, .022, .0018, BLUED, .0003, .14)
    for k in range(4): box(s * .0127, .0555, .128 + k * .0044, .0012, .020, .0018, BLUED, .0003, .14)
    box(s * .0117, .0285, .038, .0022, .0045, .024, BLUED, .0008); box(s * .0122, .0325, .002, .0022, .0055, .016, BLUED, .0008)
box(-.0085, .0655, .052, .0105, .0112, .040, BLUED, .0008); box(-.0128, .060, .052, .0009, .008, .039, BORE, .0002)   # ejection port with the chamber in it
barrel(.0068, .0045, .140, .1535, .0575, STEEL); barrel(.0042, .002, .140, .1512, .0455, BLUED)
slab([(-.034, .0395), (.147, .0395), (.147, .0295), (.140, .0262), (.064, .0262), (.058, .018), (.014, .016), (-.020, .018), (-.040, .030), (-.046, .0365), (-.040, .0395)], .0235, POLY, .0026, seg=3)
for k in range(3): box(0, .0262, .104 + k * .012, .020, .003, .005, POLY, .0005)
guard(.012, .064, .020, -.012, .0100, .0036); trigger(.030, .0195)
g = []
for t in np.linspace(0, 1, 12): zz = -.008 - .030 * t; yy = .020 - .100 * t; g.append(oval(zz, yy, .0142 + .0012 * math.sin(t * 3.1), .0245 + .0016 * math.sin(t * 6.0) + .0012 * t, .17, p=3.0))
sweep(g, POLY)
for s in (-1, 1):
    for i in range(13):
        for j in range(6): t = .16 + i * .057; zz = -.008 - .030 * t + (j - 2.5) * .0062; box(s * .0150, .020 - .100 * t, zz, .0012, .0034, .0036, RUB, .0005)
slab([(-.064, -.0785), (-.014, -.0715), (-.012, -.078), (-.063, -.086)], .0275, RUB, .0015)
box(0, .0735, .139, .0030, .0068, .0070, BLUED, .0005); box(0, .0745, .1349, .0017, .0026, .0006, WHITE, .0001)
for s in (-1, 1): box(s * .0052, .0745, -.026, .0062, .0078, .0085, BLUED, .0006); box(s * .0050, .0752, -.0306, .0018, .0026, .0006, WHITE, .0001)
box(0, .0715, -.026, .0165, .0026, .0085, BLUED, .0004)
for yy, zz in ((.0325, .045), (.0300, -.012)): pin(yy, zz, .0236)
# ================================================================ carbine
start("carbine")
slab([(-.045, .036), (-.045, .060), (-.030, .074), (.165, .074), (.165, .050), (.150, .0465), (.040, .0455), (.010, .036)], .0300, STEEL, .0035, seg=3)                           # upper
slab([(-.058, .050), (-.050, .060), (.004, .0455), (.150, .0455), (.150, .030), (.118, .016), (.110, .004), (.056, .006), (.050, .020), (-.018, .020), (-.040, .028)], .0265, STEEL, .0030, seg=3)    # lower with magazine well
box(-.0154, .0585, .078, .0016, .0150, .052, BLUED, .0007); box(-.0164, .0600, .045, .006, .0135, .010, STEEL, .002); lathe([(.00001, -.0235), (.005, -.0235), (.0055, -.022), (.0055, -.015)], STEEL, .0655, 0, "x", .020, 16)
box(-.0139, .0345, .055, .0030, .010, .010, BLUED, .001); box(.0142, .0350, .078, .0028, .020, .008, BLUED, .001); box(.0140, .0290, -.010, .0036, .0055, .018, BLUED, .001, .2)
for yy, zz in ((.026, .030), (.030, -.016), (.036, .136), (.030, -.038)): pin(yy, zz, .0268, .003)
m_ = []                                                        # curved magazine
for t in np.linspace(0, 1, 12): a = .10 + .42 * t; zz = .083 + .005 * t + .038 * t * t; yy = .012 - .125 * t; m_.append([(sx * .0108, yy - math.sin(a) * sz * .0, zz + sz * .0285 * 1.0) if False else (sx * .0108, yy + sz * .0285 * math.sin(a), zz + sz * .0285 * math.cos(a)) for sx, sz in ((-1, -1), (-.9, -1.08), (.9, -1.08), (1, -1), (1, 1), (.9, 1.04), (-.9, 1.04), (-1, 1))])
sweep(m_, POLY, .0012)
for s in (-1, 1):
    for k in range(5): t = .22 + k * .16; box(s * .0110, .012 - .125 * t, .083 + .005 * t + .038 * t * t, .0016, .0035, .050, POLY, .0006, .10 + .42 * t)
guard(.000, .054, .022, -.008, .0095, .0032, STEEL); trigger(.021, .0215, BLUED)
g = [oval(-.012 - .034 * t, .022 - .098 * t, .0128 + .0012 * math.sin(t * 3.1), .0205 + .0018 * math.sin(t * 7 + .5), .22, p=2.5) for t in np.linspace(0, 1, 12)]; sweep(g, RUB)
# handguard with slots, rails, barrel, gas block, flash hider
H = [[(math.cos(a) * .0225 * (1 if abs(math.sin(a)) < .9 else .97), .0575 + math.sin(a) * .0235, z) for a in np.linspace(0, 2 * math.pi, 9)[:-1] + math.pi / 8] for z in (.166, .170, .395, .400)]; sweep(H, STEEL, .0015)
for k in range(8):
    for s in (-1, 1): box(s * .0210, .0575, .190 + k * .0265, .0016, .0068, .0175, BORE, .003)
    for s in (-1, 1): box(s * .0150, .0410, .190 + k * .0265, .004, .0050, .0175, BORE, .002)
rail(-.030, .398, .0745); rail(.300, .390, .0305 - .006, .020)
barrel(.0083, .0032, .395, .560, .0575, BLUED); lathe([(.0083, .556), (.0110, .558), (.0112, .575), (.0104, .577), (.0104, .602), (.0112, .604), (.0112, .612), (.0075, .614), (.0055, .606), (.00001, .600)], BLUED, .0575)
for k in range(6): a = k * math.pi / 3 + .5; box(math.cos(a) * .0102, .0575 + math.sin(a) * .0102, .5895, .0030, .0030, .020, BORE, .001)
slab([(.410, .047), (.450, .047), (.446, .070), (.436, .078), (.418, .078), (.412, .068)], .0180, BLUED, .002)
# stock
lathe([(.0145, -.045), (.0145, -.215), (.0130, -.220), (.00001, -.220)], STEEL, .0560)
slab([(-.110, .071), (-.235, .071), (-.262, .070), (-.266, .060), (-.262, -.018), (-.252, -.030), (-.240, -.028), (-.205, .020), (-.140, .036), (-.110, .040)], .0300, POLY, .0050, seg=3); slab([(-.262, .072), (-.272, .071), (-.276, .020), (-.272, -.028), (-.260, -.032), (-.258, .020)], .0320, RUB, .0035)
for s in (-1, 1): slab([(-.200, .050), (-.240, .048), (-.238, .010), (-.226, .008), (-.196, .034)], .0012, BORE, .0005, s * .0150)
# red-dot sight: an open tube on a mount, the line of sight runs through its middle (y = 0.130)
box(0, .0850, .085, .0240, .0120, .050, BLUED, .002); slab([(.066, .090), (.104, .090), (.100, .112), (.070, .112)], .0120, BLUED, .002)
def ring(z0, z1, r0, r1, y): lathe([(r0, z0), (r1 - .0008, z0), (r1, z0 + .001), (r1, z1 - .001), (r1 - .0008, z1), (r0, z1), (r0, z0)], BLUED, y, seg=40)
ring(.050, .120, .0165, .0188, .1300); ring(.046, .056, .0165, .0202, .1300); ring(.112, .124, .0165, .0202, .1300)
lathe([(.0070, .0195), (.0075, .0205), (.0075, .028), (.0065, .029), (.00001, .029)], BLUED, .1300, 0, "x", .088, 20); lathe([(.0060, .1495), (.0060, .1555), (.0052, .1565), (.00001, .1565)], BLUED, .0001, 0, "x", 0, 4) if False else None
# ================================================================ pump shotgun
start("shotgun")
slab([(-.045, .046), (-.028, .068), (.000, .0825), (.165, .0825), (.165, .036), (.150, .032), (-.020, .032), (-.040, .036)], .0330, BLUED, .0050, seg=3)
box(-.0166, .0620, .085, .0014, .0190, .066, BORE, .003); box(-.0160, .0620, .078, .0022, .0165, .050, STEEL, .002); box(0, .0322, .085, .0190, .0020, .078, BORE, .002)
guard(.000, .060, .034, .004, .0120, .0036, BLUED); trigger(.024, .034, STEEL)
for yy, zz in ((.0400, .018), (.0400, .060)): pin(yy, zz, .0332, .0035, STEEL)
g = []                                                         # wooden stock with a pistol grip
for t in np.linspace(0, 1, 16):
    zz = -.030 - .250 * t; neck = math.exp(-((t - .16) / .16) ** 2); top = .060 - .012 * t - .010 * neck; low = .030 - .062 * t ** 1.3 - .020 * math.exp(-((t - .20) / .10) ** 2); g.append(oval(zz, (top + low) / 2, .0165 + .0035 * t - .002 * neck, (top - low) / 2, math.pi / 2, p=2.3))
sweep(g, WOOD); e = g[-1]; sweep([[(x * 1.01, y, z - k) for x, y, z in e] for k in (.0002, .018)], RUB, .003)
barrel(.0118, .0092, .160, .650, .0700, BLUED, .0008); lathe([(.0125, .160), (.0125, .560), (.0135, .562), (.0135, .588), (.0110, .594), (.00001, .594)], BLUED, .0420)
slab([(.548, .040), (.566, .040), (.566, .072), (.548, .072)], .0160, BLUED, .002)
f = [oval(z, .0420, .0222 - .0016 * ((i % 2) if 1 < i < 24 else 0) - (.003 if i in (0, 25) else 0), .0212 - .0012 * ((i % 2) if 1 < i < 24 else 0), math.pi / 2, p=2.4) for i, z in enumerate(np.linspace(.255, .435, 26))]; sweep(f, WOOD)
box(.010, .050, .215, .003, .008, .090, STEEL, .001); box(-.010, .050, .215, .003, .008, .090, STEEL, .001)
lathe([(.0018, .6385), (.0024, .6395), (.0024, .6430), (.0016, .6440), (.00001, .6440)], BRASS, .0842); box(0, .0822, .6410, .0030, .0030, .006, BLUED, .0004)
slab([(-.004, .0825), (.158, .0825), (.158, .0842), (-.004, .0842)], .0080, BLUED, .0005)

# ---------------------------------------------------------------- merge, occlusion, wear
DG = bpy.context.evaluated_depsgraph_get(); rng = np.random.default_rng(4); DIR = [Vector(v) / np.linalg.norm(v) for v in rng.normal(size=(36, 3))]; out = []
for name, L in PART.items():
    bm = bmesh.new(); slots = []
    for o in L:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(DG)); m = me.materials[0]; slots.append(m) if m not in slots else None; n0 = len(bm.faces); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for f_ in bm.faces[n0:]: f_.material_index = slots.index(m)
    bmesh.ops.triangulate(bm, faces=[f_ for f_ in bm.faces if len(f_.verts) > 4]); me = bpy.data.meshes.new(name); bm.to_mesh(me); tree = BVHTree.FromBMesh(bm); bm.free(); [me.materials.append(m) for m in slots]
    ob = bpy.data.objects.new(name, me); SC.collection.objects.link(ob); ao = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for v in me.vertices:
        occ = tot = 0
        for d in DIR:
            c = d.dot(v.normal); d2 = d if c > 0 else -d; c = abs(c); tot += c; h = tree.ray_cast(v.co + v.normal * .0006, d2, .05)
            if h[0] is not None: occ += c * (1 - h[3] / .05)
        a = max(.18, 1 - occ / tot * 1.1); ao.data[v.index].color = (a, a, a, 1)
    out.append(ob); print(name, sum(len(p.vertices) - 2 for p in me.polygons))
for L in PART.values():
    for o in L: bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=True)
if PREVIEW:
    for i, o in enumerate(out): o.location = (0, 0, -.26 * i)
    SC.render.engine = "CYCLES"; SC.cycles.samples = 12; SC.cycles.device = "CPU"; SC.render.resolution_x, SC.render.resolution_y = 1100, 800; w = bpy.data.worlds.new("w"); SC.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.75, .8, .9, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .9
    for q, e_ in (((1.5, -.5, 1.5), 40), ((.6, 1, .9), 14)): l = bpy.data.lights.new("l", "AREA"); l.energy = e_; l.size = .8; lo = bpy.data.objects.new("l", l); SC.collection.objects.link(lo); lo.location = q; lo.rotation_euler = (-Vector(q)).to_track_quat("-Z", "Y").to_euler()
    c = bpy.data.cameras.new("c"); c.lens = 62; co = bpy.data.objects.new("c", c); SC.collection.objects.link(co); co.location = (1.35, -.75, .22); co.rotation_euler = (Vector((0, -.17, -.24)) - co.location).to_track_quat("-Z", "Y").to_euler(); SC.camera = co; SC.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
