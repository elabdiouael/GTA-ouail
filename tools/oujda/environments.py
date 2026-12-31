"""Image based lighting for the four times of day -> <out>/{noon,golden,sunset,night}.hdr  (python with bpy)

  python environments.py <dir with the CC0 Poly Haven panoramas as .npy 256x512x3> <out dir>
The sun is clipped (the game's directional light plays it), the panorama turned to the game's sun azimuth and levelled.
"""
import sys, math, os
import numpy as np, bpy
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
# name: file, game sun (x, z), mean radiance of the sky half, colour gain, clip
SET = dict(noon=("abandoned_tank_farm_02_2k", (80, -90), .60, (1.0, 1.0, 1.02), 14), golden=("sunset", (160, -180), .44, (1.10, 1.0, .92), 12), sunset=("the_sky_is_on_fire_2k", (-160, -190), .30, (1.04, .97, 1.0), 14), night=("moonless_golf_1k", (-120, -140), .055, (.62, .80, 1.35), 2.0))
for n, (f, (sx, sz), mean, gain, clip) in SET.items():
    a = np.load(f"{SRC}/{f}.npy") * np.array(gain, "f4"); a = np.nan_to_num(a, posinf=1e4); a *= mean / np.minimum(a[:128], np.percentile(a, 97)).mean(); lum = a[:134].sum(2); col = np.minimum(lum, np.percentile(lum, 99.7)).sum(0); k = int(np.argmax(np.convolve(np.r_[col, col, col], np.ones(41), "same")[512:1024]))
    u = math.atan2(sz, sx) / (2 * math.pi) + .5                   # three.js equirect: u = atan(z, x) / 2pi + .5
    a = np.roll(a, int(round(u * 512)) - k, 1); a = np.minimum(a, clip * mean)
    im = bpy.data.images.new(n, 512, 256, float_buffer=True, is_data=True); im.pixels.foreach_set(np.dstack([a[::-1], np.ones((256, 512), "f4")]).astype("f4").ravel()); im.file_format = "HDR"; im.filepath_raw = f"{OUT}/{n}.hdr"; im.save(); print(n, a.mean((0, 1)).round(3), os.path.getsize(f"{OUT}/{n}.hdr"))
