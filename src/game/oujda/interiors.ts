/**
 * Shops and homes one can walk into. Behind every shop front and every front door near the player stands a furnished room
 * (tools/oujda/rooms.py) with its light baked in; this file places them, swings the doors and keeps people from walking through the furniture.
 */
import * as THREE from 'three';
import type { Facades } from './facadeKit';
import type { PolygonColliders, PushResult } from './polygonColliders';

export interface RoomInfo {
  name: string; home: boolean;
  /** inner walls: x0..x1 along the facade, depth and height */
  x0: number; x1: number; d: number; h: number;
  /** where the way in is */
  gap: number[];
  /** furniture: x0, x1, z0, z1, height */
  solid: number[][];
  /** who works here, where customers are served, who lives here (x, z, yaw, sitting), free seats */
  keeper: number[] | null; spot: number[]; people: number[][]; seats: number[][];
}
interface RoomFile { rooms: RoomInfo[]; hinge: Record<string, number[][]>; cells: number[] }

export const FLOOR = 0.165, LOCKED = 255, CELL = 24;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** Places and rooms without anything to draw: used by collision, tests and the engine. */
export class Interiors {
  readonly n: number;
  private ox: Float32Array; private oz: Float32Array; private ux: Float32Array; private uz: Float32Array; private sx: Float32Array;
  readonly room: Uint8Array; readonly flip: Uint8Array; readonly depth: Uint8Array; readonly bay: Uint8Array; readonly wall: Int32Array;
  private grid = new Map<number, number[]>();
  /** how far each opened front door has swung (0..1), and which way it is going */
  readonly doors = new Map<number, { k: number; open: boolean }>();
  /** places around the player; everything below only looks at these */
  near: number[] = [];
  private nx = 1e9; private nz = 1e9;

  constructor(readonly facades: Facades, buf: ArrayBuffer, readonly file: RoomFile) {
    const n = (this.n = new Int32Array(buf.slice(0, 4))[0]); this.wall = new Int32Array(buf.slice(4, 4 + n * 4)); const b = new Uint8Array(buf, 4 + n * 4, n * 4);
    this.bay = b.subarray(0, n); this.room = b.subarray(n, 2 * n); this.flip = b.subarray(2 * n, 3 * n); this.depth = b.subarray(3 * n, 4 * n);
    this.ox = new Float32Array(n); this.oz = new Float32Array(n); this.ux = new Float32Array(n); this.uz = new Float32Array(n); this.sx = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = this.wall[i], dx = facades.ex[w] - facades.ax[w], dz = facades.ez[w] - facades.az[w], len = Math.hypot(dx, dz), m = facades.bays[w], t = (this.bay[i] + this.flip[i]) / m;
      this.ux[i] = dx / len; this.uz[i] = dz / len; this.sx[i] = len / m / 3.2; this.ox[i] = facades.ax[w] + dx * t; this.oz[i] = facades.az[w] + dz * t;
      const q = key(Math.floor(this.ox[i] / CELL), Math.floor(this.oz[i] / CELL)), l = this.grid.get(q); if (l) l.push(i); else this.grid.set(q, [i]);
    }
  }
  info(i: number): RoomInfo | null { return this.room[i] === LOCKED ? null : this.file.rooms[this.room[i]]; }
  isDoor(i: number) { return this.facades.sheet[this.wall[i]] > 13; }
  /** Can somebody get in there right now? */
  isOpen(i: number) { const r = this.room[i]; if (r === LOCKED || this.depth[i] < 50) return false; return !this.file.rooms[r].home || (this.doors.get(i)?.k ?? 0) > 0.55; }

  /** World position -> room space */
  toLocal(i: number, x: number, z: number, out: { x: number; z: number }) {
    const dx = x - this.ox[i], dz = z - this.oz[i]; out.x = ((dx * this.ux[i] + dz * this.uz[i]) * (this.flip[i] ? -1 : 1)) / this.sx[i]; out.z = (dz * this.ux[i] - dx * this.uz[i]) / (this.depth[i] / 100 || 1); return out;
  }
  toWorld(i: number, lx: number, lz: number, out: { x: number; z: number }) {
    const a = lx * this.sx[i] * (this.flip[i] ? -1 : 1), b = lz * (this.depth[i] / 100 || 1); out.x = this.ox[i] + this.ux[i] * a - this.uz[i] * b; out.z = this.oz[i] + this.uz[i] * a + this.ux[i] * b; return out;
  }
  /** Direction inside a room (0 = towards the street) -> heading */
  heading(i: number, yaw: number) { const s = Math.sin(yaw) * (this.flip[i] ? -1 : 1), c = Math.cos(yaw); return Math.atan2(this.ux[i] * s - this.uz[i] * c, this.uz[i] * s + this.ux[i] * c); }
  matrix(i: number, a: Float32Array, o: number) {
    const f = this.flip[i] ? -1 : 1, s = this.sx[i] * f, d = this.depth[i] / 100, ux = this.ux[i], uz = this.uz[i];
    a[o] = ux * s; a[o + 1] = 0; a[o + 2] = uz * s; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = 1; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = -uz * d; a[o + 9] = 0; a[o + 10] = ux * d; a[o + 11] = 0; a[o + 12] = this.ox[i]; a[o + 13] = 0; a[o + 14] = this.oz[i]; a[o + 15] = 1;
  }

  /** Refreshes the list of places around the player. */
  gather(x: number, z: number, r = 26) {
    if (Math.hypot(x - this.nx, z - this.nz) < 2.5) return; this.nx = x; this.nz = z; this.near.length = 0;
    this.around(x, z, r, this.near);
  }
  around(x: number, z: number, r: number, out: number[] = []) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const p of this.grid.get(key(i, j)) ?? []) if (Math.hypot(this.ox[p] - x, this.oz[p] - z) < r) out.push(p);
    return out;
  }

  private l = { x: 0, z: 0 }; private w = { x: 0, z: 0 };
  /** The room somebody stands in, -1 outdoors. */
  at(x: number, z: number, slack = 0): number {
    for (const i of this.near) { if (Math.abs(x - this.ox[i]) > 11 || Math.abs(z - this.oz[i]) > 11) continue; const q = this.info(i); if (!q || this.depth[i] < 50) continue; const l = this.toLocal(i, x, z, this.l); if (l.z < slack && l.z > -q.d - 0.05 && l.x > q.x0 - 0.05 && l.x < q.x1 + 0.05) return i; }
    return -1;
  }
  floorAt(x: number, z: number): number | null { return Math.abs(x - this.nx) > 34 || Math.abs(z - this.nz) > 34 || this.at(x, z, 0.04) < 0 ? null : FLOOR; }

  /** Keeps a person between the walls of the room they are in, or lets them through an open doorway. False: no room here, the building is solid. */
  push(x: number, z: number, r: number, vx: number, vz: number, out: PushResult): boolean {
    if (Math.abs(x - this.nx) > 34 || Math.abs(z - this.nz) > 34) return false;
    const reach = r + 0.06; r = Math.min(r, 0.32);            // the wall keeps them `r` away, the doorway has to take over before that
    for (const i of this.near) {
      if (Math.abs(x - this.ox[i]) > 11 || Math.abs(z - this.oz[i]) > 11) continue;
      const q = this.info(i); if (!q || !this.isOpen(i) && this.at(x, z) !== i) continue;
      const l = this.toLocal(i, x, z, this.l), rx = r / this.sx[i], rz = r / (this.depth[i] / 100), front = q.home ? -0.42 : -0.14, [a, b] = q.gap;
      if (l.x < q.x0 - 0.3 || l.x > q.x1 + 0.3 || l.z < -q.d - 0.3 || l.z > reach / (this.depth[i] / 100)) continue;
      let lx = l.x, lz = l.z;
      if (lz > front - rz) {
        if (lx > a && lx < b && (this.isOpen(i) || lz < front)) lx = b - a < 2 * rx ? (a + b) / 2 : Math.max(a + rx, Math.min(b - rx, lx));
        else if (lz < front * 0.5) lz = front - rz; else continue;
        if (!this.isOpen(i)) lz = Math.min(lz, front - rz);
      } else {
        lx = Math.max(q.x0 + rx, Math.min(q.x1 - rx, lx)); lz = Math.max(-q.d + rz, lz);
      }
      if (lz < 0) for (let pass = 0; pass < 2; pass++) for (const [x0, x1, z0, z1] of q.solid) {
        const cx = Math.max(x0, Math.min(x1, lx)), cz = Math.max(z0, Math.min(z1, lz)), dx = (lx - cx) * this.sx[i], dz = (lz - cz) * (this.depth[i] / 100), d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-4) { lx += ((dx / d) * (r - d)) / this.sx[i]; lz += ((dz / d) * (r - d)) / (this.depth[i] / 100); }
        else { const e = [lx - x0, x1 - lx, lz - z0, z1 - lz], k = e.indexOf(Math.min(...e)); if (k < 2) lx = k ? x1 + rx : x0 - rx; else lz = k === 3 ? z1 + rz : z0 - rz; }
      }
      const w = this.toWorld(i, lx, lz, this.w), nx = w.x - x, nz = w.z - z, d = Math.hypot(nx, nz); out.x = w.x; out.z = w.z; out.hit = d > 1e-4; out.normalX = d > 1e-4 ? nx / d : 0; out.normalZ = d > 1e-4 ? nz / d : 0; out.impact = 0; out.vx = vx; out.vz = vz;
      if (out.hit) { const vn = vx * out.normalX + vz * out.normalZ; if (vn < 0) { out.impact = -vn; out.vx -= out.normalX * vn; out.vz -= out.normalZ * vn; } }
      return true;
    }
    return false;
  }

  /** Walks a ray through a room from `t0` on: where it stops, and whether it leaves by the open front. */
  private cross(i: number, s: number[], t0: number): { t: number; out: boolean } {
    const q = this.info(i)!, a = this.toLocal(i, s[0], s[2], { x: 0, z: 0 }), b = this.toLocal(i, s[3], s[5], { x: 0, z: 0 }), d = [b.x - a.x, s[4] - s[1], b.z - a.z], o = [a.x, s[1], a.z]; let t = 1, out = false;
    const lim: [number, number][] = [[q.x0, q.x1], [FLOOR, q.h + 0.16], [-q.d, 0]];
    for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-9) continue; const e = ((d[k] > 0 ? lim[k][1] : lim[k][0]) - o[k]) / d[k]; if (e >= t0 && e < t) { t = e; out = k === 2 && d[k] > 0; } }
    if (out) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t; if (!(x > q.gap[0] - (q.home ? 0 : 0.9) && x < q.gap[1] + (q.home ? 0 : 0.9) && y < 2.6 && this.isOpen(i))) out = false; }
    for (const [x0, x1, z0, z1, h] of q.solid) {
      let n = t0, f = t; for (const [k, lo, hi] of [[0, x0, x1], [1, 0, h + 0.1], [2, z0, z1]] as const) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) n = 9; continue; } const u = (lo - o[k]) / d[k], v = (hi - o[k]) / d[k]; n = Math.max(n, Math.min(u, v)); f = Math.min(f, Math.max(u, v)); }
      if (n < f && n < t) { t = n; out = false; }
    }
    return { t, out };
  }
  /** Like PolygonColliders.raycast, but openings are open and rooms have furniture. */
  raycast(solids: PolygonColliders, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    const s = [x0, y0, z0, x1, y1, z1]; let t = 0; const i = this.at(x0, z0);
    if (i >= 0 && y0 < 3.6) { const c = this.cross(i, s, 0); if (!c.out) return c.t; t = Math.min(1, c.t + 0.06 / Math.max(0.06, Math.hypot(x1 - x0, z1 - z0))); }
    const p = (k: number, a: number, b: number) => a + (b - a) * k, f = solids.raycast(p(t, x0, x1), p(t, y0, y1), p(t, z0, z1), x1, y1, z1), hit = t + (1 - t) * f;
    if (f >= 1) return 1;
    const y = p(hit, y0, y1); if (y > 2.6) return hit;
    for (const j of this.near) {
      const q = this.info(j); if (!q || j === i || !this.isOpen(j)) continue;
      const l = this.toLocal(j, p(hit, x0, x1), p(hit, z0, z1), this.l); if (Math.abs(l.z) > 0.12 || l.x < q.gap[0] - (q.home ? 0 : 0.9) || l.x > q.gap[1] + (q.home ? 0 : 0.9)) continue;
      return this.cross(j, s, Math.min(1, hit + 1e-4)).t;
    }
    return hit;
  }

  /** The front door somebody stands at (or just walked through). */
  doorNear(x: number, z: number): number {
    let best = -1, bd = 1.9;
    for (const i of this.near) { if (!this.isDoor(i)) continue; const w = this.toWorld(i, 1.6, 0, this.w), l = this.toLocal(i, x, z, this.l), d = Math.hypot(w.x - x, w.z - z); if (d < bd && l.z < 1.8) { bd = d; best = i; } }
    return best;
  }
  /** Opens or closes; false when nobody lives there. */
  toggle(i: number): boolean { if (this.room[i] === LOCKED) return false; const d = this.doors.get(i) ?? { k: 0, open: false }; d.open = !d.open; this.doors.set(i, d); return true; }
  /** Moves the doors; true while something swings. */
  step(dt: number, x: number, z: number): boolean {
    let moving = false;
    for (const [i, d] of this.doors) {
      const w = this.toWorld(i, 1.6, 0, this.w); if (d.open && Math.hypot(w.x - x, w.z - z) > 15) d.open = false;
      const to = d.open ? 1 : 0; if (d.k === to) { if (!to) this.doors.delete(i); continue; }
      d.k = to ? Math.min(1, d.k + dt * 1.5) : Math.max(0, d.k - dt * 1.9); moving = true;
    }
    return moving;
  }
}

/** Half of the rooms stand there mirrored. For writing and pictures this gives the sum of the left and right edge in the sheet, so that the shader can turn them back. */
function readable(g: THREE.BufferGeometry, cells: number[]) {
  const uv = g.getAttribute('uv'), light = g.getAttribute('aLight'), out = new Float32Array(uv.count), e = 1e-3; let c = 0;
  for (let i = 0; i < uv.count; i++) {
    if ((Math.round(light.getW(i) * 127.5) & 31) !== 20) continue; const u = uv.getX(i), v = uv.getY(i);
    for (let k = 0; k < cells.length; k += 4, c = (c + 4) % cells.length) if (u > cells[c] - e && u < cells[c + 2] + e && v > cells[c + 1] - e && v < cells[c + 3] + e) { out[i] = cells[c] + cells[c + 2]; break; }
  }
  return new THREE.BufferAttribute(out, 1);
}
const LIGHT = { value: 1 };
/** Baked light and a surface: scanned material, picture sheet or plain colour. Floors and glass mirror the bright front. */
function roomMaterial(scanColor: THREE.Texture, scanData: THREE.Texture, goods: THREE.Texture, night: { value: number }, lite: boolean) {
  const m = new THREE.MeshBasicMaterial({ name: 'oujda_room', side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uScanC: { value: scanColor }, uScanD: { value: scanData }, uGoods: { value: goods }, uNight: night, uRoomLight: LIGHT });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLight; attribute float aTurn; varying vec4 vRl; varying vec2 vRuv; varying vec3 vRp; varying vec3 vRe; varying vec3 vRw;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRl = aLight; vRuv = uv; if (aTurn > 0.0 && dot(cross(instanceMatrix[0].xyz, instanceMatrix[1].xyz), instanceMatrix[2].xyz) < 0.0) vRuv.x = aTurn - uv.x; vRp = position; vRw = instanceColor.rgb;
        vec3 e = cameraPosition - instanceMatrix[3].xyz; vRe = vec3(dot(e, instanceMatrix[0].xyz) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), e.y, dot(e, instanceMatrix[2].xyz) / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));`)
      .replace('#include <color_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uScanC, uScanD; uniform sampler2D uGoods; uniform float uNight, uRoomLight; varying vec4 vRl; varying vec2 vRuv; varying vec3 vRp; varying vec3 vRe; varying vec3 vRw;')
      .replace('#include <color_fragment>', /* glsl */ `
        float code = floor(vRl.a * 127.5 + 0.5), paint = step(63.5, code); code -= paint * 64.0; float shine = step(31.5, code); code -= shine * 32.0;
        vec3 light = vRl.rgb * vRl.rgb * 2.0, c = vec3(1.0);
        if (code < 19.5) { c = texture(uScanC, vec3(vRuv, code)).rgb; if (code < 1.5) c = mix(textureLod(uScanC, vec3(vRuv, code), 7.0).rgb, c, 0.45);      // indoors the plaster is smoothed and painted
          ${lite ? '' : 'vec2 b = texture(uScanD, vec3(vRuv, code)).rg * 2.0 - 1.0; c *= 1.0 + (code < 1.5 ? 0.22 : 0.5) * (b.y - 0.4 * b.x);'} }
        else if (code < 20.5) c = texture(uGoods, vRuv).rgb;
        c *= mix(vec3(1.0), vRw, paint);
        vec3 lit = c * light * (code > 21.5 ? (shine > 0.5 ? 1.0 - 0.96 * uNight : 1.0) : 1.0 - 0.22 * uNight); if (code > 21.5) shine = 0.0;
        if (shine > 0.5) {
          vec3 N = normalize(cross(dFdx(vRp), dFdy(vRp))), V = normalize(vRp - vRe); if (dot(N, V) > 0.0) N = -N; vec3 R = reflect(V, N); float fres = 0.05 + 0.75 * pow(1.0 - abs(dot(N, V)), 4.0);
          if (R.z > 0.01) { vec3 h = vRp + R * (-0.1 - vRp.z) / R.z; float win = smoothstep(-0.1, 0.5, h.x) * smoothstep(3.3, 2.7, h.x) * smoothstep(0.1, 0.5, h.y) * smoothstep(2.9, 2.4, h.y); lit += vec3(0.95, 1.0, 1.06) * win * fres * 1.5 * (1.0 - 0.9 * uNight); }
          lit += vec3(1.0, 0.94, 0.84) * smoothstep(0.2, 0.95, R.y) * fres * 0.30;
        }
        diffuseColor.rgb = lit * uRoomLight;`);
  };
  m.customProgramCacheKey = () => `oujda_room_v3${lite}`;
  return m;
}
/** Shop windows: nearly nothing straight on, the sky at a flat angle. */
function paneMaterial(lite: boolean) {
  const m = lite ? new THREE.MeshBasicMaterial({ color: 0xa9c0cc }) : new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.03, metalness: 0.2, envMapIntensity: 1.5 });
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true; m.name = 'oujda_pane';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPw; varying vec3 vPn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPw = (instanceMatrix * vec4(position, 1.0)).xyz; vPn = normalize(instanceMatrix[2].xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPw; varying vec3 vPn;').replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a = 0.07 + 0.6 * pow(1.0 - abs(dot(normalize(vPw - cameraPosition), vPn)), 3.0);`);
  };
  m.customProgramCacheKey = () => `oujda_pane${lite}`;
  return m;
}

interface Pool { mesh: THREE.InstancedMesh; extra?: THREE.InstancedBufferAttribute; cap: number }
const PAINT = [[1, 0.97, 0.9], [0.86, 0.92, 0.88], [0.95, 0.84, 0.72], [0.84, 0.9, 0.96], [0.96, 0.9, 0.78], [0.92, 0.8, 0.76], [1, 1, 1]];

export class InteriorView {
  readonly group = new THREE.Group();
  private rooms: Pool[] = []; private leaves = new Map<string, Pool>(); private panes = new Map<number, Pool>();
  private x = 1e9; private z = 1e9;
  readonly textures: THREE.Texture[] = [];
  constructor(readonly data: Interiors, rooms: THREE.Object3D, kit: THREE.Object3D, kitMaterial: THREE.Material, tex: { scanColor: THREE.Texture; scanData: THREE.Texture }, goods: THREE.Texture, night: { value: number }, lite: boolean, public radius: number) {
    this.group.name = 'interiors'; this.group.matrixAutoUpdate = false; this.textures.push(goods);
    const mat = roomMaterial(tex.scanColor, tex.scanData, goods, night, lite), pane = paneMaterial(lite), panes = new Map<number, THREE.BufferGeometry[]>();
    const take = (m: THREE.Mesh) => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['uv', 2]] as const) { const a = m.geometry.getAttribute(k), v = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) v[i * n + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(v, n)); } g.setIndex(m.geometry.index); g.applyMatrix4(m.matrixWorld); const nr = m.geometry.getAttribute('normal'); if (nr) { const v = new Float32Array(nr.count * 3); for (let i = 0; i < nr.count; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] = nr.getComponent(i, c); g.setAttribute('normal', new THREE.BufferAttribute(v, 3)); } return g; };
    const pool = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, name: string): Pool => { const mesh = new THREE.InstancedMesh(g, m, cap); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.name = name; this.group.add(mesh); return { mesh, cap }; };
    rooms.updateMatrixWorld(true); kit.updateMatrixWorld(true);
    rooms.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const i = +(m.name || m.parent!.name).split('_')[1], g = take(m); g.setAttribute('aLight', m.geometry.getAttribute('color')); g.setAttribute('aTurn', readable(g, data.file.cells)); this.rooms[i] = pool(g, mat, 12, `room_${i}`); });
    kit.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const [t, a, b] = (m.name || m.parent?.name || '').split('_');
      if (t === 'l') { const q = pool(take(m), kitMaterial, 40, `leaf_${a}_${b}`); q.extra = new THREE.InstancedBufferAttribute(new Float32Array(160), 4); q.mesh.geometry.setAttribute('aBay', q.extra); q.mesh.castShadow = true; q.mesh.receiveShadow = true; this.leaves.set(`${a}_${b}`, q); }
      else if (t === 'p') { const id = (+a - 9) * 3 + +b; panes.set(id, [...(panes.get(id) ?? []), take(m)]); }
    });
    for (const [id, l] of panes) { const n = l.reduce((s, g) => s + g.index!.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3); let k = 0; for (const g of l) { const p = g.getAttribute('position'), ix = g.index!; for (let i = 0; i < ix.count; i++, k++) { P[k * 3] = p.getX(ix.getX(i)); P[k * 3 + 1] = p.getY(ix.getX(i)); P[k * 3 + 2] = p.getZ(ix.getX(i)); N[k * 3 + 2] = 1; } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); const q = pool(g, pane, 24, `pane_${id}`); q.mesh.renderOrder = 3; this.panes.set(id, q); }
  }
  private ensure(p: Pool, n: number) {
    if (n <= p.cap) return; p.cap = Math.ceil(n * 1.4); p.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(p.cap * 16), 16); p.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(p.cap * 3).fill(1), 3);
    if (p.extra) { p.extra = new THREE.InstancedBufferAttribute(new Float32Array(p.cap * 4), 4); p.mesh.geometry.setAttribute('aBay', p.extra); }
  }
  /** Places rooms, doors and panes around a point. */
  update(x: number, z: number, dt: number, off: boolean) {
    const D = this.data, moving = D.step(dt, x, z); D.gather(x, z);
    if (off) { if (this.group.visible) { this.group.visible = false; this.x = 1e9; } return; }
    this.group.visible = true;
    if (!moving && Math.hypot(x - this.x, z - this.z) < 2) return; this.x = x; this.z = z;
    const rooms = new Map<Pool, number[]>(), doors = new Map<Pool, number[]>(), glass = new Map<Pool, number[]>(), f = D.facades, here = D.at(x, z), l = { x: 0, z: 0 };
    const add = (m: Map<Pool, number[]>, p: Pool | undefined, i: number) => { if (!p) return; const q = m.get(p); if (q) q.push(i); else m.set(p, [i]); };
    for (const i of D.around(x, z, this.radius + 3)) {
      D.toLocal(i, x, z, l); if (l.z < -0.5 && i !== here) continue;       // that front looks the other way
      const r = D.room[i], door = D.isDoor(i);
      if (door) { const s = f.sheet[D.wall[i]]; add(doors, this.leaves.get(`${s}_0`), i); add(doors, this.leaves.get(`${s}_1`), i); if (r !== LOCKED && (D.doors.has(i) || i === here)) add(rooms, this.rooms[r], i); }
      else if (r !== LOCKED) { add(rooms, this.rooms[r], i); add(glass, this.panes.get(r), i); }
    }
    for (const [pools, map] of [[this.rooms, rooms], [this.panes.values(), glass]] as const) for (const p of pools) {
      const list = map.get(p), n = list?.length ?? 0; p.mesh.count = n; p.mesh.visible = n > 0; if (!list) continue; this.ensure(p, n);
      const M = p.mesh.instanceMatrix.array as Float32Array, C = p.mesh.instanceColor!.array as Float32Array;
      list.forEach((i, k) => { D.matrix(i, M, k * 16); if (map === glass) { M[k * 16 + 8] = -M[k * 16 + 2]; M[k * 16 + 10] = M[k * 16]; } const c = PAINT[(i * 7) % PAINT.length]; C.set(c, k * 3); });
      p.mesh.instanceMatrix.needsUpdate = true; p.mesh.instanceColor!.needsUpdate = true;
    }
    for (const [name, p] of this.leaves) {
      const list = doors.get(p), n = list?.length ?? 0; p.mesh.count = n; p.mesh.visible = n > 0; if (!list) continue; this.ensure(p, n);
      const [sheet, side] = name.split('_'), [hx, hz] = D.file.hinge[sheet][+side], M = p.mesh.instanceMatrix.array as Float32Array, C = p.mesh.instanceColor!.array as Float32Array, A = p.extra!.array as Float32Array;
      list.forEach((i, k) => {
        const w = D.wall[i], dx = f.ex[w] - f.ax[w], dz = f.ez[w] - f.az[w], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, m = f.bays[w], s = len / m / 3.2, q = D.doors.get(i)?.k ?? 0, e = q * q * (3 - 2 * q), a = (+side ? -1 : 1) * e * 1.62, c = Math.cos(a), sn = Math.sin(a), o = k * 16;
        // turned about the hinge: x' = c x + s z, z' = -s x + c z
        const X = ux * c - -uz * sn, Z = uz * c - ux * sn, X2 = ux * sn + -uz * c, Z2 = uz * sn + ux * c, px = D.bay[i] * (len / m) + hx * s;
        M[o] = X * s; M[o + 1] = 0; M[o + 2] = Z * s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = 1; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = X2; M[o + 9] = 0; M[o + 10] = Z2; M[o + 11] = 0; M[o + 12] = f.ax[w] + ux * px - uz * hz; M[o + 13] = f.y[w]; M[o + 14] = f.az[w] + uz * px + ux * hz; M[o + 15] = 1;
        C[k * 3] = C[k * 3 + 1] = C[k * 3 + 2] = 0.8; A[k * 4] = Math.floor((f.first[w] + D.bay[i]) / 3); A[k * 4 + 1] = 0; A[k * 4 + 2] = f.sheet[w]; A[k * 4 + 3] = f.seed[w] / 31;
      });
      p.mesh.instanceMatrix.needsUpdate = true; p.mesh.instanceColor!.needsUpdate = true; p.extra!.needsUpdate = true;
    }
  }
  dispose() { for (const t of this.textures) t.dispose(); }
}
