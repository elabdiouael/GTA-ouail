import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY, tierOf } from './quality';

test('graphics cards land in the right class', () => {
  const a = (n: string) => `ANGLE (${n} Direct3D11 vs_5_0 ps_5_0, D3D11)`;
  for (const g of ['Google SwiftShader', 'Microsoft Basic Render Driver']) assert.equal(tierOf(g), 'software', g);
  for (const g of ['Intel(R) HD Graphics 4000', 'Intel(R) UHD Graphics 620', 'Intel(R) Graphics', 'NVIDIA GeForce GT 730', 'NVIDIA GeForce 940MX', 'NVIDIA GeForce 920M', 'AMD Radeon HD 7500', 'AMD Radeon(TM) R5 Graphics', 'Adreno (TM) 610', 'Mali-G57']) assert.equal(tierOf(a(g)), 'low', g);
  for (const g of ['Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) Vega 8 Graphics', 'NVIDIA GeForce GTX 1050 Ti', 'NVIDIA GeForce GTX 960', 'Adreno (TM) 740', 'Something new']) assert.equal(tierOf(a(g)), 'medium', g);
  for (const g of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1660 SUPER', 'NVIDIA GeForce GTX 1070', 'AMD Radeon RX 580', 'AMD Radeon RX 6600 XT', 'Apple M1', 'Intel(R) Arc(TM) A750 Graphics']) assert.equal(tierOf(a(g)), 'high', g);
  assert.equal(tierOf('Apple M2', true), 'medium', 'tablets heat up');
});

test('every step down costs less', () => {
  const t = [QUALITY.software, QUALITY.low, QUALITY.medium, QUALITY.high];
  for (let i = 1; i < t.length; i++) for (const k of ['pixels', 'shadow', 'layers', 'blocks', 'props', 'parked', 'cars', 'peds', 'traffic'] as const) assert.ok(t[i][k] >= t[i - 1][k], `${k} ${t[i].tier}`);
});
