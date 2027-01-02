"""Bark sheet from two CC0 scans: python bark.py <poly haven textures dir> <work dir> -> bark.jpg (left half palm, right half tree), bark_normal.jpg"""
import sys, numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]
for k, o in (("Diffuse", "bark"), ("nor_gl", "bark_normal")):
    im = Image.new("RGB", (1024, 1024))
    for i, n in enumerate(("palm_tree_bark", "bark_brown_02")):
        a = Image.open(f"{SRC}/{n}/{k}.jpg").convert("RGB").resize((512, 1024), Image.LANCZOS)
        if k == "Diffuse" and i: b = np.asarray(a).astype("f4"); a = Image.fromarray(np.clip((b.mean(2, keepdims=True) * .45 + b * .55) * 1.25, 0, 255).astype("u1"))
        im.paste(a, (i * 512, 0))
    im.save(f"{OUT}/{o}.jpg", quality=90)
