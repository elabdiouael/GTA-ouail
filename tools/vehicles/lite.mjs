// node tools/vehicles/lite.mjs in.glb out.glb ratio — far-away copy of a detailed car (needs @gltf-transform/{core,extensions,functions}, meshoptimizer, draco3dgltf)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
const [, , input, output, ratio = '0.1'] = process.argv;
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);
for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'KHR_draco_mesh_compression') e.dispose();
const count = () => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0), before = count();
// split normals would stop every collapse: drop them, simplify the bare shape, then give each corner the normal it had before
const prims = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()), key = (P, i) => P.getElement(i, []).map((x) => x.toFixed(5)).join(), before_ = new Map();
for (const p of prims()) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), map = new Map(); for (let i = 0; i < P.getCount(); i++) { const k = key(P, i); map.has(k) || map.set(k, []); map.get(k).push(N.getElement(i, [])); } before_.set(p, map);
  for (const s of p.listSemantics()) if (s !== 'POSITION') p.setAttribute(s, null);
}
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.006, lockBorder: false }), weld());
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
for (const p of prims()) {
  const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), map = before_.get(p), pos = [], nor = [], idx = [], seen = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const t = [I[i], I[i + 1], I[i + 2]]; const [a, b, c] = t.map((i) => P.getElement(i, [])), u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...q); if (L < 1e-12) continue;
    const at = t.map((i) => map.get(key(P, i)) ?? [q]), face = q.map((x) => x / L);
    t.forEach((v, j) => { let best = null, d = 0.2; for (const x of at[j]) { const e = dot(x, face); if (e > d) { d = e; best = x; } } const n = best ?? face, k = v + '|' + n.map((x) => x.toFixed(2)).join(); if (!seen.has(k)) { seen.set(k, pos.length / 3); pos.push(...P.getElement(v, [])); nor.push(...n); } idx.push(seen.get(k)); });
  }
  const buf = doc.getRoot().listBuffers()[0], acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  p.setAttribute('POSITION', acc('VEC3', new Float32Array(pos))); p.setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))); p.setIndices(acc('SCALAR', new Uint32Array(idx)));
}
await doc.transform(dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14 }));
await io.write(output, doc); console.log(before, '->', count());
