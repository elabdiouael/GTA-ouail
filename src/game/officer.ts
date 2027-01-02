/** How a police officer on foot thinks: run, take cover, shoot in bursts, search, arrest. The game answers the questions about the world. Pure code. */
export interface View { dist: number; /** a clear line to the suspect */ sees: boolean; /** seconds since anybody saw him */ lost: number; /** take him alive */ arrest: boolean; /** behind something, at his place */ covered: boolean; /** the cover is as low as a car */ low: boolean; /** how fast the suspect runs, m/s */ flight: number; stars: number }
export interface Order { mode: 'run' | 'fight' | 'search' | 'arrest'; /** hold the gun up */ aim: boolean; /** pulls the trigger now */ fire: boolean; crouch: boolean; /** wants something to hide behind */ hide: boolean; /** throws himself at the suspect */ tackle: boolean; speed: number }
export class Officer {
  clip: number; reload = 0; private pause = 0.5; private shots = 0; private gap = 0; private up = 0; private kneel = false; private shaken = 0; private rest = 0;
  constructor(readonly swat: boolean, private rnd: () => number = Math.random) { this.clip = swat ? 30 : 12; this.pause = 0.4 + rnd() * 0.6; }
  /** was hit: keeps his head down for a moment */
  hurt() { this.shaken = 0.5 + this.rnd() * 0.5; this.shots = 0; this.pause = Math.max(this.pause, 0.5); }
  think(dt: number, v: View): Order {
    const o: Order = { mode: 'run', aim: false, fire: false, crouch: false, hide: false, tackle: false, speed: 0 }; this.shaken -= dt; this.rest -= dt; this.gap -= dt;
    if (this.reload > 0 && (this.reload -= dt) <= 0) this.clip = this.swat ? 30 : 12;
    if (!v.sees && v.lost > 2.5) { o.mode = 'search'; o.aim = v.dist < 25; o.speed = v.dist > 25 ? 5.4 : 2.1; return o; }
    if (v.arrest) {
      o.mode = 'arrest'; o.speed = v.dist > 2.6 ? (v.flight > 3 ? 6.9 : 5.6) : v.dist > 1.15 ? 2.4 : 0; o.aim = v.stars > 1 && v.dist < 14 && v.dist > 1.6 && v.flight < 1.5; if (o.aim) o.speed = Math.min(o.speed, 2.4);
      if (v.sees && v.flight > 3.4 && v.dist < 1.9 && this.rest <= 0) { o.tackle = true; this.rest = 5; } return o;
    }
    const range = this.swat ? 24 : 17; if (!v.sees || v.dist > range * 1.35) { o.speed = v.dist > 30 ? 6.2 : 5.2; this.shots = 0; return o; }
    o.mode = 'fight'; o.hide = !v.covered; o.aim = true;
    const down = this.shaken > 0 || this.reload > 0 || this.pause > 0.35; o.crouch = v.covered ? v.low && down : this.kneel || this.reload > 0; o.speed = v.covered ? 0 : v.dist < 6 ? 2.2 : this.kneel ? 0 : 1.6;
    if (this.clip <= 0 && this.reload <= 0) this.reload = this.swat ? 2.1 : 1.7;
    this.up = down ? 0 : this.up + dt; if (this.reload > 0) { o.aim = v.covered ? !v.low : false; return o; } if (this.shaken > 0) return o;
    this.pause -= dt;
    if (this.pause <= 0) {
      if (this.shots <= 0) this.shots = this.swat ? 3 + Math.floor(this.rnd() * 4) : 2 + Math.floor(this.rnd() * 2);
      if (this.gap <= 0 && this.up > 0.28) { o.fire = true; this.clip--; this.gap = this.swat ? 0.1 : 0.26 + this.rnd() * 0.12; if (--this.shots <= 0 || this.clip <= 0) { this.pause = (1.5 - v.stars * 0.14) * (0.7 + this.rnd() * 0.8); this.kneel = this.rnd() < 0.45; } }
    }
    return o;
  }
}
/** Chance (0..1) that a bullet finds somebody. `shown`: how much of him sticks out. */
export const accuracy = (swat: boolean, dist: number, flight: number, shown: number, nth: number) => shown * (swat ? 0.5 : 0.4) * Math.max(0.12, Math.min(1, 1.3 - dist / 42)) * (flight > 6 ? 0.45 : flight > 2.5 ? 0.7 : 1) * (nth === 0 ? 0.6 : 1);

/** The point `ahead` metres further along a route than whoever stands at x, z. */
export function along(p: ArrayLike<number>, x: number, z: number, ahead: number): { x: number; z: number; left: number } {
  const n = p.length / 2; let best = Infinity, seg = 0, k = 0;
  for (let i = 0; i < n - 1; i++) { const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2] - ax, bz = p[i * 2 + 3] - az, u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), d = Math.hypot(x - ax - bx * u, z - az - bz * u); if (d < best - 0.3) { best = d; seg = i; k = u; } }
  let total = 0, out: { x: number; z: number } | null = null;
  for (let i = seg, u = k; i < n - 1; i++, u = 0) { const dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1], l = Math.hypot(dx, dz), r = l * (1 - u); if (!out && total + r >= ahead) { const w = u + (ahead - total) / (l || 1); out = { x: p[i * 2] + dx * w, z: p[i * 2 + 1] + dz * w }; } total += r; }
  return { ...(out ?? { x: p[n * 2 - 2], z: p[n * 2 - 1] }), left: total };
}
/** Everybody takes his own side of the suspect, so they close in from all around instead of standing in a row. */
export const station = (i: number, n: number, from: number, r: number) => { const a = from + (n > 1 ? (i / (n - 1) - 0.5) * Math.min(2.6, 0.9 * (n - 1)) : 0); return { x: Math.sin(a) * r, z: Math.cos(a) * r }; };
