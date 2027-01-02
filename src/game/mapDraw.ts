/** Shared drawing of the map of Oujda for the radar and the GPS screen. */
import { OujdaWorld, oujda } from './oujda/oujdaWorld';

export interface MapView { cx: number; cz: number; scale: number; w: number; h: number }
export const MAP_BOUNDS = { x0: -2140, z0: 640, x1: 1590, z1: 5320 };
const PLAIN = '#232b2f', BLOCK = '#39434f', ROAD = '#68778c', BIG = '#93a1b4', PARK = '#2b4a36', RAIL = '#4b5261';

const seen = (v: MapView, x0: number, z0: number, x1: number, z1: number) =>
  (x1 - v.cx) * v.scale > -v.w / 2 && (x0 - v.cx) * v.scale < v.w / 2 && (z1 - v.cz) * v.scale > -v.h / 2 && (z0 - v.cz) * v.scale < v.h / 2;

/** Draws the static map; the context must already map world metres to pixels. */
function paint(c: CanvasRenderingContext2D, city: OujdaWorld | null, v: MapView) {
  if (!city) return;
  const f = city.file;
  c.fillStyle = PARK;
  for (const g of f.greens ?? []) { c.beginPath(); c.moveTo(g[0], g[1]); for (let i = 2; i < g.length; i += 2) c.lineTo(g[i], g[i + 1]); c.fill(); }
  for (const [x, z] of f.trees) if (seen(v, x - 6, z - 6, x + 6, z + 6)) c.fillRect(x - 2.5, z - 2.5, 5, 5);
  c.strokeStyle = RAIL; c.lineWidth = Math.max(1.6, 0.8 / v.scale); c.beginPath();
  for (const r of f.rails ?? []) { c.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i], r[i + 1]); }
  c.stroke();
  c.fillStyle = BLOCK; c.beginPath();
  for (const p of city.solids.polys) {
    if (p.h < 2.4 || !seen(v, p.x0, p.z0, p.x1, p.z1)) continue;
    c.moveTo(p.p[0], p.p[1]); for (let i = 2; i < p.p.length; i += 2) c.lineTo(p.p[i], p.p[i + 1]); c.closePath();
  }
  c.fill(); c.lineJoin = c.lineCap = 'round';
  for (const big of [false, true]) {
    const widths = new Map<number, Path2D>();
    for (const e of city.graph.edges) {
      if (e.big !== big) continue;
      const w = Math.max(e.width, (big ? 2.2 : 1.1) / v.scale); let q = widths.get(w); if (!q) widths.set(w, (q = new Path2D()));
      q.moveTo(e.pts[0], e.pts[1]); for (let i = 2; i < e.pts.length; i += 2) q.lineTo(e.pts[i], e.pts[i + 1]);
    }
    c.strokeStyle = big ? BIG : ROAD; for (const [w, q] of widths) { c.lineWidth = w; c.stroke(q); }
  }
}

let base: { img: HTMLCanvasElement; city: OujdaWorld | null } | null = null;
const BASE_SCALE = 0.5;
/** Whole map rendered once; the radar only has to move and turn it. */
export function baseMap(): { img: HTMLCanvasElement; scale: number } {
  if (!base || base.city !== oujda) {
    const img = document.createElement('canvas'), B = MAP_BOUNDS;
    img.width = (B.x1 - B.x0) * BASE_SCALE; img.height = (B.z1 - B.z0) * BASE_SCALE;
    const c = img.getContext('2d')!; c.fillStyle = PLAIN; c.fillRect(0, 0, img.width, img.height);
    c.scale(BASE_SCALE, BASE_SCALE); c.translate(-B.x0, -B.z0);
    paint(c, oujda, { cx: (B.x0 + B.x1) / 2, cz: (B.z0 + B.z1) / 2, scale: BASE_SCALE, w: img.width, h: img.height });
    base = { img, city: oujda };
  }
  return { img: base.img, scale: BASE_SCALE };
}
/** North-up map for the GPS screen: crisp vectors when zoomed in, the cached picture when zoomed out. */
export function drawMap(c: CanvasRenderingContext2D, v: MapView) {
  c.save(); c.fillStyle = PLAIN; c.fillRect(0, 0, v.w, v.h);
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
