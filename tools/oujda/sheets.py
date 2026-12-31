"""Assembles the baked facade sheets (facade_models.py) + drawn ones -> facade_{color,data,mask}.webp  (python sheets.py <bake dir> <out dir>)

color = albedo with ambient occlusion ; data = normal x, normal y, depth ; mask = tintable wall, glass 1 / lit sign .5, coverage
"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
BAKE, OUT = sys.argv[1:3]; N = 1024; COLS = 5
SHEETS = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "side", "riad", "shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade", "railing", "clock", "seats", "signs", "vines", "net", "banner"]
AR = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"; ALPHA = {"railing", "seats"}
def fit(d, box, t, z, fill, anchor="mm"):
    while ImageFont.truetype(AR, z).getlength(t) > box[2] - box[0]: z -= 2
    d.text(((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), t, font=ImageFont.truetype(AR, z), fill=fill, anchor=anchor)
def signs():
    """8 boards of 1024 x 128, read top to bottom"""
    im = Image.new("RGB", (N, N)); d = ImageDraw.Draw(im); T = [("STADE D'HONNEUR D'OUJDA", "المركب الشرفي وجدة", (18, 96, 58), (250, 250, 244)), ("MOULOUDIA CLUB D'OUJDA", "المولودية الوجدية", (244, 246, 240), (14, 104, 58)), ("ROYAUME DU MAROC", "المملكة المغربية", (168, 24, 34), (250, 246, 236)), ("OUJDA CAPITALE DE L'ORIENTAL", "وجدة عاصمة الشرق", (22, 58, 116), (250, 250, 250)),
      ("BIENVENUE A OUJDA", "مرحبا بكم في وجدة", (226, 166, 44), (40, 30, 20)), ("TRIBUNE NORD", "المدرج الشمالي", (236, 236, 230), (30, 60, 46)), ("GUICHET", "شباك التذاكر", (28, 110, 72), (250, 250, 250)), ("MEDINA - BAB SIDI ABDELWAHAB", "باب سيدي عبد الوهاب", (52, 78, 96), (246, 236, 206))]
    for i, (fr, ar, bg, fg) in enumerate(T):
        y = i * 128; d.rectangle([0, y, N, y + 127], fill=bg); d.rectangle([6, y + 6, N - 7, y + 121], outline=fg, width=3); fit(d, (24, y, 560, y + 128), fr, 62, fg); fit(d, (600, y, 1000, y + 122), ar, 78, fg)
    m = np.zeros((N, N, 3), "u1"); m[..., 1] = 128; m[..., 2] = 255; return im, m
def banner():
    """round tifo / flags: 4 x 4 cells of coloured cloth"""
    im = Image.new("RGB", (N, N)); d = ImageDraw.Draw(im); C = [(14, 116, 62), (242, 244, 238), (176, 26, 36), (14, 116, 62)]
    for i in range(4):
        for j in range(4): d.rectangle([i * 256, j * 256, i * 256 + 255, j * 256 + 255], fill=C[(i + j) % 4])
    m = np.zeros((N, N, 3), "u1"); m[..., 2] = 255; return im, m
def vines():
    """hanging bougainvillea, thick at the top"""
    r = random.Random(4); S = 2 * N; im = Image.new("RGB", (S, S), (70, 90, 44)); al = Image.new("L", (S, S), 0); d, a = ImageDraw.Draw(im), ImageDraw.Draw(al)
    for k in range(64):
        x = r.random() * S; L = S * (.25 + .7 * r.random() ** 1.3); y = -20.0; w = 0.0
        while y < L:
            y += 11; w += r.gauss(0, 1.0); w *= .93; x += w; d.line([(x, y - 14), (x, y)], fill=(74, 62, 38), width=5); a.line([(x, y - 14), (x, y)], fill=255, width=5)
            for _ in range(5 if y < L * .7 else 3):
                q, u = r.random() * 6.28, r.random() * 52 * (1 - .5 * y / L); px, py = x + u * math.cos(q), y + u * math.sin(q); s = r.uniform(9, 20); t = r.random() * 6.28; bl = r.random() < .62; g = r.uniform(.6, 1.1); c = (212, 38, 116) if bl else (74, 116, 48); c = tuple(int(min(255, v * g)) for v in c)
                for ox in (-S, 0, S): P = [(px + ox + s * math.cos(t + e) * f, py + s * math.sin(t + e) * f) for e, f in ((0, 1), (1.2, .55), (3.14, .7), (5.1, .55))]; d.polygon(P, fill=c); a.polygon(P, fill=255)
    im, al = im.resize((N, N), Image.LANCZOS), np.asarray(al.resize((N, N), Image.LANCZOS)); m = np.zeros((N, N, 3), "u1"); m[..., 2] = al; return im, m
def net():
    im = Image.new("RGB", (N, N), (236, 238, 236)); al = Image.new("L", (N, N), 0); a = ImageDraw.Draw(al)
    for i in range(0, N, 32): a.line([(i, 0), (i, N)], fill=255, width=4); a.line([(0, i), (N, i)], fill=255, width=4)
    m = np.zeros((N, N, 3), "u1"); m[..., 2] = np.asarray(al); return im, m
def streaks(col, mask, seed):
    """rain marks running down the painted wall below sills and ledges"""
    r = np.random.default_rng(seed); depth = mask[..., 2].astype("f4") / 255 * 1.1 - .8; led = (depth > .045).astype("f4"); run = np.zeros(N, "f4"); g = np.asarray(Image.fromarray((r.random((1, N // 6)) * 255).astype("u1")).resize((N, 1), Image.BICUBIC))[0].astype("f4") / 255; out = np.zeros((N, N), "f4")
    for y in range(N): run = np.maximum(run * .985, led[y]); out[y] = run
    return col * (1 - (out * (g ** 2.2) * .26 * (mask[..., 0] / 255.0))[..., None])
R = math.ceil(len(SHEETS) / COLS); C, D, M = (np.zeros((R * N, COLS * N, 3), "u1") for _ in range(3))
for i, n in enumerate(SHEETS):
    ys, xs = i // COLS * N, i % COLS * N; at = (slice(ys, ys + N), slice(xs, xs + N))
    if n in ("signs", "vines", "net", "banner"):
        c, m = globals()[n](); C[at] = np.asarray(c); d = np.full((N, N, 3), 128, "u1"); d[..., 2] = 186; D[at] = d; M[at] = m; continue
    c, nr, m = (np.asarray(Image.open(f"{BAKE}/{n}_{k}.png").convert("RGBA" if n in ALPHA else "RGB")) for k in ("color", "normal", "mask")); mm = np.zeros((N, N, 3), "u1"); mm[..., :2] = m[..., :2]; mm[..., 2] = 255
    if n in ALPHA:
        a = c[..., 3:4].astype("f4") / 255; mm[..., 2] = c[..., 3]; bg = (c[..., :3] * (a > .9)).sum((0, 1)) / max(1, (a > .9).sum()); c = np.where(a > .02, c[..., :3], bg); nr = np.where(a > .02, nr[..., :3], (128, 128, 255))
    else: c = streaks(c.astype("f4"), m, i)
    C[at] = np.clip(c, 0, 255).astype("u1"); d = np.dstack([nr[..., 0], nr[..., 1], m[..., 2]]); D[at] = d; M[at] = mm
Image.fromarray(C).save(f"{OUT}/facade_color.webp", quality=88, method=4); Image.fromarray(D).save(f"{OUT}/facade_data.webp", quality=90, method=4); Image.fromarray(M).resize((COLS * 512, R * 512), Image.LANCZOS).save(f"{OUT}/facade_mask.webp", quality=88, method=4)
