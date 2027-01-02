"""Decides which interior stands behind every shop front and house door, and how deep the building lets it be -> places.bin
  python place_rooms.py <work dir>      (after build_city.py and pack_rooms.py)
gzip(int32 count, int32 [n] facade row, uint8 [4][n] bay, room, mirrored, depth %)"""
import sys, json, gzip, math, random
import numpy as np, shapely
from shapely.geometry import Polygon
from shapely.strtree import STRtree
WORK = sys.argv[1]; b = gzip.open(f"{WORK}/facades.bin").read(); n = int.from_bytes(b[:4], "little"); I = np.frombuffer(b, "<i2", n * 8, 4).reshape(8, n).astype("f8"); U = np.frombuffer(b, "u1", n * 9, 4 + n * 16).reshape(9, n)
A = np.c_[I[0] * 264 + I[2] / 64, I[1] * 264 + I[3] / 64]; E = np.c_[I[0] * 264 + I[4] / 64, I[1] * 264 + I[5] / 64]; R = json.load(open(f"{WORK}/rooms.json"))["rooms"]
P = [Polygon(np.array(q[1:]).reshape(-1, 2)).buffer(0) for q in json.load(open(f"{WORK}/city.json"))["buildings"]]; tr = STRtree(P); used = {}; out = []; stat = {}
def rect(k, q, x0, x1, d, flip, z0=-.08):
    a, e, m = A[k], E[k], U[3][k]; L = math.dist(a, e); t = (e - a) / L; w = L / m; s = w / 3.2; o = a + t * (q + (1 if flip else 0)) * w; nn = np.array([-t[1], t[0]]); f = -1 if flip else 1; return Polygon([tuple(o + t * x * s * f + nn * z) for x, z in ((x0, z0), (x1, z0), (x1, -d), (x0, -d))])
def free(g, k, slack):
    i = tr.query(g, predicate="intersects")
    if not len(i) or g.difference(shapely.union_all([P[j] for j in i])).area > slack: return False
    x0, y0, x1, y1 = g.bounds; s = g.buffer(-.12)
    return not any(s.intersects(o) for i_ in range(int(x0 // 24), int(x1 // 24) + 1) for j_ in range(int(y0 // 24), int(y1 // 24) + 1) for o in used.get((i_, j_), ()))
def take(g):
    x0, y0, x1, y1 = g.bounds
    for i_ in range(int(x0 // 24), int(x1 // 24) + 1):
        for j_ in range(int(y0 // 24), int(y1 // 24) + 1): used.setdefault((i_, j_), []).append(g)
for k in np.nonzero((U[1] >= 9) & (U[1] <= 13))[0]:
    for q in range(int(U[3][k])):
        i = int((U[1][k] - 9) * 3 + (U[2][k] + q) % 3)
        for s in (1, .9, .8, .7, .55, .4, .28, .18):
            g = rect(k, q, .1, 3.1, R[i]["d"] * s, False)
            if free(g, k, .25) or s == .18: break
        take(g); out.append((k, q, i, 0, round(s * 100))); stat[("shop", s)] = stat.get(("shop", s), 0) + 1
up = {}                                                      # storeys above a door tell a house from a block of flats
for k in np.nonzero(U[1] < 9)[0]: up[(round(A[k][0]), round(A[k][1]))] = max(up.get((round(A[k][0]), round(A[k][1])), 0), int(U[0][k]))
for k in np.nonzero((U[1] == 14) | (U[1] == 15))[0]:
    for q in range(int(U[3][k])):
        if (U[2][k] + q) % 3: continue
        r = random.Random(int(k) * 7 + q); med = U[1][k] == 15; fl = up.get((round(A[k][0]), round(A[k][1])), 1); names = (["riad", "salon"] if med else ["lobby"] if fl >= 4 else ["salon", "flat"]); r.shuffle(names); names += ["salon", "flat", "lobby", "narrow"]; hit = None
        for nm in names:
            i = next(j for j, v in enumerate(R) if v["name"] == nm)
            for s in ((1, .88) if nm != "narrow" else (1, .85, .7, .55)):
                for flip in r.sample((0, 1), 2):
                    g = rect(k, q, R[i]["x0"], R[i]["x1"], R[i]["d"] * s, flip, -.44)
                    if free(g, k, .35): hit = (i, flip, s); break
                if hit: break
            if hit: break
        if hit: take(g); out.append((k, q, *hit[:2], round(hit[2] * 100)))
        else: out.append((k, q, 255, 0, 0))
        nm = R[hit[0]]["name"] if hit else "locked"; stat[nm] = stat.get(nm, 0) + 1
out.sort(); O = np.array(out); open(f"{WORK}/places.bin", "wb").write(gzip.compress(len(O).to_bytes(4, "little") + O[:, 0].astype("<i4").tobytes() + O[:, 1:].T.astype("u1").copy().tobytes(), 9)); print(len(O), "places", stat)
