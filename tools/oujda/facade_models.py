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
# --- what each shop sells, seen from the street. z is the front of the shelf; x0..x1, y0..y1 the back wall
C3 = lambda c, k=1.0: "#%d,%d,%d" % tuple(int(max(0, min(255, v * k))) for v in c)
def shelf(x0, x1, y, z, m="wood", d=.28): bx(m, x0, x1, y - .03, y, z - d, z + .02)
def rows(x0, x1, y0, y1, n, z, m="wood"):
    for j in range(n): y = y0 + (y1 - y0) * j / n; shelf(x0, x1, y, z, m); yield j, y, (y1 - y0) / n
def panel(x0, x1, y0, y1, z, m): bx(m, x0, x1, y0, y1, z - .30, z - .28)
def bottle(x, y, h, c, z): r = h * .13; bev(c, x - r, x + r, y, y + h * .66, z - .14, z - .04, r * .5); bx(c, x - r * .38, x + r * .38, y + h * .62, y + h * .93, z - .11, z - .07); bx("#235,230,214", x - r * 1.01, x + r * 1.01, y + h * .2, y + h * .46, z - .05, z - .036); bx("#40,40,44", x - r * .45, x + r * .45, y + h * .93, y + h, z - .12, z - .06)
def can(x, y, c, z, h=.13, r=.042): bev(c, x - r, x + r, y, y + h, z - .14, z - .03, .018); bx("#205,206,204", x - r, x + r, y + h, y + h + .010, z - .13, z - .04); bx("#238,232,214", x - r * .7, x + r * .7, y + h * .3, y + h * .62, z - .04, z - .027)
def heap(x, y, w, c, z, n=3, r=.045):
    for j in range(n):
        m = max(1, int(w / (2 * r)) - j)
        for i in range(m): cyl(C3(rng.choice(c), rng.uniform(.88, 1.1)), x + w / 2 + (i - (m - 1) / 2) * 2 * r, y + r + j * r * 1.6, r * .98, z - .2, z - .05 - j * .03, 10)
def vitrine(x0, x1, z, fill, top=.95, m="alu"):
    """glass counter lit from inside"""
    bev(m, x0, x1, 0, .34, z - .5, z, .02); bx("#244,238,224", x0 + .03, x1 - .03, .34, top, z - .45, z - .43); [bx("alu", x0, x1, y, y + .012, z - .42, z - .02) for y in (.62,)]; fill(x0 + .06, x1 - .06, .345, z - .02); fill(x0 + .06, x1 - .06, .635, z - .05)
    bev(m, x0 - .02, x1 + .02, top, top + .05, z - .5, z + .03, .012); [bx(m, x, x + .02, .34, top, z - .02, z) for x in (x0, x1 - .02)]
def bread(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "wood"); c = [(206, 146, 76), (188, 122, 58), (220, 168, 98)]
    for j, y, h in rows(x0, x1, y0, y1, 4, z):
        x = x0 + .08
        while x < x1 - .12:
            if j == 2: bev(C3(rng.choice(c)), x, x + .055, y, y + h * .84, z - .16, z - .05, .024); [bx("#236,202,146", x + .008, x + .047, y + h * t, y + h * t + .012, z - .05, z - .042) for t in (.2, .4, .6)]; x += .085
            else: k = rng.choice(c); cyl(C3(k, .8), x + .12, y + .125, .125, z - .2, z - .10, 18); cyl(C3(k, 1.08), x + .12, y + .125, .10, z - .1, z - .075, 18); x += .22 if j % 2 else .27
def cakes(x0, x1, y, z):
    x = x0
    while x < x1 - .1: c = rng.choice([((250, 240, 226), (196, 50, 70)), ((94, 52, 34), (240, 226, 200)), ((236, 180, 190), (250, 246, 240)), ((226, 178, 96), (150, 86, 40))]); w = rng.uniform(.10, .2); bev(C3(c[0]), x, x + w, y, y + .10, z - .3, z - .08, .012); bx(C3(c[1]), x, x + w, y + .045, y + .06, z - .082, z - .074); cyl(C3(c[1]), x + w / 2, y + .125, .024, z - .2, z - .1, 10); x += w + .03
def pastry(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "#238,222,196"); c = [(222, 164, 82), (196, 130, 60), (236, 196, 120), (168, 98, 44), (244, 232, 208)]
    for j, y, h in rows(x0, x1, y0, y1, 4, z, "glassl"):
        x = x0 + .05
        while x < x1 - .3: w = rng.uniform(.30, .44); bx("#224,222,214", x, x + w, y, y + .02, z - .24, z - .03); heap(x + .02, y + .02, w - .04, [rng.choice(c)], z, 4 if j % 2 else 3, .037); x += w + .05
def pharmacy(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "white")
    for j, y, h in rows(x0, x1, y0, y1, 6, z, "white"):
        x = x0 + .02
        while x < x1 - .07: w = rng.uniform(.06, .12); hh = h * rng.uniform(.45, .8); c = rng.choice([(40, 140, 96), (44, 106, 176), (214, 74, 60), (238, 168, 56), (92, 176, 190)]); n = rng.randint(1, 3); [(bx("#246,246,242", x + i * (w + .005), x + i * (w + .005) + w, y, y + hh, z - .2, z - .06), bx(C3(c), x + i * (w + .005), x + i * (w + .005) + w, y + hh * .12, y + hh * .42, z - .061, z - .054)) for i in range(n) if x + i * (w + .005) + w < x1]; x += n * (w + .005) + .012
    cx, cy = (x0 + x1) / 2, y1 - .40; bx("#248,248,246", cx - .32, cx + .32, cy - .32, cy + .32, z - .06, z - .03); [bx("#16,160,84", cx - a, cx + a, cy - b, cy + b, z - .03, z) for a, b in ((.25, .085), (.085, .25))]
def grocery(x0, x1, y0, y1, z):
    f = x1 - .62; panel(x0, f, y0, y1, z, "#206,190,160"); c = [(200, 42, 40), (238, 178, 44), (32, 104, 60), (34, 84, 160), (236, 232, 220), (228, 110, 40), (120, 52, 34)]
    for j, y, h in rows(x0, f, y0, y1, 5, z):
        x = x0 + .05
        while x < f - .08:
            k = rng.choice(c); t = rng.random(); n = rng.randint(3, 6)
            for i in range(n):
                if x > f - .07: break
                if t < .4: can(x, y, C3(k), z); (can(x, y + .145, C3(k), z), 0) if h > .30 else 0; x += .092
                elif t < .7: bottle(x, y, h * .8, C3(k), z); x += .088
                else: bev(C3(k), x - .035, x + .075, y, y + h * .72, z - .2, z - .05, .01); bx("#244,238,222", x - .01, x + .05, y + h * .3, y + h * .52, z - .05, z - .044); x += .122
            x += .02
    bev("white", f + .03, x1, .05, y1, z - .28, z + .05, .03); bx("#226,236,240", f + .09, x1 - .06, .35, y1 - .28, z + .03, z + .052); bx("#190,30,36", f + .05, x1 - .02, y1 - .24, y1 - .05, z + .05, z + .062)   # drinks fridge
    for j in range(5):
        y = .38 + j * .33; bx("alu", f + .09, x1 - .06, y - .015, y, z + .05, z + .075); [bottle(f + .14 + i * .085, y, .27, C3(c[(j * 2 + i // 2) % 7]), z + .12) for i in range(5)]
def salon(x0, x1, y0, y1, z):
    panel(x0, x1, .02, y1, z, "#232,222,214"); n = 2; w = (x1 - x0) / n
    for i in range(n):
        cx = x0 + (i + .5) * w; bev("brass", cx - .36, cx + .36, 1.12, 2.16, z - .28, z - .20, .03); bx("glassl", cx - .31, cx + .31, 1.17, 2.11, z - .2, z - .195); [cyl("light", cx + u, 1.25 + q * .2, .026, z - .2, z - .16, 10) for u in (-.335, .335) for q in range(5)]
        bev("#242,240,236", cx - .5, cx + .5, .86, .93, z - .28, z + .04, .01); [bottle(cx - .42 + q * .08, .93, .2, C3(rng.choice([(196, 60, 96), (46, 130, 150), (232, 196, 120), (60, 50, 64)])), z + .02) for q in range(4)]
        bev("#34,30,34", cx - .26, cx + .26, .72, 1.34, z + .10, z + .2, .06); bev("#46,40,44", cx - .30, cx + .30, .48, .66, z + .05, z + .34, .05); bx("steel", cx - .03, cx + .03, .1, .5, z + .15, z + .2); cyl("steel", cx, .06, .2, z + .1, z + .3, 20)
def fabrics(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "#120,84,58"); c = [(178, 32, 64), (224, 166, 42), (22, 110, 118), (110, 36, 110), (232, 226, 206), (28, 60, 130), (212, 92, 46), (40, 120, 70), (236, 150, 170)]; x = x0 + .05; m = y0 + (y1 - y0) * .44
    while x < x1 - .07:                                      # bolts standing upright, folded cloth below
        w = rng.uniform(.07, .10); k = rng.choice(c); h = rng.uniform(.62, .88); [bx(C3(k, .72 + .5 * math.sin(math.pi * (i + .5) / 5)), x + w * i / 5, x + w * (i + 1) / 5, m, m + h, z - .2, z - .16 + .10 * math.sin(math.pi * (i + .5) / 5)) for i in range(5)]; rng.random() < .5 and [bx("#232,200,110", x, x + w, m + h * t, m + h * t + .014, z - .06, z - .052) for t in (.12, .18, .8)]; x += w + .012
    shelf(x0, x1, m, z); shelf(x0, x1, y0, z); x = x0 + .04
    while x < x1 - .25:
        y = y0
        while y < m - .10: k = rng.choice(c); h = rng.uniform(.035, .06); bev(C3(k, rng.uniform(.8, 1.1)), x, x + .32, y, y + h, z - .25, z - .05, .014); y += h + .004
        x += .36
def snack(x0, x1, y0, y1, z):
    bx("#240,238,230", x0, x1, .02, y1 + .1, z - .30, z - .28); [bx("#206,202,194", x0, x1, y, y + .008, z - .281, z - .276) for y in np.arange(.9, 1.75, .1)]; [bx("#206,202,194", x, x + .008, .9, 1.72, z - .281, z - .276) for x in np.arange(x0, x1, .15)]; bx("#30,26,24", x0 + .1, x1 - .1, 1.80, 2.42, z - .28, z - .22)
    for i in range(6):                                       # illuminated menu
        x = x0 + .17 + i * (x1 - x0 - .3) / 6; bx("#244,206,110", x, x + .32, 2.05, 2.37, z - .22, z - .21); cyl(C3(rng.choice([(196, 120, 50), (176, 64, 36), (226, 176, 84)])), x + .16, 2.2, .11, z - .21, z - .2, 16); cyl(C3((90, 140, 50)), x + .2, 2.23, .04, z - .2, z - .195, 8); [bx("#236,228,210", x, x + .3 - .08 * (q % 2), 1.99 - q * .055, 2.01 - q * .055, z - .22, z - .214) for q in range(3)]
    cx = x0 + .55; bx("steel", cx - .28, cx + .28, .96, 1.72, z - .26, z - .12); ext("#150,84,44", Polygon([(cx - .07, 1.04), (cx + .07, 1.04), (cx + .17, 1.62), (cx - .17, 1.62)]), z - .1, z + .04); [bx("#186,112,58", cx - .09 - q * .016, cx + .09 + q * .016, 1.1 + q * .1, 1.13 + q * .1, z + .04, z + .05) for q in range(5)]
    [bottle(x1 - .9 + i * .1, .99, .26, C3(((196, 30, 34), (238, 190, 40), (240, 236, 220), (60, 110, 50))[i % 4]), z) for i in range(7)]
def jewels(x0, x1, y0, y1, z):
    bx("#36,18,30", x0, x1, .02, y1 + .1, z - .30, z - .28); gold = ["#242,196,84", "#226,172,62", "#250,222,140"]; n = 5; w = (x1 - x0) / n
    for i in range(n):
        for y, h in ((1.58, .82), (.98, .52)):
            cx = x0 + (i + .5) * w; bev("#78,22,40" if (i + (h > .6)) % 2 else "#238,228,210", cx - w * .43, cx + w * .43, y, y + h, z - .28, z - .2, .02)
            if h > .6:
                for r in (.09, .13, .17): q = shapely.Point(cx, y + h - .12).buffer(r, 16); ext(rng.choice(gold), affinity.scale(q.difference(q.buffer(-.014)), 1, 1.5).intersection(box(-9, -9, 99, y + h - .1)), z - .2, z - .18)
                cyl(rng.choice(gold), cx, y + h * .43, .035, z - .2, z - .17, 12)
            else: [cyl(rng.choice(gold), cx + u * .07, y + .1 + v * .11, .024, z - .2, z - .17, 10) for u in (-2, -1, 0, 1, 2) for v in range(4)]
    [cyl("light", x0 + .2 + i * .36, 2.47, .05, z - .2, z - .1, 12) for i in range(7)]
def hardware(x0, x1, y0, y1, z):
    panel(x0, x1, .02, y1, z, "#196,160,112"); c = [(206, 44, 36), (36, 92, 160), (236, 176, 36), (44, 120, 74), (90, 94, 98)]
    for i in range(13):
        x = x0 + .1 + i * .19; k = C3(rng.choice(c)); h = rng.uniform(.28, .5); bx("wood" if i % 2 else k, x - .014, x + .014, 2.42 - h, 2.42, z - .28, z - .23); bev("steel" if i % 3 else "#70,72,76", x - .055, x + .055, 2.42 - h - .08, 2.42 - h, z - .28, z - .21, .01)
    for i in range(6): cx = x0 + .25 + i * .42; q = shapely.Point(cx, 1.58); [ext(C3(c[(i + 1) % 5], .8 + .1 * r), q.buffer(.16 - r * .022).difference(q.buffer(.148 - r * .022)), z - .28, z - .2) for r in range(5)]
    for j, y, h in rows(x0, x1, .42, 1.36, 2, z):
        x = x0 + .12
        while x < x1 - .1:
            if j: [bev("#214,216,216", x - .08, x + .08, y + q * .19, y + q * .19 + .17, z - .24, z - .06, .02) or bx(C3(rng.choice(c)), x - .078, x + .078, y + .04 + q * .19, y + .12 + q * .19, z - .06, z - .052) for q in (0, 1)]; x += .185
            else: k = rng.choice(c); ext(C3(k), Polygon([(x - .09, y), (x + .09, y), (x + .13, y + .27), (x - .13, y + .27)]), z - .24, z - .03); bx(C3(k, 1.2), x - .135, x + .135, y + .26, y + .285, z - .24, z - .02); x += .29
def spices(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "#134,96,62"); c = [(206, 84, 24), (230, 170, 30), (150, 40, 26), (116, 76, 36), (96, 116, 44), (236, 214, 160), (180, 110, 50)]
    for j, y, h in rows(x0, x1, y0, y1, 5, z):
        x = x0 + .09
        while x < x1 - .05: k = rng.choice(c); bev(C3(k), x - .06, x + .06, y, y + h * .58, z - .2, z - .06, .02); bx("#214,206,188", x - .062, x + .062, y + h * .58, y + h * .66, z - .2, z - .055); bx("#244,236,214", x - .035, x + .035, y + h * .18, y + h * .38, z - .06, z - .052); x += .145
def slippers(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "#226,206,170"); c = [(232, 186, 40), (196, 40, 48), (238, 232, 216), (40, 92, 150), (150, 88, 44), (48, 44, 42), (60, 132, 88), (222, 120, 50), (204, 90, 140)]
    for j in range(5):
        y = y0 + .04 + j * (y1 - y0) / 5; bx("wood", x0, x1, y - .03, y - .012, z - .28, z - .2)
        for i in range(11):
            cx = x0 + .13 + i * .235; k = rng.choice(c)
            for s in (-.05, .05): q = Polygon([(cx + s + .042 * math.sin(t) * (1 if t < 3.14 else 1), y + .15 - .13 * math.cos(t)) for t in np.linspace(0, 6.28, 17)[:-1]]).union(Polygon([(cx + s - .02, y + .25), (cx + s + .02, y + .25), (cx + s, y + .315)])); ext(C3(k), q, z - .28, z - .2); ext(C3(k, .5), affinity.scale(q.buffer(-.016), .9, .42, origin=(cx + s, y + .05)), z - .2, z - .197)
def books(x0, x1, y0, y1, z):
    panel(x0, x1, y0, y1, z, "#170,130,92"); c = [(150, 40, 40), (34, 60, 110), (40, 96, 70), (226, 210, 176), (196, 140, 50), (70, 50, 80), (210, 90, 50), (90, 130, 160)]
    for j, y, h in rows(x0, x1, y0, y1, 5, z):
        x = x0 + .02
        while x < x1 - .05:
            if j == 2 and rng.random() < .8: k = rng.choice(c); w = .17; bev(C3(k), x, x + w, y, y + h * .86, z - .1, z - .04, .006); bx("#244,238,222", x + .025, x + w - .025, y + h * .55, y + h * .72, z - .04, z - .035); bx(C3(rng.choice(c)), x + .03, x + w - .03, y + h * .12, y + h * .46, z - .04, z - .035); x += w + .03; continue
            w = rng.uniform(.018, .045); hh = h * rng.uniform(.58, .84); k = rng.choice(c); bx(C3(k, rng.uniform(.75, 1.1)), x, x + w, y, y + hh, z - .2, z - .07 - rng.random() * .03); rng.random() < .6 and bx("#226,196,120", x, x + w, y + hh * .7, y + hh * .76, z - .07, z - .064); x += w + .002
def cafe(x0, x1, y0, y1, z):
    panel(x0, x1, .9, y1, z, "#78,50,36"); bx("zellige@.5", x0, x1, .9, 1.35, z - .28, z - .27)
    for y in (1.62, 2.0): shelf(x0, x1, y, z); [bottle(x0 + .09 + i * .115, y, .28 if (i * 7) % 3 else .22, C3(rng.choice([(176, 60, 30), (60, 110, 60), (210, 150, 50), (230, 226, 210), (90, 50, 40)])), z) for i in range(21)]
    bev("steel", x0 + .25, x0 + 1.15, 1.04, 1.46, z - .2, z + .06, .03); bx("#170,26,30", x0 + .3, x0 + 1.1, 1.32, 1.42, z + .06, z + .07); [bx("iron", x0 + .42 + i * .24, x0 + .48 + i * .24, 1.10, 1.22, z + .05, z + .14) for i in range(3)]; [cyl("white", x0 + .32 + i * .09, 1.5, .034, z - .15, z, 12) for i in range(9)]
    [(ext("#206,210,210", Polygon([(x - .07, 1.04), (x + .07, 1.04), (x + .09, 1.14), (x + .05, 1.22), (x - .05, 1.22), (x - .09, 1.14)]), z - .15, z), ext("#206,210,210", Polygon([(x + .08, 1.1), (x + .17, 1.2), (x + .15, 1.21), (x + .07, 1.14)]), z - .1, z - .05), cyl("brass", x, 1.235, .018, z - .1, z - .04, 8)) for x in (x1 - .9, x1 - .55, x1 - .2)]
def pottery(x0, x1, y0, y1, z):
    c = [(190, 92, 48), (30, 82, 150), (232, 224, 204), (40, 124, 92), (226, 166, 50)]
    for j, y, h in rows(x0, x1, y0, y1, 3, z):
        x = x0 + .16
        while x < x1 - .1:
            k = rng.choice(c)
            if j == 1: q = shapely.Point(x, y + .17); [ext(C3(col), q.buffer(r), z - .22 + i * .01, z - .20 + i * .01) for i, (r, col) in enumerate(((.16, k), (.125, c[2]), (.10, k), (.055, c[4])))]; x += .34
            else: ext(C3(k), Polygon([(x - .13, y + .05), (x + .13, y + .05), (x + .10, y), (x - .10, y)]), z - .25, z - .04); ext(C3(k, 1.1), Polygon([(x - .12, y + .06), (x + .12, y + .06), (x + .06, y + .16), (x + .02, y + .29), (x - .02, y + .29), (x - .06, y + .16)]), z - .22, z - .07); cyl(C3(k), x, y + .31, .026, z - .16, z - .11, 10); x += .31
BACK = {0: bread, 1: cafe, 2: pharmacy, 4: grocery, 5: salon, 6: fabrics, 7: snack, 8: books, 9: jewels, 10: pastry, 11: hardware, 12: spices, 13: slippers}
def crates(x0, x1):
    """fruit in boxes, tipped towards the street"""
    for j, (y, z) in enumerate(((.30, -.05), (.66, -.22))):
        bx("wood", x0, x1, 0, y, z - .3, z - .05); x = x0 + .02
        while x < x1 - .3: c = rng.choice([(216, 62, 30), (240, 160, 30), (110, 156, 48), (186, 30, 40), (232, 206, 60), (90, 50, 90)]); [bx("#196,156,100", x, x + .34, y + .05 * q, y + .05 * q + .042, z - .05, z - .02) for q in (0, 1, 2)]; [cyl(C3(c, rng.uniform(.82, 1.12)), x + .05 + i * .06, y + .14 + r * .05, .034, z - .3, z - .06 - r * .03, 10) for r in range(3) for i in range(5)]; x += .37
def sacks(x0, x1):
    c = [(206, 84, 24), (232, 176, 36), (150, 36, 24), (120, 80, 40), (100, 120, 46), (238, 216, 164)]; n = int((x1 - x0) / .36)
    for i in range(n): x = x0 + .18 + i * .36; bev("#196,172,128", x - .165, x + .165, 0, .46, -.4, -.03, .06); ext("#170,146,104", box(x - .175, .43, x + .175, .50), -.4, -.02); k = c[(i * 5 + 2) % 6]; [ext(C3(k, .86 + .07 * q), Polygon([(x - .16 + q * .02, .48), (x + .16 - q * .02, .48), (x + .012, .74 - q * .02), (x - .012, .74 - q * .02)]), -.3, -.16 + q * .03) for q in range(4)]
def front(i, x0, x1):
    if i == 4: crates(x0, x1 - .95)
    elif i == 12: sacks(x0, x1 - .1)
    elif i in (0, 10): vitrine(x0, x1 - .7, -.05, cakes)
    elif i == 1:                                            # bar with stools
        bev("wood", x0, x1 - .55, 0, .92, -.42, -.24, .02); bx("#58,38,28", x0 + .08, x1 - .63, .12, .8, -.24, -.225); bev("#66,40,26", x0 - .03, x1 - .5, .92, .99, -.5, -.18, .015); [(cyl("#150,34,34", x0 + .3 + q * .5, .62, .01, -.1, -.05, 8), bev("#150,34,34", x0 + .14 + q * .5, x0 + .46 + q * .5, .60, .67, -.2, -.02, .025), bx("steel", x0 + .285 + q * .5, x0 + .315 + q * .5, .04, .6, -.12, -.09), bx("steel", x0 + .17 + q * .5, x0 + .43 + q * .5, 0, .03, -.2, -.03)) for q in range(4)]
    elif i == 7: vitrine(x0, x1 - .6, -.05, lambda a, b, y, z: heap(a, y, b - a, [(206, 60, 40), (110, 160, 60), (240, 220, 170), (196, 120, 60)], z, 2, .05), 1.0, "steel")
    elif i == 9: vitrine(x0, x1 - .75, -.05, lambda a, b, y, z: [cyl("#240,196,90", a + .05 + q * .09, y + .07, .028, z - .2, z - .1, 10) for q in range(int((b - a) / .09))], .95, "brass")
    elif i == 2: bev("white", x0, x1 - .7, 0, .95, -.4, -.1, .03); bx("#24,150,90", x0 + .1, x1 - .8, .42, .52, -.1, -.09)
    elif i == 13: [bev(C3(rng.choice([(150, 88, 44), (112, 62, 32), (186, 120, 62)])), x0 + .1 + q * .42, x0 + .42 + q * .42, .05, .42, -.3, -.06, .07) for q in range(4)]
def lantern(x, y, z=.12):
    bx("brass", x - .02, x + .02, y + .36, y + .5, 0, z + .02); ext("brass", Polygon([(x - .05, y + .36), (x + .05, y + .36), (x + .12, y + .26), (x - .12, y + .26)]), z - .1, z + .08); ext("light", box(x - .10, y, x + .10, y + .26), z - .08, z + .07); [bx("brass", x + u - .008, x + u + .008, y, y + .26, z + .06, z + .09) for u in (-.1, -.05, 0, .05, .1)]; bx("brass", x - .12, x + .12, y - .04, y, z - .1, z + .09)
def shop(k):
    H = 4.0
    for c in range(3):
        fr, ar, col = SHOPS[(k * 3 + c) % 15]; i15 = (k * 3 + c) % 15; cx = (c + .5) * B; v = 4 if i15 in (1, 7) else 2 if i15 == 9 else (k + c) % 5; top = 2.72; P = shape(cx, .0, 2.72, top, "rect" if v != 3 else "seg"); q = P.bounds; HOLES.append(P); sides("stone" if v == 3 else "wall2", P, -.75, 0)
        bev(f"#{col[0]},{col[1]},{col[2]}", cx - 1.46, cx + 1.46, 2.86, 3.52, 0, .14, .03); g.add("sign:" + sign(fr, ar, col), [(cx - 1.40, 2.90, .143), (cx + 1.40, 2.90, .143), (cx + 1.40, 3.48, .143), (cx - 1.40, 3.48, .143)], [(0, 1, 2, 3)]); [bx("iron", cx + u - .015, cx + u + .015, 3.50, 3.62, 0, .30) or bx("light", cx + u - .07, cx + u + .07, 3.50, 3.56, .22, .30) for u in (-.9, 0, .9)]
        if v == 3: surround(P, .20, "stone", .07)
        if v == 1:                                          # rolled-down shutter
            n = 26; [g.add("steel", [(cx - 1.36, top * i / n, -.10), (cx + 1.36, top * i / n, -.10), (cx + 1.36, top * (i + .8) / n, -.075), (cx - 1.36, top * (i + .8) / n, -.075)], [(0, 1, 2, 3)]) for i in range(n)]; flat("dark", P, -.12); bx("iron", cx - .2, cx + .2, .10, .16, -.1, -.03); continue
        flat("floor", box(q[0], 0, q[2], top), -.78); g.add("floor", [(q[0], .02, -.78), (q[2], .02, -.78), (q[2], .02, 0), (q[0], .02, 0)], [(0, 1, 2, 3)]); bx("light", cx - 1.1, cx + 1.1, top - .16, top - .10, -.6, -.45)
        BACK[i15](q[0] + .05, q[2] - .05, .75 if i15 not in (2, 8, 13) else .5, 2.45, -.48); front(i15, q[0] + .10, q[2] - .10); [bx("steel", cx - 1.36, cx + 1.36, top - .06 * (i + 1), top - .06 * i - .008, -.12, -.09) for i in range(4)]
        if v in (0, 2):                                     # glazed front with a door
            fc = "alu" if v == 0 else "wood"; d = cx + .42 * (1 if c % 2 else -1); [bx(fc, x - .03, x + .03, .0, top - .24, -.10, -.02) for x in (q[0] + .03, q[2] - .03, d - .42, d + .42)]; bx(fc, q[0], q[2], top - .30, top - .24, -.10, -.02); bx(fc, d - .42, d + .42, 0, .22, -.09, -.03); bx("brass", d + .30, d + .33, .9, 1.35, -.02, .03)
            for a, b in ((q[0], d - .42), (d + .42, q[2])): b - a > .2 and [bx("stone" if v == 2 else fc, a, b, 0, .52, -.12, -.01), bx(fc, a, b, .52, .57, -.13, .01)]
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
