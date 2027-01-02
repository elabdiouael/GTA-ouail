/**
 * Vehicles: Blender-built models (tools/vehicles) with live paint, lights, doors and wheels.
 * At load time every model is baked down to four meshes (paint, glass, solid, lamps) plus wheels, so traffic stays cheap to draw; further away two meshes do.
 */
import * as THREE from 'three';
import { carDecals, decalMaterial, plateBoxes } from './vehicleDecals';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VehicleBrand, VehicleKind } from './types';
import { instantiateVehicleGlb } from './glbAssets';
import { freeze } from './frame';

export interface LampHandle { emissiveIntensity: number }
export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverSeat: THREE.Group;
  passengerSeat: THREE.Group;
  driverDoorPivot?: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  paintMat: THREE.MeshPhysicalMaterial;
  headlightMat: LampHandle;
  brakeLightMat: LampHandle;
  reverseLightMat: LampHandle;
  blinkerLeftMat?: LampHandle;
  blinkerRightMat?: LampHandle;
  sirenRedMat?: LampHandle;
  sirenBlueMat?: LampHandle;
  headlightBeams: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  setDoorOpen: (openRatio: number) => void;
  /** the door handle where it is now, in the car's frame; null when this vehicle has no door that opens */
  doorHandle: () => [number, number, number] | null;
  /** all parts, or the two-mesh version for cars down the road; and whether it still throws a shadow */
  setDetail: (near: boolean, shadow: boolean) => void;
  /** clears the view for a driver looking out: see-through windows, no stand-in dashboard, dark lining */
  setInside: (on: boolean) => void;
  dispose: () => void;
}
interface VehicleTextureBag { contactShadowMap: THREE.Texture }

export interface VehicleSpec {
  name: string; kind: VehicleKind;
  /** half width / half length / wheel radius, metres */
  halfW: number; halfL: number; wheel: number;
  seat: [number, number, number];
  mass: number; maxSpeed: number; accel: number; handling: number;
  colors: number[];
}
const CIVIL = [0xe9ebee, 0xd7dade, 0xa9adb3, 0x6f757d, 0x2c3036, 0x15171b, 0x7a1420, 0x24406e, 0x5f7f9c, 0x8a7a62, 0x3f5a48, 0xc9bda6];
const V = (name: string, kind: VehicleKind, W: number, L: number, wheel: number, seat: [number, number, number], mass: number, maxSpeed: number, accel: number, handling: number, colors = CIVIL): VehicleSpec => ({ name, kind, halfW: W / 2, halfL: L / 2, wheel, seat, mass, maxSpeed, accel, handling, colors });
export const VEHICLE_SPECS: Record<VehicleBrand, VehicleSpec> = {
  petit_taxi: V('Petit Taxi Oujda', 'taxi', 1.66, 3.8, 0.285, [0.34, 0.5, 0.1], 1050, 46, 20, 3.3, [0xb8141c]),
  grand_taxi: V('Grand Taxi 240', 'taxi', 1.79, 4.72, 0.325, [0.38, 0.5, 0.08], 1500, 47, 16, 2.7, [0xe9e4d4, 0xf0eee6, 0xd9cfae]),
  sedan: V('Berline', 'sedan', 1.8, 4.55, 0.32, [0.38, 0.48, 0.05], 1450, 55, 22, 2.9),
  hatch: V('Citadine', 'sedan', 1.74, 3.95, 0.3, [0.36, 0.5, 0.08], 1120, 50, 21, 3.2),
  s600: V('Mercedes S600', 'sedan', 1.89, 5.21, 0.345, [0.4, 0.5, 0.06], 2190, 64, 25, 2.8, [0x3a3f45, 0x15171b, 0x8d9298, 0x1f2c44, 0x5a1a20]),
  phantom: V('Rolls Phantom', 'sedan', 1.99, 5.83, 0.395, [0.42, 0.6, 0.06], 2560, 62, 23, 2.4, [0x1b1d22, 0x24324e, 0x4a1420, 0xe9ebee]),
  g63: V('G63', 'suv', 1.92, 4.6, 0.4, [0.42, 0.82, 0.3], 2500, 56, 24, 2.6, [0x15171b, 0x2c3036, 0xe9ebee, 0x3f5a48, 0x6f757d]),
  pickup: V('Pickup 4x4', 'pickup', 1.88, 5.2, 0.39, [0.4, 0.78, 0.28], 2050, 50, 20, 2.6, [0xe9ebee, 0xa9adb3, 0x7a1420, 0x24406e, 0x2c3036]),
  van: V('Fourgonnette', 'van', 1.92, 4.95, 0.335, [0.42, 0.84, 0.98], 1900, 44, 15, 2.4, [0xf2f3f4, 0xe4e6e8, 0x3d5f8f, 0xc9bda6]),
  minibus: V('Transport Rural', 'van', 2.02, 5.9, 0.35, [0.46, 0.9, 1.42], 2700, 42, 13, 2.1, [0xf2f3f4, 0xe9ebee, 0x9fb7cc]),
  bus: V('Toubis Oujda', 'bus', 2.5, 11.6, 0.48, [0.7, 1.14, 4.55], 11000, 32, 9, 1.5, [0x1f6f4a, 0x23508f, 0xa82024]),
  truck: V('Camion', 'truck', 2.1, 6.6, 0.42, [0.52, 1.22, 2.3], 6200, 34, 10, 1.8, [0x2f6f9f, 0xa03a24, 0xd9a514, 0x3f6a48]),
  scooter: V('Mobylette', 'moto', 0.72, 1.85, 0.24, [0, 0.62, -0.28], 140, 30, 15, 3.9, [0xa01818, 0x1d4f8f, 0x1c1d20, 0xdadada]),
  triporteur: V('Triporteur', 'moto', 1.28, 3.0, 0.28, [0, 0.66, 0.12], 520, 21, 9, 2.6, [0x1d5fa8, 0xa8201c, 0x2f7a3c]),
  porsche: V('Porsche 911 GT3 RS', 'hypercar', 1.88, 4.52, 0.345, [0.36, 0.28, -0.06], 1450, 66, 29, 3.35, [0xdce3eb, 0xf2c21a, 0x2f7a3c]),
  lamborghini: V('Concept GT', 'hypercar', 2.24, 4.38, 0.384, [0.37, 0.24, 0], 1700, 72, 32, 3.05, [0xf08a10, 0x7fae1c, 0xf2f3f4]),
  bugatti: V('Bugatti Chiron', 'hypercar', 2.04, 4.56, 0.36, [0.38, 0.24, 0], 1950, 78, 35, 3.0, [0x0e54c4]),
  ferrari: V('Ferrari 458', 'hypercar', 1.94, 4.53, 0.34, [0.38, 0.24, -0.1], 1550, 71, 31, 3.15, [0xd9141e]),
  charger_police: V('Sûreté Nationale', 'police', 1.77, 4.45, 0.315, [0.38, 0.5, 0.06], 1950, 62, 28, 2.85, [0xf2f4f6]),
  swat_suv: V('Unité Spéciale', 'swat', 2.24, 5.7, 0.5, [0.48, 1.16, 0.42], 4200, 58, 26, 2.6, [0x141a24]),
  h160_heli: V('Airbus H160', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 62, 20, 2.35, [0x121c2e]),
  police_heli: V('Air One', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 65, 24, 2.5, [0x0f172a]),
};
/** Models of the player's own in public/assets/vehicles (vite.config.ts); undefined outside of Vite, in the tests. */
declare const __OWN_CARS__: Record<string, string> | undefined;
const OWN: Record<string, string> = typeof __OWN_CARS__ === 'undefined' ? {} : __OWN_CARS__;
/** Cars with their own light copy for weak cards. */
const LITE: Partial<Record<VehicleBrand, string>> = { lamborghini: 'lamborghini_lite' };
const fileOf = (b: VehicleBrand) => (liteCars && LITE[b]) || FILE[b] || b;
const FILE: Partial<Record<VehicleBrand, string>> = { g63: 'suv' };

// ---------------------------------------------------------------- baking
const LAMPS = ['headlight', 'brake', 'reverse', 'blinker_l', 'blinker_r', 'siren_red', 'siren_blue', 'sign'];
type Part = 'paint' | 'glass' | 'solid' | 'lamp';
interface Baked { body: Partial<Record<Part, THREE.BufferGeometry>>; wheels: { geo: THREE.BufferGeometry; x: number; y: number; z: number; front: boolean }[]; door?: { parts: Partial<Record<Part, THREE.BufferGeometry>>; x: number; z: number }; hole?: THREE.BufferGeometry; far?: THREE.BufferGeometry; decals?: THREE.BufferGeometry; cabin?: THREE.BufferGeometry }

class Soup {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = []; i: number[] = [];
  add(m: THREE.Mesh, name: string, lampSide: boolean) {
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, b = this.p.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), mat = m.material as THREE.MeshStandardMaterial;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); this.p.push(v.x, v.y, v.z);
      const lamp = LAMPS.indexOf(name === 'blinker' ? (v.x > 0 ? 'blinker_l' : 'blinker_r') : name);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(mat.color.r, mat.color.g, mat.color.b);
      if (lampSide) this.k.push(lamp, 0); else this.k.push(mat.roughness, mat.metalness);
    }
    const I = g.index; if (I) for (let i = 0; i < I.count; i++) this.i.push(I.getX(i) + b); else for (let i = 0; i < P.count; i++) this.i.push(i + b);
  }
  build(dx = 0, dy = 0, dz = 0) {
    const g = new THREE.BufferGeometry();
    for (let i = 0; i < this.p.length; i += 3) { this.p[i] -= dx; this.p[i + 1] -= dy; this.p[i + 2] -= dz; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('surf', new THREE.Float32BufferAttribute(this.k, 2)); g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
  box() { const b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < this.p.length; i += 3) b.expandByPoint(v.set(this.p[i], this.p[i + 1], this.p[i + 2])); return b; }
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<Baked>>();
/** Everything but the paint in one mesh, with plain cylinders for wheels: two draw calls for a car down the road. */
function farModel(nodes: Map<string, Record<string, Soup>>, b: Baked): THREE.BufferGeometry {
  const s = new Soup(), copy = (q: Soup | undefined, rough: number, metal: number | null, tint?: [number, number, number]) => {
    if (!q) return; const at = s.p.length / 3;
    for (let i = 0; i < q.p.length; i++) { s.p.push(q.p[i]); s.n.push(q.n[i]); s.c.push(tint ? tint[i % 3] : q.c[i]); }
    for (let i = 0; i < q.k.length; i += 2) if (metal === null) s.k.push(q.k[i], q.k[i + 1]); else s.k.push(rough, metal);
    for (const i of q.i) s.i.push(i + at);
  }, body = nodes.get('body') ?? {};
  copy(body.solid, 0, null); copy(body.glass, 0.06, 0.2, [0.012, 0.016, 0.022]); copy(body.lamp, 0.2, 0.1);
  copy(nodes.get('cabin')?.solid, 0, null);
  if (!nodes.has('door_hole')) { const d = nodes.get('door') ?? {}; copy(d.solid, 0, null); copy(d.glass, 0.06, 0.2, [0.012, 0.016, 0.022]); }   // a car whose door is a real part of it
  for (const w of b.wheels) {
    const box = new THREE.Box3().setFromBufferAttribute(w.geo.attributes.position as THREE.BufferAttribute), r = box.max.y;
    for (const [rad, wide, c] of [[r, 1, 0.018], [r * 0.62, 1.03, 0.30]] as const) {
      const g = new THREE.CylinderGeometry(rad, rad, (box.max.x - box.min.x) * wide, 12).rotateZ(Math.PI / 2).translate(w.x, w.y, w.z), at = s.p.length / 3;
      s.p.push(...g.attributes.position.array); s.n.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) { s.c.push(c, c, c); s.k.push(c > 0.1 ? 0.35 : 0.9, c > 0.1 ? 0.8 : 0); }
      for (const i of g.index!.array) s.i.push(i + at);
    }
  }
  return s.build();
}
function loadBaked(file: string): Promise<Baked> {
  let p = cache.get(file);
  if (!p) {
    p = loader.loadAsync(`/models/vehicles/${file}.glb`).then(({ scene }) => {
      scene.updateMatrixWorld(true);
      const nodes = new Map<string, Record<string, Soup>>(), plates: THREE.Box3[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        let q: THREE.Object3D | null = m; while (q && !/^(body|cabin|wheel_[fr][lr]?|door|door_hole)$/.test(q.name)) q = q.parent;
        const node = q?.name ?? 'body', mat = (m.material as THREE.Material).name; if (mat === 'plate') plates.push(...plateBoxes(m)); const part: Part = node.startsWith('wheel') ? 'solid' : mat === 'paint' ? 'paint' : mat === 'glass' ? 'glass' : LAMPS.includes(mat) || mat === 'blinker' ? 'lamp' : 'solid';
        const rec = nodes.get(node) ?? {}; nodes.set(node, rec);
        (rec[part] ??= new Soup()).add(m, mat, part === 'lamp');
      });
      const out: Baked = { body: {}, wheels: [] };
      for (const [node, parts] of nodes) {
        if (node === 'body') for (const [k, s] of Object.entries(parts)) out.body[k as Part] = s.build();
        else if (node.startsWith('wheel')) { const b = parts.solid.box(), c = b.getCenter(new THREE.Vector3()); out.wheels.push({ geo: parts.solid.build(c.x, c.y, c.z), x: c.x, y: c.y, z: c.z, front: node[6] === 'f' }); }
        else if (node === 'door') { const b = parts.paint.box(); out.door = { parts: Object.fromEntries(Object.entries(parts).map(([k, s]) => [k, s.build(b.max.x, 0, b.max.z)])), x: b.max.x, z: b.max.z }; }
        else if (node === 'cabin') out.cabin = Object.values(parts)[0].build();
        else out.hole = Object.values(parts)[0].build();
      }
      out.far = farModel(nodes, out); out.decals = carDecals(file, nodes.get('body')?.paint, plates);
      return out;
    });
    p.catch(() => cache.delete(file)); cache.set(file, p);
  }
  return p;
}
export const preloadVehicles = (brands: VehicleBrand[]) => Promise.allSettled(brands.filter((b) => VEHICLE_SPECS[b].kind !== 'helicopter' && b !== 'ferrari' && !OWN[b]).map((b) => loadBaked(fileOf(b))));

/** Light models for the hundreds of parked cars: [paint, rest] geometry per type. */
export async function loadParkedModels(): Promise<Map<string, { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry }>> {
  const { scene } = await loader.loadAsync('/models/vehicles/parked.glb'); scene.updateMatrixWorld(true);
  const out = new Map<string, { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry }>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const [type, part] = (m.name.includes('__') ? m.name : m.parent!.name).split('__');
    const src = m.geometry, g = new THREE.BufferGeometry(), v = new THREE.Vector3(), P = src.attributes.position, N = src.attributes.normal, C = src.attributes.color, p: number[] = [], n: number[] = [], c: number[] = [], nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); n.push(v.x, v.y, v.z); if (C) c.push(C.getX(i), C.getY(i), C.getZ(i)); else c.push(1, 1, 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); if (src.index) g.setIndex(Array.from(src.index.array));
    const e = out.get(type) ?? ({} as { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry }); e[part as 'paint' | 'rest'] = g; out.set(type, e);
  });
  return out;
}

// ---------------------------------------------------------------- shared materials
let shared: { solid: THREE.MeshStandardMaterial; glass: THREE.MeshPhysicalMaterial; beam: THREE.MeshBasicMaterial; cone: THREE.BufferGeometry; plane: THREE.BufferGeometry; under: THREE.Texture } | null = null;
/** Light pool a headlight throws on the road: bright a few metres ahead, fading to nothing at the edges. */
function beamTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d')!, img = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const t = 1 - (j + 0.5) / 128, u = (i - 31.5) / 32, half = 0.22 + 0.74 * t, edge = Math.max(0, 1 - (u / half) ** 2);
    img.data.set([255, 255, 255].map((v) => v * edge * edge * Math.min(1, t * 7) * (1 - t) ** 1.3), (j * 64 + i) * 4); img.data[(j * 64 + i) * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}
/** What a car keeps from the sky: nearly black under the floor, gone a hand's breadth outside the wheels. */
function underCar() {
  const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!, img = x.createImageData(W, H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = Math.max(0, Math.abs((i + 0.5) / W - 0.5) * 2 - 0.46) / 0.54, v = Math.max(0, Math.abs((j + 0.5) / H - 0.5) * 2 - 0.58) / 0.42, d = Math.min(1, Math.hypot(u, v)), k = 1 - d * d * (3 - 2 * d);
    img.data.set([3, 4, 6, Math.round(238 * k)], (j * W + i) * 4);
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function sharedKit() {
  if (shared) return shared;
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, name: 'vehicle_solid', envMapIntensity: 1.1, side: THREE.DoubleSide });
  solid.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
  };
  solid.customProgramCacheKey = () => 'vehicle_solid_v1';
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1218, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.66, clearcoat: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, forceSinglePass: true, name: 'vehicle_glass' });
  const beam = new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, map: beamTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const cone = new THREE.PlaneGeometry(5.6, 15); cone.rotateX(-Math.PI / 2); cone.rotateY(Math.PI); cone.translate(0, 0, 7.6);
  return (shared = { solid, glass, beam, cone, plane: new THREE.PlaneGeometry(1, 1), under: underCar() });
}
/** Materials of the one car that is seen from inside. */
let insideShared: { glass: THREE.Material; solid: THREE.MeshStandardMaterial; box: THREE.Box3; cab: { value: THREE.Vector4 }; tall: { value: number }; edge: { value: THREE.Vector4 }; inv: { value: THREE.Matrix4 }; paint: (from: THREE.MeshPhysicalMaterial) => THREE.Material } | null = null;
function insideKit() {
  if (insideShared) return insideShared;
  const { solid: base } = sharedKit(), box = new THREE.Box3(), lining = new THREE.MeshPhysicalMaterial({ name: 'vehicle_inside', side: THREE.DoubleSide });
  const solid = base.clone(); solid.envMapIntensity = 0.5;
  solid.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r); s.uniforms.uLo = { value: box.min }; s.uniforms.uHi = { value: box.max };
    s.vertexShader = s.vertexShader.replace('varying vec2 vSurf;', 'varying vec2 vSurf; varying vec3 vIn;').replace('vSurf = surf;', 'vSurf = surf; vIn = position;');
    s.fragmentShader = s.fragmentShader.replace('varying vec2 vSurf;', 'varying vec2 vSurf; varying vec3 vIn; uniform vec3 uLo, uHi;').replace('#include <map_fragment>', 'if (all(greaterThan(vIn, uLo)) && all(lessThan(vIn, uHi))) discard;\n#include <map_fragment>');
  };
  solid.customProgramCacheKey = () => 'vehicle_solid_inside_v1';
  // the painted shell runs on through the cabin: cut it out there, and dress what is left overhead and around in dark cloth
  const cab = { value: new THREE.Vector4() }, tall = { value: 0 }, edge = { value: new THREE.Vector4() }, inv = { value: new THREE.Matrix4() };
  lining.onBeforeCompile = (s) => {
    s.uniforms.uCab = cab; s.uniforms.uTall = tall; s.uniforms.uEdge = edge; s.uniforms.uInv = inv;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIn; uniform mat4 uInv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = (uInv * modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vIn; uniform vec4 uCab, uEdge; uniform float uTall;').replace('#include <map_fragment>', `float hi = vIn.y - uCab.y, ahead = vIn.z - uCab.z; bool lined = !gl_FrontFacing || uTall > 0.5 || (abs(vIn.x) < uCab.x && hi > uCab.w) || (abs(vIn.x) < uCab.x + 0.02 && ahead > -1.2 && ahead < 0.98);
      if (abs(vIn.x) < uCab.x - (hi > 0.2 ? 0.075 : 0.13) && hi > -0.35 && hi < uCab.w && ahead > -1.0 && ahead < 1.02) discard;
      if (uTall > 0.5 && hi > uCab.w && hi < 1.28 && ahead > -0.75 && (abs(vIn.x) < uCab.x - 0.13 || ahead < 0.55)) discard;
      // the pillars beside the windscreen, from its edge (low y, z, high y, z) no wider than a hand
      if (vIn.y > uEdge.x && vIn.y < uEdge.z && abs(vIn.x) < uCab.x - (uTall > 0.5 ? -0.05 : 0.015) && hi > uTall * 0.4) { float rear = mix(uEdge.y, uEdge.w, (vIn.y - uEdge.x) / (uEdge.z - uEdge.x)) - vIn.z; if (rear > 0.075 && rear < 0.7) discard; }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (lined) { diffuseColor.rgb = vec3(0.10, 0.098, 0.095); roughnessFactor = 0.95; metalnessFactor = 0.0; }')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (lined) { material.clearcoat = 0.0; material.specularColor *= 0.08; }');
  };
  lining.customProgramCacheKey = () => 'vehicle_inside_v9';
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb2b8, roughness: 0.03, transparent: true, opacity: 0.07, envMapIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true, name: 'vehicle_glass_inside' });
  return (insideShared = { glass, solid, box, cab, tall, edge, inv, paint: (f) => { lining.color.copy(f.color); lining.metalness = f.metalness; lining.roughness = f.roughness; lining.ior = f.ior; lining.clearcoat = f.clearcoat; lining.clearcoatRoughness = f.clearcoatRoughness; lining.envMapIntensity = f.envMapIntensity; return lining; } });
}
/** Side edge of the windscreen in a car: (low y, z, high y, z), all zero if there is none. */
function windscreenEdge(body: THREE.Object3D, glass: THREE.Material, seat: number, out: THREE.Vector4) {
  out.set(0, 0, 0, 0); const inv = body.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3(), pts: [number, number, number][] = [];
  body.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || m.material !== glass) return; const P = m.geometry.getAttribute('position'), Q = m.geometry.getAttribute('normal'); if (!P || !Q) return; M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) { n.fromBufferAttribute(Q, i).applyMatrix3(N).normalize(); if (Math.abs(n.z) < 0.3) continue; p.fromBufferAttribute(P, i).applyMatrix4(M); if (p.z > seat) pts.push([Math.abs(p.x), p.y, p.z]); }
  });
  if (pts.length < 6) return; let lo = Infinity, hi = -Infinity; for (const q of pts) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } if (hi - lo < 0.2) return;
  const corner = (a: number, b: number) => pts.filter((q) => q[1] >= a && q[1] <= b).reduce((m, q) => (q[0] > m[0] ? q : m)), band = (hi - lo) * 0.3, L = corner(lo, lo + band), H = corner(hi - band, hi); if (H[1] - L[1] < 0.1) return;
  const k = (H[2] - L[2]) / (H[1] - L[1]); out.set(lo + 0.02, L[2] + (lo + 0.02 - L[1]) * k, hi - 0.02, H[2] + (hi - 0.02 - H[1]) * k);
}
/** Headlight pools only show in the dark. */
export const setHeadlightBeams = (k: number) => { sharedKit().beam.opacity = 0.36 * k; sharedKit().beam.visible = k > 0.05; };
/** One lamp mesh per vehicle; each kind of lamp has its own intensity in a uniform array. */
function lampMaterial() {
  const power = { value: new Float32Array([1.4, 0.5, 0, 0.05, 0.05, 0.3, 0.3, 0.5]) };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.1, side: THREE.DoubleSide, name: 'vehicle_lamp' });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uPower = power;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying float vLamp; uniform float uPower[8];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = uPower[int(surf.x + 0.5)];');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLamp;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (diffuseColor.rgb * 1.2 + 0.02) * vLamp;');
  };
  mat.customProgramCacheKey = () => 'vehicle_lamp_v1';
  const handle = (i: number): LampHandle => ({ get emissiveIntensity() { return power.value[i]; }, set emissiveIntensity(v: number) { power.value[i] = v; } });
  return { mat, handle };
}

function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 8,
  });

  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildPoliceLightbar(
  yTop: number,
  zPos: number,
  width: number,
  darkTrimMat: THREE.Material,
  sirenRedMat: THREE.MeshStandardMaterial,
  sirenBlueMat: THREE.MeshStandardMaterial
): THREE.Group {
  const bar = new THREE.Group();
  bar.position.set(0, yTop, zPos);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.22), darkTrimMat);
  bar.add(housing);

  const redPod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.085, 0.19), sirenRedMat);
  redPod.position.set(-width * 0.26, 0.015, 0);
  const bluePod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.085, 0.19), sirenBlueMat);
  bluePod.position.set(width * 0.26, 0.015, 0);
  bar.add(redPod, bluePod);

  for (const sx of [-width * 0.38, width * 0.38]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.16), darkTrimMat);
    foot.position.set(sx, -0.045, 0);
    bar.add(foot);
  }
  return bar;
}

function buildSculptedHelicopter(
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  sirenRedMat: THREE.MeshStandardMaterial | undefined,
  sirenBlueMat: THREE.MeshStandardMaterial | undefined,
  isPolice: boolean,
  castShadow: boolean
): {
  heliGroup: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
} {
  const heliGroup = new THREE.Group();
  const setSh = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  const fuseProfile: [number, number][] = [
    [-1.65, 0.95],
    [-1.2, 2.02],
    [0.55, 2.15],
    [1.65, 1.78],
    [2.38, 1.15],
    [2.1, 0.72],
    [-1.35, 0.72],
  ];
  const fuselage = setSh(new THREE.Mesh(extrudeSideProfile(fuseProfile, 1.72, 0.16, 0.16), paintMat));
  heliGroup.add(fuselage);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 16), glassMat);
  canopy.scale.set(0.92, 0.68, 1.38);
  canopy.position.set(0, 1.48, 1.18);
  heliGroup.add(canopy);

  const tailBoom = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 4.1, 14), paintMat));
  tailBoom.rotation.x = Math.PI * 0.5;
  tailBoom.position.set(0, 1.42, -3.15);
  heliGroup.add(tailBoom);

  const fin = setSh(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.18, 0.64), paintMat));
  fin.position.set(0, 1.85, -5.05);
  fin.rotation.x = -0.22;
  heliGroup.add(fin);

  const hStab = setSh(new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.36), trimMat));
  hStab.position.set(0, 1.44, -4.45);
  heliGroup.add(hStab);

  for (const side of [-1, 1]) {
    const skid = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 10), trimMat));
    skid.rotation.x = Math.PI * 0.5;
    skid.position.set(side * 1.06, 0.08, 0.15);
    heliGroup.add(skid);

    for (const sz of [-0.75, 1.05]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), chromeMat);
      strut.position.set(side * 0.85, 0.44, sz);
      strut.rotation.z = side * 0.35;
      heliGroup.add(strut);
    }
  }

  const turbine = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.55, 14), trimMat));
  turbine.rotation.x = Math.PI * 0.5;
  turbine.position.set(0, 2.28, -0.35);
  heliGroup.add(turbine);

  const searchLight = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 12), headlightMat);
  searchLight.rotation.x = Math.PI * 0.4;
  searchLight.position.set(0, 0.78, 2.22);
  heliGroup.add(searchLight);

  if (isPolice && sirenRedMat && sirenBlueMat) {
    heliGroup.add(buildPoliceLightbar(0.7, 1.55, 0.75, trimMat, sirenRedMat, sirenBlueMat));
  }

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.68, 0.1);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.52, 12), chromeMat);
  mast.position.y = -0.22;
  const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), trimMat);
  mainRotor.add(mast, rotorHub);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 4.4), trimMat);
    blade.rotation.y = (i * Math.PI) / 2;
    mainRotor.add(blade);
  }
  heliGroup.add(mainRotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.14, 2.15, -5.08);
  for (let i = 0; i < 2; i++) {
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.15, 0.09), trimMat);
    tBlade.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(tBlade);
  }
  heliGroup.add(tailRotor);

  return { heliGroup, mainRotor, tailRotor };
}

let liteCars = false;
/** weak cards get the 24,000 triangle Ferrari instead of the 360,000 one */
export const setVehicleQuality = (lite: boolean) => { liteCars = lite; };

export function createVehicleRig(brand: VehicleBrand, colorHex: number, textures: VehicleTextureBag, castShadow = true): VehicleRig {
  const spec = VEHICLE_SPECS[brand], kit = sharedKit(), heli = spec.kind === 'helicopter', police = spec.kind === 'police' || spec.kind === 'swat' || brand === 'police_heli';
  const root = new THREE.Group(), bodyGroup = new THREE.Group(); root.add(bodyGroup);
  const matte = spec.kind === 'swat' || spec.kind === 'truck' || spec.kind === 'bus' || spec.kind === 'moto';
  const paintMat = new THREE.MeshPhysicalMaterial({ color: colorHex, metalness: matte ? 0.15 : 0.35, roughness: matte ? 0.42 : 0.16, ior: matte ? 1.5 : 2.1, clearcoat: matte ? 0.4 : 1, clearcoatRoughness: matte ? 0.25 : 0.05, envMapIntensity: 0.95, side: THREE.DoubleSide, name: 'vehicle_paint' });
  const { mat: lampMat, handle } = lampMaterial();
  const contactShadow = new THREE.Mesh(kit.plane, new THREE.MeshBasicMaterial({ map: kit.under, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }));
  contactShadow.rotation.x = -Math.PI / 2; contactShadow.scale.set(spec.halfW * 2.9, spec.halfL * 2.5, 1); contactShadow.position.y = 0.03; freeze(contactShadow); root.add(contactShadow);
  const driverSeat = new THREE.Group(), passengerSeat = new THREE.Group();
  driverSeat.position.set(...spec.seat); passengerSeat.position.set(-spec.seat[0], spec.seat[1], spec.seat[2]); bodyGroup.add(driverSeat, passengerSeat);
  const headlightBeams: THREE.Mesh[] = [], wheels: THREE.Object3D[] = [], frontSteerPivots: THREE.Object3D[] = [];
  let door: THREE.Group | undefined, hole: THREE.Mesh | undefined, mainRotor: THREE.Object3D | undefined, tailRotor: THREE.Object3D | undefined, disposed = false;
  const setDoorOpen = (k: number) => {
    k = Math.max(0, Math.min(1, k));
    if (door) { door.rotation.y = -k * 1.12; door.visible = k > 0.01 || !hole; }
    if (hole) hole.visible = k > 0.01;
  };
  let grip: THREE.Vector3 | undefined;
  const doorHandle = (): [number, number, number] | null => {
    if (!door) return null;
    if (!grip) { const b = new THREE.Box3(); for (const m of door.children) { const g = (m as THREE.Mesh).geometry; g.computeBoundingBox(); b.union(g.boundingBox!); } grip = new THREE.Vector3(0.01, b.max.y - 0.13, b.min.z + 0.14); }
    const p = grip.clone().applyAxisAngle(door.up, door.rotation.y).add(door.position); return [p.x, p.y, p.z];
  };
  const heliBody: THREE.Object3D[] = []; let inside = false; let nearParts: THREE.Object3D[] = [], farPart: THREE.Object3D | undefined, paintMesh: THREE.Mesh | undefined, detail = true, shadows = true;
  const rig: VehicleRig = {
    setDetail: (d, sh) => {
      if (d === detail && sh === shadows && farPart?.visible === !d) return; detail = d; shadows = sh;
      if (!farPart || !nearParts.length) return; farPart.visible = !d; for (const o of nearParts) o.visible = d;
      farPart.castShadow = castShadow && sh; if (paintMesh) paintMesh.castShadow = castShadow && sh;
    },
    setInside: (on) => {
      const k = insideKit(); if (on === inside) return; inside = on;
      if (heli) { for (const o of heliBody) o.visible = !on; return; }   // seen from the seat: only the rotor overhead and the cockpit's own frame
      bodyGroup.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
        if (!on) { if (m.userData.outside) { m.material = m.userData.outside; delete m.userData.outside; m.onBeforeRender = () => {}; } if (m.userData.away) { m.visible = true; delete m.userData.away; } return; }
        if (m.name === 'cabin' && m.visible) { m.visible = false; m.userData.away = true; return; }
        if (brand === 'ferrari' && m.visible && /^(trim|plastic|metal|leather|interior|carpet|carbon|steering|chrome|yellow|blue)/.test(m.name || m.parent!.name)) { m.visible = false; m.userData.away = true; return; }
        const to = m.material === kit.glass || m.material.name === 'Glass_Gray' || m.name === 'glass' ? k.glass : m.material === kit.solid ? k.solid : m.material === paintMat ? k.paint(paintMat) : null; if (to) { m.userData.outside = m.material; m.material = to; m.onBeforeRender = () => { k.inv.value.copy(bodyGroup.matrixWorld).invert(); }; }   // where the car is in this very frame
      });
      if (on) windscreenEdge(bodyGroup, k.glass, spec.seat[2], k.edge.value);
      k.cab.value.set(spec.halfW, spec.seat[1], spec.seat[2], spec.kind === 'hypercar' ? 0.72 : 0.56); k.tall.value = spec.kind === 'bus' || spec.kind === 'truck' || spec.kind === 'van' ? 1 : 0;
      k.box.min.set(-spec.halfW, spec.seat[1] - 0.12, spec.seat[2] + 0.16); k.box.max.set(spec.halfW, spec.seat[1] + 0.64, spec.seat[2] + 0.86);
    },
    root, bodyGroup, driverSeat, passengerSeat, wheels, frontSteerPivots, paintMat, headlightBeams, contactShadow, setDoorOpen, doorHandle,
    headlightMat: handle(0), brakeLightMat: handle(1), reverseLightMat: handle(2), blinkerLeftMat: handle(3), blinkerRightMat: handle(4),
    sirenRedMat: police ? handle(5) : undefined, sirenBlueMat: police ? handle(6) : undefined,
    dispose: () => { disposed = true; root.removeFromParent(); paintMat.dispose(); lampMat.dispose(); (contactShadow.material as THREE.Material).dispose(); },
  };

  if (heli) {
    const std = (color: number, metalness: number, roughness: number, emissive = 0, e = 1) => new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: e });
    const red = police ? std(0x991b1b, 0, 0.12, 0xef4444, 0.3) : undefined, blue = police ? std(0x1e3a8a, 0, 0.12, 0x3b82f6, 0.3) : undefined, head = std(0xf8fafc, 0, 0.1, 0xeef6ff, 2.1);
    const h = buildSculptedHelicopter(paintMat, kit.glass, std(0x131720, 0.36, 0.42), std(0xd8dee9, 0.92, 0.15), head, red, blue, police, castShadow);
    bodyGroup.add(h.heliGroup); heliBody.push(...h.heliGroup.children.filter((o) => o !== h.mainRotor)); mainRotor = h.mainRotor; tailRotor = h.tailRotor;
    return { ...rig, mainRotor, tailRotor, headlightMat: head, sirenRedMat: red, sirenBlueMat: blue };
  }

  if (spec.kind !== 'moto') for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(kit.cone, kit.beam); beam.position.set(side * spec.halfW * 0.7, 0.05, spec.halfL); freeze(beam); root.add(beam); headlightBeams.push(beam);
  }
  const baked = () => {
    void loadBaked(fileOf(brand)).then((b) => {
      if (disposed) return;
      const mats: Record<Part, THREE.Material> = { paint: paintMat, glass: kit.glass, solid: kit.solid, lamp: lampMat };
      const mesh = (g: THREE.BufferGeometry, part: Part) => { const m = new THREE.Mesh(g, mats[part]); m.matrixAutoUpdate = false; m.castShadow = castShadow && (part === 'paint' || part === 'solid'); m.receiveShadow = part !== 'glass'; if (part === 'glass') m.renderOrder = 2; return m; };
      const near: THREE.Object3D[] = []; for (const [k, g] of Object.entries(b.body)) { const m = mesh(g, k as Part); bodyGroup.add(m); if (k !== 'paint') near.push(m); else paintMesh = m; }
      for (const w of b.wheels) { const pivot = new THREE.Group(), spin = mesh(w.geo, 'solid'); spin.matrixAutoUpdate = true; pivot.position.set(w.x, w.y, w.z); pivot.add(spin); root.add(pivot); wheels.push(spin); near.push(pivot); if (w.front) frontSteerPivots.push(pivot); }
      if (b.door) { door = new THREE.Group(); door.position.set(b.door.x, 0, b.door.z); for (const [k, g] of Object.entries(b.door.parts)) door.add(mesh(g, k as Part)); door.visible = !b.hole; bodyGroup.add(door); rig.driverDoorPivot = door; if (!b.hole) near.push(...door.children.filter((m) => (m as THREE.Mesh).material !== paintMat)); }
      if (b.hole) { hole = mesh(b.hole, 'solid'); hole.visible = false; bodyGroup.add(hole); }
      if (b.cabin) { const m = mesh(b.cabin, 'solid'); m.name = 'cabin'; m.castShadow = false; bodyGroup.add(m); near.push(m); }
      if (b.decals) { const m = new THREE.Mesh(b.decals, decalMaterial()); m.receiveShadow = true; freeze(m); bodyGroup.add(m); near.push(m); }
      const far = mesh(b.far!, 'solid'); far.visible = false; bodyGroup.add(far); nearParts = near; farPart = far; rig.setDetail(detail, shadows);
    }).catch((e) => console.warn('vehicle failed', brand, e));
  };
  if (brand === 'ferrari' || OWN[brand]) {
    const put = (url: string, near: boolean, turn: number) => instantiateVehicleGlb([url], spec.halfL * 2, colorHex, castShadow, turn).then((a) => {
      if (!a || disposed) return disposed;
      const paint = new Set<THREE.Material>(a.paintMaterials);
      a.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return; const body = !Array.isArray(o.material) && paint.has(o.material); if (body) o.material = paintMat;
        o.castShadow = castShadow && (body || /tire/.test(o.name) || (!near && (o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere!)).radius > 0.4));   // the shell and the tyres make the whole shadow
      });
      bodyGroup.add(a.scene); a.scene.updateMatrixWorld(true);
      if (!near) farPart = a.scene;
      if (near) {
        const holder = new THREE.Group(); root.add(holder);
        for (const spin of a.wheels) { const pivot = spin.parent; if (!pivot) continue; holder.attach(pivot); wheels.push(spin); if (a.frontSteerPivots.includes(pivot as THREE.Group)) frontSteerPivots.push(pivot); }
        nearParts = [a.scene, holder];
      }
      freeze(a.scene);
      rig.setDetail(detail, shadows); return true;
    });
    const full = '/models/vehicles/ferrari.glb', lite = '/models/vehicles/ferrari_lite.glb';
    const usual = () => { if (brand !== 'ferrari') baked(); else if (liteCars) void put(lite, true, Math.PI); else void Promise.all([put(full, true, Math.PI), put(lite, false, Math.PI)]); };
    if (OWN[brand]) void put(OWN[brand], true, 0).then((ok) => { if (!ok) { console.warn('own model could not be read', OWN[brand]); usual(); } }); else usual();
    return rig;
  }
  baked();
  return rig;
}
