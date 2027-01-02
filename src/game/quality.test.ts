import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY, tierOf } from './quality';
import { hazeFor } from './realismPipeline';

test('graphics cards land in the right class', () => {
  const a = (n: string) => `ANGLE (${n} Direct3D11 vs_5_0 ps_5_0, D3D11)`;
  for (const g of ['Google SwiftShader', 'Microsoft Basic Render Driver']) assert.equal(tierOf(g), 'software', g);
  for (const g of ['Intel(R) HD Graphics 4000', 'Intel(R) UHD Graphics 620', 'Intel(R) Graphics', 'NVIDIA GeForce GT 730', 'NVIDIA GeForce 940MX', 'NVIDIA GeForce 920M', 'AMD Radeon HD 7500', 'AMD Radeon(TM) R5 Graphics', 'Adreno (TM) 610', 'Mali-G57', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) Vega 8 Graphics']) assert.equal(tierOf(a(g)), 'low', g);
  for (const g of ['NVIDIA GeForce GTX 1050 Ti', 'NVIDIA GeForce GTX 960', 'Adreno (TM) 740', 'Something new']) assert.equal(tierOf(a(g)), 'medium', g);
  for (const g of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1660 SUPER', 'NVIDIA GeForce GTX 1070', 'AMD Radeon RX 580', 'AMD Radeon RX 6600 XT', 'Apple M1', 'Intel(R) Arc(TM) A750 Graphics']) assert.equal(tierOf(a(g)), 'high', g);
  for (const g of ['Apple M2', 'Adreno (TM) 830', 'Mali-G720-Immortalis MC12', 'Apple GPU', 'Adreno (TM) 619', 'Adreno (TM) 710', 'Mali-G57 MC2', 'PowerVR Rogue GE8320', 'Xclipse 920', 'ANGLE (Google SwiftShader)'.replace('Google SwiftShader', 'Samsung')]) assert.equal(tierOf(g, true), 'low', g);
});

test('every step down costs less', () => {
  const t = [QUALITY.mini, QUALITY.low, QUALITY.medium, QUALITY.high];
  for (let i = 1; i < t.length; i++) for (const k of ['pixels', 'shadow', 'layers', 'blocks', 'props', 'parked', 'cars', 'peds', 'traffic'] as const) assert.ok(t[i][k] >= t[i - 1][k], `${k} ${t[i].tier}`);
});

test('no class ever draws a blurry picture, and what it leaves out is lost in the haze', () => {
  for (const q of Object.values(QUALITY)) { if (q.tier !== 'software') assert.ok(q.minRatio >= 0.7, q.tier); const k = hazeFor(q, 0.0008); assert.ok(1 - Math.exp(-((k * q.blocks) ** 2)) > 0.7, q.tier); }
});
