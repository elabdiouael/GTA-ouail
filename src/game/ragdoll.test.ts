import assert from 'node:assert/strict';
import { test } from 'node:test';
import { P, Ragdoll } from './ragdoll';

/** a person standing at the origin, facing +z */
const standing = (y = 0) => { const a: [number, number, number][] = []; a[P.HipL] = [0.1, 0.95, 0]; a[P.HipR] = [-0.1, 0.95, 0]; a[P.ShL] = [0.17, 1.42, 0]; a[P.ShR] = [-0.17, 1.42, 0]; a[P.Head] = [0, 1.66, 0.03]; a[P.ElL] = [0.24, 1.14, -0.03]; a[P.HaL] = [0.26, 0.88, 0.05]; a[P.ElR] = [-0.24, 1.14, -0.03]; a[P.HaR] = [-0.26, 0.88, 0.05]; a[P.KnL] = [0.11, 0.52, 0.03]; a[P.FoL] = [0.12, 0.1, 0]; a[P.KnR] = [-0.11, 0.52, 0.03]; a[P.FoR] = [-0.12, 0.1, 0]; return a.flatMap(([x, h, z]) => [x, h + y, z]); };
const flat = { floor: () => 0 }, run = (r: Ragdoll, secs: number, w: Parameters<Ragdoll['step']>[1] = flat, each?: () => void) => { for (let t = 0; t < secs; t += 1 / 60) { r.step(1 / 60, w); each?.(); } };
const gap = (r: Ragdoll, a: P, b: P) => Math.hypot(...r.at(a).map((v, i) => v - r.at(b)[i]));

test('a push from the front puts a person on the back, one from behind on the face, and then it lies still', () => {
  for (const [z, up] of [[-3.5, true], [3.5, false]] as const) {
    const r = new Ragdoll(standing(), 0, 0, 0), thigh = gap(r, P.HipL, P.KnL), arm = gap(r, P.ElR, P.HaR); r.hit(P.Head, 0, 0.5, z); r.hit(P.ShL, 0, 0, z); r.hit(P.ShR, 0, 0, z);
    run(r, 5, flat, () => { for (const v of r.p) assert.ok(Number.isFinite(v)); });
    assert.ok(r.asleep, 'comes to rest'); assert.equal(r.faceUp, up); assert.ok(r.at(P.Head)[1] < 0.35 && r.at(P.HipL)[1] < 0.3, 'on the ground'); assert.ok(r.at(P.Head)[2] * z > 0); assert.ok(r.thud > 1.5);
    assert.ok(Math.abs(gap(r, P.HipL, P.KnL) - thigh) < 0.03 && Math.abs(gap(r, P.ElR, P.HaR) - arm) < 0.03, 'bones keep their length');
    for (let i = 0; i < P.Count; i++) assert.ok(r.at(i)[1] > 0.03, 'nothing sinks into the ground');
  }
});
test('being run over throws the body but not into orbit, and steep blows do not tear it apart', () => {
  const r = new Ragdoll(standing(), 0, 0, 0); for (const i of [P.KnL, P.HipR]) r.hit(i, 0, 1.6, 7); let high = 0; run(r, 6, flat, () => { high = Math.max(high, r.at(P.HipL)[1]); });
  const d = r.at(P.HipL)[2]; assert.ok(d > 2 && d < 16, `${d} m`); assert.ok(high < 4); assert.ok(r.asleep); assert.ok(gap(r, P.Head, P.HipL) > 0.5 && gap(r, P.Head, P.HipL) < 0.85);
});
test('walls stop it and kerbs hold it', () => {
  const wall = { floor: (x: number) => (x > 0.2 ? 0.15 : 0), push: (x: number, _y: number, z: number, r: number, out: { x: number; z: number }) => { if (z > -0.6 + r) return false; out.x = x; out.z = -0.6 + r; return true; } };
  const r = new Ragdoll(standing(), 0, 0, -2); r.hit(P.Head, 0, 0, -3); run(r, 5, wall); for (let i = 0; i < P.Count; i++) { assert.ok(r.at(i)[2] > -0.62, 'not through the wall'); assert.ok(r.at(i)[1] > wall.floor(r.at(i)[0]) + 0.02 || Math.abs(r.at(i)[0] - 0.2) < 0.05); }
});
