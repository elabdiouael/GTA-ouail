import fs from 'node:fs';
import path from 'node:path';

const ASSETS = [
  {
    dest: 'public/models/vehicles/ferrari.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb',
    note: 'Studio-grade Ferrari 458 Italia GLB (interior, brake calipers, multi-spoke rims, glass)',
  },
  {
    dest: 'public/models/characters/protagonist.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
    note: 'Rigged tactical character with Idle, Walk, Run animations (re-shaded dark obsidian)',
  },
  {
    dest: 'public/models/characters/civilian.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb',
    note: 'Realistic modern streetwear human character (auto-retargeted Walk/Run)',
  },
];

async function downloadGlb(url, destRel) {
  const destAbs = path.resolve(process.cwd(), destRel);
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB magic header from ${url}`);
  }
  fs.writeFileSync(destAbs, buf);
  return (buf.length / (1024 * 1024)).toFixed(2);
}

async function main() {
  for (const item of ASSETS) {
    console.log(`Downloading ${item.dest}...`);
    const mb = await downloadGlb(item.url, item.dest);
    console.log(`OK: ${item.dest} (${mb} MB) — ${item.note}`);
  }
  console.log('\nAll 3D GLB assets ready! Run `npm run dev`.');
}

main().catch((err) => {
  console.error('Download failed:', err.message);
  process.exit(1);
});