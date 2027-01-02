"""Small modelling kit for interiors: coloured faces with a texture (scan layer or a cell of goods.webp), light and obstacles.
Room space: x along the facade (the door or shop bay is 0..3.2), y up, z = 0 on the facade and negative indoors."""
import math, pickle, random
import numpy as np
from contextlib import contextmanager
MATS = ["plaster", "roughcast", "stone", "sandstone", "brick", "concrete", "asphalt", "paving", "cobble", "lawn", "dirt", "gravel", "sand", "rooftile", "zellige", "gebs", "wood", "corrugated", "terrace", "tartan"]
SIZE = [2.0, 2.6, 2.2, 2.0, 1.4, 2.0, 3.0, 2.0, 1.9, 1.6, 2.1, 2.0, 2.4, 2.0, 1.0, 1.2, 1.6, 2.0, 3.5, 1.2]
GOODS, PLAIN, LAMP = 20, 21, 22; GLOSS, PAINT = 32, 64           # surface codes: scan layer, or picture sheet / bare colour / lamp; + mirror-like, + takes the colour of the house
S = lambda *c: tuple(v / 255 for v in c)
# name: (code, tint sRGB)
M = dict(wall=(PAINT, S(255, 250, 240)), ceil=(0, S(255, 255, 250)), cream=(0, S(250, 232, 200)), pink=(0, S(246, 208, 200)), mint=(0, S(206, 230, 212)), sky=(0, S(200, 216, 230)), ochre=(0, S(222, 170, 104)), dark=(0, S(74, 62, 58)), teal=(0, S(70, 110, 108)), conc=(5, S(220, 216, 210)), brick=(4, S(240, 220, 210)), stone=(3, S(240, 230, 214)), zell=(14 | GLOSS, S(255, 255, 255)), gebs=(15, S(255, 252, 244)),
  wood=(16, S(210, 160, 110)), walnut=(16, S(120, 82, 58)), pale=(16, S(255, 226, 180)), blackwood=(16, S(58, 46, 42)), bluewood=(16, S(60, 110, 160)), greenwood=(16, S(60, 120, 90)), whitewood=(16, S(255, 252, 244)),
  white=(PLAIN, S(240, 240, 236)), offwhite=(PLAIN, S(226, 218, 200)), black=(PLAIN, S(26, 25, 26)), steel=(PLAIN | GLOSS, S(176, 180, 184)), chrome=(PLAIN | GLOSS, S(214, 218, 222)), glass=(PLAIN | GLOSS, S(196, 216, 220)), mirror=(PLAIN | GLOSS, S(150, 166, 172)), brass=(PLAIN | GLOSS, S(206, 160, 76)), copper=(PLAIN | GLOSS, S(190, 104, 62)), gold=(PLAIN | GLOSS, S(246, 196, 76)), iron=(PLAIN, S(48, 48, 52)), red=(PLAIN, S(180, 28, 34)), blue=(PLAIN, S(34, 84, 156)), green=(PLAIN, S(34, 120, 76)), leather=(PLAIN, S(126, 70, 38)), blackleather=(PLAIN, S(44, 38, 38)), leaf=(PLAIN, S(64, 110, 48)), soil=(PLAIN, S(70, 50, 36)), terracotta=(PLAIN, S(186, 98, 62)), skin=(PLAIN, S(240, 220, 200)), plastic=(PLAIN, S(220, 224, 228)), lamp=(LAMP, S(255, 240, 214)), lampw=(LAMP, S(240, 248, 255)), lampg=(LAMP, S(60, 255, 140)), lampr=(LAMP, S(255, 70, 60)), daylight=(LAMP | GLOSS, S(206, 226, 246)))
def exposure(r):
    """brings every room to the same general brightness, measured over its surfaces"""
    v = []; c = 0
    for q, k in zip(r["P"], r["K"]):
        a = np.array(q); s = np.linalg.norm(sum(np.cross(a[i] - a[0], a[i + 1] - a[0]) for i in range(1, len(a) - 1))) / 2; l = float(np.mean(r["col"][c:c + len(q)])); c += len(q)
        if (k & 31) != LAMP: v.append((l, s))
    v.sort(); w = np.cumsum([s for _, s in v]); return float(min(12, .36 / max(.012, v[int(np.searchsorted(w, w[-1] * .55))][0])))
def tone(col, e, lamp):
    """film-like shoulder: bright floors keep their pattern, corners stay readable; lamps are left alone"""
    c = col * np.where(lamp, 1, e)[:, None]; l = c.mean(1, keepdims=True) + 1e-6; f = 1.28 * l * (1 + l / 5) / (1 + 1.05 * l); return np.where(lamp[:, None], c, c * f / l)
class Room:
    def __init__(s, seed, cells):
        s.P, s.UV, s.C, s.K = [], [], [], []; s.cells = cells; s.r = random.Random(seed); s.T = [(0, 0, 0, 0)]; s.lights = []; s.solid = []; s.meta = {}; s.G = []; s.gid = s.ng = 0        # faces with the same G are one rounded surface
    @contextmanager
    def at(s, x, z, yaw=0, y=0):
        """local frame: x along, z out of the wall; yaw 0 faces the street"""
        s.T.append((x, z, yaw, y)); yield; s.T.pop()
    def w(s, p):
        x, y, z = p
        for tx, tz, a, ty in reversed(s.T): x, y, z = tx + x * math.cos(a) + z * math.sin(a), y + ty, tz - x * math.sin(a) + z * math.cos(a)
        return (x, y, z)
    def quad(s, m, p, uv=None, k=1.0, cell=None, tint=None):
        """p counter-clockwise as seen from the front"""
        code, t = M[m] if m in M else (PLAIN, m) if isinstance(m, tuple) else (GOODS, (1, 1, 1))
        if not isinstance(m, tuple) and m not in M: cell = m
        q = [s.w(a) for a in p]; t = tuple(v * k for v in (tint or t))
        if cell: u0, v0, u1, v1 = s.cells[cell]; uv = uv or ([(0, 0), (1, 0), (1, 1), (0, 1)] if len(p) == 4 else [(.5 + .5 * math.cos(a), .5 + .5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, len(p) + 1)[:-1]]); uv = [(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b) for a, b in uv]; code = GOODS | (code & GLOSS if m in M else 0)
        elif uv is None:
            a = np.array(q); n = np.abs(np.cross(a[1] - a[0], a[2] - a[0])); z = SIZE[code & 31] if (code & 31) < 20 else 1; i, j = ((2, 1), (0, 2), (0, 1))[int(np.argmax(n))]
            if (code & 31) == 16 and np.ptp(a[:, i]) > np.ptp(a[:, j]): i, j = j, i                    # grain along the plank
            uv = [(b[i] / z, b[j] / z) for b in q]
        s.P.append(q); s.UV.append(uv); s.C.append(t); s.K.append(code); s.G.append(s.gid)
    def grid(s, m, o, e1, e2, n1, n2, **k):
        """big flat surface cut up so that it can hold the light; o + e1 (right) + e2 (up)"""
        o, e1, e2 = map(np.array, (o, e1, e2)); f = lambda i, j: tuple(float(v) for v in o + e1 * i / n1 + e2 * j / n2)
        for i in range(n1):
            for j in range(n2): s.quad(m, [f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1)], **k)
    def floor(s, cell, x0, x1, z0, z1, t=.4, y=.16, m=None, alt=None):
        """laid tile by tile"""
        nx, nz = round((x1 - x0) / t), round((z1 - z0) / t); dx, dz = (x1 - x0) / nx, (z1 - z0) / nz
        for i in range(nx):
            for j in range(nz): c = alt if alt and (i + j) % 2 else cell; a, b = x0 + i * dx, z1 - j * dz; g = [(a, y, b), (a + dx, y, b), (a + dx, y, b - dz), (a, y, b - dz)]; u = [(0, 0), (1, 0), (1, 1), (0, 1)]; q = s.r.randrange(4) if c.startswith("tile") else 0; s.quad("chrome", g, u[q:] + u[:q], s.r.uniform(.93, 1.03), c, (1, 1, 1))
    def box(s, m, x0, x1, y0, y1, z0, z1, pic=None, hide="", top=None, k=1.0, tint=None):
        """z1 is the front; pic: picture on the front; hide: sides left out (b back, d down, l, r, t, f)"""
        f = dict(f=[(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], b=[(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], r=[(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], l=[(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], t=[(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], d=[(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)])
        for n, p in f.items():
            if n in hide: continue
            if n == "f" and pic: s.quad(pic, p, k=k)
            else: s.quad(top if n == "t" and top else m, p, k=k, tint=tint)
    def lathe(s, m, x, z, prof, n=8, cap=True, k=1.0, wrap=None, tint=None):
        """turned shape from [(radius, y)], bottom to top; wrap: picture around the widest band"""
        A = np.linspace(0, 2 * math.pi, n + 1); last = None
        for j, ((r0, y0), (r1, y1)) in enumerate(zip(prof, prof[1:])):
            t_ = math.atan2(y1 - y0, r1 - r0)
            if last is None or abs(t_ - last) > 1.1: s.ng += 1
            last = t_; s.gid = s.ng
            for i in range(n):
                a, b = -A[i], -A[i + 1]; p = [(x + r0 * math.sin(b), y0, z + r0 * math.cos(b)), (x + r0 * math.sin(a), y0, z + r0 * math.cos(a)), (x + r1 * math.sin(a), y1, z + r1 * math.cos(a)), (x + r1 * math.sin(b), y1, z + r1 * math.cos(b))]
                if r1 < 1e-4: p = p[:3]
                if r0 < 1e-4: p = [p[0], p[2], p[3]]
                if wrap and wrap[0] == j: u0, u1 = 1 - (i + 1) / n, 1 - i / n; s.quad(wrap[1], p, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])
                else: s.quad(m, p, k=k, tint=tint)
        s.gid = 0; r, y = prof[-1]
        if cap and r > 1e-3: s.quad(cap if isinstance(cap, str) else m, [(x + r * math.sin(a), y, z + r * math.cos(a)) for a in A[:-1]], k=k, tint=None if isinstance(cap, str) else tint)
    def rod(s, m, a, b, r=.012, n=5):
        """thin bar between two points"""
        a, b = np.array(a, float), np.array(b, float); d = b - a; d /= np.linalg.norm(d); u = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(d, u); c = [(math.cos(t) * u + math.sin(t) * v) * r for t in np.linspace(0, 2 * math.pi, n + 1)]
        s.ng += 1; s.gid = s.ng
        for i in range(n): s.quad(m, [tuple(a + c[i]), tuple(a + c[i + 1]), tuple(b + c[i + 1]), tuple(b + c[i])])
        s.gid = 0
    def cush(s, m, x0, x1, y0, y1, z0, z1, b=.05, hide="d", pic=True, k=1.0, tint=None):
        """soft box with rounded edges"""
        s.ng += 1; s.gid = s.ng; X, Y, Z = (x0, x1), (y0, y1), (z0, z1); c = lambda i, j, l, ax: tuple((Q[h] + (0 if a == ax else b if h == 0 else -b)) for a, (Q, h) in enumerate(((X, i), (Y, j), (Z, l))))
        F = [("f", [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)], 2), ("b", [(1, 0, 0), (0, 0, 0), (0, 1, 0), (1, 1, 0)], 2), ("r", [(1, 0, 1), (1, 0, 0), (1, 1, 0), (1, 1, 1)], 0), ("l", [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)], 0), ("t", [(0, 1, 1), (1, 1, 1), (1, 1, 0), (0, 1, 0)], 1), ("d", [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)], 1)]
        for n, q, ax in F:
            if n not in hide: s.quad(m, [c(*i, ax) for i in q], k=k, tint=tint)
        def strip(p, out):
            a = np.array(p, float); n = np.cross(a[1] - a[0], a[2] - a[0]); e = [(0, .1), (1, .1), (1, .2), (0, .2)][:len(p)]; f = [p, e]
            if np.dot(n, out) < 0: p = p[::-1]
            s.quad(m, p, e if m not in M and not isinstance(m, tuple) else None, k=k * .97, tint=tint)
        for i in (0, 1):
            for j in (0, 1):
                si, sj = 2 * i - 1, 2 * j - 1
                strip([c(i, j, 0, 0), c(i, j, 1, 0), c(i, j, 1, 1), c(i, j, 0, 1)], (si, sj, 0)); strip([c(0, i, j, 1), c(1, i, j, 1), c(1, i, j, 2), c(0, i, j, 2)], (0, si, sj)); strip([c(i, 0, j, 0), c(i, 1, j, 0), c(i, 1, j, 2), c(i, 0, j, 2)], (si, 0, sj))
                for l in (0, 1): strip([c(i, j, l, 0), c(i, j, l, 1), c(i, j, l, 2)], (si, sj, 2 * l - 1))
        s.gid = 0
    def robe(s, m, x, z=.05, y=1.72, L=1.25, trim="brass"):
        """djellaba on a hook: hood, sleeves, a long straight body"""
        s.ng += 1; s.gid = s.ng; W = [(.05, 0), (.17, -.07), (.20, -.35), (.21, -.8), (.25, -L)]; D = (.05, .09, .08, .07, .06)
        for (w0, y0), (w1, y1), d0, d1 in zip(W, W[1:], D, D[1:]):
            for i in range(6):
                f = lambda u, w, d, yy: (x - w + 2 * w * u, y + yy, z + d * math.sin(math.pi * u) + .012 * math.sin(u * 19) * (yy < -.3)); s.quad(m, [f(i / 6, w1, d1, y1), f((i + 1) / 6, w1, d1, y1), f((i + 1) / 6, w0, d0, y0), f(i / 6, w0, d0, y0)])
        for q in (-1, 1): a = [(x + q * .15, y - .08, z + .03), (x + q * .19, y - .14, z + .02), (x + q * .27, y - .62, z + .015), (x + q * .16, y - .64, z + .05)]; s.quad(m, a[::-1] if q > 0 else a, k=.9)
        s.gid = 0; s.lathe(m, x, z + .05, [(.11, y - .06), (.10, y + .04), (.03, y + .12)], 8, False, k=.85); s.box(trim, x - .006, x + .006, y - .55, y - .1, z + .092, z + .096)
    def light(s, x, y, z, sx, sz, power, col=(1, .9, .75), down=True): s.lights.append((*s.w((x, y, z)), sx, sz, power, col, down))
    def block(s, x0, x1, z0, z1, h=1.0):
        q = [s.w(p) for p in ((x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1))]; s.solid.append((round(min(p[0] for p in q), 2), round(max(p[0] for p in q), 2), round(min(p[2] for p in q), 2), round(max(p[2] for p in q), 2), h))
    # ------------------------------------------------ furniture
    def shell(s, x0, x1, d, h, walls="wall", ceil="ceil", front=None, z0=-.06, dado=None, skirt="whitewood", n=.55):
        """walls and ceiling; front: [(x0, x1, top)] openings in the wall towards the street, None = no such wall"""
        g = lambda l: max(1, round(l / n)); D = d + z0; s.grid(walls, (x0, .16, -d), (x1 - x0, 0, 0), (0, h, 0), g(x1 - x0), g(h)); s.grid(walls, (x0, .16, z0), (0, 0, -D), (0, h, 0), g(D), g(h)); s.grid(walls, (x1, .16, -d), (0, 0, D), (0, h, 0), g(D), g(h)); s.grid(ceil, (x0, .16 + h, -d), (x1 - x0, 0, 0), (0, 0, D), g(x1 - x0), g(D))
        for a, o in (((x0, -d), 0), ((x0, z0), math.pi / 2), ((x1, -d), -math.pi / 2)):
            L = x1 - x0 if o == 0 else D
            with s.at(*a, o):
                if dado: m, hh, cap = dado; s.grid(m, (0, .16, .012), (L, 0, 0), (0, hh, 0), g(L), 2); s.box(cap, 0, L, .16 + hh, .20 + hh, 0, .03, hide="bd")
                elif skirt: s.box(skirt, 0, L, .16, .26, 0, .016, hide="bdlr")
        if front is not None:
            with s.at(x1, z0, math.pi):
                u = 0
                for a, b, t in sorted((x1 - b, x1 - a, t) for a, b, t in front): a > u and s.grid(walls, (u, .16, 0), (a - u, 0, 0), (0, h, 0), g(a - u), g(h)); s.grid(walls, (a, t, 0), (b - a, 0, 0), (0, h + .16 - t, 0), g(b - a), 1); u = b
                u < x1 - x0 and s.grid(walls, (u, .16, 0), (x1 - x0 - u, 0, 0), (0, h, 0), g(x1 - x0 - u), g(h))
        s.meta["size"] = (x0, x1, d, h)
    def rack(s, w, y0, y1, n, d=.3, m="wood", back=None, sides=True, base=True):
        """shelf unit against a wall -> [(y, free height)]"""
        H = (y1 - y0) / n; back and s.grid(back, (0, .16, .01), (w, 0, 0), (0, y1 - .16 + .06, 0), max(1, round(w / .7)), 3)
        if sides: [s.box(m, x - .012, x + .012, .16, y1 + .06, 0, d, hide="bd") for x in (.012, w - .012)]
        if base and y0 > .3: s.box(m, 0, w, .16, y0 - .03, 0, d - .01, hide="bdlr")
        for i in range(n + 1): s.box(m, 0, w, y0 + i * H - .025, y0 + i * H, 0, d, hide="blr")
        s.block(0, w, 0, d, y1); return [(y0 + i * H, H - .03) for i in range(n)]
    def packs(s, w, y, h, d, cells, lo=.09, hi=.16, x=.03, gap=.006, side="offwhite", fill=.97, rows=1, aspect=None):
        """same packets stand together"""
        while x < w - .04:
            c = s.r.choice(cells); b = s.r.uniform(lo, hi); hh = min(h * s.r.uniform(.72, .95), b * (aspect or 9)); n = s.r.randint(2, 4)
            for _ in range(n):
                if x + b > w - .02: return
                if s.r.random() < fill: j = s.r.uniform(0, .03); s.box(side, x, x + b, y, y + hh, .05, d - .03 - j, c, "bd")
                x += b + gap
            x += .012
    def bottles(s, w, y, h, d, cols, x=.06, step=.085, labels=None, r=.033, n=6):
        while x < w - .04:
            c = s.r.choice(cols); m = s.r.randint(2, 5)
            for _ in range(m):
                if x > w - .04: return
                q = min(h * .9, .3); s.lathe("glass", x, d - .07, [(r, y), (r, y + q * .6), (r * .36, y + q * .8), (r * .36, y + q)], n, k=1, wrap=(0, s.r.choice(labels)) if labels and s.r.random() < .7 else None, tint=c); x += step
    def jars(s, w, y, h, d, cols, step=.15, r=.058):
        x = step / 2 + .01
        while x < w - .05: c = s.r.choice(cols); q = min(h * .8, .2); s.lathe("glass", x, d - r - .03, [(r, y), (r, y + q * .8), (r * .8, y + q)], 6, tint=c, cap=False); s.lathe("walnut", x, d - r - .03, [(r * .86, y + q), (r * .86, y + q * 1.14)], 6); x += step
    def books(s, w, y, h, d):
        x = .02
        while x < w - .06:
            b = min(w - .03 - x, s.r.uniform(.24, .44))
            if b < .1: break
            s.r.random() < .78 and s.box("offwhite", x, x + b, y, y + h * s.r.uniform(.78, .92), .04, d - .03 - s.r.uniform(0, .05), f"spines{s.r.randrange(3)}", "bd"); x += b + .004
    def folded(s, w, y, h, d, cells, b=.3):
        x = .03
        while x + b < w: 
            q = y
            while q < y + h - .05: t = s.r.uniform(.035, .06); s.box(s.r.choice(cells), x + s.r.uniform(0, .01), x + b - .02, q, q + t - .006, .03, d - .02 - s.r.uniform(0, .025), hide="bd", k=s.r.uniform(.85, 1.08)); q += t
            x += b
    def heap(s, m, x, y, z, w, d, r=.045, layers=3, n=6, k=(.88, 1.1)):
        """pile of round things"""
        for l in range(layers):
            nx, nz = int((w - l * 2 * r) / (2 * r)), int((d - l * 2 * r) / (2 * r))
            for i in range(nx):
                for j in range(nz):
                    if l < layers - 1 and 0 < i < nx - 1 and 0 < j < nz - 1: continue
                    cx, cz, cy = x + (i - (nx - 1) / 2) * 2 * r, z + (j - (nz - 1) / 2) * 2 * r, y + r + l * r * 1.5; c = m if isinstance(m, str) else s.r.choice(m); s.lathe(c, cx, cz, [(r * .6, cy - r * .7), (r, cy), (r * .62, cy + r * .75)], n, True, s.r.uniform(*k))
    def counter(s, w, h=.95, d=.55, m="wood", top="walnut", pic=None):
        s.box(m, 0, w, .16, .16 + h - .04, 0, d, hide="d"); s.box(top, -.03, w + .03, .12 + h, .16 + h, -.02, d + .04, hide=""); s.block(0, w, 0, d, 1.1); return .16 + h
    def vitrine(s, w, d=.6, h=1.15, m="white", low=.45, shelves=1, frame="chrome"):
        """glass counter, goods inside -> [(y, h)]"""
        s.box(m, 0, w, .16, .16 + low, 0, d, hide="d"); s.box("lampw", .03, w - .03, .13 + h, .145 + h, d - .12, d - .09, hide="t"); s.box(frame, 0, w, .15 + h, .18 + h, 0, .34, hide=""); s.box(frame, 0, w, .15 + h, .18 + h, d - .05, d, hide="")
        for x in (0, w - .02): [s.box(frame, x, x + .02, .16 + low, .16 + h, z, z + .02, hide="dt") for z in (0, d - .02)]
        o = [(.16 + low + (h - low) * i / (shelves + 1), (h - low) / (shelves + 1) - .03) for i in range(shelves + 1)]
        for y, _ in o[1:]: s.box("glass", .02, w - .02, y - .008, y, .02, d - .04, hide="b")
        s.light(w / 2, .1 + h, d * .5, w * .9, .1, 4, (1, .97, .9)); s.block(0, w, 0, d, 1.2); return o
    def chair(s, x, z, yaw, m="wood", seat=None):
        with s.at(x, z, yaw):
            [s.box(m, a - .016, a + .016, .16, t, b - .016, b + .016, hide="d") for a, b, t in ((-.17, .17, .59), (.17, .17, .59), (-.17, -.17, 1.02), (.17, -.17, 1.02))]; s.cush(seat or m, -.2, .2, .58, .63, -.2, .2, .015, ""); [s.box(m, -.17, .17, y, y + .06, -.185, -.16) for y in (.76, .92)]
    def table(s, x, z, r=.33, h=.74, m="walnut", leg="iron", solid=True): s.lathe(leg, x, z, [(.2, .16), (.2, .18), (.03, .2), (.03, .16 + h - .03)], 10, False); s.lathe(m, x, z, [(r, .13 + h), (r, .16 + h)], 16); solid and s.block(x - r * .8, x + r * .8, z - r * .8, z + r * .8, .9)
    def teaset(s, x, y, z):
        s.lathe("chrome", x, z, [(.19, y), (.2, y + .015)], 14); s.lathe("chrome", x, z, [(.05, y + .015), (.075, y + .06), (.06, y + .12), (.03, y + .15), (.012, y + .18)], 9); s.rod("chrome", (x + .06, y + .07, z), (x + .13, y + .14, z), .009, 4); s.rod("chrome", (x - .06, y + .06, z), (x - .11, y + .13, z), .007, 4)
        for i in range(5): a = .7 + i * 1.1; s.lathe("glass", x + .145 * math.cos(a), z + .145 * math.sin(a), [(.018, y + .015), (.022, y + .07)], 6, tint=S(150, 110, 40) if i % 2 else None)
    def picture(s, cell, x, y, w, h, z=.02, frame="walnut"): s.box(frame, x - .03, x + w + .03, y - .03, y + h + .03, 0, z, hide="b"); s.quad(cell, [(x, y, z + .003), (x + w, y, z + .003), (x + w, y + h, z + .003), (x, y + h, z + .003)])
    def tube(s, x, y, z, L=1.2, col=(.95, .98, 1), p=26, along="x"):
        a, b = (L / 2, .05) if along == "x" else (.05, L / 2); s.box("plastic", x - a, x + a, y, y + .05, z - b, z + b, hide="t"); s.box("lampw", x - a * .96, x + a * .96, y - .03, y, z - b * .5, z + b * .5, hide="t"); s.light(x, y - .05, z, 2 * a, 2 * b, p, col)
    def pendant(s, x, y, z, top, m="brass", p=14, col=(1, .78, .5), r=.11): s.rod("iron", (x, y + .2, z), (x, top, z), .006, 3); s.lathe(m, x, z, [(r, y + .05), (r * .7, y + .15), (.02, y + .22)], 16); s.lathe("lamp", x, z, [(r * .5, y), (r * .6, y + .05)], 12); s.light(x, y - .04, z, .16, .16, p, col)
    def plant(s, x, z, h=.9, pot="terracotta", n=16):
        s.lathe(pot, x, z, [(.12, .16), (.17, .44), (.19, .46)], 10, "soil" if False else True); s.lathe("soil", x, z, [(.16, .455), (.001, .47)], 10, False)
        for i in range(n):
            a, l, t = s.r.uniform(0, 6.28), h * s.r.uniform(.5, 1), s.r.uniform(.15, .55); w = .045; p = [(x, .45, z)]; 
            for q in (.5, 1): p.append((x + math.cos(a) * l * t * q * q, .45 + l * (q - .25 * q * q * t * 2), z + math.sin(a) * l * t * q * q))
            sx, sz = -math.sin(a) * w, math.cos(a) * w; k = s.r.uniform(.7, 1.25)
            for u, v in zip(p, p[1:]): e = .25 if v is p[-1] else 1; f = .5 if u is p[0] else 1; c = [(u[0] - sx * f, u[1], u[2] - sz * f), (u[0] + sx * f, u[1], u[2] + sz * f), (v[0] + sx * e, v[1], v[2] + sz * e), (v[0] - sx * e, v[1], v[2] - sz * e)]; s.quad("leaf", c, k=k); s.quad("leaf", c[::-1], k=k * .8)
    def sdari(s, L, cloth, back=True, pillows=True, d=.72, base="walnut"):
        """Moroccan banquette along a wall"""
        s.box(base, 0, L, .16, .34, .02, d, hide="bd"); n = max(1, round(L / .95)); b = L / n
        for i in range(n): s.cush(cloth, i * b + .005, (i + 1) * b - .005, .34, .56, .02, d + .02, .05)
        if back:
            m = max(1, round(L / .62)); q = L / m
            for i in range(m): s.cush(cloth, i * q + .01, (i + 1) * q - .01, .56, .98, .01, .2, .06)
        if pillows: [s.cush(c, x - .2, x + .2, .57, .9, .2, .32, .055) for c, x in zip((cloth[:-1] + str((int(cloth[-1]) + 3) % 8),) * 9, np.arange(.34, L - .2, 1.15))]
        s.block(0, L, 0, d, .7)
    def rug(s, c, x, z, w, d, yaw=0):
        with s.at(x, z, yaw): s.grid(c, (-w / 2, .172, d / 2), (w, 0, 0), (0, 0, -d), 1, 1); s.P.pop(); s.UV.pop(); s.C.pop(); s.K.pop(); [s.quad(c, [(-w / 2 + w * i / 4, .172, d / 2 - d * j / 3), (-w / 2 + w * (i + 1) / 4, .172, d / 2 - d * j / 3), (-w / 2 + w * (i + 1) / 4, .172, d / 2 - d * (j + 1) / 3), (-w / 2 + w * i / 4, .172, d / 2 - d * (j + 1) / 3)], [(i / 4, j / 3), ((i + 1) / 4, j / 3), ((i + 1) / 4, (j + 1) / 3), (i / 4, (j + 1) / 3)]) for i in range(4) for j in range(3)]
    def arch(s, m, x0, x1, y0, top, z0, z1, h, wall="wall"):
        """wall piece x0..x1 up to h with a horseshoe opening in it"""
        import shapely
        cx, r = (x0 + x1) / 2, (x1 - x0) / 2 - .14; yc = top - r; c = [(cx + r * math.cos(a), yc + r * math.sin(a)) for a in np.linspace(-.38, math.pi + .38, 15)]; c = [(c[0][0], y0)] + c + [(c[-1][0], y0)]
        for zz, f in ((z1, 1), (z0, -1)): s.poly(wall, shapely.box(x0, y0, x1, h).difference(shapely.Polygon(c).buffer(0)), zz, f); s.poly(m, shapely.Polygon(c).buffer(.09).intersection(shapely.box(x0, y0, x1, h)).difference(shapely.Polygon(c)), zz + f * .012, f)
        for (a, b), (e, g) in zip(c, c[1:]): s.quad(m, [(a, b, z0), (a, b, z1), (e, g, z1), (e, g, z0)][::-1])
    def poly(s, m, P, z, f=1):
        """flat shape standing in the xy plane, seen from +z (f = 1) or -z"""
        import shapely
        for t in shapely.constrained_delaunay_triangles(P).geoms: c = list(shapely.geometry.polygon.orient(t, f).exterior.coords)[:3]; s.quad(m, [(x, y, z) for x, y in c])
