/**
 * People: MakeHuman characters baked by tools/characters, driven by mocap clips (idle / walk / run / dance)
 * with procedural layers on top: two-bone IK for arms and legs, aiming, look-at, crouch, ragdoll-ish poses.
 *
 * All clips and characters share the same 22 bone frames, so clip rotations apply directly to every body.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { HumanoidPose, LocomotionState, WeaponId } from './types';

export type VehicleTransitionPhase = 'approach' | 'open_door' | 'enter' | 'close_door' | 'exit_open' | 'exit_step';
export interface VehicleTransitionState { phase: VehicleTransitionPhase; progress: number }
export interface HumanoidMotionContext {
  locomotion: LocomotionState;
  horizSpeed: number; forwardNorm: number; strafeNorm: number; turnRate: number; accelLean: number;
  aiming: boolean; crouching: boolean; recoil: number; verticalVelocity: number;
  rollProgress: number; slideProgress: number; vaultProgress: number; knockdownProgress: number;
  vehicleTransition?: VehicleTransitionState | null;
}
/** What a bystander is busy with while standing or walking. */
export type Activity = 'none' | 'phone' | 'call' | 'talk' | 'sit' | 'cower' | 'handsup' | 'dance' | 'lean' | 'carry';

export const CIVILIANS = ['youssef', 'karim', 'hamid', 'said', 'brahim', 'haj', 'mbarek', 'amine', 'omar', 'fatima', 'khadija', 'salma', 'imane', 'nora', 'meryem'] as const;
export type CastName = (typeof CIVILIANS)[number] | 'hero' | 'police' | 'policewoman' | 'swat';

export interface HumanoidAppearance {
  cast?: CastName;
  isProtagonist?: boolean; isPolice?: boolean; isSwat?: boolean;
  /** clothing tint; random when omitted */
  tint?: number;
  heightScale?: number;
  seed?: number;
}
export interface HumanoidRig {
  root: THREE.Group;
  bodyScaleGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  cast: CastName;
  activity: Activity;
  setMotionContext: (ctx: HumanoidMotionContext) => void;
  applyPose: (pose: HumanoidPose, dt: number) => void;
  setSeatedPose: (steerAngle?: number, driver?: boolean) => void;
  setWeapon: (weapon: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  triggerHitFlinch: (pitchKick?: number, yawKick?: number) => void;
  updateMuzzleFlash: (dt: number) => void;
  dispose: () => void;
}

const BASE = '/models/people/';
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 0, 10, 11, 12, 3, 14, 15, 16, 0, 18, 19, 20];
const B = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<string, number>;
const N = 22;
const WALK_STRIDE = 1.42, RUN_STRIDE = 3.25;                       // metres per cycle in the mocap

interface Clip { fps: number; frames: number; q: Int16Array; h: Float32Array; dur: number }
export interface ClipSet { idle: Clip; walk: Clip; run: Clip; dance: Clip }
export function parseClips(buf: ArrayBuffer): ClipSet {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n; const out: Record<string, Clip> = {};
  for (const c of head.clips as { name: string; fps: number; frames: number }[]) {
    const q = new Int16Array(buf.slice(o, o + c.frames * N * 8)); o += c.frames * N * 8;
    const h = new Float32Array(buf.slice(o, o + c.frames * 12)); o += c.frames * 12;
    out[c.name.toLowerCase()] = { fps: c.fps, frames: c.frames, q, h, dur: (c.frames - 1) / c.fps };
  }
  return out as unknown as ClipSet;
}
let clipsPromise: Promise<ClipSet> | null = null;
const loadClips = () => (clipsPromise ??= fetch(BASE + 'clips.bin').then((r) => { if (!r.ok) throw new Error('clips.bin'); return r.arrayBuffer(); }).then(parseClips));
const models = new Map<string, Promise<THREE.Object3D>>();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
function loadCast(name: string): Promise<THREE.Object3D> {
  let p = models.get(name);
  if (!p) { p = loader.loadAsync(`${BASE}${name}.glb`).then((g) => g.scene); p.catch(() => models.delete(name)); models.set(name, p); }
  return p;
}
export const preloadPeople = (names: readonly string[]) => Promise.allSettled([loadClips(), ...names.map(loadCast)]);

// ---------------------------------------------------------------- math scratch
const Q = Array.from({ length: 8 }, () => new THREE.Quaternion()), V = Array.from({ length: 12 }, () => new THREE.Vector3());
const EU = new THREE.Euler(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

function sample(c: Clip, phase: number, out: THREE.Quaternion[], hip: THREE.Vector3) {
  const f = (phase - Math.floor(phase)) * (c.frames - 1), i = Math.floor(f), j = Math.min(c.frames - 1, i + 1), t = f - i;
  for (let b = 0; b < N; b++) {
    const a = (i * N + b) * 4, d = (j * N + b) * 4, q = c.q;
    out[b].set((q[a] + (q[d] - q[a]) * t) / 32767, (q[a + 1] + (q[d + 1] - q[a + 1]) * t) / 32767, (q[a + 2] + (q[d + 2] - q[a + 2]) * t) / 32767, (q[a + 3] + (q[d + 3] - q[a + 3]) * t) / 32767).normalize();
  }
  hip.set(c.h[i * 3] + (c.h[j * 3] - c.h[i * 3]) * t, c.h[i * 3 + 1] + (c.h[j * 3 + 1] - c.h[i * 3 + 1]) * t, c.h[i * 3 + 2] + (c.h[j * 3 + 2] - c.h[i * 3 + 2]) * t);
}

/** Forward kinematics + IK on plain arrays, in character space (metres, +Z forward). */
class Pose {
  local = Array.from({ length: N }, () => new THREE.Quaternion());
  world = Array.from({ length: N }, () => new THREE.Quaternion());
  pos = Array.from({ length: N }, () => new THREE.Vector3());
  hip = new THREE.Vector3();
  constructor(readonly offsets: THREE.Vector3[]) {}
  fk(from = 0) {
    for (let b = from; b < N; b++) {
      const p = PARENT[b];
      if (p < 0) { this.world[b].copy(this.local[b]); this.pos[b].copy(this.hip); continue; }
      this.world[b].copy(this.world[p]).multiply(this.local[b]);
      this.pos[b].copy(this.offsets[b]).applyQuaternion(this.world[p]).add(this.pos[p]);
    }
  }
  /** rotate a bone (and everything below it) about a character-space axis */
  turn(b: number, axis: THREE.Vector3, angle: number, k = 1) {
    if (Math.abs(angle * k) < 1e-4) return;
    this.setWorld(b, Q[0].setFromAxisAngle(axis, angle * k).multiply(this.world[b]));
  }
  setWorld(b: number, q: THREE.Quaternion, k = 1) {
    const p = PARENT[b], l = Q[1].copy(p < 0 ? Q[2].identity() : this.world[p]).invert().multiply(q);
    if (k >= 1) this.local[b].copy(l); else this.local[b].slerp(l, k);
    this.fk(b);
  }
  /** two-bone IK: a = upper, a+1 = lower, a+2 = end */
  reach(a: number, target: THREE.Vector3, pole: THREE.Vector3, k = 1) {
    if (k <= 0.001) return;
    const A = V[0].copy(this.pos[a]), M = this.pos[a + 1], E = this.pos[a + 2], l1 = this.offsets[a + 1].length(), l2 = this.offsets[a + 2].length();
    const d = V[1].copy(target).sub(A); let L = d.length(); if (L < 1e-4) return;
    d.divideScalar(L); L = clamp(L, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
    const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), h = l1 * Math.sqrt(1 - c * c);
    const up = V[2].copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const mid = V[3].copy(A).addScaledVector(d, l1 * c).addScaledVector(up, h), end = V[4].copy(A).addScaledVector(d, L);
    const from1 = V[5].copy(M).sub(A).normalize(), to1 = V[6].copy(mid).sub(A).normalize();
    const w1 = Q[3].setFromUnitVectors(from1, to1).multiply(this.world[a]);
    const e = V[7].copy(E).sub(M).normalize().applyQuaternion(Q[4].setFromUnitVectors(from1, to1));
    const w2 = Q[5].setFromUnitVectors(e, V[8].copy(end).sub(mid).normalize()).multiply(Q[4]).multiply(this.world[a + 1]);
    const keep = Q[6].copy(w2);
    this.setWorld(a, w1, k); this.setWorld(a + 1, keep, k);
  }
}

// ---------------------------------------------------------------- weapons
let weaponMats: { metal: THREE.Material; dark: THREE.Material; wood: THREE.Material; flash: THREE.MeshBasicMaterial } | null = null;
function weaponMeshes() {
  weaponMats ??= {
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.85, roughness: 0.34, name: 'gun_metal' }),
    dark: new THREE.MeshStandardMaterial({ color: 0x121316, metalness: 0.2, roughness: 0.7, name: 'gun_polymer' }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.6, name: 'gun_wood' }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  };
  const m = weaponMats, box = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); q.position.set(x, y, z); q.rotation.x = rx; q.castShadow = true; g.add(q); };
  const tube = (g: THREE.Group, r: number, l: number, y: number, z: number, mat: THREE.Material) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10), mat); q.rotation.x = Math.PI / 2; q.position.set(0, y, z); q.castShadow = true; g.add(q); };
  // origin = grip, +Z = muzzle, +Y = up
  const pistol = new THREE.Group(); box(pistol, 0.026, 0.034, 0.185, 0, 0.055, 0.052, m.metal); box(pistol, 0.024, 0.022, 0.15, 0, 0.03, 0.05, m.dark); box(pistol, 0.026, 0.1, 0.042, 0, -0.018, -0.008, m.dark, 0.24); tube(pistol, 0.007, 0.02, 0.058, 0.15, m.dark); box(pistol, 0.006, 0.01, 0.01, 0, 0.076, 0.135, m.dark);
  const carbine = new THREE.Group(); box(carbine, 0.042, 0.065, 0.24, 0, 0.055, 0.08, m.metal); box(carbine, 0.03, 0.1, 0.04, 0, -0.015, -0.01, m.dark, 0.3); box(carbine, 0.026, 0.16, 0.055, 0, -0.04, 0.14, m.dark, -0.16); box(carbine, 0.044, 0.052, 0.22, 0, 0.058, 0.3, m.dark); tube(carbine, 0.011, 0.22, 0.062, 0.5, m.metal); tube(carbine, 0.016, 0.05, 0.062, 0.6, m.dark); box(carbine, 0.034, 0.07, 0.2, 0, 0.042, -0.17, m.dark); box(carbine, 0.036, 0.11, 0.03, 0, 0.03, -0.27, m.dark); box(carbine, 0.03, 0.035, 0.09, 0, 0.108, 0.07, m.dark);
  const shotgun = new THREE.Group(); box(shotgun, 0.04, 0.06, 0.2, 0, 0.055, 0.07, m.metal); box(shotgun, 0.034, 0.09, 0.05, 0, 0.005, -0.04, m.wood, 0.7); box(shotgun, 0.036, 0.085, 0.24, 0, 0.012, -0.2, m.wood, 0.12); tube(shotgun, 0.013, 0.5, 0.07, 0.4, m.metal); tube(shotgun, 0.013, 0.4, 0.04, 0.35, m.metal); tube(shotgun, 0.024, 0.16, 0.042, 0.33, m.wood);
  const fg = new THREE.PlaneGeometry(0.3, 0.3), flash = new THREE.Group();
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(fg, m.flash); f.rotation.z = (i * Math.PI) / 3; if (i) f.rotation.y = Math.PI / 2; flash.add(f); }
  flash.visible = false;
  return { pistol, carbine, shotgun, flash };
}

// ---------------------------------------------------------------- instancing
const TINTS = [0xffffff, 0xd9e2ec, 0x8fa7c4, 0x4d6a8a, 0x2f3b4d, 0x6b7a5a, 0xb08d6a, 0x9c4a3c, 0x7a2f3c, 0xd8b45c, 0x4f7f7a, 0xc9a7b4, 0x5a4a66, 0xe7dcc8, 0x3e4a3a];
const TINTS_F = [0xffffff, 0xe8c9cf, 0xb98fa0, 0x8c5a72, 0x7d92b5, 0x4a5f7e, 0xa9b89a, 0xd9b98c, 0xb5654f, 0x3a3f52, 0x7a6a9a, 0xe9dfc9, 0x2f5f5a];
const TINTS_ROBE = [0xffffff, 0xf1e8d6, 0xd9c7a6, 0xb9b2a6, 0xc9a98a, 0xa9b0b8, 0xd8c3cc, 0xb7c3b0, 0xa88f78];
const ROBED = new Set<string>(['haj', 'mbarek', 'fatima', 'khadija']);
const SCARVES = [0xffffff, 0x20232b, 0x31405c, 0x7a2f3c, 0xc9b28f, 0x6f8f86, 0xe3bcc4, 0x55433a, 0x8d9bb8];
const FEMALE = new Set<string>(['fatima', 'khadija', 'salma', 'imane', 'nora', 'meryem', 'policewoman']);
let castCursor = 0;

function tintedMaterial(src: THREE.MeshStandardMaterial, tint: THREE.Color, scarf: THREE.Color): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, normalScale: src.normalScale, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.86, metalness: 0, name: 'person' });
  if (m.map) m.map.anisotropy = 8;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = { value: tint }; s.uniforms.uScarf = { value: scarf };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color; varying vec2 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = color.rg;');
    // atlas regions: head top-left, cloth top-right, hair bottom-left, then limbs / shoes / eyes
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint, uScarf; varying vec2 vTint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 at = vMapUv; bool eye = at.x > 0.5 && at.x < 0.625 && at.y > 0.75 && at.y < 0.875, hair = at.x < 0.5 && at.y > 0.5, shoe = at.x > 0.75 && at.y > 0.5 && at.y < 0.75;
        bool skin = (at.x < 0.5 && at.y < 0.5) || (at.x > 0.5 && at.x < 0.75 && at.y > 0.5 && at.y < 0.75);
        diffuseColor.rgb *= mix(vec3(1.0), uTint, vTint.r) * mix(vec3(1.0), uScarf, vTint.g);
        float near = smoothstep(7.0, 1.5, length(vViewPosition));
        if (!skin && !eye && !hair && !shoe) { vec2 w = at * 1500.0; diffuseColor.rgb *= 1.0 + near * 0.10 * (sin(w.x * 3.1416 + w.y * 1.5) * sin(w.y * 3.1416)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = eye ? 0.08 : skin ? 0.50 + 0.12 * (1.0 - diffuseColor.r) : hair ? 0.72 : shoe ? 0.45 : roughness;')
      // light bleeding through skin at the edge of shadow, fuzz on cloth
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float fres = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
        if (skin) { float lum = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.01); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.30, 0.07, 0.03) * lum * (1.0 - smoothstep(0.0, 0.9, lum)) * 1.2; reflectedLight.indirectDiffuse *= vec3(1.10, 1.0, 0.95); }
        else if (!eye) reflectedLight.indirectDiffuse *= 1.0 + fres * 0.5;`);
  };
  m.customProgramCacheKey = () => 'person_v2';
  return m;
}

export function createHumanoidRig(look: HumanoidAppearance, contactShadowMap: THREE.Texture | null, castShadow = true): HumanoidRig {
  const seed = look.seed ?? ++castCursor;
  const rnd = (k: number) => { const v = Math.sin(seed * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const cast: CastName = look.cast ?? (look.isProtagonist ? 'hero' : look.isSwat ? 'swat' : look.isPolice ? (rnd(1) < 0.3 ? 'policewoman' : 'police') : CIVILIANS[seed % CIVILIANS.length]);
  const pal = ROBED.has(cast) ? TINTS_ROBE : FEMALE.has(cast) ? TINTS_F : TINTS;
  const tint = new THREE.Color(look.tint ?? pal[Math.floor(rnd(2) * pal.length)]);
  const root = new THREE.Group(), bodyScaleGroup = new THREE.Group();
  root.add(bodyScaleGroup);
  const size = look.heightScale ?? (look.isProtagonist || look.isPolice || look.isSwat ? 1 : 0.96 + rnd(3) * 0.08);
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshBasicMaterial({ map: contactShadowMap, transparent: true, opacity: 0.5, depthWrite: false, color: contactShadowMap ? 0xffffff : 0x000000 }));
  contactShadow.rotation.x = -Math.PI / 2; contactShadow.position.y = 0.025; root.add(contactShadow);

  const guns = weaponMeshes(), gun = new THREE.Group(); gun.add(guns.pistol, guns.carbine, guns.shotgun, guns.flash);
  let weapon: WeaponId = 'unarmed', flashT = 0;
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.075, 0.008), new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.3, emissive: 0x6f9fd0, emissiveIntensity: 0.25 }));
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.12), new THREE.MeshStandardMaterial({ color: pal[Math.floor(rnd(9) * pal.length)], roughness: 0.9 }));
  phone.visible = bag.visible = false;

  let bones: THREE.Object3D[] | null = null, clips: ClipSet | null = null, material: THREE.MeshStandardMaterial | null = null, pose: Pose | null = null, tmp: THREE.Quaternion[] = [], tmpHip = new THREE.Vector3(), restHip = 1, stand: THREE.Quaternion[] = [], standLocal: THREE.Quaternion[] = [], footY = 0.09, bind: { q: THREE.Quaternion; d: THREE.Vector3 }[] = [], handLen = 0.09;
  let disposed = false, ctx: HumanoidMotionContext | null = null, time = rnd(4) * 20, phase = rnd(5), seated = false, steer = 0, driver = true;
  const w = { walk: 0, run: 0, aim: 0, crouch: 0, air: 0, special: 0, act: 0, hipYaw: 0, lean: 0, look: 0, lookP: 0, melee: 0 };
  let flinchP = 0, flinchY = 0, lastAct: Activity = 'none';
  const idleRate = 0.9 + rnd(6) * 0.25, swagger = (rnd(7) - 0.5) * 0.10, stoop = cast === 'haj' ? 0.16 : (rnd(8) - 0.4) * 0.05;

  Promise.all([loadCast(cast).catch(() => loadCast('youssef')), loadClips()]).then(([src, cl]) => {
    if (disposed) return;
    const body = cloneSkinned(src);
    body.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      material = tintedMaterial(m.material as THREE.MeshStandardMaterial, tint, new THREE.Color(SCARVES[Math.floor(rnd(13) * SCARVES.length)]));
      m.material = material; m.castShadow = castShadow; m.receiveShadow = true; m.frustumCulled = false;
    });
    bones = BONES.map((b) => body.getObjectByName(b)!);
    const offs = bones.map((b) => b.position.clone()); restHip = offs[0].y; clips = cl;
    pose = new Pose(offs); tmp = Array.from({ length: N }, () => new THREE.Quaternion());
    body.updateMatrixWorld(true);
    for (const s of ['Left', 'Right']) for (const [b, c] of [['Arm', 'ForeArm'], ['ForeArm', 'Hand']]) {
      const i = B[s + b], inv = Q[0].copy(body.getWorldQuaternion(Q[1])).invert();
      bind[i] = { q: inv.clone().multiply(bones[i].getWorldQuaternion(new THREE.Quaternion())), d: bones[B[s + c]].getWorldPosition(new THREE.Vector3()).sub(bones[i].getWorldPosition(V[0])).applyQuaternion(inv).normalize() };
    }
    // neutral standing frame (idle mocap with straight legs) used by the acrobatic poses
    sample(cl.idle, 0, pose.local, pose.hip); pose.hip.multiplyScalar(restHip); pose.fk();
    pose.turn(B.Neck, AX, -0.16); pose.turn(B.Head, AX, -0.20);
    for (const s of ['Left', 'Right']) {
      const sx = s === 'Left' ? 1 : -1;
      pose.reach(B[s + 'UpLeg'], V[9].copy(pose.pos[B[s + 'UpLeg']]).add(V[10].set(sx * 0.02, -5, 0)), AZ);
      hang(s, sx * 0.13, 0.02, 0.10, 1);
    }
    stand = pose.world.map((q) => q.clone()); standLocal = pose.local.map((q) => q.clone()); body.updateMatrixWorld(true); footY = body.worldToLocal(bones[B.LeftFoot].getWorldPosition(new THREE.Vector3())).y;
    handLen = 0.085; guns.pistol.scale.setScalar(1.2);
    const hand = bones[B.RightHand]; hand.add(gun, phone); bones[B.LeftHand].add(bag);
    gun.position.set(0.0, handLen, 0.028); gun.rotation.set(0, 0, 0);
    phone.position.set(0, 0.09, 0.03); bag.position.set(0, 0.26, 0);
    body.scale.setScalar(size);
    bodyScaleGroup.add(body);
    if (seated) seat(); else update(0.016, null);
  }).catch((e) => console.warn('character failed', cast, e));

  /** Arm hanging from the shoulder: `out` sideways, `fwd` swing, `bend` elbow. Twist comes from the T-pose, so palms face the thighs. */
  function hang(s: string, out: number, fwd: number, bend: number, k: number) {
    if (!pose) return;
    const a = B[s + 'Arm'], f = B[s + 'ForeArm'];
    const up = V[9].set(Math.sin(out), -Math.cos(out) * Math.cos(fwd), Math.sin(fwd)).normalize(), lo = V[10].set(Math.sin(out) * 0.5, -Math.cos(fwd + bend), Math.sin(fwd + bend)).normalize();
    pose.setWorld(a, Q[7].setFromUnitVectors(bind[a].d, up).multiply(bind[a].q), k);
    pose.setWorld(f, Q[7].setFromUnitVectors(bind[f].d, lo).multiply(bind[f].q), k);
  }
  const write = () => { if (!bones || !pose) return; for (let i = 0; i < N; i++) bones[i].quaternion.copy(pose.local[i]); bones[0].position.copy(pose.hip); };
  const approach = (k: keyof typeof w, target: number, rate: number, dt: number) => { w[k] += (target - w[k]) * (1 - Math.exp(-rate * dt)); };

  /** Points the gun hand: +Z of the weapon along `dir`, regardless of the hand's own frame. */
  const orientGun = (dir: THREE.Vector3) => {
    if (!pose) return;
    const x = V[9].crossVectors(AY, dir).normalize(), y = V[10].crossVectors(dir, x), m = new THREE.Matrix4().makeBasis(x, y, dir);
    gun.quaternion.copy(pose.world[B.RightHand]).invert().multiply(Q[7].setFromRotationMatrix(m));
  };

  function seat() {
    if (!pose || !clips) return;
    const p = pose, k = 1 / size; time += 0.016;
    for (let b = 0; b < N; b++) { const par = PARENT[b]; p.local[b].copy(stand[b]); if (par >= 0) p.local[b].premultiply(Q[0].copy(stand[par]).invert()); }
    p.hip.set(0, 0.13 * k, 0); p.fk();
    p.turn(B.Hips, AX, -0.24); p.turn(B.Spine1, AX, 0.10); p.turn(B.Neck, AX, 0.12); p.turn(B.Head, AY, driver ? -steer * 0.4 : Math.sin(time * 0.3 + seed) * 0.35);
    for (const s of ['Left', 'Right']) {
      const sx = s === 'Left' ? 1 : -1, h = p.pos[B[s + 'UpLeg']];
      p.reach(B[s + 'UpLeg'], V[9].set(h.x + sx * 0.05, h.y - 0.24, h.z + 0.66), V[10].set(sx * 0.25, 1, 0.35));
      p.setWorld(B[s + 'Foot'], Q[7].setFromAxisAngle(AX, -0.35).multiply(stand[B[s + 'Foot']]));
      if (driver) {
        const a = steer * 1.6 + (s === 'Left' ? 0 : Math.PI) + 0.25 * sx;
        p.reach(B[s + 'Arm'], V[9].set(Math.cos(a) * 0.17, h.y + 0.34 + Math.sin(a) * 0.15, h.z + 0.42 - Math.sin(a) * 0.05), V[10].set(sx * 0.6, -1, -0.2));
      } else p.reach(B[s + 'Arm'], V[9].set(sx * 0.13, h.y + 0.10, h.z + 0.32), V[10].set(sx * 0.7, -1, -0.4));
    }
    write();
  }

  function special(p: HumanoidPose) {
    if (!pose) return;
    const G = tmp, eul = (b: number, x: number, y: number, z: number) => { const par = PARENT[b]; G[b].copy(par < 0 ? Q[2].identity() : G[par]).multiply(Q[0].setFromEuler(EU.set(x, y, z))); };
    for (let b = 0; b < N; b++) {
      switch (BONES[b]) {
        case 'Hips': eul(b, p.pelvisPitch, p.pelvisYaw, p.pelvisRoll); break;
        case 'Spine': case 'Spine1': case 'Spine2': eul(b, p.spinePitch / 3, p.spineYaw / 3, (p.spineRoll ?? 0) / 3); break;
        case 'Head': eul(b, p.headPitch, p.headYaw, 0); break;
        case 'LeftUpLeg': eul(b, p.leftHipX, 0, p.leftHipZ); break; case 'RightUpLeg': eul(b, p.rightHipX, 0, p.rightHipZ); break;
        case 'LeftLeg': eul(b, p.leftKneeX, 0, 0); break; case 'RightLeg': eul(b, p.rightKneeX, 0, 0); break;
        case 'LeftFoot': eul(b, p.leftAnkleX, 0, 0); break; case 'RightFoot': eul(b, p.rightAnkleX, 0, 0); break;
        case 'LeftArm': eul(b, p.leftShoulderX, 0, p.leftShoulderZ); break; case 'RightArm': eul(b, p.rightShoulderX, 0, p.rightShoulderZ); break;
        case 'LeftForeArm': eul(b, p.leftElbowX, 0, 0); break; case 'RightForeArm': eul(b, p.rightElbowX, 0, 0); break;
        default: eul(b, 0, 0, 0);
      }
    }
    const k = w.special;
    for (let b = 0; b < N; b++) {
      const par = PARENT[b], q = Q[3].copy(G[b]).multiply(stand[b]);
      if (par >= 0) q.premultiply(Q[4].copy(G[par]).multiply(stand[par]).invert());
      pose.local[b].slerp(q, k);
    }
    pose.hip.lerp(V[9].set(p.pelvisX ?? 0, restHip * (p.pelvisY / 0.96), 0), k);
  }

  function update(dt: number, hp: HumanoidPose | null) {
    if (!pose || !clips) return;
    const c = ctx, v = c?.horizSpeed ?? 0, loc = c?.locomotion ?? 'idle', act = rigApi.activity; time += dt;
    const trans = c?.vehicleTransition ?? null;
    const sp = ['slide', 'vault', 'roll', 'swim', 'knockdown'].includes(loc) || (c?.knockdownProgress ?? 0) > 0.02 || !!(trans && trans.phase !== 'approach');
    const air = loc === 'jump' || loc === 'fall';
    approach('special', sp ? 1 : 0, 14, dt); approach('air', air ? 1 : 0, 12, dt); approach('crouch', c?.crouching ? 1 : 0, 10, dt);
    approach('aim', c?.aiming && weapon !== 'unarmed' ? 1 : 0, 16, dt);
    const move = clamp(v / 0.9, 0, 1), run = smooth((v - 2.4) / 2.6);
    approach('walk', move * (1 - run), 10, dt); approach('run', move * run, 9, dt);
    const back = (c?.forwardNorm ?? 1) < -0.12 ? -1 : 1, stride = (WALK_STRIDE * (1 - run) + RUN_STRIDE * run) * size * (0.72 + 0.28 * clamp(v / 1.4, 0, 1)) * (1 + 0.35 * clamp((v - 6) / 5, 0, 1));
    phase += (back * v * dt) / stride;
    // ---- mocap blend
    const wi = clamp(1 - w.walk - w.run, 0, 1), dancing = act === 'dance' && w.act > 0.02;
    if (dancing) sample(clips.dance, time / clips.dance.dur, pose.local, pose.hip); else sample(clips.idle, (time * idleRate) / clips.idle.dur, pose.local, pose.hip);
    let acc = Math.max(wi, 1e-3);
    for (const [clip, k] of [[clips.walk, w.walk], [clips.run, w.run]] as [Clip, number][]) {
      if (k < 0.004) continue;
      sample(clip, phase, tmp, tmpHip); acc += k; const f = k / acc;
      for (let b = 0; b < N; b++) pose.local[b].slerp(tmp[b], f);
      pose.hip.lerp(tmpHip, f);
    }
    pose.hip.x *= 0.6; pose.hip.z *= 0.35; pose.hip.multiplyScalar(restHip);
    // the idle mocap is a combat stance: ordinary people (and an unarmed hero) stand relaxed instead
    const relax = dancing ? 0 : wi * (1 - w.aim * 0.5) * (1 - w.crouch) * 0.86;
    if (relax > 0.01) {
      for (let b = 0; b < N; b++) pose.local[b].slerp(standLocal[b], relax);
      const sway = Math.sin(time * 0.55 + seed), breath = Math.sin(time * 1.9 + seed);
      pose.hip.lerp(V[9].set(sway * 0.022, restHip * 0.985 - Math.abs(sway) * 0.006, 0), relax); pose.fk();
      pose.turn(B.Hips, AZ, -sway * 0.035, relax); pose.turn(B.Hips, AY, sway * 0.06, relax); pose.turn(B.Spine1, AZ, sway * 0.045, relax); pose.turn(B.Spine2, AX, -0.02 + breath * 0.012, relax);
      if (act === 'none') { const g = Math.sin(time * 0.23 + seed * 2.1); pose.turn(B.Head, AY, g * Math.abs(g) * 0.5, relax); }
      for (const s of ['Left', 'Right']) { const sx = s === 'Left' ? 1 : -1; pose.reach(B[s + 'UpLeg'], V[9].set(sx * (0.105 + rnd(11) * 0.05), footY, (rnd(12) - 0.5) * 0.16 * sx), V[10].set(sx * 0.18, 0, 1), relax); pose.setWorld(B[s + 'Foot'], Q[7].setFromAxisAngle(AY, sx * 0.16).multiply(stand[B[s + 'Foot']]), relax); }
    }
    if (sp || w.special > 0.02) { if (hp) special(hp); }
    pose.fk();
    const calm = 1 - w.special;
    // ---- feet stay planted while the hips drop
    if (w.crouch * calm > 0.02 || (hp && hp.pelvisY < 0.9 && !sp)) {
      const drop = Math.max(w.crouch * 0.36, (c && !sp && hp ? clamp((0.96 - hp.pelvisY) * 0.6, 0, 0.3) : 0)) * calm * restHip;
      const L = pose.pos[B.LeftFoot].clone(), R = pose.pos[B.RightFoot].clone(), qL = pose.world[B.LeftFoot].clone(), qR = pose.world[B.RightFoot].clone();
      pose.hip.y -= drop; pose.hip.z -= drop * 0.25; pose.fk(); pose.turn(B.Spine, AX, drop * 1.1); pose.turn(B.Neck, AX, -drop * 0.8);
      pose.reach(B.LeftUpLeg, L, V[11].set(0.25, 0, 1)); pose.setWorld(B.LeftFoot, qL); pose.reach(B.RightUpLeg, R, V[11].set(-0.25, 0, 1)); pose.setWorld(B.RightFoot, qR);
    }
    // ---- strafing: legs follow the motion, chest keeps facing forward
    const sideways = Math.abs(c?.strafeNorm ?? 0) > 0.1 && v > 0.4 ? clamp(Math.atan2(c!.strafeNorm, Math.abs(c!.forwardNorm) + 0.05) * back, -1.2, 1.2) : 0;
    approach('hipYaw', sideways * calm, 9, dt); approach('lean', clamp((c?.turnRate ?? 0) * v * 0.012, -0.22, 0.22), 6, dt);
    pose.turn(B.Hips, AY, w.hipYaw * 0.8); pose.turn(B.Hips, AZ, -w.lean + swagger * w.walk * Math.sin(phase * Math.PI * 2)); pose.turn(B.Spine1, AY, -w.hipYaw * 0.8);
    pose.turn(B.Spine, AX, (stoop + clamp(c?.accelLean ?? 0, -1, 1) * 0.09 + w.run * 0.05) * calm);
    // ---- airborne
    if (w.air > 0.02) {
      const up = clamp((c?.verticalVelocity ?? 0) / 6, -1, 1);
      for (const s of ['Left', 'Right']) {
        const sx = s === 'Left' ? 1 : -1, h = pose.pos[B[s + 'UpLeg']];
        pose.reach(B[s + 'UpLeg'], V[9].set(h.x + sx * 0.05, h.y - restHip * (0.70 - 0.10 * up * sx), h.z + (sx > 0 ? 0.26 : -0.20)), V[11].set(0, 0, 1), w.air);
        const a = pose.pos[B[s + 'Arm']]; pose.reach(B[s + 'Arm'], V[9].set(a.x + sx * 0.36, a.y - 0.08 + 0.12 * up, a.z + 0.10 * sx), V[11].set(0, -1, -0.5), w.air * 0.85);
      }
    }
    // ---- ordinary walk: arms hang close to the body and swing, instead of the soldier's rifle gait
    if (w.walk > 0.05 && calm > 0.5 && w.aim < 0.3) {
      const k = w.walk * (1 - w.crouch) * (1 - w.aim) * 0.8, sw = Math.sin(phase * Math.PI * 2 + 0.35);
      for (const s of ['Left', 'Right']) { const sx = s === 'Left' ? 1 : -1, g = sw * sx * (0.26 + 0.09 * v); hang(s, sx * 0.13, g, 0.16 + 0.16 * v + Math.max(0, g) * 0.6, k); }
    }
    // ---- head
    approach('look', clamp(hp?.headYaw ?? 0, -0.9, 0.9), 7, dt); approach('lookP', clamp(hp?.headPitch ?? 0, -0.5, 0.5), 7, dt);
    if (!sp) { pose.turn(B.Neck, AY, w.look * 0.4); pose.turn(B.Head, AY, w.look * 0.55); pose.turn(B.Head, AX, w.lookP * 0.6 - 0.14 * w.walk); }
    // ---- activities
    if (act !== lastAct) { if (act !== 'none') w.act *= 0.3; lastAct = act; }
    approach('act', act === 'none' || w.aim > 0.4 || w.special > 0.3 ? 0 : 1, 6, dt);
    const a = w.act; phone.visible = (act === 'phone' || act === 'call') && a > 0.3; bag.visible = act === 'carry';
    if (a > 0.02 && calm > 0.5) {
      const ch = pose.pos[B.Spine2], RA = pose.pos[B.RightArm], LA = pose.pos[B.LeftArm], hd = pose.pos[B.Head];
      if (act === 'phone') { pose.turn(B.Neck, AX, 0.28, a); pose.turn(B.Head, AX, 0.22, a); pose.reach(B.RightArm, V[9].set(RA.x * 0.35, ch.y + 0.03, ch.z + 0.34), V[11].set(-0.7, -1, -0.1), a); }
      else if (act === 'call') { pose.reach(B.RightArm, V[9].set(hd.x - 0.13, hd.y + 0.02, hd.z + 0.06), V[11].set(-1, -0.7, 0.3), a); pose.turn(B.Head, AZ, 0.10, a); }
      else if (act === 'talk') {
        const g = Math.sin(time * 2.1 + seed) * 0.5 + Math.sin(time * 3.7 + seed * 2) * 0.5, g2 = Math.sin(time * 1.7 + seed * 3);
        pose.reach(B.RightArm, V[9].set(RA.x - 0.06 + g2 * 0.05, ch.y - 0.04 + g * 0.09, ch.z + 0.32 + g2 * 0.04), V[11].set(-0.8, -1, -0.2), a * smooth(0.55 + 0.6 * Math.sin(time * 0.6 + seed)));
        pose.reach(B.LeftArm, V[9].set(LA.x + 0.05 - g * 0.04, ch.y - 0.08 - g2 * 0.09, ch.z + 0.30), V[11].set(0.8, -1, -0.2), a * smooth(0.4 + 0.7 * Math.sin(time * 0.47 + seed * 1.3)));
        pose.turn(B.Head, AX, g * 0.06, a); pose.turn(B.Head, AY, g2 * 0.10, a);
      } else if (act === 'handsup') { for (const sx of [1, -1]) { const s = pose.pos[sx > 0 ? B.LeftArm : B.RightArm]; pose.reach(sx > 0 ? B.LeftArm : B.RightArm, V[9].set(s.x + sx * 0.14, hd.y + 0.16 + Math.sin(time * 9 + sx) * 0.008, s.z + 0.06), V[11].set(sx, -0.6, -0.3), a); } }
      else if (act === 'cower') {
        const L = pose.pos[B.LeftFoot].clone(), R = pose.pos[B.RightFoot].clone(); pose.hip.y -= 0.42 * a * restHip; pose.fk(); pose.turn(B.Spine, AX, 0.75, a); pose.turn(B.Neck, AX, 0.35, a);
        pose.reach(B.LeftUpLeg, L, V[11].set(0.2, 0, 1)); pose.reach(B.RightUpLeg, R, V[11].set(-0.2, 0, 1));
        for (const sx of [1, -1]) pose.reach(sx > 0 ? B.LeftArm : B.RightArm, V[9].copy(pose.pos[B.Head]).add(V[10].set(sx * 0.12, 0.14 + Math.sin(time * 17) * 0.006, 0.02)), V[11].set(sx, 0, 0.7), a);
      } else if (act === 'sit') {
        pose.hip.y += (0.50 - pose.hip.y) * a; pose.hip.z -= 0.10 * a; pose.fk(); pose.turn(B.Hips, AX, -0.10, a);
        for (const sx of [1, -1]) { const s = sx > 0 ? 'Left' : 'Right', h = pose.pos[B[s + 'UpLeg']]; pose.reach(B[s + 'UpLeg'], V[9].set(h.x + sx * 0.05, 0.09, h.z + 0.44), V[11].set(sx * 0.12, 0.6, 1), a); pose.setWorld(B[s + 'Foot'], Q[7].copy(stand[B[s + 'Foot']]), a); pose.reach(B[s + 'Arm'], V[9].set(h.x + sx * 0.04, h.y + 0.12, h.z + 0.34), V[11].set(sx, -0.6, -0.5), a); }
      } else if (act === 'lean') { pose.turn(B.Hips, AX, -0.13, a); pose.reach(B.RightArm, V[9].set(0.12, ch.y - 0.02, ch.z + 0.2), V[11].set(-1, -0.6, 0.1), a); pose.reach(B.LeftArm, V[9].set(-0.10, ch.y + 0.03, ch.z + 0.23), V[11].set(1, -0.6, 0.1), a); }
      else if (act === 'carry') pose.reach(B.LeftArm, V[9].set(LA.x + 0.10, LA.y - 0.52, LA.z + 0.02), V[11].set(0, 0, -1), a);
    }
    // ---- melee
    const mp = loc === 'melee' && hp ? 1 : 0; approach('melee', mp, 26, dt);
    if (w.melee > 0.03 && hp) {
      const ch = pose.pos[B.Spine2], strikeR = clamp(-hp.rightShoulderX / 1.6, 0, 1) * (1 - clamp(-hp.rightElbowX / 2.2, 0, 1)), strikeL = clamp(-hp.leftShoulderX / 1.6, 0, 1) * (1 - clamp(-hp.leftElbowX / 2.2, 0, 1));
      pose.turn(B.Spine1, AY, (strikeR - strikeL) * 0.6, w.melee);
      pose.reach(B.RightArm, V[9].set(-0.14 + strikeR * 0.12, ch.y + 0.12 + strikeR * 0.06, ch.z + 0.26 + strikeR * 0.42), V[11].set(-0.6, -1, 0), w.melee); pose.reach(B.LeftArm, V[9].set(0.14 - strikeL * 0.12, ch.y + 0.14 + strikeL * 0.04, ch.z + 0.28 + strikeL * 0.40), V[11].set(0.6, -1, 0), w.melee);
      if (hp.rightHipX < -0.9) { const h = pose.pos[B.RightUpLeg]; pose.reach(B.RightUpLeg, V[9].set(h.x, h.y - 0.05, h.z + 0.85), V[11].set(0, 1, 0.3), w.melee); }
    }
    // ---- weapon
    const armed = weapon !== 'unarmed' && w.special < 0.6, long = weapon === 'carbine' || weapon === 'shotgun'; gun.visible = armed && !seated;
    if (armed) {
      const k = w.aim, pitch = hp ? clamp(hp.headPitch * 1.2, -0.7, 0.7) : 0, rec = c?.recoil ?? 0, dir = V[8].set(0, Math.sin(-pitch) + rec * 0.05, Math.cos(pitch)).normalize().clone();
      if (k > 0.02 || long) {
        const ready = long ? Math.max(k, 0) : k;
        if (long) { pose.turn(B.Spine1, AY, -0.42, 0.35 + 0.65 * k); pose.turn(B.Head, AY, 0.42, 0.35 + 0.65 * k); } else pose.turn(B.Spine1, AY, -0.10, k);
        const ch = pose.pos[B.Spine2], sh = pose.pos[B.RightArm], eye = pose.pos[B.Head].y;
        const aimHand = long ? V[9].set(sh.x + 0.07, sh.y - 0.02, sh.z + 0.30 - rec * 0.07) : V[9].set(-0.16, sh.y + 0.09 + rec * 0.03, sh.z + 0.60 - rec * 0.06);
        aimHand.y -= pitch * 0.4;
        const low = V[10].set(sh.x + 0.05, ch.y - 0.20, ch.z + 0.26), tgt = (long ? low.lerp(aimHand, ready) : aimHand).clone();
        const d = long ? V[7].set(0.55, -0.55, 0.62).normalize().lerp(dir, ready).normalize().clone() : dir;
        pose.reach(B.RightArm, tgt, V[11].set(-0.55, -1, -0.1), long ? 1 : k);
        const grip = tgt.clone().addScaledVector(d, long ? 0.33 : 0.015); if (!long) grip.add(V[11].set(0.045, -0.075, 0));
        pose.reach(B.LeftArm, grip.addScaledVector(d, -0.05), V[11].set(0.6, -1, -0.1), long ? 1 : k);
        orientGun(long || k > 0.5 ? d : V[7].set(0, -0.92, 0.38).lerp(dir, k).normalize().clone());
      } else orientGun(V[7].copy(pose.pos[B.RightHand]).sub(pose.pos[B.RightForeArm]).normalize().clone());
    }
    // ---- flinch
    flinchP *= Math.exp(-7 * dt); flinchY *= Math.exp(-7 * dt);
    if (Math.abs(flinchP) + Math.abs(flinchY) > 0.004) { pose.turn(B.Spine1, AX, flinchP); pose.turn(B.Spine1, AY, flinchY); pose.turn(B.Head, AX, -flinchP * 0.6); }
    write();
  }

  const rigApi: HumanoidRig = {
    root, bodyScaleGroup, contactShadow, cast, activity: 'none',
    setMotionContext: (c) => { ctx = c; },
    applyPose: (p, dt) => { seated = false; update(Math.min(dt, 0.1), p); },
    setSeatedPose: (s = 0, d = true) => { seated = true; steer = s; driver = d; contactShadow.visible = false; bodyScaleGroup.scale.setScalar(0.88); gun.visible = phone.visible = bag.visible = false; seat(); },
    setWeapon: (id) => { weapon = id; guns.pistol.visible = id === 'pistol'; guns.carbine.visible = id === 'carbine'; guns.shotgun.visible = id === 'shotgun'; guns.flash.position.set(0, id === 'pistol' ? 0.058 : 0.065, id === 'pistol' ? 0.2 : 0.68); },
    triggerMuzzleFlash: () => { flashT = 0.05; guns.flash.visible = true; guns.flash.rotation.z = Math.random() * 6; guns.flash.scale.setScalar(weapon === 'shotgun' ? 1.6 : 0.8 + Math.random() * 0.5); },
    triggerHitFlinch: (p = -0.34, y = (Math.random() - 0.5) * 0.45) => { flinchP = p; flinchY = y; },
    updateMuzzleFlash: (dt) => { if (flashT > 0 && (flashT -= dt) <= 0) guns.flash.visible = false; },
    dispose: () => { disposed = true; material?.dispose(); contactShadow.geometry.dispose(); (contactShadow.material as THREE.Material).dispose(); root.removeFromParent(); },
  };
  rigApi.setWeapon('unarmed'); gun.visible = false;
  return rigApi;
}
