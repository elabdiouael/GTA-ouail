/** Road-following helpers for traffic and pedestrians. Pure code: no three.js, no DOM. */
import type { GraphPoint, RoadGraph } from './oujda/roadGraph';

const P: GraphPoint = { x: 0, z: 0, dx: 0, dz: 0 }, N: GraphPoint = { x: 0, z: 0, dx: 0, dz: 0 };

/** Signed turn when leaving directed edge d for n: positive = right. */
export function turnAngle(g: RoadGraph, d: number, n: number): number {
  g.sample(d, g.edges[d >> 1].len, 0, P); g.sample(n, 0, 0, N);
  return Math.atan2(P.dx * N.dz - P.dz * N.dx, P.dx * N.dx + P.dz * N.dz);
}
/** Next directed edge at the end of d. Prefers going straight and staying on big roads; U-turns only at dead ends. -1 = nowhere to go. */
export function pickNext(g: RoadGraph, d: number, rnd: () => number, minWidth = 0): number {
  let total = 0; const opts: [number, number][] = [];
  for (const n of g.nodes[g.end(d)].out) {
    if (n >> 1 === d >> 1 || g.edges[n >> 1].width < minWidth) continue;
    const a = Math.abs(turnAngle(g, d, n)), w = (a < 0.5 ? 3 : a < 1.9 ? 1 : 0.1) * (g.edges[n >> 1].big ? 1.6 : 1);
    opts.push([n, w]); total += w;
  }
  if (!opts.length) return g.edges[d >> 1].oneway ? -1 : d ^ 1;
  let r = rnd() * total;
  for (const [n, w] of opts) if ((r -= w) <= 0) return n;
  return opts[opts.length - 1][0];
}

/** Position along a path of directed edges. */
export interface Track { d: number; s: number; next: number }
/** Point `ahead` metres further along the track, `lane` metres right of the centre line (default: the driving lane). */
export function trackPoint(g: RoadGraph, t: Track, ahead: number, out: GraphPoint, extraLane = 0): GraphPoint {
  const len = g.edges[t.d >> 1].len, s = t.s + ahead;
  if (s <= len || t.next < 0) return g.sample(t.d, s, g.lane(t.d) + extraLane, out);
  return g.sample(t.next, s - len, g.lane(t.next) + extraLane, out);
}
/** Moves the track on; returns false when the road ends. */
export function advanceTrack(g: RoadGraph, t: Track, ds: number, rnd: () => number, minWidth = 0): boolean {
  t.s = Math.max(0, t.s + ds);
  const len = g.edges[t.d >> 1].len;
  if (t.s < len) return true;
  if (t.next < 0) return false;
  t.s -= len; t.d = t.next; t.next = pickNext(g, t.d, rnd, minWidth);
  return true;
}
/** Puts a track on the road closest to (x, z), in the direction of travel that matches `heading`. */
export function trackAt(g: RoadGraph, x: number, z: number, heading: number, rnd: () => number, minWidth = 0): Track | null {
  const n = g.nearest(x, z, 60, (e) => e.width >= minWidth); if (!n) return null;
  const e = g.edges[n.edge]; g.sample(n.edge * 2, n.s, 0, P);
  const rev = !e.oneway && P.dx * Math.sin(heading) + P.dz * Math.cos(heading) < 0, d = n.edge * 2 + (rev ? 1 : 0);
  return { d, s: rev ? e.len - n.s : n.s, next: pickNext(g, d, rnd, minWidth) };
}
/** Highest speed that still makes the bend `angle` radians ahead. */
export const cornerSpeed = (limit: number, angle: number) => Math.min(limit, 3.4 + 9 * Math.max(0, 1.25 - Math.abs(angle)));
