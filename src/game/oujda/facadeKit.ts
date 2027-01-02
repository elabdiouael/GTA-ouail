/**
 * Modelled windows, doors and shop fronts for every wall around the player. Further away the same facades are pictures on flat
 * walls (cityMaterial.ts); inside the ring `near` the recesses are cut out of that picture and these instances stand in them.
 */
import * as THREE from 'three';

const TILE = 264, CELL = 32, BAY = 3.2;
/** sheets 0-8 are upper floors (3 bays x 3 storeys), 9-16 street level (3 bays) */
const UPPER = 9;

export interface Facades {
  n: number;
  /** ends of the wall, left to right as seen from the street */
  ax: Float32Array; az: Float32Array; ex: Float32Array; ez: Float32Array;
  y: Float32Array; storey: Float32Array;
  floors: Uint8Array; sheet: Uint8Array; first: Uint8Array; bays: Uint8Array; seed: Uint8Array; tint: Uint8Array;
  grid: Map<number, number[]>;
}
const key = (i: number, j: number) => (i + 512) * 2048 + j + 512;

/** facades.bin: int32 count, int16 [8][n], uint8 [9][n] (tools/oujda/build_city.py) */
export function readFacades(buf: ArrayBuffer): Facades {
  const n = new Int32Array(buf.slice(0, 4))[0], s = new Int16Array(buf.slice(4, 4 + n * 16)), b = new Uint8Array(buf, 4 + n * 16, n * 9), col = (k: number) => b.subarray(k * n, (k + 1) * n);
  const f: Facades = { n, ax: new Float32Array(n), az: new Float32Array(n), ex: new Float32Array(n), ez: new Float32Array(n), y: new Float32Array(n), storey: new Float32Array(n), floors: col(0), sheet: col(1), first: col(2), bays: col(3), seed: col(7), tint: new Uint8Array(n * 3), grid: new Map() };
  for (let i = 0; i < n; i++) {
    const tx = s[i] * TILE, tz = s[n + i] * TILE;
    f.ax[i] = tx + s[2 * n + i] / 64; f.az[i] = tz + s[3 * n + i] / 64; f.ex[i] = tx + s[4 * n + i] / 64; f.ez[i] = tz + s[5 * n + i] / 64; f.y[i] = s[6 * n + i] / 100; f.storey[i] = s[7 * n + i] / 100;
    for (let c = 0; c < 3; c++) f.tint[i * 3 + c] = b[(4 + c) * n + i];
    const len = Math.hypot(f.ex[i] - f.ax[i], f.ez[i] - f.az[i]), steps = Math.ceil(len / (CELL / 2)); let last = -1;
    for (let k = 0; k <= steps; k++) { const t = steps ? k / steps : 0, q = key(Math.floor((f.ax[i] + (f.ex[i] - f.ax[i]) * t) / CELL), Math.floor((f.az[i] + (f.ez[i] - f.az[i]) * t) / CELL)); if (q === last) continue; last = q; const l = f.grid.get(q); if (!l) f.grid.set(q, [i]); else if (l[l.length - 1] !== i) l.push(i); }
  }
  return f;
}
/** Walls with at least one end in the squares around a point. */
export function wallsNear(f: Facades, x: number, z: number, r: number): number[] {
  const out = new Set<number>(), i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const w of f.grid.get(key(i, j)) ?? []) out.add(w);
  return [...out];
}

interface Kind { mesh: THREE.InstancedMesh; bay: THREE.InstancedBufferAttribute; n: number }
const srgb = (v: number) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);

export class FacadeKit {
  readonly group = new THREE.Group();
  private kinds = new Map<number, Kind>();
  private x = 1e9; private z = 1e9;
  constructor(readonly facades: Facades, src: THREE.Object3D, private material: THREE.Material, readonly near: THREE.Vector4, public radius: number, public shops = radius) {
    this.group.name = 'facade_kit'; this.group.matrixAutoUpdate = false;
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const [what, ...at] = (m.name || m.parent?.name || '').split('_'); if (what !== 'k') return;          // door leaves and panes: interiors.ts
      const [sheet, b, f] = at.map(Number), g = new THREE.BufferGeometry();
      for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) { const a = m.geometry.getAttribute(k), v = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) v[i * n + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(v, n)); }
      g.setIndex(m.geometry.index); g.applyMatrix4(m.matrixWorld);
      this.addKind(sheet * 9 + b * 3 + f, g);
    });
  }
  private addKind(id: number, g: THREE.BufferGeometry) {
    const mesh = new THREE.InstancedMesh(g, this.material, 1); mesh.visible = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.raycast = () => {}; mesh.name = `kit_${id}`;
    this.kinds.set(id, { mesh, bay: null as unknown as THREE.InstancedBufferAttribute, n: 0 }); this.room(this.kinds.get(id)!, 8); this.group.add(mesh);
  }
  /** space for more instances */
  private room(k: Kind, max: number) {
    const old = k.mesh; k.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(max * 16), 16); k.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    k.bay = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); old.geometry.setAttribute('aBay', k.bay);
  }
  /** Sets the modelled bays around a point; true when they changed. */
  update(x: number, z: number, high: boolean): boolean {
    if (high) { if (this.near.z > 0) { this.near.z = 0; this.x = 1e9; for (const k of this.kinds.values()) k.mesh.visible = false; return true; } return false; }
    if (Math.hypot(x - this.x, z - this.z) < 3) return false;
    this.x = x; this.z = z; this.near.set(x, z, this.radius, this.shops);
    const f = this.facades, lists = new Map<number, number[]>(), R = this.radius + 2.6, S = this.shops + 2.6;
    for (const w of wallsNear(f, x, z, R)) {
      const dx = f.ex[w] - f.ax[w], dz = f.ez[w] - f.az[w], len = Math.hypot(dx, dz), n = f.bays[w], up = f.sheet[w] < UPPER;
      if (((x - f.ax[w]) * -dz + (z - f.az[w]) * dx) / len < -3.5) continue;               // seen from behind
      for (let b = 0; b < n; b++) {
        const t = (b + 0.5) / n, cx = f.ax[w] + dx * t, cz = f.az[w] + dz * t; if ((cx - x) ** 2 + (cz - z) ** 2 > (f.sheet[w] > 8 && f.sheet[w] < 14 ? S * S : R * R)) continue;
        const q = f.first[w] + b;
        for (let l = 0; l < f.floors[w]; l++) { const id = f.sheet[w] * 9 + (q % 3) * 3 + (up ? l % 3 : 0), list = lists.get(id); if (list) list.push(w, b, l); else lists.set(id, [w, b, l]); }
      }
    }
    for (const [id, k] of this.kinds) {
      const list = lists.get(id), n = list ? list.length / 3 : 0; k.mesh.count = n; k.mesh.visible = n > 0; if (!list) continue;
      if (n > k.bay.count) this.room(k, Math.ceil(n * 1.5));
      const M = k.mesh.instanceMatrix.array as Float32Array, C = k.mesh.instanceColor!.array as Float32Array, A = k.bay.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const w = list[i * 3], b = list[i * 3 + 1], l = list[i * 3 + 2], dx = f.ex[w] - f.ax[w], dz = f.ez[w] - f.az[w], nb = f.bays[w], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, sx = len / nb / BAY, upper = f.sheet[w] < UPPER, sy = f.storey[w] / (upper ? 3.1 : 4), o = i * 16, q = f.first[w] + b;
        M[o] = ux * sx; M[o + 1] = 0; M[o + 2] = uz * sx; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sy; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = -uz; M[o + 9] = 0; M[o + 10] = ux; M[o + 11] = 0;
        M[o + 12] = f.ax[w] + (dx * b) / nb; M[o + 13] = f.y[w] + l * f.storey[w]; M[o + 14] = f.az[w] + (dz * b) / nb; M[o + 15] = 1;
        for (let c = 0; c < 3; c++) C[i * 3 + c] = srgb(f.tint[w * 3 + c] / 200);
        A[i * 4] = Math.floor(q / 3); A[i * 4 + 1] = Math.floor(l / 3); A[i * 4 + 2] = f.sheet[w]; A[i * 4 + 3] = f.seed[w] / 31;
      }
      k.mesh.instanceMatrix.needsUpdate = true; k.mesh.instanceColor!.needsUpdate = true; k.bay.needsUpdate = true;
    }
    return true;
  }
}
