"""Builds the game's people from the MakeHuman base mesh, morph targets and system clothes (Blender decimates and skins stay intact).

usage: python build_characters.py <makehuman data dir> <dir with source mocap: soldier.glb michelle.glb cmu.json> <2k textures dir (ara3d-data assets/textures)> <out dir> [only,names|clips]
Output: <name>.glb (colour + normal atlas, one skinned mesh and a light one for the distance; 22 Mixamo-named body bones, 30 finger bones,
jaw, eyes, upper lids and up to 9 hair bones) + clips.bin (retargeted mocap; cmu.json comes from cmu_takes.py)
"""
import sys, json, struct, math, io, os, random, base64
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import hair as HAIR
MH, MOCAP, TEX2K, OUT = sys.argv[1:5]; ONLY = set(sys.argv[5].split(",")) if len(sys.argv) > 5 else None
P = MH + "/public/data/"
# ------------------------------------------------------------------ glTF reading
CT = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}; NC = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
def gload(p):
    b = open(p, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; return json.loads(b[20:20 + n]), b[28 + n:]
def acc(j, b, i):
    a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; dt = np.dtype(CT[a["componentType"]]); c = NC[a["type"]]; return np.frombuffer(b, dt, c * a["count"], v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, c)
def q2m(q):
    x, y, z, w = q / np.linalg.norm(q); return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def m2q(m):
    t = np.trace(m)
    if t > 0: s = math.sqrt(t + 1) * 2; q = [(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4]
    else:
        i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = math.sqrt(max(1e-12, 1 + m[i,i] - m[j,j] - m[k,k])) * 2; q = [0, 0, 0, (m[k,j]-m[j,k])/s]; q[i] = s/4; q[j] = (m[j,i]+m[i,j])/s; q[k] = (m[k,i]+m[i,k])/s
    q = np.array(q); return q / np.linalg.norm(q)
ortho = lambda m: m / np.linalg.norm(m, axis=0)
def swing(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
BONES = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"] + [s + b for s in ("Left", "Right") for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")]
PAR = dict(Hips=None, Spine="Hips", Spine1="Spine", Spine2="Spine1", Neck="Spine2", Head="Neck")
for s in ("Left", "Right"): PAR.update({s + "Shoulder": "Spine2", s + "Arm": s + "Shoulder", s + "ForeArm": s + "Arm", s + "Hand": s + "ForeArm", s + "UpLeg": "Hips", s + "Leg": s + "UpLeg", s + "Foot": s + "Leg", s + "ToeBase": s + "Foot"})
FINGERS = [(s, f, k) for s in ("Left", "Right") for f in ("Thumb", "Index", "Middle", "Ring", "Pinky") for k in (1, 2, 3)]
EXTRA = [f"{s}Hand{f}{k}" for s, f, k in FINGERS] + ["Jaw", "LeftEye", "RightEye", "LeftLid", "RightLid"] + [f"Hair{c}_{k}" for c in range(3) for k in range(3)]
XPAR = {f"{s}Hand{f}{k}": f"{s}Hand" + (f"{f}{k - 1}" if k > 1 else "") for s, f, k in FINGERS}; XPAR.update({b: "Head" for b in ("Jaw", "LeftEye", "RightEye", "LeftLid", "RightLid")}); XPAR.update({f"Hair{c}_{k}": f"Hair{c}_{k - 1}" if k else "Head" for c in range(3) for k in range(3)})
ALL = BONES + EXTRA; NB = len(ALL); BI = {b: i for i, b in enumerate(ALL)}
def rest_world(j, b, C):
    N = j["nodes"]; s = j["skins"][0]; ib = acc(j, b, s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1); out = {}
    for k, n in enumerate(s["joints"]): m = np.linalg.inv(ib[k]); out[N[n]["name"].split(":")[-1]] = (C @ ortho(m[:3, :3]), C @ m[:3, 3])
    return out
C_SOLDIER = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float)
sj, sb = gload(MOCAP + "/soldier.glb"); RS = rest_world(sj, sb, C_SOLDIER); FR = {b: RS[b][0] for b in BONES}       # canonical bone frames
def clip(j, b, name, rest, C, fps, dur=None):
    N = j["nodes"]; par = {c: i for i, n in enumerate(N) for c in n.get("children", [])}; an = next(a for a in j["animations"] if a["name"] == name); tr = {}
    for ch in an["channels"]: s = an["samplers"][ch["sampler"]]; tr[(ch["target"]["node"], ch["target"]["path"])] = (acc(j, b, s["input"])[:, 0], acc(j, b, s["output"]).astype(float))
    T = min(dur or 1e9, max(t[-1] for t, _ in tr.values())); n = int(round(T * fps)) + 1; ids = {nd["name"].split(":")[-1]: i for i, nd in enumerate(N) if "name" in nd}
    def samp(i, path, t, d):
        if (i, path) not in tr: return np.array(N[i].get(path, d), float)
        ts, v = tr[(i, path)]; k = min(max(np.searchsorted(ts, t) - 1, 0), len(ts) - 2) if len(ts) > 1 else 0
        if len(ts) == 1: return v[0]
        f = min(1, max(0, (t - ts[k]) / (ts[k + 1] - ts[k]))); a, c = v[k], v[k + 1]
        if path == "rotation" and a @ c < 0: c = -c
        return a * (1 - f) + c * f
    quats, hips = np.zeros((n, 22, 4)), np.zeros((n, 3)); hh = rest["Hips"][1][1]
    for f in range(n):
        t = min(T, f / fps); W = {}
        def world(i):
            if i in W: return W[i]
            R = q2m(samp(i, "rotation", t, [0, 0, 0, 1])); p = samp(i, "translation", t, [0, 0, 0]); s = np.array(N[i].get("scale", [1, 1, 1]), float); M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = p
            W[i] = world(par[i]) @ M if i in par else M; return W[i]
        G = {}
        for bn in BONES: M = world(ids[bn]); G[bn] = C @ ortho(M[:3, :3]) @ rest[bn][0].T @ FR[bn]
        for bn in BONES:
            L = G[bn] if PAR[bn] is None else G[PAR[bn]].T @ G[bn]; q = m2q(L); k = BI[bn]; quats[f, k] = -q if f and q @ quats[f - 1, k] < 0 else q
        hips[f] = C @ world(ids["Hips"])[:3, 3] / hh
    return dict(name=name, fps=fps, n=n, q=quats, h=hips)
def cmu(take, name, fps=30, ground="each"):
    """motion capture take stored as world rotations away from a T-pose with straight limbs (dir) -> canonical bone frames"""
    raw = lambda k: np.frombuffer(base64.b64decode(take[k]), "<i2").astype(float); nb = len(take["bones"]); fr = take["frames"]; R = raw("rot").reshape(fr, nb, 4); Hp = raw("hips").reshape(fr, 3) / 1e4; RSP = {b: RS[b][1] for b in BONES}; hh = RSP["Hips"][1]
    nxt = dict(Shoulder="Arm", Arm="ForeArm", ForeArm="Hand", Hand="HandMiddle1", UpLeg="Leg", Leg="Foot"); fix = {}
    for i, bn in enumerate(take["bones"]):
        side = bn[:4] if bn.startswith("Left") else bn[:5] if bn.startswith("Right") else ""; own = RS[side + nxt[bn[len(side):]]][1] - RSP[bn] if side and bn[len(side):] in nxt else None; d = take["dir"].get(bn)
        fix[bn] = q2m(np.array(take["bias"].get(bn, [0, 0, 0, 1]), float)) @ (swing(own, np.array(d, float)) if d is not None and own is not None else np.eye(3)) @ FR[bn]
    T = take["duration"]; n = max(2, int(round(T * fps)) + 1); n = 1 if name == "Stand" else n; quats, hips = np.zeros((n, 22, 4)), np.zeros((n, 3)); low = []
    for f in range(n):
        u = f / max(1, n - 1) * (fr - 1); i = min(fr - 2, int(u)); t = u - i; G = {}
        for k, bn in enumerate(take["bones"]):
            a, c = R[i, k] / np.linalg.norm(R[i, k]), R[i + 1, k] / np.linalg.norm(R[i + 1, k]); c = -c if a @ c < 0 else c; G[bn] = q2m(a * (1 - t) + c * t) @ fix[bn]
        for s in ("Left", "Right"): G[s + "ToeBase"] = G[s + "Foot"] @ FR[s + "Foot"].T @ FR[s + "ToeBase"]
        W = {}
        for bn in BONES:
            L = G[bn] if PAR[bn] is None else G[PAR[bn]].T @ G[bn]; q = m2q(L); k = BI[bn]; quats[f, k] = -q if f and q @ quats[f - 1, k] < 0 else q
            pr = PAR[bn]; W[bn] = np.zeros(3) if pr is None else W[pr] + G[pr] @ FR[pr].T @ (RSP[bn] - RSP[pr])
        low.append(min(W[s + b][1] - RSP[s + b][1] for s in ("Left", "Right") for b in ("Foot", "ToeBase"))); hips[f] = Hp[i] * (1 - t) + Hp[i + 1] * t
    low = np.array(low); k = 1.0 / np.median(Hp[:, 1]); hips *= k; plant = -low / hh                   # hips so high that the lower foot touches the ground
    if ground == "each": e = np.pad(plant[:-1] if n > 3 else plant, 2, mode="wrap" if n > 3 else "edge"); sm = np.convolve(e, [.1, .2, .4, .2, .1], "valid"); hips[:, 1] = np.append(sm, sm[0]) if n > 3 else sm
    elif ground == "min": hips[:, 1] += np.percentile(plant - hips[:, 1], 8 if name == "Run" else 50)
    hips[:, 0] -= hips[:, 0].mean(); hips[:, 2] -= hips[:, 2].mean()
    return dict(name=name, fps=fps, n=n, q=quats, h=hips, stride=take.get("travel", [0, 0, 0])[2])
if not ONLY or "clips" in ONLY:
    RY = np.diag([-1.0, 1, -1])                               # the scene graph of the soldier already stands him up
    rs = {k: (r, p * .01) for k, (r, p) in RS.items()}; cl = [clip(sj, sb, "Idle", rs, RY, 30)]; CM = json.load(open(MOCAP + "/cmu.json")); cl[0]["name"] = "Guard"
    st = dict(CM["turn_360"]); st["rot"] = base64.b64encode(np.tile((np.array(st["anchor"]["rot"]) * 32767).round().astype("<i2"), 2).tobytes()).decode(); st["hips"] = base64.b64encode(np.tile((np.array(st["anchor"]["hips"]) * 1e4).round().astype("<i2"), 2).tobytes()).decode(); st["frames"] = 2
    cl += [cmu(st, "Stand"), cmu(CM["walk"], "Walk"), cmu(CM["model_walk"], "WalkF"), cmu(CM["walk_slouch"], "WalkS"), cmu(CM["run"], "Run", ground="min"), cmu(CM["laugh_hard"], "Laugh", 20), cmu(CM["sit_idle"], "Sit", 20, None)]
    mj, mb = gload(MOCAP + "/michelle.glb"); d = clip(mj, mb, "SambaDance", rest_world(mj, mb, np.eye(3)), np.eye(3), 15, 12); d["name"] = "Dance"; cl.append(d)
    head = json.dumps(dict(bones=BONES, clips=[dict(name=c["name"], fps=c["fps"], frames=c["n"], stride=round(c.get("stride", 0), 4)) for c in cl])).encode(); head += b" " * (-len(head) % 4)
    open(OUT + "/clips.bin", "wb").write(struct.pack("<I", len(head)) + head + b"".join((np.clip(c["q"], -1, 1) * 32767).round().astype("<i2").tobytes() + c["h"].astype("<f4").tobytes() for c in cl)); print("clips", [(c["name"], c["n"], c["h"][0].round(3).tolist(), c["h"][:, 1].min().round(3), c["h"][:, 1].max().round(3)) for c in cl])

# ------------------------------------------------------------------ MakeHuman
BASE = json.load(open(P + "models/human_full_size.json")); V0 = np.array(BASE["vertices"], float).reshape(-1, 3); JP = BASE["metadata"]["joint_pos_idxs"]
TL = list(json.load(open(MH + "/src/json/targets/target-list.json"))["targets"]); TL = sorted(TL); TL = [t.replace("data/targets/", "").replace(".target", "") for t in TL]; TI = {t: i for i, t in enumerate(TL)}; TB = np.memmap(P + "targets/targets.bin", "<i2", "r").reshape(len(TL), -1)
target = lambda n: TB[TI[n]].reshape(-1, 3) * 1e-3
def faces(m):
    f = m["faces"]; i = 0; q = []; u = []; mt = []
    while i < len(f): t = f[i]; assert t == 11; q.append(f[i + 1:i + 5]); mt.append(f[i + 5]); u.append(f[i + 6:i + 10]); i += 10
    return np.array(q), np.array(u), np.array(mt), np.array(m["uvs"][0], float).reshape(-1, 2)
BF, BU, BM, BUV = faces(BASE); body = BM == 0
def mh2mix(n):
    n = n.replace("____head", "").replace("____tail", ""); s = "Left" if n.endswith(".L") else "Right"; b = n.split(".")[0]
    for k, v in (("clavicle", "Shoulder"), ("shoulder01", "Shoulder"), ("upperarm", "Arm"), ("lowerarm", "ForeArm"), ("wrist", "Hand"), ("finger", "Hand"), ("metacarpal", "Hand"), ("upperleg", "UpLeg"), ("lowerleg", "Leg"), ("foot", "Foot"), ("toe", "ToeBase")):
        if b.startswith(k): return s + v
    return dict(root="Hips", pelvis="Hips", spine05="Hips", spine04="Spine", spine03="Spine1", spine02="Spine2", spine01="Spine2", breast="Spine2", neck01="Neck", neck02="Neck", neck03="Neck").get(b, "Head")
def deep(i):                                                  # with fingers, jaw, eyes and lids
    b = BASE["bones"][i]; n = b["name"].replace("____head", ""); s = "Left" if n.endswith(".L") else "Right"
    if n.startswith("finger") and "-" in n: return f"{s}Hand{('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')[int(n[6]) - 1]}{n[8]}"
    if n.startswith("eye."): return s + "Eye"
    if n.startswith("orbicularis03"): return s + "Lid"
    k = i
    while k is not None and k >= 0:
        if BASE["bones"][k]["name"] == "jaw": return "Jaw"
        k = BASE["bones"][k]["parent"]
    return mh2mix(b["name"])
BMAP22 = np.array([BI[mh2mix(b["name"])] for b in BASE["bones"]]); BMAP = np.array([BI[deep(i)] for i in range(len(BASE["bones"]))])
def skin(m, BMAP=BMAP):
    k = m.get("influencesPerVertex") or 4; n = len(m["skinIndices"]) // k; W = np.zeros((n, NB)); idx = BMAP[np.array(m["skinIndices"]).reshape(-1, k)]; w = np.array(m["skinWeights"], float).reshape(-1, k)
    for q in range(k): np.add.at(W, (np.arange(n), idx[:, q]), w[:, q])
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)
W0 = skin(BASE); W22 = skin(BASE, BMAP22)
bn = [b["name"].replace("____head", "") for b in BASE["bones"]]; IDX, WGT = np.array(BASE["skinIndices"]).reshape(-1, 4), np.array(BASE["skinWeights"], float).reshape(-1, 4)
def proxy(kind, n):
    m = json.load(open(f"{P}proxies/{kind}/{n}/{n}.json")); f = faces(m); md = m["metadata"]; tex = m["materials"][0].get("mapDiffuse"); ao = m["materials"][0].get("mapAO")
    return dict(ref=np.array(md["ref_vIdxs"]), w=np.array(md["weights"], float), o=np.array(md["offsets"], float), dele=np.array(md["deleteVerts"], bool) if len(md.get("deleteVerts") or []) else np.zeros(len(V0), bool), f=f[0], u=f[1], uv=f[3], W=skin(m), tex=f"{P}proxies/{kind}/{n}/{tex}" if tex else None, ao=f"{P}proxies/{kind}/{n}/{ao}" if ao else None)
def fit(p, V):
    scale = np.linalg.norm(V[JP["head____head"]].mean(0) - V[JP["root____head"]].mean(0)) / np.linalg.norm(V0[JP["head____head"]].mean(0) - V0[JP["root____head"]].mean(0)); return (V[p["ref"]] * p["w"][..., None]).sum(1) + p["o"] * scale
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255.0
CS = 1024; AT = 1024; rects = dict(face=(0, 0, 384, 512), earL=(384, 0, 128, 128), earR=(384, 128, 128, 128), mouth=(384, 256, 128, 128), neck=(384, 384, 128, 128), cloth=(512, 0, 512, 512), hair=(0, 512, 512, 512), armL=(512, 512, 128, 128), armR=(640, 512, 128, 128), handL=(512, 640, 128, 128), handR=(640, 640, 128, 128), rest=(768, 768, 256, 128), shoes=(768, 512, 256, 256), eye=(512, 768, 128, 128), lash=(640, 768, 128, 128), plain=(768, 896, 128, 128))
def hires(p):
    """the same MakeHuman asset at 2048 px, when the high resolution set has it"""
    kind = p.split("/proxies/")[-1].split("/") if "/proxies/" in p else None
    if not kind: return p
    n = kind[1].lower(); q = {"clothes": [f"outfit_{n}.jpg", f"outfit_{n}.png"], "hair": [f"hair_{n}.png"], "eyebrows": [f"eyebrows_{n}.png"], "eyes": ["eyes_brown.png"]}.get(kind[0], [])
    return next((f"{TEX2K}/{f}" for f in q if os.path.exists(f"{TEX2K}/{f}")), p)
def load(p, sz): return np.asarray(Image.open(p if p.endswith(("_ao.png", "_normal.png")) else hires(p)).convert("RGBA").resize((sz, sz), Image.LANCZOS)).astype(float) / 255
def blur(a, r):                                               # three box passes = gaussian
    a = np.asarray(a, "f8"); k = max(1, int(round(r)))
    for _ in range(3):
        for ax in (0, 1): c = np.cumsum(np.pad(a, [(k + 1, k) if q == ax else (0, 0) for q in (0, 1)], mode="edge"), axis=ax); n = a.shape[ax]; a = (np.take(c, range(2 * k + 1, 2 * k + 1 + n), ax) - np.take(c, range(n), ax)) / (2 * k + 1)
    return a
def h2n(h):                                                   # height (pixels) -> tangent normal, +y up
    n = np.dstack([-np.gradient(h, axis=1), np.gradient(h, axis=0), np.ones_like(h)]); return n / np.linalg.norm(n, axis=2, keepdims=True)
def bend(a, b): c = np.dstack([a[..., :2] + b[..., :2], a[..., 2:] * b[..., 2:]]); return c / np.linalg.norm(c, axis=2, keepdims=True)
def drape(sz, seed, amp=1.0):
    """soft diagonal folds for cloth that ships without a normal map"""
    g = np.random.default_rng(seed); out = np.zeros((sz, sz), "f4")
    for nx, ny, a in ((5, 3, 26), (11, 6, 9), (24, 12, 3)):
        q = np.asarray(Image.fromarray(g.random((ny + 3, nx + 3)).astype("f4"), "F").resize((sz, sz), Image.BICUBIC)); out += a * (1 - np.abs(q * 2 - 1)) ** 2
    y, x = np.mgrid[0:sz, 0:sz]; return h2n(out * amp * sz / 1024) if amp else np.dstack([out * 0, out * 0, out * 0 + 1])
def uvquads(tris_uv, vals, size):                              # rasterise per-vertex scalar into uv space
    im = Image.new("F", (size, size), 0); d = ImageDraw.Draw(im)
    for t, v in zip(tris_uv, vals): d.polygon([(x * size, (1 - y) * size) for x, y in t], fill=float(v))
    return np.asarray(im)

def build(name, sex="male", age="young", weight="averageweight", muscle="averagemuscle", height=0.0, skin_="young_caucasian_male", tone=(1, 1, 1), suit="male_casualsuit04", shoes="shoes04", hair="short02", hairc="201812", beard=0.0, beardc="1a1410", top="d8d8d8", bottom=None, tint=(1, 0), extra=(), detail=(), pattern=None, eyes="brown", seed=1, tris=7600):
    rng = random.Random(seed); detail = list(detail) + [(f"{d}/{d}-{t}", rng.uniform(.15, .75)) for d, o in (("nose", ("scale-horiz-incr", "hump-morehump", "scale-depth-incr", "point-width-more", "width2-min", "scale-vert-incr", "volume-potato")), ("chin", ("width-max", "width-min", "prominent-more", "height-max", "triangle")), ("mouth", ("scale-horiz-incr", "scale-horiz-decr", "lowerlip-volume-inflate", "upperlip-volume-inflate")), ("head", ("oval", "square", "round", "rectangular", "triangular", "diamond"))) for t in rng.sample(o, 2 if d == "nose" else 1)]; V = V0.copy(); T = "macrodetails/"
    V += target(f"{T}caucasian-{sex}-{age}") + target(f"{T}universal-{sex}-{age}-{muscle}-{weight}")
    if height: V += abs(height) * target(f"{T}height/{sex}-{age}-{muscle}-{weight}-{'max' if height > 0 else 'min'}height")
    if f"{T}proportions/{sex}-{age}-{muscle}-{weight}-idealproportions" in TI: V += .5 * target(f"{T}proportions/{sex}-{age}-{muscle}-{weight}-idealproportions")
    for t, k in detail:
        ts = [t] if t in TI else [t.replace("/", "/l-", 1), t.replace("/", "/r-", 1)]
        for q in ts:
            if q in TI: V += k * target(q)
            else: print("missing target", q)
    J = lambda n: V[JP[n + "____head"]].mean(0); foot = V[:13380, 1].min()
    S = {"Left": "L", "Right": "R"}; jp = dict(Hips=J("root") * .5 + J("spine05") * .5, Spine=J("spine04"), Spine1=J("spine03"), Spine2=J("spine02"), Neck=J("neck01"), Head=J("head"))
    for s, x in S.items(): jp.update({s + "Shoulder": J(f"clavicle.{x}"), s + "Arm": J(f"upperarm01.{x}"), s + "ForeArm": J(f"lowerarm01.{x}"), s + "Hand": J(f"wrist.{x}"), s + "UpLeg": J(f"upperleg01.{x}"), s + "Leg": J(f"lowerleg01.{x}"), s + "Foot": J(f"foot.{x}"), s + "ToeBase": J(f"toe2-1.{x}")})
    parts = []; hide = np.zeros(len(V), bool); atlas = np.zeros((AT, AT, 4)); atlas[..., :3] = .5; atlas[..., 3] = 1
    K = 2048 if name == "hero" else 1536; NK = 1024; atlas = np.zeros((K, K, 4)); atlas[..., :3] = .5; atlas[..., 3] = 1; nat = np.zeros((NK, NK, 3)); nat[..., 2] = 1
    def put(r, img, nm=None):
        x, y, w, h = [v * K // AT for v in rects[r]]; atlas[y:y + h, x:x + w] = np.asarray(Image.fromarray((np.clip(img, 0, 1) * 255).astype("uint8")).resize((w, h), Image.LANCZOS)).astype(float) / 255
        x, y, w, h = [v * NK // AT for v in rects[r]]
        if nm is not None: nat[y:y + h, x:x + w] = np.asarray(Image.fromarray(((nm * .5 + .5) * 255).clip(0, 255).astype("uint8")).resize((w, h), Image.LANCZOS)).astype(float) / 127.5 - 1
    def remap(r, uv, box=(0, 0, 1, 1)):                        # uv (v up) inside box -> atlas (v up)
        x, y, w, h = rects[r]; u = np.clip((uv[:, 0] - box[0]) / (box[2] - box[0]), .003, .997); v = np.clip((uv[:, 1] - box[1]) / (box[3] - box[1]), .003, .997); return np.column_stack([(x + u * w) / AT, 1 - (y + (1 - v) * h) / AT])
    def add(Vp, f, fu, uv, W, target_tris, tcol=(0, 0), sm=True): parts.append((Vp, f, uv[fu] if fu is not None else uv, W, target_tris, tcol))
    my_ = J("oris05")[1]; mood = np.random.default_rng(seed + 9).uniform(.9, 1.5)      # lift the corners of the mouth: the neutral face looks sad
    for sx in (1, -1): k_ = np.exp(-((V[:, 0] - sx * .27) ** 2 + (V[:, 1] - my_) ** 2) / .017) * (V[:, 2] > J("eye.L")[2] - .5); V = V + k_[:, None] * np.array([sx * .018, .050, -.012]) * mood
    N = np.zeros_like(V); 
    fb = BF[body]; e = np.cross(V[fb[:, 1]] - V[fb[:, 0]], V[fb[:, 2]] - V[fb[:, 0]])
    for k in range(4): np.add.at(N, fb[:, k], e)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    # ---- clothes
    def clothes(kind, n, rect, tt, img=None, tc=(0, 0), hidebody=True):
        p = proxy(kind, n); im = img if img is not None else load(p["tex"], CS)
        if hidebody: hide[:len(p["dele"])] |= p["dele"]
        if p["ao"] and os.path.exists(p["ao"]) and kind == "clothes": im = im.copy(); im[..., :3] *= (.35 + .65 * load(p["ao"], CS)[..., :1])
        Vf = fit(p, V); keep = (Vf[p["f"]][:, :, 1].mean(1) < foot + (.98 if kind == "clothes" and n.startswith("shoes") and suit not in ("female_elegantsuit01", "female_casualsuit02") else 99)); nf = f"{TEX2K}/outfit_{n.lower()}_normal.jpg"; nm = h2n(blur(im[..., :3].mean(-1), 1) * 5)
        if os.path.exists(nf):
            q = load(nf, CS)[..., :3] * 2 - 1; q[..., :2] *= 1.35; flat_ = blur((np.abs(q[..., :2]).max(-1) < .02).astype("f4"), 14) > .93; q = np.where(flat_[..., None], drape(CS, seed, .55), q); nm = bend(nm, q / np.linalg.norm(q, axis=2, keepdims=True))
        elif rect == "cloth": nm = bend(nm, drape(CS, seed, .6))
        add(Vf, p["f"][keep], p["u"][keep], remap(rect, p["uv"]), p["W"], tt, tc); put(rect, im, nm); return p
    if suit:
        p = proxy("clothes", suit); im = load(p["tex"], CS); yy, xx = np.mgrid[0:CS, 0:CS] / float(CS); g = np.random.default_rng(seed); weave = 1 + g.normal(0, .035, (CS, CS, 1))
        jean = np.zeros((CS, CS), bool)
        if suit in ("male_casualsuit02", "male_casualsuit04", "male_casualsuit06"): jean = (yy > .405) & (xx < .80)
        elif suit in ("female_casualsuit01", "female_casualsuit02", "female_sportsuit01"): jean = (yy > .43) & (xx < .75)
        elif suit == "male_casualsuit03": jean = (yy < .58) & (xx > .09) & (xx < .80)
        elif suit == "male_casualsuit01": jean = (xx > .33) & (xx < .74)
        lum = im[..., :3].mean(-1, keepdims=True)
        if top and jean.any():
            t = np.ones((CS, CS, 3)) * hexc(top)
            if pattern == "stripes": t = np.where(((yy * 26).astype(int) % 2 == 0)[..., None], hexc(top), hexc("f2f2ee"))
            if pattern == "vstripes": t = np.where(((xx * 30).astype(int) % 2 == 0)[..., None], hexc(top), hexc("f4f4f0"))
            if pattern == "band": t = np.where((np.abs(yy - .19) < .035)[..., None], hexc("f4f4f0"), hexc(top))
            if pattern == "check": t = np.ones((CS, CS, 3)) * hexc(top) * (1 - .28 * ((xx * 34).astype(int) % 2)[..., None]) * (1 - .28 * ((yy * 34).astype(int) % 2)[..., None])
            tex = np.where(jean[..., None], im[..., :3], np.clip(t * weave, 0, 1) if suit not in ("male_casualsuit01", "male_casualsuit03") else np.clip(t * (lum / max(.05, np.median(lum[~jean]))) ** .5, 0, 1)); im = np.dstack([tex, np.ones((CS, CS))])
        elif top: im = np.dstack([np.clip(hexc(top) * (lum / max(.03, np.median(lum[lum > .08])) ) ** .6, 0, 1), np.ones((CS, CS))])
        if bottom and jean.any(): im[jean, :3] = np.clip(hexc(bottom) * (lum[jean] / np.median(lum[jean])) ** .8, 0, 1)
        im[..., 3] = 1; clothes("clothes", suit, "cloth", 7000 if name == "hero" else 5200, im, tint)
    if shoes: clothes("clothes", shoes, "shoes", 1000)
    # ---- shells grown from the body surface: scarf, vest, cap, gloves...
    U = lambda y: (y - foot)                                    # height in dm
    HY, NY = jp["Head"][1], jp["Neck"][1]; dom = W22.argmax(1); top_y = V[:13380, 1].max(); nose = V[:13380][:, 2][(V[:13380, 1] > HY) & (np.abs(V[:13380, 0]) < .3)].max(); eyeY = J("eye.L")[1]
    def shell(mask, off, col, tc=(0, 0), smooth=3, tt=700, noise_=.03, earless=False):
        f = fb[mask[fb].all(1)]; used = np.unique(f); q = V.copy(); o = off(V) if callable(off) else np.full(len(V), off); q[used] = V[used] + N[used] * np.asarray(o)[used, None] if np.ndim(o) else V[used] + N[used] * o
        if earless: k = (q[:, 1] > HY - .35) & (q[:, 1] < HY + .95) & (np.abs(q[:, 2] - hc[2]) < .75); k &= np.abs(q[:, 0]) > .70; q[k, 0] = np.sign(q[k, 0]) * .85
        nb = {}
        for a in f:
            for k in range(4): nb.setdefault(a[k], set()).update((a[(k + 1) % 4], a[(k - 1) % 4]))
        keys = list(nb); cnt = np.array([len(nb[k]) for k in keys]); flat_ = np.concatenate([list(nb[k]) for k in keys]); st = np.concatenate([[0], np.cumsum(cnt)[:-1]])
        for _ in range(smooth): q[keys] = q[keys] * .4 + .6 * np.add.reduceat(q[flat_], st, axis=0) / cnt[:, None]
        ri = np.full(len(V), -1); ri[used] = np.arange(len(used)); slot = len(plain); plain.append((hexc(col), noise_)); uv = np.column_stack([np.full(len(used), (slot % 4 + .5) / 4), 1 - np.full(len(used), (slot // 4 + .5) / 4)]); jit = np.column_stack([(q[used, 0] * 1.7) % 1 - .5, (q[used, 1] * 1.7) % 1 - .5]) * .16
        add(q[used], ri[f], ri[f], remap("plain", uv + jit), W0[used], tt, tc); return q, used, f
    def lathe(rings, col, W, tc=(0, 0), seg=18, tt=400, cap=True, noise_=.02):
        """rings: [(center xyz, rx, rz)]"""
        pts, f = [], []
        for c, rx, rz in rings: pts += [(c[0] + rx * math.sin(2 * math.pi * k / seg), c[1], c[2] + rz * math.cos(2 * math.pi * k / seg)) for k in range(seg)]
        for r in range(len(rings) - 1): f += [(r * seg + k, r * seg + (k + 1) % seg, (r + 1) * seg + (k + 1) % seg, (r + 1) * seg + k) for k in range(seg)]
        slot = len(plain); plain.append((hexc(col), noise_)); pts = np.array(pts); uv = np.column_stack([np.full(len(pts), (slot % 4 + .5) / 4), np.full(len(pts), 1 - (slot // 4 + .5) / 4)]); w = np.zeros((len(pts), NB)); w[:, BI[W]] = 1; add(pts, np.array(f), np.array(f), remap("plain", uv), w, tt, tc)
    plain = []; robe = None; vh = np.arange(len(V)) < 13380; hc = np.array([0, 0, J("head")[2]])
    if "robe" in extra or "coat" in extra:                      # djellaba: rings around torso + legs, sleeves around the arms
        coat = "coat" in extra; arm = np.isin(dom, [BI[s + b] for s in S for b in ("Arm", "ForeArm", "Hand")]); hd = np.isin(dom, [BI["Neck"], BI["Head"]]); pts = V[:13380][~arm[:13380] & ~hd[:13380]]; seg = 36; ys = np.linspace(jp["Neck"][1] + .25, foot + (.95 if not coat else 1.6), 22); R = []; Cn = []
        for y in ys:
            q = pts[np.abs(pts[:, 1] - y) < .38]; cz = (q[:, 2].max() + q[:, 2].min()) / 2; th = np.arctan2(q[:, 0], q[:, 2] - cz); rr = np.hypot(q[:, 0], q[:, 2] - cz); r = np.array([max([(rr[i] * math.cos(th[i] - t)) for i in np.where(np.cos(th - t) > .55)[0]] or [.6]) for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)]); R.append(r); Cn.append(cz)
        R = np.array(R); Cn = np.array(Cn); hy = jp["LeftUpLeg"][1]
        for i, y in enumerate(ys):
            t = min(1, max(0, (jp["Neck"][1] - y) / .8)); R[i] = R[i] * (1.03 + .04 * t) + .10 + .14 * t
            if y < hy + .6: ref = R[np.argmin(np.abs(ys - (hy + .6)))]; k = (hy + .6 - y) / (hy + .6 - ys[-1]); R[i] = np.maximum(R[i], ref * (1 + .16 * k)); Cn[i] = Cn[np.argmin(np.abs(ys - (hy + .6)))] * (1 - k) + Cn[i] * k * .6
        for i in range(5, len(ys)): R[i] = np.maximum(R[i], R[i - 1] * (.985 if sex == 'male' else .955))
        R[2:7] = np.minimum(R[2:7], 1.75 if weight == 'maxweight' else 1.55)
        R[0] = np.minimum(R[0], .85); R = (np.roll(R, 1, 1) + 2 * R + np.roll(R, -1, 1)) / 4; R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
        fold = np.array([[1 + .045 * max(0, (hy + 1 - y) / 8) * math.sin(k * 2 * math.pi / seg * 9 + .4 * math.sin(y)) for k in range(seg)] for y in ys]); R *= fold; Q = []; w = []; uv = []; f = []; fu = []
        from mathutils.kdtree import KDTree
        ok = np.where(vh & ~arm & ~hd)[0]; kd = KDTree(len(ok)); [kd.insert(V[i], int(i)) for i in ok]; kd.balance(); ky = jp["LeftLeg"][1]
        for i, y in enumerate(ys):
            for k in range(seg + 1):
                t = 2 * math.pi * k / seg; p = np.array([R[i][k % seg] * math.sin(t), y, Cn[i] + R[i][k % seg] * math.cos(t)]); Q.append(p); a = np.zeros(NB)
                if y > hy + .5: a = np.mean([W0[j] for _, j, _ in kd.find_n(p, 6)], 0)
                else:
                    d = min(1, (hy + .5 - y) / 1.6); L = min(1, max(0, .5 + p[0] / 2.4)); lo = min(1, max(0, (ky + .8 - y) / 1.6)); a[BI["Hips"]] = 1 - .72 * d
                    for s, wL in (("Left", L), ("Right", 1 - L)): a[BI[s + "UpLeg"]] += .72 * d * wL * (1 - lo * .8); a[BI[s + "Leg"]] += .72 * d * wL * lo * .8
                w.append(a / a.sum()); uv.append((k / seg, 1 - .62 * i / 21))
        n1 = seg + 1; f = [(i * n1 + k, (i + 1) * n1 + k, (i + 1) * n1 + k + 1, i * n1 + k + 1) for i in range(21) for k in range(seg)]; add(np.array(Q), np.array(f), np.array(f), remap("cloth", np.array(uv)), np.array(w), 1500, tint)
        for s in S:                                              # sleeves
            a, b_, c = jp[s + "Arm"], jp[s + "ForeArm"], jp[s + "Hand"]; path = [a * 1.42 - b_ * .42 + np.array([0, -.50, 0]), a * 1.14 - b_ * .14 + np.array([0, -.26, 0]), a * .88 + b_ * .12 + np.array([0, -.08, 0]), a * .5 + b_ * .5, b_, b_ * .5 + c * .5, c * .97 + b_ * .03]; Q, w, uv = [], [], []; rad = [.62, .90, .92, .84, .74, .78, .92] if sex == "male" else [.52, .78, .80, .72, .64, .68, .80]
            for i, p in enumerate(path):
                d = path[min(i + 1, 6)] - path[max(i - 1, 0)]; d /= np.linalg.norm(d); u = np.cross(d, [0, 0, 1]); u /= np.linalg.norm(u); v = np.cross(d, u)
                for k in range(15):
                    t = 2 * math.pi * k / 14; Q.append(p + rad[i] * (u * math.cos(t) + v * math.sin(t))); z = np.zeros(NB); m = [("Spine2", 1, "Arm", 0), ("Spine2", .55, "Arm", .45), ("Shoulder", .25, "Arm", .75), ("Arm", 1, "Arm", 0), ("Arm", .5, "ForeArm", .5), ("ForeArm", 1, "Arm", 0), ("ForeArm", 1, "Arm", 0)][i]; z[BI[m[0] if m[0] == "Spine2" else s + m[0]]] += m[1]; z[BI[s + m[2]]] += m[3]; w.append(z); uv.append((k / 14, .36 - .34 * i / 6))
            f = [(i * 15 + k, (i + 1) * 15 + k, (i + 1) * 15 + k + 1, i * 15 + k + 1) for i in range(6) for k in range(14)]; f = f if s == "Right" else [q[::-1] for q in f]; add(np.array(Q), np.array(f), np.array(f), remap("cloth", np.array(uv)), np.array(w), 340, tint)
        yy, xx = np.mgrid[0:CS, 0:CS] / float(CS); g = np.random.default_rng(seed); t = np.ones((CS, CS, 3)) * hexc(top); 
        if pattern == "stripes": t *= (1 - .22 * ((xx * 46).astype(int) % 3 == 0) - .10 * ((xx * 46).astype(int) % 5 == 0))[..., None]
        t *= 1 + g.normal(0, .04, (CS, CS, 1)); mid = np.minimum(xx, 1 - xx); tr = hexc(bottom or "e8d9b0"); front = (yy < .62) & (mid < .011); t[front] = tr; bt = (yy < .30) & (mid < .02) & ((yy * 90).astype(int) % 2 == 0); t[bt] = tr * .9; t[(yy > .60) & (yy < .62)] = tr; t[yy > .975] = tr; t[(yy < .018)] = tr
        put("cloth", np.dstack([np.clip(t, 0, 1), np.ones((CS, CS))]), bend(drape(CS, seed, .9), h2n(blur(t.mean(-1), 1) * 6))); low = foot + (1.7 if not coat else 2.4); wr = {s: jp[s + "Hand"] for s in S}
        hide |= vh & ~np.isin(dom, [BI["Head"], BI["Neck"], BI["LeftHand"], BI["RightHand"]]) & (V[:, 1] > low); nk = jp["Neck"]
        if not coat: lathe([(np.array([0, NY - .3 + i * .32, jp["Neck"][2] - .75 - .42 * math.sin(i * .9)]), 1.15 - .16 * i, .55 - .05 * i) for i in range(4)][::1], top, "Spine2", tint, 14, 120)   # folded hood
    if "hijab" in extra:
        c = extra[extra.index("hijab") + 1]; inm = np.zeros(len(V), bool); inm[np.unique(BF[body & ((BUV[BU].mean(1)[:, 0] > .755) & (BUV[BU].mean(1)[:, 1] < .14))])] = True; hdv = vh & ~inm & (V[:, 1] > NY - .75) & ~np.isin(dom, [BI[s + b] for s in S for b in ("Arm", "ForeArm", "Hand")]); cy0, cy1 = J('oris06.L')[1] - .02, eyeY + .56; ell = (V[:, 0] / .70) ** 2 + ((V[:, 1] - (cy0 + cy1) / 2) / ((cy1 - cy0) / 2 + .06)) ** 2; face = (V[:, 2] > hc[2] + .25) & (ell < 1)
        def off(V_): b = np.full(len(V_), .21); b[V_[:, 1] < HY - .3] = .46; b[(V_[:, 2] < hc[2]) & (V_[:, 1] > HY + .2)] = .38; b[ell < 1.5] = .11; return b
        q, used, f = shell(hdv & ~face & (V[:, 1] > NY - .12), off, c, (0, 1), 9, 1500, .03, True)
        zn = jp["Neck"][2] + .12; rs = [(.62, .74, .78), (.44, .92, .96), (.24, 1.10, 1.08), (.02, 1.32, 1.18), (-.14, 1.36, 1.16), (-.04, 1.48, 1.26), (-.18, 1.60, 1.32), (-.32, 1.54, 1.24), (-.30, .90, .80)]; n0 = len(parts)
        lathe([(np.array([0, NY + y_, zn + .10 * (.6 - y_)]), a_, b_) for y_, a_, b_ in rs], c, "Neck", (0, 1), 40, 640, True, .03); P_, *rest_ = parts[n0]; P_ = P_.reshape(len(rs), 40, 3)      # wrapped scarf: two soft rolls with folds
        for i in range(len(rs)): a_ = np.arange(40) * 2 * math.pi / 40; k_ = 1 + min(1, i / 3) * (.030 * np.sin(a_ * 5 + i * .7) + .018 * np.sin(a_ * 9 - i)); P_[i, :, 0] *= k_; P_[i, :, 2] = zn + (P_[i, :, 2] - zn) * k_; P_[i, :, 1] -= .16 * np.maximum(0, np.cos(a_)) * min(1, i / 4) - .05 * np.sin(a_ * 3 + 1)
        w_ = rest_[2]; low_ = np.repeat(np.clip((np.arange(len(rs)) - 3) / 5, 0, 1), 40)[:, None]; w_[:] = w_ * (1 - low_ * .8); w_[:, BI["Spine2"]] += low_[:, 0] * .8; parts[n0] = (P_.reshape(-1, 3), *rest_); hide |= hdv & (V[:, 1] > NY - .2) & ~((V[:, 2] > hc[2] + .1) & (ell < 1.35))
    if "cap" in extra: c = extra[extra.index("cap") + 1]; shell(vh & (V[:, 1] > eyeY + .50), .16, c, (0, 0), 2, 300)
    if "vest" in extra: shell(vh & np.isin(dom, [BI["Spine"], BI["Spine1"], BI["Spine2"]]) & (np.abs(V[:, 0]) < 1.55) & (V[:, 1] < NY - .55), .95, extra[extra.index("vest") + 1], (0, 0), 4, 600)
    if "helmet" in extra: shell(vh & (V[:, 1] > eyeY + .30 - np.clip(hc[2] - V[:, 2] + .5, 0, 1) * .75), .42, extra[extra.index("helmet") + 1], (0, 0), 3, 480)
    if "gloves" in extra: shell(vh & np.isin(dom, [BI["LeftHand"], BI["RightHand"]]), .05, "15161a", (0, 0), 0, 4200); hide |= vh & np.isin(dom, [BI["LeftHand"], BI["RightHand"]]) & (W22[:, BI["LeftHand"]] + W22[:, BI["RightHand"]] > .98)
    if "police" in extra:
        y = eyeY + .62; r = V[vh & (V[:, 1] > y) & (V[:, 1] < y + .3)]; rx, z0, z1 = np.abs(r[:, 0]).max() + .16, r[:, 2].min() - .16, r[:, 2].max() + .16; cz, rz = (z0 + z1) / 2, (z1 - z0) / 2; c = lambda yy, dz=0: np.array([0, yy, cz + dz])
        lathe([(c(y - .05), rx, rz), (c(y + .42), rx * 1.02, rz * 1.02)], "10131c", "Head", (0, 0), 20, 80); lathe([(c(y + .42), rx * 1.02, rz * 1.02), (c(y + .78, .06), rx * 1.28, rz * 1.24), (c(y + .92, .05), rx * 1.2, rz * 1.15), (c(y + .98, .04), .01, .01)], "eef0f2", "Head", (0, 0), 20, 160)
        lathe([(c(y + .0, .30), rx * .98, rz * 1.02), (c(y - .10, .48), rx * .96, rz * 1.16), (c(y + .02, .30), rx * .9, rz * .98)], "0b0c10", "Head", (0, 0), 20, 120); lathe([(np.array([0, NY - 3.9 + i * .36, jp["Hips"][2] + .12]), 1.52, 1.12) for i in range(2)], "0e0f13", "Hips", (0, 0), 20, 60)
    if "shades" in extra:
        ex = abs(J("eye.L")[0]); ez = J("eye.L")[2] + .42
        for sg in (1, -1): lathe([(np.array([sg * ex * 1.05, eyeY - .20, ez]), .02, .01), (np.array([sg * ex * 1.05, eyeY - .16, ez]), .27, .10), (np.array([sg * ex * 1.05, eyeY + .10, ez]), .31, .11), (np.array([sg * ex * 1.05, eyeY + .15, ez]), .02, .01)], "08090c", "Head", (0, 0), 10, 60)
        lathe([(np.array([0, eyeY + .06, hc[2] + .36]), .80, .98), (np.array([0, eyeY + .12, hc[2] + .36]), .80, .98)], "0a0a0c", "Head", (0, 0), 22, 60)
    # ---- skin, with painted beard
    sk = json.load(open(f"{P}skins/{skin_}/{skin_}.json")) if os.path.exists(f"{P}skins/{skin_}/{skin_}.json") else {}; hs = f"{TEX2K}/skin_{skin_}.jpg"; tx = [f for f in os.listdir(f"{P}skins/{skin_}/textures") if "diffuse" in f and "special" not in f]; tx = sorted(tx, key=len)[0]
    img = np.asarray(Image.open(hs if os.path.exists(hs) else f"{P}skins/{skin_}/textures/{tx}").convert("RGB").resize((2048, 2048), Image.LANCZOS)).astype(float) / 255; img = np.clip(img * np.array(tone), 0, 1)
    vis = body & ~hide[BF].any(1) & (BF < 13380).all(1); female = sex == "female"; hu = BUV[BU].mean(1); isl = np.where(hu[:, 0] < .16, 1, np.where((hu[:, 0] > .755) & (hu[:, 1] < .14), 2, np.where(hu[:, 0] > .635, 3, 0))); headq = (dom[BF] >= 4).all(1) & (dom[BF] <= 5).all(1)      # uv islands: ears, mouth, face
    fh = vis & headq & (V[BF].mean(1)[:, 1] > NY - .6); isl[(isl == 1) & ~headq | (isl == 2) & ~headq] = 0
    Hd = V[:13380][dom[:13380] == BI["Head"]]; SZ = 1536; HB = HAIR.Head(V[:13380][~hide[:13380] | (V[:13380, 1] < NY + .3)], N[:13380][~hide[:13380] | (V[:13380, 1] < NY + .3)], eyeY, top_y, Hd[:, 2].min(), Hd[Hd[:, 1] > eyeY + .3][:, 2].max(), NY, female)
    def bake3(sel, vals):                                      # smooth per-vertex values -> texels of the skin map
        out = np.zeros((SZ, SZ, vals.shape[1]), "f4"); got = np.zeros((SZ, SZ), bool)
        for q, u in zip(BF[sel], BU[sel]):
            for tr in ((0, 1, 2), (0, 2, 3)):
                a, b, c = [(BUV[u[k]][0] * SZ - .5, (1 - BUV[u[k]][1]) * SZ - .5) for k in tr]; x0, x1 = int(min(a[0], b[0], c[0])) - 1, int(max(a[0], b[0], c[0])) + 2; y0, y1 = int(min(a[1], b[1], c[1])) - 1, int(max(a[1], b[1], c[1])) + 2; D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
                if abs(D) < 1e-9: continue
                Y, X = np.mgrid[max(0, y0):min(SZ, y1), max(0, x0):min(SZ, x1)]; l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / D; l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / D; l2 = 1 - l0 - l1; m = (l0 > -.12) & (l1 > -.12) & (l2 > -.12); v = vals[q[tr[0]]] * l0[..., None] + vals[q[tr[1]]] * l1[..., None] + vals[q[tr[2]]] * l2[..., None]; out[Y[m], X[m]] = v[m]; got[Y[m], X[m]] = True
        return out, got
    up = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).resize((2048, 2048), Image.BICUBIC)).astype(float) / 255
    faceq = body & (BF < 13380).all(1) & np.isin(isl, (1, 3)) & headq; pos, got = bake3(faceq, np.column_stack([V, N])); g = np.random.default_rng(seed); hc_ = np.clip(hexc(hairc) * 1.5 + .012, 0, 1); bc_ = np.clip(hexc(beardc) * 1.5 + .012, 0, 1); beardv = np.zeros(len(V))
    fine = np.asarray(Image.fromarray((g.random((SZ, SZ)) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(.8))) / 255.0; fine = np.clip((fine - .5) * 4 + .5, 0, 1); broad = blur(g.random((SZ, SZ)), 5); broad = (broad - broad.mean()) / broad.std()
    def paint(a, col):
        nonlocal img
        a = up(np.where(got, a, 0))[..., None]; img = img * (1 - a) + col * a
    ox = np.abs(pos[..., 0]); py, pz = pos[..., 1], pos[..., 2]
    img = img * (1 + .035 * up(np.where(got, np.clip(broad * .25 + .5, 0, 1), .5))[..., None] - .0175)                                                               # uneven skin
    if not female or beard: paint(.10 * np.clip((eyeY - .62 - py) / .2, 0, 1) * np.clip((pz - HB.zc) / .3, 0, 1) * np.clip((py - NY - .15) / .35, 0, 1), np.array([.30, .30, .33]))         # shaved jaw
    paint(np.clip(1 - np.hypot((ox - .60) / .26, (py - (eyeY - .42)) / .20), 0, 1) * (pz > HB.zc + .3) * (.22 if female else .13), np.array([.80, .33, .28]))        # cheeks
    scalp = HB.inside(pos) if hair or "cap" in extra else None
    if scalp is not None:
        thick = dict(fade=.80, buzz=.86, greyshort=.80).get(hair, .92); up_ = np.clip((HB.ny(pos) + .55) / .7, .55, 1) if hair in ("fade", "crop", "greyshort") else 1; paint(np.clip((scalp + broad * .018 + (fine - .5) * .05) / .085, 0, 1) * (.72 + .28 * fine) * thick * up_, hc_ * .55)
    ey = J("eye.L"); bx_ = (ox - (ey[0] - .22)) / .56; by_ = eyeY + .235 + .055 * np.sin(np.clip(bx_ * 1.45, 0, 1) * 1.57) - .085 * np.clip((bx_ - .62) / .38, 0, 1); wb = (.052 - .026 * np.clip(bx_, 0, 1)) * (.55 if female else .80)
    paint(np.clip(1.25 - np.abs(py - by_) / wb, 0, 1) * np.clip(bx_ * 7, 0, 1) * np.clip((.93 - bx_) * 4, 0, 1) * (pz > HB.zc + .4) * (.30 + .42 * fine), hc_ * .9)
    if beard > 0:
        my, chin = J("oris05")[1] - .05, J("oris06.L")[1]; front = V[:, 2] - hc[2]; edge = my - .04 + .62 * np.clip((.95 - front) / .75, 0, 1)
        jaw = np.clip((edge - V[:, 1]) / .12, 0, 1) * np.clip((V[:, 1] - (chin - .20)) / .16, 0, 1) * np.clip((front - .0) / .18, 0, 1)
        mus = np.clip(1.25 - np.abs(V[:, 1] - (my + .165)) / .085, 0, 1) * (np.abs(V[:, 0]) < .36) * (front > .9); side = (np.abs(V[:, 0]) > .27) & (np.abs(V[:, 0]) < .42) & (V[:, 1] < my + .15) & (front > .8)
        lips = (np.abs(V[:, 1] - my) < .10) & (np.abs(V[:, 0]) < .27) & (front > .9); beardv = np.where(lips, 0, np.maximum(np.maximum(jaw, mus), side * 1.0)); bm, _ = bake3(faceq, beardv[:, None]); bm = blur(bm[..., 0], 5); paint(np.clip((bm + broad * .06 - .12) / .7, 0, 1) * min(1, beard * 1.05) * (.42 + .58 * fine), bc_)
    img = np.clip(img, 0, 1)
    def crop(r, sel):
        u = BUV[BU[sel]].reshape(-1, 2); b = (u[:, 0].min() - .004, u[:, 1].min() - .004, u[:, 0].max() + .004, u[:, 1].max() + .004); x0, y0, x1, y1 = [int(v * 2048) for v in (b[0], 1 - b[3], b[2], 1 - b[1])]; sl = np.s_[max(0, y0):y1, max(0, x0):x1]; put(r, np.dstack([img, np.ones((2048, 2048))])[sl], h2n((l_ - lb_)[sl] * (11 if r == "face" else 8) + np.random.default_rng(seed).normal(0, .10, l_[sl].shape))); return b
    l_ = img.mean(-1); lb_ = blur(l_, 10); hq = np.isin(dom, [BI["LeftHand"], BI["RightHand"]])[BF].all(1); aq = np.isin(dom, [BI[a_ + b_] for a_ in S for b_ in ("Arm", "ForeArm", "Hand")])[BF].all(1) & ~hq; lf = V[BF].mean(1)[:, 0] > 0; other = vis & ~hq & ~aq & ~(fh & (isl > 0))
    ck = [Vp for Vp, *_ in parts if len(Vp) > 400]; Vs = V.copy()                 # skin just under a garment sinks a little, so it never shows through when the body bends
    if ck:
        cp = np.concatenate(ck); kd_ = HAIR.KDTree(len(cp)); [kd_.insert(q, i) for i, q in enumerate(cp)]; kd_.balance()
        fs = BF[other & ~headq | aq]; cov = np.zeros(len(V), bool)
        for i in np.unique(fs):
            q, _, d_ = kd_.find(V[i] + N[i] * .12); cov[i] = d_ < .26 and (np.array(q) - V[i]) @ N[i] > .01
        cov[np.unique(BF[fh | vis & headq | vis & hq])] = False
        inner = cov.copy(); inner[np.unique(fs[~cov[fs].all(1)])] = False; Vs[cov] = V[cov] - N[cov] * np.where(inner[cov], .15, .07)[:, None]
    for r, sel, tt in (("face", fh & (isl == 3), 6400), ("earL", fh & (isl == 1) & lf, 420), ("earR", fh & (isl == 1) & ~lf, 420), ("mouth", fh & (isl == 2), 260), ("neck", other & headq, 160), ("handL", vis & hq & lf, 1900), ("handR", vis & hq & ~lf, 1900), ("armL", vis & aq & lf, 420), ("armR", vis & aq & ~lf, 420), ("rest", other & ~headq, 900)):
        if not sel.any(): continue
        bx = crop(r, sel); us = np.unique(BF[sel]); ri = np.full(len(V), -1); ri[us] = np.arange(len(us)); uvc = BUV[BU[sel]].reshape(-1, 2); add((Vs if r in ("rest", "armL", "armR") else V)[us], ri[BF[sel]], np.arange(sel.sum() * 4).reshape(-1, 4), remap(r, uvc, bx), W0[us], tt, "skin")
    p = proxy("eyes", "Low-Poly"); ei = load(p["tex"], 512); ir = np.clip((ei[..., 0] - ei[..., 2] * 1.25) * 9, 0, 1)[..., None]; ei[..., :3] = ei[..., :3] * (1 - ir) + np.clip(ei[..., :3].mean(-1, keepdims=True) * np.array([2.9, 1.95, 1.2]) + .02, 0, 1) * ir; add(fit(p, V), p["f"], p["u"], remap("eye", p["uv"]), p["W"], 190); put("eye", ei)
    p = proxy("eyelashes", "eyelashes03"); li = load(p["tex"], 256); li[..., :3] = .03; add(fit(p, V), p["f"], p["u"], remap("lash", p["uv"]), p["W"], 400); put("lash", li)
    # ---- hair, beard and brows: strips of strands
    g = np.random.default_rng(seed + 50); fz = BF[faceq & (isl == 3)]; tri_ = np.concatenate([V[fz[:, [0, 1, 2]]], V[fz[:, [0, 2, 3]]]]); nn_ = np.concatenate([N[fz[:, [0, 1, 2]]].mean(1), N[fz[:, [0, 2, 3]]].mean(1)]); nn_ /= np.linalg.norm(nn_, axis=1, keepdims=True); bt_ = np.concatenate([beardv[fz[:, [0, 1, 2]]].mean(1), beardv[fz[:, [0, 2, 3]]].mean(1)]); strips, chains = HAIR.Strips(), []
    if hair or "cap" in extra: strips, chains = HAIR.grow(HB, tri_, nn_, hair or "greyshort", g)
    if beard >= .7: HAIR.beard(HB, tri_, nn_, bt_, .11 + max(0, beard - .7) * .75, g, strips, 520)
    HAIR.brows(HB, ey, female, g, strips); hs_ = HAIR.sheet(768, hc_, seed, hair == "curls"); put("hair", hs_)
    if "police" in extra or "cap" in extra:                      # nothing may poke through the hat
        rim = eyeY + (.60 if "police" in extra else .50)
        for q in strips.P: k = q[:, 1] > rim; q[k] = q[k] * [.93, 1, .93] + np.array([0, 0, HB.zc * .07]); q[k, 1] = np.minimum(q[k, 1], top_y + .02)
    sheet = np.ones((256, 256, 4)); g = np.random.default_rng(seed)
    for i, (c, nz) in enumerate(plain): x, y = i % 4 * 64, i // 4 * 64; sheet[y:y + 64, x:x + 64, :3] = np.clip(c * (1 + g.normal(0, nz, (64, 64, 1))), 0, 1)
    if plain: put("plain", sheet)
    # ---- decimate each part in Blender, then merge
    nkd = HAIR.KDTree(13380); [nkd.insert(V[i], i) for i in range(13380)]; nkd.balance()
    def assemble(share):
        P3, N3, UV3, W3, C3, I3 = [], [], [], [], [], []; base = 0
        for Vp, f, uvl, W, tt, tc in parts:
            tt = max(24, tt * share)
            me = bpy.data.meshes.new("p"); me.from_pydata(Vp.tolist(), [], [list(map(int, q)) for q in f]); lay = me.uv_layers.new(name="uv"); lay.data.foreach_set("uv", np.asarray(uvl, "f4").reshape(-1)); o = bpy.data.objects.new("p", me); bpy.context.scene.collection.objects.link(o)
            for b in np.where(W.max(0) > .005)[0]:
                vg = o.vertex_groups.new(name=str(b))
                for i in np.where(W[:, b] > .005)[0]: vg.add([int(i)], float(W[i, b]), "REPLACE")
            n = 2 * len(f); fe = np.sort(np.concatenate([np.asarray(f)[:, [a, (a + 1) % len(f[0])]] for a in range(len(f[0]))]), 1); eu, ec = np.unique(fe, axis=0, return_counts=True); vk = o.vertex_groups.new(name="keep"); vk.add([int(i) for i in np.unique(eu[ec == 1])], 1.0, "REPLACE")      # open borders stay put, or parts come apart
            if n > tt * 1.05: m = o.modifiers.new("d", "DECIMATE"); m.vertex_group = "keep"; m.invert_vertex_group = True; m.ratio = tt / n; m.use_collapse_triangulate = True
            ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = ev.to_mesh(); q.calc_loop_triangles(); nv = len(q.vertices); co = np.empty(nv * 3, "f4"); q.vertices.foreach_get("co", co); co = co.reshape(-1, 3); nl = len(q.loops); lv = np.empty(nl, "i4"); q.loops.foreach_get("vertex_index", lv); lu = np.empty(nl * 2, "f4"); q.uv_layers[0].data.foreach_get("uv", lu); lu = lu.reshape(-1, 2); lt = np.empty(len(q.loop_triangles) * 3, "i4"); q.loop_triangles.foreach_get("loops", lt); names = [int(g_.name) if g_.name != "keep" else -1 for g_ in o.vertex_groups]
            w = np.zeros((nv, NB))
            for i, v in enumerate(q.vertices):
                for g_ in v.groups:
                    if names[g_.group] >= 0: w[i, names[g_.group]] = g_.weight
            tri = lv[lt].reshape(-1, 3); fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]); vn = np.zeros((nv, 3)); [np.add.at(vn, tri[:, k], fn) for k in range(3)]; vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
            if tc == "skin":                                       # one smooth skin: normals come from the full body, not from the cut parts
                for i, c_ in enumerate(co): hit = nkd.find_n(c_, 3); a_ = sum(N[k] / (d_ + 1e-4) for _, k, d_ in hit); vn[i] = a_ / np.linalg.norm(a_)
                tc = (0, 0)
            key = np.column_stack([lv, (lu * 8192).round().astype("i4")]); un, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = lv[first]
            P3.append(co[vi]); N3.append(vn[vi]); UV3.append(lu[first]); W3.append(w[vi]); C3.append(np.tile([tc[0], tc[1], 0, 1], (len(vi), 1))); I3.append(inv.ravel()[lt] + base); base += len(vi); ev.to_mesh_clear(); bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        if strips.n:                                              # hair goes in as it is; from far every second strip, wider
            hp, hn, hu_, ht = np.concatenate(strips.P), np.concatenate(strips.N), np.concatenate(strips.U), np.concatenate(strips.T); hf = np.array(strips.F); hw = np.zeros((len(hp), NB)); hw[:, BI["Head"]] = 1
            for i in range(len(hp)):                                # hanging hair follows its chains
                if not chains: break
                dc = np.array([(hp[i, 0] - c[0][0]) ** 2 + .35 * (hp[i, 2] - c[0][2]) ** 2 for c in chains]); cw = np.exp(-dc / .16) + 1e-6; cw /= cw.sum(); a_ = np.zeros(NB)
                for c, (ch, k_) in enumerate(zip(chains, cw)):
                    ys = [q[1] for q in ch]; seg = ys[0] - ys[1] if len(ys) > 1 else 1; u_ = (ys[0] - hp[i, 1]) / seg; back_ = 1 if len(chains) > 1 or hp[i, 2] < ch[0][2] + .34 else 0; ids = [BI["Head"]] + [BI[f"Hair{c}_{q}"] for q in range(len(ys))]; u_ = min(max(u_ + .5, 0), len(ys) - .001) * back_; lo = int(u_); fr_ = u_ - lo; a_[ids[lo]] += k_ * (1 - fr_); a_[ids[min(lo + 1, len(ys))]] += k_ * fr_
                hw[i] = a_
            if share < 1: hf = hf[np.array(strips.far)]
            un = np.unique(hf); ri = np.full(len(hp), -1); ri[un] = np.arange(len(un)); P3.append(hp[un]); N3.append(hn[un]); UV3.append(remap("hair", hu_[un])); W3.append(hw[un]); C3.append(np.column_stack([np.zeros((len(un), 2)), ht[un], np.ones(len(un))])); I3.append(ri[hf].reshape(-1) + base)
        Pm, Nm, Um, Wm, Cm, Im = (np.concatenate(x) for x in (P3, N3, UV3, W3, C3, I3)); Pm = (Pm - org) * .1; bad = Wm.sum(1) < 1e-4; good = np.where(~bad)[0]
        for i in np.where(bad)[0]: Wm[i] = Wm[good[np.argmin(((Pm[good] - Pm[i]) ** 2).sum(1))]]
        top4 = np.argsort(-Wm, 1)[:, :4]; w4 = np.take_along_axis(Wm, top4, 1); return Pm, Nm, Um, top4, w4 / w4.sum(1, keepdims=True), Cm, Im
    org = np.array([0, foot - (.12 if shoes else 0), 0]); js = {k: (v - org) * .1 for k, v in jp.items()}; near, farm = assemble(1), assemble(.16)
    # ---- skeleton: canonical (soldier) bone frames carried back to this bind pose
    A = {b: np.eye(3) for b in BONES}
    for s in S:
        for b, ch in (("Arm", "ForeArm"), ("ForeArm", "Hand"), ("UpLeg", "Leg"), ("Leg", "Foot")): A[s + b] = swing(js[s + ch] - js[s + b], RS[s + ch][1] - RS[s + b][1])
        mid_ = lambda nm: V[JP[f"finger3-1.{S[s]}____head"]].mean(0); hd_ = (mid_(0) - org) * .1 - js[s + "Hand"]; A[s + "Hand"] = swing(hd_, RS[s + "HandMiddle1"][1] - RS[s + "Hand"][1])
    Rm = {b: A[b].T @ FR[b] for b in BONES}
    for s in S:                                                  # fingers: Y along the bone, X = the axis they curl about (towards the palm)
        x = S[s]; w_ = J(f"wrist.{x}"); ix_, pk_ = J(f"finger2-1.{x}"), J(f"finger5-1.{x}"); np_ = np.cross(ix_ - w_, pk_ - w_); np_ /= np.linalg.norm(np_); np_ *= np.sign(np_ @ (V[JP[f"finger1-3.{x}____tail"]].mean(0) - w_)); across = (pk_ - ix_) / np.linalg.norm(pk_ - ix_)
        for fi, fn in enumerate(("Thumb", "Index", "Middle", "Ring", "Pinky")):
            pts_ = [J(f"finger{fi + 1}-{k}.{x}") for k in (1, 2, 3)] + [V[JP[f"finger{fi + 1}-3.{x}____tail"]].mean(0)]
            for k in (1, 2, 3): y_ = pts_[k] - pts_[k - 1]; y_ /= np.linalg.norm(y_); z_ = np_ if fi else np_ * .55 + across * .85; z_ = z_ - y_ * (z_ @ y_); z_ /= np.linalg.norm(z_); nm = f"{s}Hand{fn}{k}"; Rm[nm] = np.column_stack([np.cross(y_, z_), y_, z_]); js[nm] = (pts_[k - 1] - org) * .1
        js[s + "Eye"] = js[s + "Lid"] = (J(f"eye.{x}") - org) * .1
    js["Jaw"] = (J("jaw") - org) * .1; names = BONES + [f"{s}Hand{f}{k}" for s, f, k in FINGERS] + ["Jaw", "LeftEye", "RightEye", "LeftLid", "RightLid"] + [f"Hair{c}_{k}" for c, ch in enumerate(chains) for k in range(len(ch))]
    for c, ch in enumerate(chains):
        for k, q in enumerate(ch): js[f"Hair{c}_{k}"] = (np.asarray(q) - org) * .1
    for b in names: Rm.setdefault(b, np.eye(3))
    NI = {b: i for i, b in enumerate(names)}; sk_ = np.zeros(NB, int); sk_[[BI[b] for b in names]] = range(len(names)); par_ = {**PAR, **XPAR}
    # ---- GLB
    im = Image.fromarray((np.clip(atlas, 0, 1) * 255).astype("uint8"), "RGBA"); bio = io.BytesIO(); im.save(bio, "WEBP", quality=86, alpha_quality=80, method=5); bn_ = io.BytesIO(); Image.fromarray(((nat * .5 + .5) * 255).clip(0, 255).astype("uint8")).save(bn_, "WEBP", quality=82, method=5); blob = b""; views, accs = [], []
    def view(d, tgt=None):
        nonlocal blob
        blob += b"\0" * (-len(blob) % 4); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(d), **({"target": tgt} if tgt else {}))); blob += d; return len(views) - 1
    def ac(a, ct, ty, tgt=None, mm=False, norm=False): v = view(a.tobytes(), tgt); accs.append(dict(bufferView=v, componentType=ct, count=len(a), type=ty, **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if mm else {}), **({"normalized": True} if norm else {}))); return len(accs) - 1
    def prim(m):
        Pm, Nm, Um, top4, w4, Cm, Im = m; top4 = sk_[top4]; return dict(attributes=dict(POSITION=ac(Pm.astype("<f4"), 5126, "VEC3", 34962, True), NORMAL=ac(Nm.astype("<f4"), 5126, "VEC3", 34962), TEXCOORD_0=ac(np.column_stack([Um[:, 0], 1 - Um[:, 1]]).astype("<f4"), 5126, "VEC2", 34962), JOINTS_0=ac(top4.astype("u1"), 5121, "VEC4", 34962), WEIGHTS_0=ac(w4.astype("<f4"), 5126, "VEC4", 34962), COLOR_0=ac((Cm * 255).astype("u1"), 5121, "VEC4", 34962, norm=True)), indices=ac(Im.astype("<u4").reshape(-1, 1), 5125, "SCALAR", 34963), material=0)
    prims = [prim(near), prim(farm)]
    ib = []; nodes = []
    for b in names:
        M = np.eye(4); M[:3, :3] = Rm[b]; M[:3, 3] = js[b]; ib.append(np.linalg.inv(M).T.ravel()); p = par_[b]; q = m2q(Rm[b] if p is None else Rm[p].T @ Rm[b]); t = js[b] if p is None else Rm[p].T @ (js[b] - js[p]); nodes.append(dict(name=b, rotation=[float(x) for x in q], translation=[float(x) for x in t]))
    for b in names:
        ch = [NI[c] for c in names if par_[c] == b]
        if ch: nodes[NI[b]]["children"] = ch
    nodes += [dict(name=name, mesh=0, skin=0), dict(name=name + "_far", mesh=1, skin=0)]; iv = ac(np.array(ib, "<f4"), 5126, "MAT4"); iv_img = view(bio.getvalue()); iv_n = view(bn_.getvalue())
    G = dict(asset=dict(version="2.0", generator="tools/characters"), extensionsUsed=["EXT_texture_webp"], scene=0, scenes=[dict(nodes=[0, len(names), len(names) + 1])], nodes=nodes, meshes=[dict(name=n_, primitives=[q]) for n_, q in zip((name, name + "_far"), prims)], skins=[dict(joints=list(range(len(names))), inverseBindMatrices=iv, skeleton=0)], materials=[dict(name="person", normalTexture=dict(index=1), pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.8), alphaMode="MASK", alphaCutoff=.5, doubleSided=True)], textures=[dict(extensions=dict(EXT_texture_webp=dict(source=i))) for i in (0, 1)], images=[dict(bufferView=i, mimeType="image/webp") for i in (iv_img, iv_n)], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob) + (-len(blob) % 4))])
    js_ = json.dumps(G).encode(); js_ += b" " * (-len(js_) % 4); blob += b"\0" * (-len(blob) % 4); open(f"{OUT}/{name}.glb", "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(js_) + len(blob)) + struct.pack("<I4s", len(js_), b"JSON") + js_ + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print(name, "tris", len(near[6]) // 3, "far", len(farm[6]) // 3, "bones", len(names), "height", round(float(near[0][:, 1].max()), 2), "kb", (len(blob) + 2000) // 1024, flush=True)

OL, TAN, BRN = (1.0, .95, .89), (.92, .83, .74), (.74, .62, .52)
CAST = dict(
  hero=dict(suit="male_casualsuit05", top=None, shoes="shoes06", hair="fade", hairc="14100d", beard=.80, tone=OL, muscle="maxmuscle", height=.35, tint=(0, 0), extra=("shades",), seed=3),
  youssef=dict(suit="male_casualsuit04", top="e6e6e2", shoes="shoes05", hair="crop", hairc="1c1512", beard=.45, tone=OL, tint=(1, .0), seed=4, height=.15),
  karim=dict(suit="male_casualsuit02", top="0f8a4c", pattern="vstripes", bottom="2c3442", shoes="shoes06", hair="fade", hairc="120e0c", beard=.25, tone=TAN, tint=(0, 0), seed=5),
  hamid=dict(suit="male_casualsuit03", top="c9d3dc", pattern="check", shoes="shoes01", hair="greyshort", hairc="3a342e", beard=.85, beardc="2a221c", tone=OL, age="young", weight="maxweight", skin_="middleage_caucasian_male", tint=(1, 0), seed=6),
  said=dict(suit="male_elegantsuit01", top="5a5f6a", shoes="shoes03", hair="sweep", hairc="16120f", beard=.0, tone=OL, tint=(.8, 0), seed=7, height=.2, skin_="middleage_caucasian_male"),
  brahim=dict(suit="male_worksuit01", top=None, shoes="shoes02", hair="buzz", hairc="120e0c", beard=.7, tone=BRN, tint=(0, 0), seed=8, muscle="maxmuscle"),
  haj=dict(suit=None, extra=("robe", "cap", "f2efe6"), top="d9cdb6", pattern="stripes", bottom="8a6f46", shoes="shoes01", hair=None, hairc="c9c4ba", beard=1.0, beardc="d8d4cc", tone=OL, age="old", skin_="old_caucasian_male", tint=(1, 0), seed=9),
  mbarek=dict(suit=None, extra=("robe",), top="8d8f94", pattern="stripes", bottom="d8cfb8", shoes="shoes03", hair="greyshort", hairc="2a2622", beard=.9, beardc="241e1a", tone=TAN, skin_="middleage_caucasian_male", weight="maxweight", tint=(1, 0), seed=10),
  amine=dict(suit="male_casualsuit06", top="1f2937", pattern="band", bottom="8d8573", shoes="shoes05", hair="curls", hairc="17110e", tone=BRN, tint=(0, 0), seed=11, weight="minweight", height=.3),
  omar=dict(suit="male_casualsuit01", top="b8a88c", shoes="shoes04", hair="sweep", hairc="2b1c14", beard=.55, tone=OL, tint=(1, 0), seed=12),
  fatima=dict(sex="female", suit=None, extra=("robe", "hijab", "e4dccf"), top="d8cbd6", bottom="b08d57", shoes="shoes04", hair=None, tone=OL, skin_="middleage_caucasian_female", weight="maxweight", tint=(1, 0), seed=13),
  khadija=dict(sex="female", suit="female_casualsuit01", extra=("coat", "hijab", "dcdcdc"), top="cfd3da", bottom="cfd3da", shoes="shoes05", hair=None, tone=OL, skin_="young_caucasian_female", tint=(1, 0), seed=14, height=.1),
  salma=dict(sex="female", suit="female_casualsuit01", top="ece8e4", shoes="shoes05", hair="long", hairc="2c1a12", tone=OL, skin_="young_caucasian_female", tint=(1, 0), seed=15),
  imane=dict(sex="female", suit="female_elegantsuit01", top="d9d4d0", shoes="shoes03", hair="bob", hairc="17100d", tone=OL, skin_="young_caucasian_female", tint=(.9, 0), seed=16, height=.2),
  nora=dict(sex="female", suit="female_sportsuit01", top="e8e8ee", shoes="shoes06", hair="pony", hairc="3a2317", tone=TAN, skin_="young_caucasian_female", tint=(1, 0), seed=17),
  meryem=dict(sex="female", suit="female_casualsuit02", top="e9d9c8", pattern="stripes", shoes="shoes05", hair="braid", hairc="1a120e", tone=BRN, skin_="young_caucasian_female", tint=(1, 0), seed=18, weight="maxweight"),
  police=dict(suit="male_casualsuit01", top="8fb0d8", bottom="1b2338", shoes="shoes04", hair="fade", hairc="14100d", beard=.12, tone=OL, tint=(0, 0), extra=("police",), seed=19, height=.35, muscle="maxmuscle"),
  policewoman=dict(sex="female", suit="female_casualsuit01", top="8fb0d8", bottom="1b2338", shoes="shoes04", hair="bun", hairc="14100d", tone=OL, skin_="young_caucasian_female", tint=(0, 0), extra=("police",), seed=20, height=.3),
  swat=dict(suit="male_casualsuit05", top="262b35", shoes="shoes02", hair=None, beard=.2, tone=OL, tint=(0, 0), extra=("vest", "0d0f13", "helmet", "14171d", "gloves"), seed=21, height=.4, muscle="maxmuscle"))
bpy.ops.wm.read_factory_settings(use_empty=True)
for n, k in CAST.items():
    if ONLY and n not in ONLY: continue
    build(n, **k)
