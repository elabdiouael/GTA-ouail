import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { carDecals, skin } from './vehicleDecals';
import { SIGN_COUNT, TRADES, signOf } from './oujda/shopSigns';

/** two walls at x = ±0.9 and a roof at y = 1 */
const box = new THREE.BoxGeometry(1.8, 1, 4).translate(0, 0.5, 0), body = { p: [...box.attributes.position.array], i: [...box.index!.array] };

test('lettering lies on the bodywork', () => {
  assert.ok(Math.abs(skin(body, 0, 1, 0.5, 0.3)! - 0.9) < 1e-6 && Math.abs(skin(body, 0, -1, 0.5, 0.3)! + 0.9) < 1e-6 && Math.abs(skin(body, 1, 1, 0.2, 1)! - 1) < 1e-6);
  assert.equal(skin(body, 0, 1, 3, 0), null);
  const g = carDecals('petit_taxi', body, [new THREE.Box3(new THREE.Vector3(-0.26, 0.4, 2), new THREE.Vector3(0.26, 0.51, 2.01))])!; g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 4; i < P.count; i++) { assert.ok(Math.abs(Math.abs(P.getX(i)) - 0.905) < 1e-5); assert.ok(N.getX(i) * P.getX(i) > 0, 'faces outwards'); }
  assert.ok(N.getZ(0) > 0.9, 'the plate faces forward');
  assert.equal(carDecals('sedan', undefined, []), undefined);
});

test('every shop front has a sign of its own trade', () => {
  const seen = new Set<number>();
  for (let sheet = 9; sheet < 14; sheet++) for (let q = 0; q < 60; q++) for (let seed = 0; seed < 32; seed++) { const s = signOf(sheet, q, seed)!; assert.equal(s.trade, (sheet - 9) * 3 + (q % 3)); assert.ok(s.cell >= 0 && s.cell < SIGN_COUNT); seen.add(s.cell); }
  assert.equal(seen.size, SIGN_COUNT); assert.equal(signOf(14, 0, 0), null); assert.equal(TRADES.length, 15);
});
