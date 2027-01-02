import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BARS, dialAngle } from './cockpit';
import { undevelop } from './environment';
import { PlayerLocomotionInput, stepPlayerLocomotion } from './physics';

test('dials run clockwise and stop at both ends', () => {
  assert.ok(dialAngle(0) < dialAngle(0.5) && dialAngle(0.5) < dialAngle(1));
  assert.equal(dialAngle(-1), dialAngle(0)); assert.equal(dialAngle(3), dialAngle(1)); assert.ok(Math.abs(dialAngle(0.5)) < 1e-9);
  assert.ok(BARS.scooter && BARS.triporteur && !BARS.hatch);
});

test('the photographed sky comes out of the tone curve as it went in', () => {
  // the curve of three.js (ACESFilmicToneMapping)
  const I = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], O = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
  const mul = (m: number[][], q: number[]) => m.map((r) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2]), fit = (q: number) => (q * (q + 0.0245786) - 0.000090537) / (q * (0.983729 * q + 0.432951) + 0.238081);
  for (const rgb of [[196, 208, 214], [21, 30, 53], [205, 186, 158]] as [number, number, number][]) for (const e of [0.9, 1.3]) {
    const c = undevelop(rgb, e), o = mul(O, mul(I, [c.r, c.g, c.b].map((q) => (q * e) / 0.6)).map(fit)), out = new THREE.Color(o[0], o[1], o[2]).convertLinearToSRGB();
    [out.r, out.g, out.b].forEach((q, i) => assert.ok(Math.abs(q * 255 - rgb[i]) < 1.5, `${rgb} -> ${q * 255}`));
  }
});

test('seen through the eyes, the body keeps facing the view and walks backwards slower than ahead', () => {
  const walk = (moveX: number, moveZ: number, sprinting: boolean) => {
    const s: PlayerLocomotionInput = { vx: 0, vz: 0, heading: 0, moveX, moveZ, moveMag: 1, camYaw: 0, sprinting, walking: false, crouching: false, aiming: false, strafe: true, inWater: false, grounded: true, rollTimer: 0, slideTimer: 0, vaultTimer: 0, dt: 1 / 60 };
    for (let i = 0; i < 90; i++) { const o = stepPlayerLocomotion(s); s.vx = o.vx; s.vz = o.vz; s.heading = o.heading; }
    return { speed: Math.hypot(s.vx, s.vz), heading: s.heading, vx: s.vx, vz: s.vz };
  };
  const ahead = walk(0, 1, true), back = walk(0, -1, true), side = walk(1, 0, true);
  for (const w of [ahead, back, side]) assert.ok(Math.abs(w.heading) < 0.05, `heading ${w.heading}`);
  assert.ok(ahead.speed > back.speed + 1 && ahead.speed > side.speed + 1); assert.ok(back.vz < -1 && Math.abs(side.vx) > 1);
});
