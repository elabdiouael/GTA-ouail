// node scans.mjs <poly haven models dir> <out.glb>: scanned street furniture in one file, thinned out, 512 px WebP textures (needs @gltf-transform/*, meshoptimizer, sharp)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, meshopt, mergeDocuments, textureCompress, joinPrimitives, flatten, join } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const [, , SRC, OUT] = process.argv; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
// name: [triangles to keep, texture size, which nodes]
const SET = { metal_trash_can: [3000, 512], utility_box_01: [1800, 512], utility_box_02: [2000, 512], planter_box_01: [1600, 512], trashbag: [1400, 512], outdoor_table_chair_set_01: [5000, 512], plastic_crate_02: [2000, 512], fire_hydrant: [3500, 512], standing_chalkboard_01: [1400, 512],
  exterior_aircon_unit: [1100, 512, /unit$/], planter_box_03: [1500, 512] };
const out = new Document(); out.createBuffer(); const scene = out.createScene();
for (const [name, [tris, size, pick]] of Object.entries(SET)) {
  const d = await io.read(`${SRC}/${name}/${name}.gltf`), count = () => d.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0), 0), was = count();
  for (const m of d.getRoot().listMaterials()) m.setName(name);
  if (pick) for (const n of d.getRoot().listNodes()) if (n.getMesh() && !pick.test(n.getName())) { const m = n.getMesh(); n.dispose(); if (!m.listParents().some((q) => q.propertyType === 'Node')) m.dispose(); }
  await d.transform(flatten(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, tris / was), error: 0.03 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), dedup(), prune());
  const box = d.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => `${n.getName()}@${n.getTranslation().map((x) => x.toFixed(2))}`); console.log(name, was, '->', count(), box.join(' '));
  const holder = out.createNode(name); scene.addChild(holder);
  const map = mergeDocuments(out, d); for (const n of d.getRoot().listScenes()[0].listChildren()) holder.addChild(map.get(n));
}
out.getRoot().listScenes().filter((s) => s !== scene).forEach((s) => s.dispose()); const [b, ...rest] = out.getRoot().listBuffers(); for (const a of out.getRoot().listAccessors()) a.setBuffer(b); rest.forEach((r) => r.dispose());
out.createExtension(EXTTextureWebP).setRequired(true); await out.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' })); await io.write(OUT, out);
