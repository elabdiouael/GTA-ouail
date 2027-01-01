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
// split normals would stop every collapse: drop them, simplify the bare shape, then make smooth ones
const prims = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
for (const p of prims()) for (const s of p.listSemantics()) if (s !== 'POSITION') p.setAttribute(s, null);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.02, lockBorder: false }), weld());
for (const p of prims()) {
  const P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), n = new Float32Array(P.getCount() * 3), v = (i) => P.getElement(i, []);
  for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [v(I[i]), v(I[i + 1]), v(I[i + 2])], u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const k of [I[i], I[i + 1], I[i + 2]]) for (let j = 0; j < 3; j++) n[k * 3 + j] += q[j]; }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(doc.getRoot().listBuffers()[0]));
}
await doc.transform(dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14 }));
await io.write(output, doc); console.log(before, '->', count());
