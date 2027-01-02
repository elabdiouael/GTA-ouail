/** What grows close to the player: flowers, hedges, weeds and the graves of the cemeteries. Ninety thousand of them, kept as packed numbers and turned into instances only nearby. */
import * as THREE from 'three';
import { ownDepth } from '../frame';
import type { OujdaWorld } from './oujdaWorld';

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; shadow?: boolean };
const CELL = 64, KINDS = 10;
/** how far each kind is drawn, as a share of the full radius, and how many at most */
const REACH = [0.62, 0.62, 0.62, 0.62, 1, 0.75, 1.9, 0.8, 0.5, 0.5], MOST = [900, 900, 900, 900, 420, 620, 900, 120, 900, 260];
export const PLANT_NAMES = ['flower0', 'flower1', 'flower2', 'flower3', 'hedge', 'hedgelow', 'grave', 'shrub', 'tuft', 'weed'];

/** plants.bin: how many, then x, z, heading and kind + 16 * size, each as one run of 16-bit numbers */
export function readPlants(buf: ArrayBuffer) {
  const n = new DataView(buf).getInt32(0, true), at = (k: number) => new Int16Array(buf, 4 + k * n * 2, n);
  return { n, x: at(0), z: at(1), yaw: at(2), kind: at(3) };
}

export class PlantField {
  readonly group = new THREE.Group();
  private runs: Map<number, [number, number][]>[] = Array.from({ length: KINDS }, () => new Map());
  private parts: THREE.InstancedMesh[][] = [];
  private y: Float32Array;
  private cx = 1e9; private cz = 1e9;

  constructor(private world: OujdaWorld, private data: ReturnType<typeof readPlants>, get: (name: string) => Part[], private radius: number, shadow: boolean) {
    this.group.matrixAutoUpdate = false; this.y = new Float32Array(data.n).fill(NaN);
    for (let i = 0, from = 0; i <= data.n; i++) {
      if (i < data.n && i > from && this.key(i) === this.key(from) && (data.kind[i] & 15) === (data.kind[from] & 15)) continue;
      if (i > from) { const m = this.runs[data.kind[from] & 15], k = this.key(from), l = m.get(k); if (l) l.push([from, i]); else m.set(k, [[from, i]]); }
      from = i;
    }
    const share = Math.min(1, (radius / 60) ** 2);
    PLANT_NAMES.forEach((name, k) => this.parts.push(get(name).map(({ geometry, material }) => {
      const im = new THREE.InstancedMesh(geometry, material, Math.ceil(MOST[k] * (0.25 + 0.75 * share)));
      im.count = 0; im.frustumCulled = false; im.castShadow = shadow && k > 3 && k < 8; im.receiveShadow = true; im.raycast = () => {}; im.matrixAutoUpdate = false; ownDepth(im); this.group.add(im); return im;
    })));
  }
  private key(i: number) { return (Math.floor(this.data.x[i] / 10 / CELL) + 512) * 1024 + Math.floor((this.data.z[i] / 10 + 2600) / CELL) + 512; }

  update(x: number, z: number, off = false) {
    if (Math.hypot(x - this.cx, z - this.cz) < 6 && this.group.visible === !off) return;
    this.cx = x; this.cz = z; this.group.visible = !off; if (off) return;
    const d = this.data, ci = Math.floor(x / CELL) + 512, cj = Math.floor(z / CELL) + 512;
    for (let k = 0; k < KINDS; k++) {
      const parts = this.parts[k]; if (!parts.length) continue;
      const r = this.radius * REACH[k], r2 = r * r, most = parts[0].instanceMatrix.count, out = parts[0].instanceMatrix.array as Float32Array, span = Math.ceil(r / CELL); let n = 0;
      // the player's own block first, so a crowded garden thins out at its far side
      for (let ring = 0; ring <= span && n < most; ring++) for (let i = -ring; i <= ring && n < most; i++) for (let j = -ring; j <= ring && n < most; j += Math.abs(i) === ring ? 1 : 2 * ring || 1) {
        for (const [a, b] of this.runs[k].get((ci + i) * 1024 + cj + j) ?? []) for (let q = a; q < b && n < most; q++) {
          const px = d.x[q] / 10, pz = d.z[q] / 10 + 2600, e = (px - x) ** 2 + (pz - z) ** 2; if (e > r2) continue;
          let y = this.y[q]; if (Number.isNaN(y)) y = this.y[q] = k < 4 ? 0.17 : this.world.heightAt(px, pz);
          const s = (d.kind[q] >> 4) / 100 * Math.min(1, (r - Math.sqrt(e)) / (r * 0.12)), h = d.yaw[q] / 1000, c = Math.cos(h) * s, sn = Math.sin(h) * s, o = n++ * 16;
          out[o] = c; out[o + 1] = 0; out[o + 2] = -sn; out[o + 3] = 0; out[o + 4] = 0; out[o + 5] = s; out[o + 6] = 0; out[o + 7] = 0; out[o + 8] = sn; out[o + 9] = 0; out[o + 10] = c; out[o + 11] = 0; out[o + 12] = px; out[o + 13] = y; out[o + 14] = pz; out[o + 15] = 1;
        }
      }
      parts.forEach((p, i) => { if (i) (p.instanceMatrix.array as Float32Array).set(out.subarray(0, n * 16)); p.count = n; p.instanceMatrix.clearUpdateRanges(); p.instanceMatrix.addUpdateRange(0, n * 16); p.instanceMatrix.needsUpdate = true; });
    }
  }
}
