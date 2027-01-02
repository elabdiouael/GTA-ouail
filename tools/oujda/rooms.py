"""Interiors: fifteen shops and five homes, lit by Cycles into the vertex colours -> rooms.pkl, rooms_raw.glb, rooms.json
  python rooms.py <work dir> [name ...]        (after goods.py; needs mat/material_color.webp)"""
import sys, math, os, json, pickle
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from roomkit import *
WORK = sys.argv[1]; CELLS = pickle.load(open(f"{WORK}/goods.pkl", "rb")) if os.path.exists(f"{WORK}/goods.pkl") else {}; ONLY = sys.argv[2:]; PI = math.pi
X0, X1, D, H = .14, 3.06, 4.6, 2.9                            # inside of a shop
L90, R90 = PI / 2, -PI / 2
def shop(f):
    def g(r): r.meta.update(kind="shop", keeper=(1.6, -3.9, 0), open=(X0, X1)); f(r); return r
    g.__name__ = f.__name__; ROOMS[f.__name__] = g; return g
def home(f):
    def g(r): r.meta.update(kind="home"); f(r); return r
    g.__name__ = f.__name__; ROOMS[f.__name__] = g; return g
ROOMS = {}
left = lambda r, z, y=0: r.at(X0, z, L90, y)                  # along the left wall, u runs inwards from z
right = lambda r, z, y=0: r.at(X1, z, R90, y)                 # along the right wall, u runs towards the street from z
back = lambda r, x=X0, y=0: r.at(x, -D, 0, y)
PK = lambda *i: [f"pack{q}" for q in i]
@shop
def bakery(r):
    r.floor("ctile1", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "cream", dado=("glaze_cream", 1.15, "walnut"))
    with back(r, .5):
        for y, h in r.rack(2.1, .9, 2.35, 4, .34, "wood", "walnut"):
            for i in range(8): c = .14 + i * .262; r.lathe("bread2" if (i + int(y * 7)) % 3 == 0 else "wood", c, .2, [(.06, y), (.118, y + .03), (.11, y + .07)], 10, "bread" if (i + int(y * 7)) % 3 else "bread2", 1.1); r.lathe("wood", c, .19, [(.1, y + .07), (.115, y + .1), (.1, y + .14)], 10, "bread", 1.2)
    with left(r, -.5):
        for j, (y, h) in enumerate(r.rack(1.7, .55, 2.1, 4, .36, "pale")):
            x = .06
            while x < 1.6:
                if j % 2: r.rod("bread", (x, y + .04, .06), (x, y + h * .9, .2), .032, 6); x += .085
                else: [r.lathe("wood", x + .1, z, [(.07, y), (.09, y + .035), (.05, y + .075)], 8, "bread2", 1.25) for z in (.1, .26)]; x += .2
    with r.at(.95, -3.3):
        for (y, h), c in zip(r.vitrine(2.1, .62, 1.05), ("cookie", "cake0")):
            for i in range(9): x = .16 + i * .22; [r.lathe("cookie", x, z, [(.05, y), (.085, y + .03), (.04, y + .06)], 7, "cookie") for z in (.16, .36)] if c == "cookie" else r.cush(f"cake{i % 4}", x - .07, x + .07, y, y + .09, .18, .38, .012)
    with right(r, -2.5): [r.cush("offwhite", i * .5, i * .5 + .46, .16 + j * .2, .35 + j * .2, .04, .42, .06, k=r.r.uniform(.85, 1)) for i in range(3) for j in range(3 - i)]; r.block(0, 1.5, 0, .45, .7); r.picture("art0", .2, 1.7, .8, .55)
    with right(r, -.9): r.box("steel", 0, .5, .16, 1.7, .02, .5, hide="bd"); [r.box("iron", .05, .45, .4 + i * .3, .42 + i * .3, .5, .52) for i in range(4)]; r.block(0, .5, 0, .5, 1.7)
    r.pendant(1.1, 2.15, -1.3, H + .16, "copper", 22); r.pendant(2.1, 2.15, -1.3, H + .16, "copper", 22); r.tube(1.6, H + .05, -3.4, 1.5, (1, .9, .74), 40); r.meta["keeper"] = (2.0, -3.75, 0); r.meta["spot"] = (2.0, -2.2)
@shop
def cafe(r):
    r.floor("tile_white", X0, X1, -D, -.05, alt="tile_black"); r.shell(X0, X1, D, H, "ochre", "dark", dado=("zell", 1.05, "walnut"))
    with right(r, -4.5):
        for y, h in r.rack(2.5, 1.35, 2.35, 2, .22, "walnut", "dark", base=False): r.bottles(2.5, y, h, .22, [S(150, 60, 26), S(50, 100, 56), S(200, 150, 60), S(220, 214, 196), S(90, 46, 36)], labels=["label0", "label3", "label4", "label5"])
        r.box("walnut", 0, 2.5, .16, 1.0, 0, .36, hide="bd"); r.box("steel", .5, 1.35, 1.0, 1.42, .03, .42); r.box("red", .52, 1.33, 1.3, 1.38, .42, .43); [r.rod("iron", (.66 + i * .26, 1.14, .46), (.66 + i * .26, 1.14, .58), .02) for i in range(3)]; [r.lathe("white", .56 + (i % 8) * .1, .12 + (i // 8) * .12, [(.03, 1.42), (.042, 1.5)], 7) for i in range(16)]; r.lathe("glass", 1.6, .2, [(.08, 1.0), (.1, 1.2), (.09, 1.24)], 8, tint=S(90, 50, 30)); r.box("black", 1.85, 2.25, 1.0, 1.3, .08, .3, "phone0")
    with r.at(2.05, -4.5, R90):                                # the bar
        r.box("walnut", 0, 2.9, .16, 1.17, .0, .3, hide="d"); [r.box("wood", .1 + i * .7, .66 + i * .7, .3, 1.02, .3, .315, hide="b") for i in range(4)]; r.box("blackwood", -.03, 2.93, 1.17, 1.22, -.06, .42); r.block(0, 2.9, 0, .36, 1.2); r.rod("brass", (0, .34, .4), (2.9, .34, .4), .018)
        for i in range(3): x = .6 + i * .8; r.lathe("chrome", x, .72, [(.16, .16), (.16, .18), (.022, .2), (.022, .84)], 8, False); r.lathe("red", x, .72, [(.15, .84), (.17, .88), (.16, .92)], 10); r.block(x - .14, x + .14, .58, .86, .9)
        r.lathe("white", .9, .22, [(.05, 1.22), (.065, 1.235)], 10); r.lathe("white", .9, .22, [(.025, 1.235), (.038, 1.29)], 8, "walnut"); r.teaset(1.9, 1.22, .18)
    for z in (-1.25, -2.75): r.table(.72, z, .3, .72, "zell"); r.chair(.72, z + .52, PI, "walnut", "leather"); r.chair(.72, z - .52, 0, "walnut", "leather"); r.lathe("glass", .8, z + .05, [(.028, .9), (.034, 1.02)], 7, tint=S(70, 40, 20))
    with left(r, -.6): r.picture("menu0", .3, 1.5, .95, .66); r.picture("art1", 1.9, 1.55, .8, .55)
    with back(r, .3): r.box("black", .1, 1.2, 1.85, 2.5, .04, .1); r.quad("tv", [(.13, 1.88, .102), (1.17, 1.88, .102), (1.17, 2.47, .102), (.13, 2.47, .102)], k=2.4); r.picture("clock", 1.28, 2.05, .36, .36)
    [r.pendant(.72, 2.0, z, H + .16, "brass", 20, (1, .7, .4)) for z in (-1.25, -2.75)]; [r.pendant(2.0, 2.05, z, H + .16, "brass", 16, (1, .7, .4)) for z in (-1.9, -2.9, -3.9)]; r.meta.update(keeper=(2.42, -3.0, R90 + PI), spot=(1.35, -2.3), seats=[(.72, -.73, PI), (.72, -2.23, PI)])
@shop
def pharmacy(r):
    r.floor("tile_white", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "white" if False else "mint", skirt="green"); med = [f"med{i}" for i in range(8)]
    with back(r, .2):
        for y, h in r.rack(2.7, .5, 2.4, 7, .26, "white", "offwhite"): r.packs(2.7, y, h, .26, med, .1, .17, aspect=.62); r.packs(2.7, y + .1, h - .1, .24, med, .1, .17, aspect=.62)
    for side, z, L in ((left, -.5, 2.6), (right, -3.1, 2.6)):
        with side(r, z):
            for j, (y, h) in enumerate(r.rack(L, .55, 2.2, 5, .28, "white", "offwhite")): r.packs(L, y, h, .28, PK(7, 14, 15, 7), .07, .12, aspect=1.5) if j % 2 else r.bottles(L, y, h, .28, [S(236, 240, 244), S(226, 170, 190), S(160, 206, 220), S(240, 220, 170)], labels=["label7", "label6", "label7"], r=.036)
            r.box("green", 0, L, 2.3, 2.5, 0, .3, hide="b")
    with r.at(.9, -3.45): y = r.counter(1.95, .98, .5, "white", "glass"); r.box("green", .1, 1.85, .5, .6, .5, .506); r.box("black", .25, .7, y + .1, y + .42, .2, .23, hide=""); r.box("iron", .44, .5, y, y + .12, .2, .24); r.packs(1.9, y, .1, .5, med, .1, .14, x=.85, aspect=.6)
    with back(r, 1.2): [r.box("lampg", .4 - a, .4 + a, 2.55 - b, 2.55 + b, .28, .32) for a, b in ((.24, .08), (.08, .24))]
    [r.tube(x, H + .05, z, 1.3, (.93, .98, 1), 30) for x in (.9, 2.2) for z in (-1.3, -3.2)]; r.meta.update(keeper=(1.9, -3.85, 0), spot=(1.7, -2.4))
@shop
def phones(r):
    r.floor("tile_grey", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "sky", skirt="blue")
    with left(r, -.5):
        r.grid("white", (0, .9, .02), (2.9, 0, 0), (0, 1.4, 0), 4, 2)
        for j in range(5):
            for i in range(20): x, y = .09 + i * .14, 1.0 + j * .26; c = S(*r.r.choice([(230, 60, 80), (40, 120, 200), (30, 30, 36), (240, 190, 60), (90, 190, 150), (236, 236, 236), (150, 90, 190)])); r.box(c, x, x + .085, y, y + .17, .05, .065, hide="b"); r.box(tuple(v * .5 for v in c), x + .015, x + .035, y + .12, y + .15, .065, .07, hide="b")
    with right(r, -3.2):
        for j, (y, h) in enumerate(r.rack(2.6, .5, 2.2, 5, .26, "white", "blue")): r.packs(2.6, y, h, .26, [f"phone{i}" for i in range(4)], .1, .14, aspect=2)
    with r.at(.7, -3.3):
        for y, h in r.vitrine(2.2, .6, 1.02, "white", .4): [(r.box("black", x, x + .075, y + .02, y + .17, .3, .315, f"phone{i % 4}"), r.box("white", x + .02, x + .055, y, y + .05, .26, .3)) for i, x in enumerate(np.arange(.12, 2.1, .16))]
    with back(r, .4): r.box("blue", 0, 2.4, 1.55, 2.5, .01, .06); [r.box("black", .1 + i * .78, .74 + i * .78, 1.65, 2.4, .06, .08, f"phone{i}") for i in range(3)]; r.rack(2.3, .4, 1.3, 2, .3, "white"); r.packs(2.3, .4, .4, .3, PK(4, 14, 8), .2, .3)
    with r.at(2.5, -1.5, R90): r.picture("note0", -.9, 1.2, .5, .66)
    [r.box("lampw", .5, 2.7, H + .1, H + .13, z, z + .05) or r.light(1.6, H + .05, z, 2.2, .1, 40, (.86, .94, 1)) for z in (-1.0, -2.4, -3.8)]; r.meta.update(keeper=(1.8, -3.85, 0), spot=(1.5, -2.3))
@shop
def grocery(r):
    r.floor("tile_beige", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "cream")
    allp = PK(0, 1, 2, 3, 5, 8, 9, 11, 12)
    with back(r):
        for j, (y, h) in enumerate(r.rack(2.92, .35, 2.6, 7, .3, "pale", "offwhite")): r.packs(2.92, y, h, .3, allp if j % 3 else PK(6, 7, 14, 15), .09, .17)
    with left(r, -.45):
        for j, (y, h) in enumerate(r.rack(3.6, .5, 2.5, 6, .3, "pale", "offwhite")):
            r.bottles(3.6, y, h, .3, [S(220, 190, 60), S(150, 30, 30), S(60, 120, 60), S(210, 230, 236), S(236, 150, 50)], labels=[f"label{i}" for i in range(6)], r=.037) if j in (0, 3) else r.jars(3.6, y, h, .3, [S(190, 60, 40), S(120, 130, 50), S(220, 160, 60), S(90, 50, 36)], .13) if j == 2 else r.packs(3.6, y, h, .3, allp, .09, .16)
    with right(r, -1.55): r.box("white", 0, .7, .16, 2.1, .02, .62, hide="bd"); r.box("lampw", .06, .64, .42, 1.8, .6, .605); r.box("red", 0, .7, 1.84, 2.1, .62, .63, "label2"); r.block(0, .7, 0, .62, 2.1); [(r.box("steel", .05, .65, .44 + j * .33, .45 + j * .33, .5, .66), r.bottles(.68, .45 + j * .33, .3, .72, [S(170, 20, 26), S(246, 140, 30), S(40, 130, 60), S(200, 224, 236)], .09, .085, ["label0", "label1", "label2", "label4"], .034)) for j in range(4)]
    with r.at(1.7, -3.35): y = r.counter(1.36, .95, .5, "wood", "steel"); r.box("steel", .15, .5, y, y + .1, .1, .42); r.box("steel", .18, .47, y + .12, y + .135, .12, .4); r.box("black", .2, .45, y + .03, y + .09, .42, .425); [r.lathe("glass", .68 + i * .2, .2, [(.08, y), (.09, y + .2), (.07, y + .24)], 8, "red", tint=S(*c)) for i, c in enumerate(((230, 90, 90), (240, 200, 80), (110, 190, 120)))]
    with right(r, -3.2):
        for i in range(4): r.box("wood", i * .4, i * .4 + .38, .16, .5, .04, .5, hide="bd"); r.heap(("fruit_o", "fruit_r", "fruit_g", "fruit_y")[i], i * .4 + .19, .44, .27, .36, .44, .042, 2)
        r.block(0, 1.6, 0, .5, .7)
    for i in range(11): x = .5 + i * .2; r.cush(f"pack{(10, 5, 11)[i % 3]}", x, x + .17, 2.2, 2.46, -1.0 - .02, -.97, .012, ""); r.rod("iron", (x + .085, 2.46, -1), (x + .085, 2.62, -1), .003, 3)
    r.rod("iron", (X0, 2.62, -1), (X1, 2.62, -1), .008, 4); [r.tube(1.6, H + .05, z, 1.3, (1, .97, .9), 42) for z in (-1.5, -3.4)]; r.meta.update(keeper=(2.5, -3.75, 0), spot=(2.2, -2.5))
@shop
def barber(r):
    r.floor("tile_black", X0, X1, -D, -.05, alt="tile_white"); r.shell(X0, X1, D, H, "teal", skirt="blackwood")
    with left(r, -.7):
        r.box("blackwood", 0, 3.1, .86, .95, .02, .36, hide="b"); r.block(0, 3.1, 0, .36, 1)
        for i in range(2): x = .1 + i * 1.55; r.box("brass", x, x + 1.3, 1.15, 2.25, .01, .03, hide="b"); r.grid("mirror", (x + .04, 1.19, .034), (1.22, 0, 0), (0, 1.02, 0), 3, 2); [r.lathe("lamp", x + .1 + q * .22, .07, [(.03, 2.3), (.045, 2.34), (.03, 2.38)], 7) for q in range(6)]; r.light(x + .65, 2.32, .14, 1.2, .1, 14, (1, .84, .62)); r.bottles(x + .9, .95, .26, .2, [S(200, 70, 100), S(60, 130, 150), S(230, 200, 130), S(40, 40, 46)], x + .15, .1, ["label7"], .03); r.lathe("glass", x + 1.0, .2, [(.045, .95), (.05, 1.08)], 8, tint=S(110, 170, 200)); [r.rod("black", (x + .98 + q * .015, 1.05, .2), (x + .95 + q * .03, 1.2, .2), .006, 3) for q in range(4)]
    for z in (-1.45, -3.0):                                   # the chairs
        with r.at(1.28, z, -PI / 2): r.lathe("chrome", 0, 0, [(.3, .16), (.28, .2), (.06, .24), (.06, .5)], 12, False); r.cush("blackleather", -.28, .28, .5, .66, -.26, .3, .05, ""); r.cush("blackleather", -.27, .27, .68, 1.28, -.34, -.2, .05, ""); r.cush("red", -.13, .13, 1.3, 1.5, -.32, -.22, .04, ""); [r.cush("blackleather", s_ * .34 - .05, s_ * .34 + .05, .76, .84, -.24, .2, .025, "") or r.rod("chrome", (s_ * .34, .6, -.1), (s_ * .34, .77, -.1), .016) for s_ in (-1, 1)]; r.box("chrome", -.18, .18, .26, .29, .36, .56); r.rod("chrome", (0, .46, .1), (0, .28, .42), .025); r.block(-.33, .33, -.34, .34, 1.1)
    with right(r, -3.6): r.box("chrome", 0, 2.0, .3, .34, .08, .6); [r.cush("leather", i * .67 + .01, i * .67 + .65, .34, .56, .06, .66, .05, "") or r.cush("leather", i * .67 + .01, i * .67 + .65, .56, 1.0, .03, .2, .05, "") for i in range(3)]; r.block(0, 2.0, 0, .66, .7); r.picture("cuts", .15, 1.45, 1.0, .7, frame="blackwood"); r.picture("note1", 1.4, 1.5, .4, .54)
    with right(r, -1.2): r.box("walnut", 0, .5, .16, .62, .05, .5); r.quad("book1", [(.1, .622, .4), (.32, .622, .4), (.32, .622, .12), (.1, .622, .12)]); r.block(0, .5, 0, .5, .7)
    with back(r, .9): r.box("white", 0, .6, .86, 1.0, .02, .5); r.box("blackleather", .05, .55, .92, 1.01, .3, .5); r.box("blackwood", 0, .6, .16, .86, .02, .3); r.rod("chrome", (.3, 1.0, .1), (.3, 1.24, .12), .014); r.rack(.9, 1.5, 2.3, 2, .2, "blackwood", base=False, sides=False); r.block(0, .6, 0, .5, 1)
    [r.pendant(1.9, 2.3, z, H + .16, "iron", 26, (1, .86, .66), .15) for z in (-1.2, -2.5, -3.8)]; r.meta.update(keeper=(1.95, -2.2, -PI / 2), spot=(2.0, -1.1), seats=[(2.6, -2.6, -PI / 2)])
@shop
def fabrics(r):
    r.floor("parquet", X0, X1, -D, -.05, .5); r.shell(X0, X1, D, H, "pink", skirt="walnut"); C = [f"cloth{i}" for i in range(8)]
    for side, z, L in ((left, -.5, 3.9), (right, -4.4, 3.9)):
        with side(r, z):
            for j, (y, h) in enumerate(r.rack(L, .32, 2.55, 3, .36, "walnut", "pale")):
                if j == 1:
                    x = .07
                    while x < L - .05: w = r.r.uniform(.045, .06); c = r.r.choice(C); r.lathe(c, x, .2, [(w, y), (w, y + h * .93)], 7, "white", r.r.uniform(.85, 1.1)); x += w * 2 + .008
                else: r.folded(L, y, h * .92, .36, C, .33)
    with r.at(1.2, -2.9): y = r.counter(.9, .88, 1.1, "walnut", "pale"); r.cush("cloth3", .1, .8, y, y + .03, .2, 1.12, .01, ""); r.quad("cloth3", [(.1, y - .5, 1.15), (.8, y - .5, 1.15), (.8, y + .02, 1.13), (.1, y + .02, 1.13)]); r.lathe("cloth1", .45, .2, [(.06, y), (.06, y + .12)], 8); r.rod("brass", (.1, y + .04, .1), (.8, y + .04, .1), .008)
    with back(r, .6):
        for i in range(4):                                   # cloth hung up in folds
            for q in range(5): x = .05 + i * .5 + q * .09; r.quad(C[(i * 3 + 2) % 8], [(x, .5, .1 + .05 * (q % 2)), (x + .09, .5, .1 + .05 * ((q + 1) % 2)), (x + .09, 2.5, .1 + .05 * ((q + 1) % 2)), (x, 2.5, .1 + .05 * (q % 2))], [(q / 5, 0), ((q + 1) / 5, 0), ((q + 1) / 5, 3), (q / 5, 3)] if False else [(q / 5, 0), ((q + 1) / 5, 0), ((q + 1) / 5, 1), (q / 5, 1)])
        r.rod("brass", (0, 2.52, .12), (2.1, 2.52, .12), .014)
    r.pendant(1.6, 2.2, -1.3, H + .16, "brass", 34, r=.16); r.pendant(1.6, 2.2, -2.5, H + .16, "brass", 34, r=.16); r.tube(1.6, H + .05, -3.9, 1.2, (1, .9, .78), 30); r.meta.update(keeper=(1.65, -3.5, 0), spot=(1.6, -1.35))
@shop
def snack(r):
    r.floor("tile_grey", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "cream", dado=("glaze_white", 1.5, "red"), skirt=None)
    with back(r, .2): r.picture("menu1", .15, 1.85, 1.15, .78, .05, "iron"); r.picture("menu0", 1.5, 1.85, 1.1, .76, .05, "iron"); r.box("steel", 0, 2.7, .16, 1.0, .02, .55, hide="bd"); r.box("iron", .3, 1.1, 1.0, 1.06, .08, .5); [r.rod("iron", (.34 + i * .07, 1.07, .1), (.34 + i * .07, 1.07, .48), .006, 3) for i in range(11)]; [r.cush("cookie", .38 + (i % 4) * .18, .5 + (i % 4) * .18, 1.075, 1.1, .14 + (i // 4) * .16, .24 + (i // 4) * .16, .01) for i in range(8)]; r.box("steel", .2, 1.2, 1.65, 1.75, .02, .6)
    with back(r, 1.9): r.rod("steel", (.2, 1.02, .3), (.2, 1.78, .3), .012); r.lathe("bread", .2, .3, [(.06, 1.1), (.1, 1.2), (.15, 1.45), (.17, 1.62), (.1, 1.68)], 10, k=.8); r.box("lampr", .02, .38, 1.1, 1.66, .05, .07); r.box("steel", -.02, .42, 1.0, 1.72, .02, .05); r.bottles(.95, 1.0, .25, .3, [S(200, 30, 34), S(240, 190, 40), S(240, 236, 220)], .58, .1, None, .034)
    with r.at(.7, -3.2):
        for y, h in r.vitrine(2.3, .6, 1.0, "red", .45, 0, "steel"): [(r.box("steel", .06 + i * .32, .34 + i * .32, y, y + .05, .08, .52), r.heap(c, .2 + i * .32, y + .04, .3, .26, .4, .034, 2, 5)) for i, c in enumerate(("fruit_r", "fruit_g", "olive", "fruit_y", "cookie", "bread2", "fruit_o"))]
    for z in (-1.2, -2.25):
        r.box("white", .2, .95, .86, .9, z - .3, z + .3); r.rod("iron", (.6, .16, z), (.6, .86, z), .03); r.block(.2, .95, z - .3, z + .3, .9); r.chair(1.2, z, -PI / 2, "red"); r.bottles(.5, .9, .22, .07, [S(200, 30, 34), S(240, 190, 40)], .32, .07, None, .025) if False else None; [r.lathe(c, .32 + i * .08, z, [(.025, .9), (.028, 1.02), (.008, 1.08)], 6) for i, c in enumerate(("red", "gold"))]
    with right(r, -2.3): r.box("white", 0, .65, .16, 1.95, .02, .6, hide="bd"); r.box("lampw", .05, .6, .4, 1.7, .59, .596); r.box("blue", 0, .65, 1.72, 1.95, .6, .605, "label0"); [r.bottles(.64, .42 + j * .32, .3, .7, [S(170, 20, 26), S(246, 140, 30), S(40, 130, 60)], .08, .085, ["label2", "label1"], .033) for j in range(4)]; r.block(0, .65, 0, .6, 2)
    [r.tube(1.6, H + .05, z, 1.4, (1, .98, .94), 44) for z in (-1.4, -3.5)]; r.meta.update(keeper=(1.9, -3.75, 0), spot=(1.8, -2.2), seats=[(1.2, -1.2, -PI / 2), (1.2, -2.25, -PI / 2)])
@shop
def library(r):
    r.floor("parquet", X0, X1, -D, -.05, .5); r.shell(X0, X1, D, H, "cream", skirt="walnut")
    for side, z, L in ((left, -.9, 3.5), (right, -4.4, 2.6)):
        with side(r, z):
            for j, (y, h) in enumerate(r.rack(L, .3, 2.6, 7, .28, "walnut", "dark")): r.books(L, y, h, .28)
    with back(r, .4):
        for j, (y, h) in enumerate(r.rack(2.3, .3, 2.6, 7, .28, "walnut", "dark")): r.packs(2.3, y, h, .2, [f"book{i}" for i in range(8)], .17, .2, aspect=1.4) if j in (3, 4) else r.books(2.3, y, h, .28)
    with right(r, -1.7):
        for j in range(4): r.box("wood", 0, 1.1, .55 + j * .36, .58 + j * .36, .02, .2, hide="b"); r.packs(1.1, .58 + j * .36, .3, .2, [f"book{i}" for i in range(8)], .16, .2, aspect=1.5)
        r.block(0, 1.1, 0, .25, 2)
    with r.at(.95, -2.6): r.box("walnut", 0, 1.0, .16, .8, 0, .7, hide="d"); [(r.cush(f"book{(i * 3 + q) % 8}", .05 + (i % 4) * .24, .24 + (i % 4) * .24, .8 + q * .025, .823 + q * .025, .04 + (i // 4) * .33, .31 + (i // 4) * .33, .004, "d")) for i in range(8) for q in range(r.r.randint(1, 6))]; r.block(0, 1, 0, .7, 1)
    with r.at(1.55, -3.75): y = r.counter(1.3, .95, .45, "wood"); r.box("black", .1, .5, y + .08, y + .36, .15, .18); r.box("iron", .27, .33, y, y + .1, .14, .2); r.lathe("blue", .9, .2, [(.04, y), (.045, y + .1)], 7); [r.rod("gold", (.9, y + .05, .2), (.87 + q * .02, y + .2, .18 + q * .01), .004, 3) for q in range(4)]
    for i, c in enumerate((S(200, 50, 60), S(40, 90, 170), S(50, 50, 60))): x = .7 + i * .5; r.cush(c, x, x + .32, 2.05, 2.45, -1.0, -.82, .06, ""); r.cush(c, x + .04, x + .28, 2.08, 2.26, -.84, -.76, .03, "", k=.75)
    r.pendant(1.0, 2.25, -1.9, H + .16, "brass", 30, r=.15); r.pendant(2.1, 2.25, -2.9, H + .16, "brass", 30, r=.15); r.tube(1.6, H + .05, -3.6, 1.2, (1, .92, .8), 26); r.meta.update(keeper=(2.3, -4.05, 0), spot=(2.2, -2.9))
@shop
def jeweller(r):
    r.floor("tile_black", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "dark", "cream", dado=("tile_black", 1.0, "gold"), skirt=None); gold = ["gold", "brass", "gold"]
    def bust(x, y, z, h=.26, c="cream"):
        r.lathe(c, x, z, [(.05, y), (.085, y + h * .5), (.03, y + h * .85), (.03, y + h)], 8, True)
        for k_ in (.55, .68): a = np.linspace(.35, PI - .35, 6); p = [(x + .088 * (1.2 - k_ * .35) * math.cos(t), y + h * (k_ + .2) - .09 * math.sin(t), z + .05 + .03 * math.sin(t)) for t in a]; [r.rod("gold", u, v, .006, 3) for u, v in zip(p, p[1:])]
    for side, z, L in ((left, -.5, 2.6), (right, -3.1, 2.6)):
        with side(r, z):
            for y, h in r.vitrine(L, .48, 1.0, "blackwood", .4, 0, "gold"): [r.cush(S(120, 20, 34) if i % 2 else S(236, 228, 210), .05 + i * .32, .33 + i * .32, y, y + .06, .08, .42, .02, "") or [r.lathe(r.r.choice(gold), .1 + i * .32 + (q % 4) * .06, .15 + (q // 4) * .1, [(.018, y + .06), (.022, y + .075), (.01, y + .08)], 6) for q in range(12)] for i in range(int(L / .32))]
            for i in range(3): x = .1 + i * .85; r.box("gold", x - .03, x + .73, 1.37, 2.23, .01, .03); r.box(S(70, 14, 26), x, x + .7, 1.4, 2.2, .03, .05); [bust(x + .18 + q * .34, 1.5, .12, .3) for q in range(2)]; r.box("glass", x, x + .7, 1.47, 1.49, .05, .22); r.box("glass", x, x + .7, 1.86, 1.875, .05, .2); [r.lathe("gold", x + .08 + q * .13, .12, [(.035, 1.88), (.04, 1.9), (.035, 1.92)], 8, False) for q in range(5)]; r.box("lamp", x + .1, x + .6, 2.17, 2.19, .06, .12); r.light(x + .35, 2.15, .16, .5, .06, 7, (1, .84, .58))
    with r.at(.9, -3.5):
        for y, h in r.vitrine(1.9, .5, 1.02, "blackwood", .42, 0, "gold"): [bust(.2 + i * .3, y, .24, .24, "cream" if i % 2 else S(120, 20, 34)) for i in range(6)]
    with back(r, .7): r.box("iron", 0, .9, .16, 1.5, .02, .5, hide="bd"); r.lathe("chrome", .45, .5, [(.0, .9), (.08, .9)], 8) if False else r.box("chrome", .38, .52, .78, .92, .5, .54); r.picture("clock", 1.15, 1.75, .44, .44, frame="gold"); r.box("gold", -.1, .9, 2.1, 2.12, .01, .03)
    r.rug("rug0", 1.6, -1.9, 1.1, 1.9); [r.lathe("lamp", x, z, [(.05, H + .13), (.05, H + .155)], 8) or r.light(x, H + .1, z, .12, .12, 12, (1, .86, .62)) for x in (.9, 1.6, 2.3) for z in (-.9, -2.0, -3.1)]; r.pendant(1.6, 2.25, -2.0, H + .16, "gold", 24, (1, .84, .6), .2); r.meta.update(keeper=(1.85, -3.85, 0), spot=(1.6, -2.6))
@shop
def pastry(r):
    r.floor("ctile0", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "pink", dado=("glaze_cream", .9, "whitewood"))
    def pyramid(x, y, z, c, k=.1):
        r.lathe("chrome", x, z, [(k * 1.25, y), (k * 1.3, y + .012)], 12)
        for l in range(4): n = [7, 5, 3, 1][l]; R = [k, k * .68, k * .36, 0][l]; [r.lathe(c, x + R * math.cos(q * 6.283 / n), z + R * math.sin(q * 6.283 / n), [(.034, y + .012 + l * .035), (.02, y + .05 + l * .035)], 5, True, r.r.uniform(.9, 1.15)) for q in range(n)]
    with r.at(.55, -3.1):
        for j, (y, h) in enumerate(r.vitrine(2.5, .7, 1.25, "white", .42, 1, "gold")):
            for i in range(8): x = .2 + i * .3; (r.lathe("white", x, .36, [(.12, y), (.13, y + .01)], 12), r.lathe(f"cake{(i * 3) % 4}", x, .36, [(.11, y + .01), (.11, y + .11)], 12, "white" if i % 2 else "pink"), [r.lathe("red", x + .07 * math.cos(q * 1.05), .36 + .07 * math.sin(q * 1.05), [(.014, y + .11), (.016, y + .125), (.004, y + .14)], 5) for q in range(6)]) if j == 0 else pyramid(x, y, .34, ("cookie", "gold", "bread2", "walnut")[i % 4])
    with left(r, -.6):
        for j, (y, h) in enumerate(r.rack(2.1, .8, 2.3, 4, .34, "whitewood", "cream")): [pyramid(.2 + i * .34, y, .18, ("bread2", "cookie", "gold", "fruit_y", "walnut")[(i + j) % 5]) for i in range(6)]
    with back(r, .4):
        for y, h in r.rack(2.3, 1.1, 2.3, 3, .25, "whitewood", "cream"): [r.box(S(*c), .06 + i * .28, .3 + i * .28, y, y + h * .62, .03, .22, hide="bd") or r.box("gold", .16 + i * .28, .19 + i * .28, y, y + h * .63, .03, .224, hide="bd") for i, c in enumerate([(236, 190, 196), (250, 240, 226), (150, 60, 70), (210, 226, 216)] * 2)]
    with right(r, -2.3): r.picture("art2", .1, 1.5, .8, .55, frame="gold"); r.table(.75, .5, .28, .72, "tile_white" if False else "white"); r.teaset(.75, .88, .5)
    r.chair(2.1, -1.0, PI, "whitewood", "cloth7"); [r.pendant(x, 2.1, -1.5, H + .16, "gold", 24, (1, .84, .66), .13) for x in (1.0, 2.2)]; r.tube(1.6, H + .05, -3.3, 1.6, (1, .92, .82), 44); r.meta.update(keeper=(1.8, -3.65, 0), spot=(1.7, -2.0))
@shop
def hardware(r):
    r.grid("conc", (X0, .16, -.05), (X1 - X0, 0, 0), (0, 0, .05 - D), 5, 8); r.shell(X0, X1, D, H, "conc", "conc", skirt=None); cols = [S(206, 44, 36), S(36, 92, 160), S(236, 176, 36), S(44, 120, 74), S(236, 236, 230)]
    with left(r, -.5):
        r.grid("pale", (0, 1.1, .02), (3.8, 0, 0), (0, 1.5, 0), 6, 3)
        for i in range(24): x = .1 + i * .155; h = r.r.uniform(.26, .42); c = r.r.choice(cols); r.box(c if i % 2 else "wood", x - .013, x + .013, 2.45 - h, 2.45, .05, .075, hide="b"); [r.box("steel", x - .055, x + .055, 2.45 - h - .07, 2.45 - h, .04, .09), r.box("steel", x - .03, x + .03, 2.4 - h - .12, 2.46 - h, .05, .07), r.rod("steel", (x, 2.44 - h, .06), (x, 2.3 - h, .06), .008, 4)][0] if i % 3 else r.rod("steel", (x, 2.44 - h, .06), (x, 2.3 - h, .06), .008, 4)
        for i in range(9): a = np.linspace(0, 2 * PI, 11); c = r.r.choice(cols); [[r.rod(c, (.25 + i * .42 + R * math.cos(u), 1.5 + R * math.sin(u), .07 + R * .2), (.25 + i * .42 + R * math.cos(v), 1.5 + R * math.sin(v), .07 + R * .2), .012, 3) for u, v in zip(a, a[1:])] for R in (.16, .125)]
        for i in range(10): x = .18 + i * .37; [r.lathe("white", x, z, [(.12, .16 + q * .3), (.14, .42 + q * .3)], 9, r.r.choice(cols) if False else "steel", wrap=(0, f"label{r.r.randrange(8)}")) for z in (.2,) for q in range(2)]
        r.block(0, 3.8, 0, .36, 1)
    with right(r, -4.4):
        for j, (y, h) in enumerate(r.rack(2.7, .4, 2.5, 6, .32, "iron")): r.packs(2.7, y, h, .32, [S(150, 110, 70)] if False else PK(6, 12, 7), .14, .26, side="wood") if j % 2 else [r.lathe(r.r.choice(cols), .12 + i * .2, .18, [(.075, y), (.08, y + h * .8)], 8, "steel") for i in range(13)]
    with right(r, -1.5):
        for i in range(3): r.lathe("blue", .2 + i * .36, .25, [(.14, .16), (.165, .22), (.165, .62), (.1, .72), (.05, .74)], 10); r.lathe("steel", .2 + i * .36, .25, [(.1, .74), (.1, .8)], 8, False)
        r.block(0, 1.1, 0, .45, .8)
    with back(r, .3): [r.rod("wood" if i % 2 else "steel", (.1 + i * .09, .16, .3), (.14 + i * .09, 2.3, .06), .016, 5) for i in range(9)]; [r.lathe(cols[i % 4], .2 + i * .2, .3, [(.001, .18), (.09, .2), (.04, .42)], 6) for i in range(3)]; r.block(0, .9, 0, .35, 2)
    with r.at(1.35, -3.5): y = r.counter(1.3, .95, .5, "greenwood", "steel"); r.box("iron", .15, .45, y, y + .12, .15, .4); r.packs(1.3, y, .14, .4, PK(6, 7), .1, .14, x=.7)
    [r.tube(1.6, H + .05, z, 1.2, (.95, 1, .96), 36) for z in (-1.3, -3.3)]; r.meta.update(keeper=(2.0, -3.9, 0), spot=(1.8, -2.5))
@shop
def spices(r):
    r.floor("ctile2", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "ochre", "wood", dado=("zell", 1.1, "walnut")); sp = [S(206, 84, 24), S(236, 176, 30), S(150, 40, 26), S(116, 76, 36), S(96, 116, 44), S(236, 214, 160), S(180, 110, 50), S(90, 50, 40)]
    def sack(x, z, c, h=.5, R=.2): r.lathe("offwhite", x, z, [(R * .9, .16), (R * 1.06, .16 + h * .5), (R * .98, .16 + h)], 10, False, r.r.uniform(.8, .95)); r.lathe("offwhite", x, z, [(R * 1.05, .13 + h), (R * 1.1, .18 + h), (R * .95, .2 + h)], 10, False, .8); r.lathe(c, x, z, [(R * .97, .17 + h), (R * .5, .17 + h + R * .62), (.001, .17 + h + R)], 12, False)
    for i in range(5): sack(X0 + .24, -.62 - i * .46, sp[i], .5); i < 4 and sack(X0 + .62, -.85 - i * .46, sp[(i + 4) % 8], .36, .17)
    r.block(X0, X0 + .84, -2.75, -.4, .8)
    for i in range(5): sack(X1 - .24, -.62 - i * .46, sp[(i + 3) % 8], .5)
    r.block(X1 - .46, X1, -2.75, -.4, .8)
    for side, z, L in ((left, -.5, 3.9), (right, -4.4, 3.9)):
        with side(r, z): [r.box("walnut", 0, L, y - .03, y, 0, .2, hide="b") or r.jars(L, y, .3, .2, sp, .14, .052) for y in (1.5, 1.86, 2.22)]
    with back(r):
        for j, (y, h) in enumerate(r.rack(2.92, .5, 2.5, 6, .26, "walnut", "dark")): r.jars(2.92, y, h, .26, sp, .13) if j % 2 else [r.cush("offwhite", .05 + i * .24, .26 + i * .24, y, y + h * .6, .04, .24, .04, "d") or r.quad(sp[(i + j) % 8], [(.1 + i * .24, y + h * .15, .243), (.21 + i * .24, y + h * .15, .243), (.21 + i * .24, y + h * .45, .243), (.1 + i * .24, y + h * .45, .243)]) for i in range(12)]
    with r.at(.95, -3.3): y = r.counter(1.5, .9, .5, "walnut", "copper"); r.lathe("brass", .35, .25, [(.1, y), (.02, y + .03), (.02, y + .32)], 8, False); [r.lathe("copper", .35 + s_ * .2, .25, [(.02, y + .08), (.1, y + .12)], 10, False) or r.rod("brass", (.35, y + .32, .25), (.35 + s_ * .2, y + .3, .25), .006, 3) or r.rod("brass", (.35 + s_ * .2, y + .3, .25), (.35 + s_ * .2, y + .12, .25), .003, 3) for s_ in (-1, 1)]; [r.lathe("terracotta", .85 + i * .25, .2, [(.06, y), (.1, y + .05)], 9, sp[i] if False else "gold") for i in range(2)]
    for i in range(7): x = .5 + i * .36; [r.lathe(("red", "offwhite", "leaf")[i % 3], x + .03 * math.sin(q * 2), -1.1 + .03 * math.cos(q * 2), [(.012, 2.62 - q * .07), (.034, 2.65 - q * .07), (.01, 2.69 - q * .07)], 5) for q in range(7)]
    r.rod("walnut", (X0, 2.72, -1.1), (X1, 2.72, -1.1), .02); [r.pendant(x, 2.1, z, H + .16, "copper", 24, (1, .74, .44), .13) for x, z in ((1.0, -1.7), (2.1, -1.7), (1.6, -3.0))]; r.meta.update(keeper=(1.7, -3.75, 0), spot=(1.7, -2.5))
@shop
def slippers(r):
    r.floor("ctile1", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "cream", "wood", skirt="walnut"); C = [S(232, 186, 40), S(196, 40, 48), S(238, 232, 216), S(40, 92, 150), S(150, 88, 44), S(48, 44, 42), S(60, 132, 88), S(222, 120, 50), S(204, 90, 140)]
    def belgha(x, y, z, c):                                   # soft leather slipper, toe up
        for s_ in (-.045, .045): p = [(x + s_ - .036, y, z), (x + s_ + .036, y, z), (x + s_ + .042, y + .17, z + .05), (x + s_, y + .25, z + .07), (x + s_ - .042, y + .17, z + .05)]; r.quad(c, [p[0], p[1], p[2], p[4]]); r.quad(c, [p[4], p[2], p[3]], k=1.05); q = [(a, b, e + .035) for a, b, e in p]; r.quad(c, [q[4], q[2], q[3]], k=1.12); r.quad(c, [(x + s_ - .04, y + .1, z + .06), (x + s_ + .04, y + .1, z + .06), q[2], q[4]], k=1.1); r.quad(c, [p[2], q[2], q[3], p[3]], k=.9) or r.quad(c, [q[4], p[4], p[3], q[3]], k=.9)
    for side, z, L in ((left, -.5, 3.9), (right, -4.4, 3.9)):
        with side(r, z):
            r.grid("pale", (0, .95, .015), (L, 0, 0), (0, 1.75, 0), 7, 3)
            for j in range(6):
                r.box("walnut", 0, L, .98 + j * .29, 1.0 + j * .29, .015, .07, hide="b")
                for i in range(int(L / .2)): belgha(.12 + i * .2, 1.0 + j * .29, .03, C[(i // 2 + j * 2 + (i * j) % 3) % 9])
            [r.cush("leather" if i % 3 else "red", .1 + i * .52, .56 + i * .52, .16, .52, .06, .5, .11, "", k=r.r.uniform(.8, 1.2)) for i in range(7)]; r.block(0, L, 0, .5, .6)
    with back(r, .5):
        r.rod("brass", (0, 2.4, .2), (2.2, 2.4, .2), .014)
        for i in range(6): x = .15 + i * .36; c = S(*[(126, 70, 38), (90, 46, 28), (170, 110, 64)][i % 3]); r.cush(c, x - .14, x + .14, 1.55, 1.9, .1, .22, .04, ""); r.cush(c, x - .13, x + .13, 1.72, 1.91, .2, .25, .02, "", k=.8); r.rod(c, (x - .12, 1.88, .16), (x, 2.4, .2), .008, 3); r.rod(c, (x + .12, 1.88, .16), (x, 2.4, .2), .008, 3)
        y = r.counter(2.2, .9, .5, "walnut", "pale"); r.folded(1.5, y, .24, .45, ["leather", "red", "leather"], .36)
    r.rug("rug2", 1.6, -1.9, 1.3, 2.1); [r.pendant(1.6, 2.15, z, H + .16, "brass", 32, (1, .78, .5), .15) for z in (-1.2, -2.6)]; r.tube(1.6, H + .05, -3.8, 1.1, (1, .88, .7), 24); r.meta.update(keeper=(2.55, -3.4, -PI / 2) if False else (1.6, -3.6, 0), spot=(1.6, -2.4))
@shop
def shoes(r):
    r.floor("tile_grey", X0, X1, -D, -.05); r.shell(X0, X1, D, H, "white" if False else "ceil", "dark", skirt="black")
    def sneaker(x, y, z, i): c = [S(34, 38, 50), S(236, 236, 234), S(180, 30, 40), S(60, 110, 80)][i % 4]; r.cush("white", x - .125, x + .125, y, y + .03, z - .045, z + .045, .012, ""); r.quad(f"shoe{i % 4}", [(x - .12, y + .02, z + .047), (x + .12, y + .02, z + .047), (x + .0, y + .11, z + .03), (x - .11, y + .11, z + .03)], [(0, .2), (1, .2), (.55, 1), (0, 1)]); r.quad(c, [(x + .12, y + .03, z + .04), (x + .12, y + .03, z - .04), (x + .0, y + .11, z - .03), (x + .0, y + .11, z + .03)]); r.quad("black", [(x + .0, y + .11, z + .03), (x + .0, y + .11, z - .03), (x - .11, y + .11, z - .03), (x - .11, y + .11, z + .03)])
    for side, z, L in ((left, -.5, 3.8), (right, -4.3, 3.8)):
        with side(r, z):
            for j in range(5): y = .75 + j * .36; r.box("pale", .05, L - .05, y - .03, y, .01, .24, hide="b"); r.box("lampw", .05, L - .05, y - .04, y - .03, .2, .22, hide="b"); [sneaker(.25 + i * .34, y, .13, i * 3 + j) for i in range(10)]; r.light(L / 2, y - .05, .2, L, .04, 5, (1, .96, .9))
            [r.box(S(*[(200, 60, 40), (40, 40, 46), (230, 230, 226), (40, 90, 170)][(i + q) % 4]), .08 + i * .36, .4 + i * .36, .16 + q * .13, .285 + q * .13, .03, .24, hide="bd") for i in range(10) for q in range(3 - i % 2)]; r.block(0, L, 0, .28, 2)
    with r.at(1.25, -2.5): r.cush("blackleather", 0, .7, .4, .56, 0, 1.3, .05, ""); [r.rod("chrome", (x, .16, z), (x, .42, z), .018) for x in (.08, .62) for z in (.1, 1.2)]; r.block(0, .7, 0, 1.3, .6)
    with r.at(.9, -3.7): y = r.counter(1.5, .98, .5, "black", "white"); r.box("black", .2, .6, y + .06, y + .34, .2, .22); r.box("iron", .37, .43, y, y + .08, .19, .24); sneaker(1.1, y, .3, 2)
    with back(r, .5): r.box("red", 0, 2.1, 1.7, 2.4, .01, .05); [r.box("lampw", .2 + i * .36, .46 + i * .36, 2.0, 2.06, .05, .07) for i in range(5)]; r.picture("note0", .8, 1.0, .45, .6)
    [r.box("lampw", x, x + .05, H + .1, H + .13, -4.3, -.5) or r.light(x, H + .06, -2.4, .1, 3.6, 46, (.94, .97, 1)) for x in (.95, 2.2)]; r.meta.update(keeper=(1.7, -4.1, 0), spot=(1.65, -2.9), seats=[(1.6, -1.9, 0)])

# ------------------------------------------------------------------ homes. The street door is at x = 1.6, 1.5 m wide
DOOR = [(.84, 2.36, 2.95)]
def curtain(r, x, w, y0, y1, c="white", day=True):
    """window with net curtain on the current wall; the daylight behind it is painted on"""
    if day: r.grid("daylight", (x, y0, .02), (w, 0, 0), (0, y1 - y0, 0), 2, 2, k=.85); r.box("whitewood", x - .05, x + w + .05, y0 - .05, y0, 0, .1, hide="b"); [r.box("whitewood", a - .025, a + .025, y0, y1, .02, .05, hide="b") for a in (x, x + w / 2, x + w)]; r.light(x + w / 2, (y0 + y1) / 2, .25, w, y1 - y0, 16, (.86, .93, 1), False)
    for s_ in (0, 1):
        for q in range(4): a = (x - .22 if s_ == 0 else x + w - .18) + q * .1; r.quad(c, [(a, .3, .1 + .045 * (q % 2)), (a + .1, .3, .1 + .045 * ((q + 1) % 2)), (a + .1, y1 + .15, .1 + .045 * ((q + 1) % 2)), (a, y1 + .15, .1 + .045 * (q % 2))], [(q / 4, 0), ((q + 1) / 4, 0), ((q + 1) / 4, 1), (q / 4, 1)] if c not in M else None)
    r.rod("brass", (x - .28, y1 + .16, .12), (x + w + .28, y1 + .16, .12), .016)
def kitchen(r, L, top="tile_black", front="whitewood", hood=True):
    r.box(front, 0, L, .24, 1.0, .02, .58, hide="bd"); r.box("iron", 0, L, .16, .24, .02, .52, hide="bd"); [r.box(top, i * L / max(1, round(L / .6)), (i + 1) * L / max(1, round(L / .6)), 1.0, 1.04, 0, .62, hide="blr") for i in range(max(1, round(L / .6)))]; n = round(L / .5); [r.box("steel", (i + .78) * L / n, (i + .84) * L / n, .72, .9, .58, .6) or r.box("iron", (i + 1) * L / n - .004, (i + 1) * L / n + .004, .24, 1.0, .579, .583) for i in range(n)]; r.grid("glaze_white", (0, 1.04, .012), (L, 0, 0), (0, .5, 0), round(L / .17), 3); r.block(0, L, 0, .62, 1.1)
    r.box("black", .2, .78, 1.04, 1.05, .08, .54); [r.lathe("iron", .34 + (q % 2) * .3, .2 + (q // 2) * .22, [(.08, 1.05), (.085, 1.065)], 8) for q in range(4)]; r.lathe("steel", .34, .2, [(.1, 1.07), (.11, 1.24)], 10, "chrome"); r.lathe("terracotta", .64, .42, [(.12, 1.07), (.14, 1.13), (.11, 1.16), (.03, 1.34), (.035, 1.38)], 10)
    r.box("steel", L * .55, L * .55 + .5, 1.035, 1.045, .1, .5); r.rod("chrome", (L * .55 + .25, 1.04, .1), (L * .55 + .25, 1.32, .1), .014); r.rod("chrome", (L * .55 + .25, 1.32, .1), (L * .55 + .25, 1.28, .3), .012)
    r.rack(L, 1.62, 2.3, 2, .3, front, base=False); r.jars(L, 1.62, .3, .3, [S(206, 84, 24), S(236, 214, 160), S(150, 40, 26), S(96, 116, 44)], .17); r.packs(L, 1.96, .3, .3, PK(0, 1, 2, 3, 9, 12), .1, .16); r.fruit = [r.lathe(c, L - .35 + .07 * math.cos(q * 2.1), .3 + .07 * math.sin(q * 2.1), [(.02, 1.06), (.045, 1.1), (.02, 1.14)], 6) for q, c in enumerate(("fruit_o", "fruit_r", "fruit_g"))]
def fridge(r, x): r.cush("white", x, x + .62, .18, 1.95, .03, .66, .025, "bd"); r.box("iron", x, x + .62, 1.3, 1.31, .655, .663); [r.box("chrome", x + .05, x + .07, a, b, .66, .7) for a, b in ((.9, 1.25), (1.36, 1.62))]; r.block(x, x + .62, 0, .66, 2)
@home
def salon(r):
    """family house: hall, big Moroccan sitting room, kitchen behind an arch"""
    a, b, d, h = -1.0, 5.4, 7.0, 2.95; r.floor("ctile0", a, b, -d, -.42, .4); r.shell(a, b, d, h, front=DOOR, z0=-.42, skirt="walnut", dado=("zell", 1.1, "gebs")); r.grid("gebs", (a, 2.86, -d + .02), (b - a, 0, 0), (0, .25, 0), 8, 1)
    import shapely
    with r.at(0, -2.9): r.arch("gebs", .2, 3.0, .16, 2.6, -.09, .09, h + .16); [r.grid("wall", (u, .16, f * .09), (v - u if f > 0 else u - v, 0, 0) if False else (v - u, 0, 0), (0, h, 0), max(1, round((v - u) / .6)), 5) for u, v in ((a, .2), (3.0, b)) for f in (1,)]; [r.grid("wall", (v, .16, -.09), (u - v, 0, 0), (0, h, 0), max(1, round((v - u) / .6)), 5) for u, v in ((a, .2), (3.0, b))]; r.block(a, .34, -.09, .09, 3); r.block(2.86, b, -.09, .09, 3)
    with r.at(a, -3.05, L90): r.sdari(3.9, "cloth0")
    with r.at(a, -d): r.sdari(4.3, "cloth0")
    with r.at(3.3, -d, R90): r.sdari(2.6, "cloth0") if False else None
    r.rug("rug0", 1.15, -4.9, 2.5, 1.7); r.table(1.15, -4.9, .48, .36, "walnut", "walnut"); r.teaset(1.15, .525, -4.9)
    [r.cush("leather" if i else "red", x - .24, x + .24, .17, .5, z - .24, z + .24, .12, "") for i, (x, z) in enumerate(((2.3, -4.3), (2.2, -5.5)))]
    with r.at(a, -d): curtain(r, 1.3, 1.5, 1.2, 2.3, "cloth0"); r.picture("art0", 3.5, 1.6, .9, .6)
    with r.at(b, -d, R90): r.box("walnut", 1.0, 2.9, .3, .72, .03, .46); r.box("black", 1.25, 2.65, .84, 1.64, .1, .15); r.quad("tv", [(1.28, .87, .152), (2.62, .87, .152), (2.62, 1.61, .152), (1.28, 1.61, .152)], k=2.2); r.box("iron", 1.8, 2.1, .72, .86, .08, .2); r.block(1.0, 2.9, 0, .46, .9); [r.lathe("zell", x, .25, [(.05, .72), (.11, .86), (.05, 1.0), (.07, 1.06)], 9, False) for x in (1.1, 2.8)]
    with r.at(b, -2.75, R90): kitchen(r, 1.7); r.solid[-1]
    with r.at(b - .95, -2.8): fridge(r, -.95)
    with r.at(a, -.42, L90): r.box("walnut", .4, 1.5, .8, .86, .02, .36); [r.rod("walnut", (x, .16, z), (x, .8, z), .022) for x in (.46, 1.44) for z in (.06, .32)]; r.box("brass", .5, 1.4, 1.15, 2.05, .01, .03); r.grid("mirror", (.54, 1.19, .034), (.82, 0, 0), (0, .82, 0), 2, 2); r.lathe("copper", .7, .2, [(.05, .86), (.09, .95), (.04, 1.08)], 9, False); r.block(.4, 1.5, 0, .36, .9)
    r.plant(-.65, -2.5, 1.3); r.plant(4.9, -6.6, 1.4, "zell"); r.rug("rug2", 1.6, -1.6, 1.1, 1.8, PI / 2 if False else 0)
    r.pendant(1.15, 2.1, -4.9, h + .16, "brass", 60, (1, .8, .55), .3); r.pendant(1.6, 2.35, -1.6, h + .16, "brass", 34, (1, .82, .6), .18); r.tube(4.6, h + .08, -1.7, 1.0, (1, .97, .92), 24); r.pendant(4.4, 2.3, -5.6, h + .16, "brass", 22, (1, .8, .55), .16); r.meta.update(people=[(1.9, -6.5, 0, 1), (3.9, -1.7, R90, 0)], spot=(1.6, -2.0))
@home
def riad(r):
    """old house around a patio with a fountain, open to the sky"""
    a, b, d, h = -1.2, 5.6, 8.2, 3.4; r.grid("zell", (a, .16, -.42), (b - a, 0, 0), (0, 0, .42 - d), 12, 14); r.shell(a, b, d, h, "ochre", "wood", DOOR, -.42, ("zell", 1.3, "gebs"))
    px0, px1, pz0, pz1 = .5, 3.9, -6.2, -2.6
    for k in range(len(r.P) - 1, -1, -1):                     # the ceiling has a hole over the patio
        c = np.mean(r.P[k], 0)
        if c[1] > h + .1 and px0 < c[0] < px1 and pz0 < c[2] < pz1: [q.pop(k) for q in (r.P, r.UV, r.C, r.K)]
    r.grid("gebs", (px0 - .2, h - .35, pz1), (px1 - px0 + .4, 0, 0), (0, .5, 0), 6, 1)
    for x in (px0, px1):
        for z in (pz0, pz1): r.lathe("zell", x, z, [(.17, .16), (.17, 1.2)], 10, False); r.lathe("gebs", x, z, [(.15, 1.2), (.15, 1.9), (.24, 2.15), (.24, 2.25)], 10, False); r.block(x - .17, x + .17, z - .17, z + .17, 3)
    def beam(x0, x1, z): 
        with r.at(0, z): r.arch("gebs", x0, x1, 2.24, h - .02, -.14, .14, h + .16, "gebs")
    beam(px0, px1, pz1); beam(px0, px1, pz0)
    for x in (px0, px1):
        with r.at(x, pz1, L90): r.arch("gebs", 0, pz1 - pz0, 2.24, h - .02, -.14, .14, h + .16, "gebs")
    with r.at(2.2, -4.4):                                     # fountain
        r.lathe("zell", 0, 0, [(.75, .16), (.75, .5)], 8, False); r.lathe("gebs", 0, 0, [(.78, .5), (.78, .55), (.62, .55), (.62, .42)], 8, False); r.lathe("glass", 0, 0, [(.63, .44), (.001, .445)], 8, False, tint=S(90, 150, 160)); r.lathe("gebs", 0, 0, [(.1, .3), (.07, .8), (.3, .95), (.32, 1.0), (.26, .97)], 12, False); r.lathe("glass", 0, 0, [(.27, .97), (.02, .98), (.012, 1.15)], 10, False, tint=S(150, 200, 206)); [r.lathe("red", .5 * math.cos(q * 1.7), .5 * math.sin(q * 1.7), [(.001, .447), (.035, .452)], 5) for q in range(7)]; r.block(-.72, .72, -.72, .72, .6)
    for x, z in ((.95, -3.1), (3.45, -3.1), (.95, -5.7), (3.45, -5.7)): r.plant(x, z, 1.5, "zell" if x < 2 else "terracotta", 20); r.block(x - .2, x + .2, z - .2, z + .2, .8)
    with r.at(a, -d): r.sdari(6.8, "cloth1"); r.picture("art1", 1.0, 1.7, .9, .6); r.picture("rug3", 2.6, 1.6, 1.5, .95, frame="brass"); r.picture("art0", 4.9, 1.7, .9, .6)
    with r.at(a, -5.6, L90): pass
    with r.at(a, -2.6, L90): r.sdari(3.4, "cloth4"); r.rug("rug1", 1.7, 1.15, 1.9, .8) if False else None
    with r.at(b, -6.0, R90): r.box("walnut", .2, 1.5, .16, 1.0, .03, .5); [r.box("wood", .26 + i * .62, .82 + i * .62, .26, .9, .5, .515) for i in range(2)]; r.box("brass", .5, 1.2, 1.3, 2.2, .01, .03); r.grid("mirror", (.54, 1.34, .034), (.62, 0, 0), (0, .82, 0), 1, 2); [r.lathe("copper", .4 + i * .45, .25, [(.05, 1.0), (.1, 1.12), (.04, 1.3)], 9, False) for i in range(3)]; r.block(.2, 1.5, 0, .5, 1); r.sdari(0.01, "cloth0") if False else None
    with r.at(b, -3.2, R90):                                   # stairs to the terrace
        for i in range(10): r.box("zell", i * .26, (i + 1) * .26, .16, .34 + i * .19, .02, 1.0, top="tile_beige", hide="bd")
        r.block(0, 2.6, 0, 1.0, 1); r.rod("iron", (0, 1.2, 1.0), (2.6, 3.0, 1.0), .02); [r.rod("iron", (i * .26 + .13, .34 + i * .19, 1.0), (i * .26 + .13, 1.28 + i * .18, 1.0), .01, 3) for i in range(10)]
    r.table(1.2, -7.1, .42, .36, "copper", "walnut"); r.teaset(1.2, .525, -7.1); r.table(3.4, -7.1, .42, .36, "copper", "walnut"); r.rug("rug2", 1.6, -1.5, 1.2, 1.6)
    r.quad("daylight", [(px0, h + .3, pz0), (px1, h + .3, pz0), (px1, h + .3, pz1), (px0, h + .3, pz1)]); [r.box("iron", px0 + (px1 - px0) * i / 4 - .03, px0 + (px1 - px0) * i / 4 + .03, h + .2, h + .28, pz0, pz1) for i in range(5)]; [r.box("iron", px0, px1, h + .2, h + .27, pz0 + (pz1 - pz0) * i / 4 - .025, pz0 + (pz1 - pz0) * i / 4 + .025) for i in range(5)]      # glazed roof
    for p_, q_ in (((px0, pz0), (px1, pz0)), ((px1, pz0), (px1, pz1)), ((px1, pz1), (px0, pz1)), ((px0, pz1), (px0, pz0))): r.quad("gebs", [(q_[0], h, q_[1]), (p_[0], h, p_[1]), (p_[0], h + .32, p_[1]), (q_[0], h + .32, q_[1])]); r.quad("gebs", [(p_[0], h, p_[1]), (q_[0], h, q_[1]), (q_[0], h + .32, q_[1]), (p_[0], h + .32, p_[1])])
    r.light(2.2, h + .18, -4.4, 3.2, 3.4, 420, (.95, .97, 1)); [r.pendant(x, 2.3, z, h + .16, "copper", 22, (1, .72, .42), .17) for x, z in ((-.4, -3.2), (4.8, -4.6), (1.2, -7.1), (3.4, -7.1), (1.6, -1.4))]; r.meta.update(people=[(2.4, -7.75, 0, 1), (4.3, -4.6, R90, 0)], spot=(1.6, -2.0), open_sky=1)
@home
def flat(r):
    """modern flat: sofa and television, open kitchen, bedroom behind a partition"""
    a, b, d, h = -.9, 5.5, 7.4, 2.8; r.floor("parquet", a, b, -d, -.42, .5); r.shell(a, b, d, h, front=DOOR, z0=-.42)
    with r.at(a, -4.3): r.grid("wall", (0, .16, .07), (2.9, 0, 0), (0, h, 0), 5, 5); r.grid("wall", (2.9, .16, -.07), (-2.9, 0, 0), (0, h, 0), 5, 5); r.box("whitewood", 2.9, 2.98, .16, h + .16, -.1, .1); r.block(0, 2.98, -.08, .08, 3); r.box("black", .7, 2.3, 1.05, 1.95, .09, .13); r.quad("tv", [(.73, 1.08, .132), (2.27, 1.08, .132), (2.27, 1.92, .132), (.73, 1.92, .132)], k=2.2); r.box("whitewood", .5, 2.5, .3, .6, .09, .45); r.block(.5, 2.5, 0, .45, .7); r.lathe("zell", .65, .28, [(.05, .6), (.09, .72), (.04, .86)], 8, False)
    with r.at(a, -d): r.cush("offwhite", .5, 2.3, .3, .62, .1, 2.05, .08, ""); r.cush("cloth6", .46, 2.34, .5, .66, .95, 2.1, .06, "d"); r.cush("cloth4", .45, 2.35, .4, 1.25, .02, .12, .04, "b"); [r.cush("white", .58 + i * .85, 1.28 + i * .85, .62, .78, .18, .62, .07, "") for i in range(2)]; r.box("walnut", .5, 2.3, .16, .32, .1, 2.0); [r.box("walnut", x, x + .42, .16, .62, .05, .48) or r.lathe("brass", x + .2, .25, [(.06, .62), (.02, .66), (.02, .86)], 7, False) or r.lathe("lamp", x + .2, .25, [(.12, .84), (.08, 1.02)], 9) or r.light(x + .2, .95, .35, .2, .2, 6, (1, .78, .5)) for x in (.02, 2.38)]; r.block(0, 2.8, 0, 2.05, .8); r.picture("art2", 1.0, 1.6, .9, .6)
    with r.at(a + 2.9, -d): r.box("whitewood", .0, .0 + 1.3, .16, 2.3, .02, .6, hide="bd"); [r.box("steel", x, x + .02, 1.1, 1.4, .6, .62) for x in (.6, .68)]; r.block(0, 1.3, 0, .6, 2.3)
    with r.at(b, -d, R90): kitchen(r, 3.3, "tile_white", "bluewood"); fridge(r, 3.35)
    with r.at(3.6, -5.6): r.box("whitewood", 0, .9, .16, 1.02, 0, 1.3, hide="d"); r.box("tile_black", -.05, .95, 1.02, 1.07, -.05, 1.5); r.block(0, .9, 0, 1.35, 1.1); [r.lathe("chrome", .45 + (i - .5) * .5, 1.72, [(.15, .16), (.02, .18), (.02, .78)], 8, False) or r.lathe("cloth1" if False else "blackleather", .45 + (i - .5) * .5, 1.72, [(.16, .78), (.17, .84)], 10) for i in range(2)]; r.lathe("white", .45, .6, [(.06, 1.07), (.16, 1.14)], 10, False); [r.lathe(c, .45 + .06 * math.cos(q * 2.1), .6 + .06 * math.sin(q * 2.1), [(.02, 1.09), (.045, 1.13), (.02, 1.17)], 6) for q, c in enumerate(("fruit_o", "fruit_r", "fruit_y"))]
    with r.at(a, -1.35 + .45, L90): r.box("iron", .1, 2.3, .16, .3, .1, .85); [r.cush("cloth2" if False else S(96, 110, 118), .05 + i * .76, .79 + i * .76, .3, .6, .08, .95, .07, "") for i in range(3)]; [r.cush(S(96, 110, 118), .05 + i * .76, .79 + i * .76, .58, 1.0, .05, .28, .08, "") for i in range(3)]; [r.cush(c, x - .2, x + .2, .62, .95, .26, .38, .05, "") for x, c in ((.3, "cloth7"), (2.0, "cloth1"))]; r.block(0, 2.4, 0, .95, .8); r.picture("art1", .7, 1.55, 1.0, .68)
    r.rug("rug1", 1.15, -2.6, 1.5, 2.2, 0); r.box("walnut", .85, 1.45, .44, .48, -3.0, -2.1); [r.rod("iron", (x, .16, z), (x, .44, z), .014) for x in (.9, 1.4) for z in (-2.95, -2.15)]; r.cush("book3", 1.0, 1.22, .48, .505, -2.7, -2.4, .004); r.block(.85, 1.45, -3.0, -2.1, .5)
    with r.at(b, -2.6, R90): r.table(.9, 1.0, .5, .75, "pale", "iron"); [r.chair(.9 + .72 * math.cos(t), 1.0 + .72 * math.sin(t), math.atan2(-math.cos(t), -math.sin(t)), "pale", "cloth4") for t in (.8, 2.4, 3.9, 5.5)]; r.lathe("glass", .9, 1.0, [(.04, .91), (.07, 1.05), (.03, 1.18)], 8, False); curtain(r, .5, 1.1, 1.15, 2.3, "white")
    with r.at(a, -d, L90 if False else L90): pass
    r.plant(-.5, -3.95, 1.3, "white" if False else "terracotta"); r.pendant(4.5, 2.1, -1.7, h + .16, "iron", 30, (1, .84, .62), .2); r.pendant(4.05, 2.1, -4.9, h + .16, "iron", 24, (1, .86, .66), .15); [r.lathe("lamp", x, z, [(.07, h + .13), (.07, h + .155)], 8) or r.light(x, h + .1, z, .16, .16, 22, (1, .93, .82)) for x in (.2, 2.4) for z in (-1.4, -3.2, -5.6)]; r.meta.update(people=[(.0, -2.0, L90, 1), (3.3, -6.4, R90 + PI, 0)], spot=(1.6, -2.0))
@home
def narrow(r):
    """small old house: corridor, stairs, a room at the end"""
    a, b, d, h = .1, 3.1, 7.2, 2.8; r.floor("ctile2", a, b, -d, -.42, .38); r.shell(a, b, d, h, front=DOOR, z0=-.42, dado=("glaze_green", 1.2, "walnut"), skirt=None)
    with r.at(b, -4.6, R90):
        for i in range(11): r.box("wall", i * .26, (i + 1) * .26, .16, .34 + i * .2, .02, .9, top="ctile2", hide="bd"); r.box("walnut", i * .26, (i + 1) * .26 + .02, .31 + i * .2, .345 + i * .2, .02, .93, top="ctile2", hide="bd")
        r.block(0, 2.9, 0, .92, 1); r.rod("walnut", (0, 1.15, .9), (2.86, 3.0, .9), .024); [r.rod("iron", (i * .26 + .13, .34 + i * .2, .9), (i * .26 + .13, 1.25 + i * .17, .9), .009, 3) for i in range(11)]
    with r.at(a, -1.0, L90): r.box("walnut", 0, .9, .16, 1.0, .02, .34); r.lathe("copper", .25, .18, [(.05, 1.0), (.09, 1.1), (.04, 1.24)], 9, False); r.picture("calendar", .35, 1.45, .36, .48); [r.rod("brass", (1.2 + i * .16, 1.75, .01), (1.2 + i * .16, 1.78, .08), .01) for i in range(5)]; r.robe("blue", 1.28); r.robe(S(150, 128, 96), 1.76, L=1.1); r.block(0, .9, 0, .34, 1)
    with r.at(a, -d): r.sdari(3.0, "cloth5"); r.picture("art0", 1.05, 1.5, .9, .62)
    with r.at(a, -4.7, L90): r.sdari(2.4, "cloth5", d=.66)
    r.rug("rug3", 1.9, -5.9, 1.5, 1.1); r.table(1.9, -5.7, .34, .36, "wood", "walnut"); r.teaset(1.9, .525, -5.7)
    with r.at(b, -d + .1, R90): r.box("walnut", .8, 1.7, .16, .7, .03, .4); r.box("black", .85, 1.65, .76, 1.24, .1, .2); r.quad("tv", [(.88, .79, .202), (1.62, .79, .202), (1.62, 1.21, .202), (.88, 1.21, .202)], k=2.2); r.block(.8, 1.7, 0, .4, .8)
    r.rug("rug2", 1.2, -2.3, .8, 2.2); r.pendant(1.3, 2.25, -1.7, h + .16, "brass", 26, (1, .8, .55), .14); r.pendant(1.6, 2.15, -5.8, h + .16, "brass", 44, (1, .82, .6), .2); r.pendant(1.3, 2.25, -3.7, h + .16, "brass", 20, (1, .8, .55), .14); r.meta.update(people=[(1.5, -6.7, 0, 1)], spot=(1.5, -2.0))
@home
def lobby(r):
    """entrance of a block of flats: stairs, letter boxes, lift"""
    a, b, d, h = -.6, 3.8, 6.0, 3.1; r.floor("tile_beige", a, b, -d, -.42, .4); r.shell(a, b, d, h, front=DOOR, z0=-.42, dado=("tile_grey", 1.2, "steel"), skirt=None)
    with r.at(b, -5.9, R90):
        for i in range(12): r.box("tile_beige", i * .28, (i + 1) * .28, .16, .33 + i * .18, .02, 1.25, top="tile_beige", hide="bd")
        r.block(0, 3.4, 0, 1.27, 1); r.rod("chrome", (0, 1.15, 1.25), (3.36, 3.1, 1.25), .024); [r.rod("iron", (i * .28 + .14, .33 + i * .18, 1.25), (i * .28 + .14, 1.25 + i * .163, 1.25), .01, 3) for i in range(12)]
    with r.at(a, -.9, L90): r.box("steel", .2, 1.7, 1.0, 1.9, .02, .16); [r.box("plastic", .23 + (i % 5) * .295, .5 + (i % 5) * .295, 1.03 + (i // 5) * .29, 1.29 + (i // 5) * .29, .16, .17, hide="b") or r.box("black", .28 + (i % 5) * .295, .45 + (i % 5) * .295, 1.2 + (i // 5) * .29, 1.215 + (i // 5) * .29, .17, .172) for i in range(15)]; r.picture("note2", 2.1, 1.3, .36, .48, frame="steel"); r.picture("note1", 2.6, 1.3, .36, .48, frame="steel")
    with r.at(.0, -d): r.box("steel", .0, 1.5, .16, 2.5, .01, .05); [r.grid("chrome", (.08 + i * .68, .18, .055), (.66, 0, 0), (0, 2.2, 0), 1, 3) for i in range(2)]; r.box("iron", .74, .76, .18, 2.38, .05, .058); r.box("steel", 1.62, 1.76, 1.1, 1.4, .01, .04); r.box("lampr", 1.67, 1.71, 1.3, 1.34, .04, .045); r.box("black", .55, .95, 2.56, 2.72, .01, .04); r.box("lampr", .68, .82, 2.6, 2.68, .04, .042)
    with r.at(a, -4.0, L90): a_ = np.linspace(0, 2 * PI, 15); [[r.rod("black", (.5 + c + .32 * math.cos(u), .5 + .32 * math.sin(u), .2), (.5 + c + .32 * math.cos(v), .5 + .32 * math.sin(v), .2), .018, 4) for u, v in zip(a_, a_[1:])] for c in (0, .98)]; [r.rod("blue", p, q, .016, 5) for p, q in (((.5, .5, .2), (.72, .98, .2)), ((.72, .98, .2), (1.3, 1.0, .2)), ((1.3, 1.0, .2), (1.0, .46, .2)), ((1.0, .46, .2), (.72, .98, .2)), ((.5, .5, .2), (1.0, .46, .2)), ((1.48, .5, .2), (1.28, 1.12, .2)))]; r.cush("blackleather", .62, .86, 1.02, 1.07, .14, .26, .02); r.rod("chrome", (1.28, 1.12, .02), (1.28, 1.12, .4), .012); r.block(.1, 1.8, 0, .35, 1)
    r.plant(-.2, -5.5, 1.5, "white"); r.plant(3.3, -.9, 1.5, "white"); [r.tube(1.6, h + .1, z, 1.2, (.97, .99, 1), 40) for z in (-1.8, -4.2)]; r.meta.update(people=[(3.1, -1.7, R90, 0)], spot=(1.6, -2.0))

# ------------------------------------------------------------------ light
def albedo():
    from PIL import Image
    im = np.asarray(Image.open(f"{WORK}/mat/material_color.webp").convert("RGB")).astype("f4") / 255; n = im.shape[1] // 5; lin = lambda v: np.where(v > .04045, ((v + .055) / 1.055) ** 2.4, v / 12.92); mats = [lin(im[i // 5 * n:i // 5 * n + n:7, i % 5 * n:i % 5 * n + n:7]).mean((0, 1)) for i in range(20)]
    g = lin(np.asarray(Image.open(f"{WORK}/goods.png").convert("RGB")).astype("f4") / 255); return mats, g
def bake(name, r, mats, g):
    import bpy
    lin = lambda c: np.where(np.array(c) > .04045, ((np.maximum(np.array(c), 0) + .055) / 1.055) ** 2.4, np.array(c) / 12.92); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; n = len(r.P); gh, gw = g.shape[:2]
    alb = np.zeros((n, 3), "f4"); emi = np.zeros((n, 3), "f4"); tint = np.array([lin(c) for c in r.C], "f4")
    for i, k in enumerate(r.K):
        k &= 31
        if k < 20: alb[i] = mats[k] * tint[i]
        elif k == GOODS: u = np.array(r.UV[i]); a, b = (u.min(0) + .0005), (u.max(0) - .0005); q = g[int((1 - b[1]) * gh):int((1 - a[1]) * gh) + 1, int(a[0] * gw):int(b[0] * gw) + 1]; alb[i] = q[::3, ::3].mean((0, 1)) * tint[i]
        else: alb[i] = tint[i]
        if k == LAMP: emi[i] = tint[i] * (1.2 if r.K[i] & GLOSS else 2)
    alb = np.clip(alb, .01, .85); z = lambda q: [(x, -w, y) for x, y, w in q]
    def mesh(nm, faces):
        me = bpy.data.meshes.new(nm); me.from_pydata([p for f in faces for p in f], [], [tuple(range(a, a + len(f))) for a, f in zip(np.cumsum([0] + [len(f) for f in faces]), faces)]); o = bpy.data.objects.new(nm, me); sc.collection.objects.link(o); return o
    P = [z(q) for q in r.P]; o = mesh("room", P); ca = o.data.color_attributes.new("alb", "FLOAT_COLOR", "CORNER"); ca.data.foreach_set("color", np.concatenate([np.tile(np.append(alb[i], 1), (len(P[i]), 1)) for i in range(n)]).astype("f4").ravel()); ce = o.data.color_attributes.new("emi", "FLOAT_COLOR", "CORNER"); ce.data.foreach_set("color", np.concatenate([np.tile(np.append(emi[i], 1), (len(P[i]), 1)) for i in range(n)]).astype("f4").ravel())
    m = bpy.data.materials.new("m"); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); out = N.new("ShaderNodeOutputMaterial"); add = N.new("ShaderNodeAddShader"); df, em = N.new("ShaderNodeBsdfDiffuse"), N.new("ShaderNodeEmission"); [(lambda a: (setattr(a, "attribute_name", k), L.new(a.outputs[0], s_.inputs[0])))(N.new("ShaderNodeAttribute")) for k, s_ in (("alb", df), ("emi", em))]; L.new(df.outputs[0], add.inputs[0]); L.new(em.outputs[0], add.inputs[1]); L.new(add.outputs[0], out.inputs[0]); o.data.materials.append(m)
    ins, nor = [], []
    for q in P:                                               # where the light is measured: a little inside every face, just off it
        a = np.array(q); c = a.mean(0); nn = np.zeros(3)
        for i in range(1, len(a) - 1): nn += np.cross(a[i] - a[0], a[i + 1] - a[0])
        nn /= np.linalg.norm(nn) + 1e-12; d = c - a; l = np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; big = np.linalg.norm(a[1] - a[0]) > .34 and np.linalg.norm(a[2] - a[1]) > .34; ins.append([tuple(v) for v in a + d * np.minimum(.4, .03 / l) + nn * (.055 if big else .0025)]); nor.append(nn)      # walls: measured in front of whatever hangs there
    t = mesh("probe", ins); t.data.materials.append(bpy.data.materials.new("w")); [setattr(t, f"visible_{k}", False) for k in ("camera", "diffuse", "glossy", "transmission", "shadow")]; cl = t.data.color_attributes.new("light", "FLOAT_COLOR", "CORNER"); t.data.color_attributes.active_color = cl; t.data.color_attributes.render_color_index = 0
    def area(x, y, zz, sx, sy, p, col, rot): la = bpy.data.lights.new("l", "AREA"); la.shape = "RECTANGLE"; la.size, la.size_y = max(.03, sx), max(.03, sy); la.energy = p; la.color = col; q = bpy.data.objects.new("l", la); q.location = (x, -zz, y); q.rotation_euler = rot; sc.collection.objects.link(q)
    for x, y, zz, sx, sy, p, col, down in r.lights: area(x, y, zz, sx, sy, p, col, (0, 0, 0) if down else (-PI / 2, 0, 0) if zz < -3 else (PI / 2, 0, 0))
    shopq = r.meta["kind"] == "shop"; area(1.6, 1.5, .15, 2.7 if shopq else 1.4, 2.5, 150 if shopq else 45, (.92, .96, 1), (-PI / 2, 0, 0))       # daylight through the front, towards -z
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "CPU"; cy.samples = 220; cy.max_bounces = 6; cy.diffuse_bounces = 5; cy.sample_clamp_indirect = 4; sc.render.bake.target = "VERTEX_COLORS"; bpy.context.view_layer.objects.active = t; t.select_set(True); bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    v = np.zeros(len(t.data.loops) * 4, "f4"); t.data.color_attributes["light"].data.foreach_get("color", v); v = v.reshape(-1, 4)[:, :3]
    acc = {}; keys = []; c = 0
    for q, nn, gi in zip(P, nor, r.G):                        # neighbours on the same surface share their light; rounded things are one surface
        for p in q: k = (*[round(u * 200) for u in p], -gi) if gi else (*[round(u * 200) for u in p], *[round(u * 4) for u in nn]); keys.append(k); s_ = acc.setdefault(k, [np.zeros(3), 0]); s_[0] += v[c]; s_[1] += 1; c += 1
    v = np.array([acc[k][0] / acc[k][1] for k in keys]); md = float(np.median(v.mean(1))); lum = v.mean(1, keepdims=True); v = v * (np.maximum(lum, .30 * md + .35 * lum) / np.maximum(lum, 1e-6)) + .05 * md;      # no corner is ever pitch black
    idx = np.repeat(np.arange(n), [len(q) for q in P]); code = np.array(r.K)[idx]; lamp = (code & 31) == LAMP
    col = v * tint[idx]; col[lamp] = tint[idx][lamp] * np.where(code[lamp] & GLOSS, 1.05, 2.2)[:, None]; return dict(P=r.P, UV=r.UV, K=r.K, col=col.astype("f4"), meta=r.meta, solid=r.solid, light=float(np.median(v.mean(1))))
if __name__ == "__main__":
    fn = f"{WORK}/rooms.pkl"; done = pickle.load(open(fn, "rb")) if os.path.exists(fn) and ONLY else {}; mats, g = albedo(); out = {}
    for nm in ONLY or ROOMS:
        r = ROOMS[nm](Room(nm, CELLS)); tri = sum(len(q) - 2 for q in r.P); out[nm] = bake(nm, r, mats, g); print(nm, "triangles", tri, "light", round(out[nm]["light"], 3), flush=True)
    part = os.environ.get("PART")
    if part: pickle.dump(out, open(f"{WORK}/rooms_{part}.pkl", "wb"))
    else: done.update(out); pickle.dump(done, open(fn, "wb"))
