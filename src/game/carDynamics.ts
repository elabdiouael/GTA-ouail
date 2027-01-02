/**
 * How cars drive: tyres that hold, slip and slide, weight that moves to the front under braking and to the outside in bends, an engine
 * with a torque curve behind a gearbox, and a body on springs over four wheels that each follow the ground. Pure code.
 *
 * Axes: forward (sin h, cos h), left (cos h, -sin h); a growing heading turns left. `steerAngle` keeps the game's sign: positive is right.
 */
import type { VehicleKind } from './types';

const G = 9.81, PEAK = 0.14, B = 2.08 / PEAK, C = 1.4;            // slip angle (rad) where a tyre holds best, and the shape of its curve
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const SHIFTS = [0.17, 0.3, 0.45, 0.63, 0.83, 1.06];                // top of each gear as a share of the top speed

/** grip, height of the centre of mass (m), share of the drive at the rear, spring frequency (Hz), lean per m/s², seconds per gear change */
interface Setup { mu: number; cg: number; rear: number; hz: number; lean: number; shift: number }
const SETUP: Partial<Record<VehicleKind, Setup>> = {
  hypercar: { mu: 1.32, cg: 0.42, rear: 0.7, hz: 2.3, lean: 0.0035, shift: 0.07 }, muscle: { mu: 1.1, cg: 0.5, rear: 1, hz: 1.7, lean: 0.0055, shift: 0.16 },
  sedan: { mu: 1.02, cg: 0.54, rear: 0.1, hz: 1.45, lean: 0.0068, shift: 0.2 }, taxi: { mu: 0.95, cg: 0.56, rear: 0.1, hz: 1.35, lean: 0.0078, shift: 0.26 },
  police: { mu: 1.12, cg: 0.5, rear: 1, hz: 1.7, lean: 0.0056, shift: 0.14 }, suv: { mu: 0.96, cg: 0.74, rear: 0.5, hz: 1.3, lean: 0.0088, shift: 0.2 }, swat: { mu: 0.98, cg: 0.8, rear: 0.5, hz: 1.25, lean: 0.008, shift: 0.2 },
  pickup: { mu: 0.92, cg: 0.72, rear: 1, hz: 1.3, lean: 0.0085, shift: 0.24 }, van: { mu: 0.86, cg: 0.8, rear: 0.1, hz: 1.2, lean: 0.0095, shift: 0.28 },
  bus: { mu: 0.76, cg: 1.1, rear: 1, hz: 0.95, lean: 0.01, shift: 0.42 }, truck: { mu: 0.74, cg: 1.1, rear: 1, hz: 1.05, lean: 0.01, shift: 0.42 }, moto: { mu: 1.0, cg: 0.5, rear: 1, hz: 2, lean: 0.004, shift: 0.16 },
};
const setup = (k: VehicleKind) => SETUP[k] ?? SETUP.sedan!;
export type Ground = 'road' | 'path' | 'grass' | 'dirt' | string | undefined;
const HOLD: Record<string, number> = { grass: 0.58, dirt: 0.66, sand: 0.5, earth: 0.66 };
export const gripOf = (g: Ground) => (g && HOLD[g]) || 1;

/** What the car remembers from one moment to the next. */
export interface CarState {
  gear: number; rpm: number; shift: number; ax: number; ay: number;
  /** how far each axle is over the limit (0 holds, 1 slides) and wheels spinning or locked at the rear */
  slipF: number; slipR: number; spin: number; locked: boolean;
  /** sprung body: height, nose-down pitch and lean to the right as seen against level ground, with their speeds */
  y: number; vy: number; pitch: number; vp: number; roll: number; vr: number;
  /** ground under the wheels (front left, front right, rear left, rear right), and the plane through it */
  w: [number, number, number, number]; planeY: number; planeP: number; planeR: number; fresh: boolean;
}
export const newCarState = (): CarState => ({ gear: 1, rpm: 0.15, shift: 0, ax: 0, ay: 0, slipF: 0, slipR: 0, spin: 0, locked: false, y: 0, vy: 0, pitch: 0, vp: 0, roll: 0, vr: 0, w: [0, 0, 0, 0], planeY: 0, planeP: 0, planeR: 0, fresh: true });

export interface DriveInput {
  vx: number; vz: number; heading: number; angularVel: number; steerAngle: number;
  throttle: number; steerInput: number; handbrake: boolean; nitro: boolean;
  kind: VehicleKind; halfL: number; maxSpeed: number; accel: number; health?: number; grip?: number; dt: number;
  /** computer drivers turn the wheel where they want it at once */
  sharp?: boolean;
}
export interface DriveOutput { vx: number; vz: number; speed: number; heading: number; angularVel: number; steerAngle: number; gear: number; rpmRatio: number; isDrifting: boolean; shifted: boolean }

/** share of full torque at r = revs / limit */
const torque = (r: number) => (r >= 1.04 ? 0 : r < 0.62 ? 0.66 + 0.34 * smooth((r - 0.08) / 0.54) : 1 - 0.2 * ((r - 0.62) / 0.42) ** 2);
/** best acceleration off the line, m/s² (before the tyres have their say) */
export const launch = (accel: number) => 0.0052 * accel * accel + 0.155 * accel + 0.9;
/** how much of the pull is left in each gear; a little kinder than real ratios, so the top of the speedometer is within reach of a street */
const PULL = SHIFTS.map((x) => (SHIFTS[0] / x) ** 0.6);
/** Sideways hold of a tyre for a slip angle: rises, peaks, then lets go a little. */
export const tyre = (slip: number) => Math.sin(C * Math.atan(B * slip));

export function drive(i: DriveInput, s: CarState): DriveOutput {
  const S = setup(i.kind), two = i.kind === 'moto', L = Math.max(two ? 1.55 : 1.9, i.halfL * 1.16), a = L * (i.kind === 'hypercar' ? 0.56 : 0.48), b = L - a, iz = a * b * 1.08, mu = S.mu * (i.grip ?? 1), top = i.maxSpeed, hurt = i.health !== undefined && i.health < 35 ? 0.7 + (i.health / 35) * 0.3 : 1;
  const peak = launch(i.accel) * hurt * (i.nitro ? 1.45 : 1), last = SHIFTS[5], drag = (launch(i.accel) * PULL[5] * torque(1 / last) - 0.16) / (top * top) * (i.nitro ? 0.62 : 1) * (1 + (1 - Math.min(1, i.grip ?? 1)) * 2.5);
  let h = i.heading, w = i.angularVel, st = i.steerAngle, shifted = false;
  let f = i.vx * Math.sin(h) + i.vz * Math.cos(h), l = i.vx * Math.cos(h) - i.vz * Math.sin(h);
  const n = Math.max(1, Math.ceil(i.dt / (1 / 120))), dt = i.dt / n; let drift = false;
  for (let k = 0; k < n; k++) {
    const v = Math.abs(f), back = f < -0.3, beta = v > 3 ? Math.atan2(l, v) : 0;
    // ---- hands: less lock the faster it goes, and the wheels follow the slide by themselves as a real steering rack does
    const lock = Math.min(0.6, Math.atan((L * mu * G * 1.05) / Math.max(1, v * v)) + 0.1), catching = Math.abs(beta) > 0.07 && !back ? -beta * (i.handbrake ? 0.5 : 0.8) - w * 0.05 : 0;
    const want = clamp(i.steerInput * lock + catching, -0.62, 0.62), rate = i.sharp ? 7 : Math.abs(want) < Math.abs(st) || want * st < 0 ? 3.4 : 2.5 - Math.min(1.1, v * 0.03);
    st += clamp(want - st, -rate * dt, rate * dt);
    const d = -st, cd = Math.cos(d), sd = Math.sin(d);
    // ---- gearbox
    const throttle = s.shift > 0 ? 0 : Math.max(0, i.throttle);
    if (s.shift > 0) s.shift -= dt;
    if (i.throttle < -0.01 && f < 0.6) s.gear = -1; else if (s.gear < 1 && i.throttle >= 0) s.gear = 1;
    const reach = (g: number) => top * SHIFTS[g - 1]; let r = s.gear < 0 ? v / (top * 0.24) : v / reach(s.gear);
    if (s.gear > 0 && s.shift <= 0) {
      if (s.gear < 6 && r > 0.6 + 0.34 * Math.max(0, i.throttle)) { s.gear++; s.shift = S.shift; shifted = true; }
      else if (s.gear > 1 && v / reach(s.gear - 1) < 0.42 + 0.28 * Math.max(0, i.throttle)) { s.gear--; s.shift = S.shift * 0.6; }
      r = v / reach(s.gear);
    }
    const idle = 0.13 + 0.3 * Math.abs(i.throttle) * (1 - Math.min(1, v / (top * 0.1)));                      // the clutch slips when moving off
    s.rpm += (Math.min(1, Math.max(idle, r) + s.spin * 0.25) - s.rpm) * (1 - Math.exp(-(s.shift > 0 ? 9 : 16) * dt));
    // ---- weight on each axle, per kilogram
    const nf = Math.max(1, (G * b - s.ax * S.cg) / L), nr = Math.max(1, (G * a + s.ax * S.cg) / L);
    const af = Math.atan2(l + w * a, Math.max(v, 1.2)) - d * (back ? -1 : 1), ar = Math.atan2(l - w * b, Math.max(v, 1.2));
    // ---- engine, brakes
    let xf = 0, xr = 0, spin = 0;
    if (throttle > 0 && !back) { const e = throttle * peak * PULL[s.gear - 1] * torque(Math.max(r, 0.25)); xr += e * S.rear; xf += e * (1 - S.rear); }
    else if (i.throttle < 0 && s.gear < 0) { const e = -i.throttle * peak * 0.55 * torque(Math.min(1.1, r)); xr -= e * S.rear; xf -= e * (1 - S.rear); }
    else if (i.throttle < 0) { const e = -i.throttle * mu * G * 1.02; xf -= e * 0.64; xr -= e * 0.36; }
    if (throttle > 0 && back) { xf -= -mu * G * 0.6; xr -= -mu * G * 0.36; }                                      // rolling backwards: the pedal stops it first
    const ease = Math.abs(ar) < PEAK ? 1 : 1 - 0.5 * smooth((Math.abs(ar) - PEAK) / 0.3);                         // stability control takes some power away in a slide
    const capF = mu * nf, capR = mu * nr * (two ? 1.3 : 1.07); if (xr > 0) { xr *= ease; if (xr > capR * 0.93) { spin = Math.min(1, xr / capR - 0.9); xr = capR * 0.93; } } else xr = Math.max(xr, -capR * 0.9);
    xf = clamp(xf, -capF * 0.92, capF * 0.9);
    s.locked = i.handbrake && v > 1; if (s.locked) xr = -Math.sign(f) * capR * 0.72;
    // ---- tyres: what goes into pulling or braking is missing sideways
    const left = (x: number, cap: number) => Math.sqrt(Math.max(0.12, 1 - (x / cap) ** 2)), yf = -capF * tyre(af) * left(xf, capF), yr = -capR * tyre(ar) * (s.locked ? 0.44 + 0.4 * smooth((Math.abs(ar) - 0.35) / 0.5) : left(xr, capR));
    const roll = smooth((v - 1.2) / 3.2);
    const air = drag * f * v + Math.sign(f) * Math.min(v / dt, 0.16 + (Math.abs(i.throttle) < 0.02 ? 0.55 + (s.gear > 0 ? 0.9 * (SHIFTS[0] / SHIFTS[s.gear - 1]) * Math.min(1, v / 4) : 0.8) : 0) + (1 - Math.min(1, i.grip ?? 1)) * 1.6);
    const fx = xf * cd - yf * sd * roll + xr - air, fy = yf * cd + xf * sd + yr;
    // ---- below walking pace tyres simply roll where they point
    const df = fx + w * l, dl = fy - w * f, dw = (a * (yf * cd + xf * sd) - b * yr) / iz;
    const f0 = f; f += df * dt; if (i.throttle <= 0 && f0 * f < 0 && !(i.throttle < 0 && s.gear < 0)) f = 0;
    l += dl * dt * roll; w += dw * dt * roll; w *= Math.exp(-(0.35 + 2.2 * smooth((Math.abs(beta) - 0.45) / 0.5)) * dt);      // a long slide does not have to end in a spin
    if (roll < 1) { const q = (1 - roll) * (1 - Math.exp(-18 * dt)), wk = (f * Math.tan(d)) / L; w += (wk - w) * q; l += (wk * b - l) * q; }
    h += w * dt;
    s.ax += (clamp(fx, -14, 14) - s.ax) * (1 - Math.exp(-14 * dt)); s.ay += (clamp(fy, -14, 14) * roll - s.ay) * (1 - Math.exp(-14 * dt));
    const ex = 1 - Math.exp(-12 * dt); s.slipF += (smooth((Math.abs(af) - PEAK * 0.9) / 0.16) * roll - s.slipF) * ex; s.slipR += (Math.max(smooth((Math.abs(ar) - PEAK * 0.9) / 0.16), s.locked ? 0.8 : 0) * roll - s.slipR) * ex; s.spin += (spin - s.spin) * ex;
    drift = Math.abs(beta) > 0.17 && v > 6;
  }
  if (Math.abs(i.throttle) < 0.02 && Math.abs(f) < 0.25) { f *= Math.exp(-10 * i.dt); l *= Math.exp(-10 * i.dt); w *= Math.exp(-10 * i.dt); }
  return { vx: f * Math.sin(h) + l * Math.cos(h), vz: f * Math.cos(h) - l * Math.sin(h), speed: f, heading: h, angularVel: w, steerAngle: st, gear: s.gear, rpmRatio: s.rpm, isDrifting: drift || (i.handbrake && Math.abs(f) > 8 && Math.abs(i.steerInput) > 0.2), shifted };
}

/** Body on its springs. `ground` gives the height under a point; returns nothing, everything ends up in the state. */
export function suspend(s: CarState, kind: VehicleKind, x: number, z: number, heading: number, halfW: number, halfL: number, speed: number, grounded: boolean, ground: (x: number, z: number) => number, dt: number, rough = 0) {
  const S = setup(kind), sh = Math.sin(heading), ch = Math.cos(heading), tw = halfW * 0.82, tl = halfL * 0.6, k = s.fresh ? 1 : 1 - Math.exp(-(14 + Math.abs(speed) * 2.2) * dt);
  for (let i = 0; i < 4; i++) { const lx = i & 1 ? -tw : tw, lz = i < 2 ? tl : -tl; s.w[i] += (ground(x + ch * lx + sh * lz, z - sh * lx + ch * lz) - s.w[i]) * k; }
  const [fl, fr, rl, rr] = s.w; s.planeY = (fl + fr + rl + rr) / 4; s.planeP = Math.atan2((rl + rr - fl - fr) / 2, tl * 2); s.planeR = Math.atan2((fl + rl - fr - rr) / 2, tw * 2);
  const P = s.planeP - s.ax * S.lean * 0.8, R = kind === 'moto' && halfW < 0.5 ? s.planeR - Math.atan2(clamp(s.ay, -6, 6), G) : s.planeR + s.ay * S.lean, W = 2 * Math.PI * S.hz, bump = rough && grounded ? (Math.random() - 0.5) * rough * Math.min(1, Math.abs(speed) / 14) : 0;
  if (s.fresh) { s.y = s.planeY; s.pitch = P; s.roll = R; s.vy = s.vp = s.vr = 0; s.fresh = false; return; }
  const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
  for (let i = 0; i < n; i++) {
    if (grounded) s.vy += (-W * W * (s.y - s.planeY) - 0.8 * W * s.vy + bump * 60) * h;
    s.vp += (-W * W * 1.2 * (s.pitch - P) - 0.75 * W * s.vp + bump * 14) * h; s.vr += (-W * W * (s.roll - R) - 0.7 * W * s.vr + bump * 9) * h;
    s.y += s.vy * h; s.pitch += s.vp * h; s.roll += s.vr * h;
  }
  const t = 0.12; if (s.y < s.planeY - t) { s.y = s.planeY - t; s.vy = Math.max(0, s.vy) * 0.3; } else if (grounded && s.y > s.planeY + t) { s.y = s.planeY + t; s.vy = Math.min(0, s.vy); }
}
