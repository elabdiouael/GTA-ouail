/**
 * A body that falls by itself: thirteen points held together by bones, pulled down by gravity, stopped by the ground and by walls.
 * For a moment after the blow the muscles still try to keep the old posture, which makes it crumple instead of collapsing like cloth. Pure code.
 */
export enum P { HipL, HipR, ShL, ShR, Head, ElL, HaL, ElR, HaR, KnL, FoL, KnR, FoR, Count }
export interface Surroundings {
  floor: (x: number, z: number) => number;
  /** moves a ball out of whatever is solid at that height; true when it touched something */
  push?: (x: number, y: number, z: number, r: number, out: { x: number; z: number }) => boolean;
}
type Stick = [number, number, number, number];                       // a, b, length, stiffness
const MASS = [11, 11, 13, 13, 5, 2, 1.2, 2, 1.2, 6, 3, 6, 3], RADIUS = [0.11, 0.11, 0.1, 0.1, 0.11, 0.05, 0.045, 0.05, 0.045, 0.065, 0.06, 0.065, 0.06];
const HALF = 1 / 120;

export class Ragdoll {
  readonly p = new Float32Array(P.Count * 3); private o = new Float32Array(P.Count * 3); private sticks: Stick[] = []; private rest: [number, number, number][] = []; private left = 0;
  /** seconds since the blow, seconds it has been lying still */
  age = 0; still = 0;
  /** hardest landing since last asked (m/s), for the sound */
  thud = 0;
  /** never moves again until it is hit once more */
  asleep = false;
  private minLeg = 0; private minArm = 0; private wall = { x: 0, z: 0 };

  /** `at`: world positions of the points; `vx…`: how fast the person was going */
  constructor(at: ArrayLike<number>, vx: number, vy: number, vz: number, private tone = 1) {
    this.p.set(at); for (let i = 0; i < P.Count; i++) { this.o[i * 3] = this.p[i * 3] - vx * HALF; this.o[i * 3 + 1] = this.p[i * 3 + 1] - vy * HALF; this.o[i * 3 + 2] = this.p[i * 3 + 2] - vz * HALF; }
    const s = (a: number, b: number, k = 1) => this.sticks.push([a, b, this.dist(a, b), k]);
    s(P.HipL, P.HipR); s(P.ShL, P.ShR); s(P.HipL, P.ShL, 0.7); s(P.HipR, P.ShR, 0.7); s(P.HipL, P.ShR, 0.5); s(P.HipR, P.ShL, 0.5);
    s(P.Head, P.ShL, 0.9); s(P.Head, P.ShR, 0.9); s(P.Head, P.HipL, 0.1); s(P.Head, P.HipR, 0.1);
    s(P.ShL, P.ElL); s(P.ElL, P.HaL); s(P.ShR, P.ElR); s(P.ElR, P.HaR); s(P.HipL, P.KnL); s(P.KnL, P.FoL); s(P.HipR, P.KnR); s(P.KnR, P.FoR);
    this.minLeg = (this.dist(P.HipL, P.KnL) + this.dist(P.KnL, P.FoL)) * 0.42; this.minArm = (this.dist(P.ShL, P.ElL) + this.dist(P.ElL, P.HaL)) * 0.36;
    const f = this.frame(); for (let i = 0; i < P.Count; i++) { const d = this.to(i, f.c); this.rest.push([dot(d, f.x), dot(d, f.y), dot(d, f.z)]); }
  }
  private dist(a: number, b: number) { const p = this.p; return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); }
  private to(i: number, c: V3): V3 { return [this.p[i * 3] - c[0], this.p[i * 3 + 1] - c[1], this.p[i * 3 + 2] - c[2]]; }
  at(i: number): V3 { return [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]; }
  private mid(a: number, b: number): V3 { const p = this.p; return [(p[a * 3] + p[b * 3]) / 2, (p[a * 3 + 1] + p[b * 3 + 1]) / 2, (p[a * 3 + 2] + p[b * 3 + 2]) / 2]; }
  /** middle of the hips; x to the person's left, y from hips to shoulders, z out of the chest */
  frame() { const c = this.mid(P.HipL, P.HipR), s = this.mid(P.ShL, P.ShR), y = unit(sub(s, c)), l = add(sub(this.at(P.HipL), this.at(P.HipR)), sub(this.at(P.ShL), this.at(P.ShR))), z = unit(cross(l, y)), x = cross(y, z); return { c, s, x, y, z }; }
  get faceUp() { return this.frame().z[1] > 0; }
  /** compass direction from the hips to the head */
  get lies() { const f = this.frame(); return Math.atan2(f.y[0], f.y[2]); }

  /** The knees give way and the arms go where they like. `limp` 0..1 */
  crumple(limp: number) {
    const f = this.frame(), kick = (i: P, d: V3, v: number) => { for (let a = 0; a < 3; a++) this.o[i * 3 + a] -= d[a] * v * HALF; }, r = () => 0.6 + Math.random() * 0.8;
    kick(P.KnL, f.z, 2.6 * limp * r()); kick(P.KnR, f.z, 2.6 * limp * r()); kick(P.HipL, f.y, -1.3 * limp); kick(P.HipR, f.y, -1.3 * limp); kick(P.KnL, f.x, 0.8 * limp * r()); kick(P.KnR, f.x, -0.8 * limp * r());
    for (const [e, h, s] of [[P.ElL, P.HaL, 1], [P.ElR, P.HaR, -1]] as const) { kick(e, f.x, 1.6 * s * r()); kick(h, f.x, 1.4 * s * r()); kick(h, f.z, 2.4 * r()); kick(h, f.y, 1.6 * r()); }
  }
  /** A push (m/s) at one point; what is next to it gets a share. */
  hit(i: number, x: number, y: number, z: number) {
    this.asleep = false; this.still = 0; const c = this.at(i);
    for (let j = 0; j < P.Count; j++) { const d = Math.hypot(...this.to(j, c)), k = j === i ? 1 : Math.max(0, 1 - d / 0.75) * 0.75; this.o[j * 3] -= x * k * HALF; this.o[j * 3 + 1] -= y * k * HALF; this.o[j * 3 + 2] -= z * k * HALF; }
  }

  step(dt: number, w: Surroundings) {
    if (this.asleep) return; this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= HALF) { this.left -= HALF; this.tick(w); if (this.asleep) return; }
  }
  private tick(w: Surroundings) {
    const p = this.p, o = this.o, h = HALF; this.age += h; let motion = 0;
    const lying = this.age > 0.5 && p[P.HipL * 3 + 1] - w.floor(p[P.HipL * 3], p[P.HipL * 3 + 2]) < 0.35, air = lying ? 0.965 : 0.9985;
    for (let i = 0; i < P.Count; i++) for (let k = 0; k < 3; k++) { const a = i * 3 + k, v = (p[a] - o[a]) * air; o[a] = p[a]; p[a] += Math.max(-0.2, Math.min(0.2, v)) - (k === 1 ? 9.81 * h * h : 0); }
    // muscles let go within half a second
    const hold = this.tone * 0.2 * Math.exp(-this.age / 0.16);
    if (hold > 0.002) { const f = this.frame(); for (let i = 0; i < P.Count; i++) { const r = this.rest[i], k = i >= P.KnL ? hold * 0.25 : i > P.ShR ? hold * 0.6 : hold * 0.3; for (let a = 0; a < 3; a++) { const t = f.c[a] + f.x[a] * r[0] + f.y[a] * r[1] + f.z[a] * r[2]; p[i * 3 + a] += (t - p[i * 3 + a]) * k; } } }
    for (let it = 0; it < 5; it++) {
      for (const [a, b, len, k] of this.sticks) this.keep(a, b, len, k);
      this.apart(P.HipL, P.FoL, this.minLeg); this.apart(P.HipR, P.FoR, this.minLeg); this.apart(P.ShL, P.HaL, this.minArm); this.apart(P.ShR, P.HaR, this.minArm);
      this.apart(P.KnL, P.KnR, 0.15); this.apart(P.FoL, P.FoR, 0.13); this.apart(P.Head, P.HipL, 0.52); this.apart(P.Head, P.HipR, 0.52); this.apart(P.HaL, P.HipL, 0.12); this.apart(P.HaR, P.HipR, 0.12); this.apart(P.ElL, P.HipR, 0.3); this.apart(P.ElR, P.HipL, 0.3);
      if (it === 2 || it === 4) { const f = this.frame(); this.bend(P.HipL, P.KnL, P.FoL, f.z, 1, f.x, 0.25); this.bend(P.HipR, P.KnR, P.FoR, f.z, 1, f.x, -0.25); this.bend(P.ShL, P.ElL, P.HaL, f.z, -1, f.x, 0.4); this.bend(P.ShR, P.ElR, P.HaR, f.z, -1, f.x, -0.4); this.spread(P.HipL, P.KnL, f, 0.75, 1); this.spread(P.HipR, P.KnR, f, 0.75, -1); }
      for (let i = 0; i < P.Count; i++) {
        const a = i * 3, r = RADIUS[i], g = w.floor(p[a], p[a + 2]) + r;
        if (w.push && (it === 0 || it === 4) && w.push(p[a], p[a + 1], p[a + 2], r + 0.02, this.wall)) { p[a] = this.wall.x; p[a + 2] = this.wall.z; o[a] += (p[a] - o[a]) * 0.3; o[a + 2] += (p[a + 2] - o[a + 2]) * 0.3; }
        if (p[a + 1] < g && g - p[a + 1] < 0.9) {
          const v = (o[a + 1] - p[a + 1]) / h; if (it === 0 && v > 1.2 && (i <= P.Head)) this.thud = Math.max(this.thud, v);
          p[a + 1] = g; o[a + 1] = Math.min(g, p[a + 1]); const grip = i >= P.KnL || i === P.HaL || i === P.HaR ? 0.34 : 0.3; o[a] += (p[a] - o[a]) * grip; o[a + 2] += (p[a + 2] - o[a + 2]) * grip;
        }
      }
    }
    for (let i = 0; i < P.Count; i++) motion = Math.max(motion, Math.hypot(p[i * 3] - o[i * 3], p[i * 3 + 1] - o[i * 3 + 1], p[i * 3 + 2] - o[i * 3 + 2]) / h);
    this.still = lying && motion < 0.32 ? this.still + h : Math.max(0, this.still - h * 2); if (this.still > 0.7 || this.age > 9) this.asleep = true;
  }
  private keep(a: number, b: number, len: number, k: number) {
    const p = this.p, A = a * 3, D = b * 3, x = p[D] - p[A], y = p[D + 1] - p[A + 1], z = p[D + 2] - p[A + 2], d = Math.hypot(x, y, z) || 1e-6, e = ((d - len) / d) * k, t = MASS[b] / (MASS[a] + MASS[b]), q = 1 - t;
    p[A] += x * e * t; p[A + 1] += y * e * t; p[A + 2] += z * e * t; p[D] -= x * e * q; p[D + 1] -= y * e * q; p[D + 2] -= z * e * q;
  }
  private apart(a: number, b: number, least: number) { if (this.dist(a, b) < least) this.keep(a, b, least, 0.6); }
  /** Knees only bend forwards and elbows only back, give or take a little to the side. */
  private bend(a: number, m: number, e: number, z: V3, way: number, x: V3, side: number) {
    const p = this.p, d: V3 = [z[0] * way + x[0] * side, z[1] * way + x[1] * side, z[2] * way + x[2] * side], c = this.mid(a, e), v = this.to(m, c), out = dot(v, d); if (out > -0.005) return;
    const k = -out * 0.5; for (let i = 0; i < 3; i++) { p[m * 3 + i] += d[i] * k; p[a * 3 + i] -= d[i] * k * 0.3; p[e * 3 + i] -= d[i] * k * 0.3; }
  }
  /** Thighs: not behind the back, and not wider than a split allows. */
  private spread(hip: number, knee: number, f: { x: V3; y: V3; z: V3 }, wide: number, side: number) {
    const v = this.to(knee, this.at(hip)), l = Math.hypot(...v) || 1, back = dot(v, f.z) / l, out = (dot(v, f.x) * side) / l, up = dot(v, f.y) / l, p = this.p;
    const fix = (d: V3, k: number) => { for (let i = 0; i < 3; i++) p[knee * 3 + i] += d[i] * k * l * 0.4; };
    if (back < -0.35) fix(f.z, -0.35 - back); if (out > wide) fix(f.x, (wide - out) * side); if (out < -0.35) fix(f.x, (-0.35 - out) * side); if (up > 0.55) fix(f.y, 0.55 - up);
  }
}
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
