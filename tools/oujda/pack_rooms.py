"""rooms.pkl -> rooms_raw.glb (one mesh per interior) + rooms.json (doors, furniture to bump into, people).   python pack_rooms.py <work dir>
Vertex colour = baked light x tint, stored as sqrt(c / 2); alpha = surface code x 2 (roomkit.py)."""
import sys, json, struct, pickle
import numpy as np
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from roomkit import exposure, tone
WORK = sys.argv[1]; D = pickle.load(open(f"{WORK}/rooms.pkl", "rb")); kit = json.load(open(f"{WORK}/kit.json")); ORDER = ["bakery", "cafe", "pharmacy", "phones", "grocery", "barber", "fabrics", "snack", "library", "jeweller", "pastry", "hardware", "spices", "slippers", "shoes", "salon", "riad", "flat", "narrow", "lobby"]
bin_, views, acc, meshes, nodes, info = b"", [], [], [], [], []
def put(a, target, typ, ct, norm=False, mm=False):
    global bin_
    b = a.tobytes(); bin_ += b"\0" * (-len(bin_) % 4); views.append(dict(buffer=0, byteOffset=len(bin_), byteLength=len(b), target=target)); bin_ += b; q = dict(bufferView=len(views) - 1, componentType=ct, count=len(a), type=typ)
    if norm: q["normalized"] = True
    if mm: q["min"], q["max"] = a.min(0).tolist(), a.max(0).tolist()
    acc.append(q); return len(acc) - 1
for i, n in enumerate(ORDER):
    r = D[n]; P = np.array([p for q in r["P"] for p in q], "<f4"); UV = np.array([u for q in r["UV"] for u in q], "<f4"); ln = [len(q) for q in r["P"]]; code = np.repeat(np.array(r["K"]), ln); e = exposure(r); c = np.clip(np.sqrt(np.clip(tone(np.array(r["col"]), e, (code & 31) == 22) / 2, 0, 1)) * 255, 0, 255); C = np.column_stack([c, code * 2]).round().astype("u1"); ix, k = [], 0
    for m in ln: ix += [v for j in range(1, m - 1) for v in (k, k + j, k + j + 1)]; k += m
    # textures of a plain surface start near zero so that they stay sharp after compression
    meshes.append(dict(name=f"r_{i}", primitives=[dict(attributes=dict(POSITION=put(P, 34962, "VEC3", 5126, mm=True), TEXCOORD_0=put(UV, 34962, "VEC2", 5126), COLOR_0=put(C, 34962, "VEC4", 5121, True)), indices=put(np.array(ix, "<u4"), 34963, "SCALAR", 5125))])); nodes.append(dict(mesh=i, name=f"r_{i}")); x0, x1, d, h = r["meta"]["size"]; m = r["meta"]
    info.append(dict(name=n, home=m["kind"] == "home", x0=x0, x1=x1, d=d, h=h, gap=kit["gaps"][i] if i < 15 else [.95, 2.25], solid=[list(q) for q in r["solid"]], keeper=[round(float(v), 2) for v in m["keeper"]] if "keeper" in m else None, spot=list(m["spot"]), people=[[round(float(v), 2) for v in q] for q in m.get("people", [])], seats=[[round(float(v), 2) for v in q] for q in m.get("seats", [])])); print(n, len(P), "light x", round(e, 2))
J = json.dumps(dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(bin_))])).encode(); J += b" " * (-len(J) % 4); bin_ += b"\0" * (-len(bin_) % 4)
open(f"{WORK}/rooms_raw.glb", "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(J) + len(bin_)) + struct.pack("<I4s", len(J), b"JSON") + J + struct.pack("<I4s", len(bin_), b"BIN\0") + bin_); json.dump(dict(rooms=info, hinge=kit["hinge"], cells=[round(float(v), 5) for c in pickle.load(open(f"{WORK}/goods.pkl", "rb")).values() for v in c]), open(f"{WORK}/rooms.json", "w"), separators=(",", ":"))
