/**
 * Oujda as data: ground heights, collisions, streets. Generated from OpenStreetMap / Overture by tools/oujda.
 * Pure module (no three.js) so the simulation and the tests can use it; visuals live in oujdaCity.ts.
 */
import { Posts } from './posts';
import { RoadGraph } from './roadGraph';
import { PolygonColliders } from './polygonColliders';
import type { Interiors } from './interiors';

export interface OujdaCityFile {
  bounds: [number, number, number, number];
  classes: string[]; speed: number[]; names: string[];
  nodes: [number, number][];
  edges: [number, number, number, number, number, number, number[]][];
  signals: number[];
  buildings: number[][]; solids: number[][];
  landmarks: [string, number, number][];
  places: [string, string, number, number][];
  parked: [number, number, number][];
  trees: [number, number, number, number][];
  /** last number: 0 tall mast, 1 on an electricity post, 2 garden lamp, 3 lantern on a wall */
  lamps: [number, number, number, number?][];
  stops: [number, number][];
  /** x, z, direction the seat looks */
  benches?: [number, number, number][];
  /** electricity posts: x, z, direction of the line, index of the next post or -1 */
  poles?: [number, number, number, number][];
  /** wires from a post to a house: post, x, y, z */
  drops?: [number, number, number, number][];
  play?: [number, number, number][]; kiosks?: [number, number, number][];
  /** x, z, heading, 0 locomotive 1 coach 2 tank wagon 3 goods wagon */
  trains?: [number, number, number, number][];
  garages?: [number, number, number][];
  /** x, z, radius of the basin */
  fountains?: [number, number, number][];
  /** air conditioners on the walls: x, y, z, yaw */
  ac?: [number, number, number, number][];
  /** outlines for the map */
  greens?: number[][]; rails?: number[][];
  /** stepped seating: height rises row by row away from the polyline */
  stands?: { line: number[]; depth: number; rows: number; tread: number; base: number; rise: number; c: [number, number] }[];
  attribution: string;
}
export type Surface = 'road' | 'pavement' | 'grass';
const NAMES: Surface[] = ['grass', 'road', 'pavement', 'grass', 'grass', 'grass'];
const HEIGHT = [0.1, 0, 0.12, 0.12, 0.12, 0.12];
const LAWN = 5;

export interface OujdaPlace { name: string; subtitle: string; x: number; z: number }

function standHeight(s: NonNullable<OujdaCityFile['stands']>[number], x: number, z: number): number {
  const p = s.line, n = p.length / 2 - 1;
  let best = Infinity, d = -1;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], ex = p[i * 2 + 2] - ax, ez = p[i * 2 + 3] - az, l2 = ex * ex + ez * ez || 1;
    const raw = ((x - ax) * ex + (z - az) * ez) / l2, t = Math.max(0, Math.min(1, raw)), q = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (q >= best) continue;
    best = q; d = -1;
    if ((i === 0 && raw < 0) || (i === n - 1 && raw > 1)) continue;             // past the end walls
    const side = (px: number, pz: number) => (px - ax) * ez - (pz - az) * ex;
    if (side(x, z) * side(s.c[0], s.c[1]) < 0) d = q;
  }
  if (d < 0 || d > s.depth) return 0;
  return s.base + Math.min(s.rows - 1, Math.floor(d / s.tread)) * s.rise;
}

const CENTRE = { x: 190, z: 2080 };

export class OujdaWorld {
  readonly graph = new RoadGraph();
  readonly solids = new PolygonColliders();
  readonly posts: Posts;
  /** shops and homes that can be entered; null while loading and on the plainest setting */
  interiors: Interiors | null = null;
  readonly places: OujdaPlace[];
  readonly bounds: { x0: number; z0: number; x1: number; z1: number };
  readonly garages: { id: string; name: string; x: number; z: number; heading: number }[];
  private raster: Uint8Array; private rx: number; private rz: number; private rw: number; private rh: number;

  private stands: { x0: number; z0: number; x1: number; z1: number; at: (x: number, z: number) => number }[] = [];

  constructor(readonly file: OujdaCityFile, surface: ArrayBuffer) {
    const [x0, z0, x1, z1] = file.bounds;
    this.bounds = { x0, z0, x1, z1 };
    const head = new Int32Array(surface.slice(0, 16));
    [this.rx, this.rz, this.rw, this.rh] = head;
    this.raster = new Uint8Array(surface, 16);
    // bitter orange trees line the centre: every other ficus within sight of the square is one (type 0 and 6 in TREES)
    file.trees.forEach((t, i) => { if (t[2] === 0 && i % 2 && Math.hypot(t[0] - CENTRE.x, t[1] - CENTRE.z) < 420) { t[2] = 6; t[3] *= 1.15; } });
    this.posts = new Posts(file); file.buildings.forEach((b) => this.solids.add(b));
    file.solids.forEach((b) => this.solids.add(b));
    file.nodes.forEach(([x, z]) => this.graph.addNode(x, z));
    const big = new Set(['trunk', 'primary', 'secondary'].map((c) => file.classes.indexOf(c)));
    for (const [a, b, c, ow, w, n, mid] of file.edges) this.graph.addEdge(a, b, mid, { oneway: !!ow, width: w, speed: file.speed[c], name: file.names[n], big: big.has(c) });
    file.signals.forEach((n) => this.graph.signals.add(n));
    for (const s of file.stands ?? []) {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (let i = 0; i < s.line.length; i += 2) { x0 = Math.min(x0, s.line[i]); x1 = Math.max(x1, s.line[i]); z0 = Math.min(z0, s.line[i + 1]); z1 = Math.max(z1, s.line[i + 1]); }
      this.stands.push({ x0: x0 - s.depth, z0: z0 - s.depth, x1: x1 + s.depth, z1: z1 + s.depth, at: (x, z) => standHeight(s, x, z) });
    }
    this.places = file.places.map(([name, subtitle, x, z]) => ({ name, subtitle, x, z }));
    this.garages = (file.garages ?? []).map(([x, z, heading], i) => ({ id: `garage_${i}`, name: `Garage ${this.nearestPlace(x, z).name}`, x, z, heading }));
  }

  surfaceAt(x: number, z: number): Surface {
    const i = Math.floor(x - this.rx), j = Math.floor(z - this.rz);
    if (i < 0 || j < 0 || i >= this.rw || j >= this.rh) return 'grass';
    return NAMES[this.raster[j * this.rw + i]];
  }
  /** mown grass (parks, pitches), as opposed to fields and bare plots */
  isLawn(x: number, z: number): boolean {
    const i = Math.floor(x - this.rx), j = Math.floor(z - this.rz);
    return i >= 0 && j >= 0 && i < this.rw && j < this.rh && this.raster[j * this.rw + i] === LAWN;
  }
  heightAt(x: number, z: number): number {
    const room = this.interiors?.floorAt(x, z); if (room) return room;
    for (const s of this.stands) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) { const h = s.at(x, z); if (h > 0) return h; }
    const u = x - this.rx - 0.5, v = z - this.rz - 0.5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
    const h = (a: number, b: number) => (a < 0 || b < 0 || a >= this.rw || b >= this.rh ? 0.1 : HEIGHT[this.raster[b * this.rw + a]]);
    return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fz) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fz;
  }
  nearestPlace(x: number, z: number): OujdaPlace {
    let best = this.places[0], bd = Infinity;
    for (const p of this.places) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  }
}

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;           // a host may already have inflated it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function fetchBin(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return gunzip(await r.arrayBuffer());
}
/** The loaded city; null until ready. groundHeightAt() and the engine read it. */
export let oujda: OujdaWorld | null = null;
export const setOujda = (w: OujdaWorld | null) => { oujda = w; };
export async function loadOujdaWorld(base = '/world/oujda/'): Promise<OujdaWorld> {
  const [file, surface] = await Promise.all([fetch(base + 'city.json').then((r) => { if (!r.ok) throw new Error(`city.json: ${r.status}`); return r.json(); }), fetchBin(base + 'surface.bin')]);
  return new OujdaWorld(file as OujdaCityFile, surface);
}
