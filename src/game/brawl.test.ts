import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brawler, isKick, lunge, nextBlow, reachOf, swing } from './brawl';
import { accuracy, along, Officer, station, View } from './officer';

const dice = (s: number) => () => ((s = (s * 16807) % 2147483647) % 100000) / 100000;
test('a series of blows ends with a kick, and far away only a kick reaches', () => {
  for (const r of [0, 0.4, 0.9]) { const c = [0, 1, 2, 3].map((i) => nextBlow(i, 0.9, 0, r)); assert.ok(!isKick(c[0]) && !isKick(c[1]) && !isKick(c[2]) && isKick(c[3])); assert.ok(isKick(nextBlow(0, 2.4, 0, r)) && isKick(nextBlow(0, 1, 7, r))); }
});
test('the lunge brings the blow to the right distance at the right time', () => {
  for (const [b, d0] of [['cross', 1.4], ['frontkick', 2.2], ['jab', 0.5]] as const) { const s = swing(b, 0.4, 0.8); let d: number = d0; while (s.t < s.at) { d -= lunge(s, d) * (1 / 120); s.t += 1 / 120; } assert.ok(Math.abs(d - reachOf(b)) < 0.15, `${b} ${d}`); }
});
test('somebody who fights back comes closer, hits, covers up, and gives in or calms down', () => {
  const b = new Brawler(0.6, dice(7)); let d = 5, hits = 0, guard = 0;
  for (let t = 0; t < 30; t += 1 / 30) { const w = b.think(1 / 30, { dist: d, danger: t % 3 < 0.4, health: 1, turn: true, over: false }); assert.equal(w.quit, 'no'); d = Math.max(0.6, d - w.ahead / 30); if (w.blow) { hits++; assert.ok(d < 1.8 && !w.guard); } if (w.guard) guard++; }
  assert.ok(hits > 8 && hits < 45, `${hits} blows`); assert.ok(guard > 20); assert.ok(d < 1.5);
  const second = new Brawler(0.5, dice(3)); for (let t = 0; t < 10; t += 1 / 30) assert.equal(second.think(1 / 30, { dist: 1.2, danger: false, health: 1, turn: false, over: false }).blow, null, 'waits for his turn');
  let fled = 0; for (let i = 0; i < 60; i++) { const c = new Brawler(0.3, dice(i + 11)); if (c.think(0.03, { dist: 1, danger: false, health: 0.2, turn: true, over: false }).quit === 'flee') fled++; } assert.ok(fled > 25 && fled < 60);
  let calm = false; for (let t = 0; t < 4; t += 0.1) calm ||= b.think(0.1, { dist: 1.5, danger: false, health: 1, turn: true, over: true }).quit === 'calm'; assert.ok(calm);
});
const view = (o: Partial<View> = {}): View => ({ dist: 14, sees: true, lost: 0, arrest: false, covered: false, low: false, flight: 0, stars: 3, ...o });
test('officers run up, shoot in bursts, reload and duck behind a car meanwhile', () => {
  const o = new Officer(false, dice(5)); assert.equal(o.think(0.03, view({ dist: 60 })).mode, 'run'); let shots = 0, longest = 0, run = 0, last = -9, ducked = 0, reloads = 0, was = 0;
  for (let t = 0; t < 40; t += 1 / 30) { const r = o.think(1 / 30, view({ covered: true, low: true })); if (r.fire) { shots++; assert.ok(!r.crouch && r.aim); run = t - last < 0.5 ? run + 1 : 1; longest = Math.max(longest, run); last = t; } if (r.crouch) ducked++; if (o.reload > 0 && was <= 0) reloads++; was = o.reload; assert.equal(r.speed, 0); }
  assert.ok(shots > 15 && shots < 90, `${shots}`); assert.ok(longest <= 3); assert.ok(reloads >= 1); assert.ok(ducked > 200);
});
test('they arrest who gives up, tackle who runs, and search when he is gone', () => {
  const o = new Officer(false, dice(5)); assert.equal(o.think(0.03, view({ arrest: true, dist: 1 })).speed, 0); assert.ok(o.think(0.03, view({ arrest: true, dist: 1.6, flight: 6 })).tackle); assert.ok(!o.think(0.03, view({ arrest: true, dist: 1.6, flight: 6 })).tackle, 'not twice in a row');
  const s = o.think(0.03, view({ sees: false, lost: 5 })); assert.ok(s.mode === 'search' && !s.fire && s.speed < 3); for (let t = 0; t < 5; t += 0.03) assert.ok(!o.think(0.03, view({ sees: false, lost: 1 })).fire, 'no shots through walls');
});
test('bullets, routes and places', () => {
  assert.ok(accuracy(true, 8, 0, 1, 1) > accuracy(false, 30, 7, 1, 1) * 3); assert.equal(accuracy(true, 5, 0, 0, 2), 0);
  const r = [0, 0, 10, 0, 10, 10]; let p = along(r, 2, 1, 4); assert.ok(Math.abs(p.x - 6) < 1e-6 && p.z === 0 && Math.abs(p.left - 18) < 1e-6); p = along(r, 9, 0, 4); assert.ok(Math.abs(p.x - 10) < 1e-6 && Math.abs(p.z - 3) < 1e-6); p = along(r, 10, 9.5, 4); assert.ok(p.x === 10 && p.z === 10);
  const a = station(0, 3, 0, 10), b = station(2, 3, 0, 10), m = station(1, 3, 0, 10); assert.ok(Math.abs(a.x + b.x) < 1e-6 && m.z > 9.9 && Math.hypot(a.x - b.x, a.z - b.z) > 10);
});
