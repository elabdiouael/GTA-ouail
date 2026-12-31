import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { HAND, PersonDetail } from './peopleDetail';

const PEOPLE = 'public/models/people/';

function glbNodes(file: string): string[] {
  const b = readFileSync(PEOPLE + file), len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString()).nodes.map((n: { name: string }) => n.name);
}

/** a body with a head, one hanging hair chain and a right hand */
function dummy() {
  const body = new THREE.Group(), head = new THREE.Object3D(), hand = new THREE.Object3D(); head.position.set(0, 1.6, 0); hand.position.set(-0.3, 0.9, 0); body.add(head, hand);
  let parent: THREE.Object3D = head;
  for (let k = 0; k < 3; k++) { const b = new THREE.Object3D(); b.name = `Hair0_${k}`; b.position.set(0, k ? -0.09 : 0, k ? 0 : -0.1); parent.add(b); parent = b; }
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) { let p: THREE.Object3D = hand; for (let k = 1; k < 4; k++) { const b = new THREE.Object3D(); b.name = `RightHand${f}${k}`; b.position.set(0, k === 1 ? 0.09 : 0.03, 0); p.add(b); p = b; } }
  const sway = new THREE.Vector3();
  return { body, sway, detail: new PersonDetail(body, [], sway, 1), q: new THREE.Quaternion(), headPos: head.position, chest: new THREE.Vector3(0, 1.35, 0) };
}

test('every character has separate finger, jaw, eye and lid bones and a far model', () => {
  const files = readdirSync(PEOPLE).filter((f) => f.endsWith('.glb')); assert.equal(files.length, 19);
  for (const f of files) {
    const names = new Set(glbNodes(f));
    for (const s of ['Left', 'Right']) { for (const g of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (const k of [1, 2, 3]) assert.ok(names.has(`${s}Hand${g}${k}`), `${f} ${s} ${g}${k}`); assert.ok(names.has(`${s}Eye`) && names.has(`${s}Lid`), f); }
    assert.ok(names.has('Jaw') && [...names].some((n) => n.endsWith('_far')), f);
  }
});

test('fingers move independently and close into a fist', () => {
  const d = dummy(); const bend = (n: string) => 2 * Math.acos(Math.min(1, Math.abs(d.body.getObjectByName(n)!.quaternion.w)));
  d.detail.want[1] = HAND.point; for (let i = 0; i < 60; i++) d.detail.update(1 / 30, d.q, d.headPos, d.chest);
  assert.ok(bend('RightHandRing2') - bend('RightHandIndex2') > 0.8, 'pointing: index straight, ring curled');
  d.detail.want[1] = HAND.fist; for (let i = 0; i < 60; i++) d.detail.update(1 / 30, d.q, d.headPos, d.chest);
  assert.ok(bend('RightHandIndex2') > 1.3);
});

test('hair swings when running and turning, never flips over the face, survives teleports', () => {
  const d = dummy(); let most = 0; const chain = [0, 1, 2].map((k) => d.body.getObjectByName(`Hair0_${k}`)!);
  for (let i = 0; i < 900; i++) {
    const t = i / 30, dt = i % 7 ? 1 / 30 : 0.12;                      // uneven frames, as for people further away
    d.body.position.x += Math.sin(t) * 6 * dt; d.body.position.z += 5 * dt; d.body.rotation.y = Math.sin(t * 2) * 2; if (i === 450) d.body.position.x += 300;
    d.detail.update(dt, d.q, d.headPos, d.chest);
    for (const b of chain) { const a = 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w))); assert.ok(Number.isFinite(a) && a < 1.25, `angle ${a} at ${i}`); most = Math.max(most, a); }
    assert.ok(d.sway.length() <= 0.046);
  }
  assert.ok(most > 0.05, 'hair must actually move');
});
