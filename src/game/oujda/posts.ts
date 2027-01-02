/** Trunks, lamp posts and fountains as round obstacles, hashed by place. Pure code. */
import type { PushResult } from './polygonColliders';
import type { OujdaCityFile } from './oujdaWorld';

const CELL = 12, key = (x: number, z: number) => (Math.floor(x / CELL) + 8192) * 16384 + Math.floor(z / CELL) + 8192;
/** trunk radius by kind of tree, as in the props file */
const TRUNK = [0.2, 0.32, 0.25, 0.2, 0.24, 0.26, 0.14, 0.2, 0.28], LAMP = [0.13, 0.2, 0.12];

export class Posts {
  private grid = new Map<number, number[]>();
  constructor(f: Pick<OujdaCityFile, 'trees' | 'lamps' | 'fountains'>) {
    for (const [x, z, t, s] of f.trees) this.add(x, z, (TRUNK[t] ?? 0.2) * s);
    for (const [x, z, , k = 0] of f.lamps) if (k < 3) this.add(x, z, LAMP[k]);
    for (const [x, z, r] of f.fountains ?? []) this.add(x, z, r + 0.15);
  }
  private add(x: number, z: number, r: number) {
    const n = Math.ceil(r / CELL - 0.5), seen = new Set<number>();
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) seen.add(key(x + i * CELL, z + j * CELL));
    for (const k of seen) { const l = this.grid.get(k); if (l) l.push(x, z, r); else this.grid.set(k, [x, z, r]); }
  }
  /** Goes on from `out`, which already holds the place after the walls. */
  push(r: number, out: PushResult): PushResult {
    const { x, z } = out, i0 = Math.floor((x - r - 1) / CELL), i1 = Math.floor((x + r + 1) / CELL), j0 = Math.floor((z - r - 1) / CELL), j1 = Math.floor((z + r + 1) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.grid.get((i + 8192) * 16384 + j + 8192); if (!l) continue;
      for (let k = 0; k < l.length; k += 3) {
        const dx = out.x - l[k], dz = out.z - l[k + 1], R = r + l[k + 2], d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
        const d = Math.sqrt(d2) || 1e-4, nx = d2 ? dx / d : 1, nz = d2 ? dz / d : 0, vn = out.vx * nx + out.vz * nz;
        out.x = l[k] + nx * (R + 0.002); out.z = l[k + 1] + nz * (R + 0.002); out.hit = true; out.normalX = nx; out.normalZ = nz;
        if (vn < 0) { out.vx -= nx * vn; out.vz -= nz * vn; out.impact = Math.max(out.impact, -vn); }
      }
    }
    return out;
  }
}
