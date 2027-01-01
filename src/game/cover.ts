/** Taking cover: finds the wall or car to press against, slides along it, and says where to lean out. Pure code. */

/** A stretch of something solid, seen from above; `top` is its height above the feet, `car` the vehicle it belongs to (-1: a building). */
export interface Edge { ax: number; az: number; bx: number; bz: number; top: number; car: number }
export interface CoverWorld {
  /** every edge within r of the point */
  edges: (x: number, z: number, r: number) => Edge[];
  /** room for a person there? */
  free: (x: number, z: number) => boolean;
}
export interface Cover extends Edge {
  /** unit vectors: away from the wall, and along it from a to b */
  nx: number; nz: number; tx: number; tz: number; len: number;
  /** position along the wall, m */
  s: number;
  /** the way the person looks along the wall (+1 = towards b) */
  side: 1 | -1;
  /** an open corner within reach of the hands: -1 at a, +1 at b, 0 none */
  corner: -1 | 0 | 1;
  low: boolean;
}
export type Peek = 'none' | 'over' | 'corner' | 'out';
/** Distance of the spine from the wall, and how close to a corner people stand. */
export const BACK = 0.34, TIP = 0.24, LOW = 1.5, MIN_TOP = 0.75;

function against(e: Edge, x: number, z: number): (Cover & { d: number }) | null {
  const ex = e.bx - e.ax, ez = e.bz - e.az, len = Math.hypot(ex, ez); if (len < 0.5 || e.top < MIN_TOP) return null;
  const tx = ex / len, tz = ez / len, px = x - e.ax, pz = z - e.az, raw = px * tx + pz * tz, s = Math.max(Math.min(TIP, len / 2), Math.min(len - Math.min(TIP, len / 2), raw));
  const side = px * tz - pz * tx >= 0 ? 1 : -1, nx = tz * side, nz = -tx * side;
  return { ...e, nx, nz, tx, tz, len, s, side: 1, corner: 0, low: e.top < LOW, d: Math.hypot(x - e.ax - tx * s, z - e.az - tz * s) };
}
export const coverPoint = (c: Cover, out: { x: number; z: number }) => { out.x = c.ax + c.tx * c.s + c.nx * BACK; out.z = c.az + c.tz * c.s + c.nz * BACK; return out; };

/** Best spot within reach, preferring what lies in the direction (dx, dz) the person is heading or looking. */
export function findCover(w: CoverWorld, x: number, z: number, dx: number, dz: number, reach: number): Cover | null {
  let best: Cover | null = null, score = Infinity;
  for (const e of w.edges(x, z, reach + 0.5)) {
    const c = against(e, x, z); if (!c || c.d > reach) continue;
    const facing = -(c.nx * dx + c.nz * dz), v = c.d - facing * 0.9; if (v >= score) continue;
    const p = coverPoint(c, { x: 0, z: 0 }); if (!w.free(p.x, p.z)) continue;
    score = v; best = c;
  }
  if (best) { best.side = dx * best.tx + dz * best.tz >= 0 ? 1 : -1; best.corner = cornerAt(w, best); }
  return best;
}
/** Is there an open corner right next to the person? */
function cornerAt(w: CoverWorld, c: Cover): -1 | 0 | 1 {
  for (const k of [c.side, -c.side] as (1 | -1)[]) {
    const left = k > 0 ? c.len - c.s : c.s; if (left > 0.75) continue;
    if (onwards(w, c, k)) continue;
    const ex = (k > 0 ? c.bx : c.ax) + c.tx * k * 0.62, ez = (k > 0 ? c.bz : c.az) + c.tz * k * 0.62;
    if (w.free(ex + c.nx * BACK, ez + c.nz * BACK) && w.free(ex - c.nx * 0.5, ez - c.nz * 0.5)) return k;
  }
  return 0;
}
/** The wall that carries on past the end, when it goes on (almost) straight. */
function onwards(w: CoverWorld, c: Cover, k: 1 | -1): Cover | null {
  const ex = k > 0 ? c.bx : c.ax, ez = k > 0 ? c.bz : c.az, px = ex + c.tx * k * 0.45 + c.nx * BACK, pz = ez + c.tz * k * 0.45 + c.nz * BACK;
  let best: (Cover & { d: number }) | null = null;
  for (const e of w.edges(px, pz, 1)) {
    if (e.ax === c.ax && e.az === c.az && e.bx === c.bx && e.bz === c.bz) continue;
    const n = against(e, px, pz); if (!n || n.nx * c.nx + n.nz * c.nz < 0.82 || n.d > 0.75 || (best && best.d <= n.d)) continue;
    if (Math.min(Math.hypot(n.ax - ex, n.az - ez), Math.hypot(n.bx - ex, n.bz - ez)) < 0.6) best = n;
  }
  return best;
}
/** Shuffles `dist` metres along the wall (sign as `t`); goes round slight bends, stops at corners. Returns what was really covered. */
export function slideCover(w: CoverWorld, c: Cover, dist: number): number {
  if (Math.abs(dist) < 1e-5) { c.corner = cornerAt(w, c); return 0; }
  const k: 1 | -1 = dist > 0 ? 1 : -1, tip = Math.min(TIP, c.len / 2), s0 = c.s, p = { x: 0, z: 0 }; c.side = k;
  c.s = Math.max(tip, Math.min(c.len - tip, c.s + dist)); coverPoint(c, p);
  if (!w.free(p.x, p.z)) { c.s = s0; c.corner = cornerAt(w, c); return 0; }
  if (c.s === (k > 0 ? c.len - tip : tip)) {
    const n = onwards(w, c, k);
    if (n) { const q = coverPoint(n, { x: 0, z: 0 }); if (w.free(q.x, q.z)) { const along = n.tx * c.tx + n.tz * c.tz > 0 ? k : (-k as 1 | -1); Object.assign(c, n, { side: along }); c.corner = cornerAt(w, c); return Math.abs(dist); } }
  }
  c.corner = cornerAt(w, c);
  return Math.abs(c.s - s0);
}
/** How to get a clear shot in direction (dx, dz), and the step to the side that takes. */
export function peekFrom(c: Cover, dx: number, dz: number, out: { x: number; z: number }): Peek {
  const into = -(c.nx * dx + c.nz * dz), along = c.tx * dx + c.tz * dz; out.x = out.z = 0;
  if (into < 0.05) return 'none';                                 // the trouble is on this side of the wall
  const lean = c.corner !== 0 && (!c.low || along * c.corner > 0.35);
  if (lean) { const left = (c.corner > 0 ? c.len - c.s : c.s) + 0.3; out.x = c.tx * c.corner * left + c.nx * 0.06; out.z = c.tz * c.corner * left + c.nz * 0.06; return 'corner'; }
  if (c.low) { out.x = c.nx * 0.05; out.z = c.nz * 0.05; return 'over'; }
  out.x = c.nx * 0.4; out.z = c.nz * 0.4; return 'out';
}
