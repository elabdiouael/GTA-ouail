import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BRIDGE, OujdaWorld, bridgeDeck, setOujda } from './oujdaWorld';
import { addSolarisRoads, advanceTrack, cornerSpeed, trackAt, trackPoint } from '../cityLife';
import { GpsNavigator } from '../gps';
import { clearFraction, collideWorld } from '../worldCollision';
import { MISSIONS, OUJDA_SPAWN, getDistrictAt, groundHeightAt } from '../worldData';

const dir = new URL('../../../public/world/oujda/', import.meta.url);
const raw = gunzipSync(readFileSync(new URL('surface.bin', dir)));
const world = new OujdaWorld(JSON.parse(readFileSync(new URL('city.json', dir), 'utf8')), raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
const g = world.graph, solaris = addSolarisRoads(g);
g.addEdge(solaris.south, world.bridgeNode, [0, 288], { width: 14, speed: 17, name: 'Route de Saïdia', big: true });
setOujda(world);
const at = (name: string) => world.places.find((p) => p.name.startsWith(name))!;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('every named place can be reached by road from Place du 16 Août', () => {
  for (const p of world.places) assert.ok(g.route(OUJDA_SPAWN.x, OUJDA_SPAWN.z, p.x, p.z), p.name);
});

test('Solaris and Oujda are joined over the bridge', () => {
  const r = g.route(0, 20, at('Gare').x, at('Gare').z)!;
  assert.ok(r && r.length > 2000);
  assert.ok(r.pts.some((v, i) => i % 2 === 1 && v > 600) && r.steps.some((s) => s.name === 'Route de Saïdia'));
});

test('streets are not blocked by buildings', () => {
  const p = { x: 0, z: 0, dx: 0, dz: 0 };
  let blocked = 0, total = 0;
  for (let i = 0; i < solaris.firstEdge; i++) for (let s = 2; s < g.edges[i].len - 2; s += 6) { g.sample(i * 2, s, 0, p); total++; if (world.solids.heightAt(p.x, p.z) > 0) blocked++; }
  assert.ok(blocked / total < 0.001, `${blocked}/${total}`);
});

test('ground is walkable at the spawn, high on the bridge, and under water in the sea', () => {
  assert.ok(groundHeightAt(OUJDA_SPAWN.x, OUJDA_SPAWN.z) > -0.1);
  const mid = (BRIDGE.z0 + BRIDGE.z1) / 2;
  assert.ok(Math.abs(groundHeightAt(0, mid) - bridgeDeck(mid)) < 0.01 && bridgeDeck(mid) > 9);
  assert.ok(groundHeightAt(60, mid) < -2);
  assert.ok(groundHeightAt(0, mid, -1.6) < -2, 'a swimmer passes under the deck');
});

test('nobody walks or sees through a building', () => {
  const b = world.solids.polys.find((q) => q.h > 9 && q.x1 - q.x0 > 14 && q.z1 - q.z0 > 14 && world.solids.heightAt((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) > 0)!;
  const z = (b.z0 + b.z1) / 2;
  assert.ok(clearFraction(b.x0 - 3, 1.5, z, b.x1 + 3, 1.5, z) < 1);
  assert.equal(clearFraction(b.x0 - 3, 200, z, b.x1 + 3, 200, z), 1);
  let x = b.x0 - 2;
  for (let i = 0; i < 400; i++) x = collideWorld([], x + 0.1, z, 0.4).x;
  assert.ok(x < b.x1);
});

test('traffic stays on the road for ten minutes', () => {
  const t = trackAt(g, OUJDA_SPAWN.x, OUJDA_SPAWN.z, 0, rnd, 0)!, p = { x: 0, z: 0, dx: 0, dz: 0 };
  let last: { x: number; z: number } | null = null;
  for (let i = 0; i < 6000; i++) {
    assert.ok(advanceTrack(g, t, 1, rnd, 0));
    trackPoint(g, t, 0, p);
    if (last) assert.ok(Math.hypot(p.x - last.x, p.z - last.z) < 14, `jump at step ${i}`);
    last = { x: p.x, z: p.z };
  }
  assert.ok(cornerSpeed(14, 1.4) < cornerSpeed(14, 0.2));
});

test('GPS counts down, announces turns and reroutes after a wrong turn', () => {
  const nav = new GpsNavigator(), goal = at('Gare'), p = { x: 0, z: 0, dx: 0, dz: 0 };
  nav.setTarget(goal.x, goal.z, true);
  nav.update(g, OUJDA_SPAWN.x, OUJDA_SPAWN.z, 1);
  const first = nav.snapshot(10)!;
  assert.ok(first.distanceM > 300 && first.custom && first.street.length > 0);
  nav.ahead(150, p);
  nav.update(g, p.x, p.z, 0.1);
  assert.ok(Math.abs(first.distanceM - nav.snapshot(10)!.distanceM - 150) < 12);
  const away = at('Bab Sidi');
  nav.update(g, away.x, away.z, 2); nav.update(g, away.x, away.z, 2);
  assert.ok(nav.offRoute < 26 && Math.abs(nav.route!.pts[0] - away.x) < 60);
});

test('Oujda missions start and end near real streets, and places name the district', () => {
  const list = MISSIONS.filter((m) => m.checkpoints.some((c) => c.z > 600));
  assert.equal(list.length, 3);
  for (const m of list) for (const c of m.checkpoints) if (c.z > 600) assert.ok(g.nearest(c.x, c.z, 80), `${m.id} ${c.x},${c.z}`);
  assert.match(getDistrictAt(OUJDA_SPAWN.x, OUJDA_SPAWN.z).name, /16 Août/);
});

test("the Stade d'Honneur has a lawn pitch and terraces that can be climbed row by row", () => {
  const stand = world.file.stands![1], [cx, cz] = stand.c, mid = Math.floor(stand.line.length / 4) * 2;
  assert.ok(world.isLawn(cx, cz) && groundHeightAt(cx, cz) < 0.2);
  const x = stand.line[mid], z = stand.line[mid + 1], d = Math.hypot(x - cx, z - cz), ux = (x - cx) / d, uz = (z - cz) / d;
  let last = 0, top = 0;
  for (let s = 0.5; s < stand.depth * 0.9; s += 0.4) {
    const h = world.heightAt(x + ux * s, z + uz * s);
    assert.ok(h >= last - 1e-6 && h - (last || stand.base) < stand.rise * 1.6, `step at ${s}: ${last} -> ${h}`);
    last = h; top = Math.max(top, h);
  }
  assert.ok(top > stand.rise * stand.rows * 0.7);
});
