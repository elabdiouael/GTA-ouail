/**
 * Getting in, getting out and pulling people out of cars, written as choreography: where hips, feet and hands are at every moment,
 * in the car's own frame (x = its left, y = up from the road, z = forward). Pure code; the people rig turns it into a pose.
 */
export type V3 = [number, number, number];
export type Grip = 'none' | 'hold' | 'open' | 'wheel' | 'flat' | 'fist';
export interface Body {
  hip: V3;
  /** yaw against the car, 0 = forwards, positive = towards its left */
  face: number;
  /** torso: forward lean of the whole body, extra bend of the back, lean to its left */
  pitch: number; bend: number; roll: number;
  look: number; nod: number;
  /** left, right; ankles and wrists. A missing hand hangs down. */
  feet: [V3, V3]; hands: [V3 | null, V3 | null]; grip: [Grip, Grip];
  /** where knees point: 0 forwards, 1 up (sitting), -1 down (on all fours) */
  knee: number;
  /** people shrink a little to fit behind the wheel */
  scale: number;
}
export interface Cab {
  /** driver's seat, half width, height of the ground beside the car (kerb), door handle now (null: no door that opens) */
  seat: V3; halfW: number; ground: number; door: V3 | null;
}
export const SEATED = 0.88, DURATION = { open: 0.42, drag: 1.25, out: 1.0, enter: 0.95, exit: 0.85, getUp: 1.25 };
const TAU = Math.PI * 2;

/** Smooth curve through [time, value...] keys. */
export function along(keys: number[][], t: number): number[] {
  const n = keys.length; if (t <= keys[0][0]) return keys[0].slice(1); if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0; while (t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, p = keys[i - 1], q = keys[i + 2], out: number[] = [];
  for (let k = 1; k < a.length; k++) {
    const slope = (b[k] - a[k]) / h;
    // flat at the ends and where the motion turns round, so nothing overshoots
    const lim = (s: number) => (s * slope <= 0 ? 0 : Math.sign(slope) * Math.min(Math.abs(s), 3 * Math.abs(slope)));
    const m0 = p ? lim((b[k] - p[k]) / (b[0] - p[0])) : 0, m1 = q ? lim((q[k] - a[k]) / (q[0] - a[0])) : 0, u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * h * m1);
  }
  return out;
}
const at3 = (keys: number[][], t: number) => along(keys, t) as V3, at1 = (keys: number[][], t: number) => along(keys, t)[0];

// ------------------------------------------------------------------ fixed spots round the car
/** Where the driver stands to open the door: behind the swing of it. */
export const doorStep = (c: Cab): V3 => [c.halfW + 0.66, c.ground, c.seat[2] - 0.22];
const seatHip = (c: Cab): V3 => [c.seat[0], c.seat[1] + 0.13, c.seat[2]];
const pedal = (c: Cab, s: 1 | -1): V3 => [c.seat[0] + s * 0.13, c.seat[1] - 0.13, c.seat[2] + 0.56];
const wheel = (c: Cab, s: 1 | -1): V3 => [c.seat[0] + s * 0.155, c.seat[1] + 0.42, c.seat[2] + 0.35];
const handle = (c: Cab): V3 => c.door ?? [c.halfW, c.seat[1] + 0.42, c.seat[2] + 0.1];
const ANKLE = 0.09;
/** Two feet under a standing person. */
const stance = (x: number, z: number, y: number, face: number, wide = 0.11): [V3, V3] => [[x + Math.cos(face) * wide, y + ANKLE, z - Math.sin(face) * wide], [x - Math.cos(face) * wide, y + ANKLE, z + Math.sin(face) * wide]];
/** One step: stays at a until t0, lands on b at t1, lifted in between. */
const step = (a: V3, b: V3, t0: number, t1: number, t: number, lift = 0.14): V3 => {
  const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0))), s = u * u * (3 - 2 * u), h = Math.max(a[1], b[1]) + lift, y = a[1] + (b[1] - a[1]) * s;
  return [a[0] + (b[0] - a[0]) * s, y + (h - y) * Math.sin(Math.PI * u) ** 2, a[2] + (b[2] - a[2]) * s];
};
const mixed = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const ease = (t: number, a: number, b: number) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
export const IN = -Math.PI / 2;                                    // facing the car from its left side

/** Behind the wheel, exactly as the seated pose has it. */
export function sitting(c: Cab): Body {
  return { hip: seatHip(c), face: 0, pitch: -0.24, bend: 0.1, roll: 0, look: 0, nod: 0.1, feet: [pedal(c, 1), pedal(c, -1)], hands: [wheel(c, 1), wheel(c, -1)], grip: ['wheel', 'wheel'], knee: 1, scale: SEATED };
}
/** Left hand on the handle, door coming open. p: 0..1 */
export function openDoor(c: Cab, p: number): Body {
  const d = doorStep(c), pull = ease(p, 0.25, 1);
  return {
    hip: [d[0] + 0.05 - 0.1 * ease(p, 0, 0.3) + 0.12 * pull, c.ground + 0.92, d[2] + 0.02 - 0.05 * pull], face: IN + 0.12 * (1 - pull), pitch: 0.16 - 0.1 * pull, bend: 0.1, roll: -0.05 * pull, look: 0.35 - 0.2 * pull, nod: 0.22,
    feet: [step(stance(d[0], d[2], c.ground, IN)[0], [d[0] + 0.1, c.ground + ANKLE, d[2] + 0.12], 0.35, 0.75, p, 0.05), stance(d[0], d[2], c.ground, IN, 0.14)[1]],
    hands: [handle(c), null], grip: ['hold', 'none'], knee: 0, scale: 1,
  };
}
/** Ducks under the roof: right foot first, then the seat, then the left foot. */
export function getIn(c: Cab, p: number): Body {
  const d = doorStep(c), s = seatHip(c), [sx, sy, sz] = c.seat, g = c.ground, high = sy > 0.75, low = Math.max(sy + 0.27, g + 0.5), w = c.halfW, [fl, fr] = stance(d[0], d[2], g, IN), bike = w < 0.7;
  const out: V3 = [w + 0.34, g + ANKLE, sz + 0.14], sill: V3 = [w - 0.12, Math.max(g + 0.25, sy - 0.32), sz + 0.18];
  const right = high ? (p < 0.4 ? step(fr, sill, 0.06, 0.34, p, 0.12) : step(sill, pedal(c, -1), 0.5, 0.78, p, 0.1)) : step(fr, pedal(c, -1), 0.06, 0.46, p, bike ? 0.34 : 0.2);
  const left = p < 0.5 ? step(fl, out, 0.1, 0.34, p, 0.05) : step(out, pedal(c, 1), 0.56, 0.92, p, 0.16);
  return {
    hip: at3([[0, d[0], g + 0.92, d[2]], [0.22, w + 0.44, g + (high ? 0.94 : 0.84), sz - 0.1], [0.48, w - 0.02, high ? sy + 0.42 : low, sz - 0.03], [0.74, sx + (w - sx) * 0.22, sy + 0.2, sz], [1, ...s]], p),
    face: at1([[0, IN], [0.25, IN * 0.55], [0.5, 0.28], [0.75, 0.18], [1, 0]], p),
    pitch: at1([[0, 0.06], [0.24, 0.42], [0.48, high ? 0.5 : 0.78], [0.74, 0.28], [1, -0.24]], p), bend: at1([[0, 0.05], [0.45, 0.32], [1, 0.1]], p), roll: at1([[0, 0], [0.45, -0.16], [0.8, -0.04], [1, 0]], p),
    look: at1([[0, 0.1], [0.5, -0.2], [1, 0]], p), nod: at1([[0, 0.1], [0.45, -0.15], [1, 0.1]], p), feet: [left, right],
    hands: [p < 0.62 ? mixed(handle(c), [w - 0.02, sy + 0.6, sz + 0.34], ease(p, 0.05, 0.3)) : mixed([w - 0.02, sy + 0.6, sz + 0.34], wheel(c, 1), ease(p, 0.62, 0.9)), mixed([w - 0.05, sy + 0.72, sz + 0.1], wheel(c, -1), ease(p, 0.3, 0.68))],
    grip: [p < 0.66 ? 'hold' : 'wheel', p < 0.4 ? 'open' : 'wheel'], knee: ease(p, 0.35, 0.8), scale: 1 - (1 - SEATED) * ease(p, 0.3, 0.9),
  };
}
/** Left foot out, up through the door, a hand on the frame. */
export function getOut(c: Cab, p: number, handsUp = false): Body {
  const d = doorStep(c), s = seatHip(c), [sx, sy, sz] = c.seat, g = c.ground, w = c.halfW, end: V3 = [d[0] + 0.02, g, sz + 0.02], f1 = 1.05, [fl, fr] = stance(end[0], end[2], g, f1), high = sy > 0.75;
  const first: V3 = [w + 0.3, g + ANKLE, sz + 0.26], frame: V3 = [w - 0.03, sy + 0.68, sz + 0.36];
  const up = (k: 1 | -1, hip: V3, face: number): V3 => [hip[0] + Math.cos(face) * k * 0.3 + Math.sin(face) * 0.14, hip[1] + 0.84, hip[2] - Math.sin(face) * k * 0.3 + Math.cos(face) * 0.14];
  const hip = at3([[0, ...s], [0.3, sx + (w - sx) * 0.3, sy + 0.2, sz + 0.02], [0.56, w + 0.06, Math.max(high ? sy + 0.2 : sy + 0.34, g + 0.6), sz + 0.08], [0.8, w + 0.42, g + 0.86, sz + 0.04], [1, end[0], g + 0.92, end[2]]], p), face = at1([[0, 0], [0.3, 0.55], [0.6, 1.2], [1, f1]], p);
  return {
    hip, face, pitch: at1([[0, -0.24], [0.3, 0.2], [0.55, 0.62], [0.8, 0.26], [1, 0.03]], p), bend: at1([[0, 0.1], [0.5, 0.26], [1, 0.02]], p), roll: at1([[0, 0], [0.5, 0.08], [1, 0]], p),
    look: at1([[0, 0], [0.3, 0.4], [1, 0]], p), nod: at1([[0, 0.1], [0.5, 0.1], [1, 0]], p),
    feet: [p < 0.66 ? step(pedal(c, 1), first, 0.08, 0.38, p, 0.18) : step(first, fl, 0.7, 0.95, p, 0.05), step(pedal(c, -1), fr, 0.42, 0.8, p, 0.2)],
    hands: handsUp ? [mixed(wheel(c, 1), up(1, hip, face), ease(p, 0, 0.2)), mixed(wheel(c, -1), up(-1, hip, face), ease(p, 0, 0.2))]
      : [p < 0.72 ? mixed(wheel(c, 1), frame, ease(p, 0.02, 0.24)) : null, p < 0.5 ? mixed(wheel(c, -1), [sx + 0.05, sy + 0.1, sz - 0.1], ease(p, 0.05, 0.3)) : null],
    grip: handsUp ? ['open', 'open'] : ['hold', 'flat'], knee: 1 - ease(p, 0.25, 0.72), scale: SEATED + (1 - SEATED) * ease(p, 0.15, 0.7),
  };
}
/** The thief: reaches in, gets a grip, hauls backwards and swings the driver past. Hands follow the victim (`hold` 0..1 says how firmly). */
export function pullOut(c: Cab, p: number): Body & { hold: number } {
  const d = doorStep(c), g = c.ground, w = c.halfW, sz = c.seat[2], [fl, fr] = stance(d[0], d[2], g, IN, 0.15);
  const back: V3 = [w + 0.92, g + ANKLE, sz - 0.78], brace: V3 = [w + 0.5, g + ANKLE, sz - 0.34];
  return {
    hip: at3([[0, d[0], g + 0.92, d[2]], [0.26, w + 0.36, g + 0.84, sz - 0.16], [0.36, w + 0.38, g + 0.8, sz - 0.18], [0.6, w + 0.74, g + 0.79, sz - 0.5], [0.78, w + 0.84, g + 0.84, sz - 0.58], [1, d[0], g + 0.92, d[2] - 0.04]], p),
    face: at1([[0, IN], [0.3, IN + 0.25], [0.55, IN + 0.95], [0.76, 0.75], [1, IN]], p),
    pitch: at1([[0, 0.06], [0.26, 0.62], [0.38, 0.5], [0.58, 0.1], [0.76, 0.42], [1, 0.04]], p), bend: at1([[0, 0.1], [0.28, 0.35], [0.6, 0.12], [0.78, 0.3], [1, 0.05]], p), roll: at1([[0, 0], [0.5, 0.12], [0.8, -0.1], [1, 0]], p),
    look: 0, nod: at1([[0, 0.2], [0.3, 0.05], [1, 0.1]], p),
    feet: [p < 0.5 ? step(fl, brace, 0.04, 0.22, p, 0.05) : step(brace, fl, 0.78, 0.97, p, 0.06), p < 0.75 ? step(fr, back, 0.36, 0.56, p, 0.08) : step(back, fr, 0.8, 0.99, p, 0.06)],
    hands: [null, null], grip: p < 0.18 || p > 0.8 ? ['open', 'open'] : ['hold', 'hold'], knee: 0, scale: 1, hold: ease(p, 0.05, 0.24) * (1 - ease(p, 0.78, 0.9)),
  };
}
/** The driver: flinches, is dragged over the sill, stumbles and lands on hands and knees. Runs on past 1 (up to 1 + getUp/drag) while getting back up. */
export function draggedOut(c: Cab, p: number): Body {
  const s = seatHip(c), [sx, sy, sz] = c.seat, g = c.ground, w = c.halfW, x4 = w + 1.75, z4 = sz + 0.16, high = sy > 0.75;
  const hip = at3([[0, ...s], [0.16, sx - 0.06, sy + 0.14, sz], [0.34, sx + 0.06, sy + 0.18, sz + 0.02], [0.5, w - 0.08, Math.max(sy + 0.3, g + 0.55), sz + 0.08], [0.64, w + 0.5, g + (high ? 0.85 : 0.72), sz + 0.14], [0.8, w + 1.02, g + 0.68, sz + 0.16], [1, x4, g + 0.43, z4], [1.3, x4 + 0.08, g + 0.42, z4], [1.6, x4 + 0.22, g + 0.62, z4], [2, x4 + 0.4, g + 0.92, z4]], p);
  const face = at1([[0, 0], [0.16, 0.3], [0.34, 0.5], [0.52, 1.15], [0.7, 1.5], [1, Math.PI / 2], [2, Math.PI / 2]], p);
  const ground = (fx: number, side: number): V3 => [hip[0] + fx, g + ANKLE, z4 - side * 0.13];
  const a: V3 = [w + 0.5, g + ANKLE, sz + 0.3], b: V3 = [w + 0.95, g + ANKLE, sz + 0.02], floor = (side: number): V3 => [x4 + 0.52, g + 0.06, z4 - side * 0.21], kl = ground(-0.42, 1), kr = ground(-0.42, -1);
  return {
    hip, face, pitch: at1([[0, -0.24], [0.16, -0.3], [0.34, 0.05], [0.5, 0.6], [0.66, 0.72], [0.8, 0.8], [1, 1.34], [1.3, 1.36], [1.6, 0.9], [2, 0.06]], p), bend: at1([[0, 0.1], [0.5, 0.35], [1, 0.05], [1.3, 0.1], [2, 0]], p), roll: at1([[0, 0], [0.16, -0.2], [0.5, 0.1], [0.7, 0], [2, 0]], p),
    look: at1([[0, 0], [0.12, 0.8], [0.34, 0.5], [0.6, 0], [2, 0]], p), nod: at1([[0, 0.1], [0.6, -0.2], [1, -0.7], [1.5, -0.4], [2, 0]], p),
    feet: [p < 0.72 ? step(pedal(c, 1), a, 0.38, 0.58, p, 0.2) : p < 1.4 ? step(a, kl, 0.74, 0.98, p, 0.08) : step(kl, [x4 + 0.5, g + ANKLE, z4 - 0.14], 1.42, 1.66, p, 0.06), p < 0.84 ? step(pedal(c, -1), b, 0.48, 0.74, p, 0.22) : p < 1.55 ? step(b, kr, 0.84, 1, p, 0.05) : step(kr, [x4 + 0.34, g + ANKLE, z4 + 0.13], 1.66, 1.94, p, 0.08)],
    hands: [p < 1.5 ? mixed(mixed(wheel(c, 1), mixed([hip[0] + Math.sin(face) * 0.3 + 0.1, hip[1] + 0.52, hip[2] + 0.06], [hip[0] + 0.45, hip[1] + 0.2, hip[2] - 0.2], ease(p, 0.62, 0.82)), ease(p, 0.02, 0.16)), floor(1), ease(p, 0.8, 0.98)) : null,
      p < 0.42 ? wheel(c, -1) : p < 1.5 ? mixed(mixed(wheel(c, -1), [hip[0] + 0.45, hip[1] + 0.25, hip[2] + 0.25], ease(p, 0.42, 0.62)), floor(-1), ease(p, 0.76, 0.96)) : null],
    grip: [p < 0.78 ? 'open' : 'flat', p < 0.42 ? 'wheel' : p < 0.76 ? 'open' : 'flat'],
    knee: at1([[0, 1], [0.4, 0.7], [0.62, 0], [0.84, -0.2], [1, -1], [1.3, -1], [1.6, 0], [2, 0]], p), scale: SEATED + (1 - SEATED) * ease(p, 0.3, 0.7),
  };
}
/** The same on the passenger's side. */
export function mirrored(b: Body): Body {
  const m = (v: V3): V3 => [-v[0], v[1], v[2]], h = (v: V3 | null) => v && m(v);
  return { ...b, hip: m(b.hip), face: -b.face, roll: -b.roll, look: -b.look, feet: [m(b.feet[1]), m(b.feet[0])], hands: [h(b.hands[1]), h(b.hands[0])], grip: [b.grip[1], b.grip[0]] };
}

/** Way to the driver's door without walking through the car: the next point to head for, in the car's frame. */
export function wayToDoor(x: number, z: number, halfW: number, halfL: number, door: V3): [number, number] {
  const side = halfW + 0.55, end = halfL + 0.5;
  if (x >= halfW + 0.25) return [door[0], door[2]];
  const k = z + door[2] >= 0 ? 1 : -1;                             // the shorter way round
  if (Math.abs(z) >= halfL + 0.2) return [side + 0.1, Math.sign(z) * end];
  return [x < 0 ? Math.min(x, -side) : side + 0.1, k * (end + 0.1)];
}
export const turnTo = (a: number, b: number) => { const d = (b - a) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
