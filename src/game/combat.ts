/** Gunplay as plain maths: weapon data, spread and recoil, what a bullet hits, and who the sights are drawn to. Pure code. */
import type { WeaponId } from './types';

export interface Gun {
  cooldown: number; range: number; pellets: number; body: number; head: number; legs: number;
  /** cone half-angles in radians: from the hip, aimed, what one shot adds, and how fast that settles (per second) */
  hip: number; aim: number; bloom: number; settle: number;
  /** view kick per shot (radians) */
  kick: number; side: number;
  fov: number; clip: number; reload: number; long: boolean;
}
export const GUNS: Record<Exclude<WeaponId, 'unarmed'>, Gun> = {
  pistol: { cooldown: 0.2, range: 90, pellets: 1, body: 27, head: 100, legs: 16, hip: 0.026, aim: 0.0022, bloom: 0.011, settle: 7, kick: 0.018, side: 0.005, fov: 44, clip: 12, reload: 1.1, long: false },
  carbine: { cooldown: 0.105, range: 130, pellets: 1, body: 22, head: 80, legs: 14, hip: 0.034, aim: 0.0026, bloom: 0.0052, settle: 6, kick: 0.0095, side: 0.0055, fov: 38, clip: 30, reload: 1.5, long: true },
  shotgun: { cooldown: 0.7, range: 38, pellets: 9, body: 13, head: 22, legs: 8, hip: 0.07, aim: 0.045, bloom: 0.02, settle: 5, kick: 0.045, side: 0.01, fov: 46, clip: 8, reload: 1.8, long: true },
};

export interface Steadiness { aim: number; bloom: number; speed: number; crouched: boolean; airborne: boolean; blind: boolean }
/** Half-angle of the cone the next bullet leaves in; the crosshair is drawn with the same number. */
export function spreadOf(g: Gun, s: Steadiness): number {
  const base = g.hip + (g.aim - g.hip) * s.aim, move = Math.min(1, s.speed / 6) * (0.03 - 0.02 * s.aim);
  return (base + move) * (s.crouched ? 0.7 : 1) + s.bloom + (s.airborne ? 0.05 : 0) + (s.blind ? 0.07 : 0);
}
/** A random direction inside the cone around (x,y,z); `a`,`b` are two random numbers. */
export function scatter(x: number, y: number, z: number, cone: number, a: number, b: number): [number, number, number] {
  const r = Math.tan(cone) * Math.sqrt(a), t = b * Math.PI * 2, h = Math.hypot(x, z) || 1e-6, rx = -z / h, rz = x / h, ux = -y * (x / h), uy = h, uz = -y * (z / h);
  const c = Math.cos(t) * r, s = Math.sin(t) * r, nx = x + rx * c + ux * s, ny = y + uy * s, nz = z + rz * c + uz * s, l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}

// ------------------------------------------------------------------ what a bullet hits
export interface Ray { x: number; y: number; z: number; dx: number; dy: number; dz: number }
export interface BodyTarget { x: number; y: number; z: number; /** 1 standing, about 0.6 crouched or cowering */ tall: number; out?: boolean }
export interface CarTarget { x: number; y: number; z: number; heading: number; halfW: number; halfL: number; top: number; out?: boolean }
export type Zone = 'head' | 'body' | 'legs';

/** Ray against an upright rod of radius r from y0 to y1; distance along the ray, or -1. */
function rod(r: Ray, x: number, z: number, y0: number, y1: number, rad: number): number {
  const ox = r.x - x, oz = r.z - z, h = r.dx * r.dx + r.dz * r.dz;
  let t = h > 1e-9 ? -(ox * r.dx + oz * r.dz) / h : 0, y = r.y + r.dy * t;
  if (y < y0 || y > y1) {                                        // nearest at one of the ends
    const ey = y < y0 ? y0 : y1; t = -(ox * r.dx + (r.y - ey) * r.dy + oz * r.dz); y = Math.max(y0, Math.min(y1, r.y + r.dy * t));
  }
  if (t <= 0) return -1;
  const d = Math.hypot(ox + r.dx * t, r.y + r.dy * t - y, oz + r.dz * t);
  return d > rad ? -1 : Math.max(0.01, t - Math.sqrt(rad * rad - d * d));
}
/** `pad` makes people slightly larger than life, for thumbs and for distance. */
export function hitBody(r: Ray, b: BodyTarget, pad = 0): { t: number; zone: Zone } | null {
  const k = b.tall, head = rod(r, b.x, b.z, b.y + 1.60 * k, b.y + 1.68 * k, 0.135 + pad * 0.5);
  if (head > 0) return { t: head, zone: 'head' };
  const body = rod(r, b.x, b.z, b.y + 0.98 * k, b.y + 1.34 * k, 0.24 + pad); if (body > 0) return { t: body, zone: 'body' };
  const legs = rod(r, b.x, b.z, b.y + 0.14, b.y + 0.84 * k, 0.17 + pad); return legs > 0 ? { t: legs, zone: 'legs' } : null;
}
/** A car is its body up to the window line plus the cabin, so you can shoot over the bonnet. */
export function hitCar(r: Ray, c: CarTarget): number {
  const s = Math.sin(c.heading), k = Math.cos(c.heading), ox = r.x - c.x, oz = r.z - c.z;
  const px = ox * k - oz * s, pz = ox * s + oz * k, dx = r.dx * k - r.dz * s, dz = r.dx * s + r.dz * k, oy = r.y - c.y;
  const box = (w: number, z0: number, z1: number, y0: number, y1: number) => {
    let a = 0, b = Infinity;
    for (const [o, d, lo, hi] of [[px, dx, -w, w], [oy, r.dy, y0, y1], [pz, dz, z0, z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return -1; continue; }
      const t0 = (lo - o) / d, t1 = (hi - o) / d; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); if (a > b) return -1;
    }
    return a > 0 ? a : -1;
  };
  const low = c.top > 1.9 ? c.top : c.top * 0.64, body = box(c.halfW, -c.halfL, c.halfL, 0.2, low), cab = box(c.halfW * 0.84, -c.halfL * 0.62, c.halfL * 0.36, low, c.top);
  return body < 0 ? cab : cab < 0 ? body : Math.min(body, cab);
}
export interface Hit { t: number; kind: 'none' | 'wall' | 'ground' | 'person' | 'car'; index: number; zone: Zone }
/** Nearest thing along the ray. `wall` is how far the buildings let it go. */
export function trace(r: Ray, range: number, wall: number, people: BodyTarget[], cars: CarTarget[], ground: (x: number, z: number) => number, pad = 0): Hit {
  const out: Hit = { t: Math.min(range, wall), kind: wall < range ? 'wall' : 'none', index: -1, zone: 'body' };
  if (r.dy < -0.002) {
    let t = out.t;
    for (let i = 0; i < 3; i++) { const g = ground(r.x + r.dx * t, r.z + r.dz * t); t = Math.max(0.1, Math.min(out.t, (g - r.y) / r.dy)); }
    if (t < out.t - 0.01) { out.t = t; out.kind = 'ground'; }
  }
  for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c.out || Math.hypot(c.x - r.x, c.z - r.z) - c.halfL - 1 > out.t) continue; const t = hitCar(r, c); if (t > 0 && t < out.t) { out.t = t; out.kind = 'car'; out.index = i; } }
  for (let i = 0; i < people.length; i++) {
    const b = people[i], d = Math.hypot(b.x - r.x, b.z - r.z); if (b.out || d - 1 > out.t) continue;
    const h = hitBody(r, b, pad + d * 0.0016); if (h && h.t < out.t) { out.t = h.t; out.kind = 'person'; out.index = i; out.zone = h.zone; }
  }
  return out;
}

// ------------------------------------------------------------------ help for thumbs and quick sights
export interface Pull { index: number; yaw: number; pitch: number }
/** Who the sights should settle on, and how far off they are. `cone` in radians; dangerous people count as nearer. */
export function pickTarget(eye: { x: number; y: number; z: number }, yaw: number, pitch: number, people: (BodyTarget & { threat?: boolean })[], cone: number, reach: number, clear: (i: number) => boolean): Pull | null {
  const near: { i: number; s: number; y: number; p: number }[] = [];
  people.forEach((b, i) => {
    if (b.out) return;
    const dx = b.x - eye.x, dz = b.z - eye.z, d = Math.hypot(dx, dz); if (d > reach || d < 0.8) return;
    const a = Math.atan2(dx, dz) - yaw, y = Math.atan2(Math.sin(a), Math.cos(a)), p = Math.atan2(eye.y - (b.y + 1.22 * b.tall), d) - pitch, off = Math.hypot(y, p * 0.6);
    if (off < cone) near.push({ i, s: off * (b.threat ? 0.5 : 1) + d * 0.0012, y, p });
  });
  near.sort((a, b) => a.s - b.s);
  for (const n of near.slice(0, 4)) if (clear(n.i)) return { index: n.i, yaw: n.y, pitch: n.p };
  return null;
}
