/** Shared drawing of the world map (Solaris, bridge, Oujda) for the radar and the GPS screen. */
import { SOLARIS_EW, SOLARIS_NS } from './cityLife';
import { BRIDGE, OujdaWorld, oujda } from './oujda/oujdaWorld';

export interface MapView { cx: number; cz: number; scale: number; w: number; h: number }
export const MAP_BOUNDS = { x0: -1600, z0: -560, x1: 1600, z1: 3520 };
const SEA = '#0e283b', LAND = '#252e3a', BLOCK = '#39434f', ROAD = '#68778c', BIG = '#93a1b4', PARK = '#2e4a37';

const seen = (v: MapView, x0: number, z0: number, x1: number, z1: number) =>
  (x1 - v.cx) * v.scale > -v.w / 2 && (x0 - v.cx) * v.scale < v.w / 2 && (z1 - v.cz) * v.scale > -v.h / 2 && (z0 - v.cz) * v.scale < v.h / 2;

/** Draws the static map; the context must already map world metres to pixels. */
function paint(c: CanvasRenderingContext2D, city: OujdaWorld | null, v: MapView) {
  const R = (col: string, x: number, z: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, z, w, h); };
  if (seen(v, -480, -560, 340, 330)) {
    R(LAND, -470, -540, 795, 860); R('#473128', -470, -540, 795, 290); R('#807051', -160, 280, 485, 45); R('#807051', 285, -220, 45, 540);
    R(SEA, -214, -240, 44, 500); R('#4a4339', -76, 12, 64, 64); R('#3f4856', -373, 200, 42, 310);
    c.strokeStyle = ROAD; c.lineWidth = Math.max(16, 1.6 / v.scale); c.beginPath();
    for (const x of SOLARIS_NS) { c.moveTo(x, -254); c.lineTo(x, 286); }
    for (const z of SOLARIS_EW) { c.moveTo(-364, z); c.lineTo(276, z); }
    c.moveTo(0, -245); c.lineTo(0, -465); c.stroke();
  }
  if (!city) return;
  const b = city.bounds;
  c.fillStyle = LAND; c.beginPath(); c.moveTo(b.x0, 3520); c.lineTo(b.x0, 640);
  for (let x = b.x0; x <= b.x1; x += 40) c.lineTo(x, 640 + 16 * Math.sin(x / 130) + 9 * Math.sin(x / 47 + 1) + Math.max(0, Math.abs(x) - 900) * 0.12);
  c.lineTo(b.x1, 3520); c.closePath(); c.fill();
  c.fillStyle = PARK; for (const [x, z] of city.file.trees) if (seen(v, x - 6, z - 6, x + 6, z + 6)) c.fillRect(x - 5, z - 5, 10, 10);
  c.fillStyle = BLOCK; c.beginPath();
  for (const p of city.solids.polys) {
    if (p.h < 2.4 || !seen(v, p.x0, p.z0, p.x1, p.z1)) continue;
    c.moveTo(p.p[0], p.p[1]); for (let i = 2; i < p.p.length; i += 2) c.lineTo(p.p[i], p.p[i + 1]); c.closePath();
  }
  c.fill(); c.lineJoin = c.lineCap = 'round';
  for (const big of [false, true]) {
    const widths = new Map<number, Path2D>();
    for (const e of city.graph.edges) {
      if (e.big !== big || (e.width === 18 && e.pts[1] < 300)) continue;
      const w = Math.max(e.width, (big ? 2.2 : 1.1) / v.scale); let q = widths.get(w); if (!q) widths.set(w, (q = new Path2D()));
      q.moveTo(e.pts[0], e.pts[1]); for (let i = 2; i < e.pts.length; i += 2) q.lineTo(e.pts[i], e.pts[i + 1]);
    }
    c.strokeStyle = big ? BIG : ROAD; for (const [w, q] of widths) { c.lineWidth = w; c.stroke(q); }
  }
  R(BIG, -BRIDGE.half, BRIDGE.z0 - 4, BRIDGE.half * 2, BRIDGE.z1 - BRIDGE.z0);
}

let base: { img: HTMLCanvasElement; city: OujdaWorld | null } | null = null;
const BASE_SCALE = 0.6;
/** Whole map rendered once; the radar only has to move and turn it. */
export function baseMap(): { img: HTMLCanvasElement; scale: number } {
  if (!base || base.city !== oujda) {
    const img = document.createElement('canvas'), B = MAP_BOUNDS;
    img.width = (B.x1 - B.x0) * BASE_SCALE; img.height = (B.z1 - B.z0) * BASE_SCALE;
    const c = img.getContext('2d')!; c.fillStyle = SEA; c.fillRect(0, 0, img.width, img.height);
    c.scale(BASE_SCALE, BASE_SCALE); c.translate(-B.x0, -B.z0);
    paint(c, oujda, { cx: (B.x0 + B.x1) / 2, cz: (B.z0 + B.z1) / 2, scale: BASE_SCALE, w: img.width, h: img.height });
    base = { img, city: oujda };
  }
  return { img: base.img, scale: BASE_SCALE };
}
/** North-up map for the GPS screen: crisp vectors when zoomed in, the cached picture when zoomed out. */
export function drawMap(c: CanvasRenderingContext2D, v: MapView) {
  c.save(); c.fillStyle = SEA; c.fillRect(0, 0, v.w, v.h);
  c.translate(v.w / 2, v.h / 2); c.scale(v.scale, v.scale); c.translate(-v.cx, -v.cz);
  if (v.scale < 0.75) { const b = baseMap(); c.imageSmoothingQuality = 'high'; c.drawImage(b.img, MAP_BOUNDS.x0, MAP_BOUNDS.z0, MAP_BOUNDS.x1 - MAP_BOUNDS.x0, MAP_BOUNDS.z1 - MAP_BOUNDS.z0); }
  else paint(c, oujda, v);
  c.restore();
}
export const routeColor = (custom: boolean) => (custom ? '#c084fc' : '#fbbf24');
/** Route polyline from segment `from` on, starting at the player. */
export function drawRoute(c: CanvasRenderingContext2D, route: number[], from: number, px: number, pz: number, X: (x: number, z: number) => [number, number], color: string, width: number) {
  c.beginPath(); c.moveTo(...X(px, pz));
  for (let i = (from + 1) * 2; i < route.length; i += 2) c.lineTo(...X(route[i], route[i + 1]));
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = 'rgba(8,11,18,.7)'; c.lineWidth = width + 2.4; c.stroke(); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
