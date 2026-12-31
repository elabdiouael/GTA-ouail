/** Soft camera-facing puffs for smoke, dust and spray (one instanced quad per particle). */
import * as THREE from 'three';

function puffTexture(): THREE.CanvasTexture {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d')!, img = g.createImageData(n, n);
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x / n * 2 - 1, dy = y / n * 2 - 1, r = Math.hypot(dx, dy), f = noise(x / 22, y / 22) * 0.55 + noise(x / 10, y / 10) * 0.3 + noise(x / 5, y / 5) * 0.15;
    const a = Math.max(0, Math.min(1, (1 - r) * 1.5)) * Math.max(0, Math.min(1, (f - 0.18 - r * 0.32) * 2.6)), o = (y * n + x) * 4, l = 175 + 80 * f - 40 * dy * -0.6;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.min(255, l); img.data[o + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createPuffMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, opacity: 0.62, depthWrite: false, name: 'puffs' });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `
      float puffSize = length(instanceMatrix[0].xyz), turn = float(gl_InstanceID) * 2.399;
      vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      mvPosition.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * puffSize;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}
