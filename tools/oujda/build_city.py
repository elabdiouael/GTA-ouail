"""Blender (bpy) bake of the Oujda layout -> city_raw.glb  (run: python build_city.py <work dir>)

Buildings, streets, ramparts and landmarks are generated per 264 m tile (details: 132 m) as meshes:
  c_<ix>_<iz>  walls, roofs, ground        d_<ix>_<iz>  balconies, awnings, street details (streamed near the player)        r_<ix>_<iz>  what stands on the roofs
Attributes: UVMap = facade uv / 64, UV2 = (layer + .5) / 64, seed ; Color = wall tint (linear)
"""
import sys, math, os, pickle, random
import numpy as np, shapely
from shapely.geometry import Polygon, Point, LineString, box
from shapely.strtree import STRtree
import bpy
WORK = sys.argv[1]; D = pickle.load(open(f"{WORK}/layout.pkl", "rb")); rng = random.Random(994)
# 0-31 = baked facade sheets (sheets.py, uv mapped); 32-59 = scanned materials (materials.py, projected in world space by the shader); 60 painted kerb, 61 light bulb
SHEETS = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "side", "riad", "shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade", "railing", "clock", "seats", "signs", "vines", "net", "banner"]
MATS = ["plaster", "roughcast", "stone", "sandstone", "brick", "concrete", "asphalt", "paving", "cobble", "lawn", "dirt", "gravel", "sand", "rooftile", "zellige", "gebs", "wood", "corrugated", "terrace", "tartan"]
LI = {**{n: i for i, n in enumerate(SHEETS)}, **{n: 32 + i for i, n in enumerate(MATS)}, "kerb": 60, "bulb": 61, "track": 62, "pitch": 63}
ALIAS = dict(blank="plaster", back="side", roof="terrace", grass="lawn", trim="plaster", rampart="stone", earth="dirt", greentile="rooftile"); GREENT = (.16, .50, .36); TILE = 264.0; BAY = 3.2; UP = 9.3; W = (1, 1, 1)
lin = lambda c: tuple(((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in c)
class Buf:
    def __init__(s): s.v, s.uv, s.l, s.c, s.f = [], [], [], [], []
bufs = {}; faces = []
def buf(k, x, z):
    t = TILE if k == "c" else TILE / 2; key = (k, int(x // t), int(z // t))      # details come in quarter blocks: less to draw around the player
    if key not in bufs: bufs[key] = Buf()
    return bufs[key]
def quad(b, p, uv, layer, tint=W, seed=0.0):
    if layer == "greentile": tint = tuple(a * c for a, c in zip(tint, GREENT))
    layer = ALIAS.get(layer, layer)
    if 32 <= LI[layer] < 60: uv = [(0, 0)] * len(p)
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
    li = LI[ALIAS.get(layer, layer)]; n = (u1 - u0) * 3
    if li < 17:                                              # whole bays: the game puts the modelled windows here. Seeds 0-15 say so to the shader, 16-31 are walls that stay flat
        r = v1 * 3 if li < 9 else 1; k = int(r + .02) if abs(n - round(n)) < .01 and n > .5 and abs(v0) < 1e-6 and math.dist(a, c) < 480 else 0; seed = (round(seed * 15) + (0 if k else 16)) / 31
        if k: faces.append((a[0], a[1], c[0], c[1], y0, (y1 - y0) / r, k, li, round(u0 * 3) % 3, round(n), tint, round(seed * 31)))
    quad(b, [(a[0], y0, a[1]), (c[0], y0, c[1]), (c[0], y1, c[1]), (a[0], y1, a[1])], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], layer, tint, seed)
def obox(b, cx, cz, w, d, yaw, y0, y1, layer, tint=W, top=None, s=3.2, seed=0.0, bottom=False, toptint=None):
    ux, uz = math.cos(yaw), math.sin(yaw); vx, vz = -uz, ux
    P = [(cx + ux * i * w / 2 + vx * j * d / 2, cz + uz * i * w / 2 + vz * j * d / 2) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    for k in range(4):
        L = (w, d)[k % 2]; wall(b, P[k], P[(k + 1) % 4], y0, y1, layer, tint, 0, L / s, 0, (y1 - y0) / s, seed)
    quad(b, [(x, y1, z) for x, z in P], [(0, 0), (w / s, 0), (w / s, d / s), (0, d / s)], top or layer, toptint or tint, seed)
    if bottom: quad(b, [(x, y0, z) for x, z in P[::-1]], [(0, 0), (w / s, 0), (w / s, d / s), (0, d / s)], top or layer, tint, seed)
_was = {}
def count(what):
    for k in 'cdr': t = sum(len(b_.v) for q_, b_ in bufs.items() if q_[0] == k); print('   verts', k, what, t - _was.get(k, 0)); _was[k] = t
def slab(b, a, e, n, d, y0, y1, layer, tint):
    """ledge in front of wall a->e: front, top and underside only"""
    o = [(a[0] + n[0] * d, a[1] + n[1] * d), (e[0] + n[0] * d, e[1] + n[1] * d)]; L = math.dist(a, e) / 3; wall(b, o[0], o[1], y0, y1, layer, tint, 0, L, 0, .1, 0)
    if y0 < 3: quad(b, [(o[0][0], y1, o[0][1]), (o[1][0], y1, o[1][1]), (e[0], y1, e[1]), (a[0], y1, a[1])], [(0, 0), (L, 0), (L, .2), (0, .2)], layer, tint)      # nobody looks down on the others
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
road, land = D["road"].simplify(.05), D["land"]; X0, Z0, X1, Z1 = D["full"]
pave = land.difference(road)
for k_ in ("lots", "green", "fields", "gpaths", "yards", "gravel", "ballast"): pave = pave.difference(D[k_])
pave = pave.difference(shapely.union_all([g for g, _ in D["beds"]]))
import itertools
pave = pave.difference(D["stade"]["lot"])
old = shapely.union_all([D["medina"].buffer(14)] + [g.buffer(w / 2 + 3) for g, w in D["ped"]] + [Point(x, z).buffer(62) for n, s_, x, z in D["places"] if n in ("Place du 16 Août", "Bab Sidi Abdelwahab", "Bab El Gharbi", "Gare d'Oujda")])
# the pavement changes from street to street
PAVEK = [("paving", (1, .97, .92), 5.0), ("paving", (1.0, .80, .70), 4.2), ("concrete", (.90, .87, .82), 4.0), ("paving", (.84, .87, .90), 5.6), ("cobble", (1, .92, .82), 4.0)]; zones_ = [[] for _ in PAVEK]
for e in D["edges"]:
    k_ = (0, 0, 1, 1, 2, 2, 3, 4)[sum(map(ord, e["name"] or "x" + str(int(e["g"].centroid.x // 90)))) * 7 % 8]
    if k_: zones_[k_].append(e["g"].buffer(e["w"] / 2 + 5.5, quad_segs=2))
PAVE = []; rest_ = pave.difference(old)
for z_ in zones_[1:]: u_ = shapely.union_all(z_); PAVE.append(rest_.intersection(u_)); rest_ = rest_.difference(u_)
PAVE.insert(0, rest_)
for ix, iz in itertools.product(range(int(X0 // TILE), int(X1 // TILE) + 1), range(int(Z0 // TILE), int(Z1 // TILE) + 1)):
    q = box(ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE); cl = lambda g: g.intersection(q); mid = ((ix + .5) * TILE, (iz + .5) * TILE)
    if not land.intersects(q): continue
    b = buf("c", *mid); flat(b, cl(road), 0, "asphalt", (1.0, .985, .96), 7); [flat(b, cl(g_), .12, ly_, t_, s_) for g_, (ly_, t_, s_) in zip(PAVE, PAVEK)]; flat(b, cl(pave.intersection(old)), .12, "cobble", (1, .96, .90), 5.0); flat(b, cl(D["green"].difference(road)), .13, "grass", W, 5); flat(b, cl(D["fields"]), .10, "earth", (.82, .84, .74), 9); flat(b, cl(D["lots"]), .11, "earth", (.88, .84, .80), 7)
    flat(b, cl(D["gpaths"]), .125, "paving", (1, .90, .76), 3); flat(b, cl(D["yards"]), .125, "concrete", (.92, .88, .80), 4); flat(b, cl(D["gravel"]), .105, "gravel", (.82, .78, .72), 5); flat(b, cl(D["ballast"]), .17, "gravel", (.62, .57, .52), 3)
# the plain of Angad: strips of stubble, ploughed earth and barley
cf = math.cos(.31); sf = math.sin(.31); np_ = 0; fr = random.Random(7); shapely.prepare(D["fields"])
for i in range(-70, 70):
    for j in range(-60, 60):
        u, v = i * 74 + 20 * math.sin(j * 2.1), j * 52; c_ = lambda a, b_: ((X0 + X1) / 2 + cf * a - sf * b_, (Z0 + Z1) / 2 + sf * a + cf * b_); P_ = Polygon([c_(u, v), c_(u + 72, v), c_(u + 72, v + 50), c_(u, v + 50)])
        if fr.random() < .35 or not D["fields"].intersects(P_): continue
        P_ = P_ if D["fields"].contains(P_) else P_.intersection(D["fields"]).buffer(-.5)
        if P_.is_empty or P_.area < 300: continue
        ly, t = fr.choice([("lawn", (1.02, .92, .62)), ("dirt", (.78, .62, .48)), ("lawn", (.92, 1.0, .66)), ("dirt", (.94, .82, .64)), ("lawn", (1.18, .98, .60))]); np_ += 1
        flat(buf("c", P_.centroid.x, P_.centroid.y), P_, .115, ly, t, 9)
print("field plots", np_)
# Jbel Hamra in the south, low hills on the other sides
far = bufs[("c", 99, 99)] = Buf(); nz = np.random.default_rng(3); ph = nz.random((7, 4)) * 6.28
def hill(x, z):
    d = max(X0 - x, x - X1, z - Z1, Z0 - z, 0); k = min(1, d / 1500); s_ = sum(math.sin(x / (170 + 90 * i) + ph[i][0]) * math.sin(z / (150 + 100 * i) + ph[i][1]) / (1 + i * .3) for i in range(7)) / 3
    return .05 + k * k * (3 - 2 * k) * (34 + 40 * s_ + 120 * max(0, min(1, (z - 3900) / 1500)))
G = 120.0; hx = np.arange(X0 - 38 * G, X1 + 38 * G + 1, (X1 - X0 + 76 * G) / 102); hz = np.concatenate([np.arange(Z0 - 30 * G, Z0, G), np.arange(Z0, Z1, (Z1 - Z0) / 26), np.arange(Z1, Z1 + 34 * G, G)])
for i in range(len(hx) - 1):
    for j in range(len(hz) - 1):
        a, b_, c, d = hx[i], hx[i + 1], hz[j], hz[j + 1]
        if a > X0 + 2 and b_ < X1 - 2 and d <= Z1 + 1 and c >= Z0 - 1: continue
        t = (.62 + .04 * math.sin(i * 1.7) * math.sin(j * 1.3), .62, .50 + .02 * math.sin(i + j)); y_ = lambda x, z: hill(x, z) - (.35 if X0 - 50 < x < X1 + 50 and Z0 - 50 < z < Z1 + 50 else 0)
        quad(far, [(a, y_(a, d), d), (b_, y_(b_, d), d), (b_, y_(b_, c), c), (a, y_(a, c), c)], [(0, 0), (8, 0), (8, 8), (0, 8)], "earth", t)
big_roads = shapely.union_all([e["g"].buffer(e["w"] / 2 + 1.2) for e in D["edges"] if e["cls"] in ("trunk", "primary", "secondary")]); shapely.prepare(big_roads)
KW, KH = .30, .16                                            # kerb stones: face, top and back edge
for p in (road.geoms if hasattr(road, "geoms") else [road]):
    p = shapely.geometry.polygon.orient(p, 1.0)
    for ring in [p.exterior] + list(p.interiors):
        c = list(shapely.segmentize(ring, 30).coords)[:-1]; n = len(c); d = [((c[(i + 1) % n][0] - c[i][0]), (c[(i + 1) % n][1] - c[i][1])) for i in range(n)]; l = [math.hypot(*q) or 1 for q in d]; d = [(a / k, b_ / k) for (a, b_), k in zip(d, l)]; off = []
        for i in range(n):                                   # mitred outward normal, (dz, -dx) points away from the carriageway
            a, b_ = d[i - 1], d[i]; mx_, mz_ = a[1] + b_[1], -a[0] - b_[0]; k = mx_ * mx_ + mz_ * mz_; k = min(2 / k, .9) if k > 1e-6 else .5; off.append((mx_ * k, mz_ * k))
        u = 0
        for i in range(n):
            a, e = c[i], c[(i + 1) % n]; o0, o1 = off[i], off[(i + 1) % n]; L = l[i]
            if L < .02 or not (X0 - 5 < a[0] < X1 + 5): continue
            m = ((a[0] + e[0]) / 2, (a[1] + e[1]) / 2); ly = "kerb" if big_roads.contains(Point(m)) else "concrete"; t = (1, 1, 1) if ly == "kerb" else (.80, .78, .74); B = buf("c", *m); A_, E_ = (a[0] + o0[0] * KW, a[1] + o0[1] * KW), (e[0] + o1[0] * KW, e[1] + o1[1] * KW)
            quad(B, [(e[0], 0, e[1]), (a[0], 0, a[1]), (a[0] + o0[0] * .03, KH, a[1] + o0[1] * .03), (e[0] + o1[0] * .03, KH, e[1] + o1[1] * .03)], [(u + L, 0), (u, 0), (u, .4), (u + L, .4)], ly, t)
            quad(B, [(e[0] + o1[0] * .03, KH, e[1] + o1[1] * .03), (a[0] + o0[0] * .03, KH, a[1] + o0[1] * .03), (A_[0], KH - .02, A_[1]), (E_[0], KH - .02, E_[1])], [(u + L, .4), (u, .4), (u, 1), (u + L, 1)], ly, t); u = (u + L) % 8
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
# iron in the road: manhole covers, gullies along the kerb, patched trenches
mr_ = random.Random(21); nman = 0
def lid(x, z, r0, y, t, n=10): quad(buf("d", x, z), [(x + r0 * math.cos(-6.2832 * i / n), y, z + r0 * math.sin(-6.2832 * i / n)) for i in range(n)], [(0, 0)] * n, "corrugated", t)
for e in D["edges"]:
    g, L = e["g"], e["g"].length
    if L < 24: continue
    for d in np.arange(mr_.uniform(8, 22), L - 8, 38 if e["w"] > 9 else 52):
        a, c = g.interpolate(d), g.interpolate(d + .5); tx, tz = (c.x - a.x) * 2, (c.y - a.y) * 2; o = mr_.uniform(-.28, .28) * e["w"]; x, z = a.x - tz * o, a.y + tx * o; nman += 1
        lid(x, z, .44, .010, (.50, .49, .47)); lid(x, z, .34, .014, (.17, .16, .155))
        for sd in (1, -1):
            o = (e["w"] / 2 - .26) * sd; a = g.interpolate(d + 5); x, z = a.x - tz * o, a.y + tx * o; yaw_ = math.atan2(tz, tx)
            if road.contains(Point(x, z)) and Point(x, z).distance(road.boundary) < .9:
                plate = lambda u_, w_, d_, y_, t_: quad(buf("d", x, z), [(x + tx * (u_ + i * w_ / 2) - tz * j * d_ / 2, y_, z + tz * (u_ + i * w_ / 2) + tx * j * d_ / 2) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))], [(0, 0)] * 4, "trim", t_)
                plate(0, .72, .36, .010, (.16, .155, .15)); [plate((i - 1) * .2, .05, .34, .014, (.42, .40, .38)) for i in range(3)]
        if mr_.random() < .30:
            l_, w_ = mr_.uniform(2.5, 7), mr_.uniform(.7, 1.5); a = g.interpolate(min(L - 5, d + 12)); o = mr_.uniform(-.22, .22) * e["w"]; x, z = a.x - tz * o, a.y + tx * o; vx, vz = -tz, tx
            quad(buf("d", x, z), [(x + tx * i * l_ / 2 + vx * j * w_ / 2, .006, z + tz * i * l_ / 2 + vz * j * w_ / 2) for i, j in ((-1, 1), (1, 1), (1, -1), (-1, -1))], [(0, 0)] * 4, "asphalt", mr_.choice([(.62, .61, .60), (.74, .73, .71), (1.18, 1.15, 1.10)]))
print("manholes", nman); count("ground")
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
TINT = [(.98, .93, .82), (.97, .90, .73), (.98, .96, .91), (.97, .84, .60), (.97, .89, .70), (.95, .76, .56), (.98, .88, .58), (.93, .70, .54), (.97, .80, .71), (.90, .92, .82), (.98, .92, .79), (.95, .84, .64), (.84, .90, .93), (.96, .74, .50), (.99, .97, .93), (.98, .90, .74)]
TMED = [(.96, .74, .55), (.97, .84, .62), (.98, .88, .71), (.98, .96, .92), (.93, .66, .48), (.96, .78, .57), (.98, .91, .77), (.98, .97, .95), (.78, .88, .93)]
# canvas blinds by kind of shop (numbers as in facade_models.ROOMS): colour, stripe
AWN = {0: ((.48, .26, .14), (.90, .82, .66)), 1: ((.10, .28, .20), None), 4: ((.72, .14, .12), (.92, .90, .86)), 8: ((.13, .30, .52), None), 10: ((.84, .52, .56), (.95, .92, .88)), 11: ((.86, .66, .16), None)}
STY = dict(centre=(("deco", 34), ("resid", 20), ("moor", 14), ("modern", 14), ("office", 8), ("riad", 10)), medina=(("medina", 48), ("riad", 38), ("moor", 14)), o=(("resid", 38), ("modern", 20), ("riad", 22), ("deco", 8), ("moor", 8), ("medina", 4)))
def pick(o, r):
    t = r.random() * sum(w for _, w in o)
    for k, w in o:
        t -= w
        if t <= 0: return k
    return k
BRICK = (.64, .74, .80)                                       # the scan is a very red brick, Oujda's hollow bricks are pale orange
sty = []
for b in bld:
    r = random.Random(b["seed"]); a = b["p"].area; n = b["name"]; z = b["zone"]; st = pick(STY.get(z, STY["o"]), r); tint = r.choice(TMED if z == "medina" else TINT); g = None
    if b["mosque"]: st, tint, g = "moor", (1, .98, .92), "arcade"
    elif any(k in n for k in ("Souk", "Kissariat", "Aswak", "March")): st, g = "moor", "shop"
    elif any(k in n for k in ("Hôtel", "Hotel", "Hôpital", "Tribunal", "Cour", "Banque", "Bank", "Wilaya", "PPAL", "Conservation")): st, g = r.choice(["office", "deco", "moor"]), "arcade"
    elif b["h"] > 19 and a > 260 and z != "medina" and r.random() < .5: st, g = r.choice(["glass", "office", "modern"]), r.choice(["arcade", "shop"])
    if st == "glass": tint = (1, 1, 1)
    sty.append((st, tint, g, r))
nb = nover = 0; acs, jut = [], {}
for k, (i, a, e, L) in enumerate(rows):
    b = bld[i]; st, tint, g, r = sty[i]; h = b["h"]; nh = H[near[k]] if near[k] >= 0 else 0
    if nh >= h - .2: continue
    a, e = e, a                                             # wall() wants the outside on the left of a->e
    m, n = mid[k], nor[k]; B = buf("c", *b["p"].centroid.coords[0]); seed = (b["seed"] % 997) / 997
    street = far[k] < 0 and near[k] < 0 and droad[k] < 13; med = b["zone"] == "medina"; open_ = far[k] < 0 and near[k] < 0
    bays = max(1, round(L / BAY)); u0 = (b["seed"] + k * 7) % 3; u1 = u0 + (bays if L > 1.9 else L / BAY); u0, u1 = u0 / 3, u1 / 3; top = h - .9; fl = round((top - 4) / 3.1)
    raw_ = b["seed"] % 10; bare, bt = ("blank", tint) if b["mosque"] or raw_ < 6 or L < 1.2 else ("brick", BRICK) if raw_ < 7 else ("roughcast", tuple(.45 * v + .55 * w_ for v, w_ in zip(tint, (.88, .85, .79))))
    if nh > 0: wall(B, a, e, max(0, nh - 1), h, bare, bt, u0, u0 + L / UP, nh / UP, h / UP, seed); continue
    fancy = L > 1.9 and (street or (med and open_) or b["mosque"] or st in ("glass", "office"))
    if not fancy:
        ly = "blank" if (L < 3.4 or (k * 2654435761 >> 7) % 5 < 1) else "back"
        if ly == "back" and fl > 0: wall(B, a, e, 0, 4, bare, bt, u0, u1, .1, .1 + 4 / UP, seed); wall(B, a, e, 4, h, "back", tint if bare == "blank" else tuple(v * .5 + w_ * .5 for v, w_ in zip(tint, bt)), u0, u1, 0, (h - 4) / UP, seed)
        else: wall(B, a, e, 0, h, bare, bt, u0, u0 + L / UP, 0, h / UP, seed)
        if L > 3.6 and fl > 0 and droad[k] < 46 and bare != "blank":      # slabs and columns of the concrete frame
            Dt = buf("d", *b["p"].centroid.coords[0]); tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; ct = (.80, .77, .72); [wall(Dt, (a[0] + n[0] * .025, a[1] + n[1] * .025), (e[0] + n[0] * .025, e[1] + n[1] * .025), y_, y_ + .26, "concrete", ct, 0, .1, 0, 1, 0) for y_ in [3.86 + 3.1 * f for f in range(fl + 1)] if y_ < h - .3]; nc = max(2, round(L / 4.4) + 1)
            for j_ in range(nc): t = .14 + (L - .28) * j_ / (nc - 1); wall(Dt, (a[0] + tx * (t - .14) + n[0] * .024, a[1] + tz * (t - .14) + n[1] * .024), (a[0] + tx * (t + .14) + n[0] * .024, a[1] + tz * (t + .14) + n[1] * .024), 0, h, "concrete", ct, 0, .1, 0, 1, 0)
        elif L > 5 and fl > 0 and droad[k] < 46 and raw_ % 3 == 0:
            Dt = buf("d", *b["p"].centroid.coords[0]); tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; t = L * (.2 + .06 * raw_); cyl(Dt, a[0] + tx * t + n[0] * .08, a[1] + tz * t + n[1] * .08, .055, .055, 0, h - .6, "trim", (.66, .62, .56), 5, False); cyl(Dt, a[0] + tx * (t + .3) + n[0] * .07, a[1] + tz * (t + .3) + n[1] * .07, .035, .035, 0, h - 2.2, "trim", (.60, .58, .55), 4, False)
        if L > 4 and fl > 0 and droad[k] < 40 and raw_ % 2: acs.append((m[0] + n[0] * .22, 4.3 + 3.1 * (b["seed"] % max(1, fl)), m[1] + n[1] * .22, math.atan2(n[0], n[1])))
        continue
    big = b["zone"] in ("centre", "Boulevard Mohammed V", "Place du 16 Août", "Place Jeddah", "Souk El Fellah")
    gk = g if g and g != "shop" else None
    if not gk:
        q = ((b["seed"] >> 3) + k * 31) % 100 / 100; shop = g == "shop" or q < (.36 if med else .82 if big else .34)
        gk = "shop" + "ABCDE"[(b["seed"] + k * 3) % 5] if shop and L > 2.4 else ("medinaG" if med else "doors")
    if gk in ("arcade", "glass", "office") or L < 2.2: wall(B, a, e, 0, 4, gk if L > 2.2 else bare, tint, u0, u1, 0, 1, seed); units = []
    else:                                                    # every unit of the ground floor is something else: shops of fifteen kinds, front doors, garages, windows
        rs = random.Random(b["seed"] * 31 + k); trade = gk.startswith("shop"); own_ = "medinaG" if med else "doors"; units = []; last = []; door = rs.randrange(bays) if not trade or rs.random() < .45 else -1
        for q in range(bays):
            if q == door: it = (own_, 0)
            elif trade and rs.random() < (.9 if big or g == "shop" else .8):
                i15 = rs.choice([v for v in ((0, 1, 4, 6, 9, 10, 12, 12, 13, 13, 5) if med else range(15)) if v not in last]); last = (last + [i15])[-4:]; it = ("shop" + "ABCDE"[i15 // 3], i15 % 3)
            else: it = (own_, rs.choice((1, 2, 2) if not trade else (1, 1, 0)) if not med or rs.random() < .8 else 1)
            units.append(it); t0, t1 = q / bays, (q + 1) / bays; wall(B, (a[0] + (e[0] - a[0]) * t0, a[1] + (e[1] - a[1]) * t0), (a[0] + (e[0] - a[0]) * t1, a[1] + (e[1] - a[1]) * t1), 0, 4, it[0], tint, it[1] / 3, (it[1] + 1) / 3, 0, 1, seed)
    tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; over = .9 if fl > 0 and 4.2 < L < 30 and st in ("resid", "moor", "modern", "deco", "riad", "medina") and not b["mosque"] and 1.2 < droad[k] + .2 and (b["seed"] >> 4) % 10 < (4 if med else 6) else 0
    if med: over *= .6
    base_a, base_e = a, e
    if over:
        q = .28; ways = [(0, bays)] if bays < 3 else [(0, bays), (0, bays - 1), (1, bays), (1, bays - 1)] + ([(0, bays // 2), (bays - bays // 2, bays)] if bays > 4 else []); f0, f1 = ways[(b["seed"] >> 10) % len(ways)]; on = lambda t: (a[0] + tx * t, a[1] + tz * t); F0, F1 = on(L * f0 / bays), on(L * f1 / bays)
        P0, P1 = (F0[0] + tx * q, F0[1] + tz * q), (F1[0] - tx * q, F1[1] - tz * q); Q0, Q1 = (P0[0] + n[0] * over, P0[1] + n[1] * over), (P1[0] + n[0] * over, P1[1] + n[1] * over); ta = h - .06; nover += 1
        # never into the house across the lane or round the corner
        if len(tr.query(LineString([(Q0[0] + n[0] * .5, Q0[1] + n[1] * .5), (Q1[0] + n[0] * .5, Q1[1] + n[1] * .5)]), predicate="intersects")): over = 0; nover -= 1
    if over:
        lt = tuple(min(1, v * 1.03) for v in tint); wall(B, F0, P0, 4, h, "trim", tint, 0, .1, 0, 1, 0); wall(B, P1, F1, 4, h, "trim", tint, 0, .1, 0, 1, 0); flush = []
        for g0, g1 in ((0, f0), (f1, bays)):                 # the bays that stay back
            if g1 > g0: G0, G1 = on(L * g0 / bays), on(L * g1 / bays); wall(B, G0, G1, 4, top, st, tint, u0 + g0 / 3, u0 + g1 / 3, 0, fl / 3, seed); wall(B, G0, G1, top, h, "trim", lt, 0, 1, 0, .3, 0); flush.append((G0, G1))
        bays0, bays, u0, u1 = bays, f1 - f0, u0 + f0 / 3, u0 + f1 / 3
        wall(B, Q0, Q1, 4, top, st, tint, u0, u1, 0, fl / 3, seed); wall(B, Q0, Q1, top, h, "trim", lt, 0, L / 3, 0, .3, 0); wall(B, P0, Q0, 4, h, "blank", tint, 0, .1, 0, 1, seed); wall(B, Q1, P1, 4, h, "blank", tint, 0, .1, 0, 1, seed)
        quad(B, [(P0[0], 4, P0[1]), (P1[0], 4, P1[1]), (Q1[0], 4, Q1[1]), (Q0[0], 4, Q0[1])], [(0, 0)] * 4, "trim", tuple(v * .86 for v in tint)); quad(B, [(Q0[0], ta, Q0[1]), (Q1[0], ta, Q1[1]), (P1[0], ta, P1[1]), (P0[0], ta, P0[1])], [(0, 0)] * 4, "terrace", (.9, .87, .82)); a, e = Q0, Q1; L = math.dist(a, e)
    else:
        bays0 = bays; flush = []
        if fl > 0: wall(B, a, e, 4, top, st, tint, u0, u1, 0, fl / 3, seed)
        wall(B, a, e, top, h, "trim", tuple(min(1, v * 1.03) for v in tint), 0, L / 3, 0, .3, 0)
    # ---- detail: cornice, balconies, awnings, signs
    Dt = buf("d", *b["p"].centroid.coords[0]); tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; yaw = math.atan2(tz, tx)
    if L > 3: slab(Dt, a, e, n, .27, top - .06, top + .2, "trim", tuple(min(1, v * 1.05) for v in tint))
    for G0, G1 in flush: slab(Dt, G0, G1, n, .27, top - .06, top + .2, "trim", tuple(min(1, v * 1.05) for v in tint))
    eav = (b["seed"] >> 8) % 10
    if L > 2.6 and not b["mosque"] and fl > 0 and (eav < 6 if st in ("riad", "moor") else eav < 4 if st == "medina" else eav < 2 if st in ("resid", "deco") else False):      # glazed tiles over the cornice
        tl, tt_ = ("greentile", W) if eav % 2 == 0 else ("rooftile", (1, .90, .80))
        for g0, g1 in [(a, e)] + flush:
            l_ = math.dist(g0, g1)
            if l_ < 1.5: continue
            yh, yl, o_ = top + .62, top + .24, .62; A0, A1 = [(q_[0] + n[0] * .02, yh, q_[1] + n[1] * .02) for q_ in (g0, g1)]; O0, O1 = [(q_[0] + n[0] * o_, yl, q_[1] + n[1] * o_) for q_ in (g0, g1)]; quad(Dt, [O0, O1, A1, A0], [(0, 0)] * 4, tl, tt_); quad(Dt, [(O0[0], yl - .09, O0[2]), (O1[0], yl - .09, O1[2]), O1, O0], [(0, 0)] * 4, tl, tuple(v * .8 for v in tt_)); W0, W1 = [(q_[0], yl - .09, q_[1]) for q_ in (g0, g1)]; quad(Dt, [W0, W1, (O1[0], yl - .09, O1[2]), (O0[0], yl - .09, O0[2])], [(0, 0)] * 4, "wood", (.62, .44, .30))
            quad(Dt, [(W0[0], yl - .09, W0[2]), (O0[0], yl - .09, O0[2]), O0, A0], [(0, 0)] * 4, "trim", tint); quad(Dt, [(O1[0], yl - .09, O1[2]), (W1[0], yl - .09, W1[2]), A1, O1], [(0, 0)] * 4, "trim", tint)
    if fl > 0 and L > 3 and (big or over): slab(Dt, a, e, n, .12 if over else .19, 3.92, 4.12, "trim", tint)
    if fl > 1 and L > 3 and (b["seed"] >> 9) % 3 == 0: [slab(Dt, a, e, n, .07, 4 + 3.1 * f - .1, 4 + 3.1 * f + .06, "trim", tuple(min(1, v * 1.06) for v in tint)) for f in range(1, fl)]
    if fl > 0 and L > 3.5 and st not in ("glass", "medina", "riad") and not b["mosque"]:
        for q in range(bays):
            if (b["seed"] * 3 + q * 7 + k) % 14 < 1: t = (q + .5) * L / bays + L / bays * .36; acs.append((a[0] + tx * t + n[0] * .2, 4 + 3.1 * ((b["seed"] + q) % fl) + .42, a[1] + tz * t + n[1] * .2, math.atan2(n[0], n[1])))
    if L > 5 and fl > 0 and not over:                           # rain pipe down to the pavement
        x_, z_ = a[0] + tx * .16 + n[0] * .07, a[1] + tz * .16 + n[1] * .07; cyl(Dt, x_, z_, .05, .05, .15, h - .5, "trim", (.62, .60, .56) if b["seed"] % 2 else tuple(v * .92 for v in tint), 4, False)
    if gk.startswith("shop") and (droad[k] < 9 or med):
        a, e, L = base_a, base_e, math.dist(base_a, base_e)
        for q in range(bays0):
            i15 = "ABCDE".index(units[q][0][4]) * 3 + units[q][1] if q < len(units) and units[q][0].startswith("shop") else -1
            if i15 not in AWN: continue
            t = (q + .5) * L / bays0; w = L / bays0 * .92; col, col2 = AWN[i15]
            c0 = [(a[0] + tx * (t + s * w / 2), a[1] + tz * (t + s * w / 2)) for s in (-1, 1)]; o = 1.35
            A_, B_ = [(x + n[0] * .04, 2.72, z + n[1] * .04) for x, z in c0]; C_, E_ = [(x + n[0] * o, 2.28, z + n[1] * o) for x, z in c0[::-1]]
            ns_ = 9 if col2 else 1; mix = lambda p_, q_, f_: tuple(u_ + (v_ - u_) * f_ for u_, v_ in zip(p_, q_))
            for j_ in range(ns_):                             # striped canvas with a hanging edge
                f0, f1 = j_ / ns_, (j_ + 1) / ns_; c_ = col2 if j_ % 2 else col; e0, e1 = mix(E_, C_, f0), mix(E_, C_, f1); quad(Dt, [e0, e1, mix(A_, B_, f1), mix(A_, B_, f0)], [(0, 0)] * 4, "trim", c_); quad(Dt, [(e0[0], 2.06, e0[2]), (e1[0], 2.06, e1[2]), e1, e0], [(0, 0)] * 4, "trim", tuple(min(1, v * 1.1) for v in c_))
        if over: a, e = Q0, Q1; L = math.dist(a, e)
    if st in ("resid", "modern", "moor") and fl > 0 and L > 5 and not (over and (b["seed"] >> 6) % 3) and not b["mosque"] and droad[k] < 12 and (b["seed"] >> 5) % (4 if big else 9) < (3 if big else 4):
        pat = (b["seed"] >> 7) % 3
        for q in range(bays):
            if (q + pat) % (2 if pat else 3): continue
            t = (q + .5) * L / bays; w = L / bays * (.92 if pat else 1.0); dp = 1.05
            for f in range(fl):
                y = 4 + f * 3.1 + .05; c1 = [(a[0] + tx * (t + s * w / 2), a[1] + tz * (t + s * w / 2)) for s in (-1, 1)]; slab(Dt, c1[0], c1[1], n, dp, y - .14, y, "trim", tint)
                o1 = [(x + n[0] * dp, z + n[1] * dp) for x, z in c1]; ly = "trim" if st == "modern" or pat == 2 else "railing"; tt = tint if ly == "trim" else W
                for u, v in ((c1[0], o1[0]), (o1[0], o1[1]), (o1[1], c1[1])): l = math.dist(u, v); wall(Dt, u, v, y, y + 1.02, ly, tt, 0, l / 9.6, 0.0, 1, seed)
                nb += 1
print("balconies", nb, "overhangs", nover, "air conditioners", len(acs)); nv = 0; count("walls")
for k, (i, a, e, L) in enumerate(rows):
    b = bld[i]
    if L < 4 or b["mosque"] or far[k] >= 0 or near[k] >= 0 or (b["seed"] * 7 + k * 13) % 100 > (26 if b["zone"] == "medina" else 7) or droad[k] > 20 or b["h"] < 7: continue
    a, e = e, a; n = nor[k]; tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; w = min(L - .6, 2.6 + (b["seed"] % 5) * .5); t0 = (L - w) * ((b["seed"] >> 3) % 10) / 10; y1 = b["h"] + .12; h_ = min(b["h"] - 2.8, 3.4 + (b["seed"] % 4) * .5); Dt = buf("d", *b["p"].centroid.coords[0]); u0 = ((b["seed"] >> 4) % 8) / 8; nv += 1
    for o, dy, du in ((.10, 0, 0), (.26, -.5, .37)):
        p0, p1 = [(a[0] + tx * t + n[0] * o, a[1] + tz * t + n[1] * o) for t in (t0, t0 + w)]; wall(Dt, p0, p1, y1 - h_ - dy, y1, "vines", W, u0 + du, u0 + du + w / 3.6, 0, 1, 0)
print("vines", nv); ns = 0; count("vines")
def wire(p, q, sag=.8, nb_=12):
    """string of warm bulbs between two points"""
    B = buf("d", (p[0] + q[0]) / 2, (p[2] + q[2]) / 2); f = lambda t: tuple(p[i] + (q[i] - p[i]) * t - (sag * 4 * t * (1 - t) if i == 1 else 0) for i in range(3))
    for i in range(nb_):
        a, e = f(i / nb_), f((i + 1) / nb_); quad(B, [a, e, (e[0], e[1] + .025, e[2]), (a[0], a[1] + .025, a[2])], [(0, 0)] * 4, "plaster", (.08, .08, .08))
        if i: x, y, z = a; c = [(x - .055, y - .10, z), (x, y - .10, z - .055), (x + .055, y - .10, z), (x, y - .10, z + .055)]; [quad(B, [c[j], c[(j + 1) % 4], (x, y, z)][::-1], [(0, 0)] * 3, "bulb", (1, .80, .48)) for j in range(4)]; [quad(B, [c[j], c[(j + 1) % 4], (x, y - .19, z)], [(0, 0)] * 3, "bulb", (1, .80, .48)) for j in range(4)]
for g, w in D["ped"]:
    if g.geom_type != "LineString": continue
    for d in np.arange(7, g.length - 4, 13):
        a, c = g.interpolate(d - .5), g.interpolate(d + .5); tx, tz = c.x - a.x, c.y - a.y; m_ = math.hypot(tx, tz) or 1; ends = []
        for s in (1, -1):
            ray = LineString([(a.x, a.y), (a.x - tz / m_ * 11 * s, a.y + tx / m_ * 11 * s)]); hit_ = [ray.intersection(P[q].exterior).distance(Point(a.x, a.y)) for q in tr.query(ray, predicate="intersects")]
            if hit_: ends.append((a.x - tz / m_ * min(hit_) * s, a.y + tx / m_ * min(hit_) * s))
        if len(ends) == 2 and math.dist(*ends) > 3: wire((ends[0][0], 4.7, ends[0][1]), (ends[1][0], 4.7, ends[1][1]), .5, max(5, int(math.dist(*ends) / .8))); ns += 1
print("string lights", ns); count("bulbs")
ntop = 0; topsolid = []
for b, (st, tint, g, r) in zip(bld, sty):
    p = b["p"]; c = p.centroid
    if b.get("top") is not None:
        B = buf("c", c.x, c.y); Dt = buf("d", c.x, c.y); y0 = b["h"] - .75; flat(B, p.difference(b["top"]), y0, "terrace", r.choice([(1, .97, .92), (.94, .74, .62), (.93, .88, .82)]), 5); co = list(p.exterior.coords); p = b["top"]; ntop += 1; y1 = y0 + 3.1; lt = tuple(min(1, v * 1.03) for v in tint)
        for u, v in zip(co, co[1:]): wall(Dt, u, v, y0, b["h"], "trim", tint, 0, math.dist(u, v) / 3, 0, .25, 0)
        ring = [q[:2] for q in p.exterior.coords]; sh = b["p"].exterior
        for j_, (e, a) in enumerate(zip(ring, ring[1:])):
            L = math.dist(a, e); m = ((a[0] + e[0]) / 2, (a[1] + e[1]) / 2)
            if L < .05: continue
            n = ((a[1] - e[1]) / L, -(a[0] - e[0]) / L); party = sh.distance(Point(m)) < .25; seed = (b["seed"] % 997) / 997; bays = max(1, round(L / BAY)); u0 = (b["seed"] + j_) % 3 / 3; yb = b["h"] - .9 if party else y0
            if party or L < 1.9 or st == "glass": wall(B, a, e, yb, y1 + .55, "blank", tint, 0, L / UP, 0, .3, seed)
            else:
                wall(B, a, e, y0, y1, st, tint, u0, u0 + bays / 3, 0, 1 / 3, seed); wall(B, a, e, y1, y1 + .55, "trim", lt, 0, L / 3, 0, .2, 0); slab(Dt, a, e, n, .24, y1 - .08, y1 + .12, "trim", lt)
                if L > 5 and sh.distance(Point(m[0], m[1])) > 1.7 and r.random() < .42:      # pergola over the terrace
                    dp = min(2.2, sh.distance(Point(m)) - .25); tx, tz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; w_ = min(L - 1, 4.4); WD = (.50, .33, .20); at = lambda t, o: (m[0] + tx * t + n[0] * o, m[1] + tz * t + n[1] * o); yaw_ = math.atan2(tz, tx)
                    for t in (-w_ / 2, w_ / 2): obox(Dt, *at(t, dp), .1, .1, yaw_, y0, y0 + 2.5, "wood", WD)
                    obox(Dt, *at(0, dp), w_ + .5, .09, yaw_, y0 + 2.5, y0 + 2.62, "wood", WD, bottom=True); [obox(Dt, *at(-w_ / 2 + .1 + i_ * .42, dp / 2), .06, dp + .5, yaw_, y0 + 2.62, y0 + 2.7, "wood", WD, bottom=True) for i_ in range(int(w_ / .42))]
        b = dict(b, h=y1 + .55, p=p); c = p.centroid; topsolid.append([round(y1 + .55, 1)] + [round(float(v), 1) for q in ring[:-1] for v in q])
    B = buf("c", c.x, c.y); h = b["h"]; Dt = buf("r", c.x, c.y); a = p.area; yr = h - .75            # r: on the roofs, nobody in the street sees it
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
        ux, uz = math.cos(yaw), math.sin(yaw); rf = lambda q, u, v: (q[0] + ux * u - uz * v, q[1] + uz * u + ux * v)
        q = spot(); style = r.random()
        if q and a > 80:                                     # stair head with a door; sometimes half a floor that was never finished
            obox(Dt, *q, 2.6, 3.4, yaw, yr, yr + 2.5, "blank" if style < .86 else "brick", tint if style < .86 else BRICK, "roof", s=9); obox(Dt, *q, 2.9, 3.7, yaw, yr + 2.5, yr + 2.64, "concrete", (.84, .82, .78)); d_ = rf(q, 0, 1.72); obox(Dt, *d_, .9, .06, yaw, yr, yr + 2.0, "trim", r.choice([(.30, .36, .42), (.42, .28, .18), (.24, .42, .36)]))
        if a > 90 and style > .80 and h < 17:                 # columns waiting for the next floor, with their steel
            x_, z_ = s.minimum_rotated_rectangle.exterior.coords[0]
            for c_ in list(s.minimum_rotated_rectangle.exterior.coords)[:4]:
                if not p.buffer(-.3).contains(Point(c_)): continue
                obox(Dt, *c_, .3, .3, yaw, yr, yr + 1.5, "concrete", (.80, .78, .74)); [quad(Dt, [(c_[0] + i * .1 - .012, yr + 1.5, c_[1] + j * .1), (c_[0] + i * .1 + .012, yr + 1.5, c_[1] + j * .1 + .012), (c_[0] + i * .1 + .012, yr + 2.3, c_[1] + j * .1 + .012), (c_[0] + i * .1 - .012, yr + 2.3, c_[1] + j * .1)], [(0, 0)] * 4, "trim", (.36, .20, .13)) for i in (-1, 1) for j in (-1, 1)]
            if style > .9: c_ = list(s.minimum_rotated_rectangle.exterior.coords); u_, v_ = c_[0], c_[1]; L_ = math.dist(u_, v_); obox(Dt, (u_[0] + v_[0]) / 2, (u_[1] + v_[1]) / 2, L_, .2, math.atan2(v_[1] - u_[1], v_[0] - u_[0]), yr, yr + 1.1, "brick", BRICK)
        for _ in range(1 + int(a > 200) + int(a > 500)):
            q = spot()
            if q and r.random() < .5:                          # water tank on a stand
                col = r.choice([(.20, .36, .58), (.92, .92, .9), (.14, .14, .15), (.86, .80, .66), (.92, .92, .9)]); obox(Dt, *q, 1.1, 1.1, yaw, yr, yr + .5, "concrete", (.78, .76, .72)); cyl(Dt, *q, .56, .60, yr + .5, yr + 1.55, "trim", col, 7, False); cyl(Dt, *q, .60, .2, yr + 1.55, yr + 1.78, "trim", col, 7, False)
            q = spot()
            if q and r.random() < .7:                      # satellite dish, all looking the same way
                cx, cz = q; R = .5; dx, dz, dy = -.55, .55, .62; e1 = (.707, 0, .707); e2 = (.44, .78, -.44)
                cyl(Dt, cx, cz, .04, .04, yr, yr + 1.1, "trim", (.5, .5, .5), 3, False); ring = [(cx + R * (e1[0] * math.cos(t) + e2[0] * math.sin(t)), yr + 1.2 + R * e2[1] * math.sin(t), cz + R * (e1[2] * math.cos(t) + e2[2] * math.sin(t))) for t in np.linspace(0, 2 * math.pi, 8)[:-1]]
                quad(Dt, ring, [(.1, .1)] * 7, "trim", (.85, .85, .84))
        q = spot()
        if q and r.random() < .12 and a < 400:               # washing on the line
            u_ = 2.1; p0, p1 = rf(q, -u_, 0), rf(q, u_, 0)
            if p.contains(Point(p0)) and p.contains(Point(p1)):
                for q_ in (p0, p1): cyl(Dt, *q_, .035, .03, yr, yr + 2.0, "trim", (.45, .42, .38), 4, False)
                t = -1.8
                while t < 1.5:
                    w_ = r.uniform(.45, 1.1); hh_ = r.uniform(.6, 1.3); c0, c1 = rf(q, t, .02), rf(q, t + w_, .02); col = r.choice([(.93, .92, .90), (.72, .20, .18), (.22, .36, .58), (.90, .78, .40), (.45, .62, .50), (.84, .62, .68), (.30, .30, .34)]); t += w_ + .12
                    for A_, B_ in ((c0, c1),): wall(Dt, A_, B_, yr + 1.92 - hh_, yr + 1.92, "plaster", col, 0, .1, 0, .1, 0)
    if b["mosque"] or (b["name"] and "Zaouia" in b["name"]):
        ex = list(p.simplify(2).exterior.coords)[:-1]; q = min(ex, key=lambda v: road.distance(Point(v))); d = Point(q).distance(c); x, z = q[0] + (c.x - q[0]) * 3.2 / d, q[1] + (c.y - q[1]) * 3.2 / d
        minaret(B, x, z, 4.4 if a > 500 else 3.4, 24 if a > 500 else 17); 
        if a > 700: cyl(B, c.x, c.y, 4.2, 4.2, yr, yr + 1.6, "zellige", W, 16, False); dome(B, c.x, c.y, 4.3, yr + 1.6, 4.4, "greentile")

# ------------------------------------------------------------------ landmarks
count("roofs")
colliders = []          # [h, x, z, ...] extra solid footprints for the runtime
def solid(h, pts): colliders.append([round(h, 1)] + [round(float(v), 1) for p in pts for v in p])
def rect(cx, cz, w, d, yaw): 
    ux, uz = math.cos(yaw), math.sin(yaw); return [(cx + ux * i * w / 2 - uz * j * d / 2, cz + uz * i * w / 2 + ux * j * d / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
OCH = (1, .93, .84)
def lamp_big(b, x, z, y, r):
    """hanging brass lantern"""
    g_ = (.80, .56, .20); cyl(b, x, z, .02, .02, y + r * 2.6, y + r * 6, "plaster", (.1, .1, .1), 4, False); cyl(b, x, z, r, r * .25, y + r * 1.9, y + r * 2.6, "plaster", g_, 8); cyl(b, x, z, r * .82, r * .82, y + r * .35, y + r * 1.9, "bulb", (1, .72, .36), 8, False); cyl(b, x, z, r * .3, r, y, y + r * .35, "plaster", g_, 8)
    for i in range(8): t = math.pi * i / 4; cyl(b, x + r * .9 * math.cos(t), z + r * .9 * math.sin(t), r * .07, r * .07, y + r * .3, y + r * 1.95, "plaster", g_, 4, False)
    for q in (.85, 1.4): cyl(b, x, z, r * .93, r * .93, y + r * q, y + r * (q + .08), "plaster", g_, 8, False)
def gate(A, B_, scale=1.0, tint=OCH):
    """Bab: two square towers joined by a triple-arched curtain with carved plaster and zellige"""
    cx, cz = (A[0] + B_[0]) / 2, (A[1] + B_[1]) / 2; yaw = math.atan2(B_[1] - A[1], B_[0] - A[0]); ux, uz = math.cos(yaw), math.sin(yaw); b = buf("c", cx, cz); s = scale; half = 9.5 * s
    at = lambda u, o=0: (cx + ux * u - uz * o, cz + uz * u + ux * o); H = 10.6 * s
    archwall(b, at(-half), at(half), 0, H, 2.6, [(half, 5.2 * s, 6.9 * s), (half - 6.1 * s, 2.7 * s, 4.4 * s), (half + 6.1 * s, 2.7 * s, 4.4 * s)], "rampart", tint)
    for o in (1.36, -1.36):
        archwall(b, at(-3.6 * s, o), at(3.6 * s, o), 0, 8.5 * s, .22, [(3.6 * s, 5.6 * s, 7.25 * s)], "gebs", W, 2.6); archwall(b, at(-3.0 * s, o * 1.05), at(3.0 * s, o * 1.05), 0, 7.42 * s, .16, [(3.0 * s, 5.44 * s, 7.08 * s)], "plaster", (.10, .34, .26))
        for u in (-4.15, 4.15): x, z = at(u * s, o); obox(b, x, z, 1.0 * s, .34, yaw, 0, 9.4 * s, "zellige", W)
        x, z = at(0, o); obox(b, x, z, 7.4 * s, .34, yaw, 8.5 * s, 9.4 * s, "zellige", W); obox(b, x, z, 9.6 * s, .5, yaw, 9.4 * s, 9.6 * s, "trim", (.93, .84, .68))
        for u in np.arange(-half + .3, half - .2, .52): x, z = at(u, o * 1.1); obox(b, x, z, .26, .5, yaw, H - .75, H - .1, "stone", tint)
        x, z = at(0, o * 1.12); obox(b, x, z, 2 * half, .62, yaw, H - .1, H + .28, "trim", (.90, .76, .58))
        for u in (-4.9, 4.9): x, z = at(u * s, o * 1.1); cyl(b, x, z, .2, .17, 0, 7.6 * s, "plaster", (.94, .92, .88), 10); obox(b, x, z, .62, .62, yaw, 7.6 * s, 8.1 * s, "gebs", W)
        for u in (-7.9, 7.9): x, z = at(u * s, o * 1.25); lamp_big(b, x, z, 3.2, .26)
        merlons(b, at(-half, o), at(half, o), H + .28, .8, .95, .5, "rampart", tint)
    lamp_big(b, cx, cz, 4.6 * s, .55)
    for u in (-half - 2.6 * s, half + 2.6 * s):
        x, z = at(u); obox(b, x, z, 5.4 * s, 5.4 * s, yaw, 0, 13 * s, "rampart", tint, "roof", 6); obox(b, x, z, 5.7 * s, 5.7 * s, yaw, 8.6 * s, 9.5 * s, "zellige", W); obox(b, x, z, 5.9 * s, 5.9 * s, yaw, 13 * s, 13.5 * s, "trim", (.90, .76, .58)); q = rect(x, z, 5.6 * s, 5.6 * s, yaw)
        for k in range(4): merlons(b, q[k], q[(k + 1) % 4], 13.5 * s, .85, 1.0, .5, "rampart", tint)
        solid(13 * s, rect(x, z, 5.4 * s, 5.4 * s, yaw))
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

exec(open(__file__.replace("build_city.py", "stadium.py")).read())

exec(open(__file__.replace("build_city.py", "green.py")).read())

# ------------------------------------------------------------------ to Blender
bpy.ops.wm.read_factory_settings(use_empty=True); mat = bpy.data.materials.new("city"); tot = 0
for (k, ix, iz), b in sorted(bufs.items()):
    if not b.f: continue
    v = np.array(b.v, "f4"); v = np.column_stack([v[:, 0], -v[:, 2], v[:, 1]]).astype("f4"); sz = np.array([len(f) for f in b.f], "i4"); n = len(v)
    me = bpy.data.meshes.new(f"{k}_{ix}_{iz}"); me.vertices.add(n); me.vertices.foreach_set("co", v.ravel()); me.loops.add(n); me.loops.foreach_set("vertex_index", np.arange(n, dtype="i4")); me.polygons.add(len(sz)); me.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sz)[:-1]]).astype("i4"))
    uv = np.array(b.uv, "f4"); s0 = np.floor(np.minimum.reduceat(uv, np.concatenate([[0], np.cumsum(sz)[:-1]]), axis=0)); fl_ = np.array(b.l, "f4")[np.concatenate([[0], np.cumsum(sz)[:-1]]), 0] == 60; s0[fl_] = np.floor(s0[fl_] / 2) * 2; s0[np.array(b.l, "f4")[np.concatenate([[0], np.cumsum(sz)[:-1]]), 0] >= 62] = 0; uv = uv - np.repeat(s0, sz, axis=0)
    if uv.max() > 63: print("uv overflow", k, ix, iz, uv.max())
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", (uv / 64).ravel()); l = np.array(b.l, "f4"); me.uv_layers.new(name="UV2").data.foreach_set("uv", np.column_stack([(l[:, 0] + .5) / 64, l[:, 1]]).astype("f4").ravel())
    ca = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); c = np.array(b.c, "f4"); ca.data.foreach_set("color", np.column_stack([c, np.ones(n, "f4")]).ravel()); me.color_attributes.active_color = ca
    me.materials.append(mat); me.update(calc_edges=True); o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o); tot += n
print("balconies", nb, "tiles", len(bufs), "verts", tot, "core", sum(len(b.v) for k, b in bufs.items() if k[0] == "c"))
json_done = True
for part, pre in (("city", "c_"), ("detail", "d_"), ("roofs", "r_")):
    for o in bpy.data.objects: o.select_set(o.name.startswith(pre))
    bpy.ops.export_scene.gltf(filepath=f"{WORK}/{part}_raw.glb", use_selection=True, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_animations=False)
# every wall with windows, for the modelled bays the game sets in front of the player: facades.bin = gzip(int32 count, int16 [8][n], uint8 [9][n])
import gzip
faces.sort(key=lambda q: (int(q[0] // TILE), int(q[1] // TILE), q[7]))
I16 = np.array([[int(q[0] // TILE), int(q[1] // TILE), *[round((v - t * TILE) * 64) for v, t in ((q[0], q[0] // TILE), (q[1], q[1] // TILE), (q[2], q[0] // TILE), (q[3], q[1] // TILE))], round(q[4] * 100), round(q[5] * 100)] for q in faces], "<i2")
U8 = np.array([[q[6], q[7], q[8], min(255, q[9]), *[max(0, min(255, round(v * 200))) for v in q[10]], q[11], 0] for q in faces], "u1")
open(f"{WORK}/facades.bin", "wb").write(gzip.compress(len(faces).to_bytes(4, "little") + I16.T.copy().tobytes() + U8.T.copy().tobytes(), 9)); print("facades", len(faces), "bays", sum(q[6] * q[9] for q in faces), os.path.getsize(f"{WORK}/facades.bin"))
# outlines for the map on the phone: lawns and squares with trees, the railway
ring = lambda g: [int(round(v)) for p in g.simplify(2).exterior.coords[:-1] for v in p]
greens = [ring(p) for p in parts(shapely.union_all([D["green"], D["pitch"]]).buffer(3).buffer(-2)) if p.area > 250]
rail_lines = [[int(round(v)) for p in ln.simplify(1.5).coords for v in p] for ln in D["rails"] if ln.length > 20]
import json; json.dump(dict(solids=colliders + topsolid, stands=stands, fountains=[[round(v, 1) for v in q] for q in D["fountains"]], ac=[[round(v, 1) for v in q[:3]] + [round(q[3], 2)] for q in acs], greens=greens, rails=rail_lines), open(f"{WORK}/extra_colliders.json", "w"))
