// node tools/pack.mjs in.glb out.glb: meshopt compression for the cockpit and the guns (needs @gltf-transform/{core,extensions,functions}, meshoptimizer)
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, meshopt, weld } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';
const [, , i, o] = process.argv; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }); const d = await io.read(i);
await d.transform(weld(), dedup(), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14 })); await io.write(o, d);
