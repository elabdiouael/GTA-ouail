"""Reads the CMU motion capture database in its BVH conversion (github.com/una-dinosauria/cmu-mocap): joint frames and positions, game axes (Y up, +Z ahead)."""
import numpy as np


def load(path, step=4):
    """-> names, world rotations [frame, joint, 3, 3], positions [frame, joint, 3], frames per second. Frame 0 is the T-pose that comes with every take."""
    tok = open(path).read().split(); i = 0; names, off, par, chan, stack, c = [], [], [], [], [], 0
    while tok[i] != "MOTION":
        t = tok[i]
        if t in ("ROOT", "JOINT"): names.append(tok[i + 1]); par.append(stack[-1] if stack else -1); off.append(None); chan.append(None); last = len(names) - 1; i += 2; continue
        if t == "End": last = -1; i += 2; continue
        if t == "{": stack.append(last)
        elif t == "}": stack.pop()
        elif t == "OFFSET":
            if stack[-1] >= 0: off[stack[-1]] = [float(x) for x in tok[i + 1:i + 4]]
            i += 4; continue
        elif t == "CHANNELS": n = int(tok[i + 1]); chan[stack[-1]] = (c, tok[i + 2:i + 2 + n]); c += n; i += 2 + n; continue
        i += 1
    n = int(tok[i + 2]); dt = float(tok[i + 5]); D = np.array(tok[i + 6:i + 6 + n * c], float).reshape(n, c); D = np.concatenate([D[:1], D[1::step]]); F = len(D)
    G = np.zeros((F, len(names), 3, 3)); P = np.zeros((F, len(names), 3)); ax = {"X": 0, "Y": 1, "Z": 2}
    for j in range(len(names)):
        o, ch = chan[j]; R = np.broadcast_to(np.eye(3), (F, 3, 3)); t = np.broadcast_to(np.array(off[j]), (F, 3)).copy()
        for k, name in enumerate(ch):
            v = D[:, o + k]
            if name.endswith("position"): t[:, ax[name[0]]] = v if k else v; continue
            a = np.radians(v); s, q = np.sin(a), np.cos(a); M = np.zeros((F, 3, 3)); x = ax[name[0]]; y, z = (x + 1) % 3, (x + 2) % 3; M[:, x, x] = 1; M[:, y, y] = M[:, z, z] = q; M[:, y, z] = -s; M[:, z, y] = s; R = R @ M
        if par[j] < 0: G[:, j], P[:, j] = R, t
        else: G[:, j] = G[:, par[j]] @ R; P[:, j] = P[:, par[j]] + np.einsum("fij,fj->fi", G[:, par[j]], t)
    return names, G, P, 1 / (dt * step)
