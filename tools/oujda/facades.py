"""Paints the Oujda facade/ground texture array (procedural, PIL + numpy).

Each layer is 512x512 and tiles. Two sheets are written, layers left-to-right, top-to-bottom, 7 per row:
  facade_albedo.jpg  colour
  facade_mask.jpg    R = glass (window lights at night), G = height (bump), B = tintable wall
Upper-floor layers cover 3 bays x 3 floors, ground-floor layers 3 units x 1 storey.
usage: python facades.py <out dir>
"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT = sys.argv[1]; S = 1024; F = 512
LAYERS = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "blank", "back", "shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade", "roof",
          "asphalt", "paving", "grass", "trim", "zellige", "greentile", "rampart", "earth", "railing", "clock"]
rng = random.Random(994); nr = np.random.default_rng(994)

def noise(scale, seed=0, oct=4):
    r = np.random.default_rng(seed); out = np.zeros((S, S)); amp = 1; tot = 0
    for o in range(oct):
        n = max(2, scale * 2 ** o); g = r.random((n, n)); g = np.pad(g, 1, mode="wrap")
        im = Image.fromarray((g * 255).astype("uint8")).resize((int(S * (n + 2) / n), int(S * (n + 2) / n)), Image.BICUBIC); k = int(S / n)
        out += amp * np.asarray(im)[k:k + S, k:k + S] / 255.0; tot += amp; amp *= .55
        if n > S / 3: break
    return out / tot

class L:
    def __init__(s, wall, h=128, tint=255):
        s.c = Image.new("RGB", (S, S), wall); s.m = Image.new("RGB", (S, S), (0, h, tint)); s.dc = ImageDraw.Draw(s.c); s.dm = ImageDraw.Draw(s.m)
    def rect(s, x0, y0, x1, y1, col, h=128, glass=0, tint=0):
        b = [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]; s.dc.rectangle(b, fill=col); s.dm.rectangle(b, fill=(glass, h, tint))
    def poly(s, pts, col, h=128, glass=0, tint=0): s.dc.polygon(pts, fill=col); s.dm.polygon(pts, fill=(glass, h, tint))
    def shade(s, x0, y0, x1, y1, a):                       # soft contact shadow
        o = Image.new("L", (S, S), 0); ImageDraw.Draw(o).rectangle([x0, y0, x1, y1], fill=int(a * 255)); s.c = Image.composite(Image.new("RGB", (S, S), (20, 18, 20)), s.c, o.filter(ImageFilter.GaussianBlur(7))); s.dc = ImageDraw.Draw(s.c)
    def arch(s, cx, y0, y1, w, col, h=60, glass=0, tint=0, horse=.12):
        r = w / 2; cy = y0 + r; pts = [(cx - r * (1 - horse), y1), (cx - r * (1 - horse), cy + r * .45)]
        a0 = math.pi + math.asin(min(.9, horse * 2.6)); a1 = 2 * math.pi + (math.pi - a0) * -1 * 1
        n = 26; st = math.pi - .42 * (horse > 0); en = 2 * math.pi + .42 * (horse > 0)
        pts = [(cx + r * math.cos(st), y1)] + [(cx + r * math.cos(st + (en - st) * i / n), cy + r * math.sin(st + (en - st) * i / n)) for i in range(n + 1)] + [(cx + r * math.cos(en), y1)]
        s.poly(pts, col, h, glass, tint)
    def glassrect(s, x0, y0, x1, y1, base=(52, 66, 78), h=40, bright=0):
        s.rect(x0, y0, x1, y1, base, h, 255, 0)
        g = Image.new("L", (S, S), 0); d = ImageDraw.Draw(g); w = x1 - x0; hh = y1 - y0
        d.polygon([(x0, y0), (x0 + w * .75, y0), (x0 + w * .2, y1), (x0, y1)], fill=52)
        s.c = Image.composite(Image.new("RGB", (S, S), (168, 190, 205)), s.c, g); s.dc = ImageDraw.Draw(s.c)
        if rng.random() < .6:                              # curtains
            cw = int(w * rng.uniform(.18, .4)); c = rng.choice([(196, 186, 168), (150, 120, 104), (205, 205, 200), (120, 132, 140)]); s.dc.rectangle([x0, y0, x0 + cw, y1], fill=c); 
            if rng.random() < .6: s.dc.rectangle([x1 - cw, y0, x1, y1], fill=c)
    def done(s, dirt=.10, streak=.08, grain=.04, seed=1):
        a = np.asarray(s.c).astype(float) / 255; m = np.asarray(s.m).astype(float) / 255; t = m[..., 2:3]
        n = noise(5, seed)[..., None]; st = noise(3, seed + 9, 2); g = nr.normal(0, grain, (S, S, 1))
        st = np.asarray(Image.fromarray((st * 255).astype("uint8")).resize((S * 4, S // 4)).crop((0, 0, S, S // 4)).resize((S, S)))[..., None] / 255.0
        a = a * (1 - dirt * (n - .35) * 2 * (.35 + .65 * t)) * (1 - streak * np.clip(st - .45, 0, 1) * 3 * t) + g * (.4 + .6 * t)
        m[..., 1] = np.clip(m[..., 1] + (n[..., 0] - .5) * .05 * t[..., 0], 0, 1)
        f = lambda z: Image.fromarray((np.clip(z, 0, 1) * 255).astype("uint8")).resize((F, F), Image.LANCZOS)
        return f(a), f(m)
font = lambda n, z: ImageFont.truetype({"b": "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "r": "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"}[n], z)
B = S / 3; res = {}

def windows(l, fn):
    for r in range(3):
        for c in range(3): fn(l, c * B, r * B, r, c)
def frame(l, x0, y0, x1, y1, col, n=2, cross=True, w=7):
    l.rect(x0 - w, y0 - w, x1 + w, y1 + w, col, 150); l.glassrect(x0, y0, x1, y1)
    for i in range(1, n): x = x0 + (x1 - x0) * i / n; l.rect(x - 4, y0, x + 4, y1, col, 110)
    if cross: y = y0 + (y1 - y0) * .3; l.rect(x0, y - 3, x1, y + 3, col, 110)

def resid():
    l = L((226, 214, 194))
    def f(l, x, y, r, c):
        sh = [(64, 104, 122), (92, 62, 40), (70, 98, 74)][0 if (r + c) % 3 else 1]
        a, b, t, u = x + B * .28, x + B * .72, y + B * .22, y + B * .74
        l.shade(a - 8, u, b + 8, u + 22, .45); l.rect(a - 14, t - 16, b + 14, t - 4, (238, 230, 214), 190, 0, 160); l.rect(a - 16, u + 6, b + 16, u + 18, (232, 224, 208), 200, 0, 160)
        frame(l, a, t, b, u, (225, 222, 214))
        if (r * 3 + c) % 4 == 2:                           # rolled shutter
            l.rect(a, t, b, t + (u - t) * .55, (186, 178, 160), 70)
            for k in range(9): yy = t + (u - t) * .55 * k / 9; l.dc.line([a, yy, b, yy], fill=(150, 142, 126), width=2)
        else:
            for s0, s1 in ((a - B * .19, a - 9), (b + 9, b + B * .19)):
                l.rect(s0, t, s1, u, sh, 170)
                for k in range(14): yy = t + 6 + (u - t - 10) * k / 14; l.dc.line([s0 + 5, yy, s1 - 5, yy], fill=tuple(int(v * .7) for v in sh), width=3)
    windows(l, f)
    for r in range(3): l.rect(0, (r + 1) * B - 12, S, (r + 1) * B - 4, (236, 226, 206), 160, 0, 200)
    return l.done(seed=2)
def deco():
    l = L((236, 228, 212))
    for r in range(3):
        l.rect(0, r * B + B - 34, S, r * B + B - 22, (248, 242, 230), 210, 0, 200); l.rect(0, r * B + B - 14, S, r * B + B - 8, (214, 204, 186), 170, 0, 200)
        for c in range(4): l.rect(c * B - 15, r * B, c * B + 15, r * B + B - 34, (244, 236, 222), 175, 0, 210)
    def f(l, x, y, r, c):
        a, b, t, u = x + B * .27, x + B * .73, y + B * .13, y + B * .86
        l.rect(a - 22, t - 18, b + 22, t - 6, (250, 244, 232), 220, 0, 180); l.shade(a, t - 4, b, t + 16, .5); frame(l, a, t, b, u, (110, 84, 62) if c != 1 else (238, 234, 224), 2)
        yb = y + B * .60                                    # wrought iron
        l.dc.rectangle([a - 20, yb, b + 20, yb + 6], fill=(28, 30, 34))
        for k in range(15): xx = a - 18 + (b - a + 36) * k / 14; l.dc.line([xx, yb, xx, u + 4], fill=(30, 32, 36), width=4)
        for k in range(5): xx = a + (b - a) * (k + .5) / 5; l.dc.ellipse([xx - 13, yb + 26, xx + 13, yb + 52], outline=(30, 32, 36), width=4)
        l.dc.rectangle([a - 20, u, b + 20, u + 7], fill=(28, 30, 34))
    windows(l, f); return l.done(seed=3)
def moor():
    l = L((232, 208, 176))
    def f(l, x, y, r, c):
        cx = x + B / 2; w = B * .44; t, u = y + B * .2, y + B * .8
        l.rect(cx - w * .82, t - 26, cx + w * .82, u + 16, (240, 226, 202), 160, 0, 190)
        zell(l, cx - w * .82, t - 44, cx + w * .82, t - 26, 12); l.arch(cx, t - 8, u + 8, w * 1.24, (120, 82, 52), 185); l.arch(cx, t + 4, u, w, (54, 66, 76), 40, 255)
        for k in range(1, 4): xx = cx - w / 2 + w * k / 4; l.dc.line([xx, t + 14, xx, u], fill=(108, 72, 44), width=6)
        for k in range(1, 5): yy = t + (u - t) * k / 5; l.dc.line([cx - w * .46, yy, cx + w * .46, yy], fill=(108, 72, 44), width=5)
        l.rect(cx - w * .7, u, cx + w * .7, u + 12, (246, 234, 214), 205, 0, 170)
    windows(l, f)
    for r in range(3): zell(l, 0, (r + 1) * B - 22, S, (r + 1) * B - 2, 11)
    return l.done(seed=4)
def zell(l, x0, y0, x1, y1, q=16):
    pal = [(28, 94, 120), (238, 234, 222), (32, 112, 84), (214, 160, 52), (26, 40, 76)]
    l.rect(x0, y0, x1, y1, (236, 232, 220), 150)
    ny = max(1, round((y1 - y0) / q)); nx = max(1, round((x1 - x0) / q)); qx = (x1 - x0) / nx; qy = (y1 - y0) / ny
    for j in range(ny):
        for i in range(nx):
            cx, cy = x0 + (i + .5) * qx, y0 + (j + .5) * qy; c = pal[(i * 2 + j * 3 + (i * j) % 2) % 5]; r = q * .5
            l.dc.polygon([(cx - r, cy), (cx, cy - r), (cx + r, cy), (cx, cy + r)], fill=c); l.dc.rectangle([cx - r * .3, cy - r * .3, cx + r * .3, cy + r * .3], fill=pal[(i + j) % 5])
def modern():
    l = L((240, 234, 224))
    def f(l, x, y, r, c):
        if c == 1:
            l.rect(x + 14, y + B * .1, x + B - 14, y + B * .9, (196, 178, 156), 70, 0, 120); l.shade(x + 14, y + B * .1, x + B - 14, y + B * .25, .55)
            frame(l, x + 34, y + B * .26, x + B - 34, y + B * .88, (48, 50, 54), 3, False, 5)
            l.rect(x + 6, y + B * .62, x + B - 6, y + B * .93, (150, 176, 184), 200, 60)
            l.rect(x + 2, y + B * .60, x + B - 2, y + B * .625, (72, 74, 78), 230)
        else:
            l.rect(x + B * .14, y + B * .24, x + B * .86, y + B * .72, (168, 132, 100) if r != 1 else (120, 124, 128), 165, 0, 70); frame(l, x + B * .2, y + B * .3, x + B * .8, y + B * .68, (54, 56, 60), 2, False, 5)
            l.shade(x + B * .2, y + B * .3, x + B * .8, y + B * .34, .4)
    windows(l, f)
    for r in range(3): l.rect(0, (r + 1) * B - 16, S, (r + 1) * B - 9, (206, 198, 186), 90, 0, 200)
    return l.done(dirt=.06, streak=.05, seed=5)
def medina():
    l = L((236, 222, 198))
    for _ in range(26):
        x, y = rng.randrange(S), rng.randrange(S); w, h = rng.randrange(40, 200), rng.randrange(30, 130); c = rng.choice([(220, 202, 176), (244, 234, 214), (206, 186, 160)])
        o = Image.new("L", (S, S), 0); ImageDraw.Draw(o).ellipse([x, y, x + w, y + h], fill=130); l.c = Image.composite(Image.new("RGB", (S, S), c), l.c, o.filter(ImageFilter.GaussianBlur(9))); l.dc = ImageDraw.Draw(l.c)
    for r, c, k in ((0, 0, .30), (0, 2, .26), (1, 1, .32), (1, 2, .2), (2, 0, .22), (2, 1, .3)):
        x, y = c * B + B * rng.uniform(.3, .5), r * B + B * .28; w, h = B * k, B * k * 1.35; col = rng.choice([(42, 92, 128), (88, 58, 36), (40, 98, 84)])
        l.shade(x, y + h, x + w, y + h + 24, .4); frame(l, x, y, x + w, y + h, col, 2, True, 9)
        for q in range(6): xx = x + w * q / 5; l.dc.line([xx, y - 5, xx, y + h + 5], fill=(34, 32, 32), width=4)
    l.rect(0, 0, S, 10, (214, 196, 166), 170, 0, 230); return l.done(dirt=.2, streak=.2, grain=.05, seed=6)
def glass():
    l = L((58, 74, 86), 100, 60)
    for r in range(6):
        for c in range(6):
            x, y = c * S / 6, r * S / 6; v = rng.uniform(.8, 1.25); l.glassrect(x + 5, y + 5, x + S / 6 - 5, y + S / 6 - 5, tuple(int(q * v) for q in ((50, 74, 92) if r % 2 == 0 else (70, 92, 104))), 90)
    for i in range(7): l.rect(i * S / 6 - 4, 0, i * S / 6 + 4, S, (150, 156, 160), 200); l.rect(0, i * S / 6 - 4, S, i * S / 6 + 4, (128, 134, 138), 180)
    return l.done(dirt=.04, streak=.02, grain=.01, seed=7)
def office():
    l = L((222, 212, 196))
    for r in range(3):
        y = r * B; l.shade(0, y + B * .24, S, y + B * .34, .5); l.glassrect(0, y + B * .28, S, y + B * .74, (48, 62, 72))
        for k in range(9): x = k * S / 9; l.rect(x - 5, y + B * .28, x + 5, y + B * .74, (196, 196, 192), 130)
        for c in range(4): l.rect(c * B - 20, y, c * B + 20, y + B, (232, 222, 206), 205, 0, 220)
        l.rect(0, y + B * .74, S, y + B * .79, (236, 228, 214), 215, 0, 200)
        ax = B * (r + .55); l.rect(ax, y + B * .82, ax + 74, y + B * .97, (214, 214, 208), 230); l.dc.ellipse([ax + 8, y + B * .84, ax + 46, y + B * .955], fill=(70, 72, 74))
    return l.done(seed=8)
def blank():
    l = L((214, 200, 178))
    for _ in range(9):
        x, y = rng.randrange(S - 240), rng.randrange(S - 160); w, h = rng.randrange(60, 230), rng.randrange(40, 150)
        for j in range(int(h / 22)):
            for i in range(int(w / 44) + 1): xx = x + i * 44 + (j % 2) * 22; l.rect(xx, y + j * 22, xx + 40, y + j * 22 + 18, rng.choice([(172, 104, 72), (184, 116, 82), (158, 94, 66)]), 105, 0, 40)
    return l.done(dirt=.28, streak=.3, grain=.05, seed=10)
def back():
    l = L((220, 206, 184))
    for r, c in ((0, 0), (0, 2), (1, 0), (1, 1), (2, 1), (2, 2)):
        x, y = c * B + B * .34, r * B + B * .3; w = B * .3; h = B * .34 if (r + c) % 2 else B * .2; frame(l, x, y, x + w, y + h, (208, 206, 200), 2, False, 5); l.rect(x - 8, y + h + 5, x + w + 8, y + h + 13, (226, 214, 196), 190, 0, 200)
    l.rect(B * 1.0, 0, B * 1.0 + 16, S, (176, 168, 156), 220)
    for x, y in ((B * 1.55, B * .5), (B * .6, B * 2.4)): l.shade(x, y + 70, x + 100, y + 90, .5); l.rect(x, y, x + 96, y + 66, (222, 222, 216), 235); l.dc.ellipse([x + 8, y + 6, x + 62, y + 60], fill=(84, 86, 88)); l.dc.line([x + 90, y + 66, x + 90, y + 260], fill=(200, 196, 186), width=7)
    return l.done(dirt=.2, streak=.24, seed=11)
SHOPS = [("PHARMACIE", "صيدلية", (18, 128, 74)), ("CAFÉ EL WAHDA", "مقهى الوحدة", (96, 52, 28)), ("BOULANGERIE", "مخبزة", (190, 112, 24)), ("TÉLÉBOUTIQUE", "مخدع الهاتف", (20, 84, 164)), ("COIFFURE", "حلاقة", (150, 28, 64)),
  ("ÉPICERIE", "مواد غذائية", (188, 32, 28)), ("SNACK ORIENTAL", "وجبات سريعة", (212, 84, 18)), ("BOUCHERIE", "مجزرة", (150, 20, 22)), ("LIBRAIRIE", "مكتبة", (28, 66, 120)), ("PRESSING", "مصبنة", (22, 126, 142)),
  ("OPTIQUE", "نظارات", (34, 36, 44)), ("BIJOUTERIE", "مجوهرات", (120, 88, 20)), ("BABOUCHES & CUIR", "الصناعة التقليدية", (112, 60, 26)), ("PÂTISSERIE KARANE", "حلويات", (156, 44, 96)), ("ÉLECTRO ANGAD", "الكترونيك", (24, 48, 128))]
def shop(k):
    l = L((214, 202, 184), 128, 170)
    for c in range(3):
        fr, ar, col = SHOPS[k * 3 + c]; x = c * B; a, b = x + 26, x + B - 26
        l.rect(x, 0, x + 26, S, (220, 208, 190), 190, 0, 210); l.rect(b, 0, x + B, S, (220, 208, 190), 190, 0, 210)
        l.rect(a - 6, 120, b + 6, 330, col, 225); l.rect(a - 6, 120, b + 6, 130, tuple(min(255, v + 60) for v in col), 235); l.dm.rectangle([a, 135, b, 325], fill=(120, 225, 0))
        for t, y, z in ((ar, 186, 62), (fr, 270, 46)):
            while font("b", z).getlength(t) > b - a - 16: z -= 2
            l.dc.text(((a + b) / 2, y), t, font=font("b", z), fill=(250, 246, 232), anchor="mm")
        l.shade(a, 330, b, 372, .6)
        if (k + c) % 5 == 4:                                # rolled-down shutter
            l.rect(a, 340, b, S - 20, (152, 156, 158), 90)
            for y in range(346, S - 20, 22): l.dc.line([a, y, b, y], fill=(118, 122, 124), width=5); l.dm.line([a, y, b, y], fill=(0, 60, 0), width=5)
            l.dc.rectangle([(a + b) / 2 - 16, S - 70, (a + b) / 2 + 16, S - 56], fill=(60, 60, 62))
        else:
            l.rect(a, 340, b, S - 20, (34, 32, 32), 20, 255)
            l.dc.rectangle([a, 350, b, 372], fill=(255, 238, 196))
            for sy in (470, 590, 710):                      # goods on shelves
                l.dc.rectangle([a + 6, sy, b - 6, sy + 8], fill=(150, 122, 92)); q = a + 10
                while q < b - 30: w = rng.randrange(12, 30); h = rng.randrange(30, 92); l.dc.rectangle([q, sy - h, q + w, sy], fill=rng.choice([(206, 60, 46), (232, 178, 60), (70, 130, 176), (232, 226, 210), (86, 150, 92), (190, 120, 150), (120, 90, 64), col])); q += w + rng.randrange(2, 9)
            l.rect(a, 790, b, S - 20, tuple(int(v * .6 + 60) for v in col), 150); door = b - 118
            l.rect(door, 380, b - 8, S - 20, (30, 30, 32), 10, 200); l.dc.rectangle([door, 380, door + 8, S - 20], fill=(196, 196, 192)); l.dc.rectangle([b - 14, 380, b - 6, S - 20], fill=(196, 196, 192))
            for q in range(1, 3): xx = a + (door - a) * q / 3; l.rect(xx - 4, 372, xx + 4, 790, (196, 196, 192), 120)
    l.rect(0, S - 20, S, S, (120, 114, 106), 200); l.rect(0, 0, S, 34, (238, 228, 210), 215, 0, 220); l.rect(0, 34, S, 44, (190, 178, 160), 120, 0, 220)
    return l.done(dirt=.1, seed=20 + k)
def door(l, a, b, t, col, stud=False):
    l.rect(a - 14, t - 14, b + 14, S - 14, (206, 196, 178), 190, 0, 120); l.rect(a, t, b, S - 14, col, 70); m = (a + b) / 2; dk = tuple(int(v * .6) for v in col)
    l.dc.line([m, t, m, S - 14], fill=dk, width=6)
    for u in range(3): 
        for q in (a + 12, m + 12): y = t + 24 + u * (S - t - 60) / 3; l.dc.rectangle([q, y, q + (b - a) / 2 - 26, y + (S - t - 60) / 3 - 22], outline=dk, width=6)
def doors():
    l = L((222, 208, 186)); l.rect(0, S - 210, S, S, (176, 156, 132), 165, 0, 150)
    door(l, 70, 230, 400, (96, 58, 32)); l.glassrect(84, 420, 216, 480)
    a, b = 400, 680; l.rect(a - 12, 380, b + 12, S - 14, (200, 188, 168), 190, 0, 150); l.rect(a, 392, b, S - 14, (62, 96, 112), 80)
    for y in range(400, S - 20, 34): l.dc.line([a, y, b, y], fill=(44, 72, 86), width=5); l.dm.line([a, y, b, y], fill=(0, 50, 0), width=5)
    frame(l, 790, 420, 950, 660, (228, 224, 214), 2)
    for q in range(8): xx = 790 + 160 * q / 7; l.dc.line([xx, 412, xx, 668], fill=(30, 30, 32), width=5)
    l.dc.rectangle([720, 560, 752, 610], fill=(38, 92, 150)); l.dc.text((736, 585), "27", font=font("b", 20), fill="white", anchor="mm")
    l.rect(0, 0, S, 30, (236, 224, 202), 215, 0, 220); l.rect(0, 200, S, 214, (236, 224, 202), 180, 0, 220); return l.done(dirt=.16, streak=.14, seed=30)
def medinaG():
    l = L((232, 214, 186)); zell(l, 0, S - 250, S, S - 40, 26); l.rect(0, S - 262, S, S - 248, (190, 162, 122), 185, 0, 60)
    for cx, col in ((190, (72, 44, 26)), (700, (34, 88, 110))):
        l.arch(cx, 330, S, 300, (206, 176, 130), 190, 0, 40); l.arch(cx, 366, S, 236, col, 60)
        for y in range(560, S - 20, 62):
            for x in range(int(cx - 84), int(cx + 100), 42): l.dc.ellipse([x - 7, y - 7, x + 7, y + 7], fill=(206, 170, 90))
        l.dc.line([cx, 370, cx, S], fill=(20, 16, 14), width=5); l.dc.ellipse([cx + 14, 740, cx + 44, 776], outline=(214, 180, 100), width=7)
    frame(l, 420, 420, 510, 560, (88, 58, 36), 2, True, 8)
    for q in range(5): xx = 420 + 90 * q / 4; l.dc.line([xx, 414, xx, 566], fill=(30, 30, 32), width=5)
    for x, c in ((880, (176, 60, 40)), (950, (210, 150, 60))): l.rect(x, 520, x + 58, S - 60, c, 170); [l.dc.line([x, y, x + 58, y], fill=(240, 220, 180), width=4) for y in range(540, S - 70, 44)]
    return l.done(dirt=.18, streak=.14, seed=31)
def arcade():
    l = L((236, 224, 204))
    for c in range(3):
        cx = c * B + B / 2; l.arch(cx, 190, S, B * .84, (248, 240, 224), 215, 0, 180); l.arch(cx, 226, S, B * .70, (40, 40, 42), 10, 210)
        l.dc.rectangle([cx - B * .3, 560, cx + B * .3, 568], fill=(160, 130, 90)); 
        for q in range(-2, 3): l.dc.line([cx + q * B * .13, 300, cx + q * B * .13, S], fill=(122, 92, 60), width=6)
        l.dc.rectangle([cx - B * .3, 380, cx + B * .3, 400], fill=(255, 226, 170))
    zell(l, 0, 60, S, 120, 20); l.rect(0, 0, S, 30, (248, 240, 224), 225, 0, 200); return l.done(seed=32)
def roof():
    l = L((196, 184, 166))
    for i in range(0, S, 64): l.dc.line([i, 0, i, S], fill=(178, 164, 146), width=3); l.dc.line([0, i, S, i], fill=(178, 164, 146), width=3)
    return l.done(dirt=.18, streak=0, grain=.05, seed=33)
def ground(col, dirt, grain, seed, fn=None):
    l = L(col, 128, 255); 
    if fn: fn(l)
    return l.done(dirt=dirt, streak=0, grain=grain, seed=seed)
def f_asph(l):
    for _ in range(7):
        x, y = rng.randrange(S - 260), rng.randrange(S - 200); l.rect(x, y, x + rng.randrange(80, 250), y + rng.randrange(40, 170), rng.choice([(70, 69, 68), (88, 86, 84)]), 134, 0, 255)
    for _ in range(9):
        x, y = rng.randrange(S), rng.randrange(S); p = [(x, y)]
        for _ in range(9): p.append((p[-1][0] + rng.randrange(-60, 60), p[-1][1] + rng.randrange(-60, 60)))
        l.dc.line(p, fill=(52, 51, 50), width=3)
def f_pave(l):
    q = S // 16
    for j in range(16):
        for i in range(16):
            c = [(204, 192, 172), (186, 152, 130), (212, 204, 188), (174, 164, 148)][0 if (i + j) % 2 else (1 if (i // 2 + j // 2) % 4 == 0 else 2)]; v = rng.uniform(.92, 1.05)
            l.rect(i * q + 2, j * q + 2, i * q + q - 2, j * q + q - 2, tuple(int(k * v) for k in c), 150, 0, 255)
            for t in range(1, 4): l.dc.line([i * q + 2 + t * q / 4, j * q + 2, i * q + 2 + t * q / 4, j * q + q - 3], fill=tuple(int(k * .88) for k in c), width=2)
def f_grass(l):
    for _ in range(16000):
        x, y = rng.randrange(S), rng.randrange(S); v = rng.random(); l.dc.line([x, y, x + rng.randrange(-5, 6), y - rng.randrange(6, 18)], fill=(int(72 + 74 * v), int(96 + 52 * v), int(46 + 30 * v)), width=2)
def f_earth(l):
    for _ in range(5200):
        x, y = rng.randrange(S), rng.randrange(S); r = rng.randrange(1, 5); v = rng.uniform(.75, 1.15); l.dc.ellipse([x, y, x + r * 2, y + r], fill=tuple(int(k * v) for k in (178, 146, 108)))
    for _ in range(420):
        x, y = rng.randrange(S), rng.randrange(S)
        for _ in range(9): l.dc.line([x, y, x + rng.randrange(-13, 14), y - rng.randrange(6, 22)], fill=rng.choice([(150, 142, 82), (122, 124, 70), (176, 156, 96)]), width=2)
def zellige(): l = L((236, 232, 220)); zell(l, 0, 0, S, S, 64); return l.done(dirt=.08, streak=.04, seed=40)
def greentile():
    l = L((34, 104, 74), 60, 60)
    for i in range(16):
        x = i * 64
        for k in range(32): v = math.sin(math.pi * k / 32); l.rect(x + k * 2, 0, x + k * 2 + 1, S, (int(20 + 34 * v), int(74 + 62 * v), int(54 + 42 * v)), int(40 + 200 * v))
    for y in range(0, S, 128): l.dc.rectangle([0, y, S, y + 9], fill=(16, 58, 42))
    return l.done(dirt=.2, streak=0, seed=41)
def rampart():
    l = L((198, 150, 104))
    for y in range(0, S, 171): l.dc.rectangle([0, y, S, y + 6], fill=(170, 124, 84)); l.dm.rectangle([0, y, S, y + 6], fill=(0, 90, 255))
    for y in range(90, S, 171):
        for x in range(60, S, 205): l.rect(x, y, x + 20, y + 20, (74, 50, 34), 10)
    return l.done(dirt=.22, streak=.15, grain=.06, seed=42)
def railing():
    l = L((44, 44, 46), 20, 0); l.rect(0, 0, S, 90, (228, 222, 210), 220, 0, 255); l.rect(0, S - 90, S, S, (228, 222, 210), 220, 0, 255)
    for i in range(32): l.rect(i * 32 + 8, 90, i * 32 + 20, S - 90, (224, 218, 206), 200, 0, 255)
    return l.done(seed=43)
def clock():
    l = L((236, 220, 192)); l.dc.ellipse([90, 90, S - 90, S - 90], fill=(48, 40, 36)); l.dc.ellipse([120, 120, S - 120, S - 120], fill=(248, 244, 232)); l.dm.ellipse([120, 120, S - 120, S - 120], fill=(255, 150, 0))
    for k in range(60):
        a = k * math.pi / 30; r0 = 330 if k % 5 == 0 else 366; l.dc.line([512 + r0 * math.sin(a), 512 - r0 * math.cos(a), 512 + 382 * math.sin(a), 512 - 382 * math.cos(a)], fill=(20, 20, 20), width=16 if k % 5 == 0 else 5)
    for a, r, w in ((math.radians(305), 210, 26), (math.radians(60), 320, 16)): l.dc.line([512, 512, 512 + r * math.sin(a), 512 - r * math.cos(a)], fill=(20, 20, 20), width=w)
    return l.done(dirt=.03, streak=0, grain=.01, seed=44)
made = dict(resid=resid(), deco=deco(), moor=moor(), modern=modern(), medina=medina(), glass=glass(), office=office(), blank=blank(), back=back(), doors=doors(), medinaG=medinaG(), arcade=arcade(), roof=roof(),
  asphalt=ground((80, 79, 78), .12, .07, 50, f_asph), paving=ground((150, 140, 126), .1, .035, 51, f_pave), grass=ground((92, 108, 56), .16, .05, 52, f_grass), earth=ground((172, 140, 102), .14, .05, 53, f_earth), trim=ground((236, 234, 230), .05, .02, 54),
  zellige=zellige(), greentile=greentile(), rampart=rampart(), railing=railing(), clock=clock(), **{"shop" + "ABCDE"[k]: shop(k) for k in range(5)})
cols = 7; rows = math.ceil(len(LAYERS) / cols); A = Image.new("RGB", (cols * F, rows * F)); M = A.copy()
for i, n in enumerate(LAYERS): c, m = made[n]; A.paste(c, (i % cols * F, i // cols * F)); M.paste(m, (i % cols * F, i // cols * F))
A.save(f"{OUT}/facade_albedo.jpg", quality=86); M.save(f"{OUT}/facade_mask.jpg", quality=84, subsampling=0); print(len(LAYERS), A.size)
