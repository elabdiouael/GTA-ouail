"""Photographed skies for the dome: python sky.py <dir with <name>.jpg (tone-mapped) and <name>.hdr (1k) from Poly Haven, CC0> <public/world/env>
Writes <time>.webp (upper half, 4096 wide, horizon at the bottom) and <time>_half.webp, and prints where the sun stands and what colour the horizon has."""
import sys, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC, OUT = sys.argv[1:3]
SKIES = {"golden": ("autumn_field_puresky", (1, 1, 1)), "noon": ("kloofendal_48d_partly_cloudy_puresky", (1, 1, 1)), "sunset": ("qwantani_sunset_puresky", (1, 1, 1)), "night": ("kloppenheim_02_puresky", (.13, .17, .27))}
for tod, (n, tint) in SKIES.items():
    im = Image.open(f"{SRC}/{n}.jpg"); im.draft("RGB", (4096, 2048)); im = im.convert("RGB").resize((4096, 2048), Image.LANCZOS).crop((0, 0, 4096, 1024))
    a = np.asarray(im).astype("f4") / 255
    if tod == "night": a = np.clip(a - .22, 0, 1) * 1.28
    a = np.clip(a * tint, 0, 1); im = Image.fromarray((a * 255 + np.random.default_rng(1).random(a.shape)).clip(0, 255).astype("u1"))
    im.save(f"{OUT}/{tod}.webp", quality=93, method=5); im.resize((2048, 512), Image.LANCZOS).save(f"{OUT}/{tod}_half.webp", quality=93, method=5)
    s = np.asarray(im.resize((512, 128), Image.BOX)).astype("f4").sum(2); m = s >= np.sort(s.ravel())[-24]; y, x = np.nonzero(m)
    print(tod, "sun u", round(float(np.median(x) + .5) / 512, 3), "elevation", round(90 - (float(np.median(y)) + .5) / 128 * 90, 1), "horizon", (a[-46:-6].mean((0, 1)) * 255).round())
