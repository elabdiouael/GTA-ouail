// node laundry.mjs detail.glb out.json: picks balconies to hang washing on. Finds the front panels of the railings (sheet layer 17) in the finished city.
import fs from 'fs'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }); const d = await io.read(process.argv[2]), out = []; let all = 0;
const at = (m, v) => [0, 1, 2].map((r) => m[r] * v[0] + m[r + 4] * v[1] + m[r + 8] * v[2] + m[r + 12]);
for (const nd of d.getRoot().listNodes()) {
  const m = nd.getMesh(); if (!m) continue; const W = nd.getWorldMatrix();
  for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION'), L = p.getAttribute('TEXCOORD_1'), N = p.getAttribute('NORMAL'), I = p.getIndices(); if (!P || !L || !I) continue;
    for (let k = 0; k < I.getCount(); k += 3) {
      const t = [0, 1, 2].map((q) => I.getScalar(k + q)); if (!t.every((v) => Math.floor(L.getElement(v, [])[0] * 64) === 17)) continue;
      const q = t.map((v) => at(W, P.getElement(v, []))), top = Math.max(...q.map((v) => v[1])), e = q.filter((v) => v[1] > top - 0.05); if (e.length !== 2) continue;
      const len = Math.hypot(e[0][0] - e[1][0], e[0][2] - e[1][2]); if (len < 1.9) continue; all++;
      const n = N.getElement(t[0], []), x = (e[0][0] + e[1][0]) / 2, z = (e[0][2] + e[1][2]) / 2, h = Math.abs(Math.sin(x * 12.9898 + z * 78.233 + top * 3.7) * 43758.5453) % 1; if (h > 0.24) continue;
      out.push([+(x).toFixed(2), +top.toFixed(2), +z.toFixed(2), +Math.atan2(n[0], n[2]).toFixed(3), +len.toFixed(2)]);
    }
  }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out)); console.log('front railings', all, 'with washing', out.length);
