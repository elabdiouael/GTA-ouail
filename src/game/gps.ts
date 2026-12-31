/** Turn-by-turn navigation over the road graph. Pure code. */
import type { RoadGraph, Route } from './oujda/roadGraph';
import type { GpsSnapshot } from './types';

export class GpsNavigator {
  route: Route | null = null;
  target: { x: number; z: number; custom: boolean } | null = null;
  /** index of the route segment the player is on, and metres driven along the route */
  seg = 0; done = 0; offRoute = 0;
  private cool = 0;
  private cum: number[] = [];

  setTarget(x: number, z: number, custom: boolean) {
    if (this.target && this.target.x === x && this.target.z === z && this.target.custom === custom) return;
    this.target = { x, z, custom }; this.route = null; this.cool = 0;
  }
  clear() { this.target = null; this.route = null; }

  update(g: RoadGraph, x: number, z: number, dt: number) {
    this.cool -= dt;
    const t = this.target; if (!t) return;
    if (this.route) this.locate(x, z);
    if (this.cool <= 0 && (!this.route || this.offRoute > 26)) {
      this.cool = 1.2;
      this.route = g.route(x, z, t.x, t.z); this.seg = 0; this.done = 0;
      this.cum = [0];
      const p = this.route?.pts ?? [];
      for (let i = 2; i < p.length; i += 2) this.cum.push(this.cum[this.cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
      if (this.route) this.locate(x, z);
    }
  }
  /** Projects the player on the next stretch of the route, so a crossing later on cannot steal the position. */
  private locate(x: number, z: number) {
    const p = this.route!.pts; let best = Infinity;
    const from = this.seg, end = p.length / 2 - 1, reach = this.done + 160;
    for (let i = from; i < end && (i <= from + 1 || this.cum[i] < reach); i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2] - ax, bz = p[i * 2 + 3] - az;
      const k = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), d = Math.hypot(x - ax - bx * k, z - az - bz * k);
      if (d < best - 0.5) { best = d; this.seg = i; this.done = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * k; }
    }
    this.offRoute = best;
  }
  /** Point `s` metres after the player on the route; null past the end. */
  ahead(s: number, out: { x: number; z: number; dx: number; dz: number }) {
    if (!this.route) return null;
    const p = this.route.pts, u = this.done + s; if (u > this.route.length) return null;
    let i = this.seg; while (i < this.cum.length - 2 && this.cum[i + 1] < u) i++;
    const l = this.cum[i + 1] - this.cum[i] || 1, k = (u - this.cum[i]) / l;
    out.dx = (p[i * 2 + 2] - p[i * 2]) / l; out.dz = (p[i * 2 + 3] - p[i * 2 + 1]) / l;
    out.x = p[i * 2] + out.dx * l * k; out.z = p[i * 2 + 1] + out.dz * l * k;
    return out;
  }
  snapshot(speed: number): GpsSnapshot | null {
    if (!this.target || !this.route) return null;
    const left = Math.max(0, this.route.length - this.done), step = this.route.steps.find((q) => q.at > this.done + 2) ?? this.route.steps[this.route.steps.length - 1];
    return { route: this.route.pts, from: this.seg, targetX: this.target.x, targetZ: this.target.z, custom: this.target.custom, distanceM: Math.round(left), etaMin: Math.max(1, Math.round(left / Math.max(8, speed * 0.8) / 60)), turn: step.turn, turnInM: Math.max(0, Math.round(step.at - this.done)), street: step.name };
  }
}
