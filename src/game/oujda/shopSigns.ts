// Shop signs: the facades carry one name per trade, and too small to read on phones. These boards hang over them, each shop with its own name.
import * as THREE from 'three';
import { Facades, wallsNear } from './facadeKit';

/** Sign board of each of the fifteen shop fronts, in metres from the left edge of its bay (tools/oujda/facade_models.py), with its colours and names. */
interface Trade { at: [number, number, number, number, number]; ground: string; ink: string; names: [string, string][] }
export const TRADES: Trade[] = [
  { at: [0.2, 3, 2.82, 3.4, 0.12], ground: '#6a3d20', ink: '#fbdc92', names: [['مخبزة البركة', 'Boulangerie El Baraka'], ['مخبزة السنابل', 'Boulangerie Sanabil'], ['فرن الحومة', 'Four du Quartier'], ['مخبزة الأطلس', 'Boulangerie Atlas'], ['خبز الدار', 'Khobz Dar']] },
  { at: [0.25, 2.95, 2.8, 3.42, 0.1], ground: '#1d3c2f', ink: '#f0cd74', names: [['مقهى زيري', 'Café Ziri'], ['مقهى الساعة', "Café de l'Horloge"], ['مقهى الأصدقاء', 'Café des Amis'], ['مقهى أنكاد', 'Café Angad'], ['مقهى الزيتونة', 'Café Zitouna']] },
  { at: [0.2, 2.5, 2.94, 3.56, 0.095], ground: '#f0f4f1', ink: '#0d7a45', names: [['صيدلية الأمل', 'Pharmacie Al Amal'], ['صيدلية الشفاء', 'Pharmacie Chifa'], ['صيدلية المدينة', 'Pharmacie Médina'], ['صيدلية النور', 'Pharmacie Ennour']] },
  { at: [0.02, 3.18, 2.52, 3.68, 0.26], ground: '#1450b0', ink: '#ffffff', names: [['هواتف الشرق', 'Téléboutique Oriental'], ['عالم الهاتف', 'Phone World'], ['إصلاح الهواتف', 'Répar Mobile'], ['هواتف السلام', 'Salam Telecom']] },
  { at: [0.08, 3.12, 2.86, 3.6, 0.08], ground: '#f4bd24', ink: '#b5161a', names: [['مواد غذائية', 'Épicerie Lazaret'], ['بقالة الحي', 'Épicerie du Quartier'], ['حانوت مول الحومة', 'Hanout El Houma'], ['مواد غذائية النجاح', 'Alimentation Najah'], ['بقالة البركة', 'Alimentation Baraka'], ['مواد غذائية الوفاء', 'Alimentation El Wafa']] },
  { at: [0.55, 2.65, 2.72, 3.28, 0.12], ground: '#1a181b', ink: '#efe3c6', names: [['صالون الحلاقة', 'Coiffure Salon'], ['حلاق الأناقة', 'Coiffure Élégance'], ['حلاق الشباب', 'Barber Chabab'], ['صالون رضا', 'Salon Réda']] },
  { at: [0.3, 2.9, 3.06, 3.62, 0.09], ground: '#74163e', ink: '#fbe0b4', names: [['الأثواب الأندلسية', 'Tissus Andalous'], ['قفطان الأميرة', 'Caftan Amira'], ['أثواب الحرير', 'Tissus El Harir'], ['دار القفطان', 'Dar Caftan']] },
  { at: [0.05, 3.15, 2.72, 3.5, 0.2], ground: '#1b1517', ink: '#ff9a3a', names: [['سناك أنكاد', 'Snack Angad'], ['شوارما الساحة', 'Chawarma Saha'], ['سناك العائلة', 'Snack La Famille'], ['بيتزا وجدة', 'Pizza Oujda'], ['مشويات الريف', 'Grillades du Rif']] },
  { at: [0.2, 3, 2.76, 3.4, 0.1], ground: '#efe5cb', ink: '#1b3868', names: [['مكتبة المسيرة', 'Librairie El Massira'], ['مكتبة العلم', 'Librairie El Ilm'], ['مكتبة ووراقة النجاح', 'Papeterie Najah'], ['مكتبة القدس', 'Librairie Al Qods']] },
  { at: [0.5, 2.7, 2.78, 3.4, 0.07], ground: '#1c1a1e', ink: '#f2c560', names: [['مجوهرات وجدة', 'Bijouterie Oujda'], ['مجوهرات الياقوت', 'Bijouterie Yaqout'], ['مجوهرات الهلال', 'Bijouterie El Hilal'], ['ذهب المدينة', 'Or de la Médina']] },
  { at: [0.3, 2.9, 2.84, 3.5, 0.1], ground: '#fbeee6', ink: '#a93f58', names: [['حلويات كران', 'Pâtisserie Karane'], ['حلويات الياسمين', 'Pâtisserie Yasmine'], ['حلويات العيد', 'Pâtisserie El Aïd'], ['حلويات السعادة', 'Pâtisserie Saada']] },
  { at: [0.1, 3.1, 2.86, 3.56, 0.06], ground: '#454e54', ink: '#fbcd3e', names: [['عقاقير', 'Quincaillerie'], ['عقاقير النجارين', 'Droguerie Nejjarine'], ['مواد البناء الشرق', 'Matériaux Oriental'], ['أدوات الكهرباء', 'Électricité Générale']] },
  { at: [0.6, 2.6, 2.94, 3.34, 0.08], ground: '#764826', ink: '#fbe09a', names: [['عطارة السوق', 'Épices du Souk'], ['عطارة الحاج', 'Épices El Haj'], ['أعشاب وتوابل', 'Herbes & Épices'], ['عطارة باب سيدي', 'Épices Bab Sidi']] },
  { at: [0.5, 2.7, 3, 3.44, 0.08], ground: '#5e351d', ink: '#f8d898', names: [['بلغة وجلد', 'Babouches & Cuir'], ['الصناعة التقليدية', 'Artisanat Oujdi'], ['بلغة فاسية', 'Babouches de Fès'], ['دار الجلد', 'Dar El Jeld']] },
  { at: [0.4, 2.8, 2.98, 3.54, 0.13], ground: '#2c2e32', ink: '#ffffff', names: [['أحذية رياضية', 'Chaussures Sport'], ['أحذية المدينة', 'Chaussures Médina'], ['عالم الأحذية', 'Univers Chaussures'], ['أحذية الأمير', 'Chaussures El Amir']] },
];
const COLS = 4, FIRST: number[] = []; let total = 0; for (const t of TRADES) { FIRST.push(total); total += t.names.length; }
export const SIGN_COUNT = total; const ROWS = Math.ceil(total / COLS);
/** Which sign hangs over bay `q` of a wall; null where there is no shop. */
export function signOf(sheet: number, q: number, seed: number): { trade: number; cell: number } | null {
  if (sheet < 9 || sheet > 13) return null;
  const trade = (sheet - 9) * 3 + (q % 3); return { trade, cell: FIRST[trade] + (Math.floor(q / 3) * 7 + seed * 3 + q) % TRADES[trade].names.length };
}

function sheet(width: number, aniso: number): THREE.Texture {
  const w = width / COLS, h = Math.round(w / 4.4), c = document.createElement('canvas'); c.width = width; c.height = h * ROWS;
  const x = c.getContext('2d')!, AR = '"Noto Naskh Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif', FR = '"Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  TRADES.forEach((t, k) => t.names.forEach(([ar, fr], i) => {
    const n = FIRST[k] + i; x.save(); x.translate((n % COLS) * w, Math.floor(n / COLS) * h); x.beginPath(); x.rect(0, 0, w, h); x.clip();
    const g = x.createLinearGradient(0, 0, 0, h); x.fillStyle = t.ground; x.fillRect(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.16)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = t.ink; x.lineWidth = h * 0.025; if (i % 2 === 0) x.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    const put = (text: string, font: string, px: number, y: number) => { x.font = `bold ${px}px ${font}`; const k2 = Math.min(1, (w * 0.9) / x.measureText(text).width); x.font = `bold ${px * k2}px ${font}`; x.fillStyle = 'rgba(0,0,0,.35)'; x.fillText(text, w / 2 + h * 0.015, y + h * 0.02); x.fillStyle = t.ink; x.fillText(text, w / 2, y); };
    put(ar, AR, h * 0.46, h * 0.36); put(fr, FR, h * 0.27, h * 0.77);
    x.restore();
  }));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; return tex;
}

export class ShopSigns {
  readonly mesh: THREE.InstancedMesh;
  private cell: THREE.InstancedBufferAttribute; private x = 1e9; private z = 1e9;
  constructor(private f: Facades, private reach: number, private max: number, lite: boolean, aniso: number, night: { value: number }) {
    const g = new THREE.PlaneGeometry(1, 1); this.cell = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); g.setAttribute('aCell', this.cell);
    const map = sheet(lite ? 1536 : 2048, aniso), m = lite ? new THREE.MeshLambertMaterial({ map, name: 'shop_signs' }) : new THREE.MeshStandardMaterial({ map, roughness: 0.55, name: 'shop_signs' });
    m.onBeforeCompile = (s) => {                                // after dark the boards are lit
      s.uniforms.uNight = night;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vec2(aCell.x, ${ROWS - 1}.0 - aCell.y) + uv) / vec2(${COLS}.0, ${ROWS}.0);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uNight * 1.3;');
    };
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.receiveShadow = true; this.mesh.raycast = () => {}; this.mesh.name = 'shop_signs';
  }
  update(x: number, z: number) {
    if (Math.hypot(x - this.x, z - this.z) < 12) return; this.x = x; this.z = z;
    const f = this.f, found: { d: number; w: number; b: number }[] = [], R2 = this.reach ** 2;
    for (const w of wallsNear(f, x, z, this.reach)) {
      if (f.sheet[w] < 9 || f.sheet[w] > 13) continue; const dx = f.ex[w] - f.ax[w], dz = f.ez[w] - f.az[w], n = f.bays[w]; if ((x - f.ax[w]) * -dz + (z - f.az[w]) * dx < 0) continue;
      for (let b = 0; b < n; b++) { const t = (b + 0.5) / n, d = (f.ax[w] + dx * t - x) ** 2 + (f.az[w] + dz * t - z) ** 2; if (d < R2) found.push({ d, w, b }); }
    }
    if (found.length > this.max) { found.sort((a, b) => a.d - b.d); found.length = this.max; }
    const M = this.mesh.instanceMatrix.array as Float32Array, C = this.cell.array as Float32Array;
    found.forEach(({ w, b }, i) => {
      const s = signOf(f.sheet[w], f.first[w] + b, f.seed[w])!, [x0, x1, y0, y1, out] = TRADES[s.trade].at, dx = f.ex[w] - f.ax[w], dz = f.ez[w] - f.az[w], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, bay = len / f.bays[w], k = bay / 3.2, sy = f.storey[w] / 4, mid = b * bay + ((x0 + x1) / 2) * k, o = i * 16, off = out + 0.025;
      M.fill(0, o, o + 16); M[o] = ux * (x1 - x0) * k; M[o + 2] = uz * (x1 - x0) * k; M[o + 5] = (y1 - y0) * sy; M[o + 8] = -uz; M[o + 10] = ux;
      M[o + 12] = f.ax[w] + ux * mid - uz * off; M[o + 13] = f.y[w] + ((y0 + y1) / 2) * sy; M[o + 14] = f.az[w] + uz * mid + ux * off; M[o + 15] = 1;
      C[i * 2] = s.cell % COLS; C[i * 2 + 1] = Math.floor(s.cell / COLS);
    });
    this.mesh.count = found.length; this.mesh.instanceMatrix.needsUpdate = true; this.cell.needsUpdate = true;
  }
}
