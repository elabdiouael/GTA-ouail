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
  const [fc, fd, fm, mc, md] = await Promise.all(['facade_color', 'facade_data', 'facade_mask', 'material_color', 'material_data'].map((n) => bitmap(`${base}${n}.webp`)));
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
    return t;
  };
  const cut = new Set([17, 19, 21, 22]);                       // railing, seats, vines, net carry coverage in alpha
  const out = {
    sheetColor: await build(fc, SHEETS, true, (m, i, p) => (cut.has(i) ? m[p + 2] : m[p]), fm),
    sheetData: await build(fd, SHEETS, false, (m, _i, p) => m[p + 1], fm),
    scanColor: await build(mc, SCANS, true), scanData: await build(md, SCANS, false),
  };
  [fc, fd, fm, mc, md].forEach((b) => b.close());
  return out;
}

export interface CityUniforms { night: { value: number }; sun: { value: THREE.Vector3 } }

const HEAD = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uSheetC, uSheetD, uScanC, uScanD; uniform float uNight; uniform vec3 uSun; uniform float uMetres[${SCANS}];
  varying vec2 vFuv; varying vec2 vLay; varying vec3 vFw; varying vec3 vFn;
  float fh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(fh(i), fh(i+vec2(1,0)), f.x), mix(fh(i+vec2(0,1)), fh(i+vec2(1,1)), f.x), f.y); }
  float gSun = 1.0;
  float strip(float s, float hw, float w) { w = max(w, 1e-4); return clamp((hw - abs(s)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / w); }
  const float D0 = 0.8, DS = 1.1;                              // depth texture -> metres: d * DS - D0
`;
const COLOR = /* glsl */ `
  float lay = floor(vLay.x * 64.0);
  vec3 wN = normalize(vFn) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 wT = abs(wN.y) < 0.92 ? normalize(cross(vec3(0.0, 1.0, 0.0), wN)) : vec3(1.0, 0.0, 0.0), wB = cross(wN, wT);
  vec3 tn = vec3(0.0, 0.0, 1.0); float gRough = 0.9, gGlass = 0.0, gBulb = 0.0; vec3 base;
  float camD = length(cameraPosition - vFw);
  float macro = mix(fn(vFw.xz * 0.043 + vFw.y * 0.05), fn(vFw.xz * 0.31 + vFw.y * 0.27), 0.45);
  vec2 sUv = vFuv;
  if (lay < 31.5) {
    vec2 dx = dFdx(vFuv), dy = dFdy(vFuv);
    #ifdef CITY_RELIEF
    float upper = lay < 8.5 ? 9.3 : lay == 18.0 ? 9.6 : 4.0;
    if (lay < 16.5 && camD < 85.0) {
      vec2 scale = vec2(9.6, upper); vec3 V = cameraPosition - vFw; vec3 vt = normalize(vec3(dot(V, wT), dot(V, wB), dot(V, wN))); float shallow = lay < 8.5 ? 0.6 : 0.38, flatten = smoothstep(0.08, 0.5, vt.z); vt.z = max(vt.z, 0.2);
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
    vec4 c = textureGrad(uSheetC, vec3(sUv, lay), dx, dy), d = textureGrad(uSheetD, vec3(sUv, lay), dx, dy);
    bool cutout = lay == 17.0 || lay == 19.0 || lay == 21.0 || lay == 22.0;
    if (cutout) { if (c.a < (lay == 22.0 ? 0.36 : camD > 30.0 ? 0.22 : 0.42)) discard; c.a = 0.0; }
    vec2 pu = vec2(dot(vFw, wT), dot(vFw, wB)); vec3 pl = texture(uScanC, vec3(pu / 2.0, 0.0)).rgb, pd = texture(uScanD, vec3(pu / 2.0, 0.0)).rgb; vec3 wide = texture(uScanC, vec3(pu / 9.0, 3.0)).rgb;
    vec3 wall = vColor.rgb * pl * (0.72 + 0.36 * wide) * (0.88 + 0.22 * macro);
    float foot = smoothstep(1.1, 0.0, vFw.y + 0.5 * fn(vec2(pu.x * 1.7, 3.0))); wall *= mix(vec3(1.0), vec3(0.66, 0.60, 0.53), foot * 0.65);
    base = lay == 19.0 || lay == 22.0 ? c.rgb * vColor.rgb : c.rgb * mix(vec3(1.0), wall, c.a);
    tn.xy = d.rg * 2.0 - 1.0 + (pd.rg * 2.0 - 1.0) * c.a; tn.z = sqrt(max(0.05, 1.0 - dot(tn.xy, tn.xy)));
    if (cutout && lay != 19.0) tn = vec3(0.0, 0.0, 1.0);
    gGlass = d.a; gRough = mix(lay == 21.0 ? 0.95 : 0.62, pd.b, c.a);
  } else if (lay > 60.5 && lay < 61.5) { base = vColor.rgb; gBulb = 1.0; }
  else {
    float k = lay > 62.5 ? 9.0 : lay > 61.5 ? 19.0 : lay > 59.5 ? 5.0 : lay - 32.0; vec2 p = vec2(dot(vFw, wT), dot(vFw, wB)); vec2 q = p / uMetres[int(k + 0.5)];
    vec3 c = texture(uScanC, vec3(q, k)).rgb, d = texture(uScanD, vec3(q, k)).rgb;
    bool loose = k == 6.0 || (k > 8.5 && k < 12.5) || k == 18.0 || k == 0.0 || k == 5.0;
    if (loose) {                                                 // a second, turned copy hides the repeat
      vec2 q2 = mat2(0.788, 0.616, -0.616, 0.788) * q * 0.71 + 0.37; float w = smoothstep(0.38, 0.62, fn(p * 0.23) * 0.65 + fn(p * 0.9) * 0.35);
      vec3 d2 = texture(uScanD, vec3(q2, k)).rgb; d2.rg = (mat2(0.788, -0.616, 0.616, 0.788) * (d2.rg * 2.0 - 1.0)) * 0.5 + 0.5; c = mix(c, texture(uScanC, vec3(q2, k)).rgb, w); d = mix(d, d2, w);
    }
    if (lay > 59.5 && lay < 60.5) { float s = mod(floor(vFuv.x + 0.001), 2.0), chip = smoothstep(0.30, 0.42, fn(vFw.xz * 5.0) * 0.6 + fn(vFw.xz * 17.0) * 0.4); c *= mix(vec3(0.62, 0.60, 0.56), s > 0.5 ? vec3(0.62, 0.035, 0.03) : vec3(0.86, 0.85, 0.81), chip); }
    base = c * vColor.rgb * (0.84 + 0.30 * macro);
    if (k == 6.0) { float seam = fn(vFw.xz * 0.06); base *= 0.86 + 0.26 * smoothstep(0.35, 0.65, seam); }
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
    if (k == 6.0) gRough = mix(0.80, 0.97, d.b); if (k == 9.0) gRough = 0.95; if (k == 14.0) gRough = 0.28;
  }
  diffuseColor.rgb = base;`;

/** Lets the baked relief block the sun inside three's own light loop. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gSun;');

export function createCityMaterial(tex: CityTextures, u: CityUniforms, relief: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide, name: 'oujda_city' });
  m.shadowSide = THREE.BackSide;
  if (relief) m.defines = { ...m.defines, CITY_RELIEF: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSheetC: { value: tex.sheetColor }, uSheetD: { value: tex.sheetData }, uScanC: { value: tex.scanColor }, uScanD: { value: tex.scanData }, uNight: u.night, uSun: u.sun, uMetres: { value: METRES } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying vec2 vFuv; varying vec3 vFw; varying vec3 vFn; varying vec2 vLay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFuv = uv * 64.0; vLay = uv1; vFw = (modelMatrix * vec4(position, 1.0)).xyz; vFn = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, 0.07, gGlass > 0.75 ? 1.0 : 0.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gGlass > 0.75 ? (lay == 5.0 ? 0.72 : lay < 8.5 ? 0.38 : 0.12) : 0.0;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(wT * tn.x + wB * tn.y + wN * tn.z, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        if (gBulb > 0.5) totalEmissiveRadiance += vColor.rgb * (0.35 + uNight * 5.5);
        else if (uNight > 0.01 && gGlass > 0.25) {
          bool street = lay > 8.5 && lay < 16.5; vec2 cell = street ? vec2(floor(vFuv.x * 3.0), 7.0) : floor(vFuv * 3.0);
          float rnd = fh(cell * 0.137 + floor(vLay.y * 31.0 + 0.5) * 0.231), lit = lay == 18.0 || lay > 19.5 ? 1.0 : street ? step(rnd, 0.86) : step(rnd, 0.46);
          vec3 warm = mix(vec3(1.0, 0.62, 0.27), vec3(1.0, 0.84, 0.62), step(0.72, fract(rnd * 17.3)));
          totalEmissiveRadiance += base * warm * lit * uNight * (gGlass > 0.75 ? (street ? 2.3 : 2.9) : 0.95);
        }`);
  };
  m.customProgramCacheKey = () => `oujda_city_v2_${relief}`;
  return m;
}

/** Shadow pass for tiles with cut-out layers, so railings and bougainvillea cast their real pattern. */
export function createCityDepthMaterial(tex: CityTextures): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSheetC = { value: tex.sheetColor };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#ifndef USE_UV\nattribute vec2 uv1;\n#endif\nvarying vec2 vCu; varying float vCl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCu = uv * 64.0; vCl = uv1.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uSheetC; varying vec2 vCu; varying float vCl;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ float l = floor(vCl * 64.0); if ((l == 17.0 || l == 19.0 || l == 21.0 || l == 22.0) && texture(uSheetC, vec3(vCu, l)).a < 0.4) discard; }');
  };
  m.customProgramCacheKey = () => 'oujda_depth_v2';
  return m;
}
