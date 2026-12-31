/** Spatially hashed building footprints: circle push-out, point and segment tests. Pure code. */
const CELL = 24;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export interface PushResult { x: number; z: number; vx: number; vz: number; hit: boolean; normalX: number; normalZ: number; impact: number }

export class PolygonColliders {
  readonly polys: { h: number; p: Float32Array; x0: number; z0: number; x1: number; z1: number }[] = [];
  private grid = new Map<number, number[]>();

  /** src rows: [height, x, z, x, z, ...] */
  add(src: number[]) {
    const p = new Float32Array(src.slice(1));
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    const id = this.polys.push({ h: src[0], p, x0, z0, x1, z1 }) - 1;
    for (let i = Math.floor((x0 - 3) / CELL); i <= Math.floor((x1 + 3) / CELL); i++) for (let j = Math.floor((z0 - 3) / CELL); j <= Math.floor((z1 + 3) / CELL); j++) {
      const k = key(i, j), l = this.grid.get(k);
      if (l) l.push(id); else this.grid.set(k, [id]);
    }
  }
  near(x: number, z: number): number[] { return this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []; }

  private static inside(p: Float32Array, x: number, z: number) {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
      if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  }
  /** Roof height above (x, z), 0 when there is no building. */
  heightAt(x: number, z: number): number {
    let h = 0;
    for (const id of this.near(x, z)) { const b = this.polys[id]; if (b.h > h && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && PolygonColliders.inside(b.p, x, z)) h = b.h; }
    return h;
  }

  push(x: number, z: number, r: number, y: number, vx: number, vz: number, out: PushResult): PushResult {
    out.hit = false; out.normalX = 0; out.normalZ = 0; out.impact = 0;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const id of this.near(x, z)) {
        const b = this.polys[id];
        if (y > b.h - 0.6 || x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue;
        const p = b.p;
        let best = Infinity, bx = 0, bz = 0, ex = 0, ez = 0;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
          const cx = p[j] + dx * t, cz = p[j + 1] + dz * t, d = (x - cx) ** 2 + (z - cz) ** 2;
          if (d < best) { best = d; bx = cx; bz = cz; ex = dx; ez = dz; }
        }
        const inside = PolygonColliders.inside(p, x, z), d = Math.sqrt(best);
        if (!inside && d >= r) continue;
        let nx: number, nz: number;
        if (d > 1e-4) { nx = (x - bx) / d; nz = (z - bz) / d; if (inside) { nx = -nx; nz = -nz; } }
        else { const l = Math.hypot(ex, ez) || 1; nx = ez / l; nz = -ex / l; }
        const o = inside ? d + r : r - d;
        x += nx * (o + 0.002); z += nz * (o + 0.002); moved = true;
        const vn = vx * nx + vz * nz;
        if (vn < 0) { vx -= nx * vn; vz -= nz * vn; out.impact = Math.max(out.impact, -vn); }
        out.hit = true; out.normalX = nx; out.normalZ = nz;
      }
      if (!moved) break;
    }
    out.x = x; out.z = z; out.vx = vx; out.vz = vz;
    return out;
  }

  /** First hit fraction (0..1) of a 3-D segment against the prisms, 1 when clear. */
  raycast(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / (CELL / 2))), seen = new Set<number>();
    let best = 1;
    for (let k = 0; k <= n; k++) {
      for (const id of this.near(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n)) {
        if (seen.has(id)) continue;
        seen.add(id);
        const { p, h } = this.polys[id], rx = x1 - x0, rz = z1 - z0;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const sx = p[i] - p[j], sz = p[i + 1] - p[j + 1], den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((p[j] - x0) * sz - (p[j + 1] - z0) * sx) / den, u = ((p[j] - x0) * rz - (p[j + 1] - z0) * rx) / den;
          if (t >= 0 && t < best && u >= 0 && u <= 1 && y0 + (y1 - y0) * t < h) best = t;
        }
      }
      if (best < k / n) break;
    }
    return best;
  }
}
