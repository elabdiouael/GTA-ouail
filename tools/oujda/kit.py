"""The modelled facades (facade_models.py) as real geometry for the walls near the player -> kit_raw.glb

  python kit.py <work dir>
One mesh per bay and storey, k_<sheet layer>_<bay>_<storey>: origin at the bottom left corner of the bay on the wall plane, x along the wall, z out of it.
The picture that was baked from the same model is laid over it from the front, so the change from the flat wall to the real window cannot be seen.
"""
import sys, math, os, json
import numpy as np, shapely, bpy
WORK = sys.argv[1]; sys.argv = ["facade_models.py", WORK, WORK, f"{WORK}/bake"]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry.base import BaseGeometry
_buf = BaseGeometry.buffer
BaseGeometry.buffer = lambda s, d, quad_segs=None, **k: _buf(s, d, quad_segs=quad_segs or (3 if s.geom_type == "Point" and d < .4 else 6), **k)
import facade_models as F
_cyl = F.cyl; F.cyl = lambda m, x, y, r, z0, z1, n=20: _cyl(m, x, y, r, z0, z1, min(n, 6 if r < .08 else 10))
ORDER = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "side", "riad", "shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade"]
B, W = F.B, F.W
def clip(P, ax, lim, keep):
    """part of a polygon on one side of a plane"""
    o = []
    for a, b in zip(P, P[1:] + P[:1]):
        da, db = (a[ax] - lim) * keep, (b[ax] - lim) * keep
        if da >= 0: o.append(a)
        if da * db < 0: t = da / (da - db); o.append(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)))
    return o
LEAF = []
_leaf = F.leafdoor
def leafdoor(P, m, z=-.18, stud=False):
    """the two halves of a house door go into meshes of their own, so that they can swing"""
    main = F.g; F.g = F.G(); _leaf(P, m, z, stud); LEAF.append((F.g, P.bounds, z)); F.g = main
F.leafdoor = leafdoor
def leaves(sheet, W_, H):
    """l_<sheet>_<side>: origin at the hinge, on the outer face"""
    gl, (x0, y0, x1, y1), z = LEAF[-1]; cx = (x0 + x1) / 2
    for side in (0, 1):
        out = []
        for mat, (V, Q) in gl.m.items():
            for q in Q:
                c = clip([tuple(float(v) for v in V[i]) for i in q], 0, cx, 1 if side else -1)
                if len(c) < 3: continue
                a = np.array(c); n = np.cross(a[1] - a[0], a[2] - a[0]); n /= np.linalg.norm(n) + 1e-9; h = x1 if side else x0; uv = [(x / W_, min(H - .004, max(.004, y)) / H) for x, y, _ in c]
                out.append(([(x - h, y, zz - z) for x, y, zz in c], uv, tuple(n)))
                if abs(n[2]) > .5: out.append(([(x - h, y, 2 * (-.03) - (zz - z)) for x, y, zz in c][::-1], uv[::-1], tuple(-n)))      # the back looks like the front
        yield side, out, (x1 if side else x0, z)
def cells(name):
    fn, H = F.SHEETS[name]; fh = 3.1 if name in F.UPPER else 4.0; nf = 3 if name in F.UPPER else 1
    F.g = F.G(); F.HOLES.clear(); F.rng.seed(name); fn(); out = {}
    for mat, (V, Q) in F.g.m.items():
        for q in Q:
            p = [tuple(float(c) for c in V[i]) for i in q]; a = np.array(p)
            if mat == "wall" and np.abs(a[:, 2]).max() < 1e-4: continue          # the plain wall stays what it is
            n = np.zeros(3)
            for i in range(len(a)): n += np.cross(a[i] - a[0], a[(i + 1) % len(a)] - a[0])
            l = np.linalg.norm(n)
            if l < 1e-7: continue
            n /= l
            for b in range(max(0, int((a[:, 0].min() + 1e-4) // B)), min(2, int((a[:, 0].max() - 1e-4) // B)) + 1):
                for f in range(max(0, int((a[:, 1].min() + 1e-4) // fh)), min(nf - 1, int((a[:, 1].max() - 1e-4) // fh)) + 1):
                    c = p
                    for ax, lim, k in ((0, b * B, 1), (0, (b + 1) * B, -1), (1, f * fh, 1), (1, (f + 1) * fh, -1)):
                        c = clip(c, ax, lim, k)
                        if len(c) < 3: break
                    if len(c) < 3: continue
                    s = -.03 if abs(n[2]) < .5 else 0                                 # a side takes its colour from the solid part next to it
                    zt = max(q[2] for q in c); deep = zt - min(q[2] for q in c) > .06 and zt < .02                      # a reveal goes on like the wall it is cut from
                    uv = [(min(W - .004, max(.004, x + n[0] * (s - (zt - z_ if deep else 0)))) / W, min(H - .004, max(.004, y + n[1] * (s - (zt - z_ if deep else 0)))) / H) for x, y, z_ in c]
                    out.setdefault((b, f), []).append(([(x - b * B, y - f * fh, z) for x, y, z in c], uv, tuple(n)))
    return out
if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True); tot = 0; META = {}
    for li, name in enumerate(ORDER):
        cs = cells(name)
        todo = [(f"k_{li}_{b}_{f}", faces) for (b, f), faces in sorted(cs.items())]
        if name in ("doors", "medinaG"):
            for side, faces, hinge in leaves(name, W, 4.0): todo.append((f"l_{li}_{side}", faces)); META.setdefault("hinge", {}).setdefault(str(li), []).append([round(float(v), 3) for v in hinge])
        for x0, x1, y0, y1, z in F.PANES: b = int((x0 + .01) // B); todo.append((f"p_{li}_{b}_{len(todo)}", [([(x0 - b * B, y0, z), (x1 - b * B, y0, z), (x1 - b * B, y1, z), (x0 - b * B, y1, z)], [(0, 0), (x1 - x0, 0), (x1 - x0, y1 - y0), (0, y1 - y0)], (0, 0, 1))]))
        F.PANES.clear()
        for nm, faces in todo:
            v, uv, nr, fc = [], [], [], []
            for p, t, n in faces: i = len(v); v += p; uv += t; nr += [n] * len(p); fc.append(tuple(range(i, i + len(p))))
            me = bpy.data.meshes.new(nm); me.from_pydata([(x, -z, y) for x, y, z in v], [], fc); me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(uv, "f4").ravel())
            me.normals_split_custom_set([(x, -z, y) for x, y, z in nr]); o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o); tot += sum(len(q) - 2 for q in fc)
        print(name, {k: sum(len(q[0]) - 2 for q in c) for k, c in cs.items()})
    META["gaps"] = [[round(v, 2) for v in F.GAPS[i]] for i in range(15)]; json.dump(META, open(f"{WORK}/kit.json", "w")); print("triangles", tot); bpy.ops.export_scene.gltf(filepath=f"{WORK}/kit_raw.glb", export_format="GLB", export_yup=True, export_animations=False, export_materials="NONE")
