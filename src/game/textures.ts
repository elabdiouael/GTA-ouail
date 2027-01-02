import * as THREE from 'three';

/** Textures drawn at start-up and shared by many objects. */
export interface ProceduralTextureSet {
  /** soft dark disc under people and cars */
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!, grad = c.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(3, 5, 9, 0.88)');
  grad.addColorStop(0.55, 'rgba(3, 5, 9, 0.45)');
  grad.addColorStop(1, 'rgba(3, 5, 9, 0.0)');
  c.fillStyle = grad;
  c.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(canvas);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  contactShadowMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return { contactShadowMap, dispose: () => contactShadowMap.dispose() };
}
