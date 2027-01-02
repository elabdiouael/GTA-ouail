import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { HAND, PersonDetail } from './peopleDetail';
import { CIVILIANS, parseClips } from './peopleRig';

const PEOPLE = 'public/models/people/';

function glbNodes(file: string): string[] {
  const b = readFileSync(PEOPLE + file), len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString()).nodes.map((n: { name: string }) => n.name);
}

const FINGERS = ['Left', 'Right'].flatMap((s) => ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((k) => `${s}Hand${f}${k}`)));

/** a body with a head and two hands, and a clip that keeps every finger straight */
function dummy() {
  const body = new THREE.Group(), head = new THREE.Object3D(), bones: THREE.Object3D[] = []; head.position.set(0, 1.6, 0); body.add(head);
  for (const n of FINGERS) { const b = new THREE.Object3D(), k = +n.slice(-1); b.name = n; b.position.set(0, k === 1 ? 0.09 : 0.03, 0); (k === 1 ? body : bones[bones.length - 1]).add(b); bones.push(b); }
  const sway = new THREE.Vector3(), clip = Array.from({ length: 52 }, () => new THREE.Quaternion());
  return { body, sway, clip, detail: new PersonDetail(body, bones, sway, 1), q: new THREE.Quaternion(), headPos: head.position };
}

test('everybody in the cast is on disk: bones for fingers and face, three levels of detail, textures for every quality', () => {
  const files = readdirSync(PEOPLE), all = new Set<string>([...CIVILIANS, 'hero', 'police', 'policewoman', 'swat']);
  assert.deepEqual(new Set(files.filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))), all);
  for (const n of all) {
    const names = new Set(glbNodes(`${n}.glb`));
    for (const b of [...FINGERS, 'Jaw', 'LeftEye', 'RightEye', 'LeftLid', 'RightLid', 'LeftLip', 'RightLip', 'LeftBrow', 'RightBrow', `${n}_lod0`, `${n}_lod1`, `${n}_lod2`]) assert.ok(names.has(b), `${n} ${b}`);
    for (const t of ['c0', 'c1', 'c2', 'n0', 'n1']) assert.ok(files.includes(`${n}_${t}.webp`), `${n}_${t}`);
  }
});

test('motion capture: unit rotations, closed loops and walks that cover ground', () => {
  const b = readFileSync(PEOPLE + 'clips.bin'), clips = parseClips(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  assert.ok(Object.keys(clips).length >= 85);
  for (const [n, c] of Object.entries(clips)) {
    for (const [q, w] of [[c.q, 22], [c.fingers, 30]] as [Int16Array | null, number][]) if (q) {
      for (let i = 0; i < q.length; i += 4 * 37) { const l = Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) / 32767; assert.ok(Math.abs(l - 1) < 0.01, `${n} ${l}`); }
      const last = q.length - w * 4; for (let k = 0; n !== 'guard' && !/^act_(?!box)/.test(n) && w === 22 && k < w * 4; k += 4) { const d = Math.abs(q[k] * q[last + k] + q[k + 1] * q[last + k + 1] + q[k + 2] * q[last + k + 2] + q[k + 3] * q[last + k + 3]) / 32767 ** 2; assert.ok(d > 0.985, `${n} bone ${k / 4} jumps at the seam: ${d}`); }
    }
    if (/_(walk|run)_/.test(n)) assert.ok(c.stride / c.dur > 0.6 && c.low > 0.1, n); else if (!n.startsWith('act_')) assert.ok(c.low > 0.08 && c.low < 0.16, n);
  }
  for (const [g, names] of [['m', ['walk_slow_01', 'walk_neutral_02', 'run_neutral_01', 'run_fast_01']], ['f', ['walk_slow_01', 'walk_neutral_02', 'run_neutral_01']]] as const) for (let i = 1; i < names.length; i++) { const v = (x: string) => clips[`${g}_${x}`].stride / clips[`${g}_${x}`].dur; assert.ok(v(names[i]) > v(names[i - 1]), names[i]); }
});

test('fingers follow the clip, move independently and close into a fist', () => {
  const d = dummy(); const bend = (n: string) => 2 * Math.acos(Math.min(1, Math.abs(d.body.getObjectByName(n)!.quaternion.w))), run = () => { for (let i = 0; i < 60; i++) d.detail.update(1 / 30, d.clip, d.q, d.headPos); };
  d.clip[22 + FINGERS.indexOf('RightHandIndex2')].setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.7); run();
  assert.ok(Math.abs(bend('RightHandIndex2') - 0.7) < 1e-3 && bend('RightHandRing2') < 1e-3, 'mocap');
  d.detail.want[1] = HAND.point; run();
  assert.ok(bend('RightHandRing2') - bend('RightHandIndex2') > 0.8, 'pointing: index straight, ring curled');
  d.detail.want[1] = HAND.fist; run(); assert.ok(bend('RightHandIndex2') > 1.3);
  d.detail.want[1] = null; run(); assert.ok(Math.abs(bend('RightHandIndex2') - 0.7) < 0.02, 'lets go again');
});

test('hair swings when running and turning, and survives teleports', () => {
  const d = dummy(); let most = 0;
  for (let i = 0; i < 900; i++) {
    const t = i / 30, dt = i % 7 ? 1 / 30 : 0.12;                      // uneven frames, as for people further away
    d.body.position.x += Math.sin(t) * 6 * dt; d.body.position.z += 5 * dt; d.body.rotation.y = Math.sin(t * 2) * 2; if (i === 450) d.body.position.x += 300;
    d.detail.update(dt, d.clip, d.q, d.headPos); const l = d.sway.length(); assert.ok(Number.isFinite(l) && l <= 0.046); most = Math.max(most, l);
  }
  assert.ok(most > 0.005, 'hair must actually move');
});
