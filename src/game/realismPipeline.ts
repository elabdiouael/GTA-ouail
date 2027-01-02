import * as THREE from 'three';
import type { Quality } from './quality';
import { GraphicsSettings } from './types';

export const REALISTIC_GRAPHICS_DEFAULTS: GraphicsSettings = {
  bloom: true,
  volumetricLight: true,
  dof: false,
  motionBlur: true,
  exposure: 0.96,
};

export function applyShadowQuality(sunLight: THREE.DirectionalLight, q: Quality) {
  sunLight.castShadow = q.shadow > 0;
  if (!q.shadow) return;
  sunLight.shadow.mapSize.set(q.shadow, q.shadow);
  sunLight.shadow.radius = q.soft;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.032 * Math.max(1, (q.shadowArea / 95) * (2048 / q.shadow));
  const cam = sunLight.shadow.camera;
  cam.left = cam.bottom = -q.shadowArea; cam.right = cam.top = q.shadowArea; cam.near = 1; cam.far = 360;
  cam.updateProjectionMatrix();
  sunLight.shadow.map?.dispose(); sunLight.shadow.map = null;
}

/** How thick the haze is: what the class no longer draws has to be lost in it, otherwise whole blocks pop up at the edge. */
export const hazeFor = (q: Quality, wanted: number) => Math.max(wanted, 1.13 / q.blocks);

/** Shadow set-up, haze, and a tamer look for cars and people: no mirror-like plastic, no glowing blobs. */
export function applySceneRealismPass(scene: THREE.Scene, sunLight: THREE.DirectionalLight, quality: Quality) {
  applyShadowQuality(sunLight, quality);
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.emissiveIntensity > 2 && !/brake|siren|headlight|beacon/i.test(mat.name)) mat.emissiveIntensity = 1.55;
      if (mat.metalness < 0.3 && mat.roughness < 0.35 && !/glass|window|paint|chrome/i.test(mat.name)) mat.roughness = 0.55;
      if (mat.envMapIntensity > 1.35) mat.envMapIntensity = 1.15;
    }
  });
  if (scene.fog instanceof THREE.FogExp2) scene.fog.density = hazeFor(quality, scene.fog.density);
}
