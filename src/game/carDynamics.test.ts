import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DriveInput, drive, newCarState, suspend } from './carDynamics';
import { VEHICLE_SPECS } from './vehicleModels';
import type { VehicleBrand } from './types';

interface Car { vx: number; vz: number; heading: number; angularVel: number; steerAngle: number; speed: number; x: number; z: number; t: number; gear: number; slide: number; isDrifting?: boolean }
/** drives for `secs` and returns every moment of it */
function ride(brand: VehicleBrand, secs: number, pedal: (t: number, c: Car) => Partial<DriveInput>, v0 = 0, step = 1 / 60) {
  const S = VEHICLE_SPECS[brand], s = newCarState(), log: Car[] = []; let c: Car = { vx: 0, vz: v0, heading: 0, angularVel: 0, steerAngle: 0, speed: v0, x: 0, z: 0, t: 0, gear: 1, slide: 0 };
  for (let t = 0; t < secs; t += step) {
    const o = drive({ ...c, throttle: 0, steerInput: 0, handbrake: false, nitro: false, kind: S.kind, halfL: S.halfL, maxSpeed: S.maxSpeed, accel: S.accel, dt: step, ...pedal(t, c) }, s);
    c = { ...c, ...o, x: c.x + o.vx * step, z: c.z + o.vz * step, t, slide: Math.abs(Math.atan2(o.vx * Math.cos(o.heading) - o.vz * Math.sin(o.heading), Math.abs(o.speed) + 0.01)) }; log.push(c);
  }
  return log;
}
const last = <T,>(l: T[]) => l[l.length - 1], CARS = (Object.keys(VEHICLE_SPECS) as VehicleBrand[]).filter((b) => VEHICLE_SPECS[b].kind !== 'helicopter');

test('every vehicle pulls away, changes up through the gears and comes close to its top speed', () => {
  for (const b of CARS) { const l = ride(b, 60, () => ({ throttle: 1 })), top = last(l); assert.ok(top.speed > VEHICLE_SPECS[b].maxSpeed * 0.82 && top.speed < VEHICLE_SPECS[b].maxSpeed * 1.05, `${b} ${top.speed}`); assert.ok(top.gear >= 5, b); assert.ok(Math.abs(top.x) < 0.5, `${b} runs straight`); }
  const t100 = (b: VehicleBrand) => ride(b, 30, () => ({ throttle: 1 })).find((c) => c.speed > 27.8)!.t;
  assert.ok(t100('bugatti') < 4.5 && t100('hatch') > 7 && t100('hatch') < 13 && t100('van') > t100('hatch'), 'a supercar is quick, a van is not');
});
test('brakes stop a car within a believable distance, and grass is slippery', () => {
  const stop = (grip: number) => ride('hatch', 12, () => ({ throttle: -1, grip }), 27.8).find((c) => c.speed < 0.05)!.z;
  assert.ok(stop(1) > 30 && stop(1) < 50, `${stop(1)} m from 100 km/h`); assert.ok(stop(0.58) > stop(1) * 1.3);
});
test('steering turns the right way, and too much speed pushes the car wide instead of turning it on the spot', () => {
  const radius = (v: number) => { const c = last(ride('sedan', 1.6, () => ({ throttle: 0.3, steerInput: 1 }), v)); assert.ok(c.heading < 0 && c.x < 0, 'right is right'); return Math.abs(c.speed / c.angularVel); };
  assert.ok(radius(5) < 9); assert.ok(radius(24) > 28, 'no hairpins at 85 km/h');
});
test('a hard swerve at speed does not end in a spin', () => {
  for (const b of CARS) { const l = ride(b, 4, (t) => ({ throttle: 0.5, steerInput: t < 0.6 ? 1 : t < 1.2 ? -1 : 0 }), Math.min(28, VEHICLE_SPECS[b].maxSpeed * 0.8)), c = last(l); assert.ok(Math.abs(c.heading) < 1 && Math.abs(c.angularVel) < 0.25 && c.slide < 0.12, `${b} heading ${c.heading} turning ${c.angularVel}`); }
});
test('the handbrake throws the back out and the car can be caught again', () => {
  const l = ride('charger_police', 3.5, (t) => ({ throttle: t < 0.5 ? 0 : 0.5, steerInput: t < 0.6 ? 1 : 0, handbrake: t < 0.5 }), 17);
  assert.ok(l.some((c) => c.isDrifting && c.slide > 0.35)); assert.ok(last(l).slide < 0.15 && Math.abs(last(l).angularVel) < 0.3);
});
test('reverse gear, standing still, and coarse steps', () => {
  const back = last(ride('hatch', 3, () => ({ throttle: -1, steerInput: 1 }))); assert.ok(back.speed < -3 && back.gear === -1 && back.heading > 0.2, 'backing with the wheel to the right swings the nose left');
  const still = last(ride('hatch', 5, () => ({}), 0)); assert.ok(Math.abs(still.speed) < 1e-3 && Math.abs(still.z) < 1e-3);
  const fine = last(ride('sedan', 4, (t) => ({ throttle: 1, steerInput: t > 2 ? 0.5 : 0 }), 8, 1 / 120)), rough = last(ride('sedan', 4, (t) => ({ throttle: 1, steerInput: t > 2 ? 0.5 : 0 }), 8, 1 / 20)); assert.ok(Math.abs(fine.speed - rough.speed) < 1.2 && Math.abs(fine.heading - rough.heading) < 0.15, 'same car at 20 and 120 frames');
});
test('the body leans, dives and climbs a kerb, then settles', () => {
  const s = newCarState(), run = (secs: number, x: number, ground: (x: number, z: number) => number) => { for (let t = 0; t < secs; t += 1 / 60) suspend(s, 'sedan', x, 0, 0, 0.9, 2.2, 4, true, ground, 1 / 60); };
  run(0.1, 0, () => 0); s.ax = -8; run(1, 0, () => 0); assert.ok(s.pitch > 0.02, 'nose down under braking'); s.ax = 0; s.ay = 7; run(1, 0, () => 0); assert.ok(s.roll > 0.02, 'leans out of a left turn');
  s.ay = 0; const kerb = (x: number) => (x > 0.3 ? 0.16 : 0); run(3, 0, kerb); assert.ok(Math.abs(s.y - 0.08) < 0.01 && s.roll > 0.06, 'two wheels up'); run(3, 9, () => 0.5); assert.ok(Math.abs(s.y - 0.5) < 0.01 && Math.abs(s.pitch) + Math.abs(s.roll) < 0.01 && Math.abs(s.vy) < 0.01);
});
