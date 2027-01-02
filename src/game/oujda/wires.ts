/** The low-voltage lines: wires sagging from post to post and down to the houses. Only those near the player exist. */
import * as THREE from 'three';
import type { OujdaCityFile } from './oujdaWorld';

const CELL = 64, STEPS = 7, MOST = 2600;
/** height and sideways place of each wire on the crossarms */
const ON: [number, number][] = [[7.72, -0.66], [7.72, -0.22], [7.72, 0.22], [7.72, 0.66], [6.7, 0.12]];

export class Wires {
  readonly lines: THREE.LineSegments;
  private cells = new Map<number, number[]>();
  private drops = new Map<number, number[]>();
  private pos = new Float32Array(MOST * 6);
  private cx = 1e9; private cz = 1e9;

  constructor(private f: OujdaCityFile, private ground: (x: number, z: number) => number, private radius: number) {
    f.poles?.forEach((p, i) => { const k = this.key(p[0], p[1]), l = this.cells.get(k); if (l) l.push(i); else this.cells.set(k, [i]); });
    f.drops?.forEach((d, i) => { const l = this.drops.get(d[0]); if (l) l.push(i); else this.drops.set(d[0], [i]); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.LineBasicMaterial({ color: 0x14130f, transparent: true, depthWrite: false, name: 'oujda_wires' });
    // a line is never thinner than a pixel: far ones fade instead
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= clamp(16.0 / max(vFar, 1.0), 0.10, 0.95);');
    };
    this.lines = new THREE.LineSegments(g, m); this.lines.frustumCulled = false; this.lines.matrixAutoUpdate = false; this.lines.raycast = () => {};
  }
  private key(x: number, z: number) { return (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512; }

  update(x: number, z: number) {
    if (Math.hypot(x - this.cx, z - this.cz) < 16) return;
    this.cx = x; this.cz = z; let n = 0; const P = this.f.poles ?? [], r = this.radius, v = this.pos, span = Math.ceil(r / CELL);
    const sag = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, by_: number, steps: number) => {
      for (let i = 0; i < steps && n < MOST; i++) { const s = i / steps, t = (i + 1) / steps, o = n++ * 6; v[o] = ax + (bx - ax) * s; v[o + 1] = ay + (by - ay) * s - by_ * 4 * s * (1 - s); v[o + 2] = az + (bz - az) * s; v[o + 3] = ax + (bx - ax) * t; v[o + 4] = ay + (by - ay) * t - by_ * 4 * t * (1 - t); v[o + 5] = az + (bz - az) * t; }
    };
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) for (const k of this.cells.get(this.key(x + i * CELL, z + j * CELL)) ?? []) {
      const a = P[k]; if (Math.hypot(a[0] - x, a[1] - z) > r) continue;
      const ya = this.ground(a[0], a[1]), b = P[a[3]];
      if (b) { const yb = this.ground(b[0], b[1]), turn = Math.cos(a[2] - b[2]) < 0 ? -1 : 1, d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        ON.forEach(([h, o], w) => { const q = o * turn; sag(a[0] - Math.sin(a[2]) * o, ya + h, a[1] + Math.cos(a[2]) * o, b[0] - Math.sin(b[2]) * q, yb + h, b[1] + Math.cos(b[2]) * q, d * (w === 4 ? 0.03 : 0.017 + 0.004 * ((k * 7 + w * 3) % 4)), STEPS); }); }
      for (const q of this.drops.get(k) ?? []) { const d = this.f.drops![q]; sag(a[0], ya + 6.95, a[1], d[1], d[2], d[3], 0.35, 5); }
    }
    const g = this.lines.geometry; g.setDrawRange(0, n * 2); const at = g.getAttribute('position') as THREE.BufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(0, n * 6); at.needsUpdate = true;
  }
}
