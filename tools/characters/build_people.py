"""Converts Microsoft Rocketbox avatars (MIT) into the game's people.

usage: python build_people.py <rocketbox repo> <soldier.glb> <out dir> [names,comma separated]
Output per person: <name>.glb (three skinned levels of detail, no textures), <name>_c.png / <name>_n.png atlases for textures.mjs.
  colour atlas alpha: 0.5 = skin, 0.75 = cloth, 1 = cloth that may be dyed (never below 0.5, so decoders keep the colour); on hair cards = opacity
  normal atlas: rg = tangent normal, b = gloss
  vertex colour: r = eyeball, g = hair card, b = sway, a = head material
All bodies and clips share the bone frames in bones.py.
"""
import sys, os, json, struct, math, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bones import *
RB, SOLDIER, OUT = sys.argv[1:4]; ONLY = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
# game name -> avatar, options: head = the cloth on the head may be dyed too, tint = False keeps uniforms as they are
CAST = dict(
    hero=("Male_Adult_07", dict(tint=False)), youssef=("Male_Adult_17", {}), karim=("Male_Adult_06", {}), hamid=("Male_Adult_05", {}), said=("Business_Male_06", {}), brahim=("Wood_Male_01", {}),
    haj=("Male_Adult_15", {}), mbarek=("Male_Adult_21", dict(tint=False)), amine=("Male_Adult_13", {}), omar=("Male_Adult_08", {}), tarik=("Male_Adult_04", {}), driss=("Male_Adult_03", {}), mehdi=("Sports_Male_03", dict(tint=False)),
    anas=("Delivery_Male_01", {}), hassan=("Male_Adult_02", {}), ilyas=("Male_Adult_20", {}), jamal=("Male_Adult_14", {}), rachid=("Construction_Male_08", dict(tint=False)), nabil=("Business_Male_05", {}), moussa=("Male_Adult_18", {}), kamal=("Male_Adult_12", dict(tint=False)),
    fatima=("Female_Adult_06", dict(head=True)), khadija=("Female_Adult_10", dict(head=True)), salma=("Female_Adult_08", {}), imane=("Female_Adult_15", {}), nora=("Female_Adult_14", {}), meryem=("Female_Adult_05", {}), zineb=("Female_Adult_11", {}), hanane=("Female_Adult_09", {}), sara=("Female_Adult_07", {}), aicha=("Medical_Female_02", dict(tint=False)), leila=("Business_Female_04", {}),
    police=("Police_Male_03", dict(tint=False)), policewoman=("Security_Female_01", dict(tint=False)), swat=("Police_Male_02", dict(tint=False)))
SKIP = ("pistol", "gun", "rifle", "footsteps", "visor")


def load(avatar):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = glob.glob(f"{RB}/Assets/Avatars/*/{avatar}")[0]; bpy.ops.import_scene.fbx(filepath=f"{d}/Export/{avatar}.fbx")
    return d, next(o for o in bpy.data.objects if o.type == "ARMATURE"), [o for o in bpy.data.objects if o.type == "MESH"]


def best_meshes(ms):
    """the exports may carry several levels of detail: keep the finest one, without loose weapons"""
    hi = [o for o in ms if "hipoly" in o.name.lower()] or ms; return [o for o in hi if not any(k in o.name.lower() for k in SKIP)]


def texture(d, mat, kind):
    f = glob.glob(f"{d}/Textures/{mat.replace('equpiment', 'equipment')}_{kind}.tga"); return Image.open(f[0]) if f else None


def islands(uv_ids):
    par = {}
    def find(a):
        while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in uv_ids: a = find(t[0]); [par.__setitem__(find(x), a) for x in t[1:]]
    return np.array([find(t[0]) for t in uv_ids])


def build(name, avatar, tint=True, head=False):
    d, arm, objs = load(avatar); M = np.array(arm.matrix_world); rest = {b.name.replace("Bip01 ", ""): (C @ ortho((M @ np.array(b.matrix_local))[:3, :3]), C @ (M @ np.array(b.matrix_local))[:3, 3]) for b in arm.data.bones}
    P, UV, NR, W, T, MT = [], [], [], [], [], []; mats = []; base = 0
    for o in best_meshes(objs):
        me = o.data; me.calc_loop_triangles(); mw = np.array(o.matrix_world); nv = len(me.vertices); co = np.empty(nv * 3); me.vertices.foreach_get("co", co); co = (co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]) @ C.T
        nl = len(me.loops); lv = np.empty(nl, int); me.loops.foreach_get("vertex_index", lv); uv = np.empty(nl * 2); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2); cn = np.array([c.vector[:] for c in me.corner_normals]) @ ortho(mw[:3, :3]).T @ C.T
        w = np.zeros((nv, NB)); gi = [BI[fold(g.name.replace("Bip01 ", ""))] if g.name != "Bip01" else 0 for g in o.vertex_groups]
        for i, v in enumerate(me.vertices):
            for g in v.groups: w[i, gi[g.group]] += g.weight
        slot = []
        for m in me.materials:
            n = m.name.split(".")[0]
            if n not in mats: mats.append(n)
            slot.append(mats.index(n))
        tl = np.array([t.loops[:] for t in me.loop_triangles]); tm = np.array([slot[t.material_index] for t in me.loop_triangles])
        P.append(co[lv]); UV.append(uv); NR.append(cn); W.append(w[lv]); T.append(tl + base); MT.append(tm); base += nl
    P, UV, NR, W, T, MT = (np.concatenate(x) for x in (P, UV, NR, W, T, MT)); W /= np.maximum(W.sum(1, keepdims=True), 1e-9); foot = P[:, 1].min(); drop = [i for i, m in enumerate(mats) if any(k in m.lower() for k in SKIP)]; keep = ~np.isin(MT, drop); T, MT = T[keep], MT[keep]
    kind = [m.split("_", 1)[-1] for m in mats]; used = [i for i in np.unique(MT)]; extra = [i for i in used if kind[i] not in ("body", "head")]
    # ---- atlas: head left top, body right, hair cards and equipment left bottom
    S = 2048; rect = {}; q = S // 2
    for i in used:
        if kind[i] == "head": rect[i] = (0, 0, q, S if not extra else q)
        elif kind[i] == "body": rect[i] = (q, 0, q, S)
    for k, i in enumerate(extra): n = len(extra); rect[i] = (0, q, q, q) if n == 1 else (q // 2 * (k % 2), q + q // 2 * (k // 2), q // 2, q if n == 2 else q // 2)
    col = np.zeros((S, S, 4), "u1"); col[..., 3] = 191; nrm = np.zeros((S, S, 3), "u1"); nrm[..., :2] = 128; nrm[..., 2] = 40; stats = {}
    head_i = next(i for i in used if kind[i] == "head"); hc = np.asarray(texture(d, mats[head_i], "color").convert("RGB").resize((1024, 1024), Image.LANCZOS)).astype(float) / 255
    ht = T[MT == head_i]; hj = rest["Head"][1]; cen = P[ht].mean(1); face = (cen[:, 2] > hj[2] + .07) & (np.abs(cen[:, 1] - (rest["LEye"][1][1] - .035)) < .025) & (np.abs(cen[:, 0]) > .025); sm = Image.new("L", (1024, 1024)); dr = ImageDraw.Draw(sm)
    for t in ht[face]: dr.polygon([(u * 1024, (1 - v) * 1024) for u, v in UV[t] % 1], fill=255)
    skin = np.median(hc[np.asarray(sm) > 0], 0); chroma = lambda a: np.stack([a[..., 0] / (a.sum(-1) + .02), a[..., 2] / (a.sum(-1) + .02)], -1)
    hand = [i for i, t in enumerate(T) if W[t].sum(0)[[BI[b] for b in HANDS]].sum() > 1.5 and kind[MT[i]] == "body"]; bi = next(i for i in used if kind[i] == "body"); sm = Image.new("L", (1024, 1024)); dr = ImageDraw.Draw(sm); bc = np.asarray(texture(d, mats[bi], "color").convert("RGB").resize((1024, 1024), Image.LANCZOS)).astype(float) / 255
    for i in hand: dr.polygon([(u * 1024, (1 - v) * 1024) for u, v in UV[T[i]] % 1], fill=255)
    palm = np.median(bc[np.asarray(sm) > 0], 0) if hand else skin; face_skin = skin
    for i in used:
        skin = palm if kind[i] == "body" else face_skin
        x, y, w_, h_ = rect[i]; c = texture(d, mats[i], "color"); c = c.convert("RGBA").resize((w_, h_), Image.LANCZOS); a = np.asarray(c).astype(float) / 255; rgb = a[..., :3]
        if kind[i] in ("body", "head"):
            k = 1 - np.clip((np.linalg.norm((chroma(rgb) - chroma(skin)) * [1, 1.2], axis=-1) - (.034 if kind[i] == "head" else .026)) / .02, 0, 1); lum = rgb.mean(-1); k *= np.clip((lum / skin.mean() - .18) / .2, 0, 1) * np.clip((2.1 - lum / skin.mean()) / .2, 0, 1)
            tr = T[MT == i]; uq = np.unique((UV[tr].reshape(-1, 2) * 4096).round().astype(int), axis=0, return_inverse=True)[1].reshape(-1, 3); isl = islands(uq); may = Image.new("L", (w_, h_)); sk = Image.new("L", (w_, h_)); d1, d2 = ImageDraw.Draw(may), ImageDraw.Draw(sk); belt = rest["Pelvis"][1][1] + .06; dom = W[tr].sum(1).argmax(1); bare = np.isin(dom, [BI[b] for b in BARE])
            area = np.linalg.norm(np.cross(P[tr[:, 1]] - P[tr[:, 0]], P[tr[:, 2]] - P[tr[:, 0]]), axis=1) + 1e-9
            for q_ in np.unique(isl):
                s = isl == q_; cy = (P[tr[s]].mean(1)[:, 1] * area[s]).sum() / area[s].sum(); up = (cy > belt and kind[i] == "body" and tint) or (kind[i] == "head" and head)
                for t, b_ in zip(tr[s], bare[s]):
                    poly = [(u * w_, (1 - v) * h_) for u, v in UV[t] % 1]
                    if up: d1.polygon(poly, fill=255, outline=255)
                    if b_ or kind[i] == "head": d2.polygon(poly, fill=255, outline=255)
            if kind[i] == "body":                                # sand-coloured cloth is not skin: whole patches decide
                for q_ in np.unique(isl):
                    pm = Image.new("L", (w_ // 4, h_ // 4)); pd = ImageDraw.Draw(pm); [pd.polygon([(u * w_ / 4, (1 - v) * h_ / 4) for u, v in UV[t] % 1], fill=255) for t in tr[isl == q_]]; pm = np.asarray(pm) > 0
                    if pm.any() and k[::4, ::4][pm].mean() < .30: k = k * (1 - np.asarray(Image.fromarray(pm).resize((w_, h_))))
            k = k * (np.asarray(sk) / 255); k = np.asarray(Image.fromarray((k * 255).astype("u1")).resize((w_ // 8, h_ // 8), Image.BOX).resize((w_, h_), Image.BICUBIC)) / 255.0; k = np.clip((k - .35) / .3, 0, 1); m = np.asarray(may.filter(ImageFilter.MaxFilter(13))) / 255.0 * (1 - k); al = .5 + .25 * (1 - k) + .25 * m * (k < .05)
            if (m > .5).any(): stats[kind[i]] = float(np.median((rgb[m > .5] ** 2.2) @ [.2126, .7152, .0722]))
            al = (al * 255).round()
        else: al = a[..., 3] * 255 if kind[i] == "opacity" else np.full((h_, w_), 191.0)
        col[y:y + h_, x:x + w_, :3] = (rgb * 255).round(); col[y:y + h_, x:x + w_, 3] = al
        n, sp = texture(d, mats[i], "normal"), texture(d, mats[i], "specular")
        if n: nrm[y:y + h_, x:x + w_, :2] = np.asarray(n.convert("RGB").resize((w_, h_), Image.LANCZOS))[..., :2]
        if sp: nrm[y:y + h_, x:x + w_, 2] = np.asarray(sp.convert("L").resize((w_, h_), Image.LANCZOS))
    Image.fromarray(col).save(f"{OUT}/{name}_c.png"); Image.fromarray(nrm).save(f"{OUT}/{name}_n.png")
    # ---- vertices
    U = np.zeros_like(UV); isx = np.zeros(len(P), bool); ish = np.zeros(len(P), bool)
    for i in used:
        l = np.unique(T[MT == i]); x, y, w_, h_ = rect[i]; u = np.clip(UV[l] - np.floor(UV[l].mean(0)), .001, .999); U[l] = np.column_stack([(x + u[:, 0] * w_) / S, (y + (1 - u[:, 1]) * h_) / S]); isx[l] = kind[i] == "opacity"; ish[l] = kind[i] == "head"
    top = P[ish][:, 1].max(); sway = np.where(isx, np.clip((top - .11 - P[:, 1]) / .22, 0, 1), 0); eye = W[:, BI["LeftEye"]] + W[:, BI["RightEye"]]; col4 = np.column_stack([eye, isx, sway, ish | (isx & head)])          # the fringe of a scarf takes the colour of the scarf
    def lod(target):
        """merges corners that are equal, after letting Blender collapse edges"""
        PP, NN, UU, WW, CC, II = [], [], [], [], [], []; base = 0; total = len(T)
        for i in used:
            tr = T[MT == i]; c4, uu = col4, U; ids, inv = np.unique((P[tr].reshape(-1, 3) * 2e4).round().astype(int), axis=0, return_inverse=True); inv = inv.reshape(-1, 3); first = np.zeros(len(ids), int); first[inv.ravel()] = tr.ravel(); ok = (inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 0] != inv[:, 2]); inv, tr = inv[ok], tr[ok]
            if target and len(tr) > 200:
                me = bpy.data.meshes.new("l"); me.from_pydata(P[first].tolist(), [], inv.tolist()); lay = me.uv_layers.new(name="u"); lay.data.foreach_set("uv", uu[tr].reshape(-1).astype("f4")); o = bpy.data.objects.new("l", me); bpy.context.scene.collection.objects.link(o)
                fe = np.sort(np.concatenate([inv[:, [0, 1]], inv[:, [1, 2]], inv[:, [2, 0]]]), 1); eu, ec = np.unique(fe, axis=0, return_counts=True); vg = o.vertex_groups.new(name="k"); vg.add([int(v) for v in np.unique(eu[ec == 1])], 1.0, "REPLACE")
                m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, target / total * (1.5 if kind[i] == "head" else .85)); m.use_collapse_triangulate = True
                if target > 1500: m.vertex_group = "k"; m.invert_vertex_group = True
                ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q_ = ev.to_mesh(); q_.calc_loop_triangles(); co = np.array([v.co[:] for v in q_.vertices]); lv = np.array([l.vertex_index for l in q_.loops]); lu = np.array([x.uv[:] for x in q_.uv_layers[0].data]); lt = np.array([t.loops[:] for t in q_.loop_triangles])
                near = np.array([((P[first] - c) ** 2).sum(1).argmin() for c in co]); src = first[near]; PP.append(co[lv]); UU.append(lu); NN.append(NR[src][lv]); WW.append(W[src][lv]); CC.append(c4[src][lv]); II.append(lt + base); base += len(lv); ev.to_mesh_clear(); bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
            else: l = tr.ravel(); PP.append(P[l]); UU.append(uu[l]); NN.append(NR[l]); WW.append(W[l]); CC.append(c4[l]); II.append(np.arange(len(l)).reshape(-1, 3) + base); base += len(l)
        PP, NN, UU, WW, CC, II = (np.concatenate(x) for x in (PP, NN, UU, WW, CC, II)); key = np.column_stack([(PP * 2e4).round(), (UU * 8192).round(), (NN * 40).round()]).astype(int); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        t4 = np.argsort(-WW[f], 1)[:, :4]; w4 = np.take_along_axis(WW[f], t4, 1); return PP[f] - [0, foot, 0], NN[f], UU[f], t4, w4 / w4.sum(1, keepdims=True), CC[f], inv.ravel()[II]
    lods = [lod(None), lod(2300), lod(640)]
    # ---- skeleton
    js, Rm = {}, {}; kf = json.load(open(os.path.join(OUT, "frames.json")))
    for b in ALL: r, p = rest[SRC[b]]; js[b] = p - [0, foot, 0]; Rm[b] = r @ np.array(kf[b]) if b in kf else np.eye(3)
    for s in ("L", "R"): js[("Left" if s == "L" else "Right") + "Lid"] = js[("Left" if s == "L" else "Right") + "Eye"]
    write_glb(f"{OUT}/{name}.glb", name, lods, js, Rm, dict(dye=stats)); print(name, avatar, [len(l[6]) for l in lods], "height", round(float(P[:, 1].max() - foot), 2), kind, {k: round(v, 3) for k, v in stats.items()}, flush=True)


def write_glb(path, name, lods, js, Rm, extras):
    blob = bytearray(); views, accs = [], []
    def ac(a, ct, ty, tgt=None, mm=False, norm=False):
        blob.extend(b"\0" * (-len(blob) % 4)); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, **({"target": tgt} if tgt else {}))); blob.extend(a.tobytes()); accs.append(dict(bufferView=len(views) - 1, componentType=ct, count=len(a), type=ty, **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if mm else {}), **({"normalized": True} if norm else {}))); return len(accs) - 1
    meshes, nodes, ib = [], [], []
    for b in ALL:
        m = np.eye(4); m[:3, :3] = Rm[b]; m[:3, 3] = js[b]; ib.append(np.linalg.inv(m).T.ravel()); p = PAR[b]; q = m2q(Rm[b] if p is None else Rm[p].T @ Rm[b]); t = js[b] if p is None else Rm[p].T @ (js[b] - js[p]); nodes.append(dict(name=b, rotation=[float(x) for x in q], translation=[float(x) for x in t]))
    for i, b in enumerate(ALL):
        ch = [BI[c] for c in ALL if PAR[c] == b]
        if ch: nodes[i]["children"] = ch
    for k, (p, n, u, t4, w4, c, tri) in enumerate(lods):
        meshes.append(dict(name=f"{name}_{k}", primitives=[dict(attributes=dict(POSITION=ac(p.astype("<f4"), 5126, "VEC3", 34962, True), NORMAL=ac(n.astype("<f4"), 5126, "VEC3", 34962), TEXCOORD_0=ac(u.astype("<f4"), 5126, "VEC2", 34962), JOINTS_0=ac(t4.astype("u1"), 5121, "VEC4", 34962), WEIGHTS_0=ac(w4.astype("<f4"), 5126, "VEC4", 34962), COLOR_0=ac((c * 255).round().astype("u1"), 5121, "VEC4", 34962, norm=True)), indices=ac(tri.astype("<u4").reshape(-1, 1), 5125, "SCALAR", 34963), material=0)])); nodes.append(dict(name=f"{name}_lod{k}", mesh=k, skin=0))
    n = len(ALL); nodes.append(dict(name=name, children=[0] + [n + k for k in range(len(lods))], extras=extras))
    g = dict(asset=dict(version="2.0", generator="gta-ouail people"), scene=0, scenes=[dict(nodes=[len(nodes) - 1])], nodes=nodes, meshes=meshes, skins=[dict(joints=list(range(n)), skeleton=0, inverseBindMatrices=ac(np.array(ib).astype("<f4"), 5126, "MAT4"))], materials=[dict(name="person", doubleSided=True, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.85))], accessors=accs, bufferViews=views)
    blob.extend(b"\0" * (-len(blob) % 4)); g["buffers"] = [dict(byteLength=len(blob))]; j = json.dumps(g).encode(); j += b" " * (-len(j) % 4)
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(blob)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))


if __name__ == "__main__":
    if not os.path.exists(f"{OUT}/frames.json"):                # frames of the avatar skeleton -> frames of the game, measured once
        _, arm, _ = load("Male_Adult_17"); M = np.array(arm.matrix_world); rest = {b.name.replace("Bip01 ", ""): (ortho(C @ (M @ np.array(b.matrix_local))[:3, :3]), C @ (M @ np.array(b.matrix_local))[:3, 3]) for b in arm.data.bones}; json.dump({b: m.tolist() for b, m in frames(rest, SOLDIER).items()}, open(f"{OUT}/frames.json", "w"))
    for n, (a, o) in CAST.items():
        if not ONLY or n in ONLY: build(n, a, **o)
