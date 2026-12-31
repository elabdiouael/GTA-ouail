# Stade d'Honneur d'Oujda, executed inside build_city.py. Outline, pitch and stand footprints come from OpenStreetMap;
# levels, roof, masts and colours follow aerial photographs. Local axes: u across the pitch (east), v along it (south), metres.
S_ = D["stade"]; (scx, scz), (sux, suz) = S_["c"], S_["long"]; stands = []; SY = math.atan2(-sux, suz)
sp = lambda u, v: (scx + u * suz + v * sux, scz - u * sux + v * suz)
sq = lambda P: shapely.transform(P, lambda c: np.array([sp(u, v) for u, v in c]))
WHITE, CREAM, GREEN_, CONC = (.93, .93, .90), (.93, .88, .74), (.10, .46, .28), (.74, .72, .68)
def sbox(b, u, v, w, d, y0, y1, layer, tint=W, turn=0.0, **k): x, z = sp(u, v); obox(b, x, z, w, d, SY + turn, y0, y1, layer, tint, **k)
def ssolid(h, pts): solid(h, [sp(u, v) for u, v in pts])
def wall2(b, p, q, y0, y1, layer, tint, L=None, v1=1.0, s=9.6, y2=None, u0=0.0):
    """upright (or leaning) panel between two world points, seen from the side where p->q runs left to right"""
    l = math.dist(p, q) / s; quad(b, [(p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1]), (p[0], y1, p[1])], [(u0, 0), (u0 + l, 0), (u0 + l, v1), (u0, v1)], layer, tint)
def goal(b, f, y=.12):
    """f(across, out) -> world"""
    white = (.97, .97, .97); p = lambda a, o, h: (*f(a, o)[:1], y + h, f(a, o)[1]); bar_ = lambda a, c, r=.06: bar(b, a, c, r, "plaster", white, 6)
    for s in (-3.66, 3.66): bar_(p(s, 0, 0), p(s, 0, 2.44)); bar_(p(s, 0, 2.44), p(s, 1.1, 2.3), .03); bar_(p(s, 1.1, 2.3), p(s, 2.1, 0), .03)
    bar_(p(-3.72, 0, 2.44), p(3.72, 0, 2.44)); bar_(p(-3.66, 2.1, .03), p(3.66, 2.1, .03), .03); A, B2, C2, D2 = p(-3.66, 2.1, 0), p(3.66, 2.1, 0), p(3.66, 1.1, 2.3), p(-3.66, 1.1, 2.3)
    quad(b, [A, B2, C2, D2], [(0, 0), (2.4, 0), (2.4, .8), (0, .8)], "net"); quad(b, [D2, C2, p(3.66, 0, 2.44), p(-3.66, 0, 2.44)], [(0, 0), (2.4, 0), (2.4, .36), (0, .36)], "net")
    for s in (-3.66, 3.66): quad(b, [p(s, 0, 0), p(s, 2.1, 0), p(s, 1.1, 2.3), p(s, 0, 2.44)], [(0, 0), (.68, 0), (.36, .75), (0, .8)], "net")
def bar(b, p, q, r, layer, tint, n=6):
    p, q = np.array(p, float), np.array(q, float); d = (q - p) / np.linalg.norm(q - p); a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); c = np.cross(d, a)
    R = lambda o: [tuple(o + r * (a * math.cos(t) + c * math.sin(t))) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1]]; A, B_ = R(p), R(q)
    for i in range(n): j = (i + 1) % n; quad(b, [A[i], A[j], B_[j], B_[i]][::-1], [(0, 0), (.2, 0), (.2, 1), (0, 1)], layer, tint)
def pitch(at, HU, HV, y=.13, tints=((.62, .86, .50), (.36, .58, .32)), stripes=18, b=None):
    """mown stripes, markings and goals; at(u, v) -> world, half sizes"""
    b = b or buf("c", *at(0, 0)); hu, hv = HU - 2.6, HV - 2.4; uv = lambda u, v: (30 + 17 * u / hu, 30 + 26.25 * v / hv)      # half metres on a 68 x 105 field: the shader paints the markings
    for i in range(stripes):
        v0, v1 = -HV + 2 * HV * i / stripes, -HV + 2 * HV * (i + 1) / stripes; c = [(-HU, v1), (HU, v1), (HU, v0), (-HU, v0)]; quad(b, [(at(*q)[0], y, at(*q)[1]) for q in c], [uv(*q) for q in c], "pitch", tints[i % 2])
    for s in (1, -1):
        goal(buf("d", *at(0, 0)), lambda a, o, s=s: at(a, s * (hv + o)), y)
        for t in (1, -1): x, z = at(t * hu, s * hv); bar(buf("d", *at(0, 0)), (x, y, z), (x, y + 1.5, z), .025, "plaster", (.95, .85, .2), 5)

b = buf("c", scx, scz); lot = S_["lot"]
# ---- ground: gravel car park, concrete apron, track, pitch
track = Polygon([(-50.9, -73), (-49.7, 70), (-39.3, 69.7), (-28, 77), (-14.5, 82), (5.1, 84.5), (23.4, 80.7), (35.8, 71.2), (44, 60.6), (47.9, 48.8), (47.9, -48), (43.5, -61.6), (36.5, -71.4), (26.1, -79), (8.2, -84.9), (-12.3, -85.5), (-27.1, -80.4), (-37.9, -73.1)]).buffer(-6, join_style="round").buffer(6, quad_segs=6)
inner = [(-38.2, 76.8), (-21.8, 86.9), (-4.2, 89.9), (13.2, 88.5), (26.9, 84.6), (40.2, 77.3), (50.7, 61.1), (58.5, 43), (58.5, 12), (58.5, -18), (58.4, -47.1), (48.1, -66), (33.6, -83.4), (13.4, -90.1), (-9.2, -91.5), (-24.8, -86.6), (-38.6, -77.5)]
for _ in range(2): inner = [inner[0]] + [q for a, e in zip(inner, inner[1:]) for q in ((a[0] * .75 + e[0] * .25, a[1] * .75 + e[1] * .25), (a[0] * .25 + e[0] * .75, a[1] * .25 + e[1] * .75))] + [inner[-1]]
line = LineString(inner); NSEG = int(line.length / 2.05); inner = [line.interpolate(i / NSEG, normalized=True).coords[0] for i in range(NSEG + 1)]
bowl = Polygon(inner + [(-61, -68), (-61, 68)]).buffer(0); field_ = Polygon([(-35.6, -49.8), (35.6, -49.8), (35.6, 49.8), (-35.6, 49.8)])
lotl = shapely.transform(lot, lambda c: np.array([((x - scx) * suz - (z - scz) * sux, (x - scx) * sux + (z - scz) * suz) for x, z in c]))
flat(b, sq(bowl.difference(track)), .115, "concrete", (.80, .78, .74)); lanes = [track.buffer(-k * 1.22) for k in range(10)]; flat(b, sq(lanes[-1].difference(field_)), .12, "tartan", (1, 1, 1))
apron = bowl.buffer(27).intersection(lotl.buffer(-1)).difference(bowl); flat(b, sq(apron), .115, "asphalt", (1.1, 1.06, 1.0)); flat(b, sq(lotl.difference(bowl).difference(apron)), .11, "dirt", (.86, .80, .74))
for l0, l1 in zip(lanes, lanes[1:]):                         # running lanes: u = metres from the outer edge / 2, the shader paints a line in the middle of each ring
    for t in shapely.constrained_delaunay_triangles(shapely.segmentize(l0.difference(l1), 3)).geoms:
        c = list(shapely.geometry.polygon.orient(t, 1.0).exterior.coords)[:3]; w_ = [sp(*q) for q in c]
        if (w_[1][0] - w_[0][0]) * (w_[2][1] - w_[0][1]) - (w_[1][1] - w_[0][1]) * (w_[2][0] - w_[0][0]) > 0: c, w_ = c[::-1], w_[::-1]
        quad(b, [(x, .12, z) for x, z in w_], [(track.exterior.distance(Point(q)) / 2, 0) for q in c], "track", (1, 1, 1))
pitch(sp, 35.6, 49.8)
# ---- stands
def tier(line_, normals, rows, tread, base, rise, close, aisle, seatmat=GREEN_, name=""):
    """stepped seating following a line; returns the top height"""
    P = lambda i, d: sp(line_[i][0] + normals[i][0] * d, line_[i][1] + normals[i][1] * d); n = len(line_) - 1; top = base + rows * rise; D2 = rows * tread
    for i in range(n):
        ais = aisle(i); c = P(i, D2 / 2); bc, bd = buf("c", *c), buf("d", *c)
        for r_ in range(rows):
            y, d = base + r_ * rise, r_ * tread; a, e, a1, e1 = P(i, d), P(i + 1, d), P(i, d + tread), P(i + 1, d + tread); t = (.90, .86, .74) if ais else CONC
            wall2(bc, e, a, y - rise if r_ else .1, y, "concrete", tuple(v * .92 for v in t)); quad(bc, [(e[0], y, e[1]), (a[0], y, a[1]), (a1[0], y, a1[1]), (e1[0], y, e1[1])], [(0, 0)] * 4, "concrete", t)
            if ais: 
                if r_: m0, m1 = P(i, d - .3), P(i + 1, d - .3); wall2(bd, m1, m0, y - rise, y - rise / 2, "concrete", t); quad(bd, [(m1[0], y - rise / 2, m1[1]), (m0[0], y - rise / 2, m0[1]), (a[0], y - rise / 2, a[1]), (e[0], y - rise / 2, e[1])], [(0, 0)] * 4, "concrete", t)
                continue
            p0, p1, f0, f1 = P(i, d + .60), P(i + 1, d + .60), P(i, d + .24), P(i + 1, d + .24); L = math.dist(p0, p1) / 9.6; wall2(bd, p1, p0, y, y + .8, "seats", W); wall2(bd, p0, p1, y, y + .8, "seats", (.8, .8, .8))
            quad(bc, [(f1[0], y + .30, f1[1]), (f0[0], y + .30, f0[1]), (p0[0], y + .34, p0[1]), (p1[0], y + .34, p1[1])], [(0, 0)] * 4, "plaster", seatmat)
        a, e = P(i, 0), P(i + 1, 0)
        if not ais: o0, o1 = P(i, .16), P(i + 1, .16); wall2(bc, e, a, .1, base + .85, "plaster", WHITE); wall2(bc, o0, o1, base, base + .85, "plaster", WHITE); quad(bc, [(e[0], base + .85, e[1]), (a[0], base + .85, a[1]), (o0[0], base + .85, o0[1]), (o1[0], base + .85, o1[1])], [(0, 0)] * 4, "plaster", GREEN_); solid(base + .85, [a, e, o1, o0])
    for i, s in ((0, 1), (n, -1)):                           # end walls
        for r_ in range(rows): p, q = P(i, r_ * tread), P(i, (r_ + 1) * tread); y = base + (r_ + 1) * rise + .5; wall2(b, *((q, p) if s > 0 else (p, q)), .1, y, "plaster", CREAM); wall2(b, *((p, q) if s > 0 else (q, p)), .1, y, "plaster", CREAM)
        k0, k1 = P(i, 0), P(i, D2 + 1.6); j = 1 if s > 0 else n - 1; dx, dz = P(j, 0)[0] - k0[0], P(j, 0)[1] - k0[1]; l = math.hypot(dx, dz); w_ = .3 / l; solid(top, [k0, k1, (k1[0] + dx * w_, k1[1] + dz * w_), (k0[0] + dx * w_, k0[1] + dz * w_)])
    stands.append(dict(line=[round(v, 2) for i in range(n + 1) for v in P(i, 0)], depth=round(D2 + 1.6, 2), rows=rows, tread=tread, base=base, rise=rise, c=[round(scx, 1), round(scz, 1)])); return P, top, D2, n
nrm = []
for i in range(NSEG + 1):
    a, e = inner[max(0, i - 1)], inner[min(NSEG, i + 1)]; l = math.dist(a, e); q = ((e[1] - a[1]) / l, -(e[0] - a[0]) / l); q = q if q[0] * inner[i][0] + q[1] * inner[i][1] > 0 else (-q[0], -q[1]); nrm.append(q)
P_, top, D2, n_ = tier(inner, nrm, 20, .82, .75, .40, True, lambda i: i % 7 == 3)
for i in range(n_):                                          # back walkway and outer wall
    a, e, a1, e1 = P_(i, D2), P_(i + 1, D2), P_(i, D2 + 1.6), P_(i + 1, D2 + 1.6); bc = buf("c", *a); y = top - .4
    quad(bc, [(e[0], y, e[1]), (a[0], y, a[1]), (a1[0], y, a1[1]), (e1[0], y, e1[1])], [(0, 0)] * 4, "concrete", CONC); wall2(bc, e1, a1, y, y + 1.25, "plaster", WHITE); wall2(bc, a1, e1, .1, y + 1.25, "plaster", (.95, .92, .84)); o0, o1 = P_(i, D2 + 1.78), P_(i + 1, D2 + 1.78); solid(top + .8, [a1, e1, o1, o0])
    wall2(bc, o0, o1, y + 1.0, y + 1.3, "plaster", GREEN_); wall2(bc, o0, o1, y - .3, y - .05, "plaster", WHITE); quad(bc, [(o0[0], y + 1.3, o0[1]), (o1[0], y + 1.3, o1[1]), (e1[0], y + 1.3, e1[1]), (a1[0], y + 1.3, a1[1])], [(0, 0)] * 4, "plaster", WHITE)
    if i % 3 == 0: x, z = P_(i, D2 + 2.0); obox(bc, x, z, .8, .45, SY + math.atan2(nrm[i][1], nrm[i][0]), .1, y, "concrete", CONC)
    if i % 21 == 10:                                         # entrance block under the stand with its sign
        u, v = inner[i][0] + nrm[i][0] * (D2 + 3.4), inner[i][1] + nrm[i][1] * (D2 + 3.4); t = math.atan2(nrm[i][1], nrm[i][0]) + math.pi / 2; sbox(bc, u, v, 5.4, 3.2, .1, 3.3, "plaster", WHITE, t, top="terrace"); sbox(bc, u, v, 5.7, 3.5, 3.3, 3.55, "plaster", GREEN_, t); x, z = sp(u, v); solid(3.5, rect(x, z, 5.4, 3.2, SY + t))
        q0, q1 = [sp(u + nrm[i][0] * 1.63 - math.cos(t) * k * w_, v + nrm[i][1] * 1.63 - math.sin(t) * k * w_) for k, w_ in ((-1, 2.2), (1, 2.2))]; wall2(bc, q1, q0, .1, 2.3, "corrugated", (.30, .42, .38)); quad(bc, [(q1[0], 2.5, q1[1]), (q0[0], 2.5, q0[1]), (q0[0], 3.05, q0[1]), (q1[0], 3.05, q1[1])], [(0, 2.01 / 8), (1, 2.01 / 8), (1, 2.99 / 8), (0, 2.99 / 8)], "signs")
# main stand on the west side
VM = 68.0; NM = 66; ml = [(-60.6, VM - 2 * VM * i / NM) for i in range(NM + 1)]; mn = [(-1, 0)] * (NM + 1); vip = lambda i: abs(i - NM / 2 + .5) < 5
Q_, mtop, MD, _ = tier(ml, mn, 28, .80, 1.5, .44, False, lambda i: i % 8 == 4)
for i in range(NM):
    a, e, a1, e1 = Q_(i, MD), Q_(i + 1, MD), Q_(i, MD + 1.6), Q_(i + 1, MD + 1.6); y = mtop - .44; bc = buf("c", *a); quad(bc, [(e[0], y, e[1]), (a[0], y, a[1]), (a1[0], y, a1[1]), (e1[0], y, e1[1])], [(0, 0)] * 4, "concrete", CONC); wall2(bc, e1, a1, y, y + 2.6, "plaster", CREAM)
bk = -60.6 - MD - 1.6; lw = 2 * VM; A_, E_ = sp(bk, -VM), sp(bk, VM); nb_ = round(lw / BAY / 3); wall(b, A_, E_, 0, 4, "arcade", WHITE, 0, lw / 9.6, 0, 1, .3); wall(b, A_, E_, 4, 4 + 9.3, "office", WHITE, 0, lw / 9.6, 0, 1, .3); wall(b, A_, E_, 13.3, mtop + 2.2, "plaster", CREAM, 0, 1, 0, 1, 0); ssolid(mtop + 2, [(bk, -VM), (bk, VM), (bk + .5, VM), (bk + .5, -VM)])
for s in (-1, 1): p, q = sp(bk, s * VM), sp(-60.6, s * VM)
# VIP boxes
sbox(b, -72, 0, 9, 21, 7.6, 11.6, "plaster", WHITE); a_, e_ = sp(-67.45, 10.3), sp(-67.45, -10.3); wall(b, a_, e_, 8.3, 11.2, "glass", W, 0, 2, 0, .33, .4); sbox(b, -72, 0, 9.8, 22, 11.6, 11.9, "plaster", GREEN_)
# roof: one long cantilever with fascia, purlins and raking columns
ry0, ry1 = mtop + 4.6, mtop + 6.2; RU0, RU1 = bk - 1.5, -59.5
for k in range(12):
    v0, v1 = -VM - 1 + (2 * VM + 2) * k / 12, -VM - 1 + (2 * VM + 2) * (k + 1) / 12; c = [sp(RU0, v0), sp(RU1, v0), sp(RU1, v1), sp(RU0, v1)]; Y = (ry0, ry1, ry1, ry0)
    quad(b, [(p[0], y + .5, p[1]) for p, y in zip(c, Y)], [(0, 0)] * 4, "corrugated", CREAM); quad(b, [(p[0], y, p[1]) for p, y in zip(c, Y)][::-1], [(0, 0)] * 4, "corrugated", (.80, .78, .70))
    quad(b, [(c[2][0], ry1 - .35, c[2][1]), (c[1][0], ry1 - .35, c[1][1]), (c[1][0], ry1 + .62, c[1][1]), (c[2][0], ry1 + .62, c[2][1])], [(0, 0)] * 4, "plaster", CREAM); quad(b, [(c[0][0], ry0 - .1, c[0][1]), (c[3][0], ry0 - .1, c[3][1]), (c[3][0], ry0 + .6, c[3][1]), (c[0][0], ry0 + .6, c[0][1])], [(0, 0)] * 4, "plaster", CREAM)
for s in (-1, 1): p, q = sp(RU0, s * (VM + 1)), sp(RU1, s * (VM + 1)); quad(b, [(p[0], ry0 - .1, p[1]), (q[0], ry1 - .35, q[1]), (q[0], ry1 + .62, q[1]), (p[0], ry0 + .6, p[1])], [(0, 0)] * 4, "plaster", CREAM)
for k in range(13):
    v = -VM + 2 * VM * k / 12; p3 = lambda u, y: (sp(u, v)[0], y, sp(u, v)[1]); bar(b, p3(bk + .4, 0), p3(bk + .4, ry0), .34, "concrete", CONC, 8); bar(b, p3(bk + .4, ry0 - .3), p3(RU1 + .3, ry1 - .3), .16, "plaster", WHITE, 6); bar(b, p3(bk + .4, mtop - .5), p3(-72, ry0 + .55), .12, "plaster", WHITE, 6)
sx0, sx1 = sp(-59.35, 20), sp(-59.35, -20); quad(b, [(sx0[0], ry1 - .3, sx0[1]), (sx1[0], ry1 - .3, sx1[1]), (sx1[0], ry1 + 4.0, sx1[1]), (sx0[0], ry1 + 4.0, sx0[1])], [(0, 7.02 / 8), (1, 7.02 / 8), (1, 7.98 / 8), (0, 7.98 / 8)], "signs")
# ---- pitch side: boards, dugouts
for u0, v0, u1, v1, k in [(38.6, -46, 38.6, 46, 6), (-30, 53.2, 30, 53.2, 4), (30, -53.2, -30, -53.2, 4)]:
    for i in range(k * 2):
        a, e = [sp(u0 + (u1 - u0) * (i + t) / k / 2, v0 + (v1 - v0) * (i + t) / k / 2) for t in (.02, .98)]; r_ = (0, 1, 3, 4, 2)[i % 5]; f_ = ((i * 3) % 5 != 9); y0_, y1_ = (7 - r_) / 8 + .004, (8 - r_) / 8 - .004
        for p, q in ((a, e), (e, a)): quad(buf("d", scx, scz), [(p[0], .15, p[1]), (q[0], .15, q[1]), (q[0], 1.05, q[1]), (p[0], 1.05, p[1])], [(0, y0_), (1, y0_), (1, y1_), (0, y1_)], "signs")
        solid(1, [a, e, (e[0] + .15, e[1] + .15), (a[0] + .15, a[1] + .15)])
for v in (-15, 15): sbox(buf("d", scx, scz), -45, v, .15, 8, .12, 2.3, "plaster", GREEN_); sbox(buf("d", scx, scz), -44.2, v, 1.8, 8, 2.3, 2.42, "corrugated", (.85, .9, .88)); [wall2(buf("d", scx, scz), sp(-44.4, v + 3.8), sp(-44.4, v - 3.8), .12, .92, "seats", W)]; ssolid(2.3, [(-45.2, v - 4), (-44.9, v - 4), (-44.9, v + 4), (-45.2, v + 4)])
# ---- floodlight masts
for u, v in ((-56.5, -76.5), (-56.5, 76.5), (84, -60), (84, 60)):
    x, z = sp(u, v); H = 41; B5 = buf("c", x, z); w_ = lambda y: 1.55 - 1.05 * y / H; leg = lambda k, y: (x + w_(y) * (1, 1, -1, -1)[k], y, z + w_(y) * (1, -1, -1, 1)[k]); st_ = (.72, .74, .76)
    for k in range(4):
        bar(B5, leg(k, 0), leg(k, H), .09, "plaster", st_, 5); ys = np.linspace(0, H, 15)
        for y0, y1 in zip(ys, ys[1:]): bar(B5, leg(k, y0), leg((k + 1) % 4, y1), .04, "plaster", st_, 3); bar(B5, leg(k, y1), leg((k + 1) % 4, y1), .04, "plaster", st_, 3)
    obox(B5, x, z, 3.6, 3.6, 0, 0, .5, "concrete", CONC); solid(H, rect(x, z, 3.2, 3.2, 0)); d_ = (scx - x, scz - z); l = math.hypot(*d_); yaw = math.atan2(d_[0], -d_[1]); fx, fz = d_[0] / l, d_[1] / l; rx_, rz_ = math.cos(yaw), math.sin(yaw)
    obox(B5, x + fx * .7, z + fz * .7, 7.2, .25, yaw, H - .8, H + 4.8, "plaster", (.30, .32, .34))
    for i in range(6):
        for j in range(5): o = (i - 2.5) * 1.15; y = H - .2 + j * 1.1; cx_, cz_ = x + fx * 1.0 + rx_ * o, z + fz * 1.0 + rz_ * o; obox(B5, cx_, cz_, .9, .45, yaw, y, y + .82, "bulb", (1, .97, .90))
# ---- perimeter wall with pilasters, gates and ticket booths
gates = [(-129, 96, "w"), (-129, -96, "w"), (-20, -153, "n")]; ring_ = list(shapely.geometry.polygon.orient(lotl.buffer(-1.2, join_style="mitre"), 1.0).exterior.coords)
for a, e in zip(ring_, ring_[1:]):
    L = math.dist(a, e); n = max(1, round(L / 6))
    for i in range(n):
        p, q = [(a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t) for t in (i / n, (i + 1) / n)]; m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); wm = sp(*m); B5 = buf("c", *wm); t = math.atan2(q[1] - p[1], q[0] - p[0]); sbox(B5, *p, .5, .5, .05, 3.05, "plaster", WHITE, t); sbox(B5, *p, .6, .6, 3.05, 3.2, "plaster", GREEN_, t)
        if any(math.dist(m, g_[:2]) < 8.5 for g_ in gates) or road.distance(Point(wm)) < 1: continue
        sbox(B5, *m, L / n, .22, .05, 2.55, "plaster", (.95, .95, .92), t); sbox(B5, *m, L / n, .34, 2.55, 2.68, "plaster", (.88, .86, .80), t); sbox(B5, *m, L / n, .24, .05, .5, "plaster", GREEN_, t); solid(2.6, rect(*wm, L / n, .3, SY + t))
for u, v, k in gates:                                        # portico with the stadium's name
    c = min(((LineString([a, e]).project(Point(u, v)), a, e) for a, e in zip(ring_, ring_[1:])), key=lambda r_: LineString([r_[1], r_[2]]).distance(Point(u, v))); m = LineString(c[1:]).interpolate(c[0]).coords[0]; t = math.atan2(c[2][1] - c[1][1], c[2][0] - c[1][0]); wm = sp(*m); B5 = buf("c", *wm); f_ = lambda a: (m[0] + math.cos(t) * a, m[1] + math.sin(t) * a)
    for o in (-8.4, 8.4): sbox(B5, *f_(o), 1.5, 1.5, .05, 6.4, "plaster", WHITE, t); sbox(B5, *f_(o), 1.54, 1.54, .05, 1.2, "zellige", W, t); solid(6, rect(*sp(*f_(o)), 1.5, 1.5, SY + t))
    sbox(B5, *m, 19, 1.3, 5.2, 7.2, "plaster", WHITE, t, bottom=True); sbox(B5, *m, 19.6, 1.7, 7.2, 7.5, "plaster", GREEN_, t)
    for s in (1, -1): o = .68 * s; p, q = [sp(f_(a)[0] - math.sin(t) * o, f_(a)[1] + math.cos(t) * o) for a in ((-7.6, 7.6) if s > 0 else (7.6, -7.6))]; quad(B5, [(p[0], 5.3, p[1]), (q[0], 5.3, q[1]), (q[0], 7.1, q[1]), (p[0], 7.1, p[1])], [(0, 7.02 / 8), (1, 7.02 / 8), (1, 7.98 / 8), (0, 7.98 / 8)], "signs")
for i in range(4, NSEG, 11):
    u, v = inner[i][0] + nrm[i][0] * 40, inner[i][1] + nrm[i][1] * 40
    if not lotl.buffer(-6).contains(Point(u, v)): continue
    t = math.atan2(nrm[i][1], nrm[i][0]) + math.pi / 2; x, z = sp(u, v); B5 = buf("c", x, z); sbox(B5, u, v, 2.6, 2.4, .1, 2.9, "plaster", WHITE, t); sbox(B5, u, v, 3.0, 2.8, 2.9, 3.05, "plaster", GREEN_, t); sbox(B5, u, v, 1.5, 2.46, 1.1, 2.1, "corrugated", (.32, .34, .36), t); solid(2.9, rect(x, z, 2.6, 2.4, SY + t))
# ---- the two training grounds north of Rue Ibn El Baraa, and the municipal ground in Rue Yanaoun
def rected(poly, tints, stripes=12):
    x, z, w, d, yaw = frame(poly); dx, dz = math.cos(yaw), math.sin(yaw); pitch(lambda u, v: (x - dz * u + dx * v, z + dx * u + dz * v), d / 2, w / 2, .14, tints, stripes)
rected(S_["municipal"], ((.98, 1.0, .72), (.80, .88, .58))); rected(S_["field"], ((.80, 1.0, .72), (.62, .84, .58)))
