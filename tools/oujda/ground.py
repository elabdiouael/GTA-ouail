"""Swaps ground layers for photographed ones with their true colours: python ground.py <poly haven textures dir> <public/world/oujda>   (after materials.py, before half.py; CC0 scans)"""
import sys, numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]; N = 1024
# layer: (scan, mean colour it is pulled towards, how far, contrast)
LAYERS = {9: ("leafy_grass", (96, 100, 62), .8, .9), 10: ("brown_mud_dry", (150, 122, 92), .8, .9)}
col = Image.open(f"{OUT}/material_color.webp").convert("RGB"); dat = Image.open(f"{OUT}/material_data.webp").convert("RGB")
for i, (n, mean, k, con) in LAYERS.items():
    rd = lambda f, m="RGB": np.asarray(Image.open(f"{SRC}/{n}/{f}.jpg").convert(m).resize((N, N), Image.LANCZOS)).astype("f4")
    c = rd("Diffuse"); m = c.mean((0, 1)); c = (c - m) * con + m; c = c * (1 - k + k * np.array(mean) / m); ao = rd("AO", "L")[..., None] / 255; c *= .55 + .45 * ao / ao.mean(); nor = rd("nor_gl"); r = rd("Rough", "L"); at = (i % 5 * N, i // 5 * N)
    col.paste(Image.fromarray(np.clip(c, 0, 255).astype("u1")), at); dat.paste(Image.fromarray(np.dstack([nor[..., 0], nor[..., 1], r]).clip(0, 255).astype("u1")), at); print(i, n, c.mean((0, 1)).round())
col.save(f"{OUT}/material_color.webp", quality=86, method=4); dat.save(f"{OUT}/material_data.webp", quality=88, method=4)
