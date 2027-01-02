"""Foliage sheet photographed from scanned trees: python leaf_sheet.py <poly haven dir> <out.png>
Left half: four twig cards; right half: one palm frond, modelled leaflet by leaflet. Poly Haven scans are CC0.
"""
import bpy, math, sys, random
import numpy as np
from mathutils import Vector, Matrix
SRC, OUT = sys.argv[-2], sys.argv[-1]; rng = random.Random(5); TMP = OUT[:-4]
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene
SC.render.engine = "CYCLES"; SC.cycles.samples = 20; SC.cycles.use_denoising = False; SC.render.film_transparent = True; SC.view_settings.view_transform = "Standard"; SC.cycles.transparent_max_bounces = 24; SC.cycles.max_bounces = 4
w = bpy.data.worlds.new("w"); SC.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .95
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 1.1; sun.angle = .5; so = bpy.data.objects.new("s", sun); SC.collection.objects.link(so)
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; co = bpy.data.objects.new("c", cam); SC.collection.objects.link(co); SC.camera = co
def shoot(eye, at, size, res, path, up="Y", depth=3.):
    co.location = eye; co.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", up).to_euler(); cam.ortho_scale = size; cam.clip_start = .01; cam.clip_end = depth; so.rotation_euler = co.rotation_euler; so.rotation_euler.x -= .7
    SC.render.resolution_x, SC.render.resolution_y = res; SC.render.filepath = path; bpy.ops.render.render(write_still=True)
n = 0
for name, size, seeds in (("island_tree_02", 1.0, (1, 4, 7, 11)),):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{SRC}/{name}/{name}.gltf"); new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]; bpy.context.view_layer.update()
    print(name, [(o.name, tuple(round(v, 2) for v in o.dimensions), tuple(round(v, 2) for v in o.location), len(o.data.polygons), [m.name for m in o.data.materials]) for o in new])
    o = max(new, key=lambda q: len(q.data.polygons))
    for q in new: q.hide_render = q is not o
    me = o.data; V = np.empty(len(me.vertices) * 3, "f4"); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation); c = (V.min(0) + V.max(0)) / 2; top = V[:, 2].max()
    loop = np.empty(len(me.loops), "i4"); me.loops.foreach_get("vertex_index", loop); st = np.empty(len(me.polygons), "i4"); me.polygons.foreach_get("loop_start", st); ctr = V[loop[st]]
    keep = me.copy()
    for s in seeds:                                            # a ball of twigs at the edge of the crown, seen from outside
        rr = np.random.default_rng(s); best = None
        for _ in range(60):
            a = rr.random() * 6.28; d = Vector((math.cos(a), math.sin(a), rr.uniform(.1, .9))).normalized(); t = (ctr - c) @ np.array(d); p = c + np.array(d) * (np.quantile(t, .97) - size * .25); k = int((np.linalg.norm(ctr - p, axis=1) < size * .42).sum())
            if best is None or k > best[0]: best = (k, p, d)
        k, p, d = best; r = np.linalg.norm(ctr - p, axis=1) * (1 + .18 * np.sin(np.arctan2(ctr[:, 2] - p[2], ctr[:, 0] - p[0]) * 5 + s)); sel = r < size * .47; print("card", n, k)
        import bmesh; bm = bmesh.new(); bm.from_mesh(keep); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f, q in zip(bm.faces, sel) if not q], context="FACES"); m2 = bpy.data.meshes.new("cut"); bm.to_mesh(m2); bm.free(); [m2.materials.append(m) for m in keep.materials]; o.data = m2
        shoot(tuple(Vector(p) + d * 1.5), tuple(p), size, (512, 512), f"{TMP}_{n}.png"); n += 1
    for q in new: bpy.data.objects.remove(q)
# palm frond: a curved rib with two rows of long folded leaflets, drooping a little more towards the tip
V, F, C = [], [], []
def leaflet(base, ang, L, w, twist, col):
    i0 = len(V); k = 7
    for i in range(k + 1):
        t = i / k; x = base[0] + math.cos(ang) * L * t; y = base[1] + math.sin(ang) * L * t - .035 * L * t * t * 4 * .4; hw = w * math.sin(math.pi * min(1, .12 + t * .88)) ** .55 * (1 - t * .25); nx, ny = -math.sin(ang), math.cos(ang); z = -.10 * L * t * t + base[2]
        V.extend([(x + nx * hw, y + ny * hw, z + twist * hw * 1.2), (x, y, z - hw * .45), (x - nx * hw, y - ny * hw, z - twist * hw * .6)]); C.extend([col] * 3)
        if i: a = i0 + i * 3; F.extend([(a - 3, a - 2, a + 1, a), (a - 2, a - 1, a + 2, a + 1)])
N = 92
for k in range(N):
    t = k / (N - 1); y = .06 + t * 1.88; L = .46 * math.sin(math.pi * (.10 + .86 * t)) ** .55
    for s in (1, -1):
        g = rng.uniform(.75, 1.2); dry = rng.random() < .07; col = (.30 * g, .25 * g, .10 * g) if dry else (.085 * g, .135 * g, .035 * g); leaflet((s * .008, y, rng.uniform(-.02, .02)), math.pi / 2 - s * (1.02 - .62 * t ** 2.2 + rng.uniform(-.05, .05)), L * rng.uniform(.9, 1.06), .0115, rng.uniform(.5, 1.5), col)
me = bpy.data.meshes.new("frond"); me.from_pydata(V, [], F); ca = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); ca.data.foreach_set("color", np.column_stack([np.array(C, "f4"), np.ones(len(C))]).astype("f4").ravel()); fo = bpy.data.objects.new("f", me); SC.collection.objects.link(fo)
mt = bpy.data.materials.new("f"); mt.use_nodes = True; nt = mt.node_tree; at = nt.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Color"; b = nt.nodes["Principled BSDF"]; nt.links.new(at.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .45; me.materials.append(mt)
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=.016, radius2=.004, depth=2, location=(0, 1, .0), rotation=(-math.pi / 2, 0, 0)); rib = bpy.context.object; rm = bpy.data.materials.new("r"); rm.use_nodes = True; rm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.30, .30, .12, 1); rib.data.materials.append(rm)
shoot((0, 1, 2), (0, 1, 0), 2, (1024, 1024), f"{TMP}_p.png")
from PIL import Image, ImageFilter
S = Image.new("RGBA", (2048, 1024))
for i in range(4): S.paste(Image.open(f"{TMP}_{i}.png").convert("RGBA"), (i % 2 * 512, i // 2 * 512))
S.paste(Image.open(f"{TMP}_p.png").convert("RGBA"), (1024, 0))
# colour bleeds out under the transparent part, so smaller mips keep the leaf colour at the edges
a = np.asarray(S).astype("f4") / 255; rgb = a[..., :3] * a[..., 3:]; al = a[..., 3:].copy(); out = a[..., :3].copy()
for r in (2, 6, 18, 60):
    bl = lambda x: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype("u1")).filter(ImageFilter.GaussianBlur(r))).astype("f4") / 255
    c2 = bl(rgb); a2 = bl(np.repeat(al, 3, 2)); ok = (a[..., 3:] < .35) & (a2[..., :1] > .02); fill = c2 / np.maximum(a2, 1e-3)
    if r == 2: done = a[..., 3:] >= .35
    upd = ok & ~done; out = np.where(upd, fill, out); done = done | upd
out[:, :1024] = np.clip(out[:, :1024] * (1.16, 1.36, .98), 0, 1)     # the crown is lit from outside, the card was taken in its shade
Image.fromarray((np.clip(np.dstack([out, a[..., 3]]), 0, 1) * 255).astype("u1"), "RGBA").save(OUT); print("mean", [out[y:y + 512, x:x + 512][a[y:y + 512, x:x + 512, 3] > .5].mean(0).round(2) for y, x in ((0, 0), (0, 512), (512, 0), (512, 512), (0, 1024))], [float((a[y:y + 512, x:x + 512, 3] > .36).mean().round(2)) for y, x in ((0, 0), (0, 512), (512, 0), (512, 512), (0, 1024))])
