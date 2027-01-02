/** The small things that make a body look alive: fingers, eyes, lids, brows, jaw, smile and hair. Runs only for people near the camera. */
import * as THREE from 'three';

/** curl per finger (0 straight .. 1 closed) and how far the fingers fan out (0..1) */
export interface HandPose { curl: [number, number, number, number, number]; fan: number }
export const HAND: Record<'relaxed' | 'open' | 'flat' | 'loose' | 'fist' | 'phone' | 'pistol' | 'support' | 'wheel' | 'hook' | 'point', HandPose> = {
  relaxed: { curl: [0.20, 0.20, 0.27, 0.33, 0.38], fan: 0.15 },
  open: { curl: [0.0, 0.02, 0.04, 0.05, 0.06], fan: 1 },
  flat: { curl: [0.10, 0.08, 0.10, 0.12, 0.14], fan: 0.35 },
  loose: { curl: [0.45, 0.48, 0.55, 0.60, 0.64], fan: 0 },
  fist: { curl: [0.85, 0.98, 1, 1, 1], fan: 0 },
  phone: { curl: [0.30, 0.42, 0.46, 0.48, 0.52], fan: 0.1 },
  pistol: { curl: [0.55, 0.36, 0.80, 0.84, 0.86], fan: 0 },
  support: { curl: [0.35, 0.62, 0.66, 0.68, 0.70], fan: 0 },
  wheel: { curl: [0.62, 0.88, 0.90, 0.92, 0.94], fan: 0 },
  hook: { curl: [0.45, 0.86, 0.88, 0.90, 0.90], fan: 0 },
  point: { curl: [0.55, 0.04, 0.72, 0.80, 0.84], fan: 0 },
};
const BEND = [[0.55, 0.65, 0.75], [1.30, 1.65, 1.05], [1.38, 1.70, 1.05], [1.42, 1.68, 1.05], [1.45, 1.60, 1.05]];
const SPREAD = [0, 0.13, 0.02, -0.09, -0.19];

const q = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m = new THREE.Matrix4(), e = new THREE.Euler();

const basis = (y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion) => { const a = v3.copy(y).normalize(), c = v4.copy(z).addScaledVector(a, -a.dot(z)).normalize(); return out.setFromRotationMatrix(m.makeBasis(v2.crossVectors(a, c), a, c)); };

class Hand {
  /** finger direction, palm normal and palm frame in the hand bone's own space */
  readonly dir = new THREE.Vector3(0, 1, 0); readonly palm = new THREE.Vector3(0, 0, 1);
  private frame = new THREE.Quaternion(); private inv = new THREE.Quaternion();
  private rest: THREE.Quaternion[] = []; private grip = 0;
  readonly now: HandPose = { curl: [0.2, 0.2, 0.27, 0.33, 0.38], fan: 0.15 };
  constructor(private bones: (THREE.Object3D | null)[], private sx: number, private seed: number) {
    // the bodies rest with slightly bent fingers: take the bend (rotation about X) out, so that a curl of 0 is straight
    bones.forEach((b, i) => { const r = b ? b.quaternion.clone() : new THREE.Quaternion(), bend = 2 * Math.atan2(r.x, r.w); if (i > 2) r.multiply(q.setFromAxisAngle(v.set(1, 0, 0), i % 3 ? -bend : -0.22)); this.rest.push(r); });
    if (this.bones[6]) { this.dir.set(0, 1, 0).applyQuaternion(this.rest[6]); this.palm.set(0, 0, 1).applyQuaternion(this.rest[6]); }
    basis(this.dir, this.palm, this.frame); this.inv.copy(this.frame).invert();
  }
  /** world rotation of the hand bone that points the fingers along `d` with the palm facing `p` */
  facing(d: THREE.Vector3, p: THREE.Vector3) { return basis(d, p, q3).multiply(this.inv); }
  /** rests a prop in the palm: `along` metres from the wrist, `off` metres out of the palm; prop +Y follows the fingers */
  place(o: THREE.Object3D, along: number, off: number) { o.position.copy(this.dir).multiplyScalar(along).addScaledVector(this.palm, off); o.quaternion.copy(this.frame); }
  /** `mocap`: 15 finger rotations of the running clip; `want` closes the hand around something instead */
  update(want: HandPose | null, mocap: THREE.Quaternion[], from: number, dt: number, t: number) {
    const k = 1 - Math.exp(-11 * dt); this.grip += ((want ? 1 : 0) - this.grip) * k;
    if (this.grip < 0.01) { for (let i = 0; i < 15; i++) this.bones[i]?.quaternion.copy(mocap[from + i]); return; }
    want ??= this.now;
    this.now.fan += (want.fan - this.now.fan) * k;
    for (let f = 0; f < 5; f++) {
      const c = (this.now.curl[f] += (want.curl[f] - this.now.curl[f]) * k), live = (Math.sin(t * (0.7 + f * 0.13) + this.seed + f * 1.9) + Math.sin(t * 0.31 + f + this.seed * 2)) * 0.022;
      for (let j = 0; j < 3; j++) {
        const b = this.bones[f * 3 + j]; if (!b) continue;
        e.set((c + live) * BEND[f][j], 0, j ? 0 : SPREAD[f] * this.now.fan * this.sx + (f ? 0 : -this.now.fan * 0.25 * this.sx));
        b.quaternion.copy(this.rest[f * 3 + j]).multiply(q.setFromEuler(e)); if (this.grip < 0.99) b.quaternion.slerp(mocap[from + f * 3 + j], 1 - this.grip);
      }
    }
  }
}

export class PersonDetail {
  /** metres to the camera, written by the renderer */
  distance = 0;
  readonly hands: [Hand, Hand];
  /** null: fingers follow the motion capture */
  readonly want: [HandPose | null, HandPose | null] = [null, null];
  /** 0..1, how much the mouth moves */
  talking = 0; laughing = 0; scared = 0;
  private eyes: (THREE.Object3D | undefined)[]; private lids: (THREE.Object3D | undefined)[]; private lips: (THREE.Object3D | undefined)[]; private brows: (THREE.Object3D | undefined)[]; private lipAt: THREE.Vector3[]; private browAt: THREE.Vector3[]; private jaw?: THREE.Object3D; private faceRest = new THREE.Quaternion(); private inv = new THREE.Quaternion();
  private t = 0; private blinkAt = 1; private blink = 0; private lookAt = 0; private gaze = new THREE.Vector2(); private gazeTo = new THREE.Vector2(); private open = 0; private smile = 0; private brow = 0;
  private lastHead = new THREE.Vector3(); private vel = new THREE.Vector3(); private lag = new THREE.Vector3(); private lagV = new THREE.Vector3(); private fresh = true;

  /** `fingers`: 15 bones of the left hand, then 15 of the right (thumb to little finger, root to tip) */
  constructor(private body: THREE.Object3D, fingers: (THREE.Object3D | null)[], private sway: THREE.Vector3, private seed: number) {
    this.hands = [new Hand(fingers.slice(0, 15), 1, seed), new Hand(fingers.slice(15), -1, seed + 3)];
    const two = (n: string) => ['Left', 'Right'].map((s) => body.getObjectByName(s + n)), at = (l: (THREE.Object3D | undefined)[]) => l.map((b) => b?.position.clone() ?? new THREE.Vector3());
    this.eyes = two('Eye'); this.lids = two('Lid'); this.lips = two('Lip'); this.brows = two('Brow'); this.lipAt = at(this.lips); this.browAt = at(this.brows);
    this.jaw = body.getObjectByName('Jaw'); if (this.jaw) { this.faceRest.copy(this.jaw.quaternion); this.inv.copy(this.faceRest); } this.t = (seed * 1.37) % 7;
  }

  /** `clip`: 22 body and 30 finger rotations of the running clip; `head`: rotation and position of the head in body space (metres) */
  update(dt: number, clip: THREE.Quaternion[], head: THREE.Quaternion, headPos: THREE.Vector3) {
    if (this.distance > 34) { this.fresh = true; return; }
    this.t += dt; const t = this.t;
    if (this.distance < 24) { this.hands[0].update(this.want[0], clip, 22, dt, t); this.hands[1].update(this.want[1], clip, 37, dt, t); }
    if (this.distance < 16) { this.face(dt, t); this.hair(dt, t, headPos); } else this.fresh = true;
  }

  private face(dt: number, t: number) {
    if (t > this.blinkAt) { this.blink = 1; this.blinkAt = t + 1.6 + Math.abs(Math.sin(t * 12.9 + this.seed)) * 4.2; }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    if (t > this.lookAt) { const a = Math.sin(t * 78.2 + this.seed) , b = Math.sin(t * 37.7 + this.seed * 2); this.gazeTo.set(a * a * a * 0.30, b * 0.06); this.lookAt = t + 0.5 + Math.abs(b) * 2.4; }
    this.gaze.lerp(this.gazeTo, 1 - Math.exp(-28 * dt));
    const ease = 1 - Math.exp(-7 * dt), mood = Math.max(0, Math.sin(t * 0.21 + this.seed * 1.7) - 0.55) * 0.9;                 // a passing thought now and then
    this.smile += (Math.max(this.laughing, mood * 0.6) - this.scared * 0.7 - this.smile) * ease;
    this.brow += (this.scared * 0.9 + this.laughing * 0.3 + this.talking * Math.max(0, Math.sin(t * 1.9 + this.seed)) * 0.7 - this.brow) * ease;
    const shut = Math.sin(Math.min(1, this.blink) * Math.PI) , squint = Math.max(0, this.smile) * 0.25 - this.scared * 0.15;
    this.eyes.forEach((b) => b?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(-this.gaze.y, this.gaze.x, 0))));
    this.lids.forEach((b) => b?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(Math.max(shut, squint) * 0.50 - this.gaze.y * 0.4, 0, 0))));
    const syl = Math.max(0, Math.sin(t * 13.1 + this.seed) * 0.6 + Math.sin(t * 7.7) * 0.5) * (Math.sin(t * 1.3 + this.seed) > -0.55 ? 1 : 0);
    this.open += (Math.max(this.talking * syl * 0.15, this.laughing * (0.14 + 0.05 * Math.sin(t * 11)), this.scared * 0.06) - this.open) * (1 - Math.exp(-22 * dt));
    this.jaw?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(this.open, 0, 0)));
    // corners of the mouth and brows slide over the face (metres, in the axes of the body)
    const pinch = this.talking * Math.sin(t * 9.3 + this.seed) * 0.0022;
    this.lips.forEach((b, i) => b?.position.copy(this.lipAt[i]).add(v.set((i ? -1 : 1) * (this.smile * 0.005 + pinch), this.smile * 0.0065, -Math.abs(this.smile) * 0.003).applyQuaternion(this.inv)));
    this.brows.forEach((b, i) => b?.position.copy(this.browAt[i]).add(v.set(0, this.brow * 0.0055, 0).applyQuaternion(this.inv)));
  }

  /** the tips of the hair trail behind the head like a damped spring, plus a little wind */
  private hair(dt: number, t: number, headPos: THREE.Vector3) {
    this.body.updateWorldMatrix(true, false);
    const M = this.body.matrixWorld, h = v.copy(headPos).applyMatrix4(M), step = Math.min(dt, 0.04);
    if (this.fresh || h.distanceToSquared(this.lastHead) > 4) { this.lastHead.copy(h); this.vel.set(0, 0, 0); this.lag.set(0, 0, 0); this.lagV.set(0, 0, 0); }
    const nv = v2.copy(h).sub(this.lastHead).divideScalar(Math.max(dt, 0.004)); this.lastHead.copy(h);
    const ax = nv.x - this.vel.x, ay = nv.y - this.vel.y, az = nv.z - this.vel.z, gust = 0.35 + 0.35 * Math.sin(t * 0.7 + this.seed) + 0.3 * Math.sin(t * 2.3); this.vel.copy(nv);
    this.lagV.x += -ax * 0.055 - (this.lag.x * 170 + this.lagV.x * 9) * step; this.lagV.y += -ay * 0.045 - (this.lag.y * 170 + this.lagV.y * 9) * step; this.lagV.z += -az * 0.055 - (this.lag.z * 170 + this.lagV.z * 9) * step;
    this.lagV.x += (-nv.x * 0.45 + Math.sin(t * 5.1 + this.seed) * 0.35 * gust) * step; this.lagV.z += (-nv.z * 0.45 + Math.cos(t * 4.3) * 0.35 * gust) * step;
    this.lag.addScaledVector(this.lagV, step).clampLength(0, 0.045);
    this.sway.copy(this.lag).applyQuaternion(q.setFromRotationMatrix(m.extractRotation(M)).invert()); this.fresh = false;
  }
}
