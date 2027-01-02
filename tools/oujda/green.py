# Gardens, schools, the railway and the workshops, executed inside build_city.py.  Plants themselves are instanced by the game: plants.bin
import gzip
plants = []                                                  # x, z, yaw, kind: 0-3 flowers by colour, 4 hedge, 5 low hedge, 6 grave, 7 wild shrub, 8 dry tuft, 9 weed
def put(x, z, yaw, kind, s=1.0): plants.append((round(x * 10), round((z - 2600) * 10), round((yaw % 6.2832) * 1000), kind + 16 * max(1, min(200, round(s * 100)))))
def strip(ln, w, y, layer, tint, k="d", s=2.0):
    """a flat ribbon along a line"""
    c = list(ln.coords)
    for a, e in zip(c, c[1:]):
        L = math.dist(a, e)
        if L < .05: continue
        nx, nz = -(e[1] - a[1]) / L * w / 2, (e[0] - a[0]) / L * w / 2; quad(buf(k, (a[0] + e[0]) / 2, (a[1] + e[1]) / 2), [(a[0] + nx, y, a[1] + nz), (e[0] + nx, y, e[1] + nz), (e[0] - nx, y, e[1] - nz), (a[0] - nx, y, a[1] - nz)], [(0, 0), (L / s, 0), (L / s, w / s), (0, w / s)], layer, tint)
def ledge(ln, w, y0, y1, layer, tint, k="d", s=2.0, top=None, seed=0.0):
    """a low wall along a line: two faces, top and ends"""
    c = list(ln.coords); top = top or layer
    for i, (a, e) in enumerate(zip(c, c[1:])):
        L = math.dist(a, e)
        if L < .05: continue
        ux, uz = (e[0] - a[0]) / L, (e[1] - a[1]) / L; nx, nz = uz * w / 2, -ux * w / 2; b = buf(k, (a[0] + e[0]) / 2, (a[1] + e[1]) / 2); v = (y1 - y0) / s
        wall(b, (e[0] + nx, e[1] + nz), (a[0] + nx, a[1] + nz), y0, y1, layer, tint, 0, L / s, 0, v, seed); wall(b, (a[0] - nx, a[1] - nz), (e[0] - nx, e[1] - nz), y0, y1, layer, tint, 0, L / s, 0, v, seed)
        quad(b, [(a[0] - nx, y1, a[1] - nz), (e[0] - nx, y1, e[1] - nz), (e[0] + nx, y1, e[1] + nz), (a[0] + nx, y1, a[1] + nz)], [(0, 0), (L / s, 0), (L / s, w / s), (0, w / s)], top, tint)
        for q, sg in ((a, -1), (e, 1)):
            if (i == 0 and sg < 0) or (i == len(c) - 2 and sg > 0): p0, p1 = (q[0] - nx, q[1] - nz), (q[0] + nx, q[1] + nz); p0, p1 = (p0, p1) if sg > 0 else (p1, p0); wall(b, p0, p1, y0, y1, layer, tint, 0, w / s, 0, v, seed)
parts = lambda g: [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.geom_type == "Polygon" and not q.is_empty]
segs_ = lambda ln, n=1e9: [LineString([p, q]) for p, q in zip(list(shapely.segmentize(ln, n).coords), list(shapely.segmentize(ln, n).coords)[1:])]
gr = np.random.default_rng(16)

# ---- lawns are edged with a small concrete border
kl = 0.0
for p in parts(D["green"].difference(D["pitch"].buffer(.3))):
    if p.area < 3: continue
    for ring in [p.exterior] + list(p.interiors):
        ln = LineString(ring.simplify(.12).coords)
        if p.area < 60000: ledge(ln, .10, .10, .22, "concrete", (.86, .84, .78)); kl += ln.length
# ---- flower beds: turned earth, a border, flowers standing close together
for g, colour in D["beds"]:
    for p in parts(g):
        flat(buf("c", p.centroid.x, p.centroid.y), p, .17, "dirt", (.52, .42, .34), 2); x0, z0, x1, z1 = p.bounds; ledge(LineString(p.exterior.simplify(.1).coords), .09, .10, .25, "stone", (.95, .92, .86)); shapely.prepare(p)
        for x in np.arange(x0, x1, .44):
            for z in np.arange(z0, z1, .44):
                q = (x + gr.uniform(-.13, .13), z + gr.uniform(-.13, .13))
                if shapely.contains_xy(p, *q): put(q[0], q[1], gr.random() * 6.28, colour if gr.random() < .82 else (colour + 1) % 4, gr.uniform(.8, 1.2))
# ---- hedges: a dark core that is seen from afar, leaves around it near the player
for ln, h, w in D["hedges"]:
    ledge(ln, w * .74, .1, .1 + h * .84, "lawn", (.34, .46, .30), "c", 1.5); low = h < .6; st = .62 if low else 1.02
    for s in segs_(ln):
        n = max(1, round(s.length / st)); yaw = math.atan2(-(s.coords[1][1] - s.coords[0][1]), s.coords[1][0] - s.coords[0][0])
        for i in range(n): q = s.interpolate((i + .5) / n, normalized=True); put(q.x, q.y, yaw + (math.pi if gr.random() < .5 else 0), 5 if low else 4, min(1.25, s.length / n / st * gr.uniform(.96, 1.06)))
# ---- walls around parks, cemeteries and schools
WALLC = dict(school0=((.90, .80, .62), (.62, .36, .26)), school1=((.93, .88, .78), (.35, .48, .56)), school2=((.88, .72, .58), (.55, .30, .22)), white=((.96, .95, .92), (.96, .95, .92)))
for ln, h, kind in D["gwalls"]:
    ln = ln.simplify(.3)
    if kind == "railing":
        ledge(ln, .34, 0, .62, "stone", (.93, .86, .74), "c")
        for s in segs_(ln, 4.2):
            a, e = s.coords; L = s.length; yaw = math.atan2(e[1] - a[1], e[0] - a[0]); b = buf("d", *a); obox(b, a[0], a[1], .42, .42, yaw, 0, 2.05, "stone", (.95, .89, .78), s=2); obox(b, a[0], a[1], .52, .52, yaw, 2.05, 2.15, "trim", (.90, .84, .72))
            if L > .6: wall(b, a, e, .62, 1.9, "railing", (.20, .26, .24), 0, L / 7, 0, 1, 0); wall(b, e, a, .62, 1.9, "railing", (.20, .26, .24), 0, L / 7, 0, 1, 0)
    else:
        col, base = WALLC[kind]; ledge(ln, .24, 0, .9, "plaster", base, "c"); ledge(ln, .24, .9, h, "roughcast" if kind != "white" else "plaster", col, "c"); ledge(ln, .36, h, h + .12, "concrete", (.86, .84, .80), "d")
        for s in segs_(ln, 5.5):
            if s.length > 3: a = s.coords[0]; e = s.coords[1]; obox(buf("d", *a), a[0], a[1], .36, .36, math.atan2(e[1] - a[1], e[0] - a[0]), 0, h + .3, "plaster", col)
    for s in segs_(ln, 40):
        if s.length > .4: solid(h, list(s.buffer(.18, cap_style="flat").exterior.coords)[:-1])
# ---- fountains: star-tiled basin, stone rim, a bowl on a column
for x, z, r in D["fountains"]:
    b = buf("c", x, z); cyl(b, x, z, r + .9, r + .9, .1, .26, "stone", (.96, .92, .84), 16, True, 2); cyl(b, x, z, r, r, .26, .78, "zellige", W, 16, False, 1.3); cyl(b, x, z, r - .05, r - .05, .30, .78, "zellige", (.8, .9, 1), 16, False, 1.3)
    for i in range(16):
        t0, t1 = -2 * math.pi * i / 16, -2 * math.pi * (i + 1) / 16; P_ = lambda rr, t, y: (x + rr * math.cos(t), y, z + rr * math.sin(t)); quad(b, [P_(r + .12, t0, .80), P_(r + .12, t1, .80), P_(r - .26, t1, .80), P_(r - .26, t0, .80)], [(0, 0)] * 4, "stone", (1, .97, .90)); quad(b, [P_(r + .12, t0, .70), P_(r + .12, t1, .70), P_(r + .12, t1, .80), P_(r + .12, t0, .80)], [(0, 0)] * 4, "stone", (1, .97, .90)); quad(b, [P_(r - .26, t1, .26), P_(r - .26, t0, .26), P_(r - .26, t0, .80), P_(r - .26, t1, .80)], [(0, 0)] * 4, "zellige", (.7, .9, 1))
    k = min(1.5, r / 3); dt = buf("c", x, z); cyl(dt, x, z, .34 * k, .2 * k, .26, 1.5 * k, "stone", (1, .96, .88), 10, False, 2); cyl(dt, x, z, .22 * k, 1.05 * k, 1.35 * k, 1.68 * k, "stone", (1, .96, .88), 14, False, 2); cyl(dt, x, z, 1.05 * k, 1.05 * k, 1.68 * k, 1.78 * k, "stone", (1, .97, .9), 14, False, 2); cyl(dt, x, z, .15 * k, .10 * k, 1.6 * k, 2.35 * k, "stone", (1, .96, .88), 8, True, 2); solid(.8, [(x + (r + .1) * math.cos(t), z + (r + .1) * math.sin(t)) for t in np.arange(0, 6.28, .7854)])
# ---- tree pits
for x, z in D["pits"]: quad(buf("d", x, z), [(x - .55, .135, z + .55), (x + .55, .135, z + .55), (x + .55, .135, z - .55), (x - .55, .135, z - .55)], [(0, 0)] * 4, "dirt", (.58, .48, .40))
# ---- ball courts in the school yards
for x, z, yaw in D["courts"]:
    ux, uz = math.cos(yaw), math.sin(yaw); at = lambda u, v, y=.15: (x + ux * u - uz * v, y, z + uz * u + ux * v); b = buf("c", x, z); col = rng.choice([(.42, .58, .46), (.46, .54, .66), (.74, .46, .36)])
    quad(b, [at(-13, 7), at(13, 7), at(13, -7), at(-13, -7)], [(0, 0)] * 4, "tartan", col)
    line = lambda u0, v0, u1, v1: quad(b, [at(u0, v1, .162), at(u1, v1, .162), at(u1, v0, .162), at(u0, v0, .162)], [(0, 0)] * 4, "trim", (.95, .95, .92))
    for v in (-6.9, 6.8): line(-12.9, v, 12.9, v + .1)
    for u in (-12.9, -.05, 12.8, -7.1, 7.0): line(u, -6.9 if abs(u) != 7.1 and u != 7.0 else -1.8, u + .1, 6.9 if abs(u) != 7.1 and u != 7.0 else 1.8)
    for s in (1, -1):
        for v in (-1.8, 1.7): line(min(s * 7.1, s * 12.9), v, max(s * 7.1, s * 12.9), v + .1)
        p = at(s * 13.6, 0); d_ = buf("d", x, z); obox(d_, p[0], p[2], .16, .16, yaw, .1, 3.5, "trim", (.25, .32, .40)); q = at(s * 12.9, 0); obox(d_, (p[0] + q[0]) / 2, (p[2] + q[2]) / 2, .8, .1, yaw, 3.2, 3.32, "trim", (.25, .32, .40)); obox(d_, q[0], q[2], .05, 1.8, yaw, 2.9, 3.95, "trim", (.94, .94, .92)); r_ = at(s * 12.55, 0); cyl(d_, r_[0], r_[2], .23, .23, 3.03, 3.07, "trim", (.85, .30, .12), 10, False)
# ---- the railway: ballast, sleepers, polished rails
ns_ = 0; road_in = road.buffer(-.2, quad_segs=1); shapely.prepare(road_in)
for ln in D["rails"]:
    ln = ln.difference(road_in) if road_in.intersects(ln) else ln
    for g in (ln.geoms if hasattr(ln, "geoms") else [ln]):
        if g.length < 2: continue
        g = g.segmentize(30)
        for o in (.72, -.72): q = g.offset_curve(o); [ledge(t, .09, .18, .36, "concrete", (.34, .25, .20), "c", 2) for t in (q.geoms if hasattr(q, "geoms") else [q]) if t.length > .1]
        for d in np.arange(.4, g.length - .2, .78):
            a, c = g.interpolate(max(0, d - .3)), g.interpolate(min(g.length, d + .3)); l = math.dist(a.coords[0], c.coords[0]) or 1; tx, tz = (c.x - a.x) / l * .12, (c.y - a.y) / l * .12; m = g.interpolate(d); nx, nz = -tz / .12 * 1.25, tx / .12 * 1.25; ns_ += 1
            quad(buf("d", m.x, m.y), [(m.x - tx + nx, .215, m.y - tz + nz), (m.x + tx + nx, .215, m.y + tz + nz), (m.x + tx - nx, .215, m.y + tz - nz), (m.x - tx - nx, .215, m.y - tz - nz)], [(0, 0)] * 4, "concrete", (.62, .58, .53))
for ln in D["rails"]:                                        # set into the asphalt at level crossings
    if not road_in.intersects(ln): continue
    g = ln.intersection(road)
    for t in (g.geoms if hasattr(g, "geoms") else [g]):
        if t.geom_type == "LineString" and t.length > 1: [strip(q, .1, .024, "concrete", (.40, .34, .30), "c") for o in (.72, -.72) for q in [t.offset_curve(o)] if q.geom_type == "LineString"]
CAR = {0: (19, 3.9), 1: (24, 3.9), 2: (14, 3.6), 3: (14, 3.4)}
for x, z, h, k in D["trains"]: solid(CAR[k][1], rect(x, z, 2.9, CAR[k][0], -h))
for x, z, h in D["kiosks"]: solid(2.9, rect(x, z, 2.5, 2.1, -h))
# ---- workshops: open front, steel roof, a pit, racks and tyres
for x, z, h in D["garages"]:
    fx, fz = math.sin(h), math.cos(h); sx, sz = fz, -fx; at = lambda u, v: (x + sx * u + fx * v, z + sz * u + fz * v); yaw = math.atan2(sz, sx); b, d_ = buf("c", x, z), buf("d", x, z); col = (.86, .80, .68)
    quad(b, [(*at(-7.4, 6.4)[:1], .14, at(-7.4, 6.4)[1]), (at(7.4, 6.4)[0], .14, at(7.4, 6.4)[1]), (at(7.4, -6.4)[0], .14, at(7.4, -6.4)[1]), (at(-7.4, -6.4)[0], .14, at(-7.4, -6.4)[1])], [(0, 0)] * 4, "concrete", (.74, .72, .68))
    for (u, v), (w_, t_) in (((0, -6.3), (15, .3)), ((-7.35, -1.2), (.3, 10.2)), ((7.35, -1.2), (.3, 10.2))): q = at(u, v); obox(b, *q, w_, t_, yaw, 0, 5.2, "roughcast", col, s=3); solid(5.2, rect(*q, w_, t_, yaw))
    q = at(0, 3.9); obox(b, *q, 15, .35, yaw, 3.9, 5.9, "plaster", (.16, .30, .46), s=3, bottom=True); R0, R1 = [(at(u, v)[0], y, at(u, v)[1]) for u, v, y in ((-7.9, 4.4, 5.3), (7.9, 4.4, 5.3))], [(at(u, v)[0], y, at(u, v)[1]) for u, v, y in ((7.9, -6.9, 6.2), (-7.9, -6.9, 6.2))]; quad(b, R0 + R1, [(0, 0)] * 4, "corrugated", (.78, .76, .72)); quad(b, (R0 + R1)[::-1], [(0, 0)] * 4, "corrugated", (.5, .5, .5))
    for u in (-2.45, 2.45): q = at(u, 3.9); obox(b, *q, .35, .35, yaw, 0, 3.9, "concrete", (.8, .78, .74)); solid(4, rect(*q, .35, .35, yaw))
    q = at(0, 4.1); p0, p1 = at(-4.2, 4.12), at(4.2, 4.12); wall(d_, p0, p1, 4.15, 5.65, "signs", W, 0, 1, .125, .25, 0)
    for u in (-6.2, 5.9): q = at(u, -5.5); obox(d_, *q, 2.0, .7, yaw, .1, 1.0, "wood", (.55, .42, .30), s=1); obox(d_, *q, 2.0, .3, yaw, 1.8, 1.9, "corrugated", (.5, .5, .5))
    for i in range(7): q = at(-6.6 + (i % 2) * .2, 1.2 + (i // 4) * .9); [cyl(d_, *q, .34, .34, .14 + j * .22, .33 + j * .22, "plaster", (.06, .06, .065), 10) for j in range(1 + (i * 7) % 5)]
    q = at(6.3, .8); obox(d_, *q, .8, 1.2, yaw, .1, 1.15, "trim", (.62, .12, .09)); q = at(0, 0); obox(b, *q, 1.0, 4.6, yaw, .141, .15, "asphalt", (.3, .3, .3))
    for u in (-5, 0, 5): q = at(u, -1); lx = [(at(u - .9, -1)[0], 4.7, at(u - .9, -1)[1]), (at(u + .9, -1)[0], 4.7, at(u + .9, -1)[1]), (at(u + .9, -.85)[0], 4.7, at(u + .9, -.85)[1]), (at(u - .9, -.85)[0], 4.7, at(u - .9, -.85)[1])]; quad(d_, lx, [(0, 0)] * 4, "bulb", (1, .97, .9)); quad(d_, lx[::-1], [(0, 0)] * 4, "bulb", (1, .97, .9))
# ---- wild growth on bare plots
for p in parts(D["lots"]) + parts(D["gravel"]):
    x0, z0, x1, z1 = p.bounds; shapely.prepare(p); gv = D["gravel"].distance(p) < .1
    for _ in range(int(min(1600, p.area / (26 if gv else 11)))):
        q = (gr.uniform(x0, x1), gr.uniform(z0, z1))
        if shapely.contains_xy(p, *q): put(*q, gr.random() * 6.28, 8 if gr.random() < .86 else 7, gr.uniform(.6, 1.4))
# weeds where a wall meets the pavement and along the kerbs of quiet streets
nw = 0
for k, (i, a, e, L) in enumerate(rows):
    if far[k] >= 0 or near[k] >= 0 or droad[k] > 9 or L < 2.5 or bld[i]["zone"] == "centre" and gr.random() < .6: continue
    for _ in range(int(L / 5.5 + gr.random())):
        if gr.random() < .45: t = gr.uniform(.05, .95); o = gr.uniform(.05, .22); put(a[0] + (e[0] - a[0]) * t + nor[k][0] * o, a[1] + (e[1] - a[1]) * t + nor[k][1] * o, gr.random() * 6.28, 9, gr.uniform(.5, 1.25)); nw += 1
print("weeds", nw)
for x, z, h in D["graves"]: put(x, z, -h, 6, gr.uniform(.9, 1.1))
A = np.array(sorted(plants, key=lambda q: (q[3] % 16, q[0] // 640, q[1] // 640)), "<i2"); raw = len(A).to_bytes(4, "little") + A.T.copy().tobytes(); open(f"{WORK}/plants.bin", "wb").write(gzip.compress(raw, 9))
print("plants", {k: int((A[:, 3] % 16 == k).sum()) for k in range(10)}, "bytes", len(gzip.compress(raw, 9)), "borders m", round(kl), "sleepers", ns_)
