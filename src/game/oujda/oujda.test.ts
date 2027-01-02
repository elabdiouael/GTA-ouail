import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { OujdaWorld, setOujda } from './oujdaWorld';
import { readFacades } from './facadeKit';
import { Interiors, LOCKED } from './interiors';
import { readPlants } from './plantField';
import { TRADE } from './trade';
import { advanceTrack, cornerSpeed, trackAt, trackPoint } from '../cityLife';
import { GpsNavigator } from '../gps';
import { clearFraction, collideWorld } from '../worldCollision';
import { MISSIONS, OUJDA_SPAWN, getDistrictAt, groundHeightAt } from '../worldData';

const dir = new URL('../../../public/world/oujda/', import.meta.url);
const inflate = (n: string) => { const b = gunzipSync(readFileSync(new URL(n, dir))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const world = new OujdaWorld(JSON.parse(readFileSync(new URL('city.json', dir), 'utf8')), inflate('surface.bin'));
const g = world.graph, rooms = new Interiors(readFacades(inflate('facades.bin')), inflate('places.bin'), JSON.parse(readFileSync(new URL('rooms.json', dir), 'utf8')));
world.interiors = rooms;
setOujda(world);
const at = (name: string) => world.places.find((p) => p.name.startsWith(name))!;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('every named place can be reached by road from Place du 16 Août', () => {
  for (const p of world.places) assert.ok(g.route(OUJDA_SPAWN.x, OUJDA_SPAWN.z, p.x, p.z), p.name);
});

test('streets are not blocked by buildings', () => {
  const p = { x: 0, z: 0, dx: 0, dz: 0 };
  let blocked = 0, total = 0;
  for (let i = 0; i < g.edges.length; i++) for (let s = 2; s < g.edges[i].len - 2; s += 6) { g.sample(i * 2, s, 0, p); total++; if (world.solids.heightAt(p.x, p.z) > 0) blocked++; }
  assert.ok(blocked / total < 0.001, `${blocked}/${total}`);
});

test('the player starts on open ground, and the map ends before the fields do', () => {
  const { x, z } = OUJDA_SPAWN;
  assert.ok(Math.abs(groundHeightAt(x, z)) < 0.3);
  const c = collideWorld(x, z, 0.4); assert.ok(Math.hypot(c.x - x, c.z - z) < 3);
  assert.ok(x > world.bounds.x0 + 100 && x < world.bounds.x1 - 100);
});

test('gardens are lawn, paths are not, and trunks are solid', () => {
  const big = [...world.file.greens!].sort((a, b) => b.length - a.length)[0]; let lawn = 0, n = 0;
  const x0 = Math.min(...big.filter((_, i) => i % 2 === 0)), x1 = Math.max(...big.filter((_, i) => i % 2 === 0)), z0 = Math.min(...big.filter((_, i) => i % 2)), z1 = Math.max(...big.filter((_, i) => i % 2));
  for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) { n++; if (world.isLawn(x, z)) lawn++; }
  assert.ok(lawn / n > 0.2, `${lawn}/${n}`);
  const [x, z] = world.file.trees.find((t) => world.isLawn(t[0], t[1]) && !world.solids.heightAt(t[0], t[1] + 2))!;
  const c = collideWorld(x + 0.05, z, 0.4); assert.ok(c.hit && Math.hypot(c.x - x, c.z - z) > 0.5);
});

test('nobody walks or sees through a building', () => {
  const b = world.solids.polys.find((q) => q.h > 9 && q.x1 - q.x0 > 14 && q.z1 - q.z0 > 14 && world.solids.heightAt((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) > 0)!;
  const z = (b.z0 + b.z1) / 2;
  assert.ok(clearFraction(b.x0 - 3, 1.5, z, b.x1 + 3, 1.5, z) < 1);
  assert.equal(clearFraction(b.x0 - 3, 200, z, b.x1 + 3, 200, z), 1);
  let x = b.x0 - 2;
  for (let i = 0; i < 400; i++) x = collideWorld(x + 0.1, z, 0.4).x;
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

test('missions start and end near real streets, and places name the district', () => {
  assert.ok(MISSIONS.length >= 5);
  for (const m of MISSIONS) for (const c of m.checkpoints) if (!c.y) assert.ok(g.nearest(c.x, c.z, 80), `${m.id} ${c.x},${c.z}`);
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

test('shops can be walked into from the street and sell what their sign says', () => {
  const seen = new Set<number>(); let tried = 0;
  for (let i = 0; i < rooms.n && seen.size < 15; i += 37) {
    const kind = rooms.room[i]; if (kind > 14 || rooms.depth[i] < 90 || seen.has(kind)) continue;
    const q = rooms.info(i)!, mid = (q.gap[0] + q.gap[1]) / 2, p = rooms.toWorld(i, mid, 1.2, { x: 0, z: 0 }), to = rooms.toWorld(i, mid, -1.2, { x: 0, z: 0 });
    if (world.solids.heightAt(p.x, p.z)) continue;
    let { x, z } = p; const dx = (to.x - p.x) / 60, dz = (to.z - p.z) / 60; rooms.gather(x, z);
    for (let k = 0; k < 60; k++) { const c = collideWorld(x + dx, z + dz, 0.3); x = c.x; z = c.z; }
    tried++; if (rooms.at(x, z) === i) { seen.add(kind); assert.ok(TRADE[kind].price > 0 && Math.abs(groundHeightAt(x, z) - 0.165) < 0.01); }
  }
  assert.equal(seen.size, 15, `only ${[...seen]} of ${tried}`);
});

test('a doorway lets people in however slowly they come', () => {
  let n = 0, stuck = 0;                                     // a tree or a pole right in front of a few of them is fine: people walk around it
  for (let i = 0; i < rooms.n; i += 31) {
    const q = rooms.info(i); if (!q || q.home || rooms.depth[i] < 95) continue;
    const m = (q.gap[0] + q.gap[1]) / 2, p = rooms.toWorld(i, m, 0.7, { x: 0, z: 0 }), to = rooms.toWorld(i, m, -0.9, { x: 0, z: 0 }), L = Math.hypot(to.x - p.x, to.z - p.z);
    if (world.solids.heightAt(p.x, p.z)) continue; let { x, z } = p; rooms.gather(x, z);
    for (let k = 0; k < 90; k++) { const c = collideWorld(x + ((to.x - p.x) / L) * 0.02, z + ((to.z - p.z) / L) * 0.02, 0.42); x = c.x; z = c.z; }
    n++; if (rooms.at(x, z) !== i) stuck++;
  }
  assert.ok(n > 400 && stuck / n < 0.02, `${stuck}/${n}`);
});

test('a front door keeps people out until it is opened, and furniture stays solid', () => {
  let i = 0; while (!(rooms.isDoor(i) && rooms.room[i] !== LOCKED && rooms.depth[i] > 90)) i++;
  const q = rooms.info(i)!, mid = (q.gap[0] + q.gap[1]) / 2, walk = () => {
    let { x, z } = rooms.toWorld(i, mid, 0.9, { x: 0, z: 0 }); const to = rooms.toWorld(i, mid, -1.4, { x: 0, z: 0 }), dx = (to.x - x) / 60, dz = (to.z - z) / 60; rooms.gather(x, z);
    for (let k = 0; k < 60; k++) { const c = collideWorld(x + dx, z + dz, 0.3); x = c.x; z = c.z; } return rooms.at(x, z);
  };
  assert.notEqual(walk(), i);
  const d = rooms.toWorld(i, mid, 0.5, { x: 0, z: 0 }); assert.equal(rooms.doorNear(d.x, d.z), i);
  assert.ok(rooms.toggle(i)); for (let k = 0; k < 40; k++) rooms.step(0.033, d.x, d.z);
  assert.ok(rooms.isOpen(i)); assert.equal(walk(), i);
  for (const [x0, x1, z0, z1] of q.solid) { const c = rooms.toWorld(i, (x0 + x1) / 2, (z0 + z1) / 2, { x: 0, z: 0 }); rooms.gather(c.x, c.z); assert.ok(collideWorld(c.x, c.z, 0.3).hit); }
});

test('plants lie inside the city and shops do not repeat next to each other', () => {
  const p = readPlants(inflate('plants.bin')); assert.ok(p.n > 50000);
  for (let i = 0; i < p.n; i += 97) assert.ok((p.kind[i] & 15) < 10 && p.x[i] / 10 > world.bounds.x0 - 20 && p.x[i] / 10 < world.bounds.x1 + 20);
  let pairs = 0, same = 0; const a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
  for (let i = 0; i < rooms.n; i += 23) { if (rooms.room[i] > 14) continue; rooms.toWorld(i, 1.6, 0, a); for (const k of rooms.around(a.x, a.z, 9)) { if (k === i || rooms.room[k] > 14) continue; rooms.toWorld(k, 1.6, 0, b); if (Math.hypot(a.x - b.x, a.z - b.z) < 3.7) { pairs++; if (rooms.room[k] === rooms.room[i]) same++; } } }
  assert.ok(same / pairs < 0.03, `${same}/${pairs}`);
});
