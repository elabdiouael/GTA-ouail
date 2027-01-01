// node tools/characters/textures.mjs <work dir> <out dir> [names]  — atlases of build_people.py -> WebP in three sizes (needs sharp)
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
const [, , work, out, only] = process.argv; sharp.concurrency(1);
const names = only ? only.split(',') : readdirSync(work).filter((f) => f.endsWith('_c.png')).map((f) => f.slice(0, -6));
for (const n of names) {
  // colour and mask are resized apart: resizing RGBA would weigh the colour by the mask
  const src = `${work}/${n}_c.png`;
  for (const [k, size, q] of [[2, 2048, 86], [1, 1024, 84], [0, 512, 80]]) {
    const rgb = await sharp(src).removeAlpha().resize(size, size, { kernel: 'lanczos3' }).raw().toBuffer(), a = await sharp(src).extractChannel(3).resize(size, size).raw().toBuffer();
    await sharp(rgb, { raw: { width: size, height: size, channels: 3 } }).joinChannel(a, { raw: { width: size, height: size, channels: 1 } }).webp({ quality: q, alphaQuality: 90, effort: 4 }).toFile(`${out}/${n}_c${k}.webp`);
  }
  for (const [k, size] of [[1, 1024], [0, 512]]) await sharp(`${work}/${n}_n.png`).resize(size, size).webp({ quality: 86, effort: 4 }).toFile(`${out}/${n}_n${k}.webp`);
}
