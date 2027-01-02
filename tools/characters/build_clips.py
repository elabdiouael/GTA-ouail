"""Packs Rocketbox motion capture (MIT) into clips.bin: body and finger rotations in the game's bone frames.

usage: python build_clips.py <rocketbox repo> <soldier.glb> <frames.json> <work dir> part <i> <n>   (converts every n-th clip; run the parts side by side)
       python build_clips.py <rocketbox repo> <soldier.glb> <frames.json> <work dir> pack <clips.bin>
"""
import sys, os, json, struct, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bones import *
RB, SOLDIER, FRAMES, WORK, MODE = sys.argv[1:6]
T = lambda *n: list(n)
# name in the game -> (take, frames per second kept)
STILL = T("idle_neutral_01", "idle_neutral_03", "idle_neutral_05", "idle_neutral_07", "idle_look_around_01", "idle_look_around_02", "idle_waiting_01", "idle_breathe_01", "idle_scratch_head_01", "idle_shake_arms_01", "idle_touch_face_01", "idle_stretch_arms_01", "idle_nervous_01", "gestic_talk_neutral_01", "gestic_talk_neutral_02", "gestic_talk_neutral_03", "gestic_talk_relaxed_01", "gestic_talk_relaxed_02", "gestic_listen_neutral_01", "gestic_listen_neutral_02", "gestic_listen_accept_01", "gestic_listen_relaxed_01", "gestic_laugh_loud", "gestic_laugh_low", "cell_phone_textmessage", "hold_bag_idle", "sit_chair_idle_neutral_01", "sit_chair_idle_look_around", "sit_chair_idle_waiting_01", "dancing_neutral", "dancing_cool", "wave_01", "claphands_01", "crouch_idle", "gestic_shrug_01", "gestic_talk_excited_01", "take_picture", "cheer_02")
MOVE = dict(m=T("walk_neutral_01", "walk_neutral_02", "walk_cool_01", "walk_slow_01", "walk_stroll_01", "walk_fast_01", "run_slow_01", "run_neutral_01", "run_fast_01", "run_injured"), f=T("walk_neutral_01", "walk_neutral_02", "walk_slow_01", "walk_fast_01", "run_neutral_01", "run_injured"))
RENAME = {"f_hold_bag_idle": "f_hold_bag_idle_01"}


def takes():
    out = []
    for g in "mf":
        for n in STILL + MOVE[g] + T("cell_phone_talk_01"):
            f = RENAME.get(f"{g}_{n}", f"{g}_{n}"); p = glob.glob(f"{RB}/Assets/Animations/*/{f}.max.fbx")
            if p: out.append((f"{g}_{n}", p[0], n in MOVE[g]))
            else: print("no take", g, n)
    return out


def convert(name, path, moving, K, RSP):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=path); arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); sc = bpy.context.scene; act = arm.animation_data.action; f0, f1 = (int(round(x)) for x in act.frame_range); f1 = f1 if moving else min(f1, f0 + 540)
    src = {b: "Bip01 " + SRC[b] for b in BODY + HANDS}; step = 1 if moving else 2; fr = list(range(f0, f1 + 1, step)); G = np.zeros((len(fr), 52, 3, 3)); pos = {}; hip = np.zeros((len(fr), 3)); feet = np.zeros((len(fr), 4, 3)); leg = None
    for i, f in enumerate(fr):
        sc.frame_set(f); M = np.array(arm.matrix_world)
        for k, b in enumerate(BODY + HANDS): m = M @ np.array(arm.pose.bones[src[b]].matrix); G[i, k] = ortho(C @ m[:3, :3]) @ K[b]; pos[b] = C @ m[:3, 3]
        hip[i] = pos["Hips"]; feet[i] = [pos[b] for b in ("LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase")]
        if leg is None: leg = np.linalg.norm(pos["LeftUpLeg"] - pos["LeftLeg"]) + np.linalg.norm(pos["LeftLeg"] - pos["LeftFoot"])
    R = np.eye(3); travel = 0.0
    if moving: d = hip[-1] - hip[0]; travel = float(np.hypot(d[0], d[2])); yaw = np.arctan2(d[0], d[2])
    else: z = G[:, 0] @ K_FWD; z = z.mean(0); yaw = np.arctan2(z[0], z[2])
    c, s = np.cos(-yaw), np.sin(-yaw); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); G = R @ G; hip = hip @ R.T; feet = feet @ R.T; n = len(fr)
    lin = np.linspace(0, 1, n)[:, None] if moving else 0; base = hip[0] * [1, 0, 1] + (hip[-1] - hip[0]) * [1, 0, 1] * lin if moving else hip.mean(0) * [1, 0, 1]; hip = hip - base; feet = feet - np.asarray(base).reshape(-1, 1, 3) if moving else feet - base
    if moving:                                                   # start every cycle at the same moment: left foot furthest in front
        lead = feet[:-1, 0, 2] - feet[:-1, 2, 2]; k = int(np.argmax(lead)); G = np.concatenate([G[:-1][k:], G[:-1][:k + 1]]); hip = np.concatenate([hip[:-1][k:], hip[:-1][:k + 1]])
        cyc = lead - lead.mean(); ac = [float((cyc * np.roll(cyc, -q)).sum() / (cyc ** 2).sum()) for q in range(n - 1)]; peaks = [q for q in range(8, n - 9) if ac[q] > .8 and ac[q] >= max(ac[q - 3:q + 4])]; cycles = round((n - 1) / peaks[0]) if peaks else 1
    else:                                                        # close the loop: bend the last second back to the first frame
        cycles = 1; m = min(n // 4, 15)
        for i in range(m):
            t = (i + 1) / m; t = t * t * (3 - 2 * t) ; j = n - m + i; hip[j] = hip[j] * (1 - t) + hip[0] * t
            for b in range(52): q0, q1 = m2q(G[j, b]), m2q(G[0, b]); q1 = -q1 if q0 @ q1 < 0 else q1; G[j, b] = q2m(q0 * (1 - t) + q1 * t)
    q = np.zeros((n, 52, 4))
    for k, b in enumerate(BODY + HANDS):
        p = PAR[b]
        for i in range(n): L = G[i, k] if p is None else G[i, BI[p]].T @ G[i, k]; x = m2q(L); q[i, k] = -x if i and x @ q[i - 1, k] < 0 else x
    # hip height in leg lengths, moved so that the lowest foot rests on the ground of the game's bodies
    low = feet[:, [0, 2], 1].min(1); np.savez(f"{WORK}/{name}.npz", q=q, h=hip / leg, low=float(np.percentile(low, 10)) / leg, fps=30 / step, travel=travel / leg / cycles, cycles=cycles, seconds=(n - 1) * step / 30); print(name, n, "cycles", cycles, "travel", round(travel, 2), "sec", round((n - 1) * step / 30, 2), "yaw", round(float(np.degrees(yaw))), "hip", round(float(hip[:, 1].mean() / leg), 3), "ankle", round(float(low.min() / leg), 3), flush=True)


if __name__ == "__main__":
    K = {b: np.array(m) for b, m in json.load(open(FRAMES)).items()}; RS = soldier(SOLDIER); K_FWD = RS["Hips"][0].T @ np.array([0, 0, 1.0])
    if MODE == "part":
        i, n = int(sys.argv[6]), int(sys.argv[7])
        for t in takes()[i::n]: convert(*t, K, RS)
    else:
        clips = [(t[0], np.load(f"{WORK}/{t[0]}.npz")) for t in takes()]; enc = lambda a: (np.clip(a, -1, 1) * 32767).round().astype("<i2").tobytes()
        if os.path.exists(f"{WORK}/guard.npz"): clips.append(("guard", np.load(f"{WORK}/guard.npz")))      # armed stance, body only
        clips += [(os.path.basename(p)[:-4], np.load(p)) for p in sorted(glob.glob(f"{WORK}/act_*.npz"))]                     # one-shot actions, see build_actions.py
        head = json.dumps(dict(body=BODY, hands=HANDS, clips=[dict(name=n, fps=round(float(c["fps"]), 3), frames=len(c["q"]), fingers=c["q"].shape[1] > 22, stride=round(float(c["travel"]), 4), cycles=int(c["cycles"]), low=round(float(c["low"]), 4)) for n, c in clips])).encode(); head += b" " * (-len(head) % 4); body = b""
        for n, c in clips:                                       # fingers move slowly: half the rate is enough
            q, h = c["q"], c["h"]; body += enc(q[:, :22]) + h.astype("<f4").tobytes() + (enc(q[::3, 22:]) if q.shape[1] > 22 else b"")
        open(sys.argv[6], "wb").write(struct.pack("<I", len(head)) + head + body); print("clips", len(clips), "MB", round(len(body) / 1e6, 2))
