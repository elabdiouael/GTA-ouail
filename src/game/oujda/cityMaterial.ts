/**
 * One material draws all of Oujda. Two texture arrays hold it: facade sheets baked in Blender (relief, glass, colour)
 * and scanned surfaces (plaster, stone, asphalt, turf ...) projected in world space. Built by tools/oujda.
 */
import * as THREE from 'three';

export const SHEETS = 24, SCANS = 20;
const COLS = 5, SRC = 1024;
/** metres covered by one tile of each scan, same order as tools/oujda/materials.py */
const METRES = [2.0, 2.6, 2.2, 2.0, 1.4, 2.0, 3.0, 2.0, 1.9, 1.6, 2.1, 2.0, 2.4, 2.0, 1.0, 1.2, 1.6, 2.0, 3.5, 1.2];

export interface CityTextures { sheetColor: THREE.DataArrayTexture; sheetData: THREE.DataArrayTexture; scanColor: THREE.DataArrayTexture; scanData: THREE.DataArrayTexture }

async function bitmap(url: string): Promise<ImageBitmap> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

export async function loadCityTextures(base: string, aniso: number, size: number): Promise<CityTextures> {
  // a decoded full sheet takes 100 MB: small layers come from half-size files, and only what is being cut up stays in memory
  const half = size <= 512 ? '_half' : '', get = (n: string) => bitmap(`${base}${n}.webp`);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  const pixels = (img: ImageBitmap, i: number) => { const s = img.width / COLS; g.drawImage(img, (i % COLS) * s, Math.floor(i / COLS) * s, s, s, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; };
  const pause = () => new Promise((r) => setTimeout(r, 0));   // keeps the loading screen alive
  const build = async (rgb: ImageBitmap, layers: number, srgb: boolean, alpha?: (m: Uint8ClampedArray, layer: number, p: number) => number, from?: ImageBitmap) => {
    const data = new Uint8Array(size * size * 4 * layers);
    for (let i = 0; i < layers; i++) {
      const off = i * size * size * 4;
      data.set(pixels(rgb, i), off);
      if (alpha && from) { const m = pixels(from, i); for (let p = 0; p < m.length; p += 4) data[off + p + 3] = alpha(m, i, p); }
      if (i % 4 === 3) await pause();
    }
    const t = new THREE.DataArrayTexture(data, size, size, layers);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = srgb ? aniso : Math.min(4, aniso); t.needsUpdate = true;
    t.onUpdate = () => { t.image = { data: null as unknown as Uint8Array, width: size, height: size, depth: layers }; t.onUpdate = null; };   // the graphics card has it now
    return t;
  };
  const cut = new Set([17, 19, 21, 22]);                       // railing, seats, vines, net carry coverage in alpha
  const fm = await get('facade_mask');
  const [fc, fd] = await Promise.all([get('facade_color' + half), get('facade_data' + half)]);
  const sheetColor = await build(fc, SHEETS, true, (m, i, p) => (cut.has(i) ? m[p + 2] : m[p]), fm); fc.close();
  const sheetData = await build(fd, SHEETS, false, (m, _i, p) => m[p + 1], fm); fd.close(); fm.close();
  const [mc, md] = await Promise.all([get('material_color' + half), get('material_data' + half)]);
  const scanColor = await build(mc, SCANS, true); mc.close();
  const scanData = await build(md, SCANS, false); md.close();
  return { sheetColor, sheetData, scanColor, scanData };
}

export interface CityUniforms { night: { value: number }; sun: { value: THREE.Vector3 }; /** x, z, radius of the ring in which windows are modelled, and the same for shops */ near: { value: THREE.Vector4 } }
/** holes: the flat picture of a window is cut away near the player; kit: the modelled window that stands there instead (facadeKit.ts) */
export type CityPart = 'plain' | 'cut' | 'holes' | 'kit';

const HEAD = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uSheetC, uSheetD, uScanC, uScanD; uniform float uNight; uniform vec3 uSun; uniform vec4 uNear; uniform float uMetres[${SCANS}];
  #ifdef CITY_KIT
  varying vec3 vFront; varying float vOut;                       // which way the facade looks, how far this point stands out of it
  #endif
  varying vec2 vFuv; varying vec2 vLay; varying vec3 vFw; varying vec3 vFn;
  float fh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  #ifdef CITY_LITE
  uniform sampler2D uNoise;
  float fn(vec2 p){ return texture(uNoise, (p + 0.5) / 256.0).r; }     // the same noise, looked up instead of computed
  #else
  float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(fh(i), fh(i+vec2(1,0)), f.x), mix(fh(i+vec2(0,1)), fh(i+vec2(1,1)), f.x), f.y); }
  #endif
  float gSun = 1.0, gRoom = 0.0, gOpen = 1.0, gCut = 1.0;                    // gOpen: how much of the sky a point sees
  float strip(float s, float hw, float w) { w = max(w, 1e-4); return clamp((hw - abs(s)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / w); }
  /** Repairs, sealed cracks, oil and manhole covers, scattered over every street. Returns how polished the spot is. */
  float roadWear(vec2 p, vec2 fw, inout vec3 c, inout vec2 bend) {
    float polish = 0.0, px = max(max(fw.x, fw.y), 0.004);
    vec2 g = p / 9.0, id = floor(g), q = (g - id - 0.5) * 9.0; float h = fh(id * 0.37 + 4.1);
    if (h < 0.42) {                                              // a trench that was dug up and closed again
      float a = (h < 0.2 ? 0.32 : 1.25) + fh(id * 0.71) * 0.3; vec2 r = vec2(cos(a) * q.x + sin(a) * q.y, cos(a) * q.y - sin(a) * q.x), half_ = vec2(1.0 + fh(id + 2.3) * 2.0, 0.5 + fh(id + 7.7) * 0.8);
      r += (fn(p * 3.0) - 0.5) * 0.10; float d = max(abs(r.x) - half_.x, abs(r.y) - half_.y), in_ = 1.0 - smoothstep(-px, px, d), seal = 1.0 - smoothstep(0.035, 0.035 + px, abs(d));
      c = mix(c, c * (fh(id + 1.9) < 0.6 ? vec3(0.66, 0.67, 0.70) : vec3(1.20, 1.18, 1.14)), in_); c = mix(c, c * 0.42, seal * 0.85); polish = seal * 0.45;
    }
    g = p / 23.0 + 0.31; id = floor(g); q = (g - id - 0.5) * 23.0 - (vec2(fh(id + 5.1), fh(id + 8.4)) - 0.5) * 14.0; float R = length(q);
    if (fh(id * 0.53 + 1.7) < 0.55 && R < 0.5) {                  // cast iron cover with its ring and studs
      vec2 s = fract(q * 9.0) - 0.5; float cover = 1.0 - smoothstep(0.31, 0.31 + px, R), ring = (1.0 - smoothstep(0.37, 0.37 + px, R)) * (1.0 - cover), stud = (1.0 - smoothstep(0.26, 0.34, max(abs(s.x), abs(s.y)))) * smoothstep(0.06, 0.02, px);
      c = mix(c, vec3(0.085, 0.080, 0.074) * (0.75 + 0.6 * stud), cover); c = mix(c, vec3(0.20, 0.19, 0.175), ring); c *= 1.0 - 0.45 * smoothstep(0.03, 0.0, abs(R - 0.31)) ; c *= mix(0.72, 1.0, smoothstep(0.37, 0.5, R)) ; bend = s * (1.0 - stud) * cover * 0.5; polish = max(polish, cover * 0.5);
    }
    float oil = smoothstep(0.70, 0.86, fn(p * 0.9 + 11.0) * 0.72 + fn(p * 4.3) * 0.28); c *= 1.0 - 0.42 * oil; polish = max(polish, oil * 0.5);
    c *= 1.0 + 0.10 * (fn(p * vec2(0.35, 2.1)) - 0.5) + 0.10 * (fn(p * vec2(2.1, 0.35)) - 0.5);
    return polish;
  }
  const float D0 = 0.8, DS = 1.1;                              // depth texture -> metres: d * DS - D0
`;
const COLOR = /* glsl */ `
  float lay = floor(vLay.x * 64.0);
  vec3 wN = normalize(vFn) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 wT = abs(wN.y) < 0.92 ? normalize(cross(vec3(0.0, 1.0, 0.0), wN)) : vec3(1.0, 0.0, 0.0), wB = cross(wN, wT);
  vec3 tn = vec3(0.0, 0.0, 1.0); float gRough = 0.9, gGlass = 0.0, gBulb = 0.0; vec3 base;
  float camD = length(cameraPosition - vFw);
  #ifdef CITY_LITE
  float macro = fn(vFw.xz * 0.06 + vFw.y * 0.05);
  #else
  float macro = mix(fn(vFw.xz * 0.043 + vFw.y * 0.05), fn(vFw.xz * 0.31 + vFw.y * 0.27), 0.45);
  #endif
  vec2 sUv = vFuv;
  if (lay < 31.5) {
    #ifdef CITY_HOLES
    if (lay < 16.5 && vLay.y < 0.5 && distance(vFw.xz, uNear.xy) < (lay > 8.5 && lay < 13.5 ? uNear.w : uNear.z) && texture(uSheetD, vec3(vFuv, lay)).b * DS - D0 < -0.035) discard;
    #endif
    #ifdef CITY_RELIEF
    vec2 dx = dFdx(vFuv), dy = dFdy(vFuv);
    float upper = lay < 8.5 ? 9.3 : lay == 18.0 ? 9.6 : 4.0;
    #ifdef CITY_KIT
    { vec3 fT = normalize(cross(vec3(0.0, 1.0, 0.0), vFront)), L = vec3(dot(uSun, fT), uSun.y, dot(uSun, vFront)); vec2 scale = vec2(9.6, upper);
      if (L.z > 0.02) {                                          // sills, shutters and grilles shade what is behind them
        float sh = 0.0; vec2 dl = L.xy / max(L.z, 0.12) / scale; float span = clamp(0.3 - vOut, 0.0, 0.7);
        for (int i = 1; i <= 12; i++) { float h = span * float(i) / 12.0, s = textureGrad(uSheetD, vec3(vFuv + dl * h, lay), dx, dy).b * DS - D0; sh = max(sh, smoothstep(0.03, 0.08, s - vOut - h)); }
        gSun = 1.0 - sh;
      } }
    #else
    if (lay < 16.5 && camD < 85.0) {
      vec2 scale = vec2(9.6, upper); vec3 V = cameraPosition - vFw; vec3 vt = normalize(vec3(dot(V, wT), dot(V, wB), dot(V, wN))); float shallow = lay < 8.5 ? 0.6 : 0.30, flatten = smoothstep(0.14, 0.62, vt.z); vt.z = max(vt.z, 0.2);
      float reach = lay < 8.5 ? 0.2 : 0.3, n = mix(26.0, 9.0, vt.z), st = reach / n, z = 0.0, prev = 0.0, dep = 0.0; vec2 du = -vt.xy / vt.z / scale;
      for (int i = 0; i < 26; i++) { dep = min((textureGrad(uSheetD, vec3(vFuv + du * z, lay), dx, dy).b * DS - D0) * shallow + 0.012, 0.0); if (-dep <= z || z >= reach) break; prev = z; z += st; }
      for (int i = 0; i < 4; i++) { float m = (prev + z) * 0.5; dep = min((textureGrad(uSheetD, vec3(vFuv + du * m, lay), dx, dy).b * DS - D0) * shallow + 0.012, 0.0); if (-dep <= m) z = m; else prev = m; }
      sUv = vFuv + du * z * smoothstep(85.0, 55.0, camD) * flatten;
      vec3 L = vec3(dot(uSun, wT), dot(uSun, wB), dot(uSun, wN));
      if (L.z > 0.02) {                                          // the relief shades itself
        float z0 = textureGrad(uSheetD, vec3(sUv, lay), dx, dy).b * DS - D0, top = 0.3, sh = 0.0; vec2 dl = L.xy / max(L.z, 0.12) / scale; float span = min(top - z0, 0.7);
        for (int i = 1; i <= 12; i++) { float h = span * float(i) / 12.0, s = textureGrad(uSheetD, vec3(sUv + dl * h, lay), dx, dy).b * DS - D0; sh = max(sh, smoothstep(0.012, 0.05, s - z0 - h)); }
        gSun = 1.0 - sh * smoothstep(85.0, 60.0, camD);
      }
    }
    #endif
    #endif
    #ifdef CITY_RELIEF
    vec4 c = textureGrad(uSheetC, vec3(sUv, lay), dx, dy), d = textureGrad(uSheetD, vec3(sUv, lay), dx, dy);
    #else
    vec4 c = texture(uSheetC, vec3(sUv, lay)), d = texture(uSheetD, vec3(sUv, lay));
    #endif
    #ifdef CITY_CUT
    bool cutout = lay == 17.0 || lay == 19.0 || lay == 21.0 || lay == 22.0;
    #else
    const bool cutout = false;                                   // a single 'discard' in the shader makes phones draw every hidden wall
    #endif
    #ifdef CITY_CUT
    if (cutout) {                                                // thin bars fade in the small copies of the picture: ask for less the farther they are
      float need = lay == 22.0 ? 0.36 : mix(0.42, 0.13, smoothstep(5.0, 38.0, camD));
      #ifdef ALPHA_TO_COVERAGE
      gCut = smoothstep(need * 0.35, need * 1.5, c.a); if (gCut < 0.02) discard;
      #else
      if (c.a < need) discard;
      #endif
      c.a = 0.0; }
    #endif
    vec2 pu = vec2(dot(vFw, wT), dot(vFw, wB)); vec3 pl = texture(uScanC, vec3(pu / 2.0, 0.0)).rgb;
    #ifdef CITY_LITE
    vec3 pd = vec3(0.5, 0.5, 0.9), wide = vec3(0.75);
    #else
    vec3 pd = texture(uScanD, vec3(pu / 2.0, 0.0)).rgb, wide = texture(uScanC, vec3(pu / 9.0, 3.0)).rgb;
    #endif
    vec3 wall = vColor.rgb * pl * (0.72 + 0.36 * wide) * (0.88 + 0.22 * macro);
    float foot = smoothstep(1.1, 0.0, vFw.y + 0.5 * fn(vec2(pu.x * 1.7, 3.0))); wall *= mix(vec3(1.0), vec3(0.66, 0.60, 0.53), foot * 0.65);
    wall *= 1.0 - 0.26 * smoothstep(0.52, 0.86, fn(vec2(pu.x * 1.7, pu.y * 0.14 + vLay.y * 9.0))) * smoothstep(0.25, 0.7, macro + 0.15);   // rain streaks
    wall = mix(wall, wall * vec3(1.12, 1.09, 1.04) + 0.02, smoothstep(0.60, 0.63, fn(pu * vec2(0.34, 0.42) + vLay.y * 17.0)) * 0.55);          // repainted patches
    base = lay == 19.0 || lay == 22.0 ? c.rgb * vColor.rgb : c.rgb * mix(vec3(1.0), wall, c.a);
    #ifdef CITY_KIT
    d.rg = vec2(0.5);                                            // the shape itself carries the light now
    #endif
    tn.xy = d.rg * 2.0 - 1.0 + (pd.rg * 2.0 - 1.0) * c.a; tn.z = sqrt(max(0.05, 1.0 - dot(tn.xy, tn.xy)));
    if (cutout && lay != 19.0) tn = vec3(0.0, 0.0, 1.0);
    #ifndef CITY_LITE
    gOpen = mix(1.0, 0.45, smoothstep(0.02, 0.42, -(d.b * DS - D0))) * mix(0.8, 1.0, smoothstep(0.45, 0.95, tn.z));
    #endif
    gGlass = d.a; gRough = mix(lay == 21.0 ? 0.95 : 0.62, pd.b, c.a);
    if (gGlass > 0.75 && lay < 8.5) {
      vec2 win = floor(vFuv * 3.0), id = win + floor(vLay.y * 31.0 + 0.5) * 7.0; float pick = fh(id * 0.173), lum = dot(c.rgb, vec3(0.33));
      if (lum > 0.18) base *= pick < 0.3 ? vec3(1.12, 1.10, 1.08) : pick < 0.5 ? vec3(0.86, 0.62, 0.48) : pick < 0.66 ? vec3(0.62, 0.72, 0.78) : vec3(1.0);   // nobody has the neighbour's curtains
      #ifdef CITY_RELIEF
      else if (camD < 70.0) gRoom = smoothstep(70.0, 45.0, camD) * (lay == 5.0 ? 0.55 : 0.9);
      if (gRoom > 0.0) {                                         // a furnished room, traced behind the pane
        vec3 V = vFw - cameraPosition, r = vec3(dot(V, wT), dot(V, wB), -dot(V, wN)); r.z = max(r.z, 0.02 * camD); vec2 size = lay == 5.0 ? vec2(3.2, 3.1) : vec2(3.2, 3.1); vec3 o = vec3(fract(vFuv * 3.0) * size, 0.0), dim = vec3(size, 4.0);
        vec3 t3 = (step(0.0, r) * dim - o) / (r + sign(r) * 1e-5 + 1e-6); float tt = min(t3.x, min(t3.y, t3.z)); vec3 h = o + r * tt; float side = fh(id * 0.31);
        vec3 paint = mix(vec3(0.62, 0.55, 0.44), mix(vec3(0.42, 0.52, 0.50), vec3(0.64, 0.42, 0.32), step(0.5, side)), step(0.4, side)), room;
        if (tt == t3.y) room = r.y < 0.0 ? mix(vec3(0.34, 0.20, 0.13), vec3(0.45, 0.10, 0.09), step(abs(h.x - 1.6), 1.0) * step(abs(h.z - 2.0), 1.1)) : vec3(0.72);
        else if (tt == t3.z) { room = paint; vec2 b = h.xy; float door = step(abs(b.x - 0.6 - side * 1.6), 0.42) * step(b.y, 2.05), pic = step(abs(b.x - 2.5 + side * 1.9), 0.34) * step(abs(b.y - 1.65), 0.24), sofa = step(abs(b.x - 2.1 + side), 0.9) * step(b.y, 0.85); room = mix(room, vec3(0.20, 0.12, 0.07), door); room = mix(room, vec3(0.16, 0.24, 0.30) + 0.3 * fh(floor(b * 9.0)), pic); room = mix(room, paint.brg * 0.55, sofa); }
        else { room = paint * 0.86; float shelf = step(abs(h.z - 2.3), 0.8) * step(h.y, 1.9); room = mix(room, vec3(0.24, 0.15, 0.09) + 0.35 * step(0.16, fract(h.y * 2.6)) * vec3(fh(floor(h.zz * 14.0) + floor(h.y * 2.6)), fh(floor(h.zz * 14.0) + 3.0 + floor(h.y * 2.6)), 0.3), shelf * step(0.45, side)); }
        room *= 0.16 + 0.55 * exp(-h.z * 0.55);                    // daylight fades with depth
        base = mix(base, room, gRoom);
      }
      #endif
    }
  } else if (lay > 60.5 && lay < 61.5) { base = vColor.rgb; gBulb = 1.0; }
  else {
    float k = lay > 62.5 ? 9.0 : lay > 61.5 ? 19.0 : lay > 59.5 ? 5.0 : lay - 32.0; vec2 p = vec2(dot(vFw, wT), dot(vFw, wB)); vec2 q = p / uMetres[int(k + 0.5)];
    vec3 c = texture(uScanC, vec3(q, k)).rgb;
    #ifdef CITY_LITE
    vec3 d = vec3(0.5, 0.5, 0.85); if (k == 6.0 || k == 9.0) c = mix(c, texture(uScanC, vec3(q * 0.37 + 0.3, k)).rgb, 0.45);
    #else
    vec3 d = texture(uScanD, vec3(q, k)).rgb;
    bool loose = k == 6.0 || (k > 8.5 && k < 12.5) || k == 18.0 || k == 0.0 || k == 5.0;
    if (loose) {                                                 // a second, turned copy hides the repeat
      vec2 q2 = mat2(0.788, 0.616, -0.616, 0.788) * q * 0.71 + 0.37; float w = smoothstep(0.38, 0.62, fn(p * 0.23) * 0.65 + fn(p * 0.9) * 0.35);
      vec3 d2 = texture(uScanD, vec3(q2, k)).rgb; d2.rg = (mat2(0.788, -0.616, 0.616, 0.788) * (d2.rg * 2.0 - 1.0)) * 0.5 + 0.5; c = mix(c, texture(uScanC, vec3(q2, k)).rgb, w); d = mix(d, d2, w);
    }
    #endif
    if (lay > 59.5 && lay < 60.5) { float s = mod(floor(vFuv.x + 0.001), 2.0), chip = smoothstep(0.30, 0.42, fn(vFw.xz * 5.0) * 0.6 + fn(vFw.xz * 17.0) * 0.4); c *= mix(vec3(0.62, 0.60, 0.56), s > 0.5 ? vec3(0.62, 0.035, 0.03) : vec3(0.86, 0.85, 0.81), chip); }
    base = c * vColor.rgb * (0.84 + 0.30 * macro);
    float wear = 0.0; vec2 tn2 = vec2(0.0);
    if (k == 6.0) { float seam = fn(vFw.xz * 0.06); base *= 0.86 + 0.26 * smoothstep(0.35, 0.65, seam);
      #ifdef CITY_LITE
      if (camD < 60.0)
      #endif
      wear = roadWear(vFw.xz, fwidth(vFw.xz), base, tn2); }
    if (k == 9.0) base *= mix(vec3(0.82, 0.90, 0.72), vec3(1.14, 1.08, 0.94), fn(p * 0.55) * 0.6 + fn(p * 3.1) * 0.4);
    if (k == 7.0 || k == 8.0) base *= 0.82 + 0.34 * fn(p * 0.35);
    if (abs(wN.y) < 0.5) { float foot = smoothstep(0.9, 0.0, vFw.y + 0.4 * fn(vec2(p.x * 1.9, 1.0))); base *= mix(vec3(1.0), vec3(0.68, 0.62, 0.55), foot * 0.6 * step(lay, 59.0)); }
    if (lay > 61.5) {                                            // sports markings, anti-aliased at any distance
      float m = 0.0;
      if (lay < 62.5) { float r = vFuv.x * 2.0, s = (fract(r / 1.22) - 0.5) * 1.22; m = strip(s, 0.03, fwidth(r)); }
      else {
        vec2 f = (vFuv - 30.0) * 2.0, a = abs(f), g = vec2(a.x, 52.5 - a.y), w = max(fwidth(f), vec2(1e-4)); float in_ = step(a.x, 34.06) * step(a.y, 52.56), cr = length(f), ar = length(g - vec2(0.0, 11.0));
        m = max(strip(a.x - 34.0, 0.06, w.x), max(strip(g.y, 0.06, w.y), strip(f.y, 0.06, w.y)));
        m = max(m, max(strip(cr - 9.15, 0.06, fwidth(cr)), max(step(cr, 0.16), step(ar, 0.14))));
        m = max(m, max(strip(a.x - 20.16, 0.06, w.x) * step(g.y, 16.56), strip(g.y - 16.5, 0.06, w.y) * step(a.x, 20.22)));
        m = max(m, max(strip(a.x - 9.16, 0.06, w.x) * step(g.y, 5.56), strip(g.y - 5.5, 0.06, w.y) * step(a.x, 9.22)));
        m = max(m, strip(ar - 9.15, 0.06, fwidth(ar)) * step(16.5, g.y)) * in_;
      }
      base = mix(base, vec3(0.80, 0.81, 0.78) * (0.75 + 0.25 * macro), m * 0.92);
    }
    tn.xy = d.rg * 2.0 - 1.0; tn.z = sqrt(max(0.05, 1.0 - dot(tn.xy, tn.xy))); gRough = d.b;
    #ifndef CITY_LITE
    gOpen = mix(0.55, 1.0, smoothstep(0.5, 0.96, tn.z));          // joints between stones, pores of the asphalt
    #endif
    if (k == 6.0) { gRough = mix(0.80, 0.97, d.b) * (1.0 - wear); tn.xy += tn2; } if (k == 9.0) gRough = 0.95; if (k == 14.0) gRough = 0.28;
  }
  diffuseColor.rgb = base;`;

/** Lets the baked relief block the sun inside three's own light loop. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gSun;');

/** Without a reflection map: windows show a sky gradient and the sun, shade gets the light the map would have given. */
const LITE_GLASS = /* glsl */ `
  if (gGlass > 0.75) { vec3 R = reflect(normalize(vFw - cameraPosition), wN); float f = 0.10 + 0.55 * pow(1.0 - abs(dot(R, wN)), 3.0), day = 1.0 - uNight;
    totalEmissiveRadiance += (mix(vec3(0.42, 0.37, 0.31), mix(vec3(0.75, 0.78, 0.80), vec3(0.22, 0.38, 0.62), clamp(R.y * 1.6, 0.0, 1.0)), smoothstep(-0.05, 0.12, R.y)) * f + vec3(1.0, 0.85, 0.6) * pow(max(0.0, dot(R, uSun)), 220.0) * 4.0) * (0.05 + 0.95 * day); }
  totalEmissiveRadiance += base * vec3(0.17, 0.19, 0.22) * (0.15 + 0.85 * (1.0 - uNight));`;
/** Relief is ray-marched into the walls; the light version also drops half the texture reads. */
export function setCityDetail(m: THREE.Material, relief: boolean, lite: boolean) {
  const d: Record<string, unknown> = { ...m.defines }; delete d.CITY_RELIEF; delete d.CITY_LITE;
  if (relief) d.CITY_RELIEF = ''; if (lite) d.CITY_LITE = '';
  m.defines = d; m.needsUpdate = true;
}

let noise: THREE.DataTexture | null = null;
function noiseTexture() {
  if (noise) return noise;
  const d = new Uint8Array(256 * 256); let v = 12345; for (let i = 0; i < d.length; i++) { v = (v * 1103515245 + 12345) & 0x7fffffff; d[i] = (v >> 12) & 255; }
  noise = new THREE.DataTexture(d, 256, 256, THREE.RedFormat); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
  return noise;
}

/** `cut`: for railings, seats, vines and nets, whose holes are cut out by the texture. */
export function createCityMaterial(tex: CityTextures, u: CityUniforms, relief: boolean, lite = false, part: CityPart = 'plain'): THREE.Material {
  const kit = part === 'kit';
  // weak cards skip physically based light and the reflection map: two thirds of the cost of a wall
  const m = lite ? new THREE.MeshLambertMaterial({ vertexColors: !kit, side: THREE.DoubleSide, name: 'oujda_city' }) : new THREE.MeshStandardMaterial({ vertexColors: !kit, roughness: 1, metalness: 1, side: THREE.DoubleSide, name: 'oujda_city' });
  m.shadowSide = THREE.BackSide;
  if (part !== 'plain') m.defines = { ...m.defines, [`CITY_${part.toUpperCase()}`]: '' };
  setCityDetail(m, relief, lite);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSheetC: { value: tex.sheetColor }, uSheetD: { value: tex.sheetData }, uScanC: { value: tex.scanColor }, uScanD: { value: tex.scanData }, uNoise: { value: noiseTexture() }, uNight: u.night, uSun: u.sun, uNear: u.near, uMetres: { value: METRES } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFuv; varying vec3 vFw; varying vec3 vFn; varying vec2 vLay;\n${kit ? 'attribute vec4 aBay; varying vec3 vFront; varying float vOut;' : 'attribute vec2 uv1;'}`)
      .replace('#include <begin_vertex>', kit
        ? '#include <begin_vertex>\nvFuv = uv + aBay.xy; vLay = vec2((aBay.z + 0.5) / 64.0, aBay.w); vFw = (instanceMatrix * vec4(position, 1.0)).xyz; vFn = mat3(instanceMatrix) * normal; vFront = normalize(instanceMatrix[2].xyz); vOut = position.z;'
        : '#include <begin_vertex>\nvFuv = uv * 64.0; vLay = vec2(uv1.x, 1.0 - uv1.y); vFw = (modelMatrix * vec4(position, 1.0)).xyz; vFn = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, 0.07, gGlass > 0.75 ? 1.0 : 0.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gGlass > 0.75 ? (lay == 5.0 ? 0.72 : lay < 8.5 ? 0.38 : 0.12) : 0.0;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(wT * tn.x + wB * tn.y + wN * tn.z, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gOpen; reflectedLight.indirectSpecular *= gOpen;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #if defined(CITY_CUT) && defined(ALPHA_TO_COVERAGE)
        diffuseColor.a = gCut;
        #endif
        if (gBulb > 0.5) totalEmissiveRadiance += vColor.rgb * (0.35 + uNight * 5.5);
        else if (uNight > 0.01 && gGlass > 0.25) {
          bool street = lay > 8.5 && lay < 16.5; vec2 cell = street ? vec2(floor(vFuv.x * 3.0), 7.0) : floor(vFuv * 3.0);
          float rnd = fh(cell * 0.137 + floor(vLay.y * 31.0 + 0.5) * 0.231), lit = lay == 18.0 || lay > 19.5 ? 1.0 : street ? step(rnd, 0.86) : step(rnd, 0.46);
          vec3 warm = mix(vec3(1.0, 0.62, 0.27), vec3(1.0, 0.84, 0.62), step(0.72, fract(rnd * 17.3)));
          totalEmissiveRadiance += base * (1.0 + 2.2 * gRoom) * warm * lit * uNight * (gGlass > 0.75 ? (street ? 2.3 : 2.9) : 0.95);
        }
        if (uNight > 0.01) totalEmissiveRadiance += base * vec3(1.0, 0.72, 0.42) * uNight * (0.015 + 0.09 * smoothstep(11.0, 0.0, vFw.y)) * (0.55 + 0.9 * smoothstep(0.35, 0.7, fn(vFw.xz * 0.055)));   // street lighting, without a single lamp to compute
        ${lite ? LITE_GLASS : ''}`);
  };
  m.customProgramCacheKey = () => `oujda_city_v11_${part}`;
  return m;
}

/** Shadow pass for tiles with cut-out layers, so railings and bougainvillea cast their real pattern. */
export function createCityDepthMaterial(tex: CityTextures, near?: { value: THREE.Vector4 }): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSheetC = { value: near ? tex.sheetData : tex.sheetColor }; if (near) s.uniforms.uNear = near;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#ifndef USE_UV\nattribute vec2 uv1;\n#endif\nvarying vec2 vCu; varying float vCl; varying vec3 vCw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = uv * 64.0; vCl = uv1.x; vCw = (modelMatrix * vec4(position, 1.0)).xyz; if (uv1.y > 0.5) vCw.x = 1e6;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uSheetC; uniform vec4 uNear; varying vec2 vCu; varying float vCl; varying vec3 vCw;')
      .replace('#include <map_fragment>', near ? '#include <map_fragment>\n{ float l = floor(vCl * 64.0); if (l < 16.5 && distance(vCw.xz, uNear.xy) < (l > 8.5 && l < 13.5 ? uNear.w : uNear.z) && texture(uSheetC, vec3(vCu, l)).b * 1.1 - 0.8 < -0.035) discard; }' : '#include <map_fragment>\n{ float l = floor(vCl * 64.0); if ((l == 17.0 || l == 19.0 || l == 21.0 || l == 22.0) && texture(uSheetC, vec3(vCu, l)).a < 0.4) discard; }');
  };
  m.customProgramCacheKey = () => (near ? 'oujda_depth_holes2' : 'oujda_depth_v3');
  return m;
}
