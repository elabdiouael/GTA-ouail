"""Lays out every park, square, cemetery and school yard of Oujda (pure shapely, used by build_layout.py).

The outlines are the mapped ones; paths inside them are the mapped footways where there are any, the rest of the planting is designed here.
"""
import math, random
import numpy as np, shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union, polylabel

FICUS, PHOENIX, OLIVE, CYPRESS, PINE, FAN, ORANGE, CUBE, EUCA = range(9)


def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [q for p in getattr(g, "geoms", []) for q in polys(p)]
def lines(g):
    if g is None or g.is_empty: return []
    if g.geom_type in ("LineString", "LinearRing"): return [LineString(g.coords)]
    return [q for p in getattr(g, "geoms", []) for q in lines(p)]


def middle(p, tol=1.0):
    """the centroid where there is room around it, otherwise the roomiest spot"""
    q, c = polylabel(p, tol), p.centroid; return c if p.contains(c) and c.distance(p.exterior) > .72 * q.distance(p.exterior) and all(Polygon(h).distance(c) > 4 for h in p.interiors) else q


class Plan:
    """what the gardens are made of; everything in metres, +x east, +z south"""
    def __init__(s, seed=16):
        s.rng = random.Random(seed); s.paths, s.lawn, s.beds, s.hedges, s.walls = [], [], [], [], []
        s.fountains, s.benches, s.lamps, s.trees, s.play, s.graves, s.pits, s.kiosks, s.courts, s.yards = [], [], [], [], [], [], [], [], [], []

    # ---- helpers
    def along(s, ln, step, start=None, end=None):
        """points every `step` metres with the direction of the line"""
        L = ln.length; a = step / 2 if start is None else start
        for d in np.arange(a, L - (a if end is None else end) + 1e-6, step):
            p, q = ln.interpolate(max(0, d - .4)), ln.interpolate(min(L, d + .4)); m = math.hypot(q.x - p.x, q.y - p.y) or 1
            yield ln.interpolate(d), (q.x - p.x) / m, (q.y - p.y) / m
    def tree(s, x, z, kind, k=1.0): s.trees.append((x, z, kind, round(k * s.rng.uniform(.86, 1.16), 2)))
    def scatter(s, area, spacing, kinds, avoid=None, scale=1.0):
        """loosely spaced trees; each species keeps to its own grove"""
        pts, grid, c = [], {}, spacing; x0, z0, x1, z1 = area.bounds; shapely.prepare(area); ph = [s.rng.random() * 6.28 for _ in range(4)]
        for _ in range(int((x1 - x0) * (z1 - z0) / spacing ** 2 * 2.2)):
            x, z = s.rng.uniform(x0, x1), s.rng.uniform(z0, z1); k = (int(x // c), int(z // c))
            if any(math.dist((x, z), q) < spacing for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((k[0] + i, k[1] + j), ())): continue
            if not shapely.contains_xy(area, x, z): continue
            grid.setdefault(k, []).append((x, z)); v = math.sin(x / 37 + ph[0]) + math.sin(z / 43 + ph[1]) + .6 * math.sin((x + z) / 21 + ph[2]) + s.rng.uniform(-.5, .5); pts.append((x, z))
            s.tree(x, z, kinds[int(max(0, min(.999, (v + 2.4) / 4.8)) * len(kinds))], scale)
        return pts
    def bench(s, x, z, fx, fz): s.benches.append((x, z, math.atan2(fx, fz)))          # seat looks along (fx, fz)
    def hedge(s, g, h=.85, w=.6):
        for l in lines(g):
            if l.length > 1.2: s.hedges.append((l.simplify(.15), h, w))

    # ---- a formal square: ring walk, axes to a round place with a fountain, four or more lawns framed by flowers
    def square(s, p, outside, fountain=True, c=None):
        rng = s.rng; A = p.area; c = c or middle(p); R = c.distance(p.exterior); mr = list(p.minimum_rotated_rectangle.exterior.coords)
        u = np.array(mr[1]) - mr[0]; v = np.array(mr[2]) - mr[1]; lu, lv = np.linalg.norm(u), np.linalg.norm(v); u /= lu; v /= lv; far = lu + lv; cc = np.array((c.x, c.y)); rp = max(3.6, min(R * .42, 11.5))
        ring = max(polys(p.buffer(-2.6, join_style="mitre")), key=lambda g: g.area, default=p); walk = ring.difference(ring.buffer(-2.3, join_style="mitre")) if A > 700 else Polygon()
        axes = [LineString([cc - d * far, cc + d * far]) for d in ((u, v) if A > 420 else ((u,) if lu > lv else (v,)))]
        if A > 3600: axes += [LineString([cc - d * far, cc + d * far]) for d in ((u * lu + v * lv) / math.hypot(lu, lv), (u * lu - v * lv) / math.hypot(lu, lv))]
        ax = unary_union([a.buffer(1.5 if i < 2 else 1.05, cap_style="flat") for i, a in enumerate(axes)]); place = c.buffer(rp, quad_segs=10)
        paths = unary_union([walk, ax, place]).intersection(p); s.paths.append(paths); lawns = [q for q in polys(p.difference(paths).buffer(-.05)) if q.area > 2.5]; s.lawn += lawns
        gates = ax.buffer(.5); [s.hedge(g.exterior.difference(gates), .8, .7) for g in polys(p.buffer(-.75, join_style="mitre"))]
        if not fountain: pass
        elif R > 6.5: s.fountains.append((c.x, c.y, round(min(rp * .48, 4.4), 1)))
        else: s.beds.append((c.buffer(min(rp * .5, 2.6)), 0)); s.tree(c.x, c.y, rng.choice((PHOENIX, FAN, OLIVE)), 1.1)
        near = unary_union([a.buffer(2.9 if i < 2 else 2.4, cap_style="flat") for i, a in enumerate(axes)] + [c.buffer(rp + 1.5)])
        for k, q in enumerate(lawns):
            inner = q.buffer(-.35)
            for b in polys(inner.difference(q.buffer(-1.45)).intersection(near)):
                if b.area > 1.2: s.beds.append((b, rng.randrange(4)))
            core = q.buffer(-2.6)
            if core.area > 6: [s.hedge(g.exterior.difference(near.buffer(.1)), .42, .42) for g in polys(q.buffer(-.4))]
        # people rest around the fountain and along the walk
        n = 4 if rp < 6 else 8
        for i in range(n):
            a = (i + .5) * 2 * math.pi / n + math.atan2(u[1], u[0]); x, z = c.x + math.cos(a) * (rp - .75), c.y + math.sin(a) * (rp - .75)
            if not ax.buffer(.9).contains(Point(x, z)) and p.contains(Point(x, z)): s.bench(x, z, -math.cos(a), -math.sin(a))
        if A > 700:
            mid = ring.buffer(-1.15, join_style="mitre")
            for l in [LineString(g.exterior.coords) for g in polys(mid)]:
                for i, (q, tx, tz) in enumerate(s.along(l, 11.0)):
                    if ax.buffer(1.6).contains(q): continue
                    e = Point(q.x + tz * 2, q.y - tx * 2); sd = 1 if p.exterior.distance(e) < p.exterior.distance(q) else -1; ox, oz = tz * sd, -tx * sd         # towards the outside
                    if i % 3 == 1: s.lamps.append((q.x + ox * .9, q.y + oz * .9, math.atan2(-oz, -ox)))
                    else: s.bench(q.x + ox * .8, q.y + oz * .8, -ox, -oz)
        else: s.lamps.append((c.x + u[0] * (rp + .2) + v[0] * 1.9, c.y + u[1] * (rp + .2) + v[1] * 1.9, 0))
        # palms along the axes, shade trees in the lawns, cypresses at the gates
        palm = rng.choice((PHOENIX, FAN)); shade = rng.choice((FICUS, ORANGE, OLIVE, CUBE))
        for a in axes[:2]:
            for l in lines(a.intersection(p)):
                for q, tx, tz in s.along(l, 9.0, 4.5):
                    for sd in (1, -1):
                        t = Point(q.x - tz * 2.9 * sd, q.y + tx * 2.9 * sd)
                        if c.distance(t) > rp + 1.2 and p.buffer(-3.4).contains(t): s.tree(t.x, t.y, palm)
        for q in lawns:
            core = q.buffer(-2.7)
            if core.area > 4: s.scatter(core.difference(unary_union([Point(t[0], t[1]).buffer(3.6) for t in s.trees[-160:]])), 6.2, (shade, shade, FICUS, shade))
        for a in axes[:2]:
            for e in lines(a.intersection(p)):
                for end, o in ((e.coords[0], e.coords[-1]), (e.coords[-1], e.coords[0])):
                    t = np.array(o) - end; t = t / (np.linalg.norm(t) or 1)
                    for sd in (1, -1):
                        q = Point(end[0] + t[0] * 1.6 - t[1] * 2.3 * sd, end[1] + t[1] * 1.6 + t[0] * 2.3 * sd)
                        if p.contains(q): s.tree(q.x, q.y, CYPRESS, .8)

    def small(s, p):
        """traffic islands and corners: a lawn, a bed in the national colours and one good tree"""
        c = polylabel(p, .5); R = c.distance(p.exterior); s.lawn.append(p); [s.hedge(g.exterior, .38, .4) for g in polys(p.buffer(-.5))]
        if R > 1.6: s.beds.append((c.buffer(min(R * .55, 4)), s.rng.randrange(4)))
        if R > 9: s.fountains.append((c.x, c.y, 2.6)); [s.tree(c.x + math.cos(a) * R * .74, c.y + math.sin(a) * R * .74, FAN) for a in np.arange(0, 6.28, .785)]
        elif R > 2.2: s.tree(c.x, c.y, s.rng.choice((PHOENIX, OLIVE, FAN)), 1.15)

    # ---- a large park: mapped footways plus a ring, groves, clearings
    def park(s, p, foot, outside, dense=7.5, kinds=(PINE, EUCA, PINE, FICUS, OLIVE, PHOENIX), wall=True):
        rng = s.rng; A = p.area; inset = 7 if A > 5000 else 4.5; ring = p.buffer(-inset).buffer(-3).buffer(3); segs = [q for q in lines(foot.intersection(p)) if q.length > 4]
        for q in polys(ring): segs.append(LineString(q.exterior.simplify(1.5).coords))
        net = unary_union(segs) if segs else None; gates = []
        if net is not None:                                         # gates where the town comes closest
            n = max(2, int(p.exterior.length / 130)); per = p.exterior
            for i in range(n):
                q = per.interpolate((i + .5) / n, normalized=True)
                if outside.distance(q) > 14: continue
                t = net.interpolate(net.project(q)) if net.geom_type == "LineString" else min((g.interpolate(g.project(q)) for g in lines(net)), key=q.distance); gates.append(q); segs.append(LineString([q, t]))
        c = polylabel(p, 2.0); R = c.distance(p.exterior)
        if R > 16: segs += [LineString([c, min((g.interpolate(g.project(c.buffer(R).exterior.interpolate(f, normalized=True))) for g in lines(net)), key=c.distance)]) for f in (0, .33, .66)] if net is not None else []
        rp = min(R * .3, 12) if R > 10 else 0; paths = unary_union([g.buffer(1.5) for g in segs] + ([c.buffer(rp)] if rp else [])).intersection(p); s.paths.append(paths); lawns = [q for q in polys(p.difference(paths)) if q.area > 4]; s.lawn += lawns; free = p.difference(paths.buffer(1.1)).buffer(-1.6)
        if rp > 5: s.fountains.append((c.x, c.y, round(min(rp * .42, 4.4), 1))); [s.bench(c.x + math.cos(a) * (rp - .8), c.y + math.sin(a) * (rp - .8), -math.cos(a), -math.sin(a)) for a in np.arange(.26, 6.28, 1.047)]
        for g in segs:
            for i, (q, tx, tz) in enumerate(s.along(g, 13.0)):
                sd = 1 if i % 2 else -1; x, z = q.x - tz * 1.15 * sd, q.y + tx * 1.15 * sd
                if not p.contains(Point(x, z)): continue
                if i % 3 == 0: s.lamps.append((q.x - tz * 1.7 * sd, q.y + tx * 1.7 * sd, math.atan2(tx * sd, tz * sd)))
                elif i % 3 == 1: s.bench(x, z, tz * sd, -tx * sd)
                else:
                    b = Point(q.x - tz * 2.7 * sd, q.y + tx * 2.7 * sd).buffer(1.25, quad_segs=5)
                    if p.contains(b) and not paths.intersects(b.buffer(-.2)): s.beds.append((b, rng.randrange(4)))
        if A > 2500:                                                # somewhere for the children
            q = max((q for q in lawns if q.area > 260), key=lambda q: polylabel(q, 2).distance(q.exterior) - q.centroid.distance(c) * .02, default=None)
            if q is not None:
                o = polylabel(q, 1.0)
                if o.distance(q.exterior) > 8 and o.distance(c) > rp + 8: s.play.append((o.x, o.y, round(rng.random() * 3.14, 2))); free = free.difference(o.buffer(8.5))
        for q in polys(free): s.scatter(q, dense, kinds)
        if wall: opening = unary_union([g.buffer(2.6) for g in gates]) if gates else Point(1e6, 0); [s.walls.append((l, 1.9, "railing")) for g in polys(p.buffer(-.3)) for l in lines(g.exterior.difference(opening)) if l.length > 1.5]
        else: [s.hedge(g.exterior.difference(paths.buffer(.6)), .8, .7) for g in polys(p.buffer(-.8))]

    def cemetery(s, p, outside):
        """low graves in rows facing the same way, cypresses, a whitewashed wall"""
        q = max(polys(p.buffer(-4)), key=lambda g: g.area, default=p.buffer(-.5)); rot = .62; c = p.centroid; x0, z0, x1, z1 = affinity.rotate(q, rot, origin=c, use_radians=True).bounds; aisle = Polygon(); mid = LineString([(c.x - 400 * math.cos(rot), c.y + 400 * math.sin(rot)), (c.x + 400 * math.cos(rot), c.y - 400 * math.sin(rot))]).intersection(p)
        path = unary_union([mid.buffer(1.4), q.exterior.buffer(1.2)]).intersection(p); s.paths.append(path); s.lawn.append(p.difference(path)); keep = q.difference(path.buffer(1.2)); shapely.prepare(keep)
        for i, x in enumerate(np.arange(x0, x1, 2.5)):
            for z in np.arange(z0, z1, 3.4):
                if s.rng.random() < .2: continue
                g = affinity.rotate(Point(x + s.rng.uniform(-.2, .2), z + s.rng.uniform(-.25, .25)), -rot, origin=c, use_radians=True)
                if shapely.contains_xy(keep, g.x, g.y): s.graves.append((g.x, g.y, rot + s.rng.uniform(-.05, .05)))
        for l in lines(q.exterior):
            for t, tx, tz in s.along(l, 7.5): s.tree(t.x, t.y, CYPRESS if s.rng.random() < .8 else PINE)
        [s.walls.append((LineString(g.exterior.coords), 2.1, "white")) for g in polys(p.buffer(-.3))]

    def school(s, p, road, built):
        """a walled yard: gate to the street, trees along the wall, a court"""
        g = min((p.exterior.interpolate(d) for d in np.arange(0, p.exterior.length, 4)), key=road.distance); tint = s.rng.randrange(3)
        for l in [l for k in polys(p.buffer(-.4)) for l in lines(k.exterior.difference(g.buffer(2.6)).difference(built.buffer(.3)))]:
            if l.length > 2: s.walls.append((l.simplify(.2), 2.7, f"school{tint}"))
        yard = p.difference(built.buffer(1.5)); s.yards.append(yard)
        for l in [LineString(k.exterior.coords) for k in polys(p.buffer(-2.4))]:
            for t, tx, tz in s.along(l, 9.5):
                if yard.contains(t) and t.distance(g) > 5: s.pits.append((t.x, t.y)); s.tree(t.x, t.y, FICUS if tint else ORANGE)
        for q in sorted(polys(yard.buffer(-4)), key=lambda q: -q.area)[:1]:       # a ball court where one fits
            c = polylabel(q, 1.5)
            for a in np.arange(0, 3.14, .26):
                r = affinity.rotate(box(c.x - 13, c.y - 7, c.x + 13, c.y + 7), a, use_radians=True)
                if q.contains(r): s.courts.append((c.x, c.y, a)); return
            for _ in range(3): x, z = c.x + s.rng.uniform(-4, 4), c.y + s.rng.uniform(-4, 4); s.bench(x, z, 0, 1)

    def esplanade(s, p):
        """a big paved square: double rows of trees in pits, raised flower beds, a fountain, a newsstand"""
        rng = s.rng; c = middle(p, 2.0); R = c.distance(p.exterior); palm = rng.choice((PHOENIX, FAN)); k = 0
        for r, step, kind in ((3.0, 9.0, palm), (11.5, 8.0, CUBE)):
            q0 = p.buffer(-r, join_style="mitre")
            if r > 5 and (p.area < 4500 or R < 20): break
            for q in polys(q0):
                if q.area < 60: continue
                for l in lines(q.simplify(1).exterior):
                    for i, (t, tx, tz) in enumerate(s.along(l, step)):
                        k += 1; s.pits.append((t.x, t.y)); s.tree(t.x, t.y, kind, 1.05); m = Point(t.x + tx * step / 2, t.y + tz * step / 2)
                        if not q0.buffer(.6).contains(m): continue
                        inw = np.array((tz, -tx)); inw = inw if q0.buffer(-1).contains(Point(m.x + inw[0] * 1.6, m.y + inw[1] * 1.6)) else -inw
                        if i % 4 == 1: s.lamps.append((m.x, m.y, math.atan2(-inw[1], inw[0])))
                        elif i % 2 == 0: s.bench(m.x, m.y, *inw)
        if R > 13:
            s.fountains.append((c.x, c.y, round(min(R * .2, 5.2), 1))); d = min(R * .2, 5.2) + 5
            for i in range(8):
                a = i * math.pi / 4; b = affinity.rotate(box(c.x + d, c.y - 2.4, c.x + d + 1.7, c.y + 2.4), a, origin=c, use_radians=True)
                if p.contains(b): s.beds.append((b, rng.randrange(4))); s.hedges += [(l, .45, .35) for l in lines(b.buffer(.1, join_style="mitre").exterior)]; x, z = c.x + math.cos(a) * (d + 2.9), c.y + math.sin(a) * (d + 2.9); s.bench(x, z, math.cos(a), math.sin(a))
        if p.area > 1500:
            q = p.buffer(-6.5); q = max(polys(q), key=lambda g: g.area, default=None)
            if q is not None: t = q.exterior.interpolate(.13, normalized=True); s.kiosks.append((t.x, t.y, math.atan2(c.x - t.x, c.y - t.y)))
