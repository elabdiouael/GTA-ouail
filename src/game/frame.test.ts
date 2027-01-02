import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { View, freeze, nextRatio, steady, updateVisibleMatrices } from './frame';

const at = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).toArray().map((v) => +v.toFixed(3));

test('visible objects end up exactly where three.js puts them', () => {
  const make = () => { const s = new THREE.Scene(), car = new THREE.Group(), body = new THREE.Group(), wheel = new THREE.Object3D(), still = new THREE.Object3D(); wheel.position.set(0.8, 0.3, 1.4); still.position.set(0, 1, 0); s.add(car); car.add(body, still); body.add(wheel); return { s, car, body, wheel, still }; };
  const a = make(), b = make(); freeze(a.still); a.s.matrixAutoUpdate = false;
  for (let i = 0; i < 5; i++) {
    for (const q of [a, b]) { q.car.position.set(i * 3, 0, -i); q.car.rotation.y = i * 0.4; q.body.rotation.z = 0.1 * i; q.wheel.rotation.x = i; }
    a.car.visible = i !== 2;                                     // out of sight for a moment, then back
    updateVisibleMatrices(a.s); b.s.updateMatrixWorld();
    if (i !== 2) for (const k of ['car', 'body', 'wheel', 'still'] as const) { assert.deepEqual(at(a[k]), at(b[k]), `${k} ${i}`); a[k].matrixWorld.elements.forEach((v, j) => assert.ok(Math.abs(v - b[k].matrixWorld.elements[j]) < 1e-9)); }
  }
});

test('the view keeps what is ahead and drops what is behind', () => {
  const c = new THREE.PerspectiveCamera(60, 2, 0.3, 500), v = new View(); c.position.set(10, 2, 10); c.lookAt(10, 2, 60); v.aim(c);
  assert.ok(v.sees(10, 1, 40, 1)); assert.ok(!v.sees(10, 1, 0, 1)); assert.ok(v.sees(10, 1, 9.5, 2), 'half behind the lens'); assert.ok(!v.sees(90, 1, 30, 2));
});

test('resolution goes straight to what fits, and only when pixels are the problem', () => {
  const p = { ratio: 1, floor: 0.5, top: 1 };
  assert.ok(nextRatio({ ...p, avg: 50, work: 3 }, false) < 0.7, 'a big miss is a big step');
  const mild = nextRatio({ ...p, avg: 22, work: 2 }, false); assert.ok(mild > 0.75 && mild < 0.96);
  assert.ok(nextRatio({ ...p, avg: 200, work: 2, ratio: 0.55 }, false) >= 0.5);
  assert.equal(nextRatio({ ...p, avg: 16.6, work: 4, ratio: 0.8 }, false), 0.8); assert.ok(nextRatio({ ...p, avg: 16.6, work: 4, ratio: 0.8 }, true) > 0.8);
});

test('a few long frames do not count as a slow card', () => {
  const t = Array.from({ length: 40 }, (_, i) => (i % 10 === 3 ? 90 : 16.7)); assert.ok(Math.abs(steady(t) - 16.7) < 0.01); assert.ok(steady(t.map((v) => v * 2)) > 33); assert.equal(steady([]), 0);
});
