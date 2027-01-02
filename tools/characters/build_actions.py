"""Turns takes of the CMU motion capture database (BVH conversion) into one-shot actions: blows, kicks, rolling, a skidding stop, getting up.

usage: python build_actions.py <cmu-mocap repo> <soldier.glb> <work dir of build_clips.py>     then run `build_clips.py ... pack`
Hips keep their path over the ground (relative to the first frame), so the game can move the person along with it.
"""
import sys, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bones import *
from bvh import load
# name: (take, first frame, last frame at 30 fps, which end faces straight ahead)
ACTIONS = dict(
    jab=("143_23", 49, 68, "start"), cross=("143_23", 70, 90, "start"), jab2=("143_23", 95, 114, "start"), hook=("14_03", 1009, 1033, "mean"), hook2=("14_01", 1050, 1076, "mean"), straight=("14_02", 488, 516, "mean"),
    kick=("143_24", 141, 174, "start"), roundhouse=("135_07", 14, 48, "start"), frontkick=("135_04", 80, 106, "start"),
    box=("143_24", 176, 216, "mean"), roll=("127_23", 16, 68, "end"), roll2=("128_10", 12, 72, "end"), skid=("127_05", 12, 66, "start"),
    up_front=("140_01", 34, 150, "end"), up_front2=("77_16", 28, 122, "end"), up_back=("140_08", 36, 182, "end"), duck=("139_09", 44, 128, "start"))
FROM = dict(Hips="Hips", Spine="LowerBack", Spine1="Spine", Spine2="Spine1", Neck="Neck1", Head="Head")
CHILD = dict(Arm="ForeArm", ForeArm="Hand", UpLeg="Leg", Leg="Foot")


def convert(repo, RS, take, a, b, face):
    N, G, P, fps = load(f"{repo}/data/{int(take.split('_')[0]):03d}/{take}.bvh"); I = {n: i for i, n in enumerate(N)}; leg = sum(np.linalg.norm(P[0, I["LeftUpLeg" if k else "LeftLeg"]] - P[0, I["LeftLeg" if k else "LeftFoot"]]) for k in (0, 1))
    T, R0 = P[0], G[0]; src = lambda g: I[FROM.get(g, g)]; G, P = G[1:], P[1:] / leg; b = min(b, len(G) - 1); n = b - a + 1; W = np.zeros((n, 22, 3, 3))
    for k, g in enumerate(BODY):
        A = np.eye(3); s = next((s for s, _ in SIDES if g.startswith(s)), None); nxt = CHILD.get(g[len(s):]) if s else None
        if nxt: A = swing(RS[s + nxt][1] - RS[g][1], T[I[s + nxt]] - T[I[g]])      # the two T-poses are not quite the same
        W[:, k] = G[a:b + 1, src(g)] @ R0[src(g)].T @ A @ RS[g][0]
    feet = P[:, [I["LeftFoot"], I["RightFoot"]], 1].min(1); up = P[:, I["Hips"], 1]; low = float(np.percentile(feet[up > up.max() * .85], 10)); hip = P[a:b + 1, I["Hips"]].copy()
    z = W[:, 0] @ (RS["Hips"][0].T @ np.array([0, 0, 1.0])); z = dict(start=z[:3].mean(0), end=z[-3:].mean(0), mean=z.mean(0))[face]; y = -np.arctan2(z[0], z[2]); c, s = np.cos(y), np.sin(y); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    W = R @ W; hip = (hip - hip[0] * [1, 0, 1]) @ R.T; q = np.zeros((n, 22, 4))
    for k, g in enumerate(BODY):
        for i in range(n): L = W[i, k] if PAR[g] is None else W[i, BI[PAR[g]]].T @ W[i, k]; x = m2q(L); q[i, k] = -x if i and x @ q[i - 1, k] < 0 else x
    return q, hip, low, fps


if __name__ == "__main__":
    repo, RS, work = sys.argv[1], soldier(sys.argv[2]), sys.argv[3]
    for name, (take, a, b, face) in ACTIONS.items():
        q, h, low, fps = convert(repo, RS, take, a, b, face)
        if name == "box":                                         # bounces on its toes for ever: close the loop
            n = len(q); m = 12; h[:, [0, 2]] -= h[:, [0, 2]].mean(0)
            for i in range(m):
                t = (i + 1) / m; t = t * t * (3 - 2 * t); j = n - m + i; h[j] = h[j] * (1 - t) + h[0] * t
                for k in range(22): r = -q[0, k] if q[j, k] @ q[0, k] < 0 else q[0, k]; x = q[j, k] * (1 - t) + r * t; q[j, k] = x / np.linalg.norm(x)
        np.savez(f"{work}/act_{name}.npz", q=q, h=h, low=low, fps=fps, travel=0, cycles=1, seconds=len(q) / fps); print(name, len(q), "low", round(low, 3), "goes", h[-1].round(2))
