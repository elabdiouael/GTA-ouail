"""Scanned surfaces for Oujda -> material_color.webp + material_data.webp  (python materials.py <realistic pictures dir> <out dir>)

Every layer is a 1024 px tile. color = albedo (tintable layers are kept near white), data = normal x, normal y, roughness.
Input sheets: CC0 scans (Poly Haven, ambientCG) as packed by @zaisma/materials-realistic, see CREDITS.md.
"""
import sys, json, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, OUT = sys.argv[1], sys.argv[2]; N = 1024; SS = 2
SET = json.load(open(f"{SRC}/../material-set.json"))["materials"]
# name: (sheet, colour or None for tintable white, contrast, normal strength, roughness gain, metres per tile)
LAYERS = [
    ("plaster", "plaster", None, 1.0, 1.0, 1.0, 2.0), ("roughcast", "sandstone", None, .45, .5, 1.0, 2.6), ("stone", "stone_blocks", (203, 178, 140), 1.1, 1.0, 1.0, 2.2),
    ("sandstone", "sandstone", None, 1.0, 1.0, 1.0, 2.0), ("brick", "brick", (170, 92, 66), 1.0, 1.0, 1.0, 1.4), ("concrete", "concrete", None, 1.0, 1.0, 1.0, 2.0),
    ("asphalt", "asphalt", (100, 99, 98), .62, .9, 1.0, 3.0), ("paving", "paving", (176, 166, 152), 1.0, 1.0, 1.0, 2.0), ("cobble", "cobblestone", (158, 148, 140), .62, .85, 1.1, 1.9),
    ("lawn", "lawn", (92, 122, 52), 1.0, .8, 1.0, 1.6), ("dirt", "dirt", (176, 142, 106), 1.0, 1.0, 1.0, 2.1), ("gravel", "gravel", (168, 152, 132), 1.0, .9, 1.0, 2.0),
    ("sand", "sand", (222, 196, 152), 1.0, 1.0, 1.0, 2.4), ("rooftile", "roof_tiles", None, .5, .7, .6, 2.0), ("zellige", None, None, 1, 1, 1, 1.0), ("gebs", None, None, 1, 1, 1, 1.2),
    ("wood", "wood_planks", None, .7, 1.0, 1.0, 1.6), ("corrugated", "corrugated_metal", None, 1.0, 1.0, .8, 2.0), ("terrace", "plaster", (188, 172, 150), 1.6, 1.4, 1.0, 3.5), ("tartan", "plaster", (150, 72, 52), 1.6, 1.2, .95, 1.2)]
COLS = 5; ROWS = math.ceil(len(LAYERS) / COLS)

def normal(h, metres, k=1.0):
    """h in metres -> tangent normal (x right, y up)"""
    s = N / metres; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s / 2 * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s / 2 * k
    l = np.sqrt(gx * gx + gy * gy + 1); return -gx / l, gy / l
def blur(a, r): 
    f = np.fft.fft2(a); y = np.fft.fftfreq(N)[:, None]; x = np.fft.fftfreq(N)[None]; return np.real(np.fft.ifft2(f * np.exp(-2 * (math.pi * r) ** 2 * (x * x + y * y))))
def scan(sheet, colour, con, kn, kr):
    im = np.asarray(Image.open(f"{SRC}/{sheet}.webp").convert("RGB")).astype("f4") / 255; meta = SET.get(sheet, {}).get("picture") or dict(size_m=1.6, height_range_m=[-.008, .008])
    lum = im[:N, :N]; hei = im[:N, N:2 * N, 0]; rough = np.asarray(Image.fromarray((im[512:1024, 2048:2560, 0] * 255).astype("u1")).resize((N, N), Image.BICUBIC)).astype("f4") / 255
    mask = np.asarray(Image.fromarray((im[0:512, 2048:2560, 0] * 255).astype("u1")).resize((N, N), Image.BICUBIC)).astype("f4") / 255
    lo, hi = meta["height_range_m"]; h = lo + hei * (hi - lo); g = lum / np.maximum(lum.mean((0, 1)), .05); g = 1 + (g - 1) * con
    cav = np.clip(1 + (h - blur(h, 14)) / (h.std() + 1e-6) * .07, .72, 1.12)[..., None]; g = g * cav
    if colour is None: c = np.clip(g / np.percentile(g, 97) * .97, 0, 1)
    else: c = np.clip(g * np.array(colour) / 255, 0, 1); alt = SET.get(sheet, {}).get("accent_color")
    if colour is not None and alt and sheet in ("dirt", "lawn", "gravel", "stone_blocks", "cobblestone"):     # the scan's own second colour, muted
        a = np.array([int(alt[i:i + 2], 16) for i in (1, 3, 5)]) / 255; c = c * (1 - mask[..., None] * .35) + np.clip(g * a, 0, 1) * mask[..., None] * .35
    return c, normal(h, meta["size_m"], kn), np.clip(rough * kr, .05, 1)
def star(cx, cy, r, k=8, rot=0.0, inner=.55): return [(cx + (r if i % 2 == 0 else r * inner) * math.cos(rot + math.pi * i / k), cy + (r if i % 2 == 0 else r * inner) * math.sin(rot + math.pi * i / k)) for i in range(2 * k)]
def tiles(kind):
    S = N * SS; im = Image.new("RGB", (S, S), (236, 232, 222)); d = ImageDraw.Draw(im); hg = Image.new("L", (S, S), 200); e = ImageDraw.Draw(hg); n = 4 if kind == "zellige" else 6; q = S / n; rng = np.random.default_rng(5)
    def poly(p, c, hh=230):
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                P = [(x + ox, y + oy) for x, y in p]
                if max(x for x, y in P) < 0 or min(x for x, y in P) > S or max(y for x, y in P) < 0 or min(y for x, y in P) > S: continue
                d.polygon(P, fill=c); e.polygon(P, fill=hh); d.line(P + P[:1], fill=(206, 198, 182), width=5); e.line(P + P[:1], fill=60, width=6)
    if kind == "zellige":
        blue, green, ochre, white, black = (28, 70, 128), (24, 106, 84), (196, 138, 48), (240, 238, 230), (34, 38, 48)
        for i in range(n):
            for j in range(n):
                cx, cy = (i + .5) * q, (j + .5) * q; col = blue if (i + j) % 2 else green
                poly([(cx - q / 2, cy - q / 2), (cx + q / 2, cy - q / 2), (cx + q / 2, cy + q / 2), (cx - q / 2, cy + q / 2)], white, 215)
                for a in range(4): t = a * math.pi / 2; X, Y = cx + q / 2 * (math.cos(t) - math.sin(t)), cy + q / 2 * (math.sin(t) + math.cos(t)); poly(star(X, Y, q * .23, 4, 0, .72), ochre)
                for a in range(8): t = a * math.pi / 4 + math.pi / 8; poly([(cx + q * r * math.cos(t + s), cy + q * r * math.sin(t + s)) for r, s in ((.30, 0), (.40, .16), (.485, 0), (.40, -.16))], black if a % 2 else col)
                poly(star(cx, cy, q * .33, 8, 0, .74), col); poly(star(cx, cy, q * .215, 8, 0, .72), white); poly(star(cx, cy, q * .12, 8, 0, .7), ochre)
    else:                                                    # carved plaster lattice (sebka) with small blue pearls
        im.paste((238, 226, 206), (0, 0, S, S))
        for i in range(n):
            for j in range(n):
                for ox, oy in ((0, 0), (.5, .5)):
                    cx, cy = (i + ox) * q, (j + oy) * q; p = [(cx, cy - q * .46), (cx + q * .16, cy - q * .22), (cx + q * .40, cy), (cx + q * .16, cy + q * .22), (cx, cy + q * .46), (cx - q * .16, cy + q * .22), (cx - q * .40, cy), (cx - q * .16, cy - q * .22)]
                    poly(p, (214, 192, 160), 110); poly([(cx + (x - cx) * .62, cy + (y - cy) * .62) for x, y in p], (240, 230, 212), 220); poly(star(cx, cy, q * .10, 4, 0, .6), (52, 92, 138), 160)
    im = im.resize((N, N), Image.LANCZOS); h = np.asarray(hg.filter(ImageFilter.GaussianBlur(3)).resize((N, N), Image.LANCZOS)).astype("f4") / 255; c = np.asarray(im).astype("f4") / 255
    v = np.kron(rng.normal(0, 1, (64, 64)), np.ones((N // 64, N // 64))); c = np.clip(c * (1 + v[..., None] * .025) * (.90 + .1 * h[..., None]), 0, 1); m = 1.0 if kind == "zellige" else 1.2
    return c, normal(h * (.004 if kind == "zellige" else .012), m), np.where(h > .6, .22, .7) if kind == "zellige" else np.full((N, N), .8)
def add_cracks(c, n):
    """tar seams and patches for the asphalt"""
    rng = np.random.default_rng(12); im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im)
    for _ in range(3):
        x, y = rng.random(2) * N; a = rng.random() * 6.28
        for _ in range(70):
            a += rng.normal(0, .35); X, Y = x + 9 * math.cos(a), y + 9 * math.sin(a)
            for ox in (-N, 0, N):
                for oy in (-N, 0, N): d.line([(x + ox, y + oy), (X + ox, Y + oy)], fill=170, width=int(rng.integers(1, 4)))
            x, y = X % N, Y % N
    m = np.asarray(im.filter(ImageFilter.GaussianBlur(.8))).astype("f4")[..., None] / 255; return c * (1 - m * .22), n
col = Image.new("RGB", (COLS * N, ROWS * N)); dat = Image.new("RGB", (COLS * N, ROWS * N))
for i, (nm, sheet, colour, con, kn, kr, m) in enumerate(LAYERS):
    c, (nx, ny), r = scan(sheet, colour, con, kn, kr) if sheet else tiles(nm)
    if nm == "asphalt": c, _ = add_cracks(c, None)
    if c.ndim == 3 and c.shape[2] == 1: c = np.repeat(c, 3, 2)
    at = (i % COLS * N, i // COLS * N); col.paste(Image.fromarray((np.clip(c, 0, 1) * 255).astype("u1")), at)
    dat.paste(Image.fromarray((np.clip(np.dstack([nx * .5 + .5, ny * .5 + .5, r]), 0, 1) * 255 + .5).astype("u1")), at); print(i, nm, m, c.mean((0, 1)).round(2), float(np.abs(nx).mean().round(3)), float(r.mean().round(2)))
col.save(f"{OUT}/material_color.webp", quality=86, method=4); dat.save(f"{OUT}/material_data.webp", quality=88, method=4)
