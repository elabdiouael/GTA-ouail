"""city.json for the game: the layout, the colliders build_city.py added and the outlines of lawns and railways for the map.
usage: python merge_json.py <work dir> <out.json>"""
import json, pickle, shapely, sys
W, out = sys.argv[1:3]; c = json.load(open(f"{W}/city.json")); c.update(json.load(open(f"{W}/extra_colliders.json"))); D = pickle.load(open(f"{W}/layout.pkl", "rb"))
parts = lambda g: [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.geom_type == "Polygon" and not q.is_empty]
flat = lambda co: [int(round(v)) for p in co for v in p]
c["greens"] = [flat(p.simplify(2).exterior.coords[:-1]) for p in parts(shapely.union_all([D["green"], D["pitch"]]).buffer(3).buffer(-2)) if p.area > 250]
c["rails"] = [flat(ln.simplify(1.5).coords) for ln in D["rails"] if ln.length > 20]
c.pop("graves", None)                                         # they travel in plants.bin
json.dump(c, open(out, "w"), separators=(",", ":"), ensure_ascii=False); print({k: len(v) for k, v in c.items() if hasattr(v, "__len__")})
