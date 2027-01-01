import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Cab, V3, doorStep, draggedOut, getIn, getOut, openDoor, pullOut, sitting, wayToDoor, along } from './carScene';
import { GUNS, hitBody, hitCar, pickTarget, scatter, spreadOf, trace } from './combat';
import { BACK, CoverWorld, Edge, coverPoint, findCover, peekFrom, slideCover } from './cover';

const flat = () => 0, steady = { aim: 1, bloom: 0, speed: 0, crouched: false, airborne: false, blind: false };
const ray = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => { const dx = tx - x, dy = ty - y, dz = tz - z, l = Math.hypot(dx, dy, dz); return { x, y, z, dx: dx / l, dy: dy / l, dz: dz / l }; };

test('a bullet hits exactly what the sights are on', () => {
  const man = { x: 0, y: 0, z: 20, tall: 1 };
  assert.equal(hitBody(ray(0, 1.5, 0, 0, 1.64, 20), man)?.zone, 'head'); assert.equal(hitBody(ray(0, 1.5, 0, 0.1, 1.2, 20), man)?.zone, 'body'); assert.equal(hitBody(ray(0, 1.5, 0, 0, 0.5, 20), man)?.zone, 'legs');
  assert.equal(hitBody(ray(0, 1.5, 0, 0.6, 1.2, 20), man), null, 'half a metre beside is a miss'); assert.equal(hitBody(ray(0, 1.5, 0, 0, 2, 20), man), null, 'over the head is a miss');
  assert.equal(hitBody(ray(0, 1.5, 0, 0, 1.64, 20), { ...man, tall: 0.62 }), null, 'crouched under it');
  assert.ok(Math.abs(hitBody(ray(0, 1.2, 0, 0, 1.2, 20), man)!.t - 19.76) < 0.02);
});
test('cars and walls stop bullets, the bonnet can be shot over', () => {
  const car = { x: 0, y: 0, z: 10, heading: 0, halfW: 0.9, halfL: 2.1, top: 1.43 }, cop = { x: 0, y: 0, z: 16, tall: 1 }, go = (y: number, ty: number, wall = 99, x = 0) => trace(ray(x, y, 0, x, ty, 16), 90, wall, [{ ...cop, x }], [car], flat);
  assert.equal(go(1.2, 1.2).kind, 'car'); assert.equal(go(1.75, 1.64).kind, 'person'); assert.equal(go(1.75, 1.64, 5).kind, 'wall'); assert.equal(go(1.2, 1.2, 99, 1.6).kind, 'person');
  assert.ok(Math.abs(hitCar(ray(0, 0.6, 0, 0, 0.6, 16), car) - 7.9) < 0.01); assert.ok(hitCar(ray(5, 0.6, 10, 0, 0.6, 10), { ...car, heading: Math.PI / 2 }) > 2.8);
  const down = trace(ray(0, 1.5, 0, 0, 0, 5), 90, 99, [], [], flat); assert.equal(down.kind, 'ground'); assert.ok(Math.abs(down.t - Math.hypot(1.5, 5)) < 0.05);
});
test('the crosshair tells the truth about the spread', () => {
  const p = GUNS.pistol, a = spreadOf(p, steady);
  assert.ok(a < 0.004 && spreadOf(p, { ...steady, aim: 0 }) > a * 8 && spreadOf(p, { ...steady, speed: 6 }) > a && spreadOf(p, { ...steady, crouched: true }) < a && spreadOf(p, { ...steady, blind: true }) > 0.07);
  for (let i = 0; i < 200; i++) { const [x, y, z] = scatter(0.3, -0.2, Math.sqrt(1 - 0.13), 0.05, (i % 20) / 20, i / 200), dot = x * 0.3 - y * 0.2 + z * Math.sqrt(1 - 0.13); assert.ok(Math.acos(Math.min(1, dot)) <= 0.0501); assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9); }
});
test('raising the gun settles on the nearest threat in view, never through a wall', () => {
  const eye = { x: 0, y: 1.6, z: 0 }, people = [{ x: 1, y: 0, z: 12, tall: 1 }, { x: -1.6, y: 0, z: 12, tall: 1, threat: true }, { x: 0, y: 0, z: -5, tall: 1 }];
  const t = pickTarget(eye, 0, 0, people, 0.34, 60, () => true)!; assert.equal(t.index, 1); assert.ok(Math.abs(t.yaw - Math.atan2(-1.6, 12)) < 1e-9);
  assert.equal(pickTarget(eye, 0, 0, people, 0.34, 60, (i) => i !== 1)!.index, 0); assert.equal(pickTarget(eye, 0, 0, people, 0.34, 60, () => false), null); assert.equal(pickTarget(eye, 1.5, 0, people, 0.2, 60, () => true), null);
});

// ------------------------------------------------------------------ cover
/** solid rectangles as a little world */
const world = (boxes: [number, number, number, number, number][]): CoverWorld => ({
  edges: (x, z, r) => boxes.flatMap(([x0, z0, x1, z1, top]) => ([[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]] as const).map(([ax, az, bx, bz]): Edge => ({ ax, az, bx, bz, top, car: -1 }))).filter((e) => { const ex = e.bx - e.ax, ez = e.bz - e.az, t = Math.max(0, Math.min(1, ((x - e.ax) * ex + (z - e.az) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - e.ax - ex * t, z - e.az - ez * t) <= r; }),
  free: (x, z) => !boxes.some(([x0, z0, x1, z1]) => x > x0 - 0.24 && x < x1 + 0.24 && z > z0 - 0.24 && z < z1 + 0.24),
});
test('cover is found on the near side, and only within reach', () => {
  const w = world([[0, 0, 10, 4, 6]]), c = findCover(w, 5, -1.5, 0, 1, 2.5)!; assert.ok(c); const p = coverPoint(c, { x: 0, z: 0 });
  assert.ok(Math.abs(p.z + BACK) < 1e-9 && Math.abs(p.x - 5) < 1e-9); assert.equal(c.nz, -1); assert.equal(c.low, false); assert.equal(c.corner, 0);
  assert.equal(findCover(w, 5, -4, 0, 1, 2.5), null); assert.equal(findCover(world([[0, 0, 10, 4, 0.4]]), 5, -1, 0, 1, 2.5), null, 'a kerb is no cover');
});
test('sliding stops at a corner, opens the view there, and goes on along a second house', () => {
  const w = world([[0, 0, 10, 4, 6]]), c = findCover(w, 8, -1, 0, 1, 2)!, to10 = c.tx > 0 ? 1 : -1; for (let i = 0; i < 200; i++) slideCover(w, c, 0.04 * to10);
  const p = coverPoint(c, { x: 0, z: 0 }); assert.ok(p.x > 9.6 && p.x < 10); assert.equal(c.corner, to10);
  const step = { x: 0, z: 0 }; assert.equal(peekFrom(c, 0, 1, step), 'corner'); assert.ok(p.x + step.x > 10.2 && w.free(p.x + step.x + 0.1, p.z + step.z)); assert.equal(peekFrom(c, 0, -1, step), 'none');
  const row = world([[0, 0, 10, 4, 6], [10.1, 0, 20, 4, 5]]), d = findCover(row, 8, -1, 0, 1, 2)!; for (let i = 0; i < 200; i++) slideCover(row, d, 0.04 * (d.tx * (d.side === 0 as never ? 1 : 1) > 0 ? 1 : -1));
  assert.ok(coverPoint(d, { x: 0, z: 0 }).x > 14, 'terraced houses are one wall');
  const nook = world([[0, 0, 10, 4, 6], [10, -5, 14, 4, 6]]), e = findCover(nook, 8, -1, 0, 1, 2)!; for (let i = 0; i < 200; i++) slideCover(nook, e, 0.04 * (e.tx > 0 ? 1 : -1)); assert.equal(e.corner, 0, 'nothing to lean round in an inside corner'); assert.ok(nook.free(coverPoint(e, { x: 0, z: 0 }).x, -BACK));
});
test('low cover is shot over, from the middle', () => { const c = findCover(world([[0, 0, 4.2, 1.8, 1.43]]), 2, -1, 0, 1, 2)!, s = { x: 0, z: 0 }; assert.ok(c.low); assert.equal(peekFrom(c, 0, 1, s), 'over'); });

// ------------------------------------------------------------------ people and cars
const cabs: Record<string, Cab> = { hatch: { seat: [0.36, 0.5, 0.08], halfW: 0.87, ground: 0.12, door: [0.9, 0.82, 0.08] }, scooter: { seat: [0, 0.62, -0.28], halfW: 0.36, ground: 0, door: null }, van: { seat: [0.42, 0.84, 0.98], halfW: 0.96, ground: 0, door: null }, low: { seat: [0.4, 0.2, 0], halfW: 1.01, ground: 0, door: [1.05, 0.7, -0.2] } };
const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
test('getting in starts at the door and ends in the seat; getting out is the way back', () => {
  for (const [n, c] of Object.entries(cabs)) {
    const d = doorStep(c), sit = sitting(c);
    assert.ok(far(getIn(c, 1).hip, sit.hip) < 1e-6 && far(getOut(c, 0).hip, sit.hip) < 1e-6, n); assert.ok(Math.abs(getIn(c, 1).face) < 1e-6 && Math.abs(getIn(c, 1).pitch - sit.pitch) < 1e-6);
    for (let i = 0; i < 2; i++) { assert.ok(far(getIn(c, 1).feet[i], sit.feet[i]) < 1e-6, n); assert.ok(far(getIn(c, 1).hands[i]!, sit.hands[i]!) < 1e-6, n); }
    assert.ok(Math.hypot(getIn(c, 0).hip[0] - d[0], getIn(c, 0).hip[2] - d[2]) < 0.01 && Math.hypot(pullOut(c, 1).hip[0] - d[0], pullOut(c, 1).hip[2] - d[2]) < 0.06); assert.ok(openDoor(c, 1).hands[0]);
  }
});
test('nobody teleports, sinks into the road or stands on their head during a scene', () => {
  for (const [n, c] of Object.entries(cabs)) for (const [name, f, end, dur] of [['in', (p: number) => getIn(c, p), 1, 0.95], ['out', (p: number) => getOut(c, p), 1, 0.85], ['yield', (p: number) => getOut(c, p, true), 1, 1], ['pull', (p: number) => pullOut(c, p), 1, 1.25], ['dragged', (p: number) => draggedOut(c, p), 2, 1.25]] as const) {
    let last = f(0); const dt = 1 / 120;
    for (let t = dt; t / dur <= end; t += dt) {
      const b = f(t / dur); assert.ok(far(b.hip, last.hip) / dt < 5.5, `${n} ${name} hips ${t.toFixed(2)}`); assert.ok(b.hip[1] > c.ground + 0.25); assert.ok(Math.abs(b.pitch) < 1.5);
      for (let i = 0; i < 2; i++) { assert.ok(far(b.feet[i], last.feet[i]) / dt < 14, `${n} ${name} foot ${i} ${t.toFixed(2)} ${(far(b.feet[i], last.feet[i]) / dt).toFixed(1)}`); assert.ok(b.feet[i][1] >= Math.min(c.ground, c.seat[1] - 0.2)); const h = b.hands[i], g = last.hands[i]; if (h && g) assert.ok(far(h, g) / dt < 14, `${n} ${name} hand ${i} ${t.toFixed(2)}`); }
      last = b;
    }
  }
});
test('the way to the door goes round the car, not through it', () => {
  for (const [x0, z0] of [[-3, 0], [-2, 2], [0, 5], [0.3, -5], [3, 1]]) {
    let x = x0, z = z0, n = 0; const door = doorStep(cabs.hatch);
    for (; n < 900 && Math.hypot(door[0] - x, door[2] - z) > 0.2; n++) { const [wx, wz] = wayToDoor(x, z, 0.87, 2, door), d = Math.hypot(wx - x, wz - z) || 1; x += ((wx - x) / d) * 0.04; z += ((wz - z) / d) * 0.04; assert.ok(Math.abs(x) > 0.87 || Math.abs(z) > 2, `${x0},${z0} at ${x.toFixed(2)},${z.toFixed(2)}`); }
    assert.ok(n < 400, `${x0},${z0}: ${n}`);
  }
});
test('curves pass through their keys without overshooting', () => { const k = [[0, 0], [0.3, 1], [0.6, 1], [1, 0]]; for (const [t, v] of k) assert.ok(Math.abs(along(k, t)[0] - v) < 1e-9); for (let t = 0; t <= 1; t += 0.01) { const v = along(k, t)[0]; assert.ok(v >= -1e-9 && v <= 1 + 1e-9); } });
