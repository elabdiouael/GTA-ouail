/** The small things that make a body look alive: fingers, eyes, lids, jaw and hair. Runs only for people near the camera. */
import * as THREE from 'three';

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const;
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
  wheel: { curl: [0.55, 0.74, 0.76, 0.78, 0.80], fan: 0 },
  hook: { curl: [0.45, 0.86, 0.88, 0.90, 0.90], fan: 0 },
  point: { curl: [0.55, 0.04, 0.72, 0.80, 0.84], fan: 0 },
};
const BEND = [[0.55, 0.65, 0.75], [1.30, 1.65, 1.05], [1.38, 1.70, 1.05], [1.42, 1.68, 1.05], [1.45, 1.60, 1.05]];
const SPREAD = [0, 0.13, 0.02, -0.09, -0.19];

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m = new THREE.Matrix4(), e = new THREE.Euler();

const basis = (y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion) => { const a = v3.copy(y).normalize(), c = v4.copy(z).addScaledVector(a, -a.dot(z)).normalize(); return out.setFromRotationMatrix(m.makeBasis(v2.crossVectors(a, c), a, c)); };

class Hand {
  /** finger direction, palm normal and palm frame in the hand bone's own space */
  readonly dir = new THREE.Vector3(0, 1, 0); readonly palm = new THREE.Vector3(0, 0, 1);
  private frame = new THREE.Quaternion(); private inv = new THREE.Quaternion();
  private bones: (THREE.Object3D | null)[] = []; private rest: THREE.Quaternion[] = [];
  readonly now: HandPose = { curl: [0.2, 0.2, 0.27, 0.33, 0.38], fan: 0.15 };
  constructor(body: THREE.Object3D, side: string, private sx: number, private seed: number) {
    for (const f of FINGERS) for (let k = 1; k < 4; k++) { const b = body.getObjectByName(`${side}Hand${f}${k}`) ?? null; this.bones.push(b); this.rest.push(b ? b.quaternion.clone() : new THREE.Quaternion()); }
    if (this.bones[6]) { this.dir.set(0, 1, 0).applyQuaternion(this.rest[6]); this.palm.set(0, 0, 1).applyQuaternion(this.rest[6]); }
    basis(this.dir, this.palm, this.frame); this.inv.copy(this.frame).invert();
  }
  /** world rotation of the hand bone that points the fingers along `d` with the palm facing `p` */
  facing(d: THREE.Vector3, p: THREE.Vector3) { return basis(d, p, q3).multiply(this.inv); }
  /** rests a prop in the palm: `along` metres from the wrist, `off` metres out of the palm; prop +Y follows the fingers */
  place(o: THREE.Object3D, along: number, off: number) { o.position.copy(this.dir).multiplyScalar(along).addScaledVector(this.palm, off); o.quaternion.copy(this.frame); }
  update(want: HandPose, dt: number, t: number) {
    const k = 1 - Math.exp(-11 * dt);
    this.now.fan += (want.fan - this.now.fan) * k;
    for (let f = 0; f < 5; f++) {
      const c = (this.now.curl[f] += (want.curl[f] - this.now.curl[f]) * k), live = (Math.sin(t * (0.7 + f * 0.13) + this.seed + f * 1.9) + Math.sin(t * 0.31 + f + this.seed * 2)) * 0.022;
      for (let j = 0; j < 3; j++) {
        const b = this.bones[f * 3 + j]; if (!b) continue;
        e.set((c + live) * BEND[f][j], 0, j ? 0 : SPREAD[f] * this.now.fan * this.sx + (f ? 0 : -this.now.fan * 0.25 * this.sx));
        b.quaternion.copy(this.rest[f * 3 + j]).multiply(q.setFromEuler(e));
      }
    }
  }
}

const MAX_SWING = 0.6, IDENTITY = new THREE.Quaternion();
interface Link { bone: THREE.Object3D; rest: THREE.Quaternion; off: THREE.Vector3; len: number; tip: THREE.Vector3; prev: THREE.Vector3 }

export class PersonDetail {
  /** metres to the camera, written by the renderer */
  distance = 0;
  readonly hands: [Hand, Hand];
  readonly want: [HandPose, HandPose] = [HAND.relaxed, HAND.relaxed];
  /** 0..1, how much the mouth moves */
  talking = 0; laughing = 0;
  private eyes: (THREE.Object3D | undefined)[]; private lids: (THREE.Object3D | undefined)[]; private jaw?: THREE.Object3D; private faceRest = new THREE.Quaternion();
  private chains: Link[][] = []; private t = 0; private blinkAt = 1; private blink = 0; private lookAt = 0; private gaze = new THREE.Vector2(); private gazeTo = new THREE.Vector2(); private open = 0;
  private lastHead = new THREE.Vector3(); private vel = new THREE.Vector3(); private lag = new THREE.Vector3(); private lagV = new THREE.Vector3(); private fresh = true;

  constructor(private body: THREE.Object3D, private bones: THREE.Object3D[], private sway: THREE.Vector3, private seed: number) {
    this.hands = [new Hand(body, 'Left', 1, seed), new Hand(body, 'Right', -1, seed + 3)];
    const g = (n: string) => body.getObjectByName(n);
    this.eyes = [g('LeftEye'), g('RightEye')]; this.lids = [g('LeftLid'), g('RightLid')]; this.jaw = g('Jaw'); if (this.jaw) this.faceRest.copy(this.jaw.quaternion); this.t = (seed * 1.37) % 7;
    for (let c = 0; c < 3; c++) {
      const l: Link[] = [];
      for (let k = 0; k < 3; k++) { const b = g(`Hair${c}_${k}`); if (b) l.push({ bone: b, rest: b.quaternion.clone(), off: new THREE.Vector3(), len: 0, tip: new THREE.Vector3(), prev: new THREE.Vector3() }); }
      l.forEach((q0, k) => { if (k + 1 < l.length) q0.off.copy(l[k + 1].bone.position); else q0.off.copy(k ? q0.bone.position : v.set(0, -0.08, 0)); q0.len = q0.off.length(); });
      if (l.length) this.chains.push(l);
    }
  }

  /** `head` and `chest`: rotation and position of those bones in body space (metres) */
  update(dt: number, head: THREE.Quaternion, headPos: THREE.Vector3, chest: THREE.Vector3) {
    if (this.distance > 34) { this.fresh = true; return; }
    this.t += dt; const t = this.t;
    this.hands[0].update(this.want[0], dt, t); this.hands[1].update(this.want[1], dt, t);
    if (this.distance < 16) this.face(dt, t);
    this.hair(dt, t, head, headPos, chest);
  }

  private face(dt: number, t: number) {
    if (t > this.blinkAt) { this.blink = 1; this.blinkAt = t + 1.6 + Math.abs(Math.sin(t * 12.9 + this.seed)) * 4.2; }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    if (t > this.lookAt) { const a = Math.sin(t * 78.2 + this.seed) , b = Math.sin(t * 37.7 + this.seed * 2); this.gazeTo.set(a * a * a * 0.34, b * 0.07); this.lookAt = t + 0.5 + Math.abs(b) * 2.4; }
    this.gaze.lerp(this.gazeTo, 1 - Math.exp(-28 * dt));
    const shut = Math.sin(Math.min(1, this.blink) * Math.PI) , squint = this.laughing * 0.35;
    this.eyes.forEach((b) => b?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(-this.gaze.y, this.gaze.x, 0))));
    this.lids.forEach((b) => b?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(Math.max(shut, squint) * 0.62 - this.gaze.y * 0.5, 0, 0))));
    const syl = Math.max(0, Math.sin(t * 13.1 + this.seed) * 0.6 + Math.sin(t * 7.7) * 0.5) * (Math.sin(t * 1.3 + this.seed) > -0.55 ? 1 : 0);
    this.open += (Math.max(this.talking * syl * 0.16, this.laughing * (0.15 + 0.06 * Math.sin(t * 11))) - this.open) * (1 - Math.exp(-22 * dt));
    this.jaw?.quaternion.copy(this.faceRest).multiply(q.setFromEuler(e.set(this.open, 0, 0)));
  }

  private hair(dt: number, t: number, head: THREE.Quaternion, headPos: THREE.Vector3, chest: THREE.Vector3) {
    this.body.updateWorldMatrix(true, false);
    const M = this.body.matrixWorld, R = q2.setFromRotationMatrix(m.extractRotation(M)), scale = M.getMaxScaleOnAxis(), h = v.copy(headPos).applyMatrix4(M), step = Math.min(dt, 0.04);
    if (this.fresh || h.distanceToSquared(this.lastHead) > 4) { this.lastHead.copy(h); this.vel.set(0, 0, 0); this.lag.set(0, 0, 0); this.lagV.set(0, 0, 0); }
    // every strand: the tips trail behind the head like a damped spring, plus a little wind
    const moved = new THREE.Vector3().copy(h).sub(this.lastHead), nv = v2.copy(moved).divideScalar(Math.max(dt, 0.004)); this.lastHead.copy(h);
    const ax = (nv.x - this.vel.x), ay = (nv.y - this.vel.y), az = (nv.z - this.vel.z); this.vel.copy(nv);
    const speed = Math.min(6, Math.hypot(nv.x, nv.z)), gust = 0.35 + 0.35 * Math.sin(t * 0.7 + this.seed) + 0.3 * Math.sin(t * 2.3);
    this.lagV.x += -ax * 0.055 - (this.lag.x * 170 + this.lagV.x * 9) * step; this.lagV.y += -ay * 0.045 - (this.lag.y * 170 + this.lagV.y * 9) * step; this.lagV.z += -az * 0.055 - (this.lag.z * 170 + this.lagV.z * 9) * step;
    this.lagV.x += (-nv.x * 0.45 + Math.sin(t * 5.1 + this.seed) * 0.35 * gust) * step; this.lagV.z += (-nv.z * 0.45 + Math.cos(t * 4.3) * 0.35 * gust) * step;
    this.lag.addScaledVector(this.lagV, step).clampLength(0, 0.045);
    this.sway.copy(this.lag).applyQuaternion(q.copy(R).invert());
    if (!this.chains.length) { this.fresh = false; return; }
    // long hair: hanging chains that collide with skull, neck and back
    const HR = q3.copy(R).multiply(head), skull = new THREE.Vector3(0, 0.075, 0.012).applyQuaternion(head).add(headPos).applyMatrix4(M), back = new THREE.Vector3(0, 0.05, 0.035).add(chest).applyMatrix4(M);
    for (const chain of this.chains) {
      const origin = new THREE.Vector3().copy(chain[0].bone.position).applyQuaternion(head).add(headPos).applyMatrix4(M), rot = HR.clone();
      for (const L of chain) {
        rot.multiply(L.rest); const rest = v2.copy(L.off).applyQuaternion(rot).multiplyScalar(scale), len = L.len * scale, target = v3.copy(origin).add(rest);
        if (this.fresh) { L.tip.copy(target); L.prev.copy(target); }
        L.tip.addScaledVector(moved, 0.9); L.prev.addScaledVector(moved, 0.9);                     // hair travels with the head and trails a little
        const vx = (L.tip.x - L.prev.x) * 0.93, vy = (L.tip.y - L.prev.y) * 0.93, vz = (L.tip.z - L.prev.z) * 0.93; L.prev.copy(L.tip);
        L.tip.x += vx + Math.sin(t * 3.1 + this.seed) * gust * 0.5 * step * step; L.tip.y += vy - 7.5 * step * step; L.tip.z += vz - speed * 0.02 * step;
        L.tip.lerp(target, 1 - Math.exp(-7.5 * step));
        for (const [c, r] of [[skull, 0.112], [back, 0.135]] as [THREE.Vector3, number][]) { const d = v4.copy(L.tip).sub(c), l = d.length(); if (l < r * scale) L.tip.addScaledVector(d, (r * scale - l) / Math.max(l, 1e-4)); }
        L.tip.sub(origin).setLength(len).add(origin);
        const swing = q.setFromUnitVectors(rest.normalize(), v4.copy(L.tip).sub(origin).normalize()), angle = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
        if (angle > MAX_SWING) { swing.copy(IDENTITY.identity().slerp(swing, MAX_SWING / angle)); L.tip.copy(rest).applyQuaternion(swing).multiplyScalar(len).add(origin); L.prev.copy(L.tip); }
        const world = swing.multiply(rot);
        L.bone.quaternion.copy(rot.clone().multiply(L.rest.clone().invert()).invert()).multiply(world); rot.copy(world); origin.copy(L.tip);
      }
    }
    this.fresh = false;
  }
}
