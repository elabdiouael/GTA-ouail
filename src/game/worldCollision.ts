/** Collisions with everything that stands in the city, and the limits of the map. Pure code. */
import { oujda } from './oujda/oujdaWorld';
import type { PushResult } from './oujda/polygonColliders';
import type { CircleCollisionResult } from './physics';

const push: PushResult = { x: 0, z: 0, vx: 0, vz: 0, hit: false, normalX: 0, normalZ: 0, impact: 0 };

export function collideWorld(x: number, z: number, r: number, vx = 0, vz = 0, y = 0): CircleCollisionResult {
  if (!oujda) return { x, z, hit: false, normalX: 0, normalZ: 0, impactSpeed: 0 };
  // people can walk into shops and houses, cars cannot
  if (!(r < 0.5 && y < 2.4 && oujda.interiors?.push(x, z, r, vx, vz, push))) { oujda.solids.push(x, z, r, y, vx, vz, push); if (y < 3) oujda.posts.push(r, push); }
  return { x: push.x, z: push.z, hit: push.hit, normalX: push.normalX, normalZ: push.normalZ, impactSpeed: push.impact };
}

export interface CarBody { x: number; y: number; z: number; vx: number; vz: number; heading: number; halfW: number; halfL: number }
/** Cars are two circles (nose and tail), so they fit through the alleys; the nose slides along a wall instead of sticking to it. */
export function collideCar(v: CarBody): CircleCollisionResult {
  const r = v.halfW + 0.12, off = Math.max(0, v.halfL - v.halfW), out: CircleCollisionResult = { x: v.x, z: v.z, hit: false, normalX: 0, normalZ: 0, impactSpeed: 0 };
  for (const s of off > 2.4 ? [1, 0, -1] : [1, -1]) {
    const ox = Math.sin(v.heading) * off * s, oz = Math.cos(v.heading) * off * s, c = collideWorld(out.x + ox, out.z + oz, r, v.vx, v.vz, v.y);
    if (!c.hit) continue;
    const dx = c.x - ox - out.x, dz = c.z - oz - out.z;
    out.x += dx; out.z += dz; out.hit = true; out.normalX = c.normalX; out.normalZ = c.normalZ; out.impactSpeed = Math.max(out.impactSpeed, c.impactSpeed);
    const side = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
    v.heading += Math.max(-0.09, Math.min(0.09, (side * s * 0.5) / Math.max(1, off)));
  }
  return out;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const limitX = (x: number) => (oujda ? clamp(x, oujda.bounds.x0 + 4, oujda.bounds.x1 - 4) : x);
export const limitZ = (z: number) => (oujda ? clamp(z, oujda.bounds.z0 + 4, oujda.bounds.z1 - 4) : z);

/** 0..1: how far a segment gets before a wall stops it. */
export const clearFraction = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  !oujda ? 1 : oujda.interiors ? oujda.interiors.raycast(oujda.solids, x0, y0, z0, x1, y1, z1) : oujda.solids.raycast(x0, y0, z0, x1, y1, z1);
