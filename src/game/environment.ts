/** Image based lighting from photographed panoramas (CC0, Poly Haven), one per time of day. */
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { TimeOfDay } from './types';

const cache = new Map<TimeOfDay, Promise<THREE.Texture | null>>();

export function loadEnvironment(renderer: THREE.WebGLRenderer, tod: TimeOfDay): Promise<THREE.Texture | null> {
  let p = cache.get(tod);
  if (!p) {
    p = new HDRLoader().loadAsync(`/world/env/${tod}.hdr`).then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      const gen = new THREE.PMREMGenerator(renderer), env = gen.fromEquirectangular(t).texture;
      t.dispose(); gen.dispose();
      return env;
    }).catch((e) => { console.warn('Panorama skipped', e); cache.delete(tod); return null; });
    cache.set(tod, p);
  }
  return p;
}
/** The render targets belong to one renderer; call when it goes away. */
export function disposeEnvironments() { for (const p of cache.values()) void p.then((t) => t?.dispose()); cache.clear(); }

/** The skies on screen (CC0, Poly Haven; made by tools/env/sky.py): where the sun stands in the picture (0..1 across), the colour of the haze at the horizon (sRGB), how bright the disc of the sun is. */
const SKIES: Record<TimeOfDay, { sun: number; haze: [number, number, number]; disc: number }> = {
  golden: { sun: 0.601, haze: [196, 208, 214], disc: 1 }, noon: { sun: 0.593, haze: [166, 180, 200], disc: 1 }, sunset: { sun: 0.601, haze: [205, 186, 158], disc: 0.6 }, night: { sun: 0.601, haze: [21, 30, 53], disc: 0 },
};

/** The light that comes out as the given sRGB colour after the ACES curve of three at this exposure. */
export function undevelop(rgb: readonly [number, number, number], exposure: number, out = new THREE.Color()): THREE.Color {
  const [r, g, b] = rgb.map((v) => { const s = Math.min(0.965, new THREE.Color().setRGB(v / 255, 0, 0, THREE.SRGBColorSpace).r); return s; });
  const y = [0.643038 * r + 0.311187 * g + 0.045775 * b, 0.059269 * r + 0.931436 * g + 0.009295 * b, 0.005962 * r + 0.063929 * g + 0.930118 * b];
  const v = y.map((q) => { const a = 1 - 0.983729 * q, m = 0.0245786 - 0.432951 * q, k = -(0.000090537 + 0.238081 * q); return (-m + Math.sqrt(Math.max(0, m * m - 4 * a * k))) / (2 * a); }), e = 0.6 / exposure;
  return out.setRGB(Math.max(0, 1.764741 * v[0] - 0.675778 * v[1] - 0.088963 * v[2]) * e, Math.max(0, -0.147028 * v[0] + 1.160251 * v[1] - 0.013223 * v[2]) * e, Math.max(0, -0.036337 * v[0] - 0.162436 * v[1] + 1.198773 * v[2]) * e);
}

export interface SkyUniforms { uPhoto: { value: THREE.Texture | null }; uHas: { value: number }; uTurn: { value: number }; uHaze: { value: THREE.Color }; uExposure: { value: number }; uDisc: { value: number }; sunDir: { value: THREE.Vector3 } }
/** Puts the photographed sky on the dome, its sun where the light comes from, and the haze over the city in the colour of its horizon. */
export async function hangSky(u: SkyUniforms, scene: THREE.Scene, tod: TimeOfDay, exposure: number, small: boolean, current: () => boolean) {
  const k = SKIES[tod]; u.uHas.value = 0;
  const t = await new THREE.TextureLoader().loadAsync(`/world/env/${tod}${small ? '_half' : ''}.webp`).catch(() => null);
  if (!t) return; if (!current()) { t.dispose(); return; }
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
  u.uPhoto.value?.dispose(); u.uPhoto.value = t; u.uTurn.value = k.sun + Math.atan2(u.sunDir.value.x, u.sunDir.value.z) / (Math.PI * 2); u.uDisc.value = k.disc; u.uExposure.value = exposure; undevelop(k.haze, exposure, u.uHaze.value); u.uHas.value = 1;
  if (scene.fog) scene.fog.color.copy(u.uHaze.value);
}
