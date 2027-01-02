// Washing over the balcony rails: rugs, sheets, shirts and towels. Places come from laundry.json (tools/oujda/laundry.mjs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CLOTH = [0xe8e4da, 0xb5452c, 0x2f5f9a, 0xd9a441, 0x3d7a5c, 0xf1efe8, 0x8c3f5e, 0x6d8fb3, 0xc9b48c];
/** One cloth folded over a rail at the origin: along x, falling to both sides, with folds. */
function cloth(x0: number, x1: number, drop: number, colour: number, bands: number | null, seed: number): THREE.BufferGeometry {
  const nx = Math.max(3, Math.round((x1 - x0) * 9)), rows = [[-0.07, -drop * 0.45], [-0.045, -0.05], [0, 0.02], [0.045, -0.05], [0.06, -drop * 0.34], [0.065, -drop * 0.67], [0.06, -drop]], pos: number[] = [], col: number[] = [], idx: number[] = [], a = new THREE.Color(colour), b = new THREE.Color(bands ?? colour);
  // every row twice, so that the woven bands keep hard edges
  for (let j = 0; j < rows.length - 1; j++) for (const e of [0, 1]) for (let i = 0; i <= nx; i++) {
    const [z, y] = rows[j + e], t = i / nx, wave = Math.sin(t * (x1 - x0) * 14 + seed) * 0.022 * Math.min(1, -y * 3 + 0.1), c = bands !== null && j % 2 ? b : a, shade = 0.86 + 0.14 * Math.cos(t * (x1 - x0) * 14 + seed);
    pos.push(x0 + (x1 - x0) * t, y + (j === rows.length - 2 && e ? Math.sin(t * 5 + seed) * 0.015 : 0), z + wave * Math.sign(z || 1)); col.push(c.r * shade, c.g * shade, c.b * shade);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < nx; i++) { const o = (j * 2) * (nx + 1) + i, u = o + nx + 1; idx.push(o, u, o + 1, o + 1, u, u + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Three different lines of washing, about 2.6 m wide. */
export function laundryModels(): { geometry: THREE.BufferGeometry; material: THREE.Material; shadow: boolean }[][] {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, name: 'laundry' }), C = CLOTH;
  return [
    [cloth(-1.25, 0.05, 0.95, C[1], C[3], 1), cloth(0.2, 0.62, 0.5, C[5], null, 2), cloth(0.7, 1.2, 0.62, C[2], null, 3)],
    [cloth(-1.2, -0.7, 0.6, C[6], null, 4), cloth(-0.6, -0.15, 0.55, C[7], C[5], 5), cloth(0, 1.15, 0.85, C[0], null, 6)],
    [cloth(-1.1, 0, 0.8, C[4], C[8], 7), cloth(0.1, 0.5, 0.48, C[3], null, 8), cloth(0.58, 0.95, 0.66, C[0], C[2], 9)],
  ].map((l) => [{ geometry: mergeGeometries(l)!, material, shadow: true }]);
}
