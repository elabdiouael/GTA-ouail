/**
 * People: Microsoft Rocketbox avatars (MIT) converted by tools/characters, moved by about ninety motion-capture takes
 * (standing, fidgeting, talking, listening, phone, sitting, six walks, three runs ...) that also carry every finger.
 * Procedural layers on top: two-bone IK for arms and legs, aiming, look-at, crouch, ragdoll-ish poses.
 *
 * All clips and characters share the same bone frames (tools/characters/bones.py), so clip rotations apply directly to every body.
 * Eyes, lids, jaw, lips and brows are animated in peopleDetail.ts, which also closes the hands around props.
 */
import { P, Ragdoll, Surroundings } from './ragdoll';
import { WHEEL } from './cockpit';
import { ownDepth } from './frame';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { HAND, HandPose, PersonDetail } from './peopleDetail';
import type { Body, Grip } from './carScene';
import { HumanoidPose, LocomotionState, WeaponId } from './types';

/** Behind cover: back against it, how low to stay, and a gun held round or over it without looking (direction in the body's own frame). */
export interface CoverStance { low: boolean; side: number; blind: { x: number; y: number; z: number; over: boolean } | null }
/** A body placed in the world by choreography (see carScene.ts): same fields, world positions, `face` as the root's heading. */
export type Puppet = Body;
/** Keeps a hand on something in the world, whatever the rest of the body does. */
export interface HandGoal { x: number; y: number; z: number; k: number; grip: Grip }
export interface HumanoidMotionContext {
  locomotion: LocomotionState;
  horizSpeed: number; forwardNorm: number; strafeNorm: number; turnRate: number; accelLean: number;
  aiming: boolean; crouching: boolean; recoil: number; verticalVelocity: number;
  rollProgress: number; slideProgress: number; vaultProgress: number; knockdownProgress: number;
  /** exact pitch of the weapon (down is positive), sideways lean of the torso while peeking */
  aimPitch?: number; lean?: number; cover?: CoverStance | null;
  /** fists up, arms in front of the face, limping (0..1) */
  fight?: boolean; block?: boolean; hurt?: boolean;
}
/** Blows and other things done once, from motion capture. `limb`: left hand, right hand, left foot, right foot; `hit`: when it lands, as a share of the take. */
export interface Strike { clip: string; limb: 0 | 1 | 2 | 3; hit: number; rate: number; from: number; to: number; damage: number; force: number; high: number }
export const STRIKES: Record<'jab' | 'jab2' | 'cross' | 'hook' | 'hook2' | 'left' | 'kick' | 'frontkick' | 'roundhouse', Strike> = {
  jab: { clip: 'act_jab', limb: 0, hit: 0.42, rate: 1.35, from: 0.1, to: 0.8, damage: 11, force: 1.5, high: 1 }, jab2: { clip: 'act_jab2', limb: 0, hit: 0.47, rate: 1.4, from: 0.1, to: 0.8, damage: 11, force: 1.5, high: 1 },
  cross: { clip: 'act_cross', limb: 1, hit: 0.45, rate: 1.3, from: 0.06, to: 0.86, damage: 19, force: 2.4, high: 1 }, hook: { clip: 'act_hook', limb: 1, hit: 0.38, rate: 1.15, from: 0, to: 0.85, damage: 24, force: 3, high: 1 },
  hook2: { clip: 'act_hook2', limb: 1, hit: 0.38, rate: 1.2, from: 0, to: 0.8, damage: 22, force: 2.8, high: 1 }, left: { clip: 'act_straight', limb: 0, hit: 0.32, rate: 1.25, from: 0, to: 0.7, damage: 18, force: 2.3, high: 1 },
  kick: { clip: 'act_kick', limb: 3, hit: 0.42, rate: 1.45, from: 0.05, to: 0.95, damage: 26, force: 4, high: 0.55 }, frontkick: { clip: 'act_frontkick', limb: 3, hit: 0.5, rate: 1.25, from: 0.05, to: 0.95, damage: 30, force: 5, high: 0.75 },
  roundhouse: { clip: 'act_roundhouse', limb: 3, hit: 0.41, rate: 1.25, from: 0, to: 0.95, damage: 38, force: 5.5, high: 0.9 } };
/** The player seen from inside: where the eyes look, relative to the body, and how fast the view swings (for the lag of the gun). */
export interface Eyes { yaw: number; pitch: number; swingX: number; swingY: number }
/** What a bystander is busy with while standing or walking. */
export type Activity = 'none' | 'phone' | 'call' | 'talk' | 'sit' | 'cower' | 'handsup' | 'dance' | 'lean' | 'carry' | 'clap' | 'wave' | 'film';

export const CIVILIANS = ['youssef', 'karim', 'fatima', 'said', 'salma', 'brahim', 'khadija', 'haj', 'imane', 'mbarek', 'nora', 'amine', 'meryem', 'omar', 'zineb', 'hamid', 'hanane', 'tarik', 'sara', 'driss', 'leila', 'mehdi', 'aicha', 'anas', 'hassan', 'ilyas', 'jamal', 'rachid', 'nabil', 'moussa', 'kamal'] as const;
export type CastName = (typeof CIVILIANS)[number] | 'hero' | 'police' | 'policewoman' | 'swat';

export interface HumanoidAppearance {
  cast?: CastName;
  isProtagonist?: boolean; isPolice?: boolean; isSwat?: boolean;
  /** clothing tint; random when omitted */
  tint?: number;
  heightScale?: number;
  seed?: number;
}
/** what the seat does to whoever sits in it: push forwards and to the left (m/s²), how far into a gear change (1 to 0) */
export interface RideFeel { dt: number; ax: number; ay: number; shift: number; speed: number }
export interface HumanoidRig {
  root: THREE.Group;
  bodyScaleGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  cast: CastName;
  activity: Activity;
  /** people who talk to each other share `group`; `turn` tells them apart, so one speaks while the other listens */
  group: number; turn: number;
  /** comfortable walking speed, m/s */
  readonly pace: number; readonly female: boolean;
  setMotionContext: (ctx: HumanoidMotionContext) => void;
  applyPose: (pose: HumanoidPose, dt: number) => void;
  /** `bar`: height and distance of the grips when it is a handlebar and not a wheel */
  setSeatedPose: (steerAngle?: number, driver?: boolean, bar?: readonly [number, number], feel?: RideFeel) => void;
  /** acts out one moment of a scene; the root is moved along */
  act: (b: Puppet, dt: number, scared?: number) => void;
  /** left and right hand goals, null when free */
  reach: [HandGoal | null, HandGoal | null];
  /** world position of a joint as last posed */
  joint: (name: 'LeftArm' | 'RightArm' | 'LeftForeArm' | 'RightForeArm' | 'LeftHand' | 'RightHand' | 'Spine2' | 'Head', out: THREE.Vector3) => THREE.Vector3;
  /** set while the camera sits in this person's head: hides the head and ties the gun to the view */
  eyes: Eyes | null;
  /** world position between the eyes */
  eye: (out: THREE.Vector3) => THREE.Vector3;
  /** where the bullet leaves the gun */
  muzzle: (out: THREE.Vector3) => THREE.Vector3;
  setWeapon: (weapon: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  triggerHitFlinch: (pitchKick?: number, yawKick?: number) => void;
  /** a blow from a direction (world, m/s): the torso gives way and springs back */
  shove: (x: number, z: number, high?: number) => void;
  /** starts a one-shot take; returns how long it lasts (s), 0 when not loaded yet */
  play: (clip: string, o?: { rate?: number; from?: number; to?: number; fade?: number }) => number;
  /** the running take and how far it is (share of the whole clip) */
  readonly playing: string | null; readonly played: number;
  stop: () => void;
  /** how far the take has moved the body over the ground since last asked (world, m) */
  travel: (out: { x: number; z: number }) => void;
  /** goes limp; a push in m/s at a point of the body */
  fall: (x: number, y: number, z: number, at?: P, velocity?: { x: number; y: number; z: number }, tone?: number) => void;
  readonly body: Ragdoll | null;
  /** one step of lying or falling, instead of `applyPose`; the root follows the hips */
  tumble: (dt: number, w: Surroundings) => void;
  /** back on the feet at once, nothing going on any more */
  reset: () => void;
  /** gets up from where it lies; returns the seconds it takes */
  rise: () => number;
  updateMuzzleFlash: (dt: number) => void;
  dispose: () => void;
}

const BASE = '/models/people/';
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 0, 10, 11, 12, 3, 14, 15, 16, 0, 18, 19, 20];
const B = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<string, number>;
const N = 22;
const FN = 30, ALL = N + FN;
const FINGER_BONES = ['Left', 'Right'].flatMap((s) => ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((k) => `${s}Hand${f}${k}`)));
const isLeg = (b: number) => b === 0 || (b >= 10 && b <= 13) || b >= 18 && b < N;

/** `stride`: distance covered by one loop and `low`: ankle height while standing, both in leg lengths; hips `h` too */
export interface Clip { fps: number; frames: number; q: Int16Array; fingers: Int16Array | null; h: Float32Array; dur: number; stride: number; low: number }
export type ClipSet = Record<string, Clip>;
const FINGER_STEP = 3;
export function parseClips(buf: ArrayBuffer): ClipSet {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n; const out: ClipSet = {};
  for (const c of head.clips as { name: string; fps: number; frames: number; fingers: boolean; stride: number; low: number }[]) {
    const q = new Int16Array(buf.slice(o, o + c.frames * N * 8)); o += c.frames * N * 8;
    const h = new Float32Array(buf.slice(o, o + c.frames * 12)); o += c.frames * 12;
    let fingers: Int16Array | null = null;
    if (c.fingers) { const k = Math.ceil(c.frames / FINGER_STEP) * FN * 8; fingers = new Int16Array(buf.slice(o, o + k)); o += k; }
    out[c.name] = { fps: c.fps, frames: c.frames, q, fingers, h, dur: Math.max(0.01, (c.frames - 1) / c.fps), stride: c.stride, low: c.low };
  }
  return out;
}
let clipsPromise: Promise<ClipSet> | null = null;
const loadClips = () => (clipsPromise ??= fetch(BASE + 'clips.bin').then((r) => { if (!r.ok) throw new Error('clips.bin'); return r.arrayBuffer(); }).then(parseClips));

// ---------------------------------------------------------------- what people do with their bodies
const pick = (g: string, ...n: string[]) => n.map((x) => `${g}_${x}`);
const IDLE = ['idle_neutral_01', 'idle_neutral_03', 'idle_neutral_05', 'idle_neutral_07', 'idle_waiting_01'];
const FIDGET = ['idle_look_around_01', 'idle_look_around_02', 'idle_scratch_head_01', 'idle_shake_arms_01', 'idle_touch_face_01', 'idle_stretch_arms_01', 'idle_nervous_01'];
const POOLS: Record<string, string[]> = {
  idle: IDLE, fidget: FIDGET,
  talk: ['gestic_talk_neutral_01', 'gestic_talk_neutral_02', 'gestic_talk_neutral_03', 'gestic_talk_relaxed_01', 'gestic_talk_relaxed_02', 'gestic_talk_excited_01'],
  listen: ['gestic_listen_neutral_01', 'gestic_listen_neutral_02', 'gestic_listen_relaxed_01', 'gestic_listen_accept_01'],
  laugh: ['gestic_laugh_low', 'gestic_laugh_loud'], phone: ['cell_phone_textmessage'], call: ['cell_phone_talk_01'], carry: ['hold_bag_idle'],
  sit: ['sit_chair_idle_neutral_01', 'sit_chair_idle_look_around', 'sit_chair_idle_waiting_01'], dance: ['dancing_neutral', 'dancing_cool'], cower: ['crouch_idle'], clap: ['claphands_01'], film: ['take_picture'], wave: ['wave_01'],
};
/** own walk of a person and its natural speed (m/s) for a leg of 0.79 m */
const WALKS_M = [['walk_neutral_01', 1.0], ['walk_cool_01', 1.05], ['walk_neutral_02', 1.33], ['walk_neutral_02', 1.33], ['walk_fast_01', 1.5]] as const, WALKS_F = [['walk_neutral_01', 1.2], ['walk_neutral_02', 1.31], ['walk_neutral_02', 1.31], ['walk_fast_01', 1.52]] as const;

/** Plays one take after another from a pool and cross-fades whenever it changes its mind. */
class Player {
  pool = ''; private cur: Clip | null = null; private prev: Clip | null = null; private t = 0; private pt = 0; private fade = 1; private left = 0; private last = '';
  private q2 = Array.from({ length: ALL }, () => new THREE.Quaternion()); private h2 = new THREE.Vector3();
  constructor(private clips: ClipSet, private g: string, private rnd: () => number, private leg: number, private ankle: number) {}
  update(pool: string, dt: number) {
    this.t += dt; this.pt += dt; this.left -= dt; this.fade = Math.min(1, this.fade + dt / 0.55);
    if (pool === this.pool && this.left > 0 && this.cur) return;
    // everyone fidgets now and then, but never twice in a row
    const was = this.pool, sub = pool === 'idle' && was === 'idle' && !FIDGET.some((f) => this.last.endsWith(f)) && this.rnd() < 0.4 ? 'fidget' : pool, list = pick(this.g, ...POOLS[sub]).filter((n) => this.clips[n]);
    let n = list[Math.floor(this.rnd() * list.length)] ?? 'm_idle_neutral_01'; if (n === this.last && list.length > 1) n = list[(list.indexOf(n) + 1) % list.length];
    this.pool = pool;
    if (n === this.last && this.cur) { this.left = this.cur.dur; return; }
    this.prev = this.cur; this.pt = this.t; this.cur = this.clips[n]; this.last = n; this.fade = this.prev ? 0 : 1;
    const whole = sub === 'fidget' || this.cur.dur < 9; this.t = whole ? 0 : this.rnd() * this.cur.dur; this.left = whole ? this.cur.dur - 0.5 : 6 + this.rnd() * 9;
  }
  sample(out: THREE.Quaternion[], hip: THREE.Vector3) {
    if (!this.cur) return;
    sample(this.cur, this.t / this.cur.dur, out, hip, this.leg, this.ankle);
    if (this.fade < 1 && this.prev) { const k = 1 - smooth(this.fade); sample(this.prev, this.pt / this.prev.dur, this.q2, this.h2, this.leg, this.ankle); for (let b = 0; b < ALL; b++) out[b].slerp(this.q2[b], k); hip.lerp(this.h2, k); }
  }
}

// ---------------------------------------------------------------- bodies and their textures
export interface PeopleQuality { /** 0: 512 px, 1: 1024 px */ tex: 0 | 1; /** normal maps: 0 none, 1: 512 px, 2: 1024 px */ normal: 0 | 1 | 2; /** how many faces may use the 2048 px atlas when the camera is close */ hi: number; /** distances (m) where the lighter models take over */ lod: [number, number]; shadow: number; anisotropy: number; /** how far people are drawn (m) */ far: number; /** beyond these distances (m) they move at half and at a quarter of the frame rate */ pace: [number, number] }
export const PEOPLE_QUALITY: Record<'low' | 'medium' | 'high', PeopleQuality> = {
  low: { tex: 0, normal: 0, hi: 0, lod: [4.5, 15], shadow: 0, anisotropy: 1, far: 95, pace: [20, 42] },
  medium: { tex: 1, normal: 1, hi: 1, lod: [7, 22], shadow: 18, anisotropy: 2, far: 120, pace: [32, 60] },
  high: { tex: 1, normal: 2, hi: 5, lod: [11, 32], shadow: 45, anisotropy: 8, far: 135, pace: [42, 80] },
};
let quality = PEOPLE_QUALITY.high;
/** Textures that are already loaded keep their size; everything else follows at once. */
export const setPeopleQuality = (q: PeopleQuality) => { quality = q; };

interface Skin { map: THREE.Texture; normal: THREE.Texture | null; hi: THREE.Texture | null; asked: boolean; seen: number; users: Set<THREE.MeshStandardMaterial> }
interface Cast { scene: THREE.Object3D; skin: Skin; median: THREE.Vector2; dyed: boolean }
const models = new Map<string, Promise<Cast>>(), skins = new Map<string, Skin>();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function texture(file: string, srgb: boolean): Promise<THREE.Texture> {
  const r = await fetch(BASE + file); if (!r.ok) throw new Error(file);
  const image = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(image as unknown as HTMLImageElement);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = quality.anisotropy; t.name = file; t.needsUpdate = true; return t;
}
function loadCast(name: string): Promise<Cast> {
  let p = models.get(name);
  if (!p) {
    p = Promise.all([loader.loadAsync(`${BASE}${name}.glb`), texture(`${name}_c${quality.tex}.webp`, true), quality.normal ? texture(`${name}_n${quality.normal - 1}.webp`, false) : null]).then(([g, map, normal]) => {
      const skin: Skin = { map, normal, hi: null, asked: false, seen: 0, users: new Set() }, dye = (g.scene.getObjectByName(name)?.userData.dye ?? {}) as { body?: number; head?: number }; skins.set(name, skin);
      return { scene: g.scene, skin, median: new THREE.Vector2(Math.max(dye.body ?? 1, 0.02), Math.max(dye.head ?? 1, 0.02)), dyed: dye.body !== undefined };
    });
    p.catch(() => models.delete(name)); models.set(name, p);
  }
  return p;
}
/** The sharp atlas is fetched once somebody is close, and dropped again when newer faces need the room. */
function sharpen(name: string, skin: Skin) {
  skin.seen = performance.now(); if (skin.asked || !quality.hi) return; skin.asked = true;
  texture(`${name}_c2.webp`, true).then((t) => {
    const use = [...skins.values()].filter((s) => s.hi).sort((a, b) => a.seen - b.seen);
    while (use.length >= quality.hi) { const o = use.shift()!; for (const m of o.users) m.map = o.map; o.hi!.dispose(); o.hi = null; o.asked = false; }
    skin.hi = t; for (const m of skin.users) m.map = t;
  }).catch(() => { /* the normal atlas stays */ });
}
export const preloadPeople = (names: readonly string[]) => Promise.allSettled([loadClips(), ...names.map(loadCast)]);

// ---------------------------------------------------------------- math scratch
const Q = Array.from({ length: 8 }, () => new THREE.Quaternion()), V = Array.from({ length: 12 }, () => new THREE.Vector3());
const EU = new THREE.Euler(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

const mix4 = (q: Int16Array, a: number, d: number, t: number, o: THREE.Quaternion) => {
  const s = q[a] * q[d] + q[a + 1] * q[d + 1] + q[a + 2] * q[d + 2] + q[a + 3] * q[d + 3] < 0 ? -t : t, r = 1 - t;      // neighbours may sit on opposite sides of the sphere
  o.set(q[a] * r + q[d] * s, q[a + 1] * r + q[d + 1] * s, q[a + 2] * r + q[d + 2] * s, q[a + 3] * r + q[d + 3] * s).normalize();
};
/** Reads a clip at `phase` (loops): 22 body bones, then 30 finger bones; hips scaled so the feet of this body touch the ground. */
function sample(c: Clip, phase: number, out: THREE.Quaternion[], hip: THREE.Vector3, leg: number, ankle: number) {
  const f = (phase - Math.floor(phase)) * (c.frames - 1), i = Math.floor(f), j = Math.min(c.frames - 1, i + 1), t = f - i, h = c.h;
  for (let b = 0; b < N; b++) mix4(c.q, (i * N + b) * 4, (j * N + b) * 4, t, out[b]);
  if (c.fingers) { const n = c.fingers.length / (FN * 4), u = Math.min(f / FINGER_STEP, n - 1), k = Math.floor(u), l = Math.min(n - 1, k + 1); for (let b = 0; b < FN; b++) mix4(c.fingers, (k * FN + b) * 4, (l * FN + b) * 4, u - k, out[N + b]); }
  hip.set(h[i * 3] + (h[j * 3] - h[i * 3]) * t, h[i * 3 + 1] + (h[j * 3 + 1] - h[i * 3 + 1]) * t - c.low, h[i * 3 + 2] + (h[j * 3 + 2] - h[i * 3 + 2]) * t).multiplyScalar(leg); hip.y += ankle;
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
let armoury: { pistol: THREE.Group; carbine: THREE.Group; shotgun: THREE.Group; flash: THREE.Group } | null = null;
/** Every hand holds the same few meshes: one per material, geometry shared by everybody. */
function weaponMeshes() {
  if (!armoury) {
    const raw = buildWeapons(), pack = (g: THREE.Group) => {
      const out = new THREE.Group(), by = new Map<THREE.Material, THREE.BufferGeometry[]>();
      for (const c of g.children as THREE.Mesh[]) { c.updateMatrix(); const q = c.material as THREE.Material; by.set(q, [...(by.get(q) ?? []), c.geometry.toNonIndexed().applyMatrix4(c.matrix)]); }
      for (const [mat, l] of by) { const q = new THREE.Mesh(mergeGeometries(l)!, mat); q.castShadow = true; q.matrixAutoUpdate = false; out.add(q); }
      return out;
    };
    armoury = { pistol: pack(raw.pistol), carbine: pack(raw.carbine), shotgun: pack(raw.shotgun), flash: raw.flash };
  }
  return { pistol: armoury.pistol.clone(), carbine: armoury.carbine.clone(), shotgun: armoury.shotgun.clone(), flash: armoury.flash.clone() };
}
/** The modelled guns, each baked into a single mesh: colour, roughness and metal per corner. They replace the plain ones once loaded. */
let realGuns: Promise<Record<'pistol' | 'carbine' | 'shotgun', THREE.Mesh>> | null = null;
function loadGuns() {
  return (realGuns ??= loader.loadAsync('/models/weapons/guns.glb').then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, name: 'gun' });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf; varying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;').replace('#include <map_fragment>', 'if (length(vViewPosition) < 0.2) discard;');      // the butt beside the cheek
    };
    const bake = (name: string) => {
      const parts: THREE.BufferGeometry[] = [];
      scene.getObjectByName(name)!.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return; const src = m.geometry, q = m.material as THREE.MeshStandardMaterial, n = src.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), surf = new Float32Array(n * 2), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
        for (let i = 0; i < n; i++) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3); v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); const a = src.attributes.color ? src.attributes.color.getX(i) : 1; col[i * 3] = q.color.r * a; col[i * 3 + 1] = q.color.g * a; col[i * 3 + 2] = q.color.b * a; surf[i * 2] = q.roughness; surf[i * 2 + 1] = q.metalness; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('surf', new THREE.BufferAttribute(surf, 2)); g.setIndex(Array.from(src.index!.array)); parts.push(g);
      });
      const out = new THREE.Mesh(mergeGeometries(parts)!, mat); out.castShadow = true; out.matrixAutoUpdate = false; return out;
    };
    return { pistol: bake('pistol'), carbine: bake('carbine'), shotgun: bake('shotgun') };
  }));
}
let dot: THREE.Mesh | null = null;
/** the lit point inside the carbine's sight */
function redDot() { if (!dot) { dot = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 12).rotateY(Math.PI).translate(0, 0.13, 0.085), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.12), toneMapped: false })); dot.matrixAutoUpdate = false; } return dot.clone(); }
/** a soft six-pointed star: bright in the middle, black (nothing, when added) before the edge */
function flare(): THREE.Texture {
  const n = 48, d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + 0.5) / n * 2 - 1, y = (((i / n) | 0) + 0.5) / n * 2 - 1, r = Math.hypot(x, y), ray = Math.abs(Math.cos(Math.atan2(y, x) * 3)) ** 5;
    const v = Math.min(1, Math.max(0, 1 - r / (0.32 + 0.66 * ray)) ** 1.5 * 1.7); d[i * 4] = 255 * v; d[i * 4 + 1] = 255 * v ** 1.25; d[i * 4 + 2] = 255 * v ** 2; d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
let weaponMats: { metal: THREE.Material; dark: THREE.Material; wood: THREE.Material; flash: THREE.MeshBasicMaterial } | null = null;
function buildWeapons() {
  weaponMats ??= {
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.85, roughness: 0.34, name: 'gun_metal' }),
    dark: new THREE.MeshStandardMaterial({ color: 0x121316, metalness: 0.2, roughness: 0.7, name: 'gun_polymer' }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.6, name: 'gun_wood' }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffc46a, map: flare(), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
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
let bagShape: THREE.BufferGeometry | null = null;
/** a cloth shopping bag: soft sides, open top, two handles; the hand holds it at (0, 0.17, 0) */
function bagGeometry() {
  if (bagShape) return bagShape;
  const b = new THREE.BoxGeometry(0.34, 0.32, 0.13, 8, 8, 4).toNonIndexed(), p = b.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), u = y / 0.16, sag = Math.cos((x / 0.17) * 1.5); p.setXYZ(i, x * (1 - 0.10 * u - 0.05 * u * u) + Math.sin(y * 31) * 0.004, u > 0.99 ? y - 0.02 * sag : y - (1 - u) * 0.008 * sag, z * (u > 0.9 ? 0.45 : 1 + 0.35 * (1 - u * u) * sag) + Math.sin(x * 38 + y * 17) * 0.004); }
  const parts = [b, ...[1, -1].map((s) => new THREE.TorusGeometry(0.085, 0.007, 5, 14, Math.PI).scale(1, 1.25, 1).translate(0, 0.135, s * 0.022).toNonIndexed())];
  bagShape = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!; bagShape.computeVertexNormals(); bagShape.translate(0, -0.075, 0); return bagShape;
}
const DYES_M = [0x1d2430, 0x2b3a52, 0x44556b, 0x5b6b4c, 0x7b5a3e, 0x7a2b2b, 0x3a2733, 0xa88a5c, 0xb9b3a6, 0xd9d4c8, 0x26453f, 0x8c8f94, 0x3b3f45, 0x94512f];
const DYES_F = [0x6e2f45, 0x394a6b, 0xb58a93, 0xc7b08a, 0x2b2f3c, 0x7c8f78, 0x8a4f3a, 0x51466b, 0xd8cdb9, 0x2f5a58, 0x9a6f86, 0xa9a49a];
const FEMALE = new Set<string>(['fatima', 'khadija', 'salma', 'imane', 'nora', 'meryem', 'zineb', 'hanane', 'sara', 'aicha', 'leila', 'policewoman']);
let castCursor = 0;

interface Look { dye: THREE.Vector4; scarf: THREE.Vector4; median: THREE.Vector2; tone: number; sway: THREE.Vector3; /** own body seen through its own eyes: nothing above this height, nothing nearer than this, except the arm from this far out */ cut: { value: THREE.Vector3 } }
function personMaterial(skin: Skin, look: Look): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: skin.hi ?? skin.map, normalMap: skin.normal, normalScale: new THREE.Vector2(1, 1), alphaTest: 0.42, shadowSide: THREE.FrontSide, roughness: 0.88, metalness: 0, name: 'person' });
  m.onBeforeCompile = (s) => {
    s.uniforms.uDye = { value: look.dye }; s.uniforms.uScarf = { value: look.scarf }; s.uniforms.uMedian = { value: look.median }; s.uniforms.uTone = { value: look.tone }; s.uniforms.uSway = { value: look.sway }; s.uniforms.uCut = look.cut;
    // vertex colour: r eyeball, g hair card, b how freely it swings, a head
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color; uniform vec3 uSway; varying vec3 vPart; varying vec2 vTall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = color.rga; vTall = vec2(position.y, abs(position.x));')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += uSway * color.b * (0.75 + 0.5 * sin(position.x * 61.0 + position.y * 37.0));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uDye, uScarf; uniform vec2 uMedian; uniform float uTone; uniform vec3 uCut; varying vec3 vPart; varying vec2 vTall;')
      .replace('#include <map_fragment>', `if (uCut.x < 9.0) { float near = length(vViewPosition); if (vTall.x > uCut.x || vPart.x > 0.5 || vPart.y > 0.5 || near < (vTall.y > uCut.z ? 0.07 : uCut.y) || (!gl_FrontFacing && near < 0.5)) discard; } vec4 tx = texture2D(map, vMapUv); bool eye = vPart.x > 0.5, hair = vPart.y > 0.5; float skin = 0.0, gloss = 0.0;
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 nt = texture2D(normalMap, vNormalMapUv).xyz; gloss = nt.z;
        #endif
        if (hair) { float far = clamp(length(vViewPosition) * 0.06, 0.0, 1.0); if (vPart.z > 0.5) diffuseColor.rgb *= mix(tx.rgb, uScarf.rgb * min(dot(tx.rgb, vec3(0.2126, 0.7152, 0.0722)) / uMedian.y, 2.0), uScarf.a); else diffuseColor.rgb *= tx.rgb; diffuseColor.a = clamp(tx.a * (1.0 + far * 0.8), 0.0, 1.0); }   // smaller mips thin the strands out
        else {                                                    // atlas alpha: 0.5 skin, 0.75 cloth, 1 cloth that takes dye
          if (!eye) skin = 1.0 - smoothstep(0.57, 0.69, tx.a);
          bool head = vPart.z > 0.5; vec4 dye = head ? uScarf : uDye; float k = eye ? 0.0 : smoothstep(0.87, 0.97, tx.a) * dye.a;
          vec3 cloth = dye.rgb * min(dot(tx.rgb, vec3(0.2126, 0.7152, 0.0722)) / (head ? uMedian.y : uMedian.x), 2.6);
          diffuseColor.rgb *= mix(tx.rgb, cloth, k) * mix(1.0, uTone, skin) * (eye ? 1.15 : 1.0); diffuseColor.a = 1.0;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = eye ? 0.07 : hair ? 0.62 : mix(clamp(roughness - gloss * 0.45, 0.35, 1.0), clamp(0.60 - gloss * 0.42, 0.30, 0.62), skin);')
      .replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP_TANGENTSPACE
          if (!hair) { vec3 mapN; mapN.xy = (nt.xy * 2.0 - 1.0) * normalScale; mapN.z = sqrt(max(0.04, 1.0 - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN); }
        #endif`)
      // light bleeding through skin at the edge of shadow, soft rim on cloth, sheen along hair
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float fres = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
        if (skin > 0.01) { float lum = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.01); reflectedLight.directDiffuse += skin * diffuseColor.rgb * vec3(0.26, 0.07, 0.03) * lum * (1.0 - smoothstep(0.0, 0.9, lum)) * 1.1; reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.08, 1.0, 0.95), skin); }
        else if (hair) reflectedLight.indirectSpecular *= 0.35;
        else if (!eye) reflectedLight.indirectDiffuse *= 1.0 + fres * 0.4;`);
  };
  m.customProgramCacheKey = () => 'person_v13';
  return m;
}

/** what every person has, made once */
let kit: { phone: THREE.BufferGeometry; phoneMat: THREE.Material; shade: THREE.BufferGeometry; shadeMat: THREE.MeshBasicMaterial } | null = null;
export function createHumanoidRig(look: HumanoidAppearance, contactShadowMap: THREE.Texture | null, castShadow = true): HumanoidRig {
  const seed = look.seed ?? ++castCursor;
  const rnd = (k: number) => { const v = Math.sin(seed * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const cast: CastName = look.cast ?? (look.isProtagonist ? 'hero' : look.isSwat ? 'swat' : look.isPolice ? (rnd(1) < 0.3 ? 'policewoman' : 'police') : CIVILIANS[seed % CIVILIANS.length]);
  const female = FEMALE.has(cast), g = female ? 'f' : 'm', pal = female ? DYES_F : DYES_M, colour = (k: number, on: boolean, hex?: number) => { const c = new THREE.Color(hex ?? pal[Math.floor(rnd(k) * pal.length)]); return new THREE.Vector4(c.r, c.g, c.b, on ? 1 : 0); };
  let roll = Math.floor(rnd(20) * 1e6); const dice = () => { roll = (roll * 16807 + 11) % 2147483647; return roll / 2147483647; };
  const root = new THREE.Group(), bodyScaleGroup = new THREE.Group();
  root.add(bodyScaleGroup);
  const size = look.heightScale ?? (look.isProtagonist || look.isPolice || look.isSwat ? 1 : 0.96 + rnd(3) * 0.08);

  const guns = weaponMeshes(), gun = new THREE.Group(); gun.add(guns.pistol, guns.carbine, guns.shotgun, guns.flash);
  loadGuns().then((r) => { for (const k of ['pistol', 'carbine', 'shotgun'] as const) { const lod = new THREE.LOD(), near = new THREE.Group(), far = new THREE.Group(); far.add(...guns[k].children); near.add(r[k].clone()); if (k === 'carbine') near.add(redDot()); lod.addLevel(near, 0); lod.addLevel(far, 7, 0.05); guns[k].add(lod); } }, () => { realGuns = null; });
  let weapon: WeaponId = 'unarmed', flashT = 0;
  kit ??= { phone: new THREE.BoxGeometry(0.068, 0.142, 0.009), phoneMat: new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.25, emissive: 0x6f9fd0, emissiveIntensity: 0.05 }), shade: new THREE.PlaneGeometry(1.05, 1.05), shadeMat: new THREE.MeshBasicMaterial({ map: contactShadowMap, transparent: true, opacity: 0.5, depthWrite: false, color: contactShadowMap ? 0xffffff : 0x000000 }) };
  const contactShadow = new THREE.Mesh(kit.shade, kit.shadeMat); contactShadow.rotation.x = -Math.PI / 2; contactShadow.position.y = 0.025; root.add(contactShadow);
  const phone = new THREE.Mesh(kit.phone, kit.phoneMat);
  const bag = new THREE.Mesh(bagGeometry(), new THREE.MeshStandardMaterial({ color: DYES_F[Math.floor(rnd(9) * DYES_F.length)], roughness: 0.95, side: THREE.DoubleSide }));
  phone.visible = bag.visible = false;

  let bones: THREE.Object3D[] | null = null, clips: ClipSet | null = null, material: THREE.MeshStandardMaterial | null = null, skin: Skin | null = null, pose: Pose | null = null, player: Player | null = null, ladder: { c: Clip; v: number }[] = [], restHip = 1, leg = 0.8, ankle = 0.1, stand: THREE.Quaternion[] = [], detail: PersonDetail | null = null;
  const tmp = Array.from({ length: ALL }, () => new THREE.Quaternion()), body52 = Array.from({ length: ALL }, () => new THREE.Quaternion()), tmpHip = new THREE.Vector3();
  let disposed = false, ctx: HumanoidMotionContext | null = null, time = rnd(4) * 20, phase = rnd(5), seated = false, steer = 0, driver = true, speed = 0, bar: readonly [number, number] | undefined;
  let mode = '', fade = 1; const from = Array.from({ length: N }, () => new THREE.Quaternion()), fromHip = new THREE.Vector3(), reach: HumanoidRig['reach'] = [null, null];
  const w = { cover: 0, low: 0, blind: 0, tilt: 0, move: 0, aim: 0, crouch: 0, air: 0, special: 0, act: 0, over: 0, hipYaw: 0, lean: 0, look: 0, lookP: 0, melee: 0, turn: 0, fight: 0, block: 0, pivot: 0 };
  const cut = { value: new THREE.Vector3(99, 0, 0.3) }, eyeL = new THREE.Vector3(0, 1.6, 0.1); let neckY = 1.48, eyeSet = false;
  let flinchP = 0, flinchY = 0, lastAct: Activity = 'none'; const sway2 = { x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 };   // torso on a spring
  const shot = { clip: null as Clip | null, name: null as string | null, t: 0, rate: 1, to: 1, fade: 0.1, k: 0 }, gone = { x: 0, z: 0 }, lastHip = new THREE.Vector3(); let body: Ragdoll | null = null, ladderHurt: { c: Clip; v: number }[] = [], ladderSound: { c: Clip; v: number }[] = [];
  const stoop = cast === 'haj' ? 0.10 : 0, elder = cast === 'haj' || cast === 'mbarek' || cast === 'khadija', own = look.isProtagonist || look.isPolice || look.isSwat ? (['walk_neutral_02', 1.33] as const) : elder ? (['walk_slow_01', female ? 0.89 : 0.82] as const) : (female ? WALKS_F : WALKS_M)[Math.floor(rnd(14) * (female ? WALKS_F : WALKS_M).length)];

  Promise.all([loadCast(cast).catch(() => loadCast('youssef')), loadClips()]).then(([src, cl]) => {
    if (disposed) return;
    const body = cloneSkinned(src.scene); skin = src.skin;
    const sway = new THREE.Vector3(), meshes: THREE.SkinnedMesh[] = [];
    body.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    meshes.sort((a, b) => a.name.localeCompare(b.name));
    for (const m of meshes) { m.skeleton = meshes[0].skeleton; m.bindMatrix.copy(meshes[0].bindMatrix); m.bindMatrixInverse.copy(meshes[0].bindMatrixInverse); }
    // part of the crowd keeps the clothes it was scanned in, the rest gets another colour
    material = personMaterial(skin, { dye: colour(2, src.dyed && (look.tint !== undefined || rnd(15) < 0.62), look.tint), scarf: colour(13, rnd(16) < 0.75), median: src.median, tone: look.isProtagonist ? 1 : 0.86 + rnd(17) * 0.2, sway, cut });
    skin.users.add(material);
    const eyeAt = new THREE.Vector3(), standsAt = new THREE.Vector3(), name = cast; let shown = -1;
    const show = (d: number) => { const k = d < quality.lod[0] ? 0 : d < quality.lod[1] ? 1 : 2; if (k !== shown) { shown = k; meshes.forEach((m, i) => { m.visible = i === k; }); } };
    for (const m of meshes) {
      m.material = material; m.castShadow = castShadow && quality.shadow > 0; m.receiveShadow = true; ownDepth(m);
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);
      // a lighter model takes over in the distance, a sharper texture up close
      m.onBeforeRender = (_r, _s, cam) => { const d = eyeAt.setFromMatrixPosition(cam.matrixWorld).distanceTo(standsAt.setFromMatrixPosition(root.matrixWorld));   // in a car `root.position` is relative to the seat
        if (detail) detail.distance = d; show(d); m.castShadow = castShadow && d < quality.shadow; if (d < 6.5 && skin) sharpen(name, skin); };
    }
    show(30);
    bones = BONES.map((b) => body.getObjectByName(b)!);
    const offs = bones.map((b) => b.position.clone()); clips = cl; leg = offs[B.LeftLeg].length() + offs[B.LeftFoot].length();
    pose = new Pose(offs); body.updateMatrixWorld(true); ankle = bones[B.LeftFoot].getWorldPosition(new THREE.Vector3()).y; neckY = bones[B.Neck].getWorldPosition(new THREE.Vector3()).y + 0.02;
    player = new Player(cl, g, dice, leg, ankle);
    // neutral standing frame from the mocap: base of the seated and acrobatic poses
    sample(cl[`${g}_idle_neutral_01`], 0, tmp, pose.hip, leg, ankle); for (let b = 0; b < N; b++) pose.local[b].copy(tmp[b]); restHip = pose.hip.y; pose.fk(); stand = pose.world.map((x) => x.clone());
    // from a stroll to a sprint: neighbours on this ladder are blended, so feet and speed always agree
    for (const n of [`${g}_${own[0]}`, `${g}_walk_fast_01`, 'm_run_slow_01', `${g}_run_neutral_01`, 'm_run_fast_01']) { const c = cl[n], v = (c.stride * leg) / c.dur; if (!ladder.length || v > ladder[ladder.length - 1].v + 0.12) ladder.push({ c, v }); }
    ladderSound = ladder; for (const n of ['f_walk_injured', `${g}_run_injured`]) { const c = cl[n]; if (c) ladderHurt.push({ c, v: (c.stride * leg) / c.dur }); }
    detail = new PersonDetail(body, FINGER_BONES.map((b) => body.getObjectByName(b) ?? null), sway, seed);
    guns.pistol.scale.setScalar(1.1);
    const hand = bones[B.RightHand]; hand.add(gun, phone, bag);
    detail.hands[1].place(gun, 0.086, 0.030); detail.hands[1].place(phone, 0.105, 0.030); detail.hands[1].place(bag, 0.10, 0.03); bag.position.addScaledVector(detail.hands[1].dir, 0.17);
    body.scale.setScalar(size);
    bodyScaleGroup.add(body);
    if (seated) seat(); else update(0.016, null);
  }).catch((e) => console.warn('character failed', cast, e));

  /** Changing between walking, sitting and acting melts the last pose into the new one. */
  const enter = (m: string) => { if (m === mode || !bones) return; if (mode) { for (let i = 0; i < N; i++) from[i].copy(bones[i].quaternion); fromHip.copy(bones[0].position); fade = m === 'seat' && rigApi.eyes ? 0.6 : 0; } mode = m; };
  const write = (dt: number) => {
    if (!bones || !pose) return;
    if (fade < 1) { fade = Math.min(1, fade + dt / 0.2);  const k = 1 - smooth(fade); for (let i = 0; i < N; i++) pose.local[i].slerp(from[i], k); pose.hip.lerp(fromHip, k); pose.fk(); }
    for (let i = 0; i < N; i++) bones[i].quaternion.copy(pose.local[i]); bones[0].position.copy(pose.hip);
  };
  /** World to character space (before the figure's own scale). */
  const inside = (x: number, y: number, z: number, out: THREE.Vector3) => { const k = 1 / (size * bodyScaleGroup.scale.x); if (root.parent && root.parent.type !== 'Scene') { root.worldToLocal(out.set(x, y, z)); return out.multiplyScalar(k); } out.set(x, y, z).sub(root.position); const a = -root.rotation.y, c = Math.cos(a), q = Math.sin(a), ox = out.x; out.x = (ox * c + out.z * q) * k; out.z = (out.z * c - ox * q) * k; out.y *= k; return out; };
  const GRIPS: Record<Grip, HandPose | null> = { none: null, hold: HAND.hook, open: HAND.open, wheel: HAND.wheel, flat: HAND.flat, fist: HAND.fist };
  /** Hands that have to stay on something: a door handle, a collar. */
  const grasp = () => {
    if (!pose) return;
    for (const i of [0, 1] as const) { const g = reach[i]; if (!g || g.k < 0.01) continue; pose.reach(i ? B.RightArm : B.LeftArm, inside(g.x, g.y, g.z, V[9]), V[11].set(i ? -0.7 : 0.7, -1, -0.3), g.k); if (detail && g.k > 0.4) detail.want[i] = GRIPS[g.grip]; }
  };
  function puppet(b: Puppet, dt: number, scared: number) {
    root.rotation.y = b.face; bodyScaleGroup.scale.setScalar(b.scale); gun.visible = phone.visible = bag.visible = false;
    if (!pose || !clips) return;
    enter('act'); const p = pose; time += dt;
    for (let i = 0; i < N; i++) { const par = PARENT[i]; p.local[i].copy(stand[i]); if (par >= 0) p.local[i].premultiply(Q[0].copy(stand[par]).invert()); }
    inside(...b.hip, p.hip); p.fk();
    p.turn(B.Hips, AX, b.pitch); p.turn(B.Hips, AZ, -b.roll); p.turn(B.Spine, AX, b.bend * 0.5); p.turn(B.Spine1, AX, b.bend * 0.5); p.turn(B.Neck, AX, b.nod * 0.5); p.turn(B.Head, AX, b.nod * 0.5); p.turn(B.Neck, AY, b.look * 0.5); p.turn(B.Head, AY, b.look * 0.5);
    const up = Math.max(0, b.knee), down = Math.max(0, -b.knee);
    for (const i of [0, 1] as const) {
      const sx = i ? -1 : 1, f = b.feet[i], a = b.hands[i];
      p.reach(i ? B.RightUpLeg : B.LeftUpLeg, inside(f[0], f[1], f[2], V[9]), V[10].set(sx * (0.12 + up * 0.13), up - down, 1 - 0.6 * (up + down)));
      p.setWorld(i ? B.RightFoot : B.LeftFoot, Q[7].setFromAxisAngle(AX, -0.35 * up + 1.25 * down).multiply(stand[i ? B.RightFoot : B.LeftFoot]));
      const arm = i ? B.RightArm : B.LeftArm;
      if (a) { p.reach(arm, inside(a[0], a[1], a[2], V[9]), V[10].set(sx * 0.7, b.grip[i] === 'open' && a[1] > b.hip[1] + 0.6 ? -0.4 : -1, -0.3)); if (b.grip[i] === 'flat' && down > 0.5) setHand(i, D1.set(-sx * 0.2, 0.1, 1), D2.set(0, -1, 0), 1); }
      else if (!reach[i]) { const s = p.pos[arm]; p.reach(arm, V[9].set(s.x + sx * 0.1, s.y - 0.5, s.z + 0.08), V[10].set(sx * 0.4, 0, -1)); }
      if (detail) detail.want[i] = GRIPS[b.grip[i]] ?? HAND.loose;
    }
    grasp(); if (detail) { detail.talking = 0; detail.laughing = 0; detail.scared = scared; }
    look2(dt, false); write(dt); finish(dt);
  }
  /** The eyes ride on the head; a part of the bobbing is taken out, as the brain does. */
  const look2 = (dt: number, tight: boolean) => {
    const e = rigApi.eyes; const up = seated ? 0 : smooth(w.aim), far = weapon === 'carbine' || weapon === 'shotgun'; cut.value.set(e ? neckY - 0.11 * up : 99, far && !seated ? 0.24 + 0.08 * up : 0.19, far && !seated ? 0.46 : 0.3); if (!e || !pose) { eyeSet = false; return; }
    const down = Math.max(0, Math.sin(e.pitch)), f = 0.095 + 0.075 * down, h = pose.pos[B.Head], x = h.x + Math.sin(e.yaw) * f, y = h.y + 0.085 - 0.03 * down, z = h.z + Math.cos(e.yaw) * f;
    if (!eyeSet || tight || Math.hypot(x - eyeL.x, y - eyeL.y, z - eyeL.z) > 0.6) eyeL.set(x, y, z); else { const k = 1 - Math.exp(-16 * dt), v = 1 - Math.exp(-11 * dt); eyeL.x += (x - eyeL.x) * k; eyeL.z += (z - eyeL.z) * k; eyeL.y += (y - eyeL.y) * v; }
    eyeSet = true;
  };
  const finish = (dt: number) => { if (detail && pose) detail.update(dt, body52, pose.world[B.Head], pose.pos[B.Head]); };
  const approach = (k: keyof typeof w, target: number, rate: number, dt: number) => { w[k] += (target - w[k]) * (1 - Math.exp(-rate * dt)); };

  /** Turns a hand (0 left, 1 right): fingers along `dir`, palm facing `palm`. */
  const setHand = (side: 0 | 1, dir: THREE.Vector3, palm: THREE.Vector3, k: number) => { if (pose && detail && k > 0.01) pose.setWorld(side ? B.RightHand : B.LeftHand, detail.hands[side].facing(dir, palm), k); };
  const D1 = new THREE.Vector3(), D2 = new THREE.Vector3();
  /** Points the gun hand: +Z of the weapon along `dir`, regardless of the hand's own frame. */
  const orientGun = (dir: THREE.Vector3) => {
    if (!pose) return;
    const x = V[9].crossVectors(AY, dir).normalize(), y = V[10].crossVectors(dir, x), m = new THREE.Matrix4().makeBasis(x, y, dir);
    gun.quaternion.copy(pose.world[B.RightHand]).invert().multiply(Q[7].setFromRotationMatrix(m));
  };

  /** where each hand holds the rim, and how far it is through taking a new grip (1 = holding) */
  let feel: RideFeel | undefined; const hold = [{ at: 0, from: 0, to: 0, t: 1 }, { at: 0, from: 0, to: 0, t: 1 }]; let rim = 0;
  /** Hand over hand: both follow the wheel; one that gets too far from its place lets go and takes hold again further back. */
  function turnWheel(angle: number, dt: number) {
    const d = angle - rim; rim = angle;
    hold.forEach((h, i) => {
      if (h.t < 1) { h.t = Math.min(1, h.t + dt / 0.24); const e = h.t * h.t * (3 - 2 * h.t); h.at = h.from + (h.to - h.from) * e; return; }
      h.at += d; if (Math.abs(h.at) > 4) h.at = clamp(rim, -0.9, 0.9);
      const idle = Math.abs(d) < 0.25 * dt && Math.abs(rim) < 0.5 && Math.abs(h.at - rim) > 0.3;
      if ((Math.abs(h.at) > 1.0 || idle) && hold[1 - i].t >= 1) { h.from = h.at; h.to = idle ? rim : -Math.sign(h.at) * 0.3; h.t = 0; }
      h.at = clamp(h.at, -1.5, 1.5);
    });
  }
  function seat() {
    if (!pose || !clips) return;
    enter('seat'); const p = pose, k = 1 / size; time += 0.016;
    for (let b = 0; b < N; b++) { const par = PARENT[b]; p.local[b].copy(stand[b]); if (par >= 0) p.local[b].premultiply(Q[0].copy(stand[par]).invert()); }
    p.hip.set(0, 0.13 * k, 0); p.fk();
    p.turn(B.Hips, AX, bar ? 0.02 : -0.24); p.turn(B.Spine1, AX, bar ? (bar[1] > 0.7 ? 0.5 : bar[1] > 0.55 ? 0.24 : 0.06) : 0.10); p.turn(B.Neck, AX, 0.12); p.turn(B.Head, AY, driver ? -steer * 0.4 : Math.sin(time * 0.3 + seed) * 0.35);
    const dt = feel?.dt ?? 0.016, press = 1 - Math.exp(-7 * dt); w.lean += ((feel ? clamp(feel.ay * 0.013, -0.13, 0.13) : 0) - w.lean) * press; w.tilt += ((feel ? clamp(-feel.ax * 0.011, -0.05, 0.11) : 0) - w.tilt) * press;
    if (Math.abs(w.lean) + Math.abs(w.tilt) > 0.001) { p.turn(B.Spine, AZ, bar ? -w.lean * 0.5 : w.lean); p.turn(B.Spine, AX, w.tilt); p.turn(B.Neck, AZ, -w.lean * 0.55); p.turn(B.Head, AX, -w.tilt * 0.5); }
    if (driver && !bar) turnWheel(steer * WHEEL.ratio, dt);
    for (const s of ['Left', 'Right']) {
      const sx = s === 'Left' ? 1 : -1, h = p.pos[B[s + 'UpLeg']];
      p.reach(B[s + 'UpLeg'], V[9].set(h.x + sx * 0.05, h.y - 0.24, h.z + 0.66), V[10].set(sx * 0.25, 1, 0.35));
      p.setWorld(B[s + 'Foot'], Q[7].setFromAxisAngle(AX, -0.35).multiply(stand[B[s + 'Foot']]));
      if (driver && bar) {
        const u = 1 / (size * 0.88); p.reach(B[s + 'Arm'], V[9].set(sx * 0.335 * u, (bar[0] + 0.055) * u, (bar[1] - 0.05) * u), V[10].set(sx * 0.9, -1, -0.3));
        setHand(sx > 0 ? 0 : 1, D1.set(sx * 0.12, -0.3, 1), D2.set(0, -1, -0.3), 1);
      } else if (driver) {
        const H = hold[sx > 0 ? 0 : 1], off = H.t < 1 ? Math.sin(H.t * Math.PI) : 0, a = H.at + (s === 'Left' ? 0 : Math.PI) + 0.25 * sx, u = 1 / (size * 0.88), rr = WHEEL.r + 0.012 + off * 0.045, up = Math.sin(a) * rr, ct = Math.cos(WHEEL.tilt), st = Math.sin(WHEEL.tilt);   // the wrist stays on the driver's side of the rim
        p.reach(B[s + 'Arm'], V[9].set(Math.cos(a) * rr * u, (WHEEL.y + up * ct + 0.075 * st) * u, (WHEEL.z + up * st - 0.085 * ct - off * 0.03) * u), V[10].set(sx * 0.6, -1, -0.2));
        const gear = s === 'Right' && feel ? Math.sin(Math.min(1, feel.shift) * Math.PI) ** 0.7 : 0;      // the hand drops to the gear lever and comes back
        if (gear > 0.01) { p.reach(B.RightArm, V[9].lerp(V[11].set(-0.34 * u, 0.1 * u, (0.3 + (feel!.shift > 0.5 ? 0.04 : -0.03)) * u), gear), V[10].set(-0.6, -1, -0.2)); setHand(1, D1.set(0, -0.35, 1), D2.set(0, -1, -0.3), 1); continue; }
        setHand(sx > 0 ? 0 : 1, D1.set(-Math.sin(a) * sx * 0.35, Math.cos(a) * sx * 0.35 + 0.2, 1), D2.set(-Math.cos(a), -Math.sin(a), 0.1), 1);
      } else { p.reach(B[s + 'Arm'], V[9].set(sx * 0.13, h.y + 0.10, h.z + 0.32), V[10].set(sx * 0.7, -1, -0.4)); setHand(sx > 0 ? 0 : 1, D1.set(-sx * 0.15, -0.1, 1), D2.set(0, -1, 0), 1); }
    }
    if (detail) { detail.want[0] = detail.want[1] = driver ? HAND.wheel : HAND.flat; detail.talking = 0; detail.laughing = 0; }
    if (reach[0] || reach[1]) grasp();
    look2(0.016, true); write(0.016); finish(0.016);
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

  const SIGHT = { pistol: 0.086, carbine: 0.13, shotgun: 0.1 } as Record<string, number>;
  /** First person: the gun hangs in front of the eyes, low on the right, and comes up to the line of sight to aim. */
  function gunInView(e: Eyes, rec: number, long: boolean) {
    if (!pose) return;
    const cp = Math.cos(e.pitch), F = new THREE.Vector3(Math.sin(e.yaw) * cp, -Math.sin(e.pitch), Math.cos(e.yaw) * cp), X = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), U = new THREE.Vector3().crossVectors(F, X);
    const k = smooth(w.aim), run = (1 - k) * smooth(clamp((speed - 5.2) / 1.6, 0, 1)), step = phase * Math.PI * 2, amp = w.move * (1 - 0.85 * k), breath = Math.sin(time * 1.6) * 0.0016 * (1 - 0.5 * k);
    const bobX = Math.sin(step) * 0.011 * amp, bobY = -Math.abs(Math.cos(step)) * 0.013 * amp + breath, mix = (a: number, b: number) => a + (b - a) * k;
    const f = mix(long ? 0.27 : 0.40, long ? 0.28 : 0.46) - rec * (long ? 0.05 : 0.035) - run * 0.05, r = mix(long ? 0.105 : 0.115, 0) + bobX + clamp(e.swingX, -0.05, 0.05) * (1 - 0.7 * k) - run * 0.03, u = mix(long ? -0.19 : -0.175, -SIGHT[weapon]) + bobY + clamp(e.swingY, -0.04, 0.04) * (1 - 0.7 * k) - run * 0.07 + rec * 0.012;
    const d = F.clone().addScaledVector(U, rec * 0.13 * (1 - 0.35 * k) - run * 0.5).addScaledVector(X, 0.035 * (1 - k) + run * 0.75).normalize(), gx = new THREE.Vector3().crossVectors(AY, d).normalize();
    const at = eyeL.clone().addScaledVector(F, f).addScaledVector(X, -r).addScaledVector(U, u), hand = at.clone();
    if (long) pose.turn(B.Spine1, AY, -0.55);                     // the left shoulder comes forward to reach the fore-end
    for (let i = 0; i < 2; i++) {                                  // the gun sits in the palm, not in the wrist: place the wrist so that the sights end up on the line
      pose.reach(B.RightArm, hand, V[11].set(-0.55, -1, -0.1)); setHand(1, D1.copy(d).addScaledVector(AY, long ? -0.45 : -0.16), D2.copy(gx), 1);
      hand.copy(at).sub(V[9].copy(gun.position).applyQuaternion(pose.world[B.RightHand]));
    }
    const grip = at.clone().addScaledVector(d, long ? (weapon === 'shotgun' ? 0.28 : 0.24) : -0.05).addScaledVector(gx, long ? 0.035 : 0.06); grip.y += long ? -0.02 : -0.055;
    pose.reach(B.LeftArm, grip, V[11].set(0.6, -1, -0.1));
    if (long) setHand(0, D1.copy(d).addScaledVector(gx, -0.55), D2.set(0, 1, 0).addScaledVector(gx, -0.45), 1); else setHand(0, D1.copy(d).addScaledVector(gx, -0.42).addScaledVector(AY, -0.12), D2.copy(gx).negate().addScaledVector(d, -0.25), 1);
    orientGun(d);
  }

  /** First person: both fists in front of the face; the one that strikes shoots out along the line of sight, hooks come in from the side. */
  function fistsInView(e: Eyes, k: number) {
    if (!pose) return; const cp = Math.cos(e.pitch), F = new THREE.Vector3(Math.sin(e.yaw) * cp, -Math.sin(e.pitch), Math.cos(e.yaw) * cp), X = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)), U = new THREE.Vector3().crossVectors(F, X);
    const st = shot.name ? Object.values(STRIKES).find((q) => q.clip === shot.name) : undefined, b = w.block, step = phase * Math.PI * 2, amp = w.move, breath = Math.sin(time * 2.1) * 0.004;
    for (const i of [0, 1] as const) {
      const sx = i ? -1 : 1, mine = st && st.limb === i ? st : null, other = st && st.limb !== i, c = st ? (shot.t - st.hit) * (shot.clip!.dur / shot.rate) : 0;      // seconds to or since the hit
      let out = 0, side = 0; if (mine) { out = c < 0 ? Math.max(0, 1 + c / 0.13) ** 1.6 : Math.max(0, 1 - c / 0.24) ** 1.3; if (mine.clip.startsWith('act_hook')) side = Math.sin(Math.min(1, out) * Math.PI * 0.8) * 0.2; else if (c < -0.1) out = -0.12 * Math.min(1, (-c - 0.1) / 0.1); }
      const kick = st && st.limb > 1 ? 1 : 0, r = sx * (0.155 - b * 0.055 + side + kick * 0.06) * (1 - 0.75 * Math.max(0, out)), u = -0.145 + b * 0.085 + (i ? -0.015 : 0.01) + breath * sx + Math.sin(step + i * Math.PI) * 0.014 * amp + Math.max(0, out) * 0.135 - kick * 0.07 - (other ? 0.01 : 0) + clamp(e.swingY, -0.04, 0.04), f = 0.34 + (i ? 0 : 0.05) - b * 0.09 + out * 0.19;
      const at = eyeL.clone().addScaledVector(F, f).addScaledVector(X, r + clamp(e.swingX, -0.05, 0.05)).addScaledVector(U, u); if (out > 0.05) pose.turn(B.Spine1, AY, -sx * 0.45 * out * k);
      pose.reach(i ? B.RightArm : B.LeftArm, at, V[11].set(sx * (0.6 - b * 0.35), -1, -0.15), k); const str = Math.max(0, out); setHand(i, D1.copy(F).multiplyScalar(0.55 + str).addScaledVector(U, 0.8 - 0.1 * str + b * 0.4).addScaledVector(X, -sx * (0.25 + side * 2)), D2.copy(X).multiplyScalar(-sx * (1 - 0.7 * str)).addScaledVector(U, -str).addScaledVector(F, str * 0.45 - b * 0.6), k);
    }
  }
  const startShot = (name: string, rate = 1, start = 0, to = 1, fadeIn = 0.1) => {
    const c = clips?.[name]; if (!c || !pose) return 0;
    if (shot.k > 0.3) { mode = 'walk'; enter('shot'); mode = 'walk'; }       // from one blow straight into the next
    Object.assign(shot, { clip: c, name, t: start, rate, to, fade: fadeIn }); sample(c, Math.min(start, 0.999), tmp, lastHip, leg, ankle); return ((to - start) * c.dur) / rate;
  };
  /** The running take over whatever the body was doing; its steps move the person. */
  function oneShot(dt: number) {
    const c = shot.clip; if (c && shot.t >= shot.to) { shot.clip = null; shot.name = null; }
    if (shot.clip) shot.t = Math.min(shot.to, shot.t + (dt * shot.rate) / shot.clip.dur);
    const left = shot.clip ? ((shot.to - shot.t) * shot.clip.dur) / shot.rate : 0, goal = shot.clip && left > 0.16 ? 1 : 0; shot.k += clamp(goal - shot.k, -dt / 0.17, dt / shot.fade);
    if (!c || shot.k < 0.004 || !pose) return;
    sample(c, Math.min(shot.t, 0.999), tmp, tmpHip, leg, ankle); const dx = (tmpHip.x - lastHip.x) * size, dz = (tmpHip.z - lastHip.z) * size, sn = Math.sin(root.rotation.y), cs = Math.cos(root.rotation.y);
    gone.x += dx * cs + dz * sn; gone.z += dz * cs - dx * sn; lastHip.copy(tmpHip); const k = smooth(shot.k);
    for (let b = 0; b < N; b++) pose.local[b].slerp(tmp[b], k); tmpHip.x = tmpHip.z = 0; pose.hip.lerp(tmpHip, k);
  }

  // ---------------------------------------------------------------- falling and lying
  const JOINT: [P, string][] = [[P.HipL, 'LeftUpLeg'], [P.HipR, 'RightUpLeg'], [P.ShL, 'LeftArm'], [P.ShR, 'RightArm'], [P.ElL, 'LeftForeArm'], [P.HaL, 'LeftHand'], [P.ElR, 'RightForeArm'], [P.HaR, 'RightHand'], [P.KnL, 'LeftLeg'], [P.FoL, 'LeftFoot'], [P.KnR, 'RightLeg'], [P.FoR, 'RightFoot']];
  const basis = (x: THREE.Vector3, y: THREE.Vector3, out: THREE.Quaternion) => { const z = new THREE.Vector3().crossVectors(x, y).normalize(), yy = y.clone().normalize(), xx = new THREE.Vector3().crossVectors(yy, z); return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, yy, z)); };
  let hipRest: THREE.Quaternion | null = null, chestRest = new THREE.Quaternion(), hipOff = new THREE.Vector3(), headTip = new THREE.Vector3();
  function limp(vx: number, vy: number, vz: number, tone: number) {
    if (!pose || !clips) return; if (!mode) { for (let b = 0; b < N; b++) { const par = PARENT[b]; pose.local[b].copy(stand[b]); if (par >= 0) pose.local[b].premultiply(Q[0].copy(stand[par]).invert()); } pose.hip.set(0, restHip, 0); pose.fk(); }
    root.updateWorldMatrix(true, false); const at = new Float32Array(P.Count * 3), v = new THREE.Vector3(), k = size * bodyScaleGroup.scale.x;
    const put = (i: P, q: THREE.Vector3) => { v.copy(q).multiplyScalar(k); root.localToWorld(v); v.toArray(at, i * 3); };
    for (const [i, n] of JOINT) put(i, pose.pos[B[n]]);
    headTip.set(0, 0.1, 0.02); put(P.Head, V[9].copy(headTip).applyQuaternion(pose.world[B.Head]).add(pose.pos[B.Head])); body = new Ragdoll(at, vx, vy, vz, tone); body.crumple(Math.min(1, 1.3 - tone * 0.45));
    if (!hipRest) {                                                // how the torso bones sit between hips and shoulders when standing straight
      const keep = pose.local.map((q) => q.clone()), hip = pose.hip.clone(); for (let b = 0; b < N; b++) { const par = PARENT[b]; pose.local[b].copy(stand[b]); if (par >= 0) pose.local[b].premultiply(Q[0].copy(stand[par]).invert()); } pose.fk(); const q = pose.pos;
      const mid = V[9].copy(q[B.LeftUpLeg]).add(q[B.RightUpLeg]).multiplyScalar(0.5).clone(), up = V[10].copy(q[B.LeftArm]).add(q[B.RightArm]).multiplyScalar(0.5).sub(mid).clone();
      hipRest = basis(V[11].copy(q[B.LeftUpLeg]).sub(q[B.RightUpLeg]), up, new THREE.Quaternion()).invert().multiply(stand[B.Hips]); chestRest = basis(V[11].copy(q[B.LeftArm]).sub(q[B.RightArm]), up, new THREE.Quaternion()).invert().multiply(stand[B.Spine2]);
      hipOff = q[B.Hips].clone().sub(mid).applyQuaternion(stand[B.Hips].clone().invert()); for (let b = 0; b < N; b++) pose.local[b].copy(keep[b]); pose.hip.copy(hip); pose.fk();
    }
  }
  /** Bones follow the points of the falling body. */
  function drape() {
    if (!pose || !body || !hipRest) return; const g = (i: P) => inside(body!.p[i * 3], body!.p[i * 3 + 1], body!.p[i * 3 + 2], new THREE.Vector3()), q = Array.from({ length: P.Count }, (_, i) => g(i));
    const hipMid = q[P.HipL].clone().add(q[P.HipR]).multiplyScalar(0.5), shMid = q[P.ShL].clone().add(q[P.ShR]).multiplyScalar(0.5), up = shMid.clone().sub(hipMid);
    const hq = basis(q[P.HipL].clone().sub(q[P.HipR]), up, new THREE.Quaternion()).multiply(hipRest), cq = basis(q[P.ShL].clone().sub(q[P.ShR]), up, new THREE.Quaternion()).multiply(chestRest);
    for (let b = 0; b < N; b++) { const par = PARENT[b]; pose.local[b].copy(stand[b]); if (par >= 0) pose.local[b].premultiply(Q[0].copy(stand[par]).invert()); }
    pose.local[0].copy(hq); pose.hip.copy(hipMid).add(V[9].copy(hipOff).applyQuaternion(hq)); pose.fk();
    const rel = new THREE.Quaternion(); for (const [b, k] of [[B.Spine, 0.33], [B.Spine1, 0.6], [B.Spine2, 1]] as const) { rel.copy(pose.world[b]).slerp(Q[7].copy(cq).multiply(Q[6].copy(stand[B.Spine2]).invert()).multiply(stand[b]), k); pose.setWorld(b, rel.clone()); }
    const aim = (b: number, tip: THREE.Vector3, to: THREE.Vector3) => { const a = V[9].copy(tip).sub(pose!.pos[b]).normalize(), t = V[10].copy(to).sub(pose!.pos[b]); if (t.lengthSq() < 1e-6) return; pose!.setWorld(b, new THREE.Quaternion().setFromUnitVectors(a, t.normalize()).multiply(pose!.world[b])); };
    aim(B.Neck, V[11].copy(headTip).applyQuaternion(pose.world[B.Head]).add(pose.pos[B.Head]), q[P.Head]);
    for (const [a, c, m, e] of [['LeftArm', 'LeftForeArm', P.ElL, P.HaL], ['RightArm', 'RightForeArm', P.ElR, P.HaR], ['LeftUpLeg', 'LeftLeg', P.KnL, P.FoL], ['RightUpLeg', 'RightLeg', P.KnR, P.FoR]] as [string, string, P, P][]) { aim(B[a], pose.pos[B[c]], q[m]); aim(B[c], pose.pos[B[c] + 1], q[e]); }
    for (const f of [B.LeftFoot, B.RightFoot]) pose.local[f].multiply(Q[7].setFromAxisAngle(AX, 0.25)); pose.fk();
  }
  function tumble(dt: number, w2: Surroundings) {
    if (!body || !pose) return; if (body.asleep && mode === 'limp' && fade >= 1) return;
    body.step(dt, w2); const c = body.frame().c; root.position.set(c[0], w2.floor(c[0], c[2]), c[2]); gun.visible = phone.visible = bag.visible = false; enter('limp'); fade = 1; drape();
    if (detail) { detail.want[0] = detail.want[1] = HAND.relaxed; detail.talking = detail.laughing = 0; detail.scared = body.age < 1 ? 1 : 0; } look2(dt, true); write(dt); finish(dt);
  }
  function rise() {
    if (!body || !pose || !clips || !bones) return 0; const up = body.faceUp, lies = body.lies, name = up ? 'act_up_back' : rnd(21) < 0.5 ? 'act_up_front' : 'act_up_front2', c = clips[name]; body = null; if (!c) return 0;
    // turn the figure so that the take starts lying the way the body lies, without the body itself moving
    const was = root.rotation.y, now = lies + (up ? Math.PI : 0), d = Q[7].setFromAxisAngle(AY, was - now); root.rotation.y = now;
    bones[0].quaternion.premultiply(d); bones[0].position.applyQuaternion(d); mode = 'limp'; enter('walk'); fade = -1.2;             // slower than an ordinary change of mind
    shot.k = 1; Object.assign(shot, { clip: c, name, t: 0, rate: up ? 1.7 : 1.45, to: 1, fade: 0.01 }); sample(c, 0, tmp, lastHip, leg, ankle); speed = 0; return c.dur / shot.rate;
  }

  function update(dt: number, hp: HumanoidPose | null) {
    if (!pose || !clips || !player) return;
    const c = ctx, v = c?.horizSpeed ?? 0, loc = c?.locomotion ?? 'idle', act = rigApi.activity; time += dt;
    enter('walk');
    const sp = ['slide', 'vault', 'roll', 'swim', 'knockdown'].includes(loc) || (c?.knockdownProgress ?? 0) > 0.02;
    const air = loc === 'jump' || loc === 'fall';
    approach('special', sp ? 1 : 0, 14, dt); approach('air', air ? 1 : 0, 12, dt); approach('crouch', c?.crouching ? 1 : 0, 10, dt);
    const cov = c?.cover ?? null, blind = cov?.blind ?? null; approach('cover', cov ? 1 : 0, 10, dt); approach('low', cov?.low ? 1 : 0, 9, dt); approach('blind', blind ? 1 : 0, 18, dt); approach('tilt', c?.lean ?? 0, 10, dt);
    approach('aim', c?.aiming && weapon !== 'unarmed' ? 1 : 0, 16, dt);
    const armedLong = weapon === 'carbine' || weapon === 'shotgun', guarded = Math.max(w.aim, armedLong && !sp ? 0.55 : 0) * (1 - 0.8 * w.cover * (1 - w.aim));
    speed += (v - speed) * (1 - Math.exp(-9 * dt)); approach('move', clamp(v / 0.55, 0, 1), 9, dt);
    // ---- what the body does when it is not going anywhere
    if (act !== lastAct) { if (act !== 'none') w.act *= 0.3; lastAct = act; }
    approach('act', act === 'none' || w.aim > 0.4 || w.special > 0.3 ? 0 : 1, 6, dt);
    const clock = performance.now() / 1000, slot = Math.floor(clock / 6.3 + rigApi.group * 0.37), mine = (slot + rigApi.turn) % 2 === 0, joke = (slot * 7 + rigApi.group) % 9 === 0;
    const pool = act === 'talk' ? (joke ? 'laugh' : mine ? 'talk' : 'listen') : POOLS[act] ? act : 'idle', still = 1 - w.move;
    const upper = (act === 'phone' || act === 'call' || act === 'carry') && v > 0.1; approach('over', upper ? 1 : 0, 6, dt);
    player!.update(pool, dt);
    if (still > 0.004 || w.over > 0.01) player!.sample(body52, pose.hip);
    for (let b = 0; b < N; b++) pose.local[b].copy(body52[b]);
    // ---- walking and running
    ladder = c?.hurt && ladderHurt.length > 1 ? ladderHurt : ladderSound;
    const back = (c?.forwardNorm ?? 1) < -0.12 ? -1 : 1, top = ladder.length - 1; let i = 0; while (i < top - 1 && speed > ladder[i + 1].v) i++;
    const u = smooth((speed - ladder[i].v) / (ladder[i + 1].v - ladder[i].v)), stride = (ladder[i].c.stride * (1 - u) + ladder[i + 1].c.stride * u) * leg * size * Math.max(1, speed / ladder[top].v);
    phase += (back * v * dt) / stride;
    if (w.move > 0.004) {
      let acc = Math.max(still, 1e-3);
      for (const [k, c1] of [[(1 - u) * w.move, ladder[i].c], [u * w.move, ladder[i + 1].c]] as [number, Clip][]) {
        if (k < 0.004) continue;
        sample(c1, phase, tmp, tmpHip, leg, ankle); acc += k; const f = k / acc;
        // phone at the ear or a bag in the hand stay where they are while the legs walk
        for (let b = 0; b < ALL; b++) { const hold = w.over * (b < N ? (act === 'carry' ? (b >= 15 && b <= 17 ? 1 : 0) : isLeg(b) ? 0 : b <= 3 ? 0.3 : act === 'call' && b >= 6 && b <= 9 ? 0.1 : 1) : act === 'phone' || b >= N + 15 ? 1 : 0); body52[b].slerp(tmp[b], f * (1 - hold)); }
        pose.hip.lerp(tmpHip, f);
      }
      for (let b = 0; b < N; b++) pose.local[b].copy(body52[b]);
    }
    // turning while standing: small steps on the spot
    const spin = v < 0.3 && !sp && act === 'none' ? clamp(Math.abs(c?.turnRate ?? 0) / 2.6 - 0.2, 0, 1) : 0; approach('pivot', spin, 9, dt);
    if (w.pivot > 0.02) { phase += dt * (1.1 + w.pivot * 0.5); sample(ladderSound[0].c, phase, tmp, tmpHip, leg, ankle); const k = w.pivot * 0.62 * still; for (let b = 0; b < N; b++) if (isLeg(b)) pose.local[b].slerp(tmp[b], k); pose.hip.lerp(tmpHip, k * 0.6); }
    approach('fight', (c?.fight || c?.block) && !sp ? 1 : 0, 9, dt); approach('block', c?.block && !shot.clip ? 1 : 0, 16, dt);
    if (w.fight > 0.01 && clips.act_box) { sample(clips.act_box, time / clips.act_box.dur, tmp, tmpHip, leg, ankle); const k = w.fight * (1 - w.move); for (let b = 0; b < N; b++) pose.local[b].slerp(tmp[b], isLeg(b) ? k : w.fight * 0.85); tmpHip.x = tmpHip.z = 0; pose.hip.lerp(tmpHip, k); }
    if (guarded > 0.01) { sample(clips.guard, time / clips.guard.dur, tmp, tmpHip, leg, ankle); const k = guarded * (1 - w.move); for (let b = 0; b < N; b++) pose.local[b].slerp(tmp[b], isLeg(b) ? k : guarded * 0.8); pose.hip.lerp(tmpHip, k); }
    const fists = w.fight * (1 - shot.k);
    if (fists > 0.02) {                                            // fists by the chin; crossed in front of the face to block
      pose.fk(); const hd = pose.pos[B.Head].clone(), ch = pose.pos[B.Spine2], f = V[7].set(0, 0, 1).applyQuaternion(Q[7].copy(pose.world[B.Spine2]).multiply(Q[6].copy(stand[B.Spine2]).invert())).setY(0).normalize().clone(), l = new THREE.Vector3(f.z, 0, -f.x), b = w.block, bob = Math.sin(time * 5.2) * 0.012;
      for (const i of [0, 1] as const) {
        const sx = i ? -1 : 1, lead = i ? 0 : 1; V[9].copy(ch).setY(hd.y - 0.1 + b * 0.1 + bob * (i ? 1 : -1)).addScaledVector(f, 0.24 + lead * 0.12 - b * 0.08).addScaledVector(l, sx * (0.11 - b * 0.045));
        pose.reach(i ? B.RightArm : B.LeftArm, V[9], V[11].copy(l).multiplyScalar(sx * (0.45 - b * 0.4)).setY(-1), fists); setHand(i, D1.copy(f).multiplyScalar(0.35 - b * 0.3).addScaledVector(l, -sx * 0.25).setY(1), D2.copy(l).multiplyScalar(-sx).addScaledVector(f, -b), fists);
      }
      if (b > 0.02) { pose.turn(B.Spine1, AX, 0.16 * b); pose.turn(B.Neck, AX, 0.2 * b); }
    }
    oneShot(dt);
    if (sp || w.special > 0.02) { if (hp) special(hp); }
    pose.fk();
    const calm = 1 - w.special;
    // ---- feet stay planted while the hips drop
    if (Math.max(w.crouch, w.low) * calm > 0.02 || (hp && hp.pelvisY < 0.9 && !sp)) {
      const drop = Math.max(w.crouch * 0.36, w.low * 0.5, (c && !sp && hp ? clamp((0.96 - hp.pelvisY) * 0.6, 0, 0.3) : 0)) * calm * restHip;
      const L = pose.pos[B.LeftFoot].clone(), R = pose.pos[B.RightFoot].clone(), qL = pose.world[B.LeftFoot].clone(), qR = pose.world[B.RightFoot].clone();
      pose.hip.y -= drop; pose.hip.z -= drop * 0.25; pose.fk(); pose.turn(B.Spine, AX, drop * 1.1 * (1 - 0.85 * w.low)); pose.turn(B.Neck, AX, -drop * 0.8);
      pose.reach(B.LeftUpLeg, L, V[11].set(0.25, 0, 1)); pose.setWorld(B.LeftFoot, qL); pose.reach(B.RightUpLeg, R, V[11].set(-0.25, 0, 1)); pose.setWorld(B.RightFoot, qR);
    }
    // ---- strafing: legs follow the motion, chest keeps facing forward
    const sideways = Math.abs(c?.strafeNorm ?? 0) > 0.1 && v > 0.4 ? clamp(Math.atan2(c!.strafeNorm, Math.abs(c!.forwardNorm) + 0.05) * back, -1.2, 1.2) : 0;
    approach('hipYaw', sideways * calm, 9, dt); approach('lean', clamp((c?.turnRate ?? 0) * v * 0.012, -0.22, 0.22), 6, dt);
    pose.turn(B.Hips, AY, w.hipYaw * 0.8); pose.turn(B.Hips, AZ, -w.lean); pose.turn(B.Spine1, AY, -w.hipYaw * 0.8);
    pose.turn(B.Spine, AX, (stoop + clamp(c?.accelLean ?? 0, -1, 1) * 0.09) * calm);
    if (Math.abs(w.tilt) > 0.01) { pose.turn(B.Hips, AZ, -w.tilt * 0.35); pose.turn(B.Spine, AZ, -w.tilt * 0.65); pose.turn(B.Neck, AZ, w.tilt * 0.6); }
    // ---- airborne
    if (w.air > 0.02) {
      const up = clamp((c?.verticalVelocity ?? 0) / 6, -1, 1);
      for (const s of ['Left', 'Right']) {
        const sx = s === 'Left' ? 1 : -1, h = pose.pos[B[s + 'UpLeg']];
        pose.reach(B[s + 'UpLeg'], V[9].set(h.x + sx * 0.05, h.y - restHip * (0.70 - 0.10 * up * sx), h.z + (sx > 0 ? 0.26 : -0.20)), V[11].set(0, 0, 1), w.air);
        const a = pose.pos[B[s + 'Arm']]; pose.reach(B[s + 'Arm'], V[9].set(a.x + sx * 0.36, a.y - 0.08 + 0.12 * up, a.z + 0.10 * sx), V[11].set(0, -1, -0.5), w.air * 0.85);
      }
    }
    // ---- head
    approach('look', clamp(hp?.headYaw ?? 0, -0.9, 0.9), 7, dt); approach('lookP', clamp(hp?.headPitch ?? 0, -0.5, 0.5), 7, dt);
    if (!sp) { pose.turn(B.Neck, AY, w.look * 0.4); pose.turn(B.Head, AY, w.look * 0.55); pose.turn(B.Head, AX, w.lookP * 0.6); }
    // ---- activities that need the hands in an exact place
    const a = w.act; phone.visible = (act === 'phone' || act === 'call' || act === 'film') && a > 0.3; bag.visible = act === 'carry';
    if (a > 0.02 && calm > 0.5) {
      const ch = pose.pos[B.Spine2], hd = pose.pos[B.Head];
      if (act === 'handsup') { for (const sx of [1, -1]) { const s = pose.pos[sx > 0 ? B.LeftArm : B.RightArm]; pose.reach(sx > 0 ? B.LeftArm : B.RightArm, V[9].set(s.x + sx * 0.14, hd.y + 0.16 + Math.sin(time * 9 + sx) * 0.008, s.z + 0.06), V[11].set(sx, -0.6, -0.3), a); setHand(sx > 0 ? 0 : 1, D1.set(-sx * 0.12, 1, 0.05), D2.set(0, 0, 1), a); } }
      else if (act === 'call' && w.over > 0.02) pose.reach(B.RightArm, V[9].set(-0.115, 0.045, 0.055).applyQuaternion(pose.world[B.Head]).add(hd), V[11].set(-0.9, -1, 0.3), a * w.over);
      else if (act === 'cower') { pose.turn(B.Neck, AX, 0.35, a); for (const sx of [1, -1]) { pose.reach(sx > 0 ? B.LeftArm : B.RightArm, V[9].copy(pose.pos[B.Head]).add(V[10].set(sx * 0.11, 0.15 + Math.sin(time * 17) * 0.006, 0.03)), V[11].set(sx, 0, 0.7), a); setHand(sx > 0 ? 0 : 1, D1.set(-sx * 0.7, 0.3, -0.6), D2.set(-sx * 0.4, -1, 0), a); } }
      else if (act === 'lean') { pose.turn(B.Hips, AX, -0.13, a); pose.reach(B.RightArm, V[9].set(female ? 0.045 : 0.12, ch.y - 0.06, ch.z + 0.2), V[11].set(-1, -0.6, 0.1), a); pose.reach(B.LeftArm, V[9].set(female ? -0.03 : -0.10, ch.y - 0.01, ch.z + 0.23), V[11].set(1, -0.6, 0.1), a); }
    }
    // ---- pressed against a wall with empty hands: palms on it
    if (w.cover > 0.05 && weapon === 'unarmed' && calm > 0.5) for (const i of [0, 1] as const) { const sx = i ? -1 : 1, h = pose.pos[B.Hips], k = w.cover * (1 - 0.6 * w.move); pose.reach(i ? B.RightArm : B.LeftArm, V[9].set(h.x + sx * 0.36, h.y + 0.1 + 0.2 * w.low, h.z - 0.13), V[11].set(sx, 0.2, -0.4), k); setHand(i, D1.set(sx * 0.35, -1, 0), D2.set(0, 0, -1), k); }
    // ---- weapon
    const armed = weapon !== 'unarmed' && w.special < 0.6 && shot.k < 0.5, long = weapon === 'carbine' || weapon === 'shotgun'; gun.visible = armed && !seated;
    look2(dt, false);
    if (!armed && rigApi.eyes && w.cover < 0.3 && calm > 0.5) { const fs = Math.max(w.fight, shot.name && STRIKES[shot.name.slice(4) as 'jab'] ? shot.k : 0) * (shot.name?.startsWith('act_up') || shot.name?.startsWith('act_roll') ? 0 : 1); if (fs > 0.02) fistsInView(rigApi.eyes, smooth(fs)); }
    if (armed && rigApi.eyes && w.cover * (1 - w.aim) <= 0.3) gunInView(rigApi.eyes, c?.recoil ?? 0, long);
    else if (armed) {
      const k = w.aim, pitch = c?.aimPitch ?? (hp ? clamp(hp.headPitch * 1.2, -0.7, 0.7) : 0), rec = c?.recoil ?? 0, dir = V[8].set(0, Math.sin(-pitch) + rec * 0.05, Math.cos(pitch)).normalize().clone();
      const ready2 = w.cover * (1 - k);
      if (ready2 > 0.3) {
        // ---- in cover: the gun stands upright in front of the chest, or is held out blindly
        const ch = pose.pos[B.Spine2], sh = pose.pos[B.RightArm], turn = V[7].set((cov?.side ?? 1) * 0.28, 0.94, 0.2).normalize().clone(), bl = w.blind, hand = V[9].set(-0.07, ch.y + (long ? -0.12 : 0.06), ch.z + 0.25).clone();
        if (bl > 0.01 && blind) { const o = V[10].set(blind.x, blind.y, blind.z); hand.lerp(blind.over ? V[9].set(sh.x + 0.06, sh.y + 0.46, sh.z - 0.02) : V[9].copy(sh).addScaledVector(o, 0.42).setY(sh.y + 0.08), bl); turn.lerp(o, bl).normalize(); }
        const gx = V[7].set(1, 0, 0).addScaledVector(turn, -turn.x).normalize().clone();
        pose.reach(B.RightArm, hand, V[11].set(-0.8, -1, 0), ready2); setHand(1, D1.copy(turn).addScaledVector(AZ, 0.25), D2.copy(gx), ready2);
        const grip = hand.clone().addScaledVector(turn, long ? 0.3 : -0.02).addScaledVector(gx, 0.06); pose.reach(B.LeftArm, grip, V[11].set(0.8, -1, 0), ready2 * (1 - bl * (long ? 0.4 : 1))); setHand(0, D1.copy(turn).addScaledVector(gx, -0.7), D2.copy(gx).negate(), ready2 * (1 - bl));
        const x = gx, m = new THREE.Matrix4().makeBasis(x, V[10].crossVectors(turn, x), turn); gun.quaternion.copy(pose.world[B.RightHand]).invert().multiply(Q[7].setFromRotationMatrix(m));
      } else if (k > 0.02 || long) {
        const ready = long ? Math.max(k, 0) : k;
        if (long) { pose.turn(B.Spine1, AY, -0.42, 0.35 + 0.65 * k); pose.turn(B.Head, AY, 0.42, 0.35 + 0.65 * k); } else pose.turn(B.Spine1, AY, -0.10, k);
        const ch = pose.pos[B.Spine2], sh = pose.pos[B.RightArm], eye = pose.pos[B.Head].y;
        const aimHand = long ? V[9].set(sh.x + 0.07, sh.y - 0.02, sh.z + 0.30 - rec * 0.07) : V[9].set(-0.055, sh.y + 0.035 + rec * 0.03, sh.z + 0.47 - rec * 0.06);
        aimHand.y -= pitch * 0.4;
        const low = V[10].set(sh.x + 0.05, ch.y - 0.20, ch.z + 0.26), tgt = (long ? low.lerp(aimHand, ready) : aimHand).clone();
        const d = long ? V[7].set(0.55, -0.55, 0.62).normalize().lerp(dir, ready).normalize().clone() : dir;
        pose.reach(B.RightArm, tgt, V[11].set(-0.55, -1, -0.1), long ? 1 : k);
        const hold = long ? 1 : k, gx = V[7].crossVectors(AY, d).normalize().clone();             // gx = the shooter's left
        setHand(1, D1.copy(d).addScaledVector(AY, long ? -0.45 : -0.16), D2.copy(gx), hold);
        const grip = tgt.clone().addScaledVector(d, long ? 0.34 : 0.0).addScaledVector(gx, long ? 0.035 : 0.075); grip.y += long ? 0.0 : -0.035;
        pose.reach(B.LeftArm, grip, V[11].set(0.6, -1, -0.1), hold);
        if (long) setHand(0, D1.copy(d).addScaledVector(gx, -0.55), D2.set(0, 1, 0).addScaledVector(gx, -0.45), hold); else setHand(0, D1.copy(d).addScaledVector(gx, -0.42).addScaledVector(AY, -0.12), D2.copy(gx).negate().addScaledVector(d, -0.25), hold);
        orientGun(long || k > 0.5 ? d : V[7].set(0, -0.92, 0.38).lerp(dir, k).normalize().clone());
      } else orientGun(V[7].copy(pose.pos[B.RightHand]).sub(pose.pos[B.RightForeArm]).normalize().clone());
    }
    // ---- flinch
    {
      const s2 = sway2, n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n; for (let i2 = 0; i2 < n; i2++) { s2.vx += (-150 * s2.x - 15 * s2.vx) * h; s2.vz += (-150 * s2.z - 15 * s2.vz) * h; s2.vy += (-130 * s2.y - 14 * s2.vy) * h; s2.x += s2.vx * h; s2.z += s2.vz * h; s2.y += s2.vy * h; }
      if (Math.abs(s2.x) + Math.abs(s2.z) + Math.abs(s2.y) > 0.003) { const a2 = clamp(s2.z, -0.7, 0.7), b2 = clamp(s2.x, -0.7, 0.7); pose.turn(B.Spine, AX, a2 * 0.5); pose.turn(B.Spine1, AX, a2 * 0.5); pose.turn(B.Spine, AZ, -b2 * 0.5); pose.turn(B.Spine1, AZ, -b2 * 0.5); pose.turn(B.Spine1, AY, clamp(s2.y, -0.8, 0.8)); pose.turn(B.Neck, AX, a2 * 0.5); pose.turn(B.Head, AX, a2 * 0.4); pose.turn(B.Head, AY, clamp(s2.y, -0.8, 0.8) * 0.7); }
    }
    flinchP *= Math.exp(-7 * dt); flinchY *= Math.exp(-7 * dt);
    if (Math.abs(flinchP) + Math.abs(flinchY) > 0.004) { pose.turn(B.Spine1, AX, flinchP); pose.turn(B.Spine1, AY, flinchY); pose.turn(B.Head, AX, -flinchP * 0.6); }
    // ---- fingers and face
    if (detail) {
      let L: HandPose | null = null, R: HandPose | null = null;                // null: the fingers come from the mocap
      if (a > 0.35) { if (act === 'phone' || act === 'call' || act === 'film') R = HAND.phone; else if (act === 'handsup') L = R = HAND.open; else if (act === 'cower') L = R = HAND.flat; else if (act === 'carry') R = HAND.hook; else if (act === 'lean') L = R = HAND.loose; }
      if (w.special > 0.4 || air) L = R = HAND.open;
      if (w.fight > 0.3 || (shot.name && !shot.name.startsWith('act_up') && !shot.name.startsWith('act_roll'))) L = R = HAND.fist; else if (shot.clip) L = R = HAND.open;
      if (armed) { R = HAND.pistol; if (long || w.aim > 0.3 || w.cover > 0.4 || rigApi.eyes) L = w.blind > 0.5 ? HAND.loose : HAND.support; }
      detail.want[0] = L; detail.want[1] = R; detail.talking = (act === 'talk' && mine && !joke) || act === 'call' ? a * (act === 'call' ? 0.8 : 1) : 0; detail.laughing = act === 'talk' && joke ? a : 0; detail.scared = act === 'cower' || act === 'handsup' || (v > 4 && !look.isProtagonist && !look.isPolice && !look.isSwat) ? 1 : 0;
    }
    if (reach[0] || reach[1]) grasp();
    write(dt); finish(dt);
  }

  const rigApi: HumanoidRig = {
    root, bodyScaleGroup, contactShadow, cast, female, activity: 'none', group: seed >> 1, turn: seed & 1, pace: own[1] * (0.94 + rnd(18) * 0.16),
    setMotionContext: (c) => { ctx = c; },
    reach, act: (b, dt, scared = 0) => { seated = false; puppet(b, Math.min(dt, 0.1), scared); },
    joint: (n, out) => { if (!pose) return out.copy(root.position).setY(root.position.y + 1.3); out.copy(pose.pos[B[n]]).multiplyScalar(size * bodyScaleGroup.scale.x).applyAxisAngle(AY, root.rotation.y); return out.add(root.position); },
    eyes: null,
    eye: (out) => {
      if (!pose) return out.copy(root.position).setY(root.position.y + 1.62);
      out.copy(eyeL).multiplyScalar(size * bodyScaleGroup.scale.x);
      if (root.parent && root.parent.type !== 'Scene') { root.updateWorldMatrix(true, false); return root.localToWorld(out); }
      return out.applyAxisAngle(AY, root.rotation.y).add(root.position);
    },
    muzzle: (out) => guns.flash.getWorldPosition(out),
    applyPose: (p, dt) => { seated = false; update(Math.min(dt, 0.1), p); },
    setSeatedPose: (s = 0, d = true, b, f) => { seated = true; feel = f; steer = s; driver = d; bar = b; contactShadow.visible = false; bodyScaleGroup.scale.setScalar(0.88); gun.visible = phone.visible = bag.visible = false; seat(); },
    setWeapon: (id) => { weapon = id; guns.pistol.visible = id === 'pistol'; guns.carbine.visible = id === 'carbine'; guns.shotgun.visible = id === 'shotgun'; guns.flash.position.set(0, id === 'pistol' ? 0.058 : 0.065, id === 'pistol' ? 0.2 : 0.68); },
    triggerMuzzleFlash: () => { flashT = 0.05; guns.flash.visible = true; guns.flash.rotation.z = Math.random() * 6; guns.flash.scale.setScalar((weapon === 'shotgun' ? 1.6 : 0.8 + Math.random() * 0.5) * (rigApi.eyes ? 0.5 : 1)); },
    triggerHitFlinch: (p = -0.34, y = (Math.random() - 0.5) * 0.45) => { flinchP = p; flinchY = y; },
    shove: (x, z, high = 1) => { const a = -root.rotation.y, lx = x * Math.cos(a) + z * Math.sin(a), lz = z * Math.cos(a) - x * Math.sin(a); sway2.vx += lx * 1.9 * high; sway2.vz += lz * 1.9 * high; sway2.vy += (Math.random() < 0.5 ? -1 : 1) * Math.hypot(x, z) * 1.3 * high; },
    play: (n, o) => startShot(n, o?.rate, o?.from, o?.to, o?.fade), get playing() { return shot.name; }, get played() { return shot.t; }, stop: () => { shot.to = Math.min(shot.to, shot.t); },
    travel: (out) => { out.x = gone.x; out.z = gone.z; gone.x = gone.z = 0; },
    fall: (x, y, z, at = P.ShL, v, tone = 1) => { shot.clip = null; shot.name = null; shot.k = 0; if (!body) limp(v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, tone); body?.hit(at, x, y, z); },
    get body() { return body; }, tumble, rise, reset: () => { body = null; shot.clip = null; shot.name = null; shot.k = 0; gone.x = gone.z = 0; Object.assign(sway2, { x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 }); mode = ''; fade = 1; },
    updateMuzzleFlash: (dt) => { if (flashT > 0 && (flashT -= dt) <= 0) guns.flash.visible = false; },
    dispose: () => { disposed = true; if (material) { skin?.users.delete(material); material.dispose(); } root.removeFromParent(); },
  };
  rigApi.setWeapon('unarmed'); gun.visible = false;
  return rigApi;
}
