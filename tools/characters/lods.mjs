// Distant versions of a character, cut from the full mesh without moving a single vertex, so skin and cloth keep their place in the atlas.
// node lods.mjs in.glb out.glb   (after build_people.py, before ../oujda/compress.mjs)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptSimplifier as S } from 'meshoptimizer';
const [, , input, output] = process.argv; await S.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(input), meshes = doc.getRoot().listNodes().filter((n) => n.getMesh()).sort((a, b) => a.getName() < b.getName() ? -1 : 1);
const full = meshes[0].getMesh().listPrimitives()[0], sem = full.listSemantics(), get = (s) => full.getAttribute(s), P = new Float32Array(get('POSITION').getArray()), n = P.length / 3, I = new Uint32Array(full.getIndices().getArray());
const extra = ['NORMAL', 'TEXCOORD_0', 'COLOR_0'].map(get), width = extra.reduce((a, x) => a + x.getElementSize(), 0), A = new Float32Array(n * width), weight = [0.4, 0.4, 0.4, 1.2, 1.2, ...Array(extra[2].getElementSize()).fill(0.3)];
for (let i = 0; i < n; i++) { let o = i * width; for (const x of extra) for (const v of x.getElement(i, [])) A[o++] = v; }
const report = [I.length / 3];
for (const [k, target] of [[1, 2600], [2, 900]]) {
  let [idx] = S.simplifyWithAttributes(I, P, 3, A, width, weight, null, target * 3, 0.06, ['Permissive', 'Prune']);
  const [remap, unique] = S.compactMesh(idx), prim = meshes[k].getMesh().listPrimitives()[0];
  for (const s of sem) {
    const src = get(s), w = src.getElementSize(), from = src.getArray(), to = new from.constructor(unique * w);
    for (let v = 0; v < n; v++) if (remap[v] !== 0xffffffff) for (let j = 0; j < w; j++) to[remap[v] * w + j] = from[v * w + j];
    prim.setAttribute(s, src.clone().setArray(to));
  }
  prim.setIndices(full.getIndices().clone().setArray(unique < 65536 ? new Uint16Array(idx) : idx)); report.push(idx.length / 3);
}
await doc.transform(prune({ keepLeaves: true, keepAttributes: true }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).write(output, doc); console.log(output.split('/').pop(), report.join(' '));
