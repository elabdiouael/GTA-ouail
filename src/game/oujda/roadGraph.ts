/** Road network shared by traffic, police and the GPS. Pure code: no three.js, no DOM. */
export interface RoadEdge {
  a: number;
  b: number;
  oneway: boolean;
  width: number;
  speed: number;
  name: string;
  big: boolean;
  /** flat x,z polyline from a to b */
  pts: Float32Array;
  /** cumulative length at every point */
  cum: Float32Array;
  len: number;
}
export interface GraphPoint { x: number; z: number; dx: number; dz: number }
export interface RouteStep { x: number; z: number; name: string; turn: 'left' | 'right' | 'straight' | 'arrive'; at: number }
export interface Route { pts: number[]; length: number; steps: RouteStep[] }

const CELL = 48;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export class RoadGraph {
  nodes: { x: number; z: number; out: number[] }[] = [];
  edges: RoadEdge[] = [];
  signals = new Set<number>();
  private grid = new Map<number, number[]>();

  addNode(x: number, z: number): number {
    this.nodes.push({ x, z, out: [] });
    return this.nodes.length - 1;
  }

  /** `out` stores edge*2 (a->b) or edge*2+1 (b->a). */
  addEdge(a: number, b: number, mid: number[], o: { oneway?: boolean; width: number; speed: number; name: string; big?: boolean }): number {
    const A = this.nodes[a], B = this.nodes[b];
    const pts = new Float32Array([A.x, A.z, ...mid, B.x, B.z]);
    const cum = new Float32Array(pts.length / 2);
    for (let i = 1; i < cum.length; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    const id = this.edges.length;
    this.edges.push({ a, b, oneway: !!o.oneway, width: o.width, speed: o.speed, name: o.name, big: !!o.big, pts, cum, len: Math.max(0.01, cum[cum.length - 1]) });
    A.out.push(id * 2);
    if (!o.oneway) B.out.push(id * 2 + 1);
    const seen = new Set<number>();
    for (let i = 1; i < cum.length; i++) {
      const n = Math.max(1, Math.ceil((cum[i] - cum[i - 1]) / (CELL / 2)));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const c = key(
          Math.floor((pts[i * 2 - 2] + (pts[i * 2] - pts[i * 2 - 2]) * t) / CELL),
          Math.floor((pts[i * 2 - 1] + (pts[i * 2 + 1] - pts[i * 2 - 1]) * t) / CELL)
        );
        if (seen.has(c)) continue;
        seen.add(c);
        const l = this.grid.get(c);
        if (l) l.push(id); else this.grid.set(c, [id]);
      }
    }
    return id;
  }

  /** Directed-edge helpers: d = edge*2 | reverse */
  start(d: number) { const e = this.edges[d >> 1]; return d & 1 ? e.b : e.a; }
  end(d: number) { const e = this.edges[d >> 1]; return d & 1 ? e.a : e.b; }

  /** Point `s` metres along directed edge d, `lane` metres to the right of travel. */
  sample(d: number, s: number, lane: number, out: GraphPoint): GraphPoint {
    const e = this.edges[d >> 1], rev = d & 1;
    const u = Math.max(0, Math.min(e.len, rev ? e.len - s : s));
    let i = 1;
    while (i < e.cum.length - 1 && e.cum[i] < u) i++;
    const l = e.cum[i] - e.cum[i - 1] || 1, t = (u - e.cum[i - 1]) / l;
    const x0 = e.pts[i * 2 - 2], z0 = e.pts[i * 2 - 1];
    let dx = (e.pts[i * 2] - x0) / l, dz = (e.pts[i * 2 + 1] - z0) / l;
    out.x = x0 + dx * l * t; out.z = z0 + dz * l * t;
    if (rev) { dx = -dx; dz = -dz; }
    out.dx = dx; out.dz = dz;
    out.x += -dz * lane; out.z += dx * lane;
    return out;
  }

  /** Offset of the driving lane for right-hand traffic. */
  lane(d: number) { const e = this.edges[d >> 1]; return e.oneway ? 0 : e.width / 4; }

  /** Traffic-light phase seen when driving into node `n` along (dx, dz). 28 s cycle, two crossing axes. */
  signal(n: number, dx: number, dz: number, time: number): 'green' | 'amber' | 'red' {
    if (!this.signals.has(n)) return 'green';
    const ref = this.nodes[n].out[0], e = this.edges[ref >> 1], k = ref & 1 ? e.pts.length - 2 : 0, m = ref & 1 ? k - 2 : 2;
    const ax = e.pts[m] - e.pts[k], az = e.pts[m + 1] - e.pts[k + 1], l = Math.hypot(ax, az) || 1;
    const main = Math.abs((ax * dx + az * dz) / l) > 0.707, t = (time + n * 3.7) % 28, u = main ? t : (t + 14) % 28;
    return u < 11 ? 'green' : u < 13 ? 'amber' : 'red';
  }

  nearest(x: number, z: number, maxDist = 400, filter?: (e: RoadEdge) => boolean): { edge: number; s: number; dist: number; x: number; z: number } | null {
    let best: { edge: number; s: number; dist: number; x: number; z: number } | null = null;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), R = Math.ceil(maxDist / CELL) + 1;
    for (let r = 0; r <= R; r++) {
      if (best && best.dist < (r - 1) * CELL) break;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        for (const id of this.grid.get(key(ci + i, cj + j)) ?? []) {
          const e = this.edges[id];
          if (filter && !filter(e)) continue;
          for (let k = 1; k < e.cum.length; k++) {
            const ax = e.pts[k * 2 - 2], az = e.pts[k * 2 - 1], bx = e.pts[k * 2] - ax, bz = e.pts[k * 2 + 1] - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
            const px = ax + bx * t, pz = az + bz * t, dist = Math.hypot(x - px, z - pz);
            if (dist <= maxDist && (!best || dist < best.dist)) best = { edge: id, s: e.cum[k - 1] + (e.cum[k] - e.cum[k - 1]) * t, dist, x: px, z: pz };
          }
        }
      }
    }
    return best;
  }

  edgesNear(x: number, z: number, r: number): number[] {
    const out = new Set<number>(), n = Math.ceil(r / CELL), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const id of this.grid.get(key(ci + i, cj + j)) ?? []) out.add(id);
    return [...out];
  }

  /** A* over travel time, from any position to any position. Honours one-way streets. */
  private paths: number[][] | null = null;
  /** every road out of a crossing, one-way or not: nobody on foot cares */
  private footways() { if (!this.paths) { this.paths = this.nodes.map(() => []); this.edges.forEach((e, i) => { this.paths![e.a].push(i * 2); this.paths![e.b].push(i * 2 + 1); }); } return this.paths; }
  /** `walking`: the shortest way instead of the quickest, one-way streets in both directions */
  route(x0: number, z0: number, x1: number, z1: number, walking = false): Route | null {
    const pace = (e: { speed: number }) => (walking ? 18 : e.speed), way = walking ? this.footways() : null;
    const S = this.nearest(x0, z0, 900), T = this.nearest(x1, z1, 900);
    if (!S || !T) return null;
    const es = this.edges[S.edge], et = this.edges[T.edge];
    const N = this.nodes.length, g = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const heap: [number, number][] = [];
    const push = (f: number, n: number) => {
      let i = heap.push([f, n]) - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let m = i; const l = i * 2 + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    const h = (n: number) => Math.hypot(this.nodes[n].x - T.x, this.nodes[n].z - T.z) / 18;
    const seed = (n: number, c: number, tag: number) => { if (c < g[n]) { g[n] = c; from[n] = tag; push(c + h(n), n); } };
    seed(es.b, (es.len - S.s) / pace(es), -2);
    if ((walking || !es.oneway)) seed(es.a, S.s / pace(es), -3);
    let best = Infinity, exit = -1;               // exit: 0 enter target edge from a, 1 from b, 2 same edge
    if (S.edge === T.edge && ((walking || !es.oneway) || T.s >= S.s)) { best = Math.abs(T.s - S.s) / pace(es); exit = 2; }
    while (heap.length) {
      const [f, n] = pop();
      if (f >= best) break;
      if (done[n]) continue;
      done[n] = 1;
      if (n === et.a && g[n] + T.s / pace(et) < best) { best = g[n] + T.s / pace(et); exit = 0; }
      if ((walking || !et.oneway) && n === et.b && g[n] + (et.len - T.s) / pace(et) < best) { best = g[n] + (et.len - T.s) / pace(et); exit = 1; }
      for (const d of way ? way[n] : this.nodes[n].out) {
        const e = this.edges[d >> 1], m = this.end(d), c = g[n] + e.len / pace(e) + (walking ? 0 : 0.6);
        if (c < g[m]) { g[m] = c; from[m] = d; push(c + h(m), m); }
      }
    }
    if (exit < 0) return null;
    const legs: { d: number; s0: number; s1: number }[] = [];
    if (exit === 2) legs.push(T.s >= S.s ? { d: S.edge * 2, s0: S.s, s1: T.s } : { d: S.edge * 2 + 1, s0: es.len - S.s, s1: es.len - T.s });
    else {
      legs.push(exit === 0 ? { d: T.edge * 2, s0: 0, s1: T.s } : { d: T.edge * 2 + 1, s0: 0, s1: et.len - T.s });
      let n = exit === 0 ? et.a : et.b;
      while (from[n] >= 0) { const d = from[n]; legs.push({ d, s0: 0, s1: this.edges[d >> 1].len }); n = this.start(d); }
      legs.push(from[n] === -2 ? { d: S.edge * 2, s0: S.s, s1: es.len } : { d: S.edge * 2 + 1, s0: es.len - S.s, s1: es.len });
      legs.reverse();
    }
    const pts: number[] = [], steps: RouteStep[] = [];
    let total = 0; const p: GraphPoint = { x: 0, z: 0, dx: 0, dz: 0 }, q: GraphPoint = { x: 0, z: 0, dx: 0, dz: 0 };
    const add = (x: number, z: number) => {
      const n = pts.length;
      if (n) { const l = Math.hypot(x - pts[n - 2], z - pts[n - 1]); if (l < 0.05) return; total += l; }
      pts.push(x, z);
    };
    legs.forEach((L, i) => {
      const e = this.edges[L.d >> 1], rev = L.d & 1;
      if (i > 0) {
        const pe = this.edges[legs[i - 1].d >> 1];
        this.sample(legs[i - 1].d, pe.len, 0, p); this.sample(L.d, 0, 0, q);
        const cross = p.dx * q.dz - p.dz * q.dx, dot = p.dx * q.dx + p.dz * q.dz, ang = Math.atan2(cross, dot);
        if (Math.abs(ang) > 0.6 && this.nodes[this.start(L.d)].out.length > 1) steps.push({ x: q.x, z: q.z, name: e.name, turn: ang > 0 ? 'right' : 'left', at: total });
        else if (e.name && e.name !== pe.name && e.len > 40) steps.push({ x: q.x, z: q.z, name: e.name, turn: 'straight', at: total });
      }
      this.sample(L.d, L.s0, 0, p); add(p.x, p.z);
      const n = e.cum.length;
      for (let k = 0; k < n; k++) {
        const j = rev ? n - 1 - k : k, s = rev ? e.len - e.cum[j] : e.cum[j];
        if (s > L.s0 + 0.1 && s < L.s1 - 0.1) add(e.pts[j * 2], e.pts[j * 2 + 1]);
      }
      this.sample(L.d, L.s1, 0, p); add(p.x, p.z);
    });
    steps.push({ x: T.x, z: T.z, name: '', turn: 'arrive', at: total });
    return { pts, length: total, steps };
  }
}
