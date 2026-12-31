"""Builds every road vehicle in Blender from one parametric body surface.

usage: python build_vehicles.py <out dir> [names]     -> <name>.glb per vehicle + parked.glb (light versions for instancing)
Game axes: +Z forward, +X left, Y up, metres. Nodes: body, wheel_fl/fr/rl/rr, door, door_hole. Material names are bound to live materials at runtime.
"""
import bpy, math, sys, os, bmesh
import numpy as np
OUT = sys.argv[1]; ONLY = set(sys.argv[2].split(",")) if len(sys.argv) > 2 else None
MATS = dict(paint=((.7, .05, .05), .3, .25), paint2=((.92, .92, .9), .1, .35), glass=((.02, .03, .04), .1, .05), trim=((.018, .019, .022), .1, .6), chrome=((.75, .77, .8), 1, .18), headlight=((.95, .97, 1), .2, .1), brake=((.45, .01, .01), .1, .2), reverse=((.8, .8, .8), .1, .2), blinker=((.75, .3, .03), .1, .25), rim=((.55, .57, .6), .9, .3), tire=((.016, .016, .018), 0, .9), plate=((.93, .93, .9), 0, .5), inside=((.05, .048, .046), 0, .9), siren_red=((.6, .02, .02), .1, .2), siren_blue=((.02, .06, .6), .1, .2), sign=((.98, .9, .6), 0, .4), dark=((.006, .006, .007), 0, 1), cargo=((.42, .30, .17), 0, .9))
def mats():
    for n, (c, m, r) in MATS.items():
        if n in bpy.data.materials: continue
        q = bpy.data.materials.new(n); q.use_nodes = True; b = q.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Metallic"].default_value = m; b.inputs["Roughness"].default_value = r
class Mesh:
    def __init__(s): s.v, s.f, s.m = [], [], []
    def grid(s, P, mat, flip=False, close=False):
        """P[i][j] -> xyz"""
        b = len(s.v); n, m = len(P), len(P[0]); s.v += [tuple(p) for r in P for p in r]
        for i in range(n - 1 + close):
            for j in range(m - 1):
                q = (b + i * m + j, b + i * m + j + 1, b + (i + 1) % n * m + j + 1, b + (i + 1) % n * m + j); s.f.append(q[::-1] if flip else q); s.m.append(mat(i, j) if callable(mat) else mat)
    def box(s, c, d, mat, bev=.0):
        x, y, z = c; a, h, l = d[0] / 2, d[1] / 2, d[2] / 2; b = min(bev, a * .9, h * .9, l * .9); lv = [(-h, b), (-h + b, 0), (h - b, 0), (h, b)] if b else [(-h, 0), (h, 0)]; R = []
        for yy, i in lv:
            p = [(a - i, l - b), (a - b, l - i), (-a + b, l - i), (-a + i, l - b), (-a + i, -l + b), (-a + b, -l + i), (a - b, -l + i), (a - i, -l + b)] if b else [(a, l), (-a, l), (-a, -l), (a, -l)]; R.append([(x + u, y + yy, z + w) for u, w in p + p[:1]])
        s.grid(R, mat, True); k = len(R[0]) - 1; b0 = len(s.v); s.v += R[0][:k] + R[-1][:k]; s.f += [tuple(range(b0, b0 + k)), tuple(range(b0 + 2 * k - 1, b0 + k - 1, -1))]; s.m += [mat] * 2
    def cyl(s, c, r, l, axis, mat, seg=12, r2=None):
        r2 = r if r2 is None else r2; ax = "xyz".index(axis); o = [i for i in range(3) if i != ax]; R = []
        for e, rr in ((-.5, r), (.5, r2)):
            row = []
            for k in range(seg + 1): t = 2 * math.pi * k / seg; p = [0, 0, 0]; p[ax] = c[ax] + e * l; p[o[0]] = c[o[0]] + rr * math.cos(t); p[o[1]] = c[o[1]] + rr * math.sin(t); row.append(tuple(p))
            R.append(row)
        fl = axis == "y"; s.grid(R, mat, fl); b = len(s.v); s.v += R[0][:-1] + R[1][:-1]; a_, b_ = tuple(range(b, b + seg)), tuple(range(b + seg, b + 2 * seg)); s.f += [a_ if fl else a_[::-1], b_[::-1] if fl else b_]; s.m += [mat] * 2
    def lathe(s, prof, mat, seg, x0=0, cy=0, cz=0):
        R = [[(x0 + x, cy + r * math.cos(2 * math.pi * k / seg), cz + r * math.sin(2 * math.pi * k / seg)) for k in range(seg + 1)] for x, r in prof]; s.grid(R, mat, True)
    def obj(s, name, at=(0, 0, 0), angle=38):
        me = bpy.data.meshes.new(name); me.from_pydata([(x - at[0], -(z - at[2]), y - at[1]) for x, y, z in s.v], [], s.f); used = sorted(set(s.m)); [me.materials.append(bpy.data.materials[u]) for u in used]; me.polygons.foreach_set("material_index", [used.index(m) for m in s.m]); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0006); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.0004); bm.to_mesh(me); bm.free()
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.location = (at[0], -at[2], at[1]); return o
def curve(pts):
    xs, ys = np.array(pts, float).T; o = np.argsort(xs); xs, ys = xs[o], ys[o]; d = np.diff(ys) / np.diff(xs); m = np.concatenate([[d[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d[:-1], d[1:])], [d[-1]]])
    def f(x):
        x = min(max(x, xs[0]), xs[-1]); i = min(max(int(np.searchsorted(xs, x)) - 1, 0), len(xs) - 2); h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h; return float((2*t**3-3*t**2+1)*ys[i] + (t**3-2*t**2+t)*h*m[i] + (-2*t**3+3*t**2)*ys[i+1] + (t**3-t**2)*h*m[i+1])
    return f
class Body:
    """Closed plan outline (rounded rectangle) swept in height; the bottom edge follows the wheel arches."""
    def __init__(s, c, q):
        s.c, s.q = c, q; L, W = c["L"], c["W"]; s.zf, s.zr, s.w = L / 2, -L / 2, W / 2; s.top = curve([(z * L / 2, y) for z, y in c["top"]]); s.front = curve(c.get("front", [(0, 0), (1, 0)])); s.rear = curve(c.get("rear", [(0, 0), (1, 0)])); s.inset = curve(c.get("inset", [(0, .05), (.18, .012), (.45, 0), (.62, .012), (.9, .035), (.975, .055), (1, .085)]))
        cf, cr, bw, br = c.get("cf", .42), c.get("cr", .32), c.get("bow", .10), c.get("bowr", .06); n = [3, 6, 9][q]; out = []; w = s.w
        for k in range(n + 1): x = (w - cf) * k / n; out.append((x, s.zf - bw * (x / w) ** 2))
        z0 = s.zf - bw * ((w - cf) / w) ** 2; cx = w - cf
        for k in range(1, n + 1): t = math.pi / 2 * k / n; out.append((cx + cf * math.sin(t), z0 - cf * (1 - math.cos(t))))
        z1 = s.zr + br * ((w - cr) / w) ** 2; zs = {z0 - cf, z1 + cr}; A = c["arch"]
        for zw in c["axles"]: zs |= {zw + A * math.cos(math.pi * k / [8, 14, 22][q]) for k in range([9, 15, 23][q])} | {zw + A + .012, zw - A - .012}
        zs = sorted(z for z in zs if z1 + cr <= z <= z0 - cf + 1e-9); zz = [zs[0]]
        for z in zs[1:]:
            k = int((z - zz[-1]) / [.6, .3, .17][q]); zz += [zz[-1] + (z - zz[-1]) * (i + 1) / (k + 1) for i in range(k)] if k else []; zz.append(z)
        out += [(w, z) for z in sorted(zz, reverse=True)[1:]]
        for k in range(1, n + 1): t = math.pi / 2 * k / n; out.append((w - cr + cr * math.cos(t), z1 + cr - cr * math.sin(t)))
        for k in range(1, n + 1): x = (w - cr) * (1 - k / n); out.append((x, s.zr + br * (x / w) ** 2))
        s.o = np.array(out); s.S = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(s.o, axis=0).T))]); s.z0, s.z1 = z0 - cf, z1 + cr; s.iz = int(np.argmin(np.abs(s.o[:, 1] - s.z0) + np.abs(s.o[:, 0] - w)))
    def at(s, u): return np.array([np.interp(u, s.S, s.o[:, 0]), np.interp(u, s.S, s.o[:, 1])])
    def nrm(s, u): a, b = s.at(max(0, u - .01)), s.at(min(s.S[-1], u + .01)); d = b - a; return np.array([-d[1], d[0]]) / (np.hypot(*d) + 1e-9)
    def sz(s, z): return s.S[s.iz] + (s.z0 - z)                    # side position -> arc length
    def sx(s, x, rear=False): return float(np.interp(x, s.o[:2 * [3, 6, 9][s.q] + 1, 0], s.S[:2 * [3, 6, 9][s.q] + 1])) if not rear else s.S[-1] - x
    def sill(s, z):
        A = s.c["arch"]; r = s.c["R"]; y = s.c["sill"] + s.c.get("rise", .10) * (max(0, (z - s.c["axles"][0] - A) / 1.0) + max(0, (s.c["axles"][-1] - A - z) / 1.0))
        for zw in s.c["axles"]:
            if abs(z - zw) < A: y = max(y, r + math.sqrt(A * A - (z - zw) ** 2) * s.c.get("archy", 1.0))
        return y
    def P(s, u, y, off=0.0, side=1):
        p = s.at(u); n = s.nrm(u); t = s.top(p[1]); lo = s.c["sill"]; h = min(1, max(0, (y - lo) / (t - lo))); i = s.inset(h) - off - s.c.get("flare", 0) * sum(max(0, 1 - ((p[1] - zw) / (s.c["arch"] * 1.5)) ** 2) ** 2 for zw in s.c["axles"]) * max(0, 1 - abs(h - .42) / .5) * abs(n[0]); f = max(0, (p[1] - 0) / s.zf) ** 3 * s.front(h) - max(0, (p[1]) / s.zr) ** 3 * s.rear(h); return ((p[0] - n[0] * i) * side, y, p[1] - n[1] * i - f)
    def shell(s, M, mat="paint", capmat=None):
        H = [[0, .3, .6, .9, 1], [0, .1, .25, .45, .62, .78, .9, .96, 1], [0, .05, .14, .28, .42, .55, .66, .78, .88, .94, .975, 1]][s.q]
        for sd in (1, -1):
            R = []
            for u, (x, z) in zip(s.S, s.o): a, b = s.sill(z), s.top(z); R.append([s.P(u, a + (b - a) * h, 0, sd) for h in H])
            s.ring = R; M.grid(R, mat, sd < 0)
            cap = []
            for (x, z), r in zip(s.o, R):
                e = r[-1]; cap.append([(e[0] * k, e[1] + s.c.get("crown", .05) * (1 - k * k) * (e[0] / s.w) ** 2, e[2]) for k in ([1, .7, 0] if s.q == 0 else [1, .97, .85, .6, .3, 0])])
            M.grid(cap, capmat or mat, sd < 0)
            lip = [[r[0], (r[0][0] - sd * .06 * (0 if abs(z - s.zf) < .1 or abs(z - s.zr) < .1 else 1), r[0][1] - .004, r[0][2]), (r[0][0] - sd * .30 * (x / s.w), r[0][1] + .01, r[0][2] * .97)] for (x, z), r in zip(s.o, R)]; M.grid(lip, "trim", sd > 0)
        for zw in s.c["axles"]:                                     # wheel wells and floor
            A = s.c["arch"] + .015
            for sd in (1, -1): M.grid([[(sd * (s.w - .05), s.c["R"] + A * math.sin(t) * s.c.get("archy", 1), zw + A * math.cos(t)), (sd * (s.w - .42), s.c["R"] + A * math.sin(t) * s.c.get("archy", 1), zw + A * math.cos(t)), (sd * (s.w - .42), s.c["R"], zw)] for t in np.linspace(-.25, math.pi + .25, 13 if s.q else 5)], "dark", sd < 0)
        y = s.c["sill"] + .015; M.grid([[(-s.w * .72, y, z), (s.w * .72, y, z)] for z in (s.zr + .25, s.zf - .25)], "dark", True)
    def patch(s, M, C, mat, off=.006, sides=(1, -1), n=None, m=3, edge=True):
        """C: 4 corners (u,y): bottom-start, bottom-end, top-end, top-start"""
        C = np.array(C, float); n = n or max(2, int(abs(C[1][0] - C[0][0]) / [.5, .16, .09][s.q]) + 1); m = 2 if s.q == 0 else m
        for sd in sides:
            G = [[None] * m for _ in range(n)]
            for i in range(n):
                for j in range(m): a, b = i / (n - 1), j / (m - 1); p = (C[0] * (1 - a) + C[1] * a) * (1 - b) + (C[3] * (1 - a) + C[2] * a) * b; G[i][j] = s.P(p[0], p[1], off, sd)
            M.grid(G, mat, sd < 0)
            if edge and s.q and off > .012:
                ring = [(i, 0) for i in range(n)] + [(n - 1, j) for j in range(1, m)] + [(i, m - 1) for i in range(n - 2, -1, -1)] + [(0, j) for j in range(m - 2, -1, -1)]; E_ = []
                for i, j in ring: a, b = i / (n - 1), j / (m - 1); p = (C[0] * (1 - a) + C[1] * a) * (1 - b) + (C[3] * (1 - a) + C[2] * a) * b; E_.append([G[i][j], s.P(p[0], p[1], -.005, sd)])
                M.grid(E_, mat, sd > 0)
def house(M, B, g, c, q):
    """Greenhouse: stacked rings; windows, pillars and roof follow the same parameter lines."""
    y1 = g["roof"]; bf, rf, rr, br = g["z"]; wb, wr = B.w - g.get("in", .075), g["w"]; zb, zc = g.get("B", (bf + br) / 2), g.get("C"); y0f = B.top; cor = g.get("cor", .16)
    lv = [0, .10, .45, .80, .92, 1] if q else [0, .12, .9, 1]; seg = lambda a, b, n: [a + (b - a) * k / n for k in range(n)]; nq = [1, 2, 3][q]
    ks = {}
    def ring(t):
        zf, zr = bf + (rf - bf) * t, br + (rr - br) * t; w = wb + (wr - wb) * t ** 1.25; cf = cor * (1 - .25 * t); bow = g.get("bow", .16); pts = []; tag = []
        for k in range(2 * nq): x = (w - cf) * k / (2 * nq); pts.append((x, zf - bow * (x / w) ** 2)); tag.append("F")
        z0 = zf - bow * ((w - cf) / w) ** 2
        for k in range(nq + 1): a = math.pi / 2 * k / nq; pts.append((w - cf + cf * math.sin(a), z0 - cf * 1.1 * (1 - math.cos(a)))); tag.append("A")
        zs = z0 - cf * 1.1; ze = zr + cor * .9 + .03; stops = [(zs, "w0")] ; pB = zb + (rf - bf) * .10 * t
        cuts = [(zs - .05, "W"), (pB + .035, "B"), (pB - .035, "W")] + ([(zc + .03, "C"), (zc - .03, "W")] if zc is not None else []) + [(ze + g.get("cp", .16) * (1 + .3 * t), "D"), (ze, "D")]
        for i, (z, nm) in enumerate(cuts):
            p = pts[-1][1]; z = min(z, p - .012); k = ks.setdefault(i, 1 if abs(p - z) < .12 or q == 0 else 3)
            for e in range(1, k + 1): pts.append((w, p + (z - p) * e / k)); tag.append(nm if e == k else tag[-1])
        ze = min(ze, pts[-1][1])
        for k in range(1, nq + 1): a = math.pi / 2 * k / nq; pts.append((w - cor * (1 - math.cos(a)), ze - cor * .9 * math.sin(a))); tag.append("R" if k == nq else "D")
        w2, zz = pts[-1]; b2 = g.get("bowr", .08)
        for k in range(1, 2 * nq + 1): x = w2 * (1 - k / (2 * nq)); pts.append((x, zz - b2 * (1 - (x / w2) ** 2))); tag.append("R")
        return pts, tag
    ring0, tag = ring(0); rings = []
    for t in lv: p, _ = ring(t); rings.append([(x, (B.top(max(B.zr, min(B.zf, z))) - .012) * (1 - t) + (y1 - g.get("drop", .05) * (1 if t == 1 else 1) * ((z - (rf + rr) / 2) / (rf - rr)) ** 2 * 2) * t if t < 1 else y1 - .045 - g.get("drop", .05) * ((z - (rf + rr) / 2) / max(.4, (rf - rr) / 2)) ** 2, z) for x, z in p])
    n = len(lv) - 1
    def mat(i, j):
        if j == 0: return "trim"
        if j >= n - 1: return g.get("roofmat", "paint")
        T = tag[i]; return "glass" if T in "FWR" and not (T == "R" and g.get("noR")) and not (T == "W" and g.get("noW") and ring0[i][1] < zb) else ("trim" if T == "B" else "paint")
    for sd in (1, -1):
        G = [[(rings[j][i][0] * sd, rings[j][i][1], rings[j][i][2]) for j in range(len(lv))] for i in range(len(tag))]; M.grid(G, mat, sd < 0)
        cap = [[(r[0] * k, r[1] + (1 - k * k) * .055 * (abs(r[0]) / wr) ** 2, r[2]) for k in ([1, .9, .6, 0] if q else [1, 0])] for r in (g_[-1] for g_ in G)]; M.grid(cap, g.get("roofmat", "paint"), sd < 0)
def flip(M): M.f = [t[::-1] for t in M.f]; return M
def wheel(c, q, style, side):
    M = Mesh(); R, w = c["R"], c["tw"]; seg = [10, 20, 36][q]; r0 = R * c.get("rimr", .68); h = w / 2; s = side
    f = lambda p: [(x * s, r) for x, r in p]
    if q == 0: M.lathe(f([(-h, r0), (-h * .9, R), (h * .9, R), (h, r0)]), 'tire', seg); M.lathe(f([(h, r0), (h * .7, .001)]), 'rim', seg); return M if s > 0 else flip(M)
    M.lathe(f([(-h * .7, r0), (-h * .98, r0 + (R - r0) * .45), (-h * .86, R * .975), (-h * .5, R), (h * .5, R), (h * .86, R * .975), (h * .98, r0 + (R - r0) * .45), (h * .8, r0)]), "tire", seg)
    M.lathe(f([(h * .8, r0 * 1.01), (h * .84, r0 * .985), (h * .70, r0 * .93), (h * .1, r0 * .88), (-h * .7, r0 * .9)]), "rim", seg)
    M.lathe(f([(h * .05, r0 * .88), (h * .05, .001)]), "dark" if style != "steel" else "rim", seg)
    if q:
        n = dict(five=5, multi=10, steel=0, y=7, cap=0).get(style, 5); face = h * .72
        if n:
            for k in range(n):
                a = 2 * math.pi * k / n; pts = []
                for rr, hw, d in ((r0 * .12, .055 if n < 8 else .028, face * .8), (r0 * .55, .034 if n < 8 else .018, face * .92), (r0 * .95, .05 if n < 8 else .022, face)):
                    row = []
                    for t, dd in ((-hw, .035), (-hw * .8, 0), (hw * .8, 0), (hw, .035)): row.append((s * (d - dd), rr * math.cos(a) - t * math.sin(a), rr * math.sin(a) + t * math.cos(a)))
                    pts.append(row)
                M.grid(pts, "rim", s > 0)
        else: M.lathe(f([(h * .72, r0 * .94), (h * .60, r0 * .8), (h * .72, r0 * .55), (h * .86, r0 * .25), (h * .88, .001)]), "rim" if style == "steel" else "chrome", seg)
        M.lathe(f([(h * .5, r0 * .2), (h * .78, r0 * .19), (h * .82, r0 * .14), (h * .82, .001)]), "chrome" if style != "steel" else "trim", 14)
    return M
def seats(M, c, q):
    if q < 1: return
    y, z = c["seat"][1] - .06, c["seat"][2]; x = c["seat"][0]; rows = c.get("rows", [z] + ([z - .92] if c.get("back", True) else []))
    for rz in rows:
        for sx in (x, -x): M.box((sx, y - .02, rz + .02), (.46, .16, .5), "inside", .05); M.box((sx, y + .32, rz - .24), (.44, .58, .13), "inside", .05); M.box((sx, y + .69, rz - .27), (.24, .15, .09), "inside", .04)
    M.box((0, y + .24, z + c.get('dash', .86)), (c["W"] * .80, .22, .34), "inside", .06); a = .42; cy, cz = y + .30, z + .52; R = []
    for k in range(17): t = 2 * math.pi * k / 16; R.append([(x + (.17 + .014 * math.cos(b)) * math.cos(t), cy + (.17 + .014 * math.cos(b)) * math.sin(t) * math.cos(a) + .014 * math.sin(b) * math.sin(a), cz - (.17 + .014 * math.cos(b)) * math.sin(t) * -math.sin(a) + .014 * math.sin(b) * math.cos(a)) for b in np.linspace(0, 2 * math.pi, 6)])
    M.grid(R, "trim"); M.box((x, cy, cz + .02), (.1, .07, .05), "trim", .02); M.box((x, cy, cz), (.32, .03, .02), "trim")

def car(name, c, q=2):
    M = Mesh(); B = Body(c, q); B.shell(M, "paint", c.get("cap")); g = c.get("g"); T = B.top; sz, sx = B.sz, B.sx; L2 = c["L"] / 2; Y = lambda f, z: c["sill"] + (T(z) - c["sill"]) * f
    if g: house(M, B, g, c, q)
    seats(M, c, q); fz = lambda f: Y(f, L2 * .97); rz = lambda f: Y(f, -L2 * .97); ax = c["axles"]; A = c["arch"]
    # ---- lights, grille, bumpers
    for (a, b, lo, hi, m, off) in c.get("face", []): B.patch(M, [(sx(a), fz(lo)), (sx(b) if b < B.w else B.S[B.iz] + (b - B.w), fz(lo)), (sx(b) if b < B.w else B.S[B.iz] + (b - B.w), fz(hi)), (sx(a), fz(hi))], m, off, m=max(4, int((hi - lo) * 14)))
    for (a, b, lo, hi, m, off) in c.get("tail", []): B.patch(M, [(sx(b, 1), rz(lo)), (sx(a, 1), rz(lo)), (sx(a, 1), rz(hi)), (sx(b, 1), rz(hi))], m, off, m=max(4, int((hi - lo) * 14)))
    if c.get("grille", True) and q: 
        a, b, lo, hi = c.get("gr", (.0, .42, .40, .62)); n = 5
        for k in range(n): y0 = lo + (hi - lo) * (k + .3) / n; B.patch(M, [(sx(a), fz(y0)), (sx(b), fz(y0)), (sx(b), fz(y0 + (hi - lo) * .35 / n)), (sx(a), fz(y0 + (hi - lo) * .35 / n))], c.get("grm", "chrome"), .016, m=2)
    py = c.get("py", (.30, .30)); B.patch(M, [(0, fz(py[0])), (sx(.26), fz(py[0])), (sx(.26), fz(py[0]) + .11), (0, fz(py[0]) + .11)], "plate", .022, m=2); S1 = B.S[-1]; B.patch(M, [(S1 - .26, rz(py[1])), (S1, rz(py[1])), (S1, rz(py[1]) + .11), (S1 - .26, rz(py[1]) + .11)], "plate", .022, m=2)
    # ---- side details
    if q and c.get("doors"):
        for z in c["doors"]: B.patch(M, [(sz(z), Y(.10, z)), (sz(z) + .010, Y(.10, z)), (sz(z) + .010, Y(.985, z)), (sz(z), Y(.985, z))], "dark", .0025, m=8, n=2, edge=False)
        for z in c.get("handles", c["doors"][1:]): B.patch(M, [(sz(z + .24), Y(.80, z)), (sz(z + .07), Y(.80, z)), (sz(z + .07), Y(.80, z) + .032), (sz(z + .24), Y(.80, z) + .032)], c.get("handle", "paint"), .032, m=2)
    if c.get("rub"): lo, hi, m = c["rub"]; B.patch(M, [(sz(ax[0] - A - .05), Y(lo, 0)), (sz(ax[-1] + A + .05), Y(lo, 0)), (sz(ax[-1] + A + .05), Y(hi, 0)), (sz(ax[0] - A - .05), Y(hi, 0))], m, .012, m=2)
    if c.get("mir", True) and q:
        z = c.get("mz", (g["z"][0] - .42) if g else L2 - .6); y = (T(z) if g else c.get("my", 1.6)) + .09
        for sd in (1, -1): M.box((sd * (B.w + .06), y, z), (.20, .13, .10), c.get("mirm", "paint"), .035); M.box((sd * (B.w + .06), y, z - .052), (.15, .09, .008), "chrome"); M.box((sd * (B.w - .05), y - .05, z), (.14, .03, .05), "trim")
    if c.get("ex") and q:
        for x in c["ex"]: M.cyl((x, c["sill"] + .08, -L2 + .06), .04, .16, "z", "chrome", 12); M.cyl((x, c["sill"] + .08, -L2 - .022), .034, .004, "z", "dark", 12)
    if c.get("extra"): c["extra"](M, B, q, Y, sz, sx)
    objs = []
    if q == 0:
        for i, zw in enumerate(ax):
            for sd in (1, -1): W = wheel(c, 0, c["rim"], sd); b = len(M.v); M.v += [(x + sd * (c["track"]), y + c["R"], z + zw) for x, y, z in W.v]; M.f += [tuple(k + b for k in f) for f in W.f]; M.m += W.m
        return M
    objs.append(M.obj("body"))
    for i, zw in enumerate((ax[0], ax[-1])):
        for sd, t in ((1, "l"), (-1, "r")): objs.append(wheel(c, q, c["rim"], sd).obj("wheel_" + "fr"[i] + t, (0, 0, 0))); objs[-1].location = (sd * c["track"], -zw, c["R"])
    if c.get("doors") and g and not c.get("nodoor"):
        z0, z1 = c["doors"][0], c["doors"][1]; D = Mesh(); H = Mesh(); bot = lambda z: max(Y(.10, z), B.sill(z) + .03); n = 7; zs = np.linspace(z0 - .015, z1 + .015, n); ys = [0, .2, .4, .6, .8, .93, 1]
        G = [[B.P(sz(z), bot(z) + (Y(.985, z) - bot(z)) * k, .006, 1) for k in ys] for z in zs]; D.grid(G, "paint"); I = [[(p[0] - .07, p[1], p[2]) for p in r] for r in G]; D.grid(I, "inside", True); edge = G[0] + [r[-1] for r in G[1:]] + G[-1][::-1][1:] + [r[0] for r in G[::-1]][1:]; D.grid([[p, (p[0] - .07, p[1], p[2])] for p in edge], "paint", True); D.box((B.w + .012, Y(.80, z1), z1 + .16), (.03, .035, .18), c.get("handle", "paint"), .01)
        H.grid([[B.P(sz(z), bot(z) + (Y(.985, z) - bot(z)) * k, .004, 1) for k in ys] for z in zs], "dark"); objs.append(D.obj("door", (B.w - .03, 0, z0))); objs.append(H.obj("door_hole"))
    return objs
# ------------------------------------------------------------------ the catalogue
def lights(kind):
    F = dict(
      modern=([(.40, .97, .66, .84, "headlight", .008), (.40, .52, .62, .66, "blinker", .012), (0, .52, .10, .30, "trim", .008), (.58, .86, .14, .26, "trim", .008), (.66, .76, .16, .23, "headlight", .014), (0, .40, .52, .80, "trim", .008)], [(.44, .92, .64, .86, "brake", .010), (.46, .56, .66, .72, "reverse", .016), (0, .84, .06, .22, "trim", .008), (.78, .92, .66, .70, "blinker", .016)]),
      round=([(0, .46, .56, .74, "trim", .008), (.50, .86, .56, .80, "headlight", .010), (.86, 1.0, .56, .74, "blinker", .010), (0, .96, .20, .30, "trim", .018)], [(.52, .84, .56, .80, "brake", .010), (.36, .52, .56, .66, "reverse", .010), (0, .9, .20, .30, "trim", .018)]),
      classic=([(0, .42, .50, .88, "trim", .010), (.50, .84, .56, .84, "headlight", .012), (.84, 1.02, .56, .84, "blinker", .012), (0, 1.1, .24, .40, "chrome", .045)], [(.46, .86, .52, .82, "brake", .012), (.36, .46, .52, .82, "reverse", .012), (0, 1.0, .24, .40, "chrome", .045)]),
      sport=([(.42, .90, .58, .80, "headlight", .008), (0, .84, .08, .36, "trim", .008), (.60, .80, .44, .50, "blinker", .010)], [(.10, .88, .70, .80, "brake", .012), (0, .86, .06, .36, "trim", .010), (.60, .80, .42, .48, "reverse", .012)]))[kind]; return dict(face=F[0], tail=F[1])
def taxi_roof(M, B, q, Y, sz, sx, y, z, col="sign"): M.box((0, y + .10, z), (.62, .16, .20), col, .03); M.box((0, y + .02, z), (.9, .03, .26), "trim", .01); [M.box((sd * .55, y + .05, z + dz), (.04, .05, .04), "trim") for sd in (1, -1) for dz in (-.4, .4)]
def rack(M, y, z0, z1, w, load=None):
    for sd in (1, -1): M.box((sd * w, y, (z0 + z1) / 2), (.03, .03, z0 - z1), "chrome")
    for k in range(5): M.box((0, y - .01, z1 + (z0 - z1) * k / 4), (2 * w, .025, .03), "chrome")
def lightbar(M, y, z, w): M.box((0, y + .03, z), (w * 1.02, .05, .26), "trim", .02); [M.box((sd * w * .27, y + .10, z), (w * .46, .10, .24), "siren_red" if sd > 0 else "siren_blue", .03) for sd in (1, -1)]
def stripe(B, M, lo, hi, m, Y, sz, off=.004, arches=True): z0, z1 = B.z0 - .02, B.z1 + .02; ax, A = B.c["axles"], B.c["arch"]; [B.patch(M, [(sz(a), Y(lo, a)), (sz(b), Y(lo, b)), (sz(b), Y(hi, b)), (sz(a), Y(hi, a))], m, off, m=2, edge=False) for a, b in ((z0, ax[0] + A), (ax[0] + A, ax[0] - A), (ax[0] - A, ax[-1] + A), (ax[-1] + A, ax[-1] - A), (ax[-1] - A, z1)) if arches or not any(abs((a + b) / 2 - w) < A * .5 for w in ax)]
sedan_top = [(-1, .80), (-.96, .95), (-.80, 1.00), (-.40, .97), (.05, .95), (.36, .93), (.62, .86), (.88, .76), (.97, .68), (1, .60)]
base = dict(sill=.24, R=.32, tw=.21, arch=.375, doors=(.86, -.10, -1.02), rim="five", ex=(.5,))
CARS = dict(
  sedan=dict(base, L=4.55, W=1.80, track=.80, axles=(1.38, -1.26), top=sedan_top, g=dict(z=(1.02, .22, -1.05, -1.72), roof=1.46, w=.58, B=-.14, C=-1.03), seat=(.38, .50, .05), rim="multi", **lights("modern")),
  hatch=dict(base, L=3.95, W=1.74, track=.77, axles=(1.24, -1.24), R=.30, arch=.355, top=[(-1, .84), (-.95, .96), (-.7, .98), (0, .95), (.42, .92), (.66, .85), (.90, .74), (.97, .66), (1, .58)], g=dict(z=(1.02, .24, -1.35, -1.86), roof=1.48, w=.58, B=-.12, C=-1.0, cp=.24), seat=(.36, .52, .08), doors=(.86, -.08, -.98), **lights("modern")),
  petit_taxi=dict(base, L=3.80, W=1.66, track=.73, axles=(1.20, -1.18), R=.285, arch=.34, top=[(-1, .84), (-.95, .94), (-.7, .96), (0, .93), (.40, .91), (.64, .86), (.90, .77), (.97, .68), (1, .58)], g=dict(z=(1.0, .34, -1.40, -1.80), roof=1.46, w=.58, B=-.06, C=-.96, cp=.22), seat=(.34, .52, .10), doors=(.88, -.03, -.92), rim="steel", handle="trim", mirm="trim", rub=(.40, .48, "trim"), extra=lambda M, B, q, Y, sz, sx: (taxi_roof(M, B, q, Y, sz, sx, 1.46, -.30), rack(M, 1.53, .10, -1.15, .52)), **lights("round")),
  grand_taxi=dict(base, L=4.72, W=1.79, track=.78, axles=(1.42, -1.38), R=.325, arch=.37, sill=.27, cf=.20, cr=.18, bow=.04, top=[(-1, .86), (-.97, .96), (-.80, .99), (-.4, .97), (.1, .96), (.40, .96), (.70, .93), (.95, .88), (.985, .84), (1, .76)], g=dict(z=(1.0, .36, -1.02, -1.62), roof=1.45, w=.62, B=-.10, C=-1.02, cor=.10, cp=.2, bow=.08), seat=(.38, .52, .08), doors=(.90, -.07, -1.0), rim="cap", handle="chrome", mirm="chrome", gr=(0, .40, .50, .88), rub=(.50, .55, "chrome"), extra=lambda M, B, q, Y, sz, sx: taxi_roof(M, B, q, Y, sz, sx, 1.45, -.25), **lights("classic")),
  s600=dict(base, L=5.21, W=1.89, track=.82, axles=(1.62, -1.52), R=.345, arch=.395, tw=.235, sill=.25, cf=.24, cr=.20, bow=.07, bowr=.02, top=[(-1, .84), (-.975, .98), (-.80, 1.03), (-.4, 1.01), (.08, .99), (.38, .98), (.70, .94), (.93, .87), (.98, .80), (1, .70)], g=dict(z=(1.12, .34, -1.18, -1.92), roof=1.49, w=.65, B=-.12, C=-1.12, cor=.12, cp=.2, bow=.08), seat=(.40, .52, .06), doors=(1.0, -.10, -1.10), rim="multi", handle="paint", gr=(0, .30, .46, .92), rub=(.44, .50, "trim"), ex=(.56, .66), face=[(0, .32, .42, .95, "chrome", .012), (.36, .88, .58, .86, "headlight", .014), (.90, .97, .58, .86, "blinker", .014), (0, 1.05, .16, .36, "paint", .05), (0, .60, .06, .14, "trim", .02)], tail=[(.44, .92, .50, .84, "brake", .014), (.34, .44, .50, .84, "reverse", .014), (0, 1.0, .16, .36, "paint", .05), (0, .32, .62, .66, "chrome", .016)], extra=lambda M, B, q, Y, sz, sx: (stripe(B, M, .985, 1.0, "chrome", Y, sz, .006, False), M.cyl((0, 1.0, 2.44), .004, .07, "y", "chrome", 6), M.cyl((0, 1.055, 2.44), .034, .006, "z", "chrome", 18)) if q else None),
  phantom=dict(base, L=5.83, W=1.99, track=.85, axles=(1.98, -1.58), R=.395, arch=.44, tw=.26, sill=.27, cf=.12, cr=.24, bow=.03, bowr=.03, rise=.02, top=[(-1, .86), (-.975, 1.02), (-.80, 1.10), (-.4, 1.11), (.08, 1.11), (.36, 1.11), (.70, 1.09), (.95, 1.04), (.985, .99), (1, .88)], g=dict(z=(1.16, .46, -1.52, -2.20), roof=1.63, w=.66, B=-.16, C=-1.30, cor=.12, cp=.34, bow=.06), seat=(.42, .62, .06), doors=(1.04, -.14, -1.26), rim="five", handle="chrome", gr=(0, .34, .34, .96), ex=(.6,), face=[(0, .37, .28, 1.0, "chrome", .030), (.46, .82, .66, .82, "headlight", .012), (.50, .74, .40, .52, "headlight", .012), (0, .95, .06, .18, "trim", .02)], tail=[(.60, .80, .50, .86, "brake", .012), (0, .92, .14, .19, "chrome", .02), (0, .30, .58, .62, "chrome", .014)], extra=lambda M, B, q, Y, sz, sx: (stripe(B, M, .80, .985, "chrome", Y, sz, .006, False), M.box((0, 1.10, 2.84), (.05, .10, .07), "chrome", .015), [M.box((sd * (k + .5) * .052, .80, 2.955), (.018, .50, .02), "chrome") for sd in (1, -1) for k in range(6)]) if q else None),
  suv=dict(base, L=4.60, W=1.92, track=.84, axles=(1.42, -1.38), R=.40, arch=.46, tw=.27, sill=.42, cf=.10, cr=.08, bow=.02, bowr=.01, rise=.02, flare=.05, top=[(-1, 1.18), (-.985, 1.22), (0, 1.22), (.42, 1.21), (.80, 1.18), (.97, 1.14), (.99, 1.10), (1, 1.0)], g=dict(z=(.92, .66, -2.12, -2.26), roof=1.94, w=.76, B=.02, C=-.98, cor=.06, cp=.10, bow=.03, bowr=.01, drop=.02), seat=(.42, .84, .30), doors=(.98, .05, -.92), rim="multi", gr=(0, .44, .58, .84), handle="trim", inset=[(0, .02), (.1, 0), (.9, .0), (.97, .012), (1, .04)], face=[(0, .46, .54, .88, "trim", .010), (.54, .82, .56, .86, "headlight", .02), (.84, .93, .58, .84, "blinker", .012), (0, 1.0, .06, .36, "trim", .03)], tail=[(.76, .92, .36, .60, "brake", .014), (.76, .92, .30, .36, "reverse", .014), (0, 1.0, .02, .20, "trim", .03)], extra=lambda M, B, q, Y, sz, sx: (M.cyl((0, 1.12, -2.40), .37, .20, "z", "tire", 24), M.cyl((0, 1.12, -2.50), .28, .03, "z", "paint", 24), [M.box((sd * .99, .36, 0), (.16, .05, 1.7), "trim", .02) for sd in (1, -1)])),
  pickup=dict(base, L=5.20, W=1.88, track=.82, axles=(1.62, -1.52), R=.39, arch=.45, tw=.26, sill=.44, cf=.26, cr=.10, bow=.06, bowr=.01, rise=.04, flare=.03, top=[(-1, 1.10), (-.98, 1.14), (-.28, 1.14), (-.2, 1.13), (.2, 1.12), (.42, 1.10), (.70, 1.06), (.93, .98), (.98, .90), (1, .80)], g=dict(z=(1.16, .52, -.52, -.72), roof=1.78, w=.66, B=.06, C=-.62, cp=.05, cor=.10, bowr=.02), seat=(.40, .80, .28), back=False, rows=[.28, -.36], doors=(1.02, .10, -.68), rim="five", ex=None, gr=(0, .48, .50, .80), extra=lambda M, B, q, Y, sz, sx: (M.box((0, 1.146, -1.66), (1.50, .012, 1.72), "dark"), [M.box((sd * .82, 1.17, -1.66), (.08, .05, 1.8), "trim", .015) for sd in (1, -1)], M.box((0, 1.17, -2.52), (1.6, .05, .06), "trim", .015), M.cyl((0, 1.45, -.86), .03, 1.4, "x", "chrome", 10), [M.cyl((sd * .70, 1.30, -.86), .03, .32, "y", "chrome", 10) for sd in (1, -1)]), **lights("modern")),
  van=dict(base, L=4.95, W=1.92, track=.83, axles=(1.62, -1.45), R=.335, arch=.40, sill=.30, cf=.34, cr=.12, bow=.10, bowr=.02, top=[(-1, 1.90), (-.985, 1.98), (-.5, 2.02), (.1, 2.0), (.28, 1.94), (.40, 1.74), (.55, 1.40), (.68, 1.14), (.86, 1.02), (.96, .90), (1, .76)], inset=[(0, .04), (.12, .008), (.4, 0), (.6, .02), (.9, .09), (.97, .12), (1, .19)], seat=(.42, .86, .98), dash=.52, back=False, doors=None, mz=1.36, my=1.18, ex=None, rim="steel", mirm="trim", glasswork="van", rub=(.22, .28, "trim"), extra=lambda M, B, q, Y, sz, sx: van_glass(M, B, q, Y, sz, sx), face=[(.46, .92, .58, .86, "headlight", .008), (0, .44, .50, .74, "trim", .008), (0, .80, .06, .30, "trim", .010)], tail=[(.80, .91, .32, .60, "brake", .010), (.80, .91, .28, .32, "reverse", .010), (0, .9, .02, .12, "trim", .02), (.02, .74, .56, .86, "glass", .008), (0, .006, .12, .95, "dark", .009)]),
  minibus=dict(base, L=5.90, W=2.02, track=.86, axles=(2.10, -1.75), R=.35, arch=.42, sill=.32, cf=.30, cr=.12, bow=.10, bowr=.02, top=[(-1, 2.36), (-.985, 2.46), (-.5, 2.52), (.30, 2.50), (.44, 2.42), (.52, 2.18), (.64, 1.66), (.74, 1.26), (.88, 1.12), (.96, .98), (1, .80)], inset=[(0, .04), (.12, .008), (.4, 0), (.6, .02), (.9, .09), (.97, .12), (1, .19)], seat=(.46, .92, 1.42), dash=.52, back=False, rows=[1.42, .5, -.4, -1.3], doors=None, mz=1.78, my=1.32, ex=None, rim="steel", mirm="trim", rub=(.20, .25, "trim"), extra=lambda M, B, q, Y, sz, sx: van_glass(M, B, q, Y, sz, sx, True), face=[(.50, .96, .58, .86, "headlight", .008), (0, .48, .50, .74, "trim", .008), (0, .84, .06, .30, "trim", .010)], tail=[(.84, .95, .26, .50, "brake", .010), (.84, .95, .22, .26, "reverse", .010), (0, .9, .02, .10, "trim", .02), (.02, .78, .54, .84, "glass", .008), (0, .006, .10, .95, "dark", .009)]),
  bus=dict(base, L=11.6, W=2.50, track=1.06, axles=(3.55, -2.75), R=.48, arch=.56, tw=.28, sill=.34, cf=.30, cr=.18, bow=.12, bowr=.03, rise=.03, crown=.05, top=[(-1, 2.86), (-.992, 2.98), (-.9, 3.02), (.9, 3.02), (.985, 2.98), (1, 2.84)], front=[(0, 0), (.4, 0), (1, .16)], inset=[(0, .03), (.06, .0), (.9, .0), (.96, .03), (1, .14)], seat=(.70, 1.16, 4.55), back=False, rows=[4.55, 2.6, 1.7, .8, -.1, -1.0, -1.9, -2.8, -3.7, -4.6], doors=None, my=2.1, mz=5.55, mirm="trim", ex=None, rim="steel", rimr=.60, grille=False, extra=lambda M, B, q, Y, sz, sx: bus_bits(M, B, q, Y, sz, sx), face=[(0, 1.02, .34, .82, "glass", .010), (.72, 1.06, .14, .24, "headlight", .012), (.60, .72, .14, .24, "blinker", .012), (0, .70, .85, .95, "dark", .012), (0, .55, .855, .94, "sign", .016), (0, 1.0, .02, .08, "trim", .014)], tail=[(0, .90, .50, .80, "glass", .010), (.98, 1.12, .12, .34, "brake", .012), (.98, 1.12, .34, .38, "blinker", .012), (0, .8, .10, .28, "trim", .012), (.98, 1.12, .09, .12, "reverse", .012)], py=(.09, .04)),
  truck=dict(base, L=6.60, W=2.10, track=.88, axles=(2.30, -1.70), R=.42, arch=.50, tw=.30, sill=.50, cf=.24, cr=.06, bow=.08, bowr=.0, rise=.0, top=[(-1, .98), (.38, .98), (.40, 2.18), (.46, 2.30), (.88, 2.30), (.955, 2.22), (1, 2.0)], front=[(0, 0), (.45, 0), (1, .34)], inset=[(0, .02), (.1, 0), (.9, .02), (.97, .05), (1, .12)], seat=(.52, 1.24, 2.30), dash=.52, back=False, doors=None, my=1.72, mz=2.98, mirm="trim", ex=None, rim="steel", grm="trim", gr=(0, .5, .30, .44), extra=lambda M, B, q, Y, sz, sx: truck_bits(M, B, q, Y, sz, sx), face=[(.62, .94, .20, .32, "headlight", .012), (.94, 1.04, .20, .32, "blinker", .012), (0, 1.0, .02, .14, "trim", .03), (0, .56, .26, .46, "trim", .010), (0, .93, .52, .90, "glass", .010)], tail=[(.70, .92, .40, .8, "brake", .02), (.52, .70, .40, .8, "blinker", .02)], py=(.05, .2)),
  porsche=dict(base, L=4.52, W=1.88, track=.80, axles=(1.24, -1.20), R=.345, tw=.29, arch=.385, sill=.17, flare=.05, cf=.62, cr=.56, bow=.20, bowr=.14, rise=.06, top=[(-1, .72), (-.95, .84), (-.8, .92), (-.5, .92), (0, .84), (.32, .84), (.55, .80), (.80, .70), (.95, .54), (1, .44)], g=dict(z=(1.02, .20, -.62, -1.80), roof=1.27, w=.52, B=-.26, cor=.20, cp=.22, bow=.24, drop=.06), seat=(.36, .30, -.06), back=False, doors=(.80, -.34), handles=[-.34], rim="y", ex=(.12,), grille=False, extra=lambda M, B, q, Y, sz, sx: (M.box((0, 1.20, -2.02), (1.62, .035, .30), "trim", .015), [M.box((sd * .48, 1.06, -1.92), (.03, .28, .12), "trim") for sd in (1, -1)]), face=[(.44, .80, .62, .98, "headlight", .012), (0, .84, .08, .34, "trim", .008)], tail=[(0, .90, .66, .75, "brake", .012), (0, .86, .06, .30, "trim", .010), (.66, .84, .50, .56, "reverse", .010)]),
  lamborghini=dict(base, L=4.80, W=2.03, track=.87, axles=(1.42, -1.32), R=.345, tw=.33, arch=.375, archy=.95, sill=.14, flare=.03, cf=.50, cr=.22, bow=.26, bowr=.05, rise=.05, top=[(-1, .80), (-.97, .90), (-.6, .92), (-.2, .84), (.10, .82), (.40, .80), (.62, .75), (.80, .62), (.93, .45), (1, .34)], g=dict(z=(1.30, .10, -.62, -1.70), roof=1.15, w=.52, B=-.26, cor=.14, cp=.26, bow=.18, noR=True, drop=.04), inset=[(0, .10), (.22, .02), (.5, 0), (.56, .03), (.9, .05), (.97, .07), (1, .11)], seat=(.40, .22, .0), back=False, doors=(.92, -.34), handles=[], rim="y", ex=(.14,), grille=False, extra=lambda M, B, q, Y, sz, sx: super_bits(M, B, q, Y, sz, sx, 1), face=[(.46, .92, .60, .80, "headlight", .008), (.30, .96, .06, .46, "trim", .008), (0, .3, .06, .2, "trim", .01)], tail=[(.34, .90, .72, .78, "brake", .014), (0, .96, .06, .62, "trim", .010), (.5, .6, .72, .78, "reverse", .016)]),
  bugatti=dict(base, L=4.56, W=2.04, track=.87, axles=(1.38, -1.33), R=.36, tw=.33, arch=.40, sill=.15, flare=.05, cf=.66, cr=.50, bow=.24, bowr=.12, rise=.05, top=[(-1, .78), (-.95, .90), (-.6, .97), (-.2, .92), (.10, .86), (.40, .84), (.70, .76), (.92, .60), (1, .46)], g=dict(z=(1.14, .14, -.66, -1.86), roof=1.21, w=.50, B=-.28, cor=.22, cp=.28, bow=.24, noR=True, drop=.05), seat=(.38, .26, .0), back=False, doors=(.88, -.36), handles=[], rim="multi", ex=(.10,), gr=(0, .20, .10, .72), extra=lambda M, B, q, Y, sz, sx: super_bits(M, B, q, Y, sz, sx, 2), face=[(0, .22, .06, .76, "trim", .010), (.44, .90, .68, .80, "headlight", .010), (.34, .92, .08, .36, "trim", .008)], tail=[(0, .96, .70, .75, "brake", .012), (0, .94, .08, .64, "trim", .010)]),
  charger_police=dict(base, L=4.90, W=1.90, track=.84, axles=(1.50, -1.45), R=.36, tw=.24, arch=.415, flare=.02, top=[(-1, .86), (-.96, .99), (-.80, 1.03), (-.40, 1.00), (.05, .97), (.36, .96), (.66, .91), (.90, .82), (.97, .74), (1, .64)], g=dict(z=(1.02, .20, -1.05, -1.86), roof=1.47, w=.60, B=-.16, C=-1.06), seat=(.40, .52, .05), doors=(.86, -.12, -1.04), rim="five", grm="trim", extra=lambda M, B, q, Y, sz, sx: (lightbar(M, 1.475, -.25, 1.14), M.box((0, .56, 2.50), (1.0, .34, .06), "trim", .02), [M.box((sd * .32, .60, 2.54), (.07, .42, .08), "trim", .02) for sd in (1, -1)], stripe(B, M, .66, .72, "siren_red", Y, sz), stripe(B, M, .56, .62, "brakestripe" if 0 else "siren_blue", Y, sz)), **lights("modern")),
  swat_suv=dict(base, L=5.70, W=2.24, track=.96, axles=(1.85, -1.60), R=.50, arch=.58, tw=.34, sill=.62, cf=.16, cr=.08, bow=.03, bowr=.0, rise=.02, top=[(-1, 1.55), (-.985, 1.60), (0, 1.60), (.36, 1.58), (.60, 1.48), (.95, 1.36), (.985, 1.30), (1, 1.18)], g=dict(z=(1.10, .74, -2.60, -2.80), roof=2.52, w=.88, B=.16, C=-.90, cor=.07, cp=.24, bow=.03, bowr=.01, drop=.02), seat=(.48, 1.18, .42), doors=(1.12, .18, -.86), rim="steel", handle="trim", mirm="trim", inset=[(0, .02), (.1, 0), (.9, .0), (.97, .012), (1, .04)], ex=None, grm="trim", extra=lambda M, B, q, Y, sz, sx: (lightbar(M, 2.52, .30, 1.3), M.box((0, 1.0, 2.98), (1.9, .5, .14), "trim", .03), [M.box((sd * 1.15, .52, -.1), (.2, .06, 2.4), "trim", .02) for sd in (1, -1)], M.cyl((0, 2.60, -1.2), .42, .12, "y", "trim", 20)), face=[(0, .50, .40, .84, "trim", .010), (.60, .90, .52, .84, "headlight", .016), (.92, 1.0, .52, .84, "blinker", .012)], tail=[(.86, 1.06, .30, .52, "brake", .014), (.86, 1.06, .24, .30, "reverse", .014)]),
  scooter=None, triporteur=None)
def van_glass(M, B, q, Y, sz, sx, bus=False):
    c = B.c; T = B.top; u = B.sx                                      # windscreen lies on the sloping cap
    zs = [z for z in np.linspace(*((1.86, 1.02) if not bus else (2.30, 1.52)), 8)]; W = lambda z: B.P(B.sz(z), T(z), 0, 1)[0] * .93 if z < B.z0 else B.w * .72
    G = [[(x, T(z) + .010 + c.get("crown", .05) * (1 - (x / W(z)) ** 2 * .86) * (W(z) / B.w) ** 2, z) for x in np.linspace(W(z), -W(z), 9)] for z in zs]; M.grid(G, "glass", True)
    z0 = zs[2]; z1 = zs[-1] - .42; lo = 1.14 if not bus else 1.36; B.patch(M, [(sz(z0 - .02), lo), (sz(z1), lo), (sz(z1), T(-1) * .86), (sz(zs[-2]), T(-1) * .86)], "glass", .006, m=4)
    if bus:
        for k in range(4): a = z1 - .10 - k * .98; B.patch(M, [(sz(a), lo), (sz(a - .90), lo), (sz(a - .90), T(-1) * .86), (sz(a), T(-1) * .86)], "glass", .006, m=4)
        rack(M, 2.60, 1.0, -2.4, .74)
    if q:
        for z in ((1.55, .62, -.55) if not bus else (2.02, .98, -.30)): B.patch(M, [(sz(z), Y(.08, z)), (sz(z) + .012, Y(.08, z)), (sz(z) + .012, Y(.93, -1)), (sz(z), Y(.93, -1))] if z < .9 or bus and z < 1.4 else [(sz(z), .55), (sz(z) + .012, .55), (sz(z) + .012, 1.1), (sz(z), 1.1)], "dark", .003, m=9, n=2, edge=False)
        for z in (.72, .44): B.patch(M, [(sz(z + .1), 1.02), (sz(z - .06), 1.02), (sz(z - .06), 1.06), (sz(z + .1), 1.06)], "trim", .03, m=2)
def bus_bits(M, B, q, Y, sz, sx):
    lo, hi = 1.36, 2.52; stripe(B, M, .02, .17, "paint2", Y, sz, arches=False)
    for k in range(8): a = 4.62 - k * 1.26; B.patch(M, [(sz(a), lo), (sz(a - 1.18), lo), (sz(a - 1.18), hi), (sz(a), hi)], "glass", .008, m=3)
    for a in (5.10, .55, -4.2):                                       # doors on the kerb side (right = -X)
        B.patch(M, [(sz(a), .46), (sz(a - 1.05), .46), (sz(a - 1.05), hi), (sz(a), hi)], "glass", .012, sides=(-1,), m=4); B.patch(M, [(sz(a - .51), .42), (sz(a - .55), .42), (sz(a - .55), hi), (sz(a - .51), hi)], "trim", .02, sides=(-1,), m=3)
    M.box((0, 3.10, -2.5), (1.7, .20, 2.4), "paint2", .06); M.box((0, 3.08, 2.4), (1.2, .14, 1.2), "paint2", .05)
def truck_bits(M, B, q, Y, sz, sx):
    B.patch(M, [(sz(2.86), 1.44), (sz(1.75), 1.44), (sz(1.75), 2.06), (sz(2.62), 2.06)], "glass", .008, m=3); M.box((0, 1.06, -1.05), (2.16, .12, 4.45), "cargo"); 
    for sd in (1, -1):
        M.box((sd * 1.08, 1.42, -1.05), (.05, .62, 4.45), "paint", .01); [M.box((sd * 1.115, 1.42, 1.1 - k * .72), (.03, .66, .06), "paint2") for k in range(7)]
    for z in (1.16, -3.26): M.box((0, 1.42 if z < 0 else 1.6, z), (2.16, .62 if z < 0 else .98, .05), "paint", .01)
    r = np.random.default_rng(4)
    for k in range(26): x, z = r.uniform(-.8, .8), r.uniform(-3.0, .9); M.box((x, 1.28 + r.uniform(0, .5), z), (r.uniform(.35, .6), r.uniform(.25, .4), r.uniform(.4, .7)), ["cargo", "paint2", "cargo", "trim"][k % 4], .05) if q else None
    M.box((0, 1.5, -1.05), (1.9, .74, 4.0), "cargo", .12)
def super_bits(M, B, q, Y, sz, sx, k):
    for i in range(5): z = -1.05 - i * .16; y = B.top(z) + .20 - i * .035; M.box((0, y, z), (.86 - i * .02, .02, .10), "dark")
    B.patch(M, [(sz(-.52), .34), (sz(-.86), .40), (sz(-.86), .74), (sz(-.60), .74)], "dark", .006, m=3); B.patch(M, [(sz(.95), .17), (sz(-.85), .17), (sz(-.85), .24), (sz(.95), .22)], "trim", .035, m=2)
    if k == 1: M.box((0, 1.08, -2.22), (1.72, .03, .26), "trim", .012); [M.box((sd * .55, .98, -2.16), (.03, .2, .16), "trim") for sd in (1, -1)]
    else: B.patch(M, [(sz(-.40), .30), (sz(-.47), .30), (sz(-.98), 1.0 if 0 else .90), (sz(-.92), .90)], "chrome", .012, m=5)
def two(name, q=2):
    """scooter / cargo tricycle"""
    M = Mesh(); tri = name == "triporteur"; R = .28 if tri else .24; zf, zr = (1.22, -1.05) if tri else (.66, -.62); c = dict(R=R, tw=.12 if not tri else .15, rimr=.62)
    def tube(pts, r, m, seg=8):
        for a, b in zip(pts[:-1], pts[1:]):
            a, b = np.array(a, float), np.array(b, float); d = b - a; l = np.linalg.norm(d); d /= l; u = np.cross(d, (1, 0, .1)); u /= np.linalg.norm(u); v = np.cross(d, u); M.grid([[tuple(p + r * (u * math.cos(t) + v * math.sin(t))) for t in np.linspace(0, 2 * math.pi, seg + 1)] for p in (a - d * r * .3, b + d * r * .3)], m, True)
    for sd in (1, -1): tube([(sd * .085, R, zf), (sd * .075, .72, zf - .13)], .022, "chrome")
    tube([(0, .70, zf - .12), (0, 1.0, zf - .26)], .04, "trim"); tube([(-.34, 1.02, zf - .36), (-.10, 1.02, zf - .27), (.10, 1.02, zf - .27), (.34, 1.02, zf - .36)], .016, "chrome"); [M.cyl((sd * .33, 1.02, zf - .36), .022, .12, "x", "trim", 10) for sd in (1, -1)]; [M.box((sd * .30, 1.22, zf - .26), (.13, .085, .025), "chrome", .02) for sd in (1, -1)]; [tube([(sd * .24, 1.03, zf - .32), (sd * .30, 1.2, zf - .27)], .008, "trim", 6) for sd in (1, -1)]
    M.box((0, .92, zf - .13), (.25, .24, .15), "paint", .06); M.cyl((0, .92, zf - .045), .075, .03, "z", "headlight", 16); fen = [[(x, R + rr * math.sin(t), zf + rr * math.cos(t)) for x, rr in ((-.08, R + .01), (-.05, R + .04), (0, R + .05), (.05, R + .04), (.08, R + .01))] for t in np.linspace(.5, 2.7, 9)]; M.grid(fen, "paint"); M.grid(fen, "trim", True)
    if not tri:
        G = [[(x * w, y + bow * (1 - x * x), z + .05 * (1 - x * x)) for x in np.linspace(-1, 1, 7)] for y, z, w, bow in ((.28, .34, .16, 0), (.40, .40, .19, 0), (.65, .44, .21, 0), (.86, .42, .15, 0), (.92, .40, .06, 0))]; M.grid(G, "paint"); M.grid(G, "trim", True); M.box((0, .27, .10), (.34, .05, .56), "trim", .02); M.box((0, .45, -.42), (.30, .34, .72), "paint", .10); M.box((0, .68, -.36), (.29, .10, .76), "inside", .045); M.box((0, .55, -.80), (.22, .06, .10), "brake", .02); M.box((0, .40, -.86), (.16, .12, .01), "plate"); tube([(.14, .28, -.35), (.16, .30, -.85)], .035, "chrome", 10); M.box((0, .92, -.72), (.34, .30, .32), "trim", .04); tail = [(0, zf), (0, zr)]
    else:
        tube([(0, .66, zf - .15), (0, .42, .55), (0, .42, -1.3)], .035, "paint"); M.box((0, .68, .58), (.24, .20, .42), "paint", .08); M.box((0, .72, .16), (.27, .10, .52), "inside", .04); M.box((0, .36, .50), (.24, .26, .34), "trim", .05); M.box((0, .62, -.92), (1.22, .06, 1.56), "cargo"); M.box((0, .30, .42), (.62, .03, .12), "trim")
        for sd in (1, -1): M.box((sd * .61, .84, -.92), (.035, .40, 1.56), "paint", .01); M.box((sd * .66, .62, zr), (.12, .04, .62), "paint", .02); M.box((sd * .5, .58, -1.72), (.14, .07, .03), "brake", .01)
        for z in (-.14, -1.70): M.box((0, .84, z), (1.24, .40, .035), "paint", .01)
        if q: [M.box((((k * 37) % 9 - 4) * .1, .80 + (k % 3) * .16, -.35 - (k % 7) * .19), (.32, .26, .30), ["cargo", "sign", "cargo", "paint2"][k % 4], .06) for k in range(12)]
        M.box((0, .60, -1.725), (.30, .10, .01), "plate"); tail = [(0, zf), (.56, zr), (-.56, zr)]
    if q == 0:
        for x, z in tail: W = wheel(c, 0, "steel", 1); b = len(M.v); M.v += [(a + x, y + R, d + z) for a, y, d in W.v]; M.f += [tuple(i + b for i in f) for f in W.f]; M.m += W.m
        return M
    M.obj("body"); nm = ["wheel_f", "wheel_rl", "wheel_rr"] if tri else ["wheel_f", "wheel_r"]
    for n, (x, z) in zip(nm, tail):
        W = wheel(c, q, "five", 1); W2 = wheel(c, q, "five", -1); b = len(W.v); W.v += W2.v; W.f += [tuple(i + b for i in f) for f in W2.f]; W.m += W2.m; o = W.obj(n); o.location = (x, -z, R)
def export(p): bpy.ops.export_scene.gltf(filepath=p, export_format="GLB", export_yup=True, export_animations=False, export_texcoords=False, export_apply=False)
lite = []
for n, c in CARS.items():
    if ONLY and n not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); mats()
    if c: car(n, c)
    else: two(n)
    print(n, "tris", sum(len(p.vertices) - 2 for o in bpy.data.objects for p in o.data.polygons)); export(f"{OUT}/{n}.glb")
if not ONLY:
    bpy.ops.wm.read_factory_settings(use_empty=True); mats()
    for n in ("sedan", "s600", "phantom", "hatch", "petit_taxi", "grand_taxi", "suv", "pickup", "van", "minibus", "scooter", "triporteur", "truck", "bus"):
        M = car(n, CARS[n], 0) if CARS[n] else two(n, 0); a, b = Mesh(), Mesh()
        for want, D in ((True, a), (False, b)): D.v = M.v; k = [i for i, m in enumerate(M.m) if (m == "paint") == want]; D.f = [M.f[i] for i in k]; D.m = [M.m[i] for i in k]
        for t, D in (("paint", a), ("rest", b)):
            u = sorted({i for f in D.f for i in f}); r = {v: i for i, v in enumerate(u)}; D.v = [D.v[i] for i in u]; D.f = [tuple(r[i] for i in f) for f in D.f]; o = D.obj(f"{n}__{t}"); me = o.data; col = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); buf = []
            for p in me.polygons: q = MATS[me.materials[p.material_index].name][0] if t == "rest" else (1, 1, 1); buf += list((*q, 1)) * len(p.vertices)
            col.data.foreach_set("color", buf); me.materials.clear(); m = bpy.data.materials.get("lite") or bpy.data.materials.new("lite"); m.use_nodes = True; nt = m.node_tree
            if "vc" not in nt.nodes: vc = nt.nodes.new("ShaderNodeVertexColor"); vc.name = "vc"; vc.layer_name = "Color"; nt.links.new(vc.outputs[0], nt.nodes["Principled BSDF"].inputs[0])
            me.materials.append(m)
        print("lite", n, sum(len(f) - 2 for f in M.f))
    export(f"{OUT}/parked.glb")
