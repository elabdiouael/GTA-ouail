// What is written on a car: number plates for all of them, the lettering of the police and the taxis. One texture, one draw call per car.
import * as THREE from 'three';

interface Paint { p: number[]; i: number[] }
/** place in the sheet, in cells of 256 × 64 (x, y, wide, high) */
type Cell = [number, number, number, number];
const W = 1024, H = 512, PLATES = 16, AR = '"Noto Naskh Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif';
const TEXT: Record<string, Cell> = { police: [0, 4, 2, 2], petit: [2, 4, 2, 2], grand: [0, 6, 2, 2], hood: [2, 6, 2, 2] };

let material: THREE.MeshStandardMaterial | null = null;
function sheet(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; x.textAlign = 'center'; x.textBaseline = 'middle';
  const letters = ['أ', 'ب', 'د', 'ه', 'و'];
  for (let n = 0; n < PLATES; n++) {
    const X = (n % 4) * 256, Y = Math.floor(n / 4) * 64; x.save(); x.translate(X, Y);
    x.fillStyle = '#f1f0ea'; x.fillRect(0, 0, 256, 64); x.strokeStyle = '#15161a'; x.lineWidth = 4; x.strokeRect(4, 4, 248, 56);
    x.fillStyle = '#15161a'; x.fillRect(146, 6, 3, 52); x.fillRect(196, 6, 3, 52);
    x.font = `bold 42px Arial, sans-serif`; x.fillText(String(10342 + n * 4177), 76, 34, 126); x.fillText('48', 224, 34); x.font = `bold 38px ${AR}`; x.fillText(letters[n % 5], 172, 32); x.restore();
  }
  const words = (cell: Cell, lines: [string, number, number, string][]) => { for (const [t, y, px, col] of lines) { x.font = `bold ${px}px ${/[؀-ۿ]/.test(t) ? AR : 'Arial, sans-serif'}`; x.fillStyle = col; x.fillText(t, cell[0] * 256 + cell[2] * 128, cell[1] * 64 + y, cell[2] * 256 - 24); } };
  words(TEXT.police, [['POLICE', 36, 62, '#14307e'], ['الأمن الوطني', 94, 50, '#14307e']]);
  words(TEXT.hood, [['POLICE', 36, 66, '#14307e'], ['الشرطة', 94, 52, '#14307e']]);
  words(TEXT.petit, [['PETIT TAXI', 36, 54, '#f6f2e6'], ['طاكسي صغير', 94, 48, '#f6f2e6']]);
  words(TEXT.grand, [['GRAND TAXI', 36, 54, '#1b1c20'], ['طاكسي كبير', 94, 48, '#1b1c20']]);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function decalMaterial(): THREE.MeshStandardMaterial {
  return (material ??= new THREE.MeshStandardMaterial({ name: 'vehicle_decal', map: sheet(), transparent: true, roughness: 0.4, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }));
}

/** Where the blank plates of a model are: one box in front, one behind. */
export function plateBoxes(m: THREE.Mesh): THREE.Box3[] {
  const P = m.geometry.attributes.position, v = new THREE.Vector3(), front = new THREE.Box3(), back = new THREE.Box3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); (v.z > 0 ? front : back).expandByPoint(v); }
  return [front, back].filter((b) => !b.isEmpty());
}

/** Outermost point of the body along an axis (0 = from the side, 1 = from above) over the point (a, b) of the other two. */
export function skin(body: Paint, axis: 0 | 1, sign: number, a: number, b: number): number | null {
  const u = axis === 0 ? 1 : 0, { p, i } = body; let best: number | null = null;
  for (let k = 0; k < i.length; k += 3) {
    const A = i[k] * 3, B = i[k + 1] * 3, C = i[k + 2] * 3, ax = p[A + u], az = p[A + 2], bx = p[B + u] - ax, bz = p[B + 2] - az, cx = p[C + u] - ax, cz = p[C + 2] - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-9) continue;
    const px = a - ax, pz = b - az, s = (px * cz - cx * pz) / d, t = (bx * pz - px * bz) / d; if (s < 0 || t < 0 || s + t > 1) continue;
    const h = p[A + axis] + (p[B + axis] - p[A + axis]) * s + (p[C + axis] - p[A + axis]) * t; if (best === null || h * sign > best * sign) best = h;
  }
  return best;
}

export function carDecals(file: string, body: Paint | undefined, plates: THREE.Box3[]): THREE.BufferGeometry | undefined {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  /** `at(s, t)` gives the point for s along the text and t upwards */
  const grid = (cell: Cell, nx: number, ny: number, n: [number, number, number], at: (s: number, t: number) => [number, number, number]) => {
    const o = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const s = i / nx, t = j / ny; pos.push(...at(s, t)); nor.push(...n); uv.push((cell[0] + s * cell[2]) / 4, 1 - (cell[1] + (1 - t) * cell[3]) / 8); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = o + j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  };
  let n = 0; for (const ch of file) n = (n * 31 + ch.charCodeAt(0)) % PLATES;
  for (const b of plates) {
    const f = b.max.z > 0 ? 1 : -1, z = f > 0 ? b.max.z + 0.004 : b.min.z - 0.004, cx = (b.min.x + b.max.x) / 2, w = (b.max.x - b.min.x) / 2;
    grid([n % 4, Math.floor(n / 4), 1, 1], 1, 1, [0, 0, f], (s, t) => [cx + (s - 0.5) * 2 * w * f, b.min.y + (b.max.y - b.min.y) * t, z]);
  }
  if (body) {
    const side = (cell: Cell, z0: number, z1: number, y0: number, y1: number) => {
      for (const sd of [1, -1]) grid(cell, 6, 3, [sd, 0, 0], (s, t) => { const z = sd > 0 ? z1 + (z0 - z1) * s : z0 + (z1 - z0) * s, y = y0 + (y1 - y0) * t; return [(skin(body, 0, sd, y, z) ?? 0) + 0.005 * sd, y, z]; });
    };
    if (file === 'charger_police') { side(TEXT.police, -0.98, -0.14, 0.70, 0.91); grid(TEXT.hood, 6, 4, [0, 1, 0], (s, t) => { const x = (s - 0.5) * 0.95, z = 1.78 - 0.42 * t; return [x, (skin(body, 1, 1, x, z) ?? 0) + 0.006, z]; }); }
    if (file === 'petit_taxi') side(TEXT.petit, -0.88, -0.10, 0.62, 0.815);
    if (file === 'grand_taxi') side(TEXT.grand, -0.95, -0.14, 0.64, 0.84);
  }
  if (!idx.length) return undefined;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
