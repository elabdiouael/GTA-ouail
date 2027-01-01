"""Bone names, hierarchy and frames shared by build_people.py and build_clips.py."""
import json, struct, math
import numpy as np
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)          # Blender (Z up, facing -Y) -> game (Y up, facing +Z)
SIDES = (("Left", "L"), ("Right", "R")); FINGER = ("Thumb", "Index", "Middle", "Ring", "Pinky")
BODY = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"] + [s + b for s, _ in SIDES for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")]
HANDS = [f"{s}Hand{f}{k}" for s, _ in SIDES for f in FINGER for k in (1, 2, 3)]
FACE = ["Jaw", "LeftEye", "RightEye", "LeftLid", "RightLid", "LeftLip", "RightLip", "LeftBrow", "RightBrow"]
ALL = BODY + HANDS + FACE; BI = {b: i for i, b in enumerate(ALL)}; NB = len(ALL)
PAR = dict(Hips=None, Spine="Hips", Spine1="Spine", Spine2="Spine1", Neck="Spine2", Head="Neck")
SRC = dict(Hips="Pelvis", Spine="Spine", Spine1="Spine1", Spine2="Spine2", Neck="Neck", Head="Head", Jaw="MJaw")      # game bone -> avatar bone
for s, x in SIDES:
    PAR.update({s + "Shoulder": "Spine2", s + "Arm": s + "Shoulder", s + "ForeArm": s + "Arm", s + "Hand": s + "ForeArm", s + "UpLeg": "Hips", s + "Leg": s + "UpLeg", s + "Foot": s + "Leg", s + "ToeBase": s + "Foot"})
    SRC.update({s + a: f"{x} {b}" for a, b in (("Shoulder", "Clavicle"), ("Arm", "UpperArm"), ("ForeArm", "Forearm"), ("Hand", "Hand"), ("UpLeg", "Thigh"), ("Leg", "Calf"), ("Foot", "Foot"), ("ToeBase", "Toe0"))}); SRC.update({s + "Eye": x + "Eye", s + "Lid": x + "EyeBlinkTop", s + "Lip": x + "MouthCorner", s + "Brow": x + "InnerEyebrow"})
    for i, f in enumerate(FINGER):
        for k in (1, 2, 3): PAR[f"{s}Hand{f}{k}"] = f"{s}Hand{f}{k - 1}" if k > 1 else s + "Hand"; SRC[f"{s}Hand{f}{k}"] = f"{x} Finger{i}{k - 1 if k > 1 else ''}"
PAR.update({b: "Head" for b in FACE})
BARE = HANDS + ["Head", "Neck", "Jaw"] + FACE + [s + b for s, _ in SIDES for b in ("Hand", "ForeArm", "Arm", "Leg", "Foot", "ToeBase", "Shoulder", "UpLeg")] + ["Spine2"]
_INV = {v: k for k, v in SRC.items()}
def fold(n):
    """avatar bone -> the game bone that takes over its weights"""
    if n in _INV: return _INV[n]
    if n in ("MBottomLip", "MTongue", "LMouthBottom", "RMouthBottom"): return "Jaw"
    if n in ("LOuterEyebrow", "ROuterEyebrow"): return ("Left" if n[0] == "L" else "Right") + "Brow"
    return "Head" if n[:2] not in ("L ", "R ") else ("Left" if n[0] == "L" else "Right") + ("ToeBase" if "Toe" in n else "Hand")
ortho = lambda m: np.linalg.svd(m)[0] @ np.linalg.svd(m)[2]
def q2m(q):
    x, y, z, w = q / np.linalg.norm(q); return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def m2q(m):
    t = np.trace(m)
    if t > 0: s = math.sqrt(t + 1) * 2; q = [(m[2,1]-m[1,2])/s, (m[0,2]-m[2,0])/s, (m[1,0]-m[0,1])/s, s/4]
    else: i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = math.sqrt(max(1e-12, 1 + m[i,i] - m[j,j] - m[k,k])) * 2; q = [0, 0, 0, (m[k,j]-m[j,k])/s]; q[i] = s/4; q[j] = (m[j,i]+m[i,j])/s; q[k] = (m[k,i]+m[i,k])/s
    return np.array(q) / np.linalg.norm(q)
def swing(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + a @ b)
def soldier(path):
    """reference frames and joints of the armed-stance mocap: a T-pose, in metres"""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j, d = json.loads(b[20:20 + n]), b[28 + n:]; s = j["skins"][0]; a = j["accessors"][s["inverseBindMatrices"]]; v = j["bufferViews"][a["bufferView"]]
    ib = np.frombuffer(d, "<f4", 16 * a["count"], v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, 4, 4).transpose(0, 2, 1); R = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float); out = {}
    for k, i in enumerate(s["joints"]): m = np.linalg.inv(ib[k].astype(float)); q = m[:3, :3]; out[j["nodes"][i]["name"].split(":")[-1]] = (R @ (q / np.linalg.norm(q, axis=0)), R @ m[:3, 3])
    return out
def frames(rest, soldier_path):
    """constant rotation per bone: avatar bone axes -> game bone axes"""
    RS = soldier(soldier_path); K = {}
    for b in BODY:
        A = np.eye(3); s = next((s for s, _ in SIDES if b.startswith(s)), None)
        nxt = dict(Arm="ForeArm", ForeArm="Hand", UpLeg="Leg", Leg="Foot", Hand="HandMiddle1").get(b[len(s):]) if s else None
        if nxt: A = swing(rest[SRC[s + nxt]][1] - rest[SRC[b]][1], RS[s + nxt][1] - RS[b][1])
        K[b] = rest[SRC[b]][0].T @ A.T @ RS[b][0]
    for s, x in SIDES:                                           # fingers: Y along the bone, Z out of the palm, so X is the axis they curl about
        p = lambda n: rest[f"{x} {n}"][1]; n_ = np.cross(p("Finger1") - p("Hand"), p("Finger4") - p("Hand")); n_ /= np.linalg.norm(n_); n_ *= np.sign(n_ @ (p("Finger02") - p("Hand"))); across = p("Finger4") - p("Finger1"); across /= np.linalg.norm(across)
        for i, f in enumerate(FINGER):
            for k in (1, 2, 3):
                a, b = (p(f"Finger{i}{k - 1 if k > 1 else ''}"), p(f"Finger{i}{k}")) if k < 3 else (p(f"Finger{i}1"), p(f"Finger{i}2")); y = (b - a) / np.linalg.norm(b - a); z = n_ if i else n_ * .55 + across * .85; z = z - y * (z @ y); z /= np.linalg.norm(z); g = f"{s}Hand{f}{k}"; K[g] = rest[SRC[g]][0].T @ np.column_stack([np.cross(y, z), y, z])
    return K
