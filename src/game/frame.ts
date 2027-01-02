/** Keeps the cost of a frame tied to what is on screen instead of everything that exists. */
import * as THREE from 'three';

/**
 * World matrices of everything that can be seen, and nothing else. Three.js walks the whole scene, hidden parts included:
 * with forty cars, their drivers and a crowd that is 9000 objects a frame, most of them invisible.
 */
export function updateVisibleMatrices(o: THREE.Object3D, force = false) {
  if (!o.visible) return;
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix);
    o.matrixWorldNeedsUpdate = false; force = true;
    const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh && s.bindMode === 'attached') s.bindMatrixInverse.copy(s.matrixWorld).invert();
  }
  const c = o.children; for (let i = 0, n = c.length; i < n; i++) updateVisibleMatrices(c[i], force);
}

const depths: THREE.MeshDepthMaterial[] = [];
/** Shadows are drawn with one material for everything; changing between single, instanced, tinted and boned meshes rebuilds its settings each time. One for each kind avoids that. */
export function ownDepth(o: THREE.Mesh) {
  const mat = o.material as THREE.Material, i = o as THREE.InstancedMesh, k = i.isInstancedMesh ? (i.instanceColor ? 1 : 2) : (o as THREE.SkinnedMesh).isSkinnedMesh ? 3 : 0;
  if (k && o.castShadow && !o.customDepthMaterial && !Array.isArray(mat) && !(mat.alphaTest > 0)) o.customDepthMaterial = depths[k] ??= new THREE.MeshDepthMaterial();
}

/** The matrix of a part that never moves inside its parent is worked out once. */
export function freeze(o: THREE.Object3D) { o.traverse((c) => { c.updateMatrix(); c.matrixAutoUpdate = false; }); }

const m = new THREE.Matrix4();
export class View {
  private f = new THREE.Frustum();
  aim(camera: THREE.Camera) { camera.updateMatrixWorld(); this.f.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
  sees(x: number, y: number, z: number, r: number) { for (const p of this.f.planes) if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; return true; }
}

/** Shortest time between two frames (ms): a 120 or 144 Hz screen gets 60 to 72, which halves the work and keeps a phone cool. 90 Hz stays 90. */
export const FRAME_GAP = 10.5;

/** The usual frame time: a few long frames (a shop being built, a new shader, the browser tidying up) say nothing about how many pixels the card can draw. */
export function steady(times: number[]): number {
  if (!times.length) return 0; const t = [...times].sort((a, b) => a - b), n = Math.max(1, Math.ceil(t.length * 0.8)); let sum = 0; for (let i = 0; i < n; i++) sum += t[i]; return sum / n;
}

/** What to do about the time frames take. `work`: share of it spent in our own code rather than drawing. */
export interface Pace { ratio: number; floor: number; top: number; avg: number; work: number }
/** New resolution for a frame time: straight to what should hit 60, not step by step; small moves up again. */
export function nextRatio({ ratio, floor, top, avg, work }: Pace, calm: boolean): number {
  if (avg > 20) {
    const draw = Math.max(4, avg - work), room = Math.max(4, 15.5 - work);               // pixels only pay for the drawing part
    const k = Math.sqrt(room / draw);
    return Math.max(floor, Math.min(ratio * 0.95, ratio * Math.max(0.6, k)));
  }
  return calm ? Math.min(top, ratio * 1.15) : ratio;
}

// ---------------------------------------------------------------- what worked last time on this device
const KEY = 'gta7-fit', WEEK = 7 * 864e5;
export interface Fit { gpu: string; tier: string; ratio: number; at: number }
export function loadFit(gpu: string): Fit | null {
  try { const f = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Fit | null; return f && f.gpu === gpu && Date.now() - f.at < WEEK ? f : null; } catch { return null; }
}
export function saveFit(f: Omit<Fit, 'at'>) { try { localStorage.setItem(KEY, JSON.stringify({ ...f, at: Date.now() })); } catch { /* private window */ } }
