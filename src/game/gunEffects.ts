/** What a shot leaves behind: streaks in the air, empty cases that hop over the ground, holes in the walls. Three draw calls, nothing while nobody shoots. */
import * as THREE from 'three';

const STREAKS = 10, CASES = 24, HOLES = 48, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), AXIS = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
interface Case { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; spin: number; life: number; hops: number }

export class GunEffects {
  readonly root = new THREE.Group();
  private streaks: THREE.LineSegments; private cases: THREE.InstancedMesh; private holes: THREE.InstancedMesh; private left = new Float32Array(STREAKS); private shells: Case[] = []; private nextStreak = 0; private nextCase = 0; private nextHole = 0;
  /** called when a case hits the ground for the first time */
  onClink: ((x: number, z: number) => void) | null = null;
  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.streaks = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.8), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.cases = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc99a3c, metalness: 0.9, roughness: 0.32 }), CASES);
    const n = 32, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = ((i % n) + 0.5) / n * 2 - 1, y = (((i / n) | 0) + 0.5) / n * 2 - 1, r = Math.hypot(x, y) * (1 + 0.14 * Math.sin(Math.atan2(y, x) * 5 + 1) + 0.1 * Math.sin(Math.atan2(y, x) * 9)), core = r < 0.34; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = core ? 18 : 168; d[i * 4 + 3] = core ? 255 : Math.max(0, Math.min(1, (0.9 - r) / 0.35)) * 190; }
    const t = new THREE.DataTexture(d, n, n); t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.11), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), HOLES);
    M.makeScale(0, 0, 0); for (let i = 0; i < CASES; i++) { this.cases.setMatrixAt(i, M); this.shells.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, spin: 0, life: 0, hops: 0 }); } for (let i = 0; i < HOLES; i++) this.holes.setMatrixAt(i, M);
    for (const o of [this.streaks, this.cases, this.holes]) { o.frustumCulled = false; o.visible = false; this.root.add(o); }
  }
  streak(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const i = this.nextStreak; this.nextStreak = (i + 1) % STREAKS; const a = this.streaks.geometry.attributes.position as THREE.BufferAttribute, l = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1, from = Math.min(0.3, 2 / l); // the bullet itself: a stretch of the way, not all of it
    a.setXYZ(i * 2, x0 + (x1 - x0) * from, y0 + (y1 - y0) * from, z0 + (z1 - z0) * from); a.setXYZ(i * 2 + 1, x1, y1, z1); a.needsUpdate = true; this.left[i] = 0.05; this.streaks.visible = true;
  }
  /** `rx, rz`: to the right of the gun */
  shell(x: number, y: number, z: number, rx: number, rz: number) { const i = this.nextCase; this.nextCase = (i + 1) % CASES; const k = 1.3 + Math.random() * 1.1; Object.assign(this.shells[i], { x, y, z, vx: rx * k + (Math.random() - 0.5) * 0.5, vy: 1.3 + Math.random() * 0.9, vz: rz * k + (Math.random() - 0.5) * 0.5, a: Math.random() * 6, spin: 14 + Math.random() * 20, life: 6, hops: 0 }); this.cases.visible = true; }
  hole(x: number, y: number, z: number, nx: number, ny: number, nz: number) { const i = this.nextHole; this.nextHole = (i + 1) % HOLES; V.set(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006); Q.setFromUnitVectors(Z, AXIS.set(nx, ny, nz).normalize()); M.compose(V, Q, S.setScalar(0.75 + Math.random() * 0.6)); this.holes.setMatrixAt(i, M); this.holes.instanceMatrix.needsUpdate = true; this.holes.visible = true; }
  update(dt: number, floor: (x: number, z: number) => number) {
    if (this.streaks.visible) { const a = this.streaks.geometry.attributes.position as THREE.BufferAttribute; let on = false; for (let i = 0; i < STREAKS; i++) { if (this.left[i] <= 0) continue; if ((this.left[i] -= dt) <= 0) { a.setXYZ(i * 2, 0, -999, 0); a.setXYZ(i * 2 + 1, 0, -999, 0); a.needsUpdate = true; } else on = true; } if (!on) this.streaks.visible = false; }
    if (!this.cases.visible) return; let any = false, moved = false;
    this.shells.forEach((c, i) => {
      if (c.life <= 0) return; c.life -= dt; any = true; if (c.life <= 0) { this.cases.setMatrixAt(i, M.makeScale(0, 0, 0)); moved = true; return; } if (c.hops > 3) return;
      c.vy -= 9.81 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.spin * dt; const g = floor(c.x, c.z) + 0.007; if (c.y < g) { c.y = g; if (c.hops++ === 0) this.onClink?.(c.x, c.z); c.vy *= -0.38; c.vx *= 0.55; c.vz *= 0.55; c.spin *= 0.5; }
      Q.setFromAxisAngle(AXIS.set(c.hops > 3 ? 0 : 0.5, 1, 0).normalize(), c.a); M.compose(V.set(c.x, c.y, c.z), Q, S.setScalar(1)); this.cases.setMatrixAt(i, M); moved = true;
    });
    if (moved) this.cases.instanceMatrix.needsUpdate = true; if (!any) this.cases.visible = false;
  }
  dispose() { for (const o of [this.streaks, this.cases, this.holes]) { o.geometry.dispose(); const m = o.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); } }
}
