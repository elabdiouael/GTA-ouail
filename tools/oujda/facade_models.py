"""Models every Oujda facade sheet in 3D and bakes it (Cycles) -> <out>/<sheet>_{color,normal,mask}.png

  python facade_models.py <work dir> <realistic pictures dir> <out dir> [sheet ...]
Upper-floor sheets are 3 bays x 3 storeys (9.6 x 9.3 m), street-level sheets 3 units x 1 storey (9.6 x 4 m).
color = albedo x ambient occlusion ; normal = tangent normal ; mask = R tintable wall, G glass 1 / lit sign .5, B depth
"""
import sys, math, os, random
import bpy, numpy as np, shapely
from shapely.geometry import Polygon, box
from shapely import affinity
from PIL import Image, ImageDraw, ImageFont
WORK, PICS, OUT = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
W, B, F = 9.6, 3.2, 3.1; RES = 1024; ZLO, ZHI = -.8, .3
UPPER = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "side", "riad"]; STREET = ["shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade"]; EXTRA = {"railing": 1.0, "clock": 9.6, "seats": .8}
# material: colour (sRGB 0-255), scan, metres, flags t(int) g(lass) s(ign)
M = dict(wall=((250, 250, 250), None, 1, "t"), wall2=((228, 226, 222), None, 1, "t"), trim=((246, 240, 228), "plaster", 2, ""), stone=((206, 184, 150), "stone_blocks", 1.4, ""), smooth=((214, 198, 172), "sandstone", 2, ""),
  white=((236, 234, 228), None, 1, ""), alu=((150, 154, 158), None, 1, ""), dark=((44, 44, 46), None, 1, ""), iron=((30, 30, 32), None, 1, ""), glass=((46, 58, 66), None, 1, "g"), glassl=((92, 108, 116), None, 1, "g"), curtain=((222, 206, 178), "fabric", .7, "g"), curtain2=((176, 112, 82), "fabric", .7, "g"),
  green=((38, 92, 74), "wood", 1, ""), blue=((44, 88, 132), "wood", 1, ""), brown=((112, 68, 40), "wood", 1, ""), wood=((138, 92, 56), "dark_wood", 1.2, ""), door=((98, 60, 36), "wood_planks", 1.2, ""), brass=((196, 148, 62), "brass", 1, ""), rust=((142, 96, 70), "rusty_metal", 1.5, ""), steel=((166, 170, 172), "corrugated_metal", 1.2, ""),
  black=((14, 14, 15), None, 1, ""), pot=((176, 92, 58), None, 1, ""), leaf=((64, 104, 46), "hedge", .8, ""), bloom=((206, 54, 112), "hedge", .6, ""), conc=((176, 170, 160), "concrete", 2, ""), pipe=((190, 186, 178), None, 1, ""), light=((255, 236, 196), None, 1, "g"), floor=((150, 134, 112), "terrazzo", 1, "g"), seat=((24, 118, 74), None, 1, ""))
ZEL = {}
rng = random.Random(7)
class G:
    def __init__(s): s.m = {}
    def add(s, mat, vs, fs):
        V, Q = s.m.setdefault(mat, ([], [])); n = len(V); V += vs; Q += [tuple(i + n for i in f) for f in fs]
g = G()
def bx(m, x0, x1, y0, y1, z0, z1):
    v = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    g.add(m, v, [(4, 5, 7, 6), (0, 4, 6, 2), (5, 1, 3, 7), (6, 7, 3, 2), (0, 1, 5, 4)])
def bev(m, x0, x1, y0, y1, z0, z1, b=.02):
    """box with a chamfered front"""
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1 - b), (x1, y0, z1 - b), (x1, y1, z1 - b), (x0, y1, z1 - b), (x0 + b, y0 + b, z1), (x1 - b, y0 + b, z1), (x1 - b, y1 - b, z1), (x0 + b, y1 - b, z1)]
    g.add(m, v, [(8, 9, 10, 11)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)] + [(i + 4, (i + 1) % 4 + 4, (i + 1) % 4 + 8, i + 8) for i in range(4)])
def flat(m, P, z):
    for p in getattr(P, "geoms", [P]):
        if p.geom_type != "Polygon" or p.area < 1e-5: continue
        for t in shapely.constrained_delaunay_triangles(p).geoms: g.add(m, [(x, y, z) for x, y in list(shapely.geometry.polygon.orient(t).exterior.coords)[:3]], [(0, 1, 2)])
def sides(m, P, z0, z1):
    for p in getattr(P, "geoms", [P]):
        for r in [p.exterior, *p.interiors]:
            c = list(r.coords)
            for a, b in zip(c, c[1:]): g.add(m, [(*a, z0), (*b, z0), (*b, z1), (*a, z1)], [(0, 1, 2, 3)])
def ext(m, P, z0, z1): flat(m, P, z1); sides(m, P, z0, z1)
def cyl(m, cx, cy, r, z0, z1, n=20): ext(m, Polygon([(cx + r * math.cos(6.2832 * i / n), cy + r * math.sin(6.2832 * i / n)) for i in range(n)]), z0, z1)
def shape(cx, y0, w, h, k="rect"):
    if k == "rect": return box(cx - w / 2, y0, cx + w / 2, y0 + h)
    if k == "round": r = w / 2; cy = y0 + h - r; return Polygon([(cx - r, y0), (cx + r, y0)] + [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in np.linspace(0, math.pi, 25)])
    if k == "seg": r = w / 2; cy = y0 + h - r * .4; return Polygon([(cx - r, y0), (cx + r, y0)] + [(cx + r * math.cos(t), cy + r * .4 * math.sin(t)) for t in np.linspace(0, math.pi, 25)])
    if k == "point":
        r = w / 2; cy = y0 + h - r * 1.25; return Polygon([(cx - r, y0), (cx + r, y0)] + [(cx + r * math.cos(t) ** .92, cy + r * 1.25 * math.sin(t) ** 1.0 * (1 - .10 * math.sin(2 * t))) for t in np.linspace(0, math.pi / 2, 14)] + [(cx - r * math.cos(t) ** .92, cy + r * 1.25 * math.sin(t) * (1 - .10 * math.sin(2 * t))) for t in np.linspace(math.pi / 2, 0, 14)]).buffer(0)
    r = w / 2 * 1.12; cy = y0 + h - r * 1.08; a = .42                          # horseshoe with a slight point
    return Polygon([(cx - w / 2 * .98, y0), (cx + w / 2 * .98, y0)] + [(cx + r * math.cos(t), cy + r * math.sin(t) * (1.08 if t > 0 and t < math.pi else 1)) for t in np.linspace(-a, math.pi + a, 37)]).buffer(0)
def grown(P, d): return P.buffer(d, join_style="mitre", mitre_limit=2)
HOLES = []
def hole(P, depth, m="wall"): HOLES.append(P); sides(m, P, -depth, 0)
def bars(P, z, step=.12, m="iron", rail=True, r=.011):
    x0, y0, x1, y1 = P.bounds; n = max(2, round((x1 - x0) / step))
    for i in range(1, n): x = x0 + (x1 - x0) * i / n; q = P.intersection(box(x - r, y0, x + r, y1)); q.is_empty or ext(m, q, z - r, z + r)
    for f in ((.12, .5, .88) if rail else ()): y = y0 + (y1 - y0) * f; q = P.intersection(box(x0, y - .014, x1, y + .014)); q.is_empty or ext(m, q, z - .016, z + .016)
def frame(P, z, col="white", nx=2, ny=1, t=.055, cur=None, gl="glass"):
    """glazed frame filling the opening P at depth z"""
    x0, y0, x1, y1 = P.bounds; flat(gl, P, z - .03)
    if cur:
        k = rng.random(); w = x1 - x0
        for a, b in ((x0, x0 + w * (.18 + .30 * k)), (x1 - w * (.18 + .30 * (1 - k)), x1)):
            for i in range(8): u0, u1 = a + (b - a) * i / 8, a + (b - a) * (i + 1) / 8; q = P.intersection(box(u0, y0, u1, y1)); q.is_empty or flat(cur, q, z - .025 + .004 * (i % 2))
    ring = P.difference(grown(P, -t)); ext(col, ring, z - .03, z + .03)
    for i in range(1, nx): x = x0 + (x1 - x0) * i / nx; ext(col, P.intersection(box(x - t * .6, y0, x + t * .6, y1)), z - .03, z + .035)
    for i in range(1, ny): y = y0 + (y1 - y0) * i / ny; ext(col, P.intersection(box(x0, y - t * .4, x1, y + t * .4)), z - .03, z + .025)
def louvre(m, x0, x1, y0, y1, z=.012, t=.05, n=None):
    bx(m, x0, x1, y0, y1, 0, z); ext(m, box(x0, y0, x1, y1).difference(unary := box(x0 + t, y0 + t, x1 - t, (y0 + y1) / 2 - t / 2).union(box(x0 + t, (y0 + y1) / 2 + t / 2, x1 - t, y1 - t))), z, z + .04)
    for a, b in ((y0 + t, (y0 + y1) / 2 - t / 2), ((y0 + y1) / 2 + t / 2, y1 - t)):
        n = max(3, round((b - a) / .062)); s = (b - a) / n
        for i in range(n): y = a + i * s; g.add(m, [(x0 + t, y, z + .036), (x1 - t, y, z + .036), (x1 - t, y + s * .92, z + .004), (x0 + t, y + s * .92, z + .004)], [(0, 1, 2, 3)])
def sill(cx, w, y, m="trim", d=.12): bev(m, cx - w / 2 - .1, cx + w / 2 + .1, y - .09, y, -.02, d, .015)
def surround(P, t, m="trim", d=.05, base=True):
    q = grown(P, t); y0 = P.bounds[1]; q = q.intersection(box(-99, y0 if base else -99, 99, 99)).difference(P); ext(m, q, 0, d)
def plants(cx, w, y, z=.10, bloom=True):
    n = max(2, int(w / .3))
    for i in range(n):
        x = cx - w / 2 + (i + .5) * w / n; ext("pot", Polygon([(x - .07, y), (x + .07, y), (x + .10, y + .17), (x - .10, y + .17)]), z - .08, z)
        for _ in range(26): a, r = rng.random() * 6.28, rng.random() ** .5 * .15; u, v = x + r * math.cos(a), y + .24 + r * math.sin(a) * .9; s = rng.uniform(.02, .05); g.add("bloom" if bloom and rng.random() < .28 else "leaf", [(u - s, v, z + rng.uniform(-.04, .05)), (u, v - s, z), (u + s, v, z + rng.uniform(-.04, .05)), (u, v + s, z)], [(0, 1, 2, 3)])
def ac(x, y):
    bev("white", x, x + .82, y, y + .56, 0, .27, .03); cyl("dark", x + .30, y + .28, .22, .24, .272, 28)
    for r in (.21, .15, .09): ext("alu", shapely.Point(x + .30, y + .28).buffer(r).difference(shapely.Point(x + .30, y + .28).buffer(r - .012)), .27, .285)
    for i in range(5): bx("alu", x + .60, x + .76, y + .10 + i * .08, y + .13 + i * .08, .27, .28)
    bx("iron", x + .05, x + .09, y - .10, y, 0, .24); bx("iron", x + .72, x + .76, y - .10, y, 0, .24)
def pipe(x, y0, y1, r=.05, m="pipe"):
    n = 8; v = [(x + r * math.cos(t), y, r * .4 + r * math.sin(t)) for y in (y0, y1) for t in np.linspace(0, math.pi, n)]; g.add(m, v, [(i, i + n, i + n + 1, i + 1)[::-1] for i in range(n - 1)])
    for y in np.arange(y0 + .6, y1, 1.55): bx(m, x - r * 1.5, x + r * 1.5, y, y + .05, 0, r * 1.7)
def course(y, h=.16, d=.09, m="trim", steps=2):
    for i in range(steps): bx(m, 0, W, y + h * i / steps, y + h * (i + 1) / steps, 0, d * (i + 1) / steps)
def zell(x0, x1, y0, y1, z=.012, s=1.0, kind="zellige"): bx(f"{kind}@{s}", x0, x1, y0, y1, 0, z)
def finish(H, back=None):
    P = box(0, 0, W, H).difference(shapely.union_all(HOLES)) if HOLES else box(0, 0, W, H); flat("wall", P, 0); HOLES.clear()

# ------------------------------------------------------------------ upper storeys
def bays():
    for f in range(3):
        for b in range(3): yield b, f, (b + .5) * B, f * F
def resid():
    for f in range(3): course(f * F + F - .16, .12, .05, "wall2")
    for b, f, cx, y in bays():
        k = (b * 2 + f) % 5; w, h = (1.5, 1.35) if k != 3 else (1.1, 2.1); P = shape(cx, y + (.95 if k != 3 else .25), w, h); hole(P, .20); q = P.bounds
        frame(P, -.17, "white" if k % 2 else "alu", 2, 1, cur="curtain" if k != 2 else "curtain2"); surround(P, .09, "wall2", .03, k == 3)
        if k != 3: sill(cx, w, q[1], "trim")
        if k in (0, 1, 4):
            c = ("green", "brown", "blue", "green", "brown")[k]
            for s in (-1, 1): a = cx + s * (w / 2 + .09); louvre(c, min(a, a + s * w / 2.2), max(a, a + s * w / 2.2), q[1], q[3])
        if k == 2: d = .55; n = 11; [bx("white", q[0], q[2], q[3] - d + d * i / n + .005, q[3] - d + d * (i + 1) / n, -.13, -.11) for i in range(n)]
        if k in (3, 2): bars(shape(cx, q[1], w, h if k == 2 else .95), .05 if k == 3 else -.04, .13)
        if k == 4: plants(cx, 1.2, q[1], .11)
        if k == 2: ac(cx + .95 - .4, y + .15)
    finish(3 * F)
def deco():
    for x in (0, B, 2 * B, W): [bx("wall2", max(0, x - .22), min(W, x + .22), 0, 3 * F, 0, .07), bx("wall2", max(0, x - .14), min(W, x + .14), 0, 3 * F, .07, .10)]
    for f in range(3): course(f * F + F - .30, .26, .16, "trim", 3); [bx("trim", i * .2 + .04, i * .2 + .14, f * F + F - .38, f * F + F - .28, 0, .08) for i in range(48)]
    for b, f, cx, y in bays():
        P = shape(cx, y + .18, 1.25, 2.25, "seg" if f != 1 else "round"); hole(P, .24); frame(P, -.2, ("white", "green", "white")[f], 2, 4, .05, "curtain"); surround(P, .15, "trim", .06); surround(P, .07, "trim", .09); q = P.bounds
        ext("trim", Polygon([(cx - .13, q[3] - .05), (cx + .13, q[3] - .05), (cx + .17, q[3] + .24), (cx - .17, q[3] + .24)]), .05, .15)
        if (b + f) % 2: [louvre("green" if f != 1 else "brown", *sorted((cx + s * .72, cx + s * 1.28)), q[1], q[1] + 1.75) for s in (-1, 1)]
        bev("trim", cx - .86, cx + .86, y + .06, y + .18, 0, .28, .02); R = box(cx - .78, y + .18, cx + .78, y + 1.08); bars(R, .24, .10); bx("iron", cx - .80, cx + .80, y + 1.06, y + 1.11, .20, .28)
        for i in range(4): u = cx - .585 + i * .39; ext("iron", shapely.Point(u, y + .62).buffer(.13).difference(shapely.Point(u, y + .62).buffer(.112)), .235, .255)
    finish(3 * F)
def moor():
    for f in range(3): zell(0, W, f * F + F - .42, f * F + F - .14, .02, .56); course(f * F + F - .14, .12, .10); bx("trim", 0, W, f * F + F - .47, f * F + F - .42, 0, .05)
    for b, f, cx, y in bays():
        P = shape(cx, y + .42, 1.05, 1.85, "horse"); hole(P, .26, "smooth"); frame(P, -.21, ("brown", "green", "blue")[(b + f) % 3], 2, 3, .055, "curtain"); q = P.bounds; Q = box(cx - .95, y + .30, cx + .95, y + 2.52)
        ext("gebs@.9", Q.difference(P).difference(grown(P, .09)), 0, .035); surround(P, .09, "trim", .06); ext("trim", Q.difference(grown(Q, -.06)).difference(P), 0, .07); bev("stone", cx - 1.05, cx + 1.05, y + .22, y + .34, 0, .16)
        if (b + f) % 3 == 0: bars(P, .02, .13)
        if (b + f) % 3 == 1: [louvre("green", *sorted((cx + s * .97, cx + s * 1.45)), y + .42, y + 1.85) for s in (-1, 1)]; plants(cx, 1.4, y + .34, .15)
    finish(3 * F)
def riad():
    for f in range(3): course(f * F + F - .12, .10, .07, "wall2"); bx("iron", 0, W, f * F + F - .19, f * F + F - .12, 0, .03)
    for b, f, cx, y in bays():
        k = (b + 2 * f) % 4; kind = ("round", "rect", "horse", "round")[k]; w, h = ((.95, 1.6), (1.5, 1.35), (.95, 1.75), (.85, 1.35))[k]; y0 = y + .72; P = shape(cx, y0, w, h, kind); hole(P, .30); frame(P, -.25, ("white", "brown", "brown", "white")[k], 2, (3, 2, 3, 2)[k], .05, "curtain"); q = P.bounds
        surround(P, .14, "wall2", .035); sill(cx, w, y0, "smooth", .16)
        if k in (1, 3): [louvre("green" if k == 1 else "blue", *sorted((cx + s * (w / 2 + .04), cx + s * (w + .02))), q[1], q[1] + h) for s in (-1, 1)]
        if k == 0: plants(cx, .9, y0, .14)
        if k == 2: bars(P, -.02, .12)
        if k == 1: bx("wood", cx - .95, cx + .95, y0 + h + .04, y0 + h + .16, 0, .10)
        if k == 1:                                          # small tiled canopy on brackets
            for i in range(16): u = cx - 1.05 + i * 2.1 / 16; g.add("green", [(u + .01, y0 + h + .22, .30), (u + .12, y0 + h + .22, .30), (u + .12, y0 + h + .46, .02), (u + .01, y0 + h + .46, .02)], [(0, 1, 2, 3)])
            bx("wood", cx - 1.05, cx + 1.05, y0 + h + .16, y0 + h + .22, 0, .30)
    finish(3 * F)
def modern():
    for b, f, cx, y in bays():
        k = (b + f) % 3; P = shape(cx, y + (.85 if k else .12), 2.35, 1.5 if k else 2.25); hole(P, .28); frame(P, -.24, "dark", 3 if k else 2, 1, .05, "curtain" if k != 1 else None); surround(P, .12, "white", .07, not k); q = P.bounds
        if not k: ext("glassl", box(cx - 1.25, y + .14, cx + 1.25, y + 1.05), .08, .11); bx("alu", cx - 1.27, cx + 1.27, y + 1.05, y + 1.10, .06, .13); [bx("alu", cx + u - .02, cx + u + .02, y + .1, y + 1.05, .07, .13) for u in (-1.25, 0, 1.25)]
        if k == 1: ac(cx - .4, y + .12)
        if k == 2: [bx("wood", cx - 1.35, cx + 1.35, y + .10 + i * .11, y + .19 + i * .11, 0, .04) for i in range(6)]
    for f in range(3): bx("wall2", 0, W, f * F + F - .26, f * F + F, 0, .06); bx("dark", 0, W, f * F + F - .29, f * F + F - .26, 0, .02)
    finish(3 * F)
def medina():
    for b, f, cx, y in bays():
        k = (b * 2 + f * 3) % 5
        if k == 4: P = shape(cx, y + 1.6, .42, .55, "round"); hole(P, .28); bars(P, -.03, .10, rail=False); frame(P, -.25, "brown", 1, 1, .04); continue
        w, h, kind = ((.85, 1.35, "horse"), (1.05, 1.2, "rect"), (.7, 1.15, "point"), (.8, 1.3, "round"))[k]; y0 = y + 1.0; P = shape(cx + (.25 if k == 2 else 0), y0, w, h, kind); c = P.centroid.x; hole(P, .32); frame(P, -.28, ("brown", "blue", "brown", "green")[k], 2, 2, .05, "curtain2" if k == 1 else "curtain"); q = P.bounds
        surround(P, .10, "wall2", .025); sill(c, w, y0, "smooth", .10)
        if k in (0, 2): bars(P, .05, .11); [ext("iron", shapely.Point(c + u, y0 + h * .5).buffer(.10).difference(shapely.Point(c + u, y0 + h * .5).buffer(.084)), .04, .06) for u in (-.18, .18)]
        if k == 1: [louvre("blue", *sorted((c + s * (w / 2 + .03), c + s * (w + .0))), q[1], q[3]) for s in (-1, 1)]; plants(c, .9, y0, .10)
        if k == 3: bx("wood", c - .6, c + .6, q[3] + .10, q[3] + .22, 0, .07)
    for f in range(3): [cyl("wood", i * .8 + .4, f * F + F - .30, .055, 0, .14, 10) for i in range(12)]
    pipe(B - .08, 0, 3 * F, .045); finish(3 * F)
def glass():
    HOLES.append(box(0, 0, W, 3 * F)); 
    for i in range(12):
        for j in range(6): x, y = i * .8, j * 1.55; lo = j % 2 == 0; flat("glassl" if lo and (i + j) % 3 else "glass", box(x, y, x + .8, y + 1.55), -.04 + .004 * ((i * 7 + j * 3) % 3))
    for i in range(13): bx("alu", max(0, i * .8 - .03), min(W, i * .8 + .03), 0, 3 * F, -.04, .06)
    for j in range(7): bx("alu", 0, W, max(0, j * 1.55 - .025), min(3 * F, j * 1.55 + .025), -.04, .03)
    for f in range(3): bx("dark", 0, W, f * F + 2.95, f * F + F, -.04, .05)
    HOLES.clear()
def office():
    for f in range(3):
        y = f * F; P = box(0, y + .95, W, y + 2.45); HOLES.append(P); bx("conc", 0, W, y + .85, y + .95, -.3, .10); g.add("wall2", [(0, y + 2.45, -.3), (W, y + 2.45, -.3), (W, y + 2.45, 0), (0, y + 2.45, 0)], [(0, 1, 2, 3)]); bx("conc", 0, W, y + 2.45, y + 2.6, 0, .12)
        for i in range(8): x = i * 1.2; frame(box(x, y + .95, x + 1.2, y + 2.45), -.26, "dark", 1, 1, .035, "curtain" if (i * 5 + f) % 4 == 1 else None, "glassl" if (i + f) % 3 == 0 else "glass")
        if f == 1: ac(5.0, y + .2)
    for i in range(7): bx("conc", max(0, i * 1.6 - .10), min(W, i * 1.6 + .10), 0, 3 * F, -.26, .16)
    finish(3 * F)
def side():
    for b, f, cx, y in bays():
        k = (b * 3 + f) % 4
        if k == 0: P = shape(cx + .5, y + 1.55, .6, .6); hole(P, .16); frame(P, -.13, "white", 1, 1, .045, None, "glassl"); sill(cx + .5, .6, y + 1.55, "conc", .06)
        if k == 1: P = shape(cx - .3, y + 1.05, 1.0, 1.15); hole(P, .16); frame(P, -.13, "brown", 2, 1, .05, "curtain"); sill(cx - .3, 1.0, y + 1.05, "conc", .08); bars(P, .03, .12)
        if k == 3 and f: ac(cx - .3, y + .9)
    pipe(B * 1.02, 0, 3 * F, .055); pipe(B * 2.5, 0, F * 2.2, .035, "rust"); [bx("wall2", 0, W, f * F + F - .22, f * F + F - .02, 0, .015) for f in range(3)]; bx("iron", 0, W, F * 1.5, F * 1.5 + .025, 0, .03); finish(3 * F)

# ------------------------------------------------------------------ street level
AR = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SHOPS = [("Boulangerie El Baraka", "مخبزة البركة", (150, 40, 32)), ("Café Ziri", "مقهى زيري", (34, 66, 52)), ("Pharmacie Al Amal", "صيدلية الأمل", (20, 110, 74)), ("Téléboutique Oriental", "هواتف الشرق", (24, 70, 140)), ("Épicerie Lazaret", "مواد غذائية", (182, 116, 30)), ("Coiffure Salon", "صالون الحلاقة", (60, 34, 66)),
  ("Tissus Andalous", "الأثواب الأندلسية", (120, 26, 60)), ("Snack Angad", "سناك أنكاد", (190, 62, 28)), ("Librairie El Massira", "مكتبة المسيرة", (30, 58, 104)), ("Bijouterie Oujda", "مجوهرات وجدة", (48, 40, 32)), ("Pâtisserie Karane", "حلويات كران", (168, 92, 40)), ("Quincaillerie", "عقاقير", (66, 72, 78)),
  ("Épices du Souk", "عطارة السوق", (156, 72, 28)), ("Babouches & Cuir", "بلغة وجلد", (104, 62, 34)), ("Chaussures Sport", "أحذية رياضية", (26, 34, 48))]
def sign(fr, ar, c):
    fn = f"{OUT}/sign_{abs(hash((fr, c))) % 10 ** 9}.png"; im = Image.new("RGB", (1200, 280), c); d = ImageDraw.Draw(im); L = tuple(min(255, int(v * 1.25 + 16)) for v in c); d.rectangle([14, 14, 1185, 265], outline=(226, 196, 130), width=5)
    for x0, x1, t, z in ((610, 1160, ar, 118), (40, 590, fr, 92)):
        while ImageFont.truetype(AR, z).getlength(t) > x1 - x0: z -= 3
        d.text(((x0 + x1) / 2, 140), t, font=ImageFont.truetype(AR, z), fill=(250, 240, 214), anchor="mm")
    im.save(fn); return fn
def stock(x0, x1, y0, y1, z, kind):
    """goods on shelves"""
    pal = [((206, 62, 44), (232, 176, 58), (236, 228, 208), (74, 128, 170), (92, 146, 84), (150, 92, 52)), ((222, 204, 172), (176, 122, 74), (128, 82, 48), (236, 226, 206)), ((228, 232, 230), (92, 166, 130), (70, 130, 176), (240, 200, 90)), ((196, 58, 70), (232, 146, 48), (120, 52, 104), (44, 110, 120), (232, 206, 120), (30, 60, 108))][kind % 4]
    n = max(2, round((y1 - y0) / .48))
    for j in range(n):
        y = y0 + (y1 - y0) * j / n; bx("wood", x0, x1, y - .025, y, z - .28, z + .02); x = x0 + .03
        while x < x1 - .08:
            w = rng.uniform(.07, .22); h = rng.uniform(.14, .38); c = rng.choice(pal); bev(f"#{c[0]},{c[1]},{c[2]}", x, min(x + w, x1), y, y + h, z - .25, z - rng.uniform(.02, .12), .012); x += w + .012
def lantern(x, y, z=.12):
    bx("brass", x - .02, x + .02, y + .36, y + .5, 0, z + .02); ext("brass", Polygon([(x - .05, y + .36), (x + .05, y + .36), (x + .12, y + .26), (x - .12, y + .26)]), z - .1, z + .08); ext("light", box(x - .10, y, x + .10, y + .26), z - .08, z + .07); [bx("brass", x + u - .008, x + u + .008, y, y + .26, z + .06, z + .09) for u in (-.1, -.05, 0, .05, .1)]; bx("brass", x - .12, x + .12, y - .04, y, z - .1, z + .09)
def shop(k):
    H = 4.0
    for c in range(3):
        fr, ar, col = SHOPS[(k * 3 + c) % 15]; cx = (c + .5) * B; v = (k + c) % 5; top = 2.72; P = shape(cx, .0, 2.72, top, "rect" if v != 3 else "seg"); q = P.bounds; HOLES.append(P); sides("stone" if v == 3 else "wall2", P, -.75, 0)
        bev(f"#{col[0]},{col[1]},{col[2]}", cx - 1.46, cx + 1.46, 2.86, 3.52, 0, .14, .03); g.add("sign:" + sign(fr, ar, col), [(cx - 1.40, 2.90, .143), (cx + 1.40, 2.90, .143), (cx + 1.40, 3.48, .143), (cx - 1.40, 3.48, .143)], [(0, 1, 2, 3)]); [bx("iron", cx + u - .015, cx + u + .015, 3.50, 3.62, 0, .30) or bx("light", cx + u - .07, cx + u + .07, 3.50, 3.56, .22, .30) for u in (-.9, 0, .9)]
        if v == 3: surround(P, .20, "stone", .07)
        if v == 1:                                          # rolled-down shutter
            n = 26; [g.add("steel", [(cx - 1.36, top * i / n, -.10), (cx + 1.36, top * i / n, -.10), (cx + 1.36, top * (i + .8) / n, -.075), (cx - 1.36, top * (i + .8) / n, -.075)], [(0, 1, 2, 3)]) for i in range(n)]; flat("dark", P, -.12); bx("iron", cx - .2, cx + .2, .10, .16, -.1, -.03); continue
        flat("floor", box(q[0], 0, q[2], top), -.78); g.add("floor", [(q[0], .02, -.78), (q[2], .02, -.78), (q[2], .02, 0), (q[0], .02, 0)], [(0, 1, 2, 3)]); bx("light", cx - 1.1, cx + 1.1, top - .16, top - .10, -.6, -.45)
        stock(q[0] + .05, q[2] - .05, .75, 2.45, -.48, k + c); [bx("steel", cx - 1.36, cx + 1.36, top - .06 * (i + 1), top - .06 * i - .008, -.12, -.09) for i in range(4)]
        if v in (0, 2):                                     # glazed front with a door
            fc = "alu" if v == 0 else "wood"; d = cx + .42 * (1 if c % 2 else -1); [bx(fc, x - .03, x + .03, .0, top - .24, -.10, -.02) for x in (q[0] + .03, q[2] - .03, d - .42, d + .42)]; bx(fc, q[0], q[2], top - .30, top - .24, -.10, -.02); bx(fc, d - .42, d + .42, 0, .22, -.09, -.03); bx("brass", d + .30, d + .33, .9, 1.35, -.02, .03)
            for a, b in ((q[0], d - .42), (d + .42, q[2])): b - a > .2 and [bx("stone" if v == 2 else fc, a, b, 0, .52, -.12, -.01), bx(fc, a, b, .52, .57, -.13, .01)]
        else:                                               # open stall, goods spill out to the front
            bev("wood", q[0] + .05, q[0] + 1.55, .0, .82, -.35, -.02, .02); x = q[0] + .10
            while x < q[0] + 1.45:
                c3 = rng.choice([(214, 70, 38), (236, 168, 44), (98, 142, 52), (200, 40, 48), (178, 108, 54)]); bx("wood", x, x + .32, .82, .92, -.32, -.03); [cyl(f"#{c3[0]},{c3[1]},{c3[2]}", x + .05 + rng.random() * .22, .93 + rng.random() * .10, .045, -.3, -.05 - rng.random() * .1, 10) for _ in range(16)]; x += .35
    for x in (0, B, 2 * B): bev("stone" if k % 2 else "wall2", x - .17, x + .17, 0, 2.8, 0, .06, .015)
    course(3.72, .26, .16, "trim", 3); finish(H)
def leafdoor(P, m, z=-.18, stud=False):
    x0, y0, x1, y1 = P.bounds; flat(m, P, z); cx = (x0 + x1) / 2; ext("black", P.intersection(box(cx - .008, y0, cx + .008, y1)), z, z + .003); w = (x1 - x0) / 2
    for s in (0, 1):
        a = x0 + s * w
        if stud: [cyl("brass", a + .09 + i * (w - .18) / 3, yy, .022, z, z + .025, 8) for i in range(4) for yy in np.arange(y0 + .15, y1 - .1, .24) if P.contains(shapely.Point(a + .09 + i * (w - .18) / 3, yy))]
        else:
            n = 3; hh = (y1 - y0 - .1) / n
            for i in range(n): r = box(a + .08, y0 + .08 + i * hh, a + w - .08, y0 + (i + 1) * hh).intersection(P); r.is_empty or [ext(m, r.difference(r.buffer(-.045)), z, z + .025), ext(m, r.buffer(-.09), z, z + .018)]
    cyl("brass", cx - .09, y0 + 1.1, .035, z, z + .06, 12); cyl("brass", cx + .09, y0 + 1.1, .035, z, z + .06, 12)
def doors():
    ext("smooth", box(0, 0, W, .62), 0, .045); bx("trim", 0, W, .62, .68, 0, .06)
    P = shape(1.6, .12, 1.15, 2.55, "seg"); hole(P, .30, "smooth"); leafdoor(P.intersection(box(0, 0, 99, 2.2)), "door"); frame(P.intersection(box(0, 2.2, 99, 9)), -.18, "wood", 3, 1, .04, None, "glassl"); surround(P, .18, "stone", .07); bx("smooth", .85, 2.35, 0, .12, -.3, .28); lantern(2.62, 1.95)
    P = shape(4.8, 0, 2.55, 2.55); hole(P, .16); n = 20; [g.add("blue" if False else "steel", [(3.53, 2.55 * i / n, -.13), (6.07, 2.55 * i / n, -.13), (6.07, 2.55 * (i + .82) / n, -.10), (3.53, 2.55 * (i + .82) / n, -.10)], [(0, 1, 2, 3)]) for i in range(n)]; flat("dark", P, -.15); surround(P, .12, "wall2", .04)
    P = shape(8.0, 1.05, 1.4, 1.35); hole(P, .22); frame(P, -.19, "white", 2, 1, .055, "curtain"); bars(P, .05, .11); sill(8.0, 1.4, 1.05, "trim"); surround(P, .10, "wall2", .03, False); [louvre("green", *sorted((8 + s * .72, 8 + s * 1.38)), 1.05, 2.4) for s in (-1, 1)]
    bev("white", 6.42, 6.72, 1.2, 1.7, 0, .10, .02); pipe(6.55, 1.7, 4, .015); pipe(3.15, 0, 4, .05); course(3.74, .24, .15, "trim", 3); finish(4)
def medinaG():
    zell(0, W, 0, 1.15, .02, 1.0); bx("trim", 0, W, 1.15, 1.23, 0, .05)
    P = shape(1.6, 0, 1.45, 2.75, "horse"); hole(P, .42, "stone"); leafdoor(P, "door", -.34, True); q = grown(P, .30); ext("stone", box(.55, 0, 2.65, 3.2).difference(P), 0, .08); surround(P, .10, "smooth", .12); lantern(2.92, 1.9)
    P = shape(4.8, 0, 2.1, 2.9, "point"); HOLES.append(P); sides("stone", P, -.75, 0); flat("curtain", P, -.78); [bx("wood", 3.8, 5.8, y, y + .05, -.75, -.42) for y in (.5, 1.0, 1.5)]; stock(3.85, 5.75, .55, 2.0, -.45, 3); lantern(4.8, 2.15, -.3); surround(P, .26, "stone", .06); surround(P, .06, "smooth", .09)
    P = shape(8.0, 1.35, .75, 1.35, "horse"); hole(P, .34); frame(P, -.3, "brown", 2, 2, .05, "curtain"); bars(P, .04, .10); surround(P, .12, "smooth", .05); lantern(7.0, 1.95)
    [cyl("wood", i * .6 + .3, 3.62, .06, 0, .22, 10) for i in range(16)]; bx("wood", 0, W, 3.70, 3.80, 0, .10); finish(4)
def arcade():
    for c in range(3):
        cx = (c + .5) * B; P = shape(cx, 0, 2.3, 3.15, "horse"); HOLES.append(P); sides("smooth", P, -.8, 0); fr = (cx - 1.05, cx + 1.05); flat("curtain", P, -.8)
        frame(box(fr[0], .0, fr[1], 2.2).intersection(P), -.74, "wood", 3, 2, .05, None, "glassl"); surround(P, .12, "trim", .05); surround(P, .24, "wall2", .03); ext("gebs@.8", box(cx - 1.42, 2.05, cx + 1.42, 3.45).difference(grown(P, .26)), 0, .02); lantern(cx, 2.35, -.4)
    for x in (0, B, 2 * B): bev("stone", x - .24, x + .24, 0, .7, 0, .10, .02); bx("smooth", x - .16, x + .16, .7, 1.95, 0, .07); bev("trim", x - .25, x + .25, 1.95, 2.15, 0, .13, .02)
    zell(0, W, 3.48, 3.72, .02, .48); course(3.74, .24, .15, "trim", 3); finish(4)
def railing():                                              # 3 m wide pattern x 1 m, repeated 3.2 times
    for i in range(33): x = i * W / 32; bx("iron", max(0, x - .012), min(W, x + .012), .05, .95, -.01, .012)
    for i in range(16): cx = (i + .5) * W / 16; [ext("iron", shapely.Point(cx, y).buffer(r).difference(shapely.Point(cx, y).buffer(r - .02)), -.01, .02) for y, r in ((.36, .14), (.66, .11))]
    bx("iron", 0, W, .93, 1.0, -.03, .04); bx("iron", 0, W, .82, .845, -.012, .016); bx("iron", 0, W, .05, .09, -.02, .03)
def clock():
    zell(0, W, 0, W, .01, 2.4); cyl("trim", 4.8, 4.8, 4.0, 0, .2, 64); cyl("white", 4.8, 4.8, 3.6, 0, .22, 64); ext("brass", shapely.Point(4.8, 4.8).buffer(3.7, 32).difference(shapely.Point(4.8, 4.8).buffer(3.5, 32)), .2, .27)
    for i in range(60): t = i * math.pi / 30; L = .7 if i % 5 == 0 else .25; ext("black", affinity.rotate(box(4.8 - (.10 if i % 5 == 0 else .03), 8.2 - L, 4.8 + (.10 if i % 5 == 0 else .03), 8.2), -math.degrees(t), origin=(4.8, 4.8)), .2, .24)
    for L, w, a in ((2.1, .16, -305), (3.0, .10, -60)): ext("black", affinity.rotate(Polygon([(4.8 - w, 4.4), (4.8 + w, 4.4), (4.8 + w * .4, 4.8 + L), (4.8 - w * .4, 4.8 + L)]), a, origin=(4.8, 4.8)), .22, .27)
def seats():                                                # 18 moulded shells
    for i in range(18):
        cx = (i + .5) * W / 18; ext("seat", Polygon([(cx - .215, .34), (cx + .215, .34), (cx + .225, .66), (cx + .17, .77), (cx - .17, .77), (cx - .225, .66)]), -.04, .0); bev("seat", cx - .22, cx + .22, .26, .36, -.02, .22, .04); ext("dark", box(cx - .05, .58, cx + .05, .61), 0, .002); bx("alu", cx - .03, cx + .03, 0, .28, -.03, .02)
    bx("alu", 0, W, .22, .26, -.03, .03)
SHEETS = {**{n: (globals()[n], 9.3) for n in UPPER}, **{f"shop{c}": ((lambda k: lambda: shop(k))(i), 4.0) for i, c in enumerate("ABCDE")}, "doors": (doors, 4.0), "medinaG": (medinaG, 4.0), "arcade": (arcade, 4.0), **{n: (globals()[n], h) for n, h in EXTRA.items()}}

# ------------------------------------------------------------------ bake
lin = lambda c: tuple(((v / 255 + .055) / 1.055) ** 2.4 if v / 255 > .04045 else v / 255 / 12.92 for v in c) + (1,)
def image(key):
    """scan brightness normalised to a mean of one"""
    fn = f"{OUT}/scan_{key}.png"
    if not os.path.exists(fn):
        if key in ("zellige", "gebs"): i = {"zellige": 14, "gebs": 15}[key]; im = Image.open(f"{WORK}/mat/material_color.webp").convert("RGB"); im.crop((i % 5 * 1024, i // 5 * 1024, i % 5 * 1024 + 1024, i // 5 * 1024 + 1024)).save(fn + ".tmp.png")
        else: a = np.asarray(Image.open(f"{PICS}/{key}.webp").convert("RGB")).astype("f4"); a = a[:a.shape[0], :a.shape[0]]; a = 1 + (a / np.maximum(a.mean((0, 1)), 8) - 1) * .8; Image.fromarray(np.clip(a * 128, 0, 255).astype("u1")).save(fn + ".tmp.png")
        os.replace(fn + ".tmp.png", fn)
    return bpy.data.images.load(fn, check_existing=True)
def material(name, mode):
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; N.clear(); out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0]); geo = N.new("ShaderNodeNewGeometry"); fl = ""; col = (200, 200, 200); scan = None; size = 1
    if name[0] == "#": col = tuple(int(v) for v in name[1:].split(",")); fl = "s"
    elif name.startswith("sign:"): fl = "s"
    elif "@" in name: scan, size = name.split("@")[0], float(name.split("@")[1]); col = (255, 255, 255)
    else: col, scan, size, fl = M[name]
    if mode == "mask":
        sx = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Position"], sx.inputs[0]); mr = N.new("ShaderNodeMapRange"); mr.inputs[1].default_value, mr.inputs[2].default_value = ZLO, ZHI; L.new(sx.outputs[2], mr.inputs[0]); cc = N.new("ShaderNodeCombineColor"); cc.inputs[0].default_value = float("t" in fl); cc.inputs[1].default_value = 1.0 if "g" in fl else .5 if "s" in fl else 0
        L.new(mr.outputs[0], cc.inputs[2]); L.new(cc.outputs[0], em.inputs[0]); return m
    if mode == "normal":
        a = N.new("ShaderNodeVectorMath"); a.operation = "MULTIPLY_ADD"; a.inputs[1].default_value = a.inputs[2].default_value = (.5, .5, .5); L.new(geo.outputs["Normal"], a.inputs[0]); L.new(a.outputs[0], em.inputs[0]); return m
    ao = N.new("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = .55; ao.samples = 8; pw = N.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = .5 if "g" in fl else 1.15; L.new(ao.outputs["AO"], pw.inputs[0]); mul = N.new("ShaderNodeVectorMath"); mul.operation = "SCALE"; L.new(pw.outputs[0], mul.inputs["Scale"]); L.new(mul.outputs[0], em.inputs[0]); src = None
    if name.startswith("sign:"):
        t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(name[5:], check_existing=True); uv = N.new("ShaderNodeUVMap"); L.new(uv.outputs[0], t.inputs[0]); src = t.outputs[0]
    elif scan:
        sx = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Position"], sx.inputs[0]); cb = N.new("ShaderNodeCombineXYZ"); swap = name in ("green", "blue", "brown", "wood", "door"); dv = [N.new("ShaderNodeMath") for _ in range(2)]
        for i, d in enumerate(dv): d.operation = "DIVIDE"; d.inputs[1].default_value = size; L.new(sx.outputs[(1 - i) if swap else i], d.inputs[0]); L.new(d.outputs[0], cb.inputs[i])
        t = N.new("ShaderNodeTexImage"); t.image = image(scan); L.new(cb.outputs[0], t.inputs[0]); k = N.new("ShaderNodeVectorMath"); k.operation = "MULTIPLY"; L.new(t.outputs[0], k.inputs[0]); f = 1 if "@" in name else 4.0; k.inputs[1].default_value = tuple(v * f for v in lin(col)[:3]); src = k.outputs[0]
        if f != 1: t.image.colorspace_settings.name = "sRGB"
    if src: L.new(src, mul.inputs[0])
    else: mul.inputs[0].default_value = lin(col)[:3]
    return m
def bake(name):
    global g
    g = G(); HOLES.clear(); rng.seed(name); fn, H = SHEETS[name]; fn(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; me = bpy.data.meshes.new(name); V, Q, I = [], [], []; names = list(g.m)
    for i, n in enumerate(names): v, f = g.m[n]; k = len(V); V += v; Q += [tuple(a + k for a in q) for q in f]; I += [i] * len(f)
    me.from_pydata(V, [], Q); uv = me.uv_layers.new(name="UVMap")
    for p, i in zip(me.polygons, I):
        p.material_index = i
        if names[i].startswith("sign:"): 
            for l, c in zip(p.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[l].uv = c
    for n in names: me.materials.append(None)
    for dx in (-W, 0, W):
        for dy in ((-H, 0, H) if name in UPPER else (0,)): o = bpy.data.objects.new("o", me); o.location = (dx, dy, 0); sc.collection.objects.link(o)
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.sensor_fit = "HORIZONTAL"; cam.ortho_scale = W; c = bpy.data.objects.new("c", cam); c.location = (W / 2, H / 2, 5); sc.collection.objects.link(c); sc.camera = c; r = sc.render; r.engine = "CYCLES"; r.resolution_x = r.resolution_y = RES; ax = W / H
    r.pixel_aspect_x, r.pixel_aspect_y = (ax, 1) if ax >= 1 else (1, 1 / ax); cy = sc.cycles; cy.device = "CPU"; cy.use_denoising = False; cy.max_bounces = 0; cy.pixel_filter_type = "BLACKMAN_HARRIS"; cy.filter_width = 1.2; r.film_transparent = False; sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1); r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA" if name in EXTRA else "RGB"; r.film_transparent = name in EXTRA
    for mode, spp in (("color", 24), ("normal", 6), ("mask", 6)):
        for i, n in enumerate(names): me.materials[i] = material(n, mode)
        sc.view_settings.view_transform = "Standard" if mode == "color" else "Raw"; sc.view_settings.look = "None"; cy.samples = spp; r.filepath = f"{OUT}/{name}_{mode}.png"; bpy.ops.render.render(write_still=True)
    print("baked", name, len(Q))
if __name__ == "__main__":
    for n in sys.argv[4:] or SHEETS: bake(n)
