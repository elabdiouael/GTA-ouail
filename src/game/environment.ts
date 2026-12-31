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
