"""Draws the picture sheet for everything that is sold or stands indoors: packets, labels, books, cloth, rugs, tiles, screens, pictures
-> goods.webp, goods.pkl {name: (u0, v0, u1, v1)}   (python goods.py <work dir>)   All brands are made up."""
import sys, math, pickle, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
WORK = sys.argv[1]; N, HT = 2048, 1152; rng = random.Random(7); nr = np.random.default_rng(7)
SHEET = Image.new("RGB", (N, HT), (128, 120, 110)); CELLS = {}; shelf = [0, 0, 0]
FB, FS = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
font = lambda z, f=FB: ImageFont.truetype(f, z)
def put(name, im):
    w, h = im.size
    if shelf[0] + w > N: shelf[0] = 0; shelf[1] += shelf[2]; shelf[2] = 0
    assert shelf[1] + h <= HT, name
    SHEET.paste(im, (shelf[0], shelf[1])); i = 1.5; CELLS[name] = ((shelf[0] + i) / N, 1 - (shelf[1] + h - i) / HT, (shelf[0] + w - i) / N, 1 - (shelf[1] + i) / HT); shelf[0] += w; shelf[2] = max(shelf[2], h)
def grain(im, k=8, soft=0):
    a = np.asarray(im).astype("f4"); n = nr.normal(0, 1, a.shape[:2])
    if soft: n = np.asarray(Image.fromarray((n * 40 + 128).clip(0, 255).astype("u1")).filter(ImageFilter.GaussianBlur(soft))).astype("f4"); n = (n - n.mean()) / (n.std() + 1e-3)
    return Image.fromarray((a + n[..., None] * k).clip(0, 255).astype("u1"))
def fit(d, t, cx, cy, w, z, fill, f=FB):
    while font(z, f).getlength(t) > w and z > 6: z -= 1
    d.text((cx, cy), t, font=font(z, f), fill=fill, anchor="mm")
K = lambda c, k: tuple(int(max(0, min(255, v * k))) for v in c)
# ---- big things first: rugs, screens, pictures
def rug(w, h, base, cols, style):
    im = Image.new("RGB", (w, h), base); d = ImageDraw.Draw(im); m = 18
    for i, c in enumerate([cols[0], base, cols[1], cols[2], base]): d.rectangle([i * m // 2, i * m // 2, w - 1 - i * m // 2, h - 1 - i * m // 2], fill=c)
    o = 5 * m // 2; d.rectangle([o, o, w - o, h - o], fill=base)
    if style == 0:                                           # central medallion, pile rug
        for r, c in ((1.0, cols[0]), (.84, cols[1]), (.66, base), (.5, cols[2]), (.3, cols[0]), (.14, cols[1])): d.polygon([(w / 2 + math.cos(t) * r * (w / 2 - o - 8) * (1 - .12 * (j % 2)), h / 2 + math.sin(t) * r * (h / 2 - o - 6) * (1 - .12 * (j % 2))) for j, t in enumerate(np.linspace(0, 2 * math.pi, 33)[:-1])], fill=c)
        for x in range(o + 14, w - o, 30):
            for y in (o + 12, h - o - 12): d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=cols[(x // 30) % 3])
    elif style == 1:                                         # Beni Ourain: loose dark diamonds on wool
        for i in range(-2, 9):
            for s in (-1, 1): p = [(x, (i * 74 + s * x * .58 + 8 * math.sin(x * .05 + i)) % (h * 3) - h) for x in range(0, w, 8)]; d.line(p, fill=cols[0], width=5)
    else:                                                    # kilim bands
        y = o; j = 0
        while y < h - o:
            b = [14, 30, 10, 38][j % 4]; c = cols[j % 3]; d.rectangle([o, y, w - o, min(h - o, y + b)], fill=c)
            if b > 20: [d.polygon([(x, y + b / 2), (x + 13, y + 3), (x + 26, y + b / 2), (x + 13, y + b - 3)], fill=cols[(j + 1) % 3]) or d.polygon([(x + 6, y + b / 2), (x + 13, y + 9), (x + 20, y + b / 2), (x + 13, y + b - 9)], fill=base) for x in range(o, w - o - 26, 30)]
            y += b + 4; j += 1
    a = np.asarray(im).astype("f4"); a *= (.9 + .1 * np.sin(np.arange(h) * 2.1))[:, None, None]; return grain(Image.fromarray(a.clip(0, 255).astype("u1")), 11)
put("rug0", rug(512, 320, (150, 24, 32), [(28, 34, 70), (214, 176, 104), (232, 220, 190)], 0)); put("rug1", rug(512, 320, (226, 216, 194), [(52, 42, 38), (150, 120, 92), (226, 216, 194)], 1)); put("rug2", rug(512, 320, (226, 202, 160), [(178, 62, 34), (32, 82, 94), (222, 156, 50)], 2)); put("rug3", rug(512, 320, (32, 58, 98), [(198, 150, 76), (140, 32, 40), (226, 216, 190)], 0))
def tv():
    im = Image.new("RGB", (320, 192)); a = np.zeros((192, 320, 3), "f4"); y, x = np.mgrid[:192, :320]; a[...] = np.stack([20 + y * .1, 50 + y * .25, 110 + y * .4], -1); im = Image.fromarray(a.clip(0, 255).astype("u1")); d = ImageDraw.Draw(im)
    d.ellipse([128, 42, 176, 100], fill=(196, 148, 116)); d.polygon([(96, 192), (110, 118), (152, 98), (196, 118), (210, 192)], fill=(36, 38, 56)); d.polygon([(140, 104), (152, 150), (164, 104)], fill=(240, 240, 240)); d.ellipse([124, 34, 180, 66], fill=(34, 26, 22)); d.rectangle([0, 156, 320, 180], fill=(186, 24, 30)); d.text((10, 168), "INFO  OUJDA", font=font(15), fill="white", anchor="lm"); d.rectangle([0, 180, 320, 192], fill=(236, 236, 236)); d.rectangle([230, 20, 304, 92], fill=(206, 176, 120)); d.polygon([(230, 92), (256, 50), (280, 76), (304, 44), (304, 92)], fill=(120, 96, 66)); return im
put("tv", tv())
def scene(k):
    w, h = 256, 176; y, x = np.mgrid[:h, :w].astype("f4"); t = y / h; top, low = [((70, 120, 190), (236, 206, 160)), ((196, 92, 60), (250, 206, 120)), ((120, 176, 214), (220, 232, 232))][k]; a = np.stack([top[i] + (low[i] - top[i]) * t * 1.5 for i in range(3)], -1)
    for r, c in ((.45, (150, 110, 84)), (.62, (176, 124, 72)), (.8, (196, 148, 88))):
        rid = r + .07 * np.sin(x * .031 * (1 + r) + k * 2) + .03 * np.sin(x * .11 + r * 9); m = t > rid; a[m] = np.array(c if k != 2 else (c[0] * .5, c[1] * .95, c[2] * .7)) * (1.1 - .4 * (t[m] - rid[m]))[:, None]
    im = Image.fromarray(a.clip(0, 255).astype("u1")); d = ImageDraw.Draw(im)
    for i in range(7): px = 20 + i * 34 + rng.randint(-8, 8); py = 140 + rng.randint(-14, 20); d.rectangle([px - 1, py - 34, px + 1, py], fill=(70, 50, 34)); [d.line([(px, py - 34), (px + math.cos(q) * 13, py - 34 - math.sin(q) * 7 + 4)], fill=(40, 76, 40), width=2) for q in np.linspace(-.3, 3.5, 8)]
    d.rectangle([150, 104, 196, 142], fill=(206, 150, 100)); d.rectangle([160, 84, 172, 142], fill=(216, 164, 112)); d.rectangle([163, 112, 169, 142], fill=(80, 50, 36)); return grain(im.filter(ImageFilter.GaussianBlur(.8)), 6)
for k in range(3): put(f"art{k}", scene(k))
def menu(title, items, c):
    im = Image.new("RGB", (256, 176), c); d = ImageDraw.Draw(im); d.rectangle([5, 5, 250, 170], outline=(244, 214, 130), width=2); fit(d, title, 128, 22, 220, 24, (255, 232, 160), FS)
    for i, (n, p) in enumerate(items): y = 50 + i * 20; d.text((18, y), n, font=font(13), fill=(246, 240, 226), anchor="lm"); d.text((238, y), p, font=font(13), fill=(255, 214, 110), anchor="rm")
    return im
put("menu0", menu("Café Ziri", [("Café noir", "8 DH"), ("Nous-nous", "10 DH"), ("Atay b na3na3", "8 DH"), ("Jus d'orange", "12 DH"), ("Msemen", "4 DH"), ("Harcha", "4 DH")], (44, 30, 24)))
put("menu1", menu("Snack Angad", [("Tacos poulet", "28 DH"), ("Sandwich kefta", "22 DH"), ("Panini", "20 DH"), ("Frites", "10 DH"), ("Karane", "6 DH"), ("Boisson", "6 DH")], (150, 32, 24)))
def faces():
    im = Image.new("RGB", (256, 176), (236, 232, 224)); d = ImageDraw.Draw(im)
    for i in range(6): x, y = 14 + (i % 3) * 80, 8 + (i // 3) * 84; s = [(206, 160, 126), (176, 128, 92), (226, 184, 150)][i % 3]; d.rectangle([x, y, x + 68, y + 74], fill=[(170, 190, 204), (206, 196, 176), (186, 200, 180)][(i * 2) % 3]); d.ellipse([x + 20, y + 16, x + 48, y + 54], fill=s); d.rectangle([x + 28, y + 48, x + 40, y + 60], fill=s); d.ellipse([x + 8, y + 56, x + 60, y + 96], fill=(40, 42, 54)); h = [14, 8, 20, 10, 6, 16][i]; d.pieslice([x + 18, y + 14 - h // 3, x + 50, y + 44], 180, 360, fill=(30, 22, 18)); d.rectangle([x + 18, y + 26, x + 21, y + 30 + h], fill=(30, 22, 18)); d.rectangle([x + 47, y + 26, x + 50, y + 30 + h], fill=(30, 22, 18)); d.rectangle([x, y + 74, x + 68, y + 92 - 8], fill=(236, 232, 224))
    return im
put("cuts", faces())
# ---- cloth and tiles
def weave(c, k=.1): a = np.ones((128, 128, 3), "f4") * c; y, x = np.mgrid[:128, :128]; a *= 1 + k * (np.sin(x * 2.1) * .5 + np.sin(y * 2.1) * .5)[..., None]; return Image.fromarray(a.clip(0, 255).astype("u1"))
def cloth(i):
    b, c1, c2 = [((140, 22, 44), (222, 178, 92), (90, 12, 30)), ((20, 78, 96), (222, 200, 140), (12, 50, 66)), ((196, 142, 40), (122, 48, 20), (236, 206, 130)), ((60, 30, 78), (214, 172, 196), (36, 16, 50)), ((222, 212, 190), (150, 110, 70), (196, 176, 140)), ((30, 92, 62), (226, 196, 110), (16, 56, 40)), ((26, 42, 92), (210, 190, 150), (150, 30, 44)), ((214, 96, 60), (250, 224, 180), (150, 50, 30))][i]
    im = weave(b); d = ImageDraw.Draw(im); s = [32, 32, 16, 64, 32, 64, 16, 32][i]
    for x in range(0, 128, s):
        for y in range(0, 128, s):
            cx, cy = x + s / 2 + (s / 2 if (y // s) % 2 and i != 2 else 0), y + s / 2
            if i in (0, 5): [d.polygon([(cx % 128 + math.cos(t) * s * r, cy + math.sin(t) * s * r) for t in np.linspace(0, 6.28, 9)[:-1]], fill=c) for r, c in ((.42, c1), (.3, b), (.18, c1))]
            elif i in (1, 7): [d.pieslice([cx % 128 - s * .4, cy - s * .4, cx % 128 + s * .4, cy + s * .4], a, a + 40, fill=c1) for a in range(0, 360, 90)]
            elif i in (2, 6): (x // s) % 2 and d.rectangle([x, y, x + s / 3, y + s], fill=c1); (x // s) % 4 == 0 and d.rectangle([x + s / 2, y, x + s * .7, y + s], fill=c2)
            elif i == 3: d.ellipse([cx - 22, cy - 26, cx + 22, cy + 26], outline=c1, width=3); d.ellipse([cx - 10, cy - 12, cx + 10, cy + 12], fill=c1); d.ellipse([cx - 5, cy - 6, cx + 5, cy + 6], fill=c2)
            else: d.polygon([(cx % 128, cy - s * .45), (cx % 128 + s * .45, cy), (cx % 128, cy + s * .45), (cx % 128 - s * .45, cy)], outline=c1, width=2)
    return grain(im, 6)
for i in range(8): put(f"cloth{i}", cloth(i))
def ctile(i):
    """patterned cement tile, seamless"""
    a, b, c = [((232, 226, 210), (40, 62, 92), (170, 120, 70)), ((214, 206, 188), (58, 92, 80), (190, 90, 60)), ((236, 232, 222), (60, 60, 64), (160, 160, 158))][i]; im = Image.new("RGB", (128, 128), a); d = ImageDraw.Draw(im)
    for x in (0, 128):
        for y in (0, 128): [d.ellipse([x - r, y - r, x + r, y + r], fill=q) for r, q in ((54, b), (44, a), (34, c), (22, a), (12, b))]
    [d.polygon([(64 + math.cos(t) * (40 if j % 2 else 17), 64 + math.sin(t) * (40 if j % 2 else 17)) for j, t in enumerate(np.linspace(0, 2 * math.pi, 17)[:-1])], fill=q) for q in (b,)]; d.ellipse([54, 54, 74, 74], fill=c); d.rectangle([0, 0, 127, 127], outline=K(a, .72)); return grain(im, 7, 1)
for i in range(3): put(f"ctile{i}", ctile(i))
def marble(c, v, k): a = np.zeros((128, 128)); y, x = np.mgrid[:128, :128] / 128; w = x + .5 * np.sin(y * 5 + k) + .2 * np.sin(x * 11 + y * 7); a = np.exp(-np.abs(np.sin(w * 7 + k)) * 9) + .5 * np.exp(-np.abs(np.sin(w * 13 + k * 2)) * 16); im = Image.fromarray((np.array(c) + (np.array(v) - np.array(c)) * np.clip(a, 0, 1)[..., None]).clip(0, 255).astype("u1")); ImageDraw.Draw(im).rectangle([0, 0, 127, 127], outline=K(c, .74)); return grain(im, 3)
put("tile_beige", marble((214, 200, 176), (190, 170, 140), 1)); put("tile_white", marble((230, 230, 226), (190, 192, 196), 2)); put("tile_black", marble((38, 38, 42), (110, 108, 104), 3)); put("tile_grey", marble((150, 150, 148), (120, 122, 124), 4))
def gloss(c): im = Image.new("RGB", (64, 64), c); d = ImageDraw.Draw(im); d.rectangle([0, 0, 63, 63], outline=(206, 204, 198), width=2); d.line([(4, 4), (59, 4)], fill=K(c, 1.18), width=2); d.line([(4, 59), (59, 59)], fill=K(c, .8), width=2); return grain(im, 3)
for n, c in (("white", (236, 236, 230)), ("green", (36, 110, 84)), ("blue", (38, 78, 140)), ("cream", (226, 206, 164))): put(f"glaze_{n}", gloss(c))
# ---- packets
PK = [("ATAY", "Thé vert", (18, 96, 56), (240, 206, 90)), ("SUKKAR", "Sucre", (30, 70, 160), (250, 250, 250)), ("ANGAD", "Couscous", (226, 160, 40), (120, 40, 20)), ("ZIRI", "Café moulu", (70, 36, 24), (226, 180, 96)), ("7LIB", "Lait 1 L", (236, 240, 246), (30, 90, 180)), ("BISKWI", "Biscuits", (210, 40, 44), (255, 220, 80)), ("NDIF", "Lessive", (24, 120, 190), (255, 255, 255)), ("SABOUN", "Savon", (80, 150, 70), (250, 244, 220)), ("ROUZ", "Riz long", (240, 236, 220), (190, 40, 40)), ("PASTA", "Pâtes", (28, 60, 130), (250, 206, 70)),
  ("CHIPSO", "Chips", (240, 190, 30), (190, 30, 30)), ("CHOKO", "Chocolat", (94, 44, 30), (236, 196, 120)), ("FARINA", "Farine", (232, 214, 176), (150, 70, 30)), ("JUS", "Orange", (246, 140, 30), (255, 255, 255)), ("DENTA", "Dentifrice", (240, 244, 248), (20, 130, 170)), ("PAPIA", "Mouchoirs", (196, 220, 240), (60, 60, 140))]
def packet(n, s, b, c, i):
    im = Image.new("RGB", (96, 128), b); d = ImageDraw.Draw(im); st = i % 4
    if st == 0: d.polygon([(0, 84), (96, 60), (96, 128), (0, 128)], fill=K(c, .92)); d.ellipse([28, 70, 68, 110], fill=K(b, 1.3)); d.ellipse([36, 78, 60, 102], fill=K(c, .8))
    elif st == 1: d.rectangle([0, 50, 96, 82], fill=c); d.ellipse([20, 84, 76, 124], fill=K(c, .9)); d.ellipse([30, 90, 66, 118], fill=K(b, .8))
    elif st == 2: [d.pieslice([-20, 50, 116, 180], a, a + 12, fill=K(c, .9)) for a in range(180, 360, 24)]; d.ellipse([30, 86, 66, 122], fill=K(b, .7))
    else: d.rectangle([8, 54, 88, 120], fill=K(c, .96)); [d.ellipse([14 + 18 * (q % 4), 62 + 18 * (q // 4), 28 + 18 * (q % 4), 76 + 18 * (q // 4)], fill=K(b, .9 + .06 * (q % 3))) for q in range(12)]
    fit(d, n, 48, 26, 84, 26, c if st != 1 else K(c, 1.1)); fit(d, s, 48, 45, 80, 12, K(c, .95)); d.rectangle([0, 0, 95, 127], outline=K(b, .7)); return grain(im, 3)
for i, (n, s, b, c) in enumerate(PK): put(f"pack{i}", packet(n, s, b, c, i))
def medicine(i): c = [(30, 130, 90), (40, 100, 180), (210, 70, 60), (230, 150, 40), (90, 60, 150), (40, 160, 180), (190, 50, 110), (80, 90, 100)][i]; im = Image.new("RGB", (96, 48), (248, 248, 246)); d = ImageDraw.Draw(im); (d.rectangle([0, 34, 96, 48], fill=c), d.ellipse([66, 6, 90, 30], fill=K(c, 1.2))) if i % 2 else (d.polygon([(0, 0), (22, 0), (10, 48), (0, 48)], fill=c), d.rectangle([70, 30, 92, 42], fill=c)); fit(d, ["DOLIX", "RHUMA", "VITA C", "GASTRO", "CALMO", "HYDRA", "DERMA", "FERRO"][i], 46, 15, 46, 15, K(c, .7)); fit(d, "500 mg", 44, 28, 40, 9, (90, 90, 90)); d.rectangle([0, 0, 95, 47], outline=(206, 206, 204)); return im
for i in range(8): put(f"med{i}", medicine(i))
def cover(i):
    c = [(150, 40, 40), (34, 60, 110), (40, 96, 70), (226, 206, 160), (196, 130, 40), (70, 50, 90), (214, 90, 50), (80, 130, 160)][i]; im = Image.new("RGB", (80, 112), c); d = ImageDraw.Draw(im); f = (250, 240, 210) if sum(c) < 480 else (60, 40, 30); t = ["Contes", "Histoire", "Poésie", "Cuisine", "Atlas", "Roman", "Maths 6", "Oujda"][i]
    [d.ellipse([10, 44, 70, 104], fill=K(c, 1.35)), d.ellipse([24, 58, 56, 90], fill=K(c, .7))] if i % 3 == 0 else [d.polygon([(0, 112), (40, 40), (80, 112)], fill=K(c, 1.3)), d.polygon([(20, 112), (56, 66), (80, 100), (80, 112)], fill=K(c, .7))] if i % 3 == 1 else [d.rectangle([10, 44 + q * 12, 70, 50 + q * 12], fill=K(c, 1.3 if q % 2 else .7)) for q in range(5)]; fit(d, t, 40, 20, 68, 17, f, FS); return grain(im, 4)
for i in range(8): put(f"book{i}", cover(i))
def spines(k):
    im = Image.new("RGB", (256, 96), (40, 28, 20)); d = ImageDraw.Draw(im); x = 0
    while x < 254:
        w = rng.randint(6, 17); h = rng.randint(68, 94); c = rng.choice([(150, 40, 40), (34, 60, 110), (40, 96, 70), (216, 200, 166), (196, 140, 50), (70, 50, 80), (200, 84, 46), (90, 130, 160), (30, 30, 36), (232, 226, 214)]); c = K(c, rng.uniform(.8, 1.1)); d.rectangle([x, 96 - h, x + w, 96], fill=c); d.line([(x, 96 - h), (x, 96)], fill=K(c, .55)); d.line([(x + w // 3, 96 - h), (x + w // 3, 96)], fill=K(c, 1.18)); f = (236, 206, 130) if sum(c) < 420 else (70, 50, 40); d.rectangle([x + 2, 96 - h + 10, x + w - 2, 96 - h + 13], fill=f); d.rectangle([x + 2, 84, x + w - 2, 86], fill=f); w > 9 and d.rectangle([x + w // 2 - 1, 96 - h + 22, x + w // 2 + 1, 96 - h + 22 + h // 3], fill=f); x += w + 1
    return grain(im, 4)
for k in range(3): put(f"spines{k}", spines(k))
def label(i): n, c, f = [("OULMA", (40, 130, 190), (255, 255, 255)), ("POMZ", (40, 130, 60), (250, 230, 120)), ("KOLA", (170, 20, 26), (250, 246, 240)), ("ZITOUN", (96, 110, 40), (244, 232, 190)), ("LIMON", (246, 210, 40), (30, 110, 50)), ("GRENAD", (150, 20, 60), (250, 220, 220)), ("JAVEL", (240, 240, 244), (30, 70, 170)), ("SHAMPO", (210, 120, 170), (255, 255, 255))][i]; im = Image.new("RGB", (128, 64), c); d = ImageDraw.Draw(im); d.rectangle([0, 50, 128, 64], fill=K(f, .9)); d.rectangle([0, 0, 128, 5], fill=K(f, .9)); [fit(d, n, x, 27, 56, 20, f) for x in (32, 96)]; return im
for i in range(8): put(f"label{i}", label(i))
# ---- food
def crust(c, k): y, x = np.mgrid[:128, :128].astype("f4") / 64 - 1; r = np.hypot(x, y); n = np.asarray(Image.fromarray((nr.random((128, 128)) * 255).astype("u1")).filter(ImageFilter.GaussianBlur(3))).astype("f4"); n = (n - n.mean()) / n.std(); a = np.array(c)[None, None] * (1.12 - .42 * r ** 3 + .09 * n)[..., None]; im = Image.fromarray(a.clip(0, 255).astype("u1")); d = ImageDraw.Draw(im); [d.ellipse([q[0], q[1], q[0] + 3, q[1] + 3], fill=K(c, .55)) for q in [(rng.randint(20, 104), rng.randint(20, 104)) for _ in range(k)]]; return im
put("bread", crust((206, 144, 76), 26)); put("bread2", crust((224, 178, 112), 8)); put("cookie", crust((190, 120, 60), 60)); put("fruit_o", crust((240, 136, 24), 90)); put("fruit_r", crust((196, 34, 28), 4)); put("fruit_g", crust((110, 156, 46), 12)); put("fruit_y", crust((240, 200, 50), 10)); put("olive", crust((84, 92, 36), 0))
def cake(i): b, t = [((250, 236, 220), (200, 40, 60)), ((92, 50, 32), (246, 232, 210)), ((240, 190, 200), (255, 255, 255)), ((240, 206, 120), (150, 80, 36))][i]; im = Image.new("RGB", (96, 64), b); d = ImageDraw.Draw(im); d.rectangle([0, 28, 96, 36], fill=t); d.rectangle([0, 0, 96, 9], fill=t); [d.pieslice([x, 0, x + 14, 20], 0, 180, fill=t) for x in range(0, 96, 14)]; return grain(im, 5)
for i in range(4): put(f"cake{i}", cake(i))
# ---- phones, screens, papers
def phone(i): y, x = np.mgrid[:96, :48].astype("f4"); c = np.array([(60, 90, 220), (220, 70, 130), (20, 160, 140), (240, 150, 50)][i]); a = c * (1.2 - y[..., None] / 110) + x[..., None] * 1.2; im = Image.fromarray(a.clip(0, 255).astype("u1")); d = ImageDraw.Draw(im); fit(d, "12:4" + str(i), 24, 22, 36, 14, "white"); [d.rounded_rectangle([5 + 10 * q, 78, 12 + 10 * q, 86], 2, fill=[(240, 240, 240), (90, 200, 90), (240, 90, 80), (80, 140, 240)][q]) for q in range(4)]; d.rectangle([0, 0, 47, 95], outline=(12, 12, 14), width=3); return im
for i in range(4): put(f"phone{i}", phone(i))
def sheet(t, c, big=""): im = Image.new("RGB", (96, 128), (246, 244, 236)); d = ImageDraw.Draw(im); d.rectangle([0, 0, 96, 24], fill=c); fit(d, t, 48, 12, 86, 15, "white"); [d.rectangle([8, 34 + q * 9, 8 + rng.randint(50, 80), 37 + q * 9], fill=(150, 148, 142)) for q in range(9)] if not big else fit(d, big, 48, 72, 84, 40, c); return im
put("note0", sheet("PROMO", (200, 30, 36), "-30%")); put("note1", sheet("OUVERT", (30, 120, 70), "8-22h")); put("note2", sheet("AVIS", (40, 70, 130))); put("calendar", sheet("JANVIER", (190, 40, 40), "14"))
def clockf(): im = Image.new("RGB", (128, 128), (60, 40, 26)); d = ImageDraw.Draw(im); d.ellipse([3, 3, 124, 124], fill=(150, 110, 50)); d.ellipse([10, 10, 117, 117], fill=(244, 240, 228)); [d.line([(64 + math.sin(t) * 46, 64 - math.cos(t) * 46), (64 + math.sin(t) * 51, 64 - math.cos(t) * 51)], fill=(30, 30, 30), width=4 if i % 3 == 0 else 2) for i, t in enumerate(np.linspace(0, 2 * math.pi, 13)[:-1])]; d.line([(64, 64), (64 + 26, 64 - 14)], fill=(20, 20, 20), width=5); d.line([(64, 64), (64 - 20, 64 - 36)], fill=(20, 20, 20), width=3); return im
put("clock", clockf())
def parquet(): im = Image.new("RGB", (128, 128)); d = ImageDraw.Draw(im); [d.rectangle([x, 0, x + 31, 127], fill=K((150, 100, 60), rng.uniform(.85, 1.12))) or [d.line([(x + rng.randint(2, 29), 0), (x + rng.randint(2, 29), 127)], fill=K((150, 100, 60), rng.uniform(.75, .95))) for _ in range(6)] or d.line([(x, 0), (x, 127)], fill=(70, 44, 26)) for x in range(0, 128, 32)]; return grain(im, 5)
put("parquet", parquet())
def shoe(c, s): im = Image.new("RGB", (128, 64), (230, 228, 222)); d = ImageDraw.Draw(im); d.rectangle([0, 0, 128, 64], fill=c); d.rectangle([0, 50, 128, 64], fill=(244, 244, 240)); d.polygon([(40, 44), (92, 12), (104, 16), (56, 48)], fill=s); [d.line([(60 + q * 9, 10 + q), (70 + q * 9, 22 + q)], fill=(246, 246, 246), width=3) for q in range(4)]; return im
for i, (c, s) in enumerate((((30, 34, 44), (230, 60, 50)), ((236, 236, 234), (30, 90, 180)), ((180, 30, 40), (250, 250, 250)), ((60, 110, 80), (240, 220, 120)))): put(f"shoe{i}", shoe(c, s))
put("flesh", grain(Image.new("RGB", (32, 32), (128, 128, 128)), 4))
SHEET.save(f"{WORK}/goods.png"); SHEET.save(f"{WORK}/goods.webp", quality=88, method=6); SHEET.resize((1024, 576), Image.LANCZOS).save(f"{WORK}/goods_half.webp", quality=86, method=6); pickle.dump(CELLS, open(f"{WORK}/goods.pkl", "wb")); print(len(CELLS), "cells, used height", shelf[1] + shelf[2])
