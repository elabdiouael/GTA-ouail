"""Models every Oujda facade sheet in 3D and bakes it (Cycles) -> <out>/<sheet>_{color,normal,mask}.png

  python facade_models.py <work dir> <realistic pictures dir> <out dir> [sheet ...]
Upper-floor sheets are 3 bays x 3 storeys (9.6 x 9.3 m), street-level sheets 3 units x 1 storey (9.6 x 4 m).
color = albedo x ambient occlusion ; normal = tangent normal ; mask = R tintable wall, G glass 1 / lit sign .5, B depth
"""
import sys, math, os, random, pickle, zlib
import bpy, numpy as np, shapely
from shapely.geometry import Polygon, box
from shapely import affinity
from PIL import Image, ImageDraw, ImageFont, ImageFilter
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
def sign(fr, ar, c, ink=(250, 240, 214), style="board", w=1200, h=280):
    """board: framed; letters: on a plain ground; neon: glowing; stack: Arabic above French"""
    fn = f"{OUT}/sign_{zlib.crc32(repr((fr, c, ink, style, w, h)).encode())}.png"; im = Image.new("RGB", (w, h), c); d = ImageDraw.Draw(im)
    if style == "board": d.rectangle([14, 14, w - 15, h - 15], outline=(226, 196, 130), width=5)
    R = [(w * .51, w * .965, ar, h * .42, h * .5), (w * .035, w * .49, fr, h * .33, h * .5)] if style != "stack" else [(w * .05, w * .95, ar, h * .46, h * .30), (w * .05, w * .95, fr, h * .32, h * .74)]
    for pas in range(2 if style in ("neon", "letters") else 1):
        for x0, x1, t, z, y in R:
            z = int(z)
            while ImageFont.truetype(AR, z).getlength(t) > x1 - x0: z -= 3
            q = ((x0 + x1) / 2, y); f = ImageFont.truetype(AR, z)
            if style == "neon" and pas == 0: d.text(q, t, font=f, fill=tuple(int(v * .6 + u * .4) for v, u in zip(c, ink)), anchor="mm", stroke_width=12)
            elif style == "letters" and pas == 0: d.text((q[0] + 5, q[1] + 6), t, font=f, fill=tuple(int(v * .55) for v in c), anchor="mm")
            else: d.text(q, t, font=f, fill=ink, anchor="mm")
        if style == "neon" and pas == 0: im = im.filter(ImageFilter.GaussianBlur(9)); d = ImageDraw.Draw(im)
    im.save(fn); return fn
C3 = lambda c, k=1.0: "#%d,%d,%d" % tuple(int(max(0, min(255, v * k))) for v in c)
def shelf(x0, x1, y, z, m="wood", d=.28): bx(m, x0, x1, y - .03, y, z - d, z + .02)
def rows(x0, x1, y0, y1, n, z, m="wood"):
    for j in range(n): y = y0 + (y1 - y0) * j / n; shelf(x0, x1, y, z, m); yield j, y, (y1 - y0) / n
def pottery(x0, x1, y0, y1, z):
    c = [(190, 92, 48), (30, 82, 150), (232, 224, 204), (40, 124, 92), (226, 166, 50)]
    for j, y, h in rows(x0, x1, y0, y1, 3, z):
        x = x0 + .16
        while x < x1 - .1:
            k = rng.choice(c)
            if j == 1: q = shapely.Point(x, y + .17); [ext(C3(col), q.buffer(r), z - .22 + i * .01, z - .20 + i * .01) for i, (r, col) in enumerate(((.16, k), (.125, c[2]), (.10, k), (.055, c[4])))]; x += .34
            else: ext(C3(k), Polygon([(x - .13, y + .05), (x + .13, y + .05), (x + .10, y), (x - .10, y)]), z - .25, z - .04); ext(C3(k, 1.1), Polygon([(x - .12, y + .06), (x + .12, y + .06), (x + .06, y + .16), (x + .02, y + .29), (x - .02, y + .29), (x - .06, y + .16)]), z - .22, z - .07); cyl(C3(k), x, y + .31, .026, z - .16, z - .11, 10); x += .31
def crates(x0, x1):
    """fruit in boxes, tipped towards the street"""
    for j, (y, z) in enumerate(((.30, -.05), (.66, -.22))):
        bx("wood", x0, x1, 0, y, z - .3, z - .05); x = x0 + .02
        while x < x1 - .3: c = rng.choice([(216, 62, 30), (240, 160, 30), (110, 156, 48), (186, 30, 40), (232, 206, 60), (90, 50, 90)]); [bx("#196,156,100", x, x + .34, y + .05 * q, y + .05 * q + .042, z - .05, z - .02) for q in (0, 1, 2)]; [cyl(C3(c, rng.uniform(.82, 1.12)), x + .05 + i * .06, y + .14 + r * .05, .034, z - .3, z - .06 - r * .03, 10) for r in range(3) for i in range(5)]; x += .37
def sacks(x0, x1):
    c = [(206, 84, 24), (232, 176, 36), (150, 36, 24), (120, 80, 40), (100, 120, 46), (238, 216, 164)]; n = int((x1 - x0) / .36)
    for i in range(n): x = x0 + .18 + i * .36; bev("#196,172,128", x - .165, x + .165, 0, .46, -.4, -.03, .06); ext("#170,146,104", box(x - .175, .43, x + .175, .50), -.4, -.02); k = c[(i * 5 + 2) % 6]; [ext(C3(k, .86 + .07 * q), Polygon([(x - .16 + q * .02, .48), (x + .16 - q * .02, .48), (x + .012, .74 - q * .02), (x - .012, .74 - q * .02)]), -.3, -.16 + q * .03) for q in range(4)]
def lantern(x, y, z=.12):
    bx("brass", x - .02, x + .02, y + .36, y + .5, 0, z + .02); ext("brass", Polygon([(x - .05, y + .36), (x + .05, y + .36), (x + .12, y + .26), (x - .12, y + .26)]), z - .1, z + .08); ext("light", box(x - .10, y, x + .10, y + .26), z - .08, z + .07); [bx("brass", x + u - .008, x + u + .008, y, y + .26, z + .06, z + .09) for u in (-.1, -.05, 0, .05, .1)]; bx("brass", x - .12, x + .12, y - .04, y, z - .1, z + .09)
# ------------------------------------------------ fifteen shop fronts; behind each opening stands the room of the same number (rooms.py)
ROOMS = ["bakery", "cafe", "pharmacy", "phones", "grocery", "barber", "fabrics", "snack", "library", "jeweller", "pastry", "hardware", "spices", "slippers", "shoes"]
PANES, GAPS = [], {}                                          # glass for kit.py, and where one can walk in
c3 = lambda *c: "#%d,%d,%d" % c
def board(i, x0, x1, y0, y1, z=.14, c=None, ink=(250, 240, 214), style="board", frame=None, t=.03):
    fr, ar, col = SHOPS[i]; c = c or col; bev(frame or c3(*c), x0, x1, y0, y1, 0, z, t); w = 1200; e = t + .01; g.add("sign:" + sign(fr, ar, c, ink, style, w, int(w * (y1 - y0 - 2 * e) / (x1 - x0 - 2 * e))), [(x0 + e, y0 + e, z + .003), (x1 - e, y0 + e, z + .003), (x1 - e, y1 - e, z + .003), (x0 + e, y1 - e, z + .003)], [(0, 1, 2, 3)])
def opening(P, m="wall2", d=.12): HOLES.append(P); sides(m, P, -d, 0); q = P.bounds; bx("conc", q[0], q[2], 0, .165, -.14, -.008)
def pane(x0, x1, y0, y1, z=-.06, fm="alu", t=.045, nx=1, ny=1):
    """shop window: frame, and clear glass that only the near model shows"""
    for k_ in range(nx + 1): x = x0 + (x1 - x0) * k_ / nx; bx(fm, max(x0, x - t / 2), min(x1, x + t / 2), y0, y1, z - .03, z + .03)
    for k_ in range(ny + 1): y = y0 + (y1 - y0) * k_ / ny; bx(fm, x0, x1, max(y0, y - t / 2), min(y1, y + t / 2), z - .03, z + .03)
    PANES.append((x0, x1, y0, y1, z))
def base(x0, x1, h, m, z=.0, top="trim"): bx(m, x0, x1, 0, h, -.14, z + .02); bx(top, x0, x1, h, h + .04, -.16, z + .06)
def doorframe(a, b, h, m="alu", t=.05, leaf=None):
    """the door itself stands open, folded inwards"""
    [bx(m, x - t / 2, x + t / 2, 0, h, -.10, .0) for x in (a, b)]; bx(m, a, b, h - .05, h, -.10, 0)
    if leaf: bx(leaf, a + .03, a + .07, .02, h - .06, -.95, -.10) or bx("brass", a + .07, a + .10, .95, 1.2, -.90, -.86)
def lampwall(x, y): bx("iron", x - .012, x + .012, y + .1, y + .14, 0, .2); cyl("iron", x, y + .02, .09, .1, .2, 10); bx("light", x - .05, x + .05, y - .02, y + .02, .1, .2)
def spot(x, y, z=.3): bx("iron", x - .012, x + .012, y, y + .03, 0, z); bx("iron", x - .06, x + .06, y - .04, y + .03, z - .08, z); bx("light", x - .05, x + .05, y - .05, y - .04, z - .07, z - .01)
def tiles(x0, x1, y0, y1, c, s=.16, z=.02):
    nx, ny = max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s)); bx("wall2", x0, x1, y0, y1, 0, z - .008)
    for i in range(nx):
        for j in range(ny): a, b = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny; flat(C3(rng.choice(c) if isinstance(c, list) else c, rng.uniform(.9, 1.06)), box(a + .004, b + .004, a + (x1 - x0) / nx - .004, b + (y1 - y0) / ny - .004), z)
def f_bakery(i, x):
    P = box(x + .28, 0, x + 2.92, 2.62); opening(P, "wood"); [tiles(x + a, x + b, 0, 2.75, (236, 222, 188)) for a, b in ((.02, .26), (2.94, 3.18))]; bev("wood", x + .0, x + 3.2, 2.72, 3.5, 0, .10, .03); board(i, x + .2, x + 3.0, 2.82, 3.4, .12, (110, 66, 36), (250, 214, 130), "letters"); base(x + .28, x + 1.66, .9, "brown", top="wood"); [bx("wood", x + .34 + q * .44, x + .72 + q * .44, .12, .8, .02, .035) for q in range(3)]; pane(x + .3, x + 1.66, .94, 2.6, fm="wood", nx=2); doorframe(x + 1.7, x + 2.9, 2.6, "wood"); [spot(x + u, 3.56) for u in (.7, 1.6, 2.5)]; GAPS[i] = (1.74, 2.88)
def f_cafe(i, x):
    G = c3(30, 62, 48); P = box(x + .22, 0, x + 2.98, 2.66); opening(P, "green"); bx(G, x + .0, x + .22, 0, 2.66, 0, .074); bx(G, x + 2.98, x + 3.2, 0, 2.66, 0, .074); bx(G, x, x + 3.2, 2.66, 3.6, 0, .07); board(i, x + .25, x + 2.95, 2.8, 3.42, .1, (26, 54, 42), (238, 200, 110), "letters"); course(3.58, .12, .2, G, 2)
    for a, b in ((.22, 1.02), (2.18, 2.98)): base(x + a, x + b, .62, G, top=G); bx(c3(44, 86, 66), x + a + .08, x + b - .08, .1, .52, .02, .035); pane(x + a, x + b, .66, 2.64, fm=G, nx=1, ny=3)
    doorframe(x + 1.05, x + 2.15, 2.64, G); [lantern(x + u, 1.95, .16) for u in (.11, 3.09)]; GAPS[i] = (1.08, 2.12)
def f_pharmacy(i, x):
    P = box(x + .16, 0, x + 3.04, 2.7); opening(P, "white"); bx("white", x, x + .16, 0, 2.7, 0, .078); bx("white", x + 3.04, x + 3.2, 0, 2.7, 0, .078); bx("white", x, x + 3.2, 2.7, 3.7, 0, .08); bx(c3(16, 130, 74), x, x + 3.2, 2.7, 2.84, .08, .10); board(i, x + .2, x + 2.5, 2.94, 3.56, .095, (236, 240, 238), (14, 120, 68), "letters"); cx, cy = x + 2.82, 3.24; [bx("#40,220,120", cx - a, cx + a, cy - b, cy + b, .08, .16 + u_) for a, b, u_ in ((.24, .085, 0), (.085, .24, .004))]; [bx(c3(14, 110, 62), cx - a, cx + a, cy - b, cy + b, .07, .13 + u_) for a, b, u_ in ((.28, .125, 0), (.125, .28, .004))]
    pane(x + .18, x + 1.58, .12, 2.68, nx=1); bx("alu", x + .18, x + 1.6, 0, .12, -.1, 0); doorframe(x + 1.62, x + 2.78, 2.68); pane(x + 2.8, x + 3.02, .12, 2.68); GAPS[i] = (1.66, 2.74)
def f_phones(i, x):
    P = box(x + .14, 0, x + 3.06, 2.5); opening(P, "alu"); bx(c3(24, 60, 130), x, x + .14, 0, 2.52, 0, .06); bx(c3(24, 60, 130), x + 3.06, x + 3.2, 0, 2.52, 0, .06); board(i, x + .02, x + 3.18, 2.52, 3.68, .26, (20, 76, 170), (255, 255, 255), "stack", t=.02); bx("light", x + .05, x + 3.15, 2.50, 2.53, .06, .24); doorframe(x + .36, x + 1.5, 2.48); pane(x + 1.54, x + 3.04, .5, 2.48, nx=2); base(x + 1.54, x + 3.04, .46, c3(24, 60, 130), top="alu")
    [bx(c3(*c), x + a, x + a + .36, 1.0, 1.62, -.055, -.05) or bx("#250,250,250", x + a + .05, x + a + .31, 1.3, 1.5, -.05, -.046) for a, c in ((1.62, (230, 60, 50)), (2.62, (250, 190, 40)))]; GAPS[i] = (.4, 1.46)
def f_grocery(i, x):
    P = box(x + .2, 0, x + 3.0, 2.7); opening(P, "wall2"); bx("steel", x + .16, x + 3.04, 2.46, 2.72, -.1, .064); board(i, x + .08, x + 3.12, 2.86, 3.6, .08, (246, 190, 34), (190, 24, 28), "letters"); [bx("light", x + .1 + q * 2.96, x + .14 + q * 2.96, 2.9, 3.56, .08, .1) for q in (0, 1)]
    crates(x + .24, x + .98); crates(x + 2.22, x + 2.98); [bx(c3(*c), x + u, x + u + .14, 1.0, 1.9, 0, .02) for u, c in ((.03, (200, 30, 36)), (3.03, (30, 90, 180)))]; GAPS[i] = (1.02, 2.18)
def f_barber(i, x):
    K_ = c3(34, 30, 30); P = box(x + .5, 0, x + 2.8, 2.5); opening(P, K_); [bx(K_, x + a, x + b, 0, 2.5, 0, .054) for a, b in ((.1, .5), (2.8, 3.1))]; bx(K_, x + .1, x + 3.1, 2.5, 3.5, 0, .05); [bx("wood", x + .1 + q * .12, x + .19 + q * .12, 2.6, 3.4, .05, .07) for q in range(25)]; board(i, x + .55, x + 2.65, 2.72, 3.28, .12, (26, 24, 26), (236, 226, 200), "letters", "brass"); base(x + .5, x + 1.72, .7, K_, top="wood"); pane(x + .5, x + 1.72, .74, 2.48, fm=K_); doorframe(x + 1.76, x + 2.76, 2.48, K_)
    for q in range(14): bx(c3(*((210, 30, 36), (244, 244, 240), (30, 70, 160), (244, 244, 240))[q % 4]), x + .22, x + .36, 1.3 + q * .065, 1.365 + q * .065, .08, .22)
    bev("steel", x + .2, x + .38, 1.2, 1.3, .05, .24, .02); bev("steel", x + .2, x + .38, 2.21, 2.31, .05, .24, .02); GAPS[i] = (1.8, 2.73)
def f_fabrics(i, x):
    P = shape(x + 1.6, 0, 2.3, 2.75, "seg"); opening(P, "stone", .2); surround(P, .26, "stone", .08); surround(P, .06, "smooth", .11); board(i, x + .3, x + 2.9, 3.06, 3.62, .09, (116, 22, 62), (250, 220, 170), "letters", "brass")
    for s_, c in ((-1, [(178, 32, 64), (224, 166, 42)]), (1, [(22, 110, 118), (150, 60, 140)])):
        a = x + 1.6 + s_ * 1.0; bx("wood", a - .2, a + .2, 2.06, 2.1, .1, .16)
        for q in range(8): v = a - .2 + q * .05; bx(C3(c[q // 4], .75 + .4 * (q % 2)), v, v + .05, .5 + .1 * (q // 4), 2.07, .10 + .03 * (q % 2), .15 + .03 * (q % 2))
    GAPS[i] = (.9, 2.3)
def f_snack(i, x):
    P = box(x + .24, 0, x + 2.96, 2.58); opening(P, "#170,30,30"); [tiles(x + a, x + b, 0, 2.6, (176, 34, 30), .12) for a, b in ((.02, .24), (2.96, 3.18))]; board(i, x + .05, x + 3.15, 2.72, 3.5, .2, (28, 22, 24), (255, 150, 50), "neon", "#40,34,34"); tiles(x + .24, x + 1.74, 0, .98, [(236, 232, 224), (176, 34, 30)], .12); bx("steel", x + .2, x + 1.76, .98, 1.04, -.24, .26); doorframe(x + 1.8, x + 2.94, 2.56); bx("alu", x + .24, x + 1.78, 2.2, 2.58, -.08, -.02)
    [bx(c3(*c), x + .3 + q * .48, x + .72 + q * .48, 2.24, 2.54, -.02, .0) or cyl(c3(200, 130, 60), x + .51 + q * .48, 2.4, .1, .0, .01, 12) for q, c in enumerate(((244, 206, 110), (236, 120, 50), (244, 206, 110)))]; bx("light", x + .2, x + 3.0, 2.66, 2.7, .02, .18); GAPS[i] = (1.84, 2.9)
def f_library(i, x):
    P = box(x + .2, 0, x + 3.0, 2.6); opening(P, "blue"); [bx("blue", x + a, x + b, 0, 2.6, 0, .064) for a, b in ((.0, .2), (3.0, 3.2))]; bx("blue", x, x + 3.2, 2.6, 3.6, 0, .06); [bx("blue", x + a + .04, x + b - .04, .2, 2.4, .06, .08) for a, b in ((.0, .2), (3.0, 3.2))]; board(i, x + .2, x + 3.0, 2.76, 3.4, .1, (236, 226, 200), (28, 56, 104), "letters", "blue"); course(3.56, .12, .18, "blue", 2); base(x + .2, x + 1.7, .5, "blue", top="blue"); pane(x + .2, x + 1.7, .54, 2.58, fm="blue", nx=3, ny=3, t=.035); doorframe(x + 1.76, x + 2.96, 2.58, "blue"); GAPS[i] = (1.8, 2.92)
def f_jeweller(i, x):
    K_ = c3(28, 26, 30); P = box(x + .36, 0, x + 2.84, 2.5); opening(P, "brass"); tiles(x, x + .36, 0, 3.7, (34, 32, 36), .4, .05); tiles(x + 2.84, x + 3.2, 0, 3.7, (34, 32, 36), .4, .05); tiles(x + .36, x + 2.84, 2.5, 3.7, (34, 32, 36), .4, .05); board(i, x + .5, x + 2.7, 2.78, 3.4, .07, (30, 28, 32), (240, 196, 96), "letters", "brass"); bx("brass", x + .3, x + 2.9, 2.5, 2.56, .05, .09)
    for a, b in ((.36, 1.0), (2.2, 2.84)): tiles(x + a, x + b, 0, .92, (40, 38, 42), .32, .02); pane(x + a, x + b, .94, 2.48, fm="brass", t=.03); bx("light", x + a + .05, x + b - .05, 2.42, 2.45, -.2, -.08)
    doorframe(x + 1.04, x + 2.16, 2.48, "brass"); GAPS[i] = (1.07, 2.13)
def f_pastry(i, x):
    R_ = c3(226, 170, 176); P = box(x + .26, 0, x + 2.94, 2.6); opening(P, "white"); [bev("white", x + a, x + b, 0, 2.655, 0, .088, .03) for a, b in ((.04, .24), (2.96, 3.16))]; bx(R_, x, x + 3.2, 2.66, 3.66, 0, .06); board(i, x + .3, x + 2.9, 2.84, 3.5, .1, (250, 238, 230), (176, 74, 92), "letters", "brass"); [cyl(R_ if q % 2 else "white", x + .2 + q * .2, 2.64, .1, .06, .09, 12) for q in range(15)]; base(x + .26, x + 1.62, .66, R_, top="white"); pane(x + .26, x + 1.62, .7, 2.58, fm="white", nx=1, ny=1, t=.06); doorframe(x + 1.66, x + 2.9, 2.58, "white"); GAPS[i] = (1.7, 2.86)
def f_hardware(i, x):
    P = box(x + .22, 0, x + 2.98, 2.74); opening(P, "conc"); bx("steel", x + .22, x + 2.98, 2.1, 2.74, -.09, -.05); bx("iron", x + .22, x + 2.98, 2.06, 2.11, -.1, -.03); bx("conc", x, x + .2, 0, 3.7, 0, .05); bx("conc", x + 3.0, x + 3.2, 0, 3.7, 0, .05); board(i, x + .1, x + 3.1, 2.86, 3.56, .06, (70, 78, 84), (250, 204, 60), "letters", "iron"); [bev(c3(40, 96, 170), x + .25 + q * .3, x + .5 + q * .3, 0, .56, -.25, .0, .08) or bx("steel", x + .32 + q * .3, x + .43 + q * .3, .56, .66, -.17, -.08) for q in (0, 1)]
    [bx("wood" if q % 2 else c3(200, 50, 40), x + 2.5 + q * .09, x + 2.53 + q * .09, .02, 1.5 + .12 * (q % 3), -.1 - .02 * q, -.07 - .02 * q) for q in range(5)]; GAPS[i] = (.9, 2.44)
def f_spices(i, x):
    P = shape(x + 1.6, 0, 2.5, 2.66, "point"); opening(P, "stone", .22); ext("zellige@.5", box(x + .02, 0, x + 3.18, 1.2).difference(grown(P, .05)), 0, .02); surround(P, .2, "stone", .06); bx("wood", x, x + 3.2, 3.5, 3.66, 0, .14); [cyl("wood", x + .2 + q * .4, 3.44, .05, 0, .2, 10) for q in range(8)]; board(i, x + .6, x + 2.6, 2.94, 3.34, .08, (120, 74, 40), (250, 222, 150), "letters", "wood"); sacks(x + .38, x + 1.12); sacks(x + 2.1, x + 2.84); lantern(x + .3, 2.0); lantern(x + 2.9, 2.0); GAPS[i] = (1.12, 2.08)
def f_slippers(i, x):
    P = shape(x + 1.6, 0, 1.9, 2.7, "horse"); opening(P, "smooth", .24); ext(c3(188, 98, 66), box(x + .0, 0, x + 3.2, 3.5).difference(P), 0, .03); surround(P, .12, "smooth", .09); board(i, x + .5, x + 2.7, 3.0, 3.44, .08, (96, 54, 30), (246, 214, 150), "letters", "wood")
    for s_ in (-1, 1):                                       # the old door leaves, folded back and hung with slippers
        a = x + 1.6 + s_ * 1.28; bx("door", a - .2, a + .2, .1, 2.3, .03, .08)
        for r_ in range(6):
            for q in (-1, 1): k_ = rng.choice([(232, 186, 40), (196, 40, 48), (238, 232, 216), (40, 92, 150), (60, 132, 88)]); cx, y = a + q * .09, .35 + r_ * .32; ext(C3(k_), Polygon([(cx - .05, y), (cx + .05, y), (cx + .06, y + .12), (cx, y + .24), (cx - .06, y + .12)]), .08, .12)
    GAPS[i] = (1.06, 2.14)
def f_shoes(i, x):
    K_ = c3(46, 48, 52); P = box(x + .12, 0, x + 3.08, 2.74); opening(P, "black"); bx(K_, x, x + .12, 0, 2.74, 0, .078); bx(K_, x + 3.08, x + 3.2, 0, 2.74, 0, .078); bx(K_, x, x + 3.2, 2.74, 3.72, 0, .08); board(i, x + .4, x + 2.8, 2.98, 3.54, .13, (46, 48, 52), (255, 255, 255), "letters"); bx("#255,60,50", x + .05, x + 3.15, 2.8, 2.84, .08, .1); pane(x + .12, x + 1.02, .04, 2.72, fm="black", t=.03); pane(x + 2.18, x + 3.08, .04, 2.72, fm="black", t=.03); doorframe(x + 1.04, x + 2.16, 2.72, "black"); GAPS[i] = (1.08, 2.12)
FRONTS = [f_bakery, f_cafe, f_pharmacy, f_phones, f_grocery, f_barber, f_fabrics, f_snack, f_library, f_jeweller, f_pastry, f_hardware, f_spices, f_slippers, f_shoes]
def shop(k):
    for c in range(3): i = k * 3 + c; FRONTS[i](i, c * B)
    finish(4.0)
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
    bev("white", 6.42, 6.60, 1.25, 1.6, 0, .09, .02); pipe(6.51, 1.6, 4, .015); pipe(3.15, 0, 4, .05); course(3.74, .24, .15, "trim", 3); finish(4)
def medinaG():
    for a, b in ((0, .55), (2.65, W)): zell(a, b, 0, 1.15, .02, 1.0); bx("trim", a, b, 1.15, 1.23, 0, .05)
    P = shape(1.6, 0, 1.45, 2.75, "horse"); hole(P, .42, "stone"); leafdoor(P, "door", -.34, True); q = grown(P, .30); ext("stone", box(.55, 0, 2.65, 3.2).difference(P), 0, .08); surround(P, .10, "smooth", .12); lantern(2.92, 1.9)
    P = shape(4.8, 0, 2.1, 2.9, "point"); HOLES.append(P); sides("stone", P, -.75, 0); flat("curtain", P, -.78); [bx("wood", 3.8, 5.8, y, y + .05, -.75, -.42) for y in (.5, 1.0, 1.5)]; pottery(3.85, 5.75, .5, 2.0, -.45); lantern(4.8, 2.15, -.3); surround(P, .26, "stone", .06); surround(P, .06, "smooth", .09)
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
def rooms_behind(sc, name):
    """the lit interiors stand behind the openings while the front is photographed"""
    import rooms as Rm
    data = pickle.load(open(f"{WORK}/rooms.pkl", "rb")); mats, _ = Rm.albedo(); k = "ABCDE".index(name[4]); obs = []
    for c in range(3):
        r = data[ROOMS[k * 3 + c]]; e = Rm.exposure(r); P = [[(x + c * B, y, z) for x, y, z in q] for q in r["P"]]; me = bpy.data.meshes.new("room"); n0 = np.cumsum([0] + [len(q) for q in P]); me.from_pydata([p for q in P for p in q], [], [tuple(range(a, a + len(q))) for a, q in zip(n0, P)]); code = np.array(r["K"]) & 31; idx = np.repeat(np.arange(len(P)), [len(q) for q in P]); m = code[idx]; col = Rm.tone(np.array(r["col"]), e, m == 22); col[m < 20] *= np.array(mats)[m[m < 20]]; a = me.color_attributes.new("col", "FLOAT_COLOR", "CORNER"); a.data.foreach_set("color", np.column_stack([np.clip(col, 0, .93), np.ones(len(col))]).astype("f4").ravel()); uv = me.uv_layers.new(name="UVMap"); uv.data.foreach_set("uv", np.array([u for q in r["UV"] for u in q], "f4").ravel()); me.materials.append(None); me.materials.append(None); me.polygons.foreach_set("material_index", (code == 20).astype("i4")); o = bpy.data.objects.new("room", me); sc.collection.objects.link(o); obs.append(me)
    def setmode(mode):
        ms = []
        for pic in (0, 1):
            m = bpy.data.materials.new("r"); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); out, em = N.new("ShaderNodeOutputMaterial"), N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
            if mode == "color":
                at = N.new("ShaderNodeAttribute"); at.attribute_name = "col"; src = at.outputs[0]
                if pic: t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{WORK}/goods.png", check_existing=True); u = N.new("ShaderNodeUVMap"); L.new(u.outputs[0], t.inputs[0]); k_ = N.new("ShaderNodeVectorMath"); k_.operation = "MULTIPLY"; L.new(t.outputs[0], k_.inputs[0]); L.new(src, k_.inputs[1]); src = k_.outputs[0]
                L.new(src, em.inputs[0])
            elif mode == "normal": em.inputs[0].default_value = (.5, .5, 1, 1)
            else: geo, sx, mr, cc = (N.new("ShaderNode" + n_) for n_ in ("NewGeometry", "SeparateXYZ", "MapRange", "CombineColor")); L.new(geo.outputs["Position"], sx.inputs[0]); mr.inputs[1].default_value, mr.inputs[2].default_value = ZLO, ZHI; L.new(sx.outputs[2], mr.inputs[0]); cc.inputs[0].default_value = 0; cc.inputs[1].default_value = .5; L.new(mr.outputs[0], cc.inputs[2]); L.new(cc.outputs[0], em.inputs[0])
            ms.append(m)
        for me in obs: me.materials[0], me.materials[1] = ms
    return setmode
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
    room = rooms_behind(sc, name) if name.startswith("shop") else None
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.sensor_fit = "HORIZONTAL"; cam.ortho_scale = W; c = bpy.data.objects.new("c", cam); c.location = (W / 2, H / 2, 5); sc.collection.objects.link(c); sc.camera = c; r = sc.render; r.engine = "CYCLES"; r.resolution_x = r.resolution_y = RES; ax = W / H
    r.pixel_aspect_x, r.pixel_aspect_y = (ax, 1) if ax >= 1 else (1, 1 / ax); cy = sc.cycles; cy.device = "CPU"; cy.use_denoising = False; cy.max_bounces = 0; cy.pixel_filter_type = "BLACKMAN_HARRIS"; cy.filter_width = 1.2; r.film_transparent = False; sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1); r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA" if name in EXTRA else "RGB"; r.film_transparent = name in EXTRA
    for mode, spp in (("color", 24), ("normal", 6), ("mask", 6)):
        for i, n in enumerate(names): me.materials[i] = material(n, mode)
        if room: room(mode)
        sc.view_settings.view_transform = "Standard" if mode == "color" else "Raw"; sc.view_settings.look = "None"; cy.samples = spp; r.filepath = f"{OUT}/{name}_{mode}.png"; bpy.ops.render.render(write_still=True)
    print("baked", name, len(Q))
if __name__ == "__main__":
    for n in sys.argv[4:] or SHEETS: bake(n)
