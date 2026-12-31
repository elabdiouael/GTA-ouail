import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public/models/characters');

const MODELS = [
  {
    file: 'protagonist.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
    note: 'Realistic rigged tactical human with Idle, Walk, Run clips',
  },
  {
    file: 'civilian.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb',
    note: 'Realistic rigged civilian character (borrows Walk/Run clips automatically)',
  },
];

async function downloadFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB header received from ${url}`);
  }
  fs.writeFileSync(dest, buf);
  return (buf.length / (1024 * 1024)).toFixed(2);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const item of MODELS) {
    const dest = path.join(OUT_DIR, item.file);
    console.log(`Downloading ${item.file}...`);
    const mb = await downloadFile(item.url, dest);
    console.log(`OK: public/models/characters/${item.file} (${mb} MB) — ${item.note}`);
  }
  console.log('\nDone! Run `npm run dev` to see the 3D GLB characters live.');
}

main().catch((err) => {
  console.error('Download failed:', err.message);
  process.exit(1);
});