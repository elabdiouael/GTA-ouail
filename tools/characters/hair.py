"""Hair for the game's people: strips of strands grown from the scalp, combed by a direction field, kept outside the body.

Every strip carries `tip` (0 at the root .. 1 at a free end): the game bends hair by it when the head moves. Long styles also get
bone chains (Hair<chain>_<joint>) that hang and swing. Units: decimetres, +Y up, +Z out of the face.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from mathutils.kdtree import KDTree
unit = lambda v: v / max(1e-9, np.linalg.norm(v))

# hairline: height over the eyes (0) and under the crown (1) by angle around the head, 0 = face, 180 = nape
LINE_M = ([0, 22, 36, 46, 56, 64, 72, 80, 100, 116, 130, 150, 180], [.60, .62, .69, .60, .32, .12, -.06, -.14, .16, .02, -.36, -.62, -.70])
LINE_F = ([0, 25, 45, 58, 68, 78, 100, 116, 130, 150, 180], [.58, .57, .50, .30, .10, -.02, .14, .0, -.36, -.66, -.74])

class Head:
    def __init__(s, V, N, eye_y, top_y, zmin, zmax, neck_y, female, clothes=.10):
        s.V, s.N, s.ey, s.ty, s.nk = V, N, eye_y, top_y, neck_y; s.zc = (zmin + zmax) / 2 - .02; s.zb = zmin; s.zf = zmax; s.c = np.array([0, eye_y + (top_y - eye_y) * .25, s.zc]); s.line = LINE_F if female else LINE_M; s.cl = clothes
        s.kd = KDTree(len(V)); [s.kd.insert(v, i) for i, v in enumerate(V)]; s.kd.balance()
    def az(s, p): return np.degrees(np.arctan2(np.abs(p[..., 0]), p[..., 2] - s.zc))
    def ny(s, p): return (p[..., 1] - s.ey) / (s.ty - s.ey)
    def inside(s, p): return s.ny(p) - np.interp(s.az(p), *s.line)      # > 0 where hair grows
    def surf(s, p):
        _, i, _ = s.kd.find(p); return s.V[i], s.N[i]

def sheet(size, color, seed, curly=False):
    """strands along v (root on top). four columns: dense lock, lock, thin wisps, short clump"""
    g = np.random.default_rng(seed); S = size * 2; lum = Image.new("F", (S, S), 0); al = Image.new("L", (S, S), 0); dl, da = ImageDraw.Draw(lum), ImageDraw.Draw(al); cw = S / 4
    for col, (n, wide, lo) in enumerate(((120, 2.5, .72), (74, 2.3, .50), (22, 2.0, .45), (34, 2.4, .35))):
        order = np.argsort(g.random(n)); xs = (np.arange(n) + .5) / n
        for k in order:
            u = xs[k]; x0 = .06 + .88 * u + g.normal(0, .012); conv = g.normal(0, .035) + (.5 - x0) * (.25 if col != 2 else .1); amp = g.uniform(.004, .016) * (2.2 if curly else 1); f = g.uniform(1.2, 3.2) * (2 if curly else 1); ph = g.uniform(0, 6.3); end = min(1, g.uniform(lo, 1.06)) * (1 - .22 * abs(u - .5) * 2 * (col != 0) - .10 * abs(u - .5) * 2); base = g.uniform(.42, 1.0) * (1.25 if g.random() < .12 else 1)
            t = np.linspace(0, 1, 26); X = (x0 + conv * t ** 1.5 + amp * np.sin(ph + f * 6.28 * t)).clip(.02, .98) * cw + col * cw; Y = (g.uniform(0, .10 if col else .05) + t * end) .clip(0, 1) * S
            for i in range(25):
                w = max(1, wide * (1 - .75 * t[i] ** 2) * S / 1536); v = base * (.62 + .5 * min(1, t[i] * 3)) * (1 + .12 * t[i]); q = [(X[i], Y[i]), (X[i + 1], Y[i + 1])]; dl.line(q, fill=float(v), width=int(round(w + .3))); da.line(q, fill=255, width=int(round(w + .3)))
    L = np.asarray(lum.resize((size, size), Image.BOX)); A = np.asarray(al.resize((size, size), Image.LANCZOS)).astype(float) / 255; L = np.where(A > .02, L / np.maximum(A, .15), 0); m = L[A > .4].mean(); fill = np.where(A > .3, L, m)      # colour bleeds under the transparent texels
    rgb = np.clip(color[None, None] * (fill / m)[..., None] ** .9, 0, 1); return np.dstack([rgb, A])

class Strips:
    def __init__(s): s.P, s.N, s.U, s.T, s.F, s.K = [], [], [], [], [], []; s.n = 0; s.far = []
    def add(s, path, width, normal, col, tip, key=None, flip=False, far=True):
        """path (n,3), width (n), normal (n,3) or fn, texture column, tip weight (n)"""
        n = len(path); d = np.gradient(path, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); side = np.cross(d, normal); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9); w = np.asarray(width)[:, None] / 2
        a, b = path - side * w, path + side * w; v = 1 - np.linspace(0, 1, n) * .985 - .005; u0, u1 = col / 4 + .008, (col + 1) / 4 - .008
        if flip: u0, u1 = u1, u0
        s.P.append(np.stack([a, b], 1).reshape(-1, 3)); s.N.append(np.repeat(normal, 2, 0)); s.U.append(np.stack([np.column_stack([np.full(n, u0), v]), np.column_stack([np.full(n, u1), v])], 1).reshape(-1, 2)); s.T.append(np.repeat(tip, 2)); s.K.append(np.repeat(np.zeros(n) if key is None else key, 2))
        f = [(s.n + 2 * i, s.n + 2 * i + 2, s.n + 2 * i + 3) for i in range(n - 1)] + [(s.n + 2 * i, s.n + 2 * i + 3, s.n + 2 * i + 1) for i in range(n - 1)]; s.F += f; s.far += [far] * len(f); s.n += 2 * n

def scatter(tri, nrm, dens, count, g, gap):
    """random points on triangles, `dens` per triangle, at least `gap` apart"""
    a = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) * dens; pick = g.choice(len(tri), count * 7, p=a / a.sum()); r1, r2 = np.sqrt(g.random(len(pick))), g.random(len(pick)); P = tri[pick, 0] * (1 - r1)[:, None] + tri[pick, 1] * (r1 * (1 - r2))[:, None] + tri[pick, 2] * (r1 * r2)[:, None]; out, cells = [], {}
    for i, p in enumerate(P):
        c = tuple(np.floor(p / gap).astype(int)); near = [q for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for q in cells.get((c[0] + dx, c[1] + dy, c[2] + dz), ())]
        if all(((p - q) ** 2).sum() > gap * gap for q in near): cells.setdefault(c, []).append(p); out.append(i)
        if len(out) >= count: break
    return P[out], nrm[pick[out]]

def comb(H, p, n, L, steps, field, lift, stiff, grav, noise, lay, g, curl=0., face=False, hug=None):
    """one strand: starts along the comb direction, bends down, slides over whatever is under it"""
    tang = lambda v, m: unit(v - m * (v @ m)); d = unit(tang(field(p), n) * (1 - lift) + n * lift + g.normal(0, noise, 3)); ds = L / (steps - 1); pts, nor = [p - n * .02], [n]; ph = g.uniform(0, 6.28); q = p.copy()
    for i in range(1, steps):
        t = i / (steps - 1); sv, sn = H.surf(q); f = field(q); h = (q - sv) @ sn; k = max(0, 1 - max(0, h) / .5); want = unit(tang(f, sn) * k + f * (1 - k) * .4 + np.array([0, -grav * (1 + t), 0])); d = unit(d * stiff + want * (1 - stiff) + g.normal(0, noise * .35, 3)); q = q + d * ds
        if curl: a = ph + t * L * 9; e1 = unit(np.cross(d, [0.3, 1, .1])); e2 = np.cross(d, e1); q = q + (e1 * math.cos(a) + e2 * math.sin(a)) * curl * min(1, t * 3)
        if face and q[1] < H.ey + .52 * (H.ty - H.ey) and q[1] > H.nk - .2 and q[2] > H.zc + .28: sx = 1 if p[0] >= 0 else -1; q[0] = sx * max(abs(q[0]), .80 - .10 * max(0, H.ey - .5 - q[1])); q[2] = min(q[2], H.zc + .52)
        for _ in range(2):
            sv, sn = H.surf(q); need = lay * min(1, .35 + t) + (H.cl if sv[1] < H.nk else 0); h = (q - sv) @ sn
            if h < need: q = q + sn * (need - h)
            elif hug is not None and h > need + hug: q = q - sn * (h - need - hug)
        pts.append(q.copy()); nor.append(unit(unit(q - H.c) * .55 + sn * .45))
    return np.array(pts), np.array(nor)

def grow(H, tri, nrm, style, g):
    """returns (Strips, chains); chains = [[joint positions]] in the head's frame"""
    S = Strips(); mid = tri.mean(1); ins = H.inside(mid); ny, az = H.ny(mid), H.az(mid); chains = []
    taper = lambda w, n, a=.55: w * (1 - a * np.linspace(0, 1, n) ** 2)
    def patch(dens, count, gap, L, steps, w, field, lift, stiff, grav, noise, lay, cols=(0, 1, 1, 3), curl=0., tipk=1., face=False):
        P, Nn = scatter(tri, nrm, np.maximum(dens, 0) + 1e-9, count, g, gap)
        for p, n in zip(P, Nn):
            if H.inside(p) < -.02: continue
            l = L(p) if callable(L) else L; l *= g.uniform(.78, 1.18); path, nor = comb(H, p, n, l, steps, field, lift, stiff, grav, noise, lay * g.uniform(.3, 1.3), g, curl, face); t = np.linspace(0, 1, steps); S.add(path, taper(w * g.uniform(.75, 1.25), steps), nor, int(g.choice(cols)), t ** 2 * min(1, l / 1.0) * tipk, flip=g.random() < .5, far=g.random() < .45)
    top = np.clip((ny - .42) / .12, 0, 1) * (ins > 0); side = (ins > 0) * (1 - top); crown = lambda p: np.array([p[0] * .5, -.15, (p[2] - (H.zb + .55)) if p[2] < H.zb + .55 else 1.0])
    down = lambda p: np.array([p[0] * .1, -1, -.45 if p[2] > H.zc - .3 else -.05])
    if style in ("crop", "fade", "curls", "buzz", "sweep", "greyshort"):
        if style == "crop": patch(top, 760, .044, .48, 4, .125, lambda p: np.array([p[0] * .35 + .12, -.10, 1.0]), .46, .62, .12, .16, .10); patch(side, 1000, .034, .17, 3, .10, down, .10, .5, .2, .09, .028, (2, 3, 3), 0, .5)
        if style == "fade": patch(top, 760, .044, .36, 4, .115, lambda p: np.array([.35, -.05, .8]), .58, .66, .10, .18, .08); patch(side * np.clip((ny + .10) / .4, .02, 1), 760, .034, .12, 3, .09, down, .10, .5, .2, .09, .022, (2, 2, 3), 0, .4)
        if style == "curls": patch(top, 560, .055, .62, 7, .15, lambda p: np.array([p[0] * .8, .0, .55]), .75, .75, .20, .25, .12, (1, 1, 3), .055); patch(side, 340, .06, .22, 4, .13, down, .35, .6, .2, .2, .05, (3, 1), .02, .5)
        if style == "buzz": patch((ins > 0) * 1., 1300, .036, .11, 3, .09, down, .34, .7, .1, .15, .03, (2, 3, 3), 0, .3)
        if style == "sweep":                                      # side parting, combed over
            f = lambda p: np.array([1.0 if p[0] > -.34 else -.8, -.12, .28 if p[2] > H.zc else -.25]); patch(top, 760, .044, lambda p: .85 if p[0] > -.34 else .5, 6, .14, f, .36, .60, .16, .10, .11); patch(side, 900, .036, .26, 3, .10, down, .09, .5, .2, .08, .035, (1, 3, 2), 0, .5)
        if style == "greyshort": patch((ins > 0) * 1., 1200, .036, .20, 3, .10, down, .16, .5, .2, .12, .03, (2, 3, 3), 0, .4)
    elif style in ("long", "bob"):
        end = H.nk - 2.3 if style == "long" else H.nk + .42; steps = 13 if style == "long" else 9
        def fld(p):
            if p[1] < H.nk + .55: sx = 1 if p[0] >= 0 else -1; return np.array([(sx * .74 - p[0]) * 1.6 if abs(p[0]) > .74 else 0, -1, (.95 if p[2] > H.zc - .05 else -.6) * max(0, min(1, (H.nk + .55 - p[1]) / .5))])
            h = max(0, min(1, (p[1] - (H.ey + .3)) / .5)); sx = 1 if p[0] >= 0 else -1; inn = -.35 * sx if style == "bob" and p[1] < H.ey - .5 else 0; return np.array([sx * (.95 * h) + inn, -1 + .55 * h, -.42 * h if p[2] < H.zc + .7 else -.62])
        Lf = lambda p: (H.ty - p[1]) * .35 + abs(p[1] - end) * 1.03 + .25; patch(np.clip(ins * 6 + .3, 0, 1) * (ins > 0) * (1 + 3.0 * (ny > .72) + 2.5 * (np.abs(mid[:, 0]) < .16)), 400 if style == "long" else 420, .070, Lf, steps, .27, fld, .10, .42, .55, .035, .13, (0, 0, 1, 0, 2), 0, .30, True)
        for sx in (1, -1):                                       # the parting: locks rooted on the middle line, front to back
            for a_ in np.linspace(0, 1, 30):
                ang = math.radians(64 - 150 * a_); q0 = H.c + np.array([-sx * .025, math.sin(ang) * 1.1 if ang > 0 else 0, math.cos(ang) * 1.1]) if ang > 0 else H.c + np.array([-sx * .025, .35 + 1.0 * math.cos(ang), 1.1 * math.sin(ang)]); sv, sn = H.surf(q0); sv = np.array([-sx * .025, sv[1], sv[2]])
                if H.inside(sv) < -.03: continue
                L_ = Lf(sv); path, nor = comb(H, sv, sn, L_, steps + 2, fld, .03, .25, .55, .02, .07 * g.uniform(.6, 1.2), g, 0., True, .10); top_ = [sv + sn * .03]
                for f_ in (.22, .5, .78): m_ = path[0] + (path[1] - path[0]) * f_; sv2, sn2 = H.surf(m_); top_.append(m_ + sn2 * max(0, .055 - (m_ - sv2) @ sn2))
                path = np.array(top_ + list(path[1:])); nor = np.array([nor[0]] * 4 + list(nor[1:])); k_ = len(path); t = np.maximum(0, np.linspace(-3 / k_, 1, k_)); S.add(path, taper(.30, k_), nor, 0, t ** 2 * .30, flip=g.random() < .5)
        zb = H.zb - .10; seg = 3 if style == "long" else 2; ys = np.linspace(H.ey - .55, end, seg + 1)[:seg]; chains = [[np.array([sx * .78, y, H.zc + .05 - .06 * i]) for i, y in enumerate(ys)] for sx in (1, -1)] + [[np.array([0, y, zb - .05 * i]) for i, y in enumerate(ys)]]
    elif style in ("pony", "bun", "braid"):
        T = np.array([0, H.ey + .42, H.zb - .06]) if style == "pony" else np.array([0, H.ey + .10, H.zb - .06]) if style == "bun" else np.array([0, H.nk + .55, H.zb + .10])
        def slick(p):                                            # back over the ears first, then to the knot
            k = max(0, min(1, (p[2] - H.zc + .25) / .5)); return unit(unit(T - p) * (1 - k) + unit(np.array([p[0] * .25, .10 if p[1] < H.ey + .5 else -.05, -1.0])) * k)
        P, Nn = scatter(tri, nrm, (ins > 0) * (1. + 1.4 * (ins < .14)), 380, g, .075)
        for p, n in zip(P, Nn):
            D = np.linalg.norm(T - p); k = 8; path, nor = comb(H, p, n, D * 1.25, k, slick, .05, .30, .0, .02, .06 * g.uniform(.4, 1.3), g, hug=.05); S.add(path, taper(.24 * g.uniform(.8, 1.2), k, .45), nor, int(g.choice((0, 0, 1))), np.zeros(k), flip=g.random() < .5, far=g.random() < .5)
        if style == "pony":
            Lt = 2.7
            for i in range(70):
                a = g.uniform(0, 6.28); r = .15 * math.sqrt(g.random()); k = 10; t = np.linspace(0, 1, k); fan = 1 + 1.1 * np.sin(np.minimum(t * 1.5, 1) * 1.57); L = Lt * g.uniform(.72, 1.05); path = np.column_stack([math.cos(a) * r * fan, T[1] - T[1] * 0 + .10 * np.sin(np.minimum(t * 5, 1) * 3.14) - L * np.maximum(0, t - .08) + math.sin(a) * r * .4, T[2] - .10 - .34 * np.sin(np.minimum(t * 2.6, 1) * 1.57) + .10 * t + math.sin(a) * r * fan]); nor = np.tile(unit(np.array([math.cos(a), .1, math.sin(a) - .15])), (k, 1)); S.add(path, taper(.21 * g.uniform(.7, 1.2), k, .6), nor, int(g.choice((0, 1, 1, 2))), t ** 2 * .35, flip=g.random() < .5, far=i % 2 == 0)
            chains = [[np.array([0, T[1] - .12 - y, T[2] - .42]) for y in (0, .85, 1.7)]]
        elif style == "bun":
            c = T + np.array([0, .02, -.26]); k = 9
            for i in range(80): ax = unit(g.normal(0, 1, 3) * [.35, .35, 1]); e = unit(np.cross(ax, g.normal(0, 1, 3))); e2 = np.cross(ax, e); a = np.linspace(0, g.uniform(1.8, 3.4), k); o = ax * g.uniform(-.13, .13); path = c + np.outer(np.cos(a), e) * .30 + np.outer(np.sin(a), e2) * .30 + o; nor = path - c; nor = nor / np.linalg.norm(nor, axis=1, keepdims=True); S.add(path, np.full(k, .16), nor, int(g.choice((0, 0, 1))), np.zeros(k), flip=g.random() < .5, far=i % 2 == 0)
        else:
            Lb = 2.9; k = 34; t = np.linspace(0, 1, k); back = np.column_stack([np.zeros(k), T[1] - .1 - Lb * t, np.zeros(k)])
            for i in range(k):                                    # rest on the back
                sv, sn = H.surf(np.array([0, back[i, 1], H.zb - .2])); back[i, 2] = min(sv[2] - .24 - H.cl, H.zb + .05 if i < 5 else 9)
            back[:, 2] = np.convolve(np.pad(back[:, 2], 4, mode="edge"), np.ones(9) / 9, "valid")
            for lock in range(3):
                w = 2 * math.pi * (t * 5.2 + lock / 3); fat = .115 * (1 - .45 * t); ctr = back + np.column_stack([np.sin(w) * .13 * (1 - .4 * t), np.zeros(k), np.sin(2 * w) * .055])
                for j in range(7): a = 2 * math.pi * j / 7; off = np.column_stack([np.cos(a) * fat, np.zeros(k), np.full(k, math.sin(a)) * fat * .8]); nor = np.tile(np.array([math.cos(a), 0, math.sin(a)]), (k, 1)); S.add(ctr + off, fat * 1.35, nor, 0, t * .1, flip=j % 2 == 0, far=j % 2 == 0)
            for i in range(14): a = g.uniform(0, 6.28); path = back[-1] + np.outer(np.linspace(0, 1, 4), [math.cos(a) * .10, -.42, math.sin(a) * .07]); S.add(path, taper(.13, 4), np.tile(unit(np.array([math.cos(a), 0, math.sin(a)])), (4, 1)), 1, np.linspace(0, 1, 4) * .3)
            chains = [[back[int(k * q)] for q in (.10, .40, .70)]]
    return S, chains

def beard(H, tri, nrm, mask, length, g, S, count=420):
    P, Nn = scatter(tri, nrm, np.clip(mask * 1.6 - .6, 0, 1), count, g, .035)
    for p, n in zip(P, Nn):
        l = length * g.uniform(.7, 1.25) * (1.25 if p[1] < H.ey - .82 else .8); path, nor = comb(H, p, n, l, 3, lambda q: np.array([q[0] * .15, -1, .18]), .42, .6, .25, .14, .03, g); S.add(path, np.array([.085, .075, .03]) * g.uniform(.8, 1.3), nor, int(g.choice((3, 1, 3))), np.linspace(0, 1, 3) ** 2 * .25, flip=g.random() < .5, far=False)

def brows(H, eye, female, g, S, thick=1.):
    """a few dozen short hairs over each eye, on the brow ridge"""
    for sx in (1, -1):
        for i in range(40):
            u = (i + g.uniform(0, 1)) / 40; x = eye[0] - .20 + .52 * u; y = eye[1] + (.235 + .055 * math.sin(min(1, u * 1.45) * 1.57) - .085 * max(0, u - .62) / .38) + g.uniform(-.017, .017) * thick * (1 - .6 * u); sv, sn = H.surf(np.array([sx * x, y, eye[2] + .30])); d = unit(np.array([sx * (.35 + .9 * u), .75 - 1.0 * u, -.1])); d = unit(d - sn * (d @ sn)); q = np.array([sx * x, y, sv[2] + (sx * x - sv[0]) * -sn[0] / max(.3, sn[2]) + (y - sv[1]) * -sn[1] / max(.3, sn[2])]); l = .10 * g.uniform(.75, 1.2) * (1 - .25 * u) * (.85 if female else 1); path = np.array([q + sn * .006, q + d * l * .5 + sn * .020, q + d * l + sn * .014]); S.add(path, np.array([.034, .030, .012]) * thick * (.75 if female else 1), np.tile(sn, (3, 1)), 3, np.zeros(3), flip=g.random() < .5, far=False)
