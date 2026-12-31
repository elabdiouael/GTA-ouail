"""Overture/OSM extract -> game layout (metres, +X east, +Z south, Solaris-relative).

Reads the parquet files written by fetch_overture.py and writes:
  <work>/layout.pkl            geometry used by build_city.py (Blender)
  public/world/oujda/city.json  road graph, building colliders, signals, places
  public/world/oujda/surface.bin  gzip'd 1 m ground-class raster
"""
import sys, json, math, gzip, pickle, random, re, collections
import pyarrow.parquet as pq, numpy as np, shapely
from shapely import affinity
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union, linemerge
from shapely.strtree import STRtree

WORK, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0, OX, OZ = -1.9174, 34.6825, 0.0, 2130.0
KX = 111320 * math.cos(math.radians(LAT0)); KZ = 110922
W, E, S, N = -1.9318, -1.9030, 34.6715, 34.6935
W2, E2, S2 = -1.9378, -1.9245, 34.6562                      # south-west extension down to the Stade d'Honneur
px = lambda lon: (lon - LON0) * KX + OX
pz = lambda lat: -(lat - LAT0) * KZ + OZ
AREA = box(px(W), pz(N), px(E), pz(S)).union(box(px(W2), pz(S) - 60, px(E2), pz(S2)))
print("area", [round(v) for v in AREA.bounds])
rng = random.Random(994)   # the year Oujda was founded
def rd(n):
    """both extracts, without the features they share"""
    a = pq.read_table(f"{WORK}/oujda_{n}.parquet").to_pylist(); ids = {q["id"] for q in a}
    return a + [q for q in pq.read_table(f"{WORK}/ext/oujda_{n}.parquet").to_pylist() if q["id"] not in ids]

def geom(rec):
    g = shapely.from_wkb(rec["geometry"])
    return shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX + OX, -(c[:, 1] - LAT0) * KZ + OZ]))
def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon" and not p.is_empty] if g.geom_type != "GeometryCollection" else [q for p in g.geoms for q in polys(p)]
name = lambda r: re.sub(r"\s*[\u0600-\u06FF].*$", "", ((r["names"] or {}).get("primary") or "")).strip()

# ------------------------------------------------------------------ roads
WIDTH = dict(trunk=15, primary=12.5, secondary=10.5, tertiary=9, residential=7.4, unclassified=7.4, living_street=6.4, service=4.6, pedestrian=6)
SPEED = dict(trunk=17, primary=14, secondary=12.5, tertiary=11, residential=9, unclassified=9, living_street=6, service=5)
DRIVE = set(SPEED) - {"service"}
segs = []
for r in rd("r"):
    if r["subtype"] != "road" or r["class"] not in WIDTH: continue
    flags = {v for f in (r["road_flags"] or []) for v in f["values"]}
    if "is_tunnel" in flags or "is_under_construction" in flags: continue
    oneway = any(a["access_type"] == "denied" and a["when"] and a["when"]["heading"] == "backward" and not a["when"]["mode"] and not a["when"]["vehicle"] and not a["when"]["using"] for a in (r["access_restrictions"] or []))
    segs.append(dict(cls=r["class"], name=name(r), ow=oneway, g=geom(r), con=r["connectors"], link="is_link" in flags))

# split segments at connectors that several drivable segments share
use = collections.Counter(c["connector_id"] for s in segs if s["cls"] in DRIVE for c in s["con"])
ends = collections.Counter(s["con"][i]["connector_id"] for s in segs if s["cls"] in DRIVE for i in (0, -1))
nodes, edges = {}, []
for s in segs:
    if s["cls"] not in DRIVE: continue
    cs = sorted([c for c in s["con"] if use[c["connector_id"]] > 1 or ends[c["connector_id"]]], key=lambda c: c["at"])
    for a, b in zip(cs, cs[1:]):
        if b["at"] - a["at"] < 1e-6: continue
        ln = shapely.ops.substring(s["g"], a["at"], b["at"], normalized=True)
        if ln.length < 1 or not AREA.contains(ln): continue
        nodes.setdefault(a["connector_id"], ln.coords[0]); nodes.setdefault(b["connector_id"], ln.coords[-1])
        edges.append(dict(a=a["connector_id"], b=b["connector_id"], g=ln, cls=s["cls"], name=s["name"], ow=s["ow"], w=WIDTH[s["cls"]] * (0.72 if s["ow"] and s["cls"] in ("trunk", "primary", "secondary") else 1)))
# merge degree-2 chains of the same street
def merge_pass():
    adj = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if e: adj[e["a"]].append(i); adj[e["b"]].append(i)
    n = 0
    for nd, l in adj.items():
        if len(l) != 2 or l[0] == l[1]: continue
        e, f = edges[l[0]], edges[l[1]]
        if not e or not f or (e["cls"], e["name"], e["ow"]) != (f["cls"], f["name"], f["ow"]): continue
        if e["b"] != nd: e, f = f, e
        rev = lambda q: dict(q, a=q["b"], b=q["a"], g=LineString(list(q["g"].coords)[::-1]))
        if e["b"] != nd:
            if e["ow"]: continue
            e = rev(e)
        if f["a"] != nd:
            if f["ow"]: continue
            f = rev(f)
        if e["b"] != nd or f["a"] != nd or e["a"] == f["b"]: continue
        if e["g"].length + f["g"].length > 260: continue
        edges[l[0]] = dict(e, b=f["b"], g=LineString(list(e["g"].coords) + list(f["g"].coords)[1:])); edges[l[1]] = None; n += 1
    return n
while merge_pass(): edges = [e for e in edges if e]
edges = [e for e in edges if e]
# keep the largest strongly connected component so traffic and GPS never dead-end
import sys as _s; _s.setrecursionlimit(20000)
def scc():
    out, inn = collections.defaultdict(list), collections.defaultdict(list)
    for e in edges:
        out[e["a"]].append(e["b"]); inn[e["b"]].append(e["a"])
        if not e["ow"]: out[e["b"]].append(e["a"]); inn[e["a"]].append(e["b"])
    def reach(st, g):
        seen, q = {st}, [st]
        while q:
            for v in g[q.pop()]:
                if v not in seen: seen.add(v); q.append(v)
        return seen
    best = set()
    for st in list(out)[::97]:
        if st in best: continue
        c = reach(st, out) & reach(st, inn)
        if len(c) > len(best): best = c
    return best
keep = scc(); allroads = list(edges)
edges = [e for e in edges if e["a"] in keep and e["b"] in keep]
print("graph", len(keep), "nodes", len(edges), "edges of", len(allroads))

# ------------------------------------------------------------------ areas
ax0, az0, ax1, az1 = AREA.bounds
COAST = 640.0
coast = lambda x: COAST + 16 * math.sin(x / 130) + 9 * math.sin(x / 47 + 1) + max(0, abs(x) - 900) * 0.12
shore = [(x, coast(x)) for x in np.arange(ax0 - 260, ax1 + 261, 12)]
FULL = box(ax0 - 260, COAST - 60, ax1 + 260, az1 + 160)            # playable mainland incl. the plain
land = Polygon(shore + [(ax1 + 260, az1 + 160), (ax0 - 260, az1 + 160)]).buffer(0)
sand = Polygon(shore + [(x, z + 46 + 10 * math.sin(x / 60)) for x, z in shore[::-1]]).buffer(0)
# approach road: bridge landing (0, 640) -> plain -> first big northern junction
def approach():
    major = {n for e in edges for n in (e["a"], e["b"]) if e["cls"] in ("trunk", "primary", "secondary")}
    tgt = min(major, key=lambda k: nodes[k][1] * 1.0 + abs(nodes[k][0]) * 0.55)
    tx, tz = nodes[tgt][:2]; print("approach ->", round(tx), round(tz), {e["name"] for e in edges if tgt in (e["a"], e["b"])})
    P0, P1, P2, P3 = (0, 640), (0, 640 + (tz - 640) * .55), (tx, tz - (tz - 640) * .45), (tx, tz)
    b = lambda t: tuple((1-t)**3*P0[i] + 3*(1-t)**2*t*P1[i] + 3*(1-t)*t*t*P2[i] + t**3*P3[i] for i in (0, 1))
    return tgt, LineString([b(t) for t in np.linspace(0, 1, 40)])
tgt, appr = approach()
nodes["bridge"] = (0.0, 640.0); ap = dict(a="bridge", b=tgt, g=appr, cls="trunk", name="Route de Saïdia", ow=False, w=16.0)
edges.append(ap); allroads.append(ap)
segs.append(dict(cls="trunk", name="Route de Saïdia", ow=False, g=appr, con=[], link=False))
road_lines = [(s["g"] if s["name"] == "Route de Saïdia" else s["g"].intersection(AREA), WIDTH[s["cls"]] * (0.72 if s["ow"] and s["cls"] in ("trunk", "primary", "secondary") else 1), s["cls"]) for s in segs]
road_poly = unary_union([g.buffer(w / 2, cap_style="round", join_style="round", quad_segs=5) for g, w, c in road_lines if c != "pedestrian" and not g.is_empty])
road_poly = road_poly.buffer(3.2, quad_segs=4).buffer(-3.2, quad_segs=4).buffer(-1, quad_segs=3).buffer(1, quad_segs=3)      # round junction corners
road_poly = road_poly.simplify(0.07).intersection(FULL).buffer(0)
road_poly = unary_union([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 9]) for p in polys(road_poly)])
# Stade d'Honneur: the mapped outline, pitch and stands; u = across the pitch (east), v = along it (south)
lu = [(r, geom(r)) for r in rd("lu")]; near_st = Point(-1561, 4669)
STADE_LOT = next(g for r, g in lu if r["class"] == "stadium" and "Honneur" in name(r))
c_ = min((g for r, g in lu if r["class"] == "pitch" and 7000 < g.area < 7200), key=lambda g: g.distance(near_st)); STADE_PITCH = c_
STADE = dict(lot=STADE_LOT, pitch=c_, c=c_.minimum_rotated_rectangle.centroid.coords[0], long=(0.29367727, 0.95590463), field=next(g for r, g in lu if r["class"] == "pitch" and 6800 < g.area < 6950 and g.distance(near_st) < 400), municipal=next(g for r, g in lu if r["class"] == "pitch" and g.distance(Point(1102, 1771)) < 1))
GREEN = {"garden", "grass", "park", "meadow", "playground", "pitch", "cemetery", "grave_yard", "village_green", "recreation_ground"}
green = unary_union([geom(r).buffer(0) for r in rd("lu") if r["class"] in GREEN and "olygon" in geom(r).geom_type]).intersection(land).difference(road_poly.buffer(2.2)).buffer(-0.3).buffer(0.0)
green = unary_union([p for p in polys(green.simplify(0.5)) if p.area > 25]).difference(STADE_LOT.buffer(2))
pitch = unary_union([geom(r).buffer(0) for r in rd("lu") if r["class"] == "pitch" and "olygon" in geom(r).geom_type]).intersection(green)
fields = FULL.intersection(land).difference(AREA.buffer(6)).difference(road_poly.buffer(1.5)).difference(sand)
basins = [p for r in rd("w") if r["class"] == "basin" for p in polys(geom(r)) if AREA.contains(p)]

# ------------------------------------------------------------------ buildings
PLACES = [("Bab Sidi Abdelwahab", "Porte Est de la Médina", -1.9101, 34.6798), ("Bab El Gharbi", "Porte Ouest & Remparts", -1.9159, 34.6773), ("Médina d'Oujda", "Souks & Grande Mosquée", -1.9131, 34.6789),
  ("Place du 16 Août", "Tour de l'Horloge", -1.9152, 34.6829), ("Boulevard Mohammed V", "Cafés & Arcades", -1.9178, 34.6815), ("Gare d'Oujda", "Place de la Gare", -1.9232, 34.6808),
  ("Théâtre Mohammed VI", "Place du 3 Mars", -1.9296, 34.6785), ("Souk El Fellah", "Souks de l'Est", -1.9047, 34.6805), ("Stade d'Honneur", "Complexe Sportif d'Oujda", -1.93515, 34.66096), ("Stade Municipal", "Rue Yanaoun", -1.9054, 34.6859), ("Boulevard El Kadiri", "Hay Al Qods", -1.92937, 34.6631), ("Place 20 Août", "Quartier Sud-Ouest", -1.93258, 34.66834),
  ("Place Ziri Ibn Attia", "Oujda Nord", -1.9183, 34.6905), ("Parc Lalla Aïcha", "Jardins & Piscine", -1.9056, 34.6732), ("Hôpital El Farabi", "Quartier Sud", -1.9143, 34.6750), ("Place Jeddah", "Marché Couvert", -1.9160, 34.6845)]
places = [(n, s, px(lo), pz(la)) for n, s, lo, la in PLACES]
near = lambda x, z: min(places, key=lambda p: (p[2] - x) ** 2 + (p[3] - z) ** 2)[0]
MEDINA = affinity.scale(Point(px(-1.9131), pz(34.6787)).buffer(1, quad_segs=16), 285, 265)
WALLS = [geom(r) for r in rd("i") if r["class"] in ("wall", "defensive")]
LANDMARK = {"Grande Mosquée Al Aadam", "Église Saint-Louis d'Anjou", "Vieille Gare ONCF Oujda", "Gare ONCF Oujda", "Théâtre Mohammed VI", "Marché Couvert"}
road_tree = STRtree([g for g, _, _ in road_lines]); keepclear = road_poly.buffer(1.7, quad_segs=2)
shapely.prepare(keepclear); shapely.prepare(land)
BIGC = {"trunk", "primary", "secondary"}
a_big = lambda q, ks: any(road_lines[k][2] in BIGC and road_lines[k][0].distance(q) < 12 for k in ks)
raw = []
for r in rd("b"):
    if r["is_underground"]: continue
    nm = name(r)
    for p in polys(geom(r).buffer(0)):
        if not AREA.contains(p) or p.area < 18 or p.intersects(STADE_LOT): continue
        raw.append((p, r, nm))
marks = [dict(name=nm, poly=p, h=r["height"]) for p, r, nm in raw if nm in LANDMARK]
mark_u = unary_union([m["poly"].minimum_rotated_rectangle.buffer(5) for m in marks])
bld = []
for p, r, nm in raw:
    if nm in LANDMARK or p.intersection(mark_u).area > 0.35 * p.area: continue
    if keepclear.intersects(p): p = p.difference(keepclear)
    q = max(polys(p), key=lambda a: a.area, default=None)
    if q is None: continue
    q = q.simplify(0.55).buffer(0); q = max(polys(q), key=lambda a: a.area, default=None)
    if q is None or q.area < 26 or not land.contains(q.centroid): continue
    mr = q.minimum_rotated_rectangle.exterior.coords; sides = sorted([math.dist(mr[0], mr[1]), math.dist(mr[1], mr[2])])
    if sides[0] < 3.2: continue
    q = Polygon(q.exterior, [h for h in q.interiors if Polygon(h).area > 40])
    q = shapely.geometry.polygon.orient(q)
    c = q.centroid; zone = near(c.x, c.y)
    h, f, a = r["height"], r["num_floors"], q.area; zone = "medina" if MEDINA.contains(c) else zone
    if not h and f: h = f * 3.25 + 1
    if not h:
        k = rng.random(); a = q.area; core = math.hypot(c.x - px(-1.9178), c.y - pz(34.6815))
        if MEDINA.contains(c): zone = "medina"; h = 3.4 + 3.1 * (k > .25) + 3.0 * (k > .85)
        elif a < 45: h = 3.4 + 3.0 * (k > .6)
        elif core < 420: zone = "centre"; h = 4.2 + 3.2 * (1 + int(k * k * 6.5)) if a < 900 else 4.2 + 3.2 * (1 + int(k * 3))
        elif core < 900: h = 3.6 + 3.1 * (1 + int(k * k * 4.6))
        else: h = 3.5 + 3.1 * (int(k * k * 3.8))
        if a > 1500: h = min(h, 10)
    big = road_tree.query(q.buffer(9)); 
    if a_big(q, big) and zone != "medina" and h < 14 and rng.random() < .45 and q.area > 110: h += 6.2 + 3.1 * int(rng.random() * 3); 
    h = 4.9 if h < 5.8 else 4.9 + 3.1 * max(1, round((h - 4.9) / 3.1))      # whole storeys: 4 m ground floor, 3.1 m floors, .9 m parapet
    bld.append(dict(p=q, h=float(min(h, 118)), zone=zone, name=nm, mosque="mosqu" in nm.lower() or "masjid" in nm.lower(), cls=r["class"] or r["subtype"] or "", seed=rng.randrange(1 << 16)))
# drop overlaps (ML footprints drawn over OSM ones)
bld.sort(key=lambda b: -b["p"].area); tr = STRtree([b["p"] for b in bld]); dead = set()
for i, b in enumerate(bld):
    if i in dead: continue
    for j in tr.query(b["p"]):
        if j > i and j not in dead and b["p"].intersection(bld[j]["p"]).area > 0.3 * bld[j]["p"].area: dead.add(int(j))
bld = [b for i, b in enumerate(bld) if i not in dead]
print("buildings", len(bld), "verts", sum(len(b["p"].exterior.coords) for b in bld), "landmarks", [(m["name"], round(m["poly"].centroid.x), round(m["poly"].centroid.y), round(m["poly"].area)) for m in marks])

# the extract has few footprints inside the medina: rebuild its dense fabric of small courtyard houses around derbs
ped = unary_union([g.buffer(2.0) for g, w, c in road_lines if c in ("pedestrian", "living_street") and not g.is_empty] + [geom(r).buffer(0) for r in rd("lu") if r["class"] in ("pedestrian", "plaza") and "olygon" in geom(r).geom_type])
free = MEDINA.intersection(land).difference(unary_union([keepclear, ped, green.buffer(2), mark_u.buffer(5)] + [b["p"].buffer(.02) for b in bld if MEDINA.buffer(60).intersects(b["p"])] + [LineString([(686, 2411), (636, 2430)]).buffer(17), LineString([(108, 2716), (160, 2697)]).buffer(15)]))
cuts = []; cxm, czm = MEDINA.centroid.x, MEDINA.centroid.y
for k in range(-14, 15):
    for ang in (.42, .42 + math.pi / 2):                    # derbs, gently crooked
        o = k * 23 + rng.uniform(-3, 3); ux, uz = math.cos(ang), math.sin(ang); ph = rng.random() * 6
        cuts.append(LineString([(cxm + ux * t - uz * (o + 2.6 * math.sin(t / 27 + ph)), czm + uz * t + ux * (o + 2.6 * math.sin(t / 27 + ph))) for t in range(-330, 331, 11)]).buffer(1.25))
n0 = len(bld)
for blk in polys(free.difference(unary_union(cuts)).buffer(-.4).buffer(.4)):
    if blk.area < 30: continue
    mr = blk.minimum_rotated_rectangle.exterior.coords; e0 = (mr[1][0] - mr[0][0], mr[1][1] - mr[0][1]); L0, L1 = math.dist(mr[0], mr[1]), math.dist(mr[1], mr[2]); e1 = (mr[2][0] - mr[1][0], mr[2][1] - mr[1][1]); na, nb_ = max(1, round(L0 / 9.5)), max(1, round(L1 / 9.5))
    for i in range(na):
        for j in range(nb_):
            c_ = lambda s, t: (mr[0][0] + e0[0] * s / na + e1[0] * t / nb_, mr[0][1] + e0[1] * s / na + e1[1] * t / nb_)
            for q in polys(Polygon([c_(i, j), c_(i + 1, j), c_(i + 1, j + 1), c_(i, j + 1)]).intersection(blk)):
                if q.area < 24: continue
                q = shapely.geometry.polygon.orient(q.simplify(.4)); bld.append(dict(p=q, h=4.9 + 3.1 * (1 + (rng.random() > .72) - (rng.random() > .86)), zone="medina", name="", mosque=False, cls="house", seed=rng.randrange(1 << 16)))
print("medina infill", len(bld) - n0)
# whole quarters are missing from the extract too: terraces of narrow houses along the empty streets
used = unary_union([geom(r).buffer(0) for r in rd("lu") if "olygon" in geom(r).geom_type and r["class"] not in ("residential", "commercial", "retail", "industrial", "construction")] + [STADE_LOT.buffer(12), MEDINA.buffer(12), mark_u.buffer(30), green.buffer(3), Point(px(-1.9232), pz(34.6808)).buffer(60)] + [unary_union([p for p in polys(geom(r).buffer(0))]) for r in rd("w")])
tr2 = STRtree([b["p"] for b in bld]); n1 = len(bld)
for blk in polys(AREA.buffer(-8).difference(road_poly.buffer(1.9, quad_segs=1)).difference(used)):
    if blk.area < 350 or blk.area > 52000: continue
    mine = [bld[k]["p"] for k in tr2.query(blk, predicate="intersects")]; cover = sum(q.intersection(blk).area for q in mine) / blk.area
    if cover > .42: continue
    body = blk.difference(unary_union([q.buffer(1.2, join_style="mitre") for q in mine])).buffer(-.6).buffer(.6)
    mr = blk.minimum_rotated_rectangle.exterior.coords; e0 = (mr[1][0] - mr[0][0], mr[1][1] - mr[0][1]); e1 = (mr[2][0] - mr[1][0], mr[2][1] - mr[1][1]); L0, L1 = math.hypot(*e0), math.hypot(*e1)
    if L1 > L0: e0, e1, L0, L1 = e1, e0, L1, L0; o = mr[1]
    else: o = mr[0]
    if o is mr[1]: e1 = (-e1[0], -e1[1])                    # keep both axes pointing into the block
    ux, uz, vx, vz = e0[0] / L0, e0[1] / L0, e1[0] / L1, e1[1] / L1; v = 0.0; k = 0
    while v < L1 - 5:                                        # two back-to-back rows, then a lane
        dep = 11.5 if L1 - v > 15 else L1 - v; u = 0.0
        while u < L0 - 4:
            w = rng.uniform(7.5, 11.5)
            q = Polygon([(o[0] + ux * a + vx * b_, o[1] + uz * a + vz * b_) for a, b_ in ((u, v), (u + w, v), (u + w, v + dep), (u, v + dep))]).intersection(body); q = max(polys(q), key=lambda a: a.area, default=None); u += w
            if q is None or q.area < 42 or rng.random() < .07: continue
            q = shapely.geometry.polygon.orient(q.simplify(.4)); kk = rng.random(); zone = near(*q.centroid.coords[0]); bld.append(dict(p=q, h=4.9 + 3.1 * (1 + (kk > .45) + (kk > .86) - (kk < .12)), zone=zone, name="", mosque=False, cls="house", seed=rng.randrange(1 << 16)))
        v += dep + (0.02 if k % 2 == 0 else 6.2); k += 1
print("street infill", len(bld) - n1)
# vacant plots: bare earth instead of paving
lots = land.intersection(AREA).difference(unary_union([road_poly.buffer(5), green, STADE_LOT.buffer(3), ped.buffer(4), MEDINA.buffer(10)] + [b["p"].buffer(4) for b in bld] + [m["poly"].buffer(22) for m in marks])).buffer(-5).buffer(4.8)
lots = unary_union([p.simplify(.5) for p in polys(lots) if p.area > 160]); print("lots ha", round(lots.area / 1e4))

# ------------------------------------------------------------------ props & rails
btree = STRtree([b["p"] for b in bld]); inb = lambda pt, d=0.6: any(bld[k]["p"].distance(pt) < d for k in btree.query(pt.buffer(d)))
shapely.prepare(road_poly)
okp = lambda pt: land.contains(pt) and not road_poly.contains(pt) and not inb(pt) and not mark_u.contains(pt) and not STADE_LOT.contains(pt)
trees = []
for r in rd("l"):
    g = geom(r)
    if r["class"] == "tree" and g.geom_type == "Point": trees.append(g)
    elif r["class"] == "tree_row" and g.geom_type == "LineString": trees += [g.interpolate(d) for d in np.arange(0, g.length, 8)]
lamps, cars, benches = [], [], []
for e in allroads:
    L = e["g"].length; big = e["cls"] in ("trunk", "primary", "secondary")
    if L < 26: continue
    step = 34 if big else 42; off = e["w"] / 2 + 1.0; k = 0
    for d in np.arange(13, L - 12, step):
        a, b = e["g"].interpolate(d - .5), e["g"].interpolate(d + .5); tx, tz = b.x - a.x, b.y - a.y; m = math.hypot(tx, tz) or 1; tx /= m; tz /= m
        for sd in ((1, -1) if big and not e["ow"] else ((1,) if (k % 2) else (-1,))):
            q = Point(a.x - tz * off * sd, a.y + tx * off * sd)
            if okp(q): lamps.append((q.x, q.y, math.atan2(tz * sd, -tx * sd)))
            if big or rng.random() < .45:
                a2 = e["g"].interpolate(min(L - 6, d + step / 2)); t = Point(a2.x - tz * (off + .5) * sd, a2.y + tx * (off + .5) * sd)
                if okp(t): trees.append(t)
        k += 1
    # kerb-side parking on calmer streets
    if e["cls"] in ("residential", "tertiary", "unclassified") and L > 40:
        for d in np.arange(16, L - 16, 6.6):
            if rng.random() > .30: continue
            a, b = e["g"].interpolate(d - .5), e["g"].interpolate(d + .5); tx, tz = b.x - a.x, b.y - a.y; m = math.hypot(tx, tz) or 1; tx /= m; tz /= m
            sd = 1 if e["ow"] or rng.random() < .5 else -1; o = e["w"] / 2 - 1.05
            cars.append((a.x - tz * o * sd, a.y + tx * o * sd, math.atan2(tx * sd, tz * sd)))
for p in polys(green):
    if pitch.intersects(p.centroid): continue
    minx, miny, maxx, maxy = p.bounds
    for _ in range(int(min(140, p.area / 130))):
        q = Point(rng.uniform(minx, maxx), rng.uniform(miny, maxy))
        if p.contains(q): trees.append(q)
olive = []
for gx in np.arange(ax0 - 240, ax1 + 240, 13):
    for gz in np.arange(COAST + 90, az1 + 150, 13):
        if AREA.distance(Point(gx, gz)) > 20 and math.sin(gx / 190) * math.cos(gz / 120) > .15 and rng.random() < .85:
            q = Point(gx + rng.uniform(-2, 2), gz + rng.uniform(-2, 2))
            if (gz < 1000 or rng.random() < .5) and land.contains(q) and road_poly.distance(q) > 7: olive.append((q.x, q.y, 2, rng.uniform(.8, 1.3)))
for p in polys(lots):
    minx, miny, maxx, maxy = p.bounds
    for _ in range(int(min(60, p.area / 420))):
        q = Point(rng.uniform(minx, maxx), rng.uniform(miny, maxy))
        if p.contains(q): trees.append(q)
grid, tt = set(), []
for t in trees:
    k = (int(t.x // 3.5), int(t.y // 3.5))
    if k in grid or not okp(t): continue
    grid.add(k); z = near(t.x, t.y)
    tt.append((t.x, t.y, 1 if rng.random() < .55 else 0, rng.uniform(.8, 1.25)))
tt += olive
cgrid, cc = set(), []
for c in cars:
    k = (int(c[0] // 4), int(c[1] // 4))
    if any((k[0] + i, k[1] + j) in cgrid for i in (-1, 0, 1) for j in (-1, 0, 1)): continue
    cgrid.add(k); cc.append(c)
sig = []
for r in rd("i"):
    if r["class"] == "traffic_signals":
        g = geom(r)
        if AREA.contains(g): sig.append((g.x, g.y))
tram = []
stops = [(geom(r).centroid.x, geom(r).centroid.y) for r in rd("i") if r["class"] == "bus_stop" and okp(geom(r).centroid)]
print("trees", len(tt), "lamps", len(lamps), "parked", len(cc), "signals", len(sig), "tram", [round(t.length) for t in tram], "stops", len(stops))

pickle.dump(dict(area=AREA.bounds, land=land, road=road_poly, green=green, pitch=pitch, stade=STADE, basins=basins, bld=bld, marks=marks, edges=allroads, trees=tt, lamps=lamps, tram=tram, stops=stops, places=places, sand=sand, fields=fields, lots=lots, full=FULL.bounds, walls=WALLS, medina=MEDINA, signals=sig,
  cross=[(geom(r).x, geom(r).y) for r in rd("i") if r["class"] == "crossing" and geom(r).geom_type == "Point" and AREA.contains(geom(r))],
  ped=[(g, w) for g, w, c in road_lines if c == "pedestrian" and not g.is_empty]), open(f"{WORK}/layout.pkl", "wb"))

# ------------------------------------------------------------------ runtime data
ids = {}; NN = []
def nid(k):
    if k not in ids: ids[k] = len(NN); NN.append([round(nodes[k][0], 1), round(nodes[k][1], 1)])
    return ids[k]
names = sorted({e["name"] for e in edges}); CL = list(SPEED); R1 = lambda v: round(v, 1)
EE = [[nid(e["a"]), nid(e["b"]), CL.index(e["cls"]), int(e["ow"]), R1(e["w"]), names.index(e["name"]), [R1(v) for c in e["g"].simplify(0.35).coords[1:-1] for v in c[:2]]] for e in edges]
st = collections.defaultdict(int)
nt = STRtree([Point(n) for n in NN])
sn = sorted({int(nt.nearest(Point(s))) for s in sig if NN and Point(NN[int(nt.nearest(Point(s)))]).distance(Point(s)) < 22})
city = dict(bounds=[R1(v) for v in FULL.bounds], classes=CL, speed=[SPEED[c] for c in CL], names=names, nodes=NN, edges=EE, signals=sn,
  buildings=[[R1(b["h"])] + [R1(v) for c in list(b["p"].exterior.coords)[:-1] for v in c[:2]] for b in bld],
  landmarks=[[m["name"], R1(m["poly"].centroid.x), R1(m["poly"].centroid.y)] for m in marks],
  places=[[n, s, R1(x), R1(z)] for n, s, x, z in places], parked=[[R1(x), R1(z), round(h, 2)] for x, z, h in cc],
  trees=[[R1(t[0]), R1(t[1]), t[2], round(t[3], 2)] for t in tt], lamps=[[R1(x), R1(z), round(h, 2)] for x, z, h in lamps], stops=[[R1(x), R1(z)] for x, z in stops],
  attribution="© OpenStreetMap contributors, Overture Maps Foundation (ODbL)")
json.dump(city, open(f"{OUT}/city.json", "w"), separators=(",", ":"), ensure_ascii=False)
# 0 water 1 road 2 pavement 3 field/bare ground 4 sand 5 lawn
from PIL import Image, ImageDraw
x0, z0, x1, z1 = [int(math.floor(v)) for v in FULL.bounds]; w, h = x1 - x0, z1 - z0
img = Image.new("L", (w, h), 0); d = ImageDraw.Draw(img)
def fill(g, v, hole):
    for p in polys(g):
        d.polygon([(x - x0, z - z0) for x, z, *_ in p.exterior.coords], fill=v)
    for p in polys(g):
        for r in p.interiors: d.polygon([(x - x0, z - z0) for x, z, *_ in r.coords], fill=hole)
fill(land, 2, 0); fill(fields, 3, 2); fill(sand, 4, 2); fill(lots, 3, 2); fill(green, 5, 2); fill(STADE_LOT, 2, 2); fill(STADE_PITCH, 5, 2)
rm = Image.new("L", (w, h), 0); dm = d; d = ImageDraw.Draw(rm); fill(road_poly, 1, 0); d = dm
a = np.array(img); a[np.array(rm) == 1] = 1
hdr = np.array([x0, z0, w, h], dtype="<i4").tobytes()
open(f"{OUT}/surface.bin", "wb").write(gzip.compress(hdr + a.tobytes(), 9))
Image.fromarray((a * 50).astype("uint8")).resize((w // 3, h // 3)).save(f"{WORK}/surface.png")
