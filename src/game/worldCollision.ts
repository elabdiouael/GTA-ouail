/** Collisions and limits for the whole map: Solaris boxes, the bridge railings and the Oujda footprints. Pure code. */
import { bridgeDeck, oujda } from './oujda/oujdaWorld';
import type { PushResult } from './oujda/polygonColliders';
import { CircleCollisionResult, resolveCircleAABB } from './physics';
import type { AABBCollider } from './types';
import { WORLD_HALF } from './worldData';

const push: PushResult = { x: 0, z: 0, vx: 0, vz: 0, hit: false, normalX: 0, normalZ: 0, impact: 0 };

export function collideWorld(boxes: AABBCollider[], x: number, z: number, r: number, vx = 0, vz = 0, y = 0): CircleCollisionResult {
  if (!oujda || z < 286) return resolveCircleAABB(x, z, r, boxes, vx, vz, y);
  const deck = bridgeDeck(z), lim = 8.75 - Math.min(r, 1.6);
  if (deck > 0.4 && Math.abs(x) < 11 && Math.abs(x) > lim && y > deck - 2 && y < deck + 1.4) {
    const n = x > 0 ? -1 : 1;
    return { x: -n * lim, z, hit: true, normalX: n, normalZ: 0, impactSpeed: Math.max(0, -vx * n) };
  }
  oujda.solids.push(x, z, r, y, vx, vz, push);
  return { x: push.x, z: push.z, hit: push.hit, normalX: push.normalX, normalZ: push.normalZ, impactSpeed: push.impact };
}

export interface CarBody { x: number; y: number; z: number; vx: number; vz: number; heading: number; halfW: number; halfL: number }
/** Cars are two circles (nose and tail), so they fit through the alleys; the nose slides along a wall instead of sticking to it. */
export function collideCar(boxes: AABBCollider[], v: CarBody): CircleCollisionResult {
  if (!oujda || v.z < 286) return resolveCircleAABB(v.x, v.z, 2.15, boxes, v.vx, v.vz, v.y);
  const r = v.halfW + 0.12, off = Math.max(0, v.halfL - v.halfW), out: CircleCollisionResult = { x: v.x, z: v.z, hit: false, normalX: 0, normalZ: 0, impactSpeed: 0 };
  for (const s of off > 2.4 ? [1, 0, -1] : [1, -1]) {
    const ox = Math.sin(v.heading) * off * s, oz = Math.cos(v.heading) * off * s, c = collideWorld(boxes, out.x + ox, out.z + oz, r, v.vx, v.vz, v.y);
    if (!c.hit) continue;
    const dx = c.x - ox - out.x, dz = c.z - oz - out.z;
    out.x += dx; out.z += dz; out.hit = true; out.normalX = c.normalX; out.normalZ = c.normalZ; out.impactSpeed = Math.max(out.impactSpeed, c.impactSpeed);
    const side = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
    v.heading += Math.max(-0.09, Math.min(0.09, (side * s * 0.5) / Math.max(1, off)));
  }
  return out;
}

/** The world widens from Solaris (±760 m) to Oujda; the limit moves gradually so nobody is snapped sideways. */
export function limitX(x: number, z: number): number {
  const h = oujda ? WORLD_HALF + (oujda.bounds.x1 - WORLD_HALF) * Math.max(0, Math.min(1, (z - 200) / 440)) : WORLD_HALF;
  return Math.max(-h, Math.min(h, x));
}
export const limitZ = (z: number) => Math.max(-WORLD_HALF, Math.min(oujda ? oujda.bounds.z1 : WORLD_HALF, z));

/** 0..1: how far a segment gets before a wall of Oujda stops it. */
export const clearFraction = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  oujda && Math.max(z0, z1) > 600 ? oujda.solids.raycast(x0, y0, z0, x1, y1, z1) : 1;
