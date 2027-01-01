import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import type { Quality } from './quality';
import { GraphicsSettings } from './types';

export const REALISTIC_GRAPHICS_DEFAULTS: GraphicsSettings = {
  bloom: true,
  volumetricLight: true,
  interiorMapping: true,
  planarReflections: false,
  wetRoad: true,
  dof: false,
  motionBlur: true,
  exposure: 0.96,
};

interface AsphaltPbrMaps {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedAsphaltMaps: AsphaltPbrMaps | null = null;

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2d(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2d(x0, y0);
  const b = hash2d(x1, y0);
  const c = hash2d(x0, y1);
  const d = hash2d(x1, y1);

  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}

function fbmTileable(u: number, v: number, baseFreq: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  for (let oct = 0; oct < 4; oct++) {
    sum += valueNoise2d(u * freq, v * freq, freq) * amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum;
}

function getRealisticAsphaltMaps(maxAnisotropy: number): AsphaltPbrMaps {
  if (cachedAsphaltMaps) return cachedAsphaltMaps;

  const size = 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macroPuddle = fbmTileable(u, v, 4);
      const mediumDamp = fbmTileable(u + 0.37, v + 0.19, 10);
      const microGrain = hash2d(x * 1.3, y * 1.7);

      // Soft organic rain puddles (smooth transition — no harsh rectangular mirror cuts)
      const puddleMask = Math.max(0, Math.min(1, (macroPuddle - 0.56) * 5.2));
      const dampMask = Math.max(0, Math.min(1, (mediumDamp - 0.42) * 2.2));

      // Dry asphalt ~0.88 roughness, damp ~0.48, puddle core ~0.12
      const dryRough = 0.84 + microGrain * 0.12;
      const dampRough = dryRough * (1 - dampMask * 0.38);
      const finalRough = dampRough * (1 - puddleMask) + (0.1 + microGrain * 0.04) * puddleMask;
      const rByte = Math.round(Math.max(18, Math.min(248, finalRough * 255)));

      rImg.data[idx] = rByte;
      rImg.data[idx + 1] = rByte;
      rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;

      // Smooth puddles flatten asphalt grain for realistic wet sheen
      const grainHeight = (0.35 + microGrain * 0.55 + mediumDamp * 0.1) * (1 - puddleMask * 0.88);
      const bByte = Math.round(Math.max(0, Math.min(255, grainHeight * 255)));
      bImg.data[idx] = bByte;
      bImg.data[idx + 1] = bByte;
      bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;
    }
  }

  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const configureTex = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(16, maxAnisotropy);
    tex.needsUpdate = true;
    return tex;
  };

  cachedAsphaltMaps = {
    roughnessMap: configureTex(roughCanvas),
    bumpMap: configureTex(bumpCanvas),
  };
  return cachedAsphaltMaps;
}

function isBrokenRoadReflector(obj: THREE.Object3D): boolean {
  const anyObj = obj as THREE.Object3D & { isReflector?: boolean };
  const mesh = obj instanceof THREE.Mesh ? obj : null;
  if (!mesh) return false;

  const mat = mesh.material;
  const hasReflectorUniforms =
    mat instanceof THREE.ShaderMaterial &&
    Boolean(mat.uniforms && 'tDiffuse' in mat.uniforms && 'textureMatrix' in mat.uniforms);

  if (!anyObj.isReflector && !hasReflectorUniforms) {
    return false;
  }

  // Only target road/ground-level reflectors (leave deep ocean/water untouched)
  const worldPos = new THREE.Vector3();
  mesh.getWorldPosition(worldPos);
  return worldPos.y > -0.45 && worldPos.y < 1.2;
}

function isRoadSurfaceMesh(mesh: THREE.Mesh): boolean {
  const name = `${mesh.name} ${mesh.parent?.name ?? ''}`.toLowerCase();
  if (/road|asphalt|street|boulevard|avenue|highway|lane|crosswalk|pavement/.test(name)) {
    return true;
  }
  const box = new THREE.Box3().setFromObject(mesh);
  const size = new THREE.Vector3();
  box.getSize(size);
  // Flat wide ground strip right at street level y ~ 0
  return (
    size.y < 0.35 &&
    box.min.y > -0.35 &&
    box.max.y < 0.35 &&
    Math.max(size.x, size.z) > 18 &&
    Math.min(size.x, size.z) > 5
  );
}

export function applyShadowQuality(sunLight: THREE.DirectionalLight, q: Quality) {
  sunLight.castShadow = q.shadow > 0;
  if (!q.shadow) return;
  sunLight.shadow.mapSize.set(q.shadow, q.shadow);
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.032 * Math.max(1, (q.shadowArea / 95) * (2048 / q.shadow));
  const cam = sunLight.shadow.camera;
  cam.left = cam.bottom = -q.shadowArea; cam.right = cam.top = q.shadowArea; cam.near = 1; cam.far = 360;
  cam.updateProjectionMatrix();
  sunLight.shadow.map?.dispose(); sunLight.shadow.map = null;
}

export function applySceneRealismPass(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  sunLight: THREE.DirectionalLight,
  graphics: GraphicsSettings,
  quality: Quality
) {
  const maxAniso = Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy());
  const asphaltMaps = getRealisticAsphaltMaps(maxAniso);

  // Crisp shadows without acne or washed-out edges
  applyShadowQuality(sunLight, quality);

  scene.traverse((obj) => {
    // 1. Neutralize harsh rectangular mirror planes cutting across the boulevard
    if (isBrokenRoadReflector(obj)) {
      obj.userData.__isRoadReflector = true;
      obj.visible = false;
      return;
    }

    if (!(obj instanceof THREE.Mesh)) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const roadSurface = isRoadSurfaceMesh(obj);

    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

      if (mat.map) {
        mat.map.anisotropy = maxAniso;
        mat.map.needsUpdate = true;
      }
      if (mat.normalMap) mat.normalMap.anisotropy = maxAniso;
      if (mat.roughnessMap) mat.roughnessMap.anisotropy = maxAniso;
      if (mat.bumpMap) mat.bumpMap.anisotropy = maxAniso;

      // Prevent harsh white bloom blobs on streetlamps/billboards
      if (mat.emissiveIntensity > 2.0 && !/brake|siren|headlight|beacon/i.test(mat.name)) {
        mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 1.55);
      }

      if (roadSurface && !obj.userData.__roadPolished) {
        obj.userData.__roadPolished = true;
        obj.receiveShadow = true;

        // Deepen washed-out grey cardboard roads into realistic dark tarmac
        const hsl = { h: 0, s: 0, l: 0 };
        mat.color.getHSL(hsl);
        if (hsl.l > 0.28 && hsl.s < 0.22) {
          mat.color.setHSL(hsl.h, hsl.s, Math.max(0.16, hsl.l * 0.68));
        }

        if (!mat.roughnessMap) {
          mat.roughnessMap = asphaltMaps.roughnessMap;
        }
        if (!mat.bumpMap && !mat.normalMap) {
          mat.bumpMap = asphaltMaps.bumpMap;
          mat.bumpScale = 0.045;
        }
        mat.roughness = graphics.wetRoad ? 0.62 : 0.9;
        mat.metalness = graphics.wetRoad ? 0.08 : 0.02;
        mat.envMapIntensity = graphics.wetRoad ? 1.15 : 0.55;
      } else if (!roadSurface) {
        // Reduce excessive plastic shine on buildings & props
        if (mat.metalness < 0.3 && mat.roughness < 0.35 && !/glass|window|water|paint|chrome/i.test(mat.name)) {
          mat.roughness = Math.max(mat.roughness, 0.55);
        }
        if (mat.envMapIntensity > 1.35) {
          mat.envMapIntensity = 1.15;
        }
      }

      mat.needsUpdate = true;
    }
  });

  // Push distance fog slightly back so nearby skyscrapers look crisp instead of milky
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.near = Math.max(scene.fog.near, 110);
    scene.fog.far = Math.max(scene.fog.far, 780);
  } else if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.density = Math.min(scene.fog.density, 0.00145);
  }
}

export function syncRealismGraphicsState(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  graphics: GraphicsSettings,
  bloomPass: UnrealBloomPass | null,
  bokehPass: BokehPass | null
) {
  renderer.toneMappingExposure = graphics.exposure;

  // Keep broken rectangular road mirror disabled; drive organic wet reflections via road roughness
  scene.traverse((obj) => {
    if (obj.userData.__isRoadReflector) {
      obj.visible = false;
      return;
    }
    if (obj instanceof THREE.Mesh && obj.userData.__roadPolished) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        const wetBoost = graphics.wetRoad || graphics.planarReflections;
        mat.roughness = wetBoost ? 0.58 : 0.9;
        mat.metalness = wetBoost ? 0.1 : 0.02;
        mat.envMapIntensity = wetBoost ? 1.2 : 0.5;
        mat.needsUpdate = true;
      }
    }
  });

  if (bloomPass) {
    bloomPass.enabled = graphics.bloom;
    // Cinema bloom: only bright emissive LEDs, neons & sun highlights glow
    bloomPass.strength = 0.22;
    bloomPass.radius = 0.45;
    bloomPass.threshold = 1.9;
  }

  if (bokehPass) {
    bokehPass.enabled = graphics.dof;
    const uniforms = bokehPass.uniforms as Record<string, { value: number }>;
    if (uniforms['aperture']) uniforms['aperture'].value = 0.000032;
    if (uniforms['maxblur']) uniforms['maxblur'].value = 0.0022;
  }
}

export function disposeRealismMaps() {
  if (!cachedAsphaltMaps) return;
  cachedAsphaltMaps.roughnessMap.dispose();
  cachedAsphaltMaps.bumpMap.dispose();
  cachedAsphaltMaps = null;
}