"""Blender (bpy) bake of the Oujda layout -> city_raw.glb  (run: python build_city.py <work dir>)

Buildings, streets, ramparts and landmarks are generated per 264 m tile as two meshes:
  c_<ix>_<iz>  walls, roofs, ground        d_<ix>_<iz>  balconies, awnings, roof clutter (streamed near the player)
Attributes: UVMap = facade uv / 64, UV2 = (layer + .5) / 64, seed ; Color = wall tint (linear)
"""
import sys, math, pickle, random
import numpy as np, shapely
from shapely.geometry import Polygon, Point, LineString, box
from shapely.strtree import STRtree
import bpy
WORK = sys.argv[1]; D = pickle.load(open(f"{WORK}/layout.pkl", "rb")); rng = random.Random(994)
LAYERS = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "blank", "back", "shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade", "roof",
          "asphalt", "paving", "grass", "trim", "zellige", "greentile", "rampart", "earth", "railing", "clock"]
LI = {n: i for i, n in enumerate(LAYERS)}; TILE = 264.0; BAY = 3.2; UP = 9.3; W = (1, 1, 1)
lin = lambda c: tuple(((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in c)
class Buf:
    def __init__(s): s.v, s.uv, s.l, s.c, s.f = [], [], [], [], []
bufs = {}
def buf(k, x, z):
    key = (k, int(x // TILE), int(z // TILE))
    if key not in bufs: bufs[key] = Buf()
    return bufs[key]
def quad(b, p, uv, layer, tint=W, seed=0.0):
    n = len(b.v); b.v += p; b.uv += uv; t = lin(tint); b.l += [(LI[layer], round(seed * 31) / 31)] * len(p); b.c += [t] * len(p); b.f.append(tuple(range(n, n + len(p))))
def tris(b, P, y, layer, tint=W, s=6.0, seed=0.0, off=0.0, up=True):
    """flat polygon"""
    for t in shapely.constrained_delaunay_triangles(P).geoms:
        c = list(shapely.geometry.polygon.orient(t, -1.0).exterior.coords)[:3]     # x,z with +z south -> up normal
        if not up: c = c[::-1]
        quad(b, [(x, y, z) for x, z in c], [((x % (TILE * 1)) / s if False else (x - math.floor(cx0 / s) * s) / s, (z - math.floor(cz0 / s) * s) / s) for x, z in c], layer, tint, seed)
cx0 = cz0 = 0.0
def flat(b, P, y, layer, tint=W, s=6.0):
    global cx0, cz0
    if P.is_empty: return
    cx0, cz0 = P.bounds[0], P.bounds[1]
    for p in (P.geoms if hasattr(P, "geoms") else [P]):
        if p.geom_type == "Polygon" and p.area > .05: tris(b, p, y, layer, tint, s)
def wall(b, a, c, y0, y1, layer, tint, u0, u1, v0, v1, seed):
    """a->c so that a->c, seen from outside, runs left to right"""
    quad(b, [(a[0], y0, a[1]), (c[0], y0, c[1]), (c[0], y1, c[1]), (a[0], y1, a[1])], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], layer, tint, seed)
def obox(b, cx, cz, w, d, yaw, y0, y1, layer, tint=W, top=None, s=3.2, seed=0.0, bottom=False, toptint=None):
    ux, uz = math.cos(yaw), math.sin(yaw); vx, vz = -uz, ux
    P = [(cx + ux * i * w / 2 + vx * j * d / 2, cz + uz * i * w / 2 + vz * j * d / 2) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    for k in range(4):
        L = (w, d)[k % 2]; wall(b, P[k], P[(k + 1) % 4], y0, y1, layer, tint, 0, L / s, 0, (y1 - y0) / s, seed)
    quad(b, [(x, y1, z) for x, z in P], [(0, 0), (w / s, 0), (w / s, d / s), (0, d / s)], top or layer, toptint or tint, seed)
    if bottom: quad(b, [(x, y0, z) for x, z in P[::-1]], [(0, 0), (w / s, 0), (w / s, d / s), (0, d / s)], top or layer, tint, seed)
def slab(b, a, e, n, d, y0, y1, layer, tint):
    """ledge in front of wall a->e: front, top and underside only"""
    o = [(a[0] + n[0] * d, a[1] + n[1] * d), (e[0] + n[0] * d, e[1] + n[1] * d)]; L = math.dist(a, e) / 3; wall(b, o[0], o[1], y0, y1, layer, tint, 0, L, 0, .1, 0)
    quad(b, [(o[0][0], y1, o[0][1]), (o[1][0], y1, o[1][1]), (e[0], y1, e[1]), (a[0], y1, a[1])], [(0, 0), (L, 0), (L, .2), (0, .2)], layer, tint)
    quad(b, [(a[0], y0, a[1]), (e[0], y0, e[1]), (o[1][0], y0, o[1][1]), (o[0][0], y0, o[0][1])], [(0, 0), (L, 0), (L, .2), (0, .2)], layer, tuple(v * .8 for v in tint))
def cyl(b, cx, cz, r0, r1, y0, y1, layer, tint=W, n=10, cap=True, s=3.2, seed=0.0):
    P = lambda r, y: [(cx + r * math.cos(-2 * math.pi * i / n), y, cz + r * math.sin(-2 * math.pi * i / n)) for i in range(n)]
    a, c = P(r0, y0), P(r1, y1); C = 2 * math.pi * max(r0, r1) / s
    for i in range(n):
        j = (i + 1) % n; quad(b, [a[i], a[j], c[j], c[i]], [(C * i / n, 0), (C * (i + 1) / n, 0), (C * (i + 1) / n, (y1 - y0) / s), (C * i / n, (y1 - y0) / s)], layer, tint, seed)
    if cap and r1 > .02: quad(b, c, [(.5 + .3 * math.cos(i), .5 + .3 * math.sin(i)) for i in range(n)], layer, tint, seed)
def dome(b, cx, cz, r, y, h, layer, tint=W, n=14, m=6):
    pr = [(r * math.cos(t) * (1 + .10 * math.sin(2 * t)), y + h * math.sin(t)) for t in np.linspace(0, math.pi / 2, m + 1)]
    for (r0, y0), (r1, y1) in zip(pr, pr[1:]): cyl(b, cx, cz, r0, max(r1, .01), y0, y1, layer, tint, n, False)
def merlons(b, a, c, y, w=.7, h=.8, d=.45, layer="rampart", tint=W):
    L = math.dist(a, c); n = max(1, int(L / (w * 1.9))); yaw = math.atan2(c[1] - a[1], c[0] - a[0])
    for i in range(n): t = (i + .5) / n; obox(b, a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, w, d, yaw, y, y + h, layer, tint, s=6)
def archwall(b, a, c, y0, y1, th, holes, layer, tint=W, s=6.0, inner=None, seed=0.0):
    """thick wall between a and c with horseshoe openings [(centre along, width, height)]"""
    L = math.dist(a, c); ux, uz = (c[0] - a[0]) / L, (c[1] - a[1]) / L; nx, nz = -uz, ux
    P = box(0, y0, L, y1); cuts = []
    for t, w, h in holes:
        r = w / 2 * 1.08; cy = y0 + h - r
        arc = [(t + r * math.cos(q), cy + r * math.sin(q)) for q in np.linspace(-.38, math.pi + .38, 19)]
        q = Polygon([(t + w / 2 * .98, y0 - 1)] + arc + [(t - w / 2 * .98, y0 - 1)]).buffer(0); cuts.append(q); P = P.difference(q)
    at = lambda u, y, o: (a[0] + ux * u + nx * o, y, a[1] + uz * u + nz * o)
    for p in (P.geoms if hasattr(P, "geoms") else [P]):
        for t in shapely.constrained_delaunay_triangles(p).geoms:
            q = list(shapely.geometry.polygon.orient(t, 1.0).exterior.coords)[:3]; uv = [(u / s, y / s) for u, y in q]
            quad(b, [at(u, y, th / 2) for u, y in q], uv, layer, tint, seed); quad(b, [at(u, y, -th / 2) for u, y in q[::-1]], uv[::-1], layer, tint, seed)
        for ring in [p.exterior] + list(p.interiors):
            r = list(shapely.geometry.polygon.orient(Polygon(ring), 1.0).exterior.coords) if ring is p.exterior else list(ring.coords)
            for (u0, v0), (u1, v1) in zip(r, r[1:]):
                if v0 <= y0 + .01 and v1 <= y0 + .01: continue
                l = math.dist((u0, v0), (u1, v1)); quad(b, [at(u0, v0, th / 2), at(u0, v0, -th / 2), at(u1, v1, -th / 2), at(u1, v1, th / 2)], [(0, 0), (th / s, 0), (th / s, l / s), (0, l / s)], inner or layer, tint, seed)
def hip(b, cx, cz, w, d, yaw, y, h, layer="greentile", tint=W, over=.5):
    w += over * 2; d += over * 2; ux, uz = math.cos(yaw), math.sin(yaw); vx, vz = -uz, ux
    g = lambda i, j, yy: (cx + ux * i + vx * j, yy, cz + uz * i + vz * j); r = max(0, (w - d) / 2) if w > d else 0; q = max(0, (d - w) / 2) if d > w else 0
    A, B_, C, E = g(-w/2, d/2, y), g(w/2, d/2, y), g(w/2, -d/2, y), g(-w/2, -d/2, y); s = 2.4
    if w >= d: R0, R1 = g(-r, 0, y + h), g(r, 0, y + h); F = [(A, B_, R1, R0), (B_, C, R1), (C, E, R0, R1), (E, A, R0)]
    else: R0, R1 = g(0, q, y + h), g(0, -q, y + h); F = [(A, B_, R0), (B_, C, R1, R0), (C, E, R1), (E, A, R0, R1)]
    for f in F:
        L = math.dist(f[0], f[1]); sl = math.hypot(min(w, d) / 2, h); e = L - 2 * min(w, d) / 2
        uv = [(0, 0), (L / s, 0), ((L + max(e, 0)) / 2 / s, sl / s), ((L - max(e, 0)) / 2 / s, sl / s)] if len(f) == 4 else [(0, 0), (L / s, 0), (L / 2 / s, sl / s)]
        quad(b, list(f), uv, layer, tint)
    quad(b, [E, C, B_, A], [(0, 0), (1, 0), (1, 1), (0, 1)], "trim", (.8, .74, .64))
def minaret(b, x, z, w, h, yaw=0.0, tint=(1, .93, .80)):
    obox(b, x, z, w * 1.12, w * 1.12, yaw, 0, 3.2, "rampart", tint, s=6)
    n = max(2, round((h - 3.2) / 6)); st = (h - 3.2) / n
    for i in range(n):
        y = 3.2 + i * st; ux, uz = math.cos(yaw), math.sin(yaw); vx, vz = -uz, ux
        P = [(x + ux * i_ * w / 2 + vx * j_ * w / 2, z + uz * i_ * w / 2 + vz * j_ * w / 2) for i_, j_ in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
        for k in range(4): wall(b, P[k], P[(k + 1) % 4], y, y + st - .5, "moor", tint, 0, 1 / 3, 0, 1 / 3, .11)
        obox(b, x, z, w + .16, w + .16, yaw, y + st - .5, y + st, "zellige", W, s=1.6)
    obox(b, x, z, w + .5, w + .5, yaw, h, h + .35, "trim", tint)
    c = [(x + math.cos(yaw) * i * w / 2 - math.sin(yaw) * j * w / 2, z + math.sin(yaw) * i * w / 2 + math.cos(yaw) * j * w / 2) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    for k in range(4): merlons(b, c[k], c[(k + 1) % 4], h + .35, .5, .7, .3, "trim", tint)
    obox(b, x, z, w * .5, w * .5, yaw, h + .3, h + 3.6, "zellige", W, s=2.2); obox(b, x, z, w * .58, w * .58, yaw, h + 3.6, h + 3.9, "trim", tint)
    dome(b, x, z, w * .25, h + 3.9, w * .34, "greentile")
    cyl(b, x, z, .05, .05, h + 4, h + 7.4, "trim", (.9, .68, .24), 6)
    for i, r in enumerate((.34, .26, .18)): dome(b, x, z, r, h + 5 + i * .75, r, "trim", (.95, .72, .26), 8, 3); cyl(b, x, z, .05, r, h + 5 + i * .75 - r, h + 5 + i * .75, "trim", (.95, .72, .26), 8, False)

# ------------------------------------------------------------------ ground
road, land = D["road"], D["land"]; X0, Z0, X1, Z1 = D["full"]
pave = land.difference(road).difference(D["lots"]).difference(D["green"]).difference(D["fields"]).difference(D["sand"])
import itertools
for ix, iz in itertools.product(range(int(X0 // TILE), int(X1 // TILE) + 1), range(int(Z0 // TILE), int(Z1 // TILE) + 1)):
    q = box(ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE); cl = lambda g: g.intersection(q); mid = ((ix + .5) * TILE, (iz + .5) * TILE)
    if not land.intersects(q): continue
    b = buf("c", *mid); flat(b, cl(road), 0, "asphalt", (1.0, .985, .96), 7); flat(b, cl(pave), .12, "paving", (.98, .95, .9), 5.0); flat(b, cl(D["green"].difference(road)), .13, "grass", W, 5); flat(b, cl(D["fields"]), .10, "earth", W, 9); flat(b, cl(D["lots"]), .11, "earth", (1, .96, .90), 7); flat(b, cl(D["sand"]), -.05, "earth", (1, .97, .88), 8)
# beach slope into the sea, and the plain + Jbel Hamra hills around the playable area
sh = [(x, z) for x, z in list(D["sand"].exterior.coords)] ; shore = sorted({(round(x, 2), round(z, 2)) for x, z in sh if any(abs(z - (640 + 16 * math.sin(x / 130) + 9 * math.sin(x / 47 + 1) + max(0, abs(x) - 900) * .12)) < .05 for _ in (0,))})
for (xa, za), (xb, zb) in zip(shore, shore[1:]):
    B = buf("c", (xa + xb) / 2, za); quad(B, [(xa, -.05, za), (xb, -.05, zb), (xb, -6.5, zb - 42), (xa, -6.5, za - 42)], [(xa / 8 % 32, 0), (xa / 8 % 32 + (xb - xa) / 8, 0), (xa / 8 % 32 + (xb - xa) / 8, 5.3), (xa / 8 % 32, 5.3)], "earth", (1, .95, .82))
far = bufs[("c", 99, 99)] = Buf(); nz = np.random.default_rng(3); ph = nz.random((7, 4)) * 6.28
def hill(x, z):
    d = max(X0 - x, x - X1, z - Z1, 0); k = min(1, d / 1500); s_ = sum(math.sin(x / (170 + 90 * i) + ph[i][0]) * math.sin(z / (150 + 100 * i) + ph[i][1]) / (1 + i * .3) for i in range(7)) / 3
    return .05 + k * k * (3 - 2 * k) * (60 + 60 * s_ + 200 * max(0, min(1, (z - 3900) / 1500)))
G = 120.0; hx = np.arange(X0 - 38 * G, X1 + 38 * G + 1, (X1 - X0 + 76 * G) / 102); hz = np.concatenate([np.arange(700, Z1, (Z1 - 700) / 24), np.arange(Z1, Z1 + 34 * G, G)])
for i in range(len(hx) - 1):
    for j in range(len(hz) - 1):
        a, b_, c, d = hx[i], hx[i + 1], hz[j], hz[j + 1]
        if a > X0 + 2 and b_ < X1 - 2 and d <= Z1 + 1: continue
        t = (.80 + .10 * math.sin(i * 1.7) * math.sin(j * 1.3), .80, .66 + .05 * math.sin(i + j)); y_ = lambda x, z: hill(x, z) - (.35 if X0 - 50 < x < X1 + 50 and z < Z1 + 50 else 0)
        quad(far, [(a, y_(a, d), d), (b_, y_(b_, d), d), (b_, y_(b_, c), c), (a, y_(a, c), c)], [(0, 0), (8, 0), (8, 8), (0, 8)], "earth", t)
def ring_strip(rings, y0, y1, layer, tint):
    for r in rings:
        c = list(r.coords); u = 0
        for a, e in zip(c, c[1:]):
            L = math.dist(a, e); wall(buf("c", (a[0] + e[0]) / 2, (a[1] + e[1]) / 2), a, e, y0, y1, layer, tint, u, u + L / 8, 0, .1, 0); u = (u + L / 8) % 8
for p in (road.geoms if hasattr(road, "geoms") else [road]):       # kerbs face the carriageway
    p = shapely.geometry.polygon.orient(p, 1.0); ring_strip([p.exterior] + list(p.interiors), 0, .12, "trim", (.80, .78, .74))
# lane paint
ndeg = {}
for e in D["edges"]: ndeg[e["a"]] = ndeg.get(e["a"], 0) + 1; ndeg[e["b"]] = ndeg.get(e["b"], 0) + 1
def paint(x, z, tx, tz, L, w, tint=(.93, .93, .9)):
    nx, nz = -tz, tx; P = [(x - tx*L/2 + nx*w/2, z - tz*L/2 + nz*w/2), (x + tx*L/2 + nx*w/2, z + tz*L/2 + nz*w/2), (x + tx*L/2 - nx*w/2, z + tz*L/2 - nz*w/2), (x - tx*L/2 - nx*w/2, z - tz*L/2 - nz*w/2)]
    quad(buf("c", x, z), [(px, .022, pz) for px, pz in P], [(0, 0), (L / 4, 0), (L / 4, w / 4), (0, w / 4)], "trim", tint)
for e in D["edges"]:
    if e["cls"] not in ("trunk", "primary", "secondary", "tertiary"): continue
    g, L = e["g"], e["g"].length
    m0, m1 = (9 if ndeg[e["a"]] > 2 else 0), (9 if ndeg[e["b"]] > 2 else 0)
    for d in np.arange(m0 + 2, L - m1 - 1, 7.0):
        a, c = g.interpolate(d - 1), g.interpolate(d + 1); l = math.dist(a.coords[0], c.coords[0]) or 1; tx, tz = (c.x - a.x) / l, (c.y - a.y) / l; p = g.interpolate(d); paint(p.x, p.y, tx, tz, 3, .14)
        if e["cls"] in ("trunk", "primary") and e["w"] > 10:
            for s in (1, -1): paint(p.x - tz * s * (e["w"] / 2 - .55), p.y + tx * s * (e["w"] / 2 - .55), tx, tz, 7, .12)
et = STRtree([e["g"] for e in D["edges"]]); zeb = []
for x, z in D["cross"] + [(n[0], n[1]) for n in D["signals"]]:
    p = Point(x, z); i = et.nearest(p); e = D["edges"][i]
    if e["g"].distance(p) > 7 or any(math.dist((x, z), q) < 9 for q in zeb): continue
    zeb.append((x, z)); d = e["g"].project(p); a, c = e["g"].interpolate(max(0, d - 1)), e["g"].interpolate(d + 1); l = math.dist(a.coords[0], c.coords[0]) or 1; tx, tz = (c.x - a.x) / l, (c.y - a.y) / l; m = e["g"].interpolate(d)
    n = int((e["w"] - 1) / 1.1)
    for k in range(n): o = (k - (n - 1) / 2) * 1.1; paint(m.x - tz * o, m.y + tx * o, tx, tz, 3.2, .55)

# ------------------------------------------------------------------ buildings
bld = D["bld"]; P = [b["p"] for b in bld]; tr = STRtree(P); H = np.array([b["h"] for b in bld]); print("buildings", len(bld))
rows = []
for i, b in enumerate(bld):
    for ring in [b["p"].exterior] + list(b["p"].interiors):
        c = list(ring.coords)
        for a, e in zip(c, c[1:]):
            L = math.dist(a, e)
            if L > .05: rows.append((i, a, e, L))
# footprints are counter-clockwise in (x, z); outside of a->e is (dz, -dx)
mid = np.array([[(a[0] + e[0]) / 2, (a[1] + e[1]) / 2] for _, a, e, _ in rows]); nor = np.array([[(e[1] - a[1]) / L, -(e[0] - a[0]) / L] for _, a, e, L in rows])
own = np.array([r[0] for r in rows]); test = shapely.contains_xy
def hit(d):
    r = np.full(len(rows), -1); s, t = tr.query(shapely.points(mid + nor * d), predicate="within"); r[s] = t; r[r == own] = -1; return r
near, far, inn = hit(.45), hit(3.2), hit(-.2)
print("outside check", (np.array([shapely.contains_xy(P[o], *(m + n * .1)) for o, m, n in zip(own[:3000], mid, nor)])).mean())
droad = shapely.distance(shapely.points(mid), road)
TINT = [(1, .95, .84), (.98, .89, .74), (.96, .84, .70), (1, .98, .93), (.93, .80, .66), (.98, .87, .80), (.90, .76, .60), (1, .93, .78), (.86, .88, .86), (.95, .78, .68)]
STY = dict(centre=(("deco", 32), ("resid", 26), ("moor", 14), ("modern", 18), ("office", 10)), medina=(("medina", 78), ("moor", 14), ("resid", 8)), o=(("resid", 40), ("modern", 34), ("deco", 8), ("moor", 8), ("medina", 10)))
def pick(o, r):
    t = r.random() * sum(w for _, w in o)
    for k, w in o:
        t -= w
        if t <= 0: return k
    return k
sty = []
for b in bld:
    r = random.Random(b["seed"]); a = b["p"].area; n = b["name"]; z = b["zone"]; st = pick(STY.get(z, STY["o"]), r); tint = r.choice(TINT); g = None
    if b["mosque"]: st, tint, g = "moor", (1, .98, .92), "arcade"
    elif any(k in n for k in ("Souk", "Kissariat", "Aswak", "March")): st, g = "moor", "shop"
    elif any(k in n for k in ("Hôtel", "Hotel", "Hôpital", "Tribunal", "Cour", "Banque", "Bank", "Wilaya", "PPAL", "Conservation")): st, g = r.choice(["office", "deco", "moor"]), "arcade"
    elif b["h"] > 19 and a > 260 and z != "medina" and r.random() < .5: st, g = r.choice(["glass", "office", "modern"]), r.choice(["arcade", "shop"])
    if st == "glass": tint = (1, 1, 1)
    sty.append((st, tint, g, r))
nb = 0
for k, (i, a, e, L) in enumerate(rows):
    b = bld[i]; st, tint, g, r = sty[i]; h = b["h"]; nh = H[near[k]] if near[k] >= 0 else 0
    if nh >= h - .2: continue
    a, e = e, a                                             # wall() wants the outside on the left of a->e
    m, n = mid[k], nor[k]; B = buf("c", *b["p"].centroid.coords[0]); seed = (b["seed"] % 997) / 997
    street = far[k] < 0 and near[k] < 0 and droad[k] < 13; med = b["zone"] == "medina"; open_ = far[k] < 0 and near[k] < 0
    bays = max(1, round(L / BAY)); u0 = (b["seed"] + k * 7) % 3; u1 = u0 + (bays if L > 1.9 else L / BAY); u0, u1 = u0 / 3, u1 / 3; top = h - .9; fl = round((top - 4) / 3.1)
    if nh > 0: wall(B, a, e, max(0, nh - 1), h, "blank", tint, u0, u0 + L / UP, nh / UP, h / UP, seed); continue
    fancy = L > 1.9 and (street or (med and open_) or b["mosque"] or st in ("glass", "office"))
    if not fancy:
        ly = "blank" if (L < 3.4 or (k * 2654435761 >> 7) % 5 < 2) else "back"
        if ly == "back" and fl > 0: wall(B, a, e, 0, 4, "blank", tint, u0, u1, .1, .1 + 4 / UP, seed); wall(B, a, e, 4, h, "back", tint, u0, u1, 0, (h - 4) / UP, seed)
        else: wall(B, a, e, 0, h, "blank", tint, u0, u0 + L / UP, 0, h / UP, seed)
        continue
    big = b["zone"] in ("centre", "Boulevard Mohammed V", "Place du 16 Août", "Place Jeddah", "Souk El Fellah")
    gk = g if g and g != "shop" else None
    if not gk:
        q = ((b["seed"] >> 3) + k * 31) % 100 / 100; shop = g == "shop" or q < (.36 if med else .82 if big else .34)
        gk = "shop" + "ABCDE"[(b["seed"] + k * 3) % 5] if shop and L > 2.4 else ("medinaG" if med else "doors")
    wall(B, a, e, 0, 4, gk, W if gk.startswith("shop") else tint, u0, u1, 0, 1, seed)
    if fl > 0: wall(B, a, e, 4, top, st, tint, u0, u1, 0, fl / 3, seed)
    wall(B, a, e, top, h, "trim", tuple(min(1, v * 1.03) for v in tint), 0, L / 3, 0, .3, 0)
    # ---- detail: cornice, balconies, awnings, signs
    Dt = buf("d", *b["p"].centroid.coords[0]); tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; yaw = math.atan2(tz, tx)
    if L > 3: slab(Dt, a, e, n, .27, top - .06, top + .2, "trim", tuple(min(1, v * 1.05) for v in tint))
    if fl > 0 and L > 3 and big: slab(Dt, a, e, n, .19, 3.92, 4.12, "trim", tint)
    if gk.startswith("shop") and (droad[k] < 9 or med):
        for q in range(bays):
            if (b["seed"] + q * 13 + k) % 5 > 2: continue
            t = (q + .5) * L / bays; w = L / bays * .92; col = [(.72, .16, .13), (.15, .36, .58), (.13, .42, .28), (.86, .62, .2), (.88, .84, .74)][(b["seed"] + q) % 5]
            c0 = [(a[0] + tx * (t + s * w / 2), a[1] + tz * (t + s * w / 2)) for s in (-1, 1)]; o = 1.35
            A_, B_ = [(x + n[0] * .04, 2.72, z + n[1] * .04) for x, z in c0]; C_, E_ = [(x + n[0] * o, 2.28, z + n[1] * o) for x, z in c0[::-1]]
            quad(Dt, [E_, C_, B_, A_], [(0, 0), (w / 4, 0), (w / 4, .3), (0, .3)], "trim", col); quad(Dt, [(E_[0], 2.06, E_[2]), (C_[0], 2.06, C_[2]), C_, E_], [(0, 0), (w / 4, 0), (w / 4, .06), (0, .06)], "trim", tuple(min(1, v * 1.15) for v in col))
    if st in ("resid", "modern", "deco", "moor") and fl > 0 and L > 5 and not b["mosque"] and droad[k] < 12 and (b["seed"] >> 5) % (4 if big else 9) < (3 if big else 4):
        pat = (b["seed"] >> 7) % 3
        for q in range(bays):
            if (q + pat) % (2 if pat else 3): continue
            t = (q + .5) * L / bays; w = L / bays * (.92 if pat else 1.0); dp = .95
            for f in range(fl):
                y = 4 + f * 3.1 + .05; c1 = [(a[0] + tx * (t + s * w / 2), a[1] + tz * (t + s * w / 2)) for s in (-1, 1)]; slab(Dt, c1[0], c1[1], n, dp, y - .14, y, "trim", tint)
                o1 = [(x + n[0] * dp, z + n[1] * dp) for x, z in c1]; ly = "trim" if st == "modern" or pat == 2 else "railing"; tt = tint if ly == "trim" else (.32, .34, .36) if st == "deco" else W
                for u, v in ((c1[0], o1[0]), (o1[0], o1[1]), (o1[1], c1[1])): l = math.dist(u, v); wall(Dt, u, v, y, y + .95, ly, tt, 0, l / 3, 0.0, 1 if ly == "railing" else .3, seed)
                nb += 1
print("balconies", nb)
for b, (st, tint, g, r) in zip(bld, sty):
    p = b["p"]; c = p.centroid; B = buf("c", c.x, c.y); h = b["h"]; Dt = buf("d", c.x, c.y); a = p.area; yr = h - .75
    rt = r.choice([(1, .97, .92), (.93, .88, .82), (.98, .86, .76), (.88, .88, .88)])
    flat(B, p, yr, "greentile" if b["mosque"] and a < 1200 else "roof", W if b["mosque"] else rt, 9.0)
    co = list(p.exterior.coords)
    if a > 70:
      for u, v in zip(co, co[1:]): wall(Dt, u, v, yr, h, "trim", tint, 0, math.dist(u, v) / 3, 0, .25, 0)
    if a > 60 and not b["mosque"]:
        s = p.buffer(-2.2); s = max(s.geoms, key=lambda q: q.area) if hasattr(s, "geoms") and len(s.geoms) else s
        if s.is_empty or s.geom_type != "Polygon": continue
        mr = p.minimum_rotated_rectangle.exterior.coords; yaw = math.atan2(mr[1][1] - mr[0][1], mr[1][0] - mr[0][0]); x0, z0, x1, z1 = s.bounds
        def spot():
            for _ in range(8):
                q = Point(r.uniform(x0, x1), r.uniform(z0, z1))
                if s.contains(q): return q.x, q.y
        q = spot()
        if q and a > 80: obox(Dt, *q, 2.6, 3.4, yaw, yr, yr + 2.5, "blank", tint, "roof", s=9); 
        for _ in range(1 + int(a > 200) + int(a > 500)):
            q = spot()
            if q and r.random() < .4: cyl(Dt, *q, .62, .62, yr, yr + 1.6, "trim", r.choice([(.20, .36, .58), (.92, .92, .9), (.14, .14, .15), (.86, .80, .66)]), 7)
            q = spot()
            if q and r.random() < .6:                      # satellite dish, all looking the same way
                cx, cz = q; R = .5; dx, dz, dy = -.55, .55, .62; e1 = (.707, 0, .707); e2 = (.44, .78, -.44)
                cyl(Dt, cx, cz, .04, .04, yr, yr + 1.1, "trim", (.5, .5, .5), 3, False); ring = [(cx + R * (e1[0] * math.cos(t) + e2[0] * math.sin(t)), yr + 1.2 + R * e2[1] * math.sin(t), cz + R * (e1[2] * math.cos(t) + e2[2] * math.sin(t))) for t in np.linspace(0, 2 * math.pi, 9)[:-1]]
                quad(Dt, ring, [(.1, .1)] * 8, "trim", (.85, .85, .84))
    if b["mosque"] or (b["name"] and "Zaouia" in b["name"]):
        ex = list(p.simplify(2).exterior.coords)[:-1]; q = min(ex, key=lambda v: road.distance(Point(v))); d = Point(q).distance(c); x, z = q[0] + (c.x - q[0]) * 3.2 / d, q[1] + (c.y - q[1]) * 3.2 / d
        minaret(B, x, z, 4.4 if a > 500 else 3.4, 24 if a > 500 else 17); 
        if a > 700: cyl(B, c.x, c.y, 4.2, 4.2, yr, yr + 1.6, "zellige", W, 16, False); dome(B, c.x, c.y, 4.3, yr + 1.6, 4.4, "greentile")

# ------------------------------------------------------------------ landmarks
colliders = []          # [h, x, z, ...] extra solid footprints for the runtime
def solid(h, pts): colliders.append([round(h, 1)] + [round(float(v), 1) for p in pts for v in p])
def rect(cx, cz, w, d, yaw): 
    ux, uz = math.cos(yaw), math.sin(yaw); return [(cx + ux * i * w / 2 - uz * j * d / 2, cz + uz * i * w / 2 + ux * j * d / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
OCH = (1, .93, .84)
def gate(A, B_, scale=1.0):
    """Bab: two square towers joined by a triple-arched crenellated curtain"""
    cx, cz = (A[0] + B_[0]) / 2, (A[1] + B_[1]) / 2; yaw = math.atan2(B_[1] - A[1], B_[0] - A[0]); ux, uz = math.cos(yaw), math.sin(yaw); b = buf("c", cx, cz); s = scale; half = 9.5 * s
    at = lambda u: (cx + ux * u, cz + uz * u)
    archwall(b, at(-half), at(half), 0, 9.4 * s, 2.6, [(half, 5.2 * s, 6.9 * s), (half - 6.1 * s, 2.7 * s, 4.4 * s), (half + 6.1 * s, 2.7 * s, 4.4 * s)], "rampart", OCH)
    for o in (1.36, -1.36):
        P0, P1 = [(at(u)[0] - uz * o, at(u)[1] + ux * o) for u in (-half, half)]
        archwall(b, at(-3.9 * s) if False else (at(-3.9 * s)[0] - uz * o, at(-3.9 * s)[1] + ux * o), (at(3.9 * s)[0] - uz * o, at(3.9 * s)[1] + ux * o), 0, 8.6 * s, .22, [(3.9 * s, 5.5 * s, 7.2 * s)], "zellige", W, 2.6)
        merlons(b, P0, P1, 9.4 * s, .8, .95, .5, "rampart", OCH)
    for u in (-half - 2.6 * s, half + 2.6 * s):
        x, z = at(u); obox(b, x, z, 5.4 * s, 5.4 * s, yaw, 0, 12 * s, "rampart", OCH, "roof", 6); obox(b, x, z, 5.9 * s, 5.9 * s, yaw, 12 * s, 12.5 * s, "trim", (.93, .78, .60)); q = rect(x, z, 5.6 * s, 5.6 * s, yaw)
        for k in range(4): merlons(b, q[k], q[(k + 1) % 4], 12.5 * s, .85, 1.0, .5, "rampart", OCH)
        solid(12 * s, rect(x, z, 5.4 * s, 5.4 * s, yaw))
    for u0, u1 in ((-half, -half + 1.9 * s), (-4.75 * s, -2.7 * s), (2.7 * s, 4.75 * s), (half - 1.9 * s, half)): x, z = at((u0 + u1) / 2); solid(9, rect(x, z, u1 - u0, 2.6, yaw))
    return yaw, at(-half - 5.2 * s), at(half + 5.2 * s)
def rampart(pts):
    for a, c in zip(pts, pts[1:]):
        L = math.dist(a, c); n = max(1, int(L / 5)); run = []
        for k in range(n):                                  # leave gaps for roads and houses
            t0, t1 = k / n, (k + 1) / n; p0, p1 = [(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t) for t in (t0, t1)]; s = LineString([p0, p1]).buffer(1.3)
            if road.intersects(s) or len(tr.query(s, predicate="intersects")) or any(road.distance(Point(q)) < 1 for q in (p0, p1)) or any(g.distance(s) < 3.5 for g, w in D["ped"]): run.append(None)
            else: run.append((p0, p1))
        for s in run:
            if not s: continue
            b = buf("c", *s[0]); m = ((s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2); yaw = math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]); l = math.dist(*s); obox(b, *m, l, 1.7, yaw, 0, 6.6, "rampart", OCH, s=6); merlons(b, *s, 6.6, .75, .85, .6, "rampart", OCH); solid(6.6, rect(*m, l, 1.7, yaw))
y, e0, e1 = gate((658.5, 2414.5), (664, 2427)); y2, g0, g1 = gate((131, 2700.5), (136, 2712.5), .85)
hull = [(x, z) for x, z in D["medina"].exterior.coords]
rampart([e1, (672, 2470), (655, 2540), (600, 2640), (520, 2700), (420, 2745), (330, 2750), (240, 2742), g1]); rampart([g0, (122, 2660), (128, 2600), (150, 2520)]); rampart([e0, (640, 2380), (600, 2330)])
# clock tower, Place du 16 Aout
cx, cz = 201, 2086; b = buf("c", cx, cz); obox(b, cx, cz, 9, 9, .35, 0, .7, "paving", W, s=4); obox(b, cx, cz, 4.6, 4.6, .35, .7, 5.4, "arcade", (1, .95, .85), s=4.7); obox(b, cx, cz, 5, 5, .35, 5.4, 5.8, "zellige", W, s=1.6)
obox(b, cx, cz, 4.2, 4.2, .35, 5.8, 15.4, "moor", (1, .95, .85), s=9.3); obox(b, cx, cz, 4.6, 4.6, .35, 15.4, 19.6, "clock", W, "trim", 4.6); obox(b, cx, cz, 5.2, 5.2, .35, 19.6, 20.1, "zellige", W, s=1.6)
q = rect(cx, cz, 5, 5, .35); [merlons(b, q[k], q[(k + 1) % 4], 20.1, .5, .7, .3, "trim", (1, .94, .84)) for k in range(4)]; hip(b, cx, cz, 3.4, 3.4, .35, 20.1, 2.6); cyl(b, cx, cz, .06, .06, 22.6, 24.4, "trim", (.9, .7, .25), 6); solid(20, rect(cx, cz, 4.8, 4.8, .35))
marks = {}
for m in D["marks"]: marks.setdefault(m["name"], []).append(m["poly"])
def frame(poly):
    r = poly.minimum_rotated_rectangle; c = list(r.exterior.coords); w, d = math.dist(c[0], c[1]), math.dist(c[1], c[2]); yaw = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]); 
    if d > w: w, d, yaw = d, w, yaw + math.pi / 2
    return r.centroid.x, r.centroid.y, w, d, yaw
def mass(poly, h, st, gk, tint, roofl="roof", rt=W):
    b = buf("c", poly.centroid.x, poly.centroid.y); p = shapely.geometry.polygon.orient(poly.simplify(.8), 1.0); c = list(p.exterior.coords); fl = max(1, round((h - 4.9) / 3.1))
    for a, e in zip(c, c[1:]):
        L = math.dist(a, e); n = max(1, round(L / BAY)); a, e = e, a; wall(b, a, e, 0, 4, gk, tint, 0, n / 3, 0, 1, .2)
        if h > 6: wall(b, a, e, 4, h - .9, st, tint, 0, n / 3, 0, fl / 3, .2)
        wall(b, a, e, h - .9, h, "trim", tint, 0, L / 3, 0, .3, 0); wall(b, e, a, h - .7, h, "trim", tint, 0, L / 3, 0, .3, 0)
    flat(b, p, h - .7, roofl, rt, 9); solid(h, c[:-1]); return b
# Grande Mosquee
pl = marks["Grande Mosquée Al Aadam"][0]; b = mass(pl, 8, "moor", "arcade", (1, .97, .9), "greentile"); x, z, w, d, yaw = frame(pl)
for k in range(3): o = (k - 1) * d / 3.2; hip(b, x - math.sin(yaw) * o, z + math.cos(yaw) * o, w * .82, d / 3.6, yaw, 7.6, 2.8)
minaret(b, x + math.cos(yaw) * (w / 2 - 4), z + math.sin(yaw) * (w / 2 - 4), 6, 34, yaw)
# Vieille Gare: arcaded wings, taller tiled pavilions
pl = marks["Vieille Gare ONCF Oujda"][0]; b = mass(pl, 8, "moor", "arcade", (1, .93, .80)); x, z, w, d, yaw = frame(pl)
for o, hh in ((-w / 2 + 7, 12), (0, 15), (w / 2 - 7, 12)): cx, cz = x + math.cos(yaw) * o, z + math.sin(yaw) * o; obox(b, cx, cz, 13, d * .72, yaw, 0, hh, "moor", (1, .93, .80), s=9.3); obox(b, cx, cz, 13.4, d * .72 + .4, yaw, hh, hh + .7, "zellige", W, s=1.6); hip(b, cx, cz, 13, d * .72, yaw, hh + .7, 3.6)
# Gare ONCF: glass hall behind a monumental arch screen
pl = marks["Gare ONCF Oujda"][0]; b = mass(pl, 14.2, "glass", "arcade", (1, 1, 1), "roof", (.9, .9, .92)); x, z, w, d, yaw = frame(pl)
s = 1 if Point(x - math.sin(yaw) * d, z + math.cos(yaw) * d).distance(Point(-531, 2319)) < Point(x + math.sin(yaw) * d, z - math.cos(yaw) * d).distance(Point(-531, 2319)) else -1
f = lambda u, o: (x + math.cos(yaw) * u - math.sin(yaw) * o * s, z + math.sin(yaw) * u + math.cos(yaw) * o * s); hw = min(w / 2, 46); n = 7
archwall(b, f(-hw, d / 2 + 5), f(hw, d / 2 + 5), 0, 16.5, 1.6, [((k + .5) * 2 * hw / n, 2 * hw / n * .66, 12) for k in range(n)], "trim", (1, .95, .87), 6, "zellige")
mx, mz = f(0, d / 2 + 2.5); obox(b, mx, mz, 2 * hw, 6.6, yaw, 16.4, 17.2, "trim", (1, .96, .9), bottom=True)
for k in range(n + 1): u = min(max(k * 2 * hw / n, .8), 2 * hw - .8) - hw; solid(16, rect(*f(u, d / 2 + 5), 2 * hw / n * .3, 1.6, yaw))
# Theatre Mohammed VI
pl = marks["Théâtre Mohammed VI"][0]; b = mass(pl, 17.3, "blank", "arcade", (1, .97, .92)); x, z, w, d, yaw = frame(pl); cyl(b, x, z, d * .3, d * .3, 16.6, 22, "moor", (1, .96, .88), 24, False, 9.3); dome(b, x, z, d * .3, 22, d * .16, "trim", (.86, .66, .40), 24, 7)
for s in (1, -1):
    o = d / 2 + 3.2; f = lambda u: (x + math.cos(yaw) * u - math.sin(yaw) * o * s, z + math.sin(yaw) * u + math.cos(yaw) * o * s); a, c = f(-w / 2 + 2), f(w / 2 - 2); L = math.dist(a, c); archwall(b, a, c, 0, 13.6, 1.3, [((k + .5) * L / 5, L / 5 * .7, 11.2) for k in range(5)], "trim", (1, .96, .90), 6, "zellige")
    for k in range(6): u = -w / 2 + 2 + min(max(k * L / 5, .8), L - .8); solid(13, rect(*f(u), 2.2, 1.3, yaw))
# Marche couvert
pl = marks["Marché Couvert"][0]; b = mass(pl, 8, "moor", "shopC", (1, .95, .86)); x, z, w, d, yaw = frame(pl)
for k in range(5): o = (k - 2) * w / 5.4; hip(b, x + math.cos(yaw) * o, z + math.sin(yaw) * o, w / 6.2, d * .8, yaw, 7.3, 3.4, "greentile", (1, .8, .7))
# Eglise Saint-Louis
for pl in sorted(marks["Église Saint-Louis d'Anjou"], key=lambda q: -q.area):
    x, z, w, d, yaw = frame(pl); a = pl.area; b = buf("c", x, z)
    if a > 500: obox(b, x, z, w * .96, d * .62, yaw, 0, 12, "deco", (1, .96, .88), s=9.3); hip(b, x, z, w * .96, d * .62, yaw, 12, 5, "trim", (.74, .40, .28), .4); obox(b, x, z, w * .9, d * .95, yaw, 0, 6, "arcade", (1, .96, .88), "roof", 4)
    elif a < 80: obox(b, x, z, w, d, yaw, 0, 25, "deco", (1, .96, .88), s=9.3); obox(b, x, z, w + .6, d + .6, yaw, 25, 25.6, "trim", W); hip(b, x, z, w, d, yaw, 25.6, 6, "trim", (.74, .40, .28), .3); X, Z = x, z; obox(b, X, Z, .18, .18, yaw, 31, 34, "trim", (.9, .9, .9)); obox(b, X, Z, 1.3, .18, yaw, 32.6, 32.8, "trim", (.9, .9, .9))
    else: obox(b, x, z, w, d, yaw, 0, 8, "deco", (1, .96, .88), "roof", 9.3)
    solid(12, rect(x, z, w * .96, d * .95, yaw))

# ------------------------------------------------------------------ the bridge (x = 0, z 288 -> 652)
BZ0, BZ1, BH = 288.0, 652.0, 11.0
deck = lambda z: 0 if z <= BZ0 or z >= BZ1 else BH * (1 - math.cos(2 * math.pi * (z - BZ0) / (BZ1 - BZ0))) / 2
Zs = np.linspace(BZ0, BZ1, 53); hw = 9.0
for z0, z1 in zip(Zs, Zs[1:]):
    y0, y1 = deck(z0) + .02, deck(z1) + .02; b = buf("c", 1, 400); u = (z0 - BZ0) / 7, (z1 - BZ0) / 7
    q4 = lambda xa, xb, ya, yb, l, t, s=7: quad(b, [(xa, y1 + ya, z1), (xb, y1 + yb, z1), (xb, y0 + yb, z0), (xa, y0 + ya, z0)], [(xa / s, z1 / s % 64), (xb / s, z1 / s % 64), (xb / s, z0 / s % 64), (xa / s, z0 / s % 64)], l, t)
    q4(-7, 7, 0, 0, "asphalt", W); q4(-hw, -7, .14, .14, "paving", W, 5); q4(7, hw, .14, .14, "paving", W, 5)
    for s in (1, -1):
        zz = (z0 + z1) / 2; e = lambda xx, a0, a1, l, t, f: (quad(b, [(xx, y0 + a0, z0), (xx, y1 + a0, z1), (xx, y1 + a1, z1), (xx, y0 + a1, z0)][::f], [(0, 0), ((z1 - z0) / 3, 0), ((z1 - z0) / 3, 1), (0, 1)][::f], l, t))
        for f in (1, -1): e(s * hw, 0, 1.1, "railing", (.9, .92, .95), f); e(s * hw, -1.5, .14, "trim", (.86, .84, .80), f)
        for f in (1, -1): e(s * 7, 0, .14, "trim", (.8, .8, .78), f)
    q4(hw, -hw, -1.5, -1.5, "trim", (.5, .5, .5))
    if int(z0 / 7) % 1 == 0:
        for d_ in (0, 3.5):
            zc = z0 + 1.5 + d_; yc = deck(zc) + .05; yc2 = deck(zc + 2) + .05
            for xx, ww in ((0, .15), (-6.4, .12), (6.4, .12)): quad(b, [(xx - ww / 2, yc2, zc + 2), (xx + ww / 2, yc2, zc + 2), (xx + ww / 2, yc, zc), (xx - ww / 2, yc, zc)], [(0, 0), (.1, 0), (.1, 1), (0, 1)], "trim", (.93, .93, .9))
def bar(b, p, q, r, layer, tint, n=6):
    p, q = np.array(p, float), np.array(q, float); d = (q - p) / np.linalg.norm(q - p); a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); c = np.cross(d, a)
    R = lambda o: [tuple(o + r * (a * math.cos(t) + c * math.sin(t))) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1]]; A, B_ = R(p), R(q)
    for i in range(n): j = (i + 1) % n; quad(b, [A[i], A[j], B_[j], B_[i]][::-1], [(0, 0), (.2, 0), (.2, 1), (0, 1)], layer, tint)
b = buf("c", 1, 400)
for tz in (395.0, 545.0):
    y = deck(tz)
    for s in (1, -1):
        for k in range(8): t0, t1 = k / 8, (k + 1) / 8; f = lambda t: s * (hw + 1.6 - 5.4 * max(0, t - .3) / .7); obox(b, f((t0 + t1) / 2), tz, 2.2 - t0 * .7, 3.2 - t0, 0, -5 + t0 * 58, -5 + t1 * 58, "trim", (.98, .94, .86), s=6)
        for k in range(1, 8):
            for dr in (1, -1): zc = tz + dr * k * 9.6; bar(b, (s * hw, deck(zc) + .3, zc), (s * 5.0, y + 40 - (8 - k) * 1.7, tz), .07, "trim", (.95, .95, .95), 5)
    obox(b, 0, tz, 11, 1.8, 0, 28, 30, "zellige", W, s=2); obox(b, 0, tz, 20, 2.4, 0, y - 3.2, y - 1.5, "trim", (.9, .86, .8))
for pz in (330, 470, 610): obox(b, 0, pz, 13, 2.2, 0, -6, deck(pz) - 1.4, "trim", (.82, .78, .72), s=6)

# ------------------------------------------------------------------ to Blender
bpy.ops.wm.read_factory_settings(use_empty=True); mat = bpy.data.materials.new("city"); tot = 0
for (k, ix, iz), b in sorted(bufs.items()):
    if not b.f: continue
    v = np.array(b.v, "f4"); v = np.column_stack([v[:, 0], -v[:, 2], v[:, 1]]).astype("f4"); sz = np.array([len(f) for f in b.f], "i4"); n = len(v)
    me = bpy.data.meshes.new(f"{k}_{ix}_{iz}"); me.vertices.add(n); me.vertices.foreach_set("co", v.ravel()); me.loops.add(n); me.loops.foreach_set("vertex_index", np.arange(n, dtype="i4")); me.polygons.add(len(sz)); me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sz)[:-1]]).astype("i4"))
    uv = np.array(b.uv, "f4"); s0 = np.floor(np.minimum.reduceat(uv, np.concatenate([[0], np.cumsum(sz)[:-1]]), axis=0)); uv = uv - np.repeat(s0, sz, axis=0)
    if uv.max() > 63: print("uv overflow", k, ix, iz, uv.max())
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", (uv / 64).ravel()); l = np.array(b.l, "f4"); me.uv_layers.new(name="UV2").data.foreach_set("uv", np.column_stack([(l[:, 0] + .5) / 64, l[:, 1]]).astype("f4").ravel())
    ca = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); c = np.array(b.c, "f4"); ca.data.foreach_set("color", np.column_stack([c, np.ones(n, "f4")]).ravel()); me.color_attributes.active_color = ca
    me.materials.append(mat); me.update(calc_edges=True); o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o); tot += n
print("balconies", nb, "tiles", len(bufs), "verts", tot, "core", sum(len(b.v) for k, b in bufs.items() if k[0] == "c"))
json_done = True
for part, pre in (("city", "c_"), ("detail", "d_")):
    for o in bpy.data.objects: o.select_set(o.name.startswith(pre))
    bpy.ops.export_scene.gltf(filepath=f"{WORK}/{part}_raw.glb", use_selection=True, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_animations=False)
import json; json.dump(colliders, open(f"{WORK}/extra_colliders.json", "w"))
