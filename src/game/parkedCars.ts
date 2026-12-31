/** Thousands of kerbside cars: cheap instances far away, handed to the engine as real vehicles when somebody gets close. */
import * as THREE from 'three';
import type { OujdaCity } from './oujda/oujdaCity';
import type { OujdaWorld } from './oujda/oujdaWorld';
import type { VehicleBrand } from './types';
import { VEHICLE_SPECS, loadParkedModels } from './vehicleModels';

export interface ParkedCar { x: number; y: number; z: number; yaw: number; brand: VehicleBrand; color: number; item: Float32Array; kind: number; taken: boolean }
const MIX: [string, VehicleBrand, number][] = [['hatch', 'hatch', 26], ['sedan', 'sedan', 18], ['s600', 's600', 11], ['phantom', 'phantom', 2], ['petit_taxi', 'petit_taxi', 9], ['grand_taxi', 'grand_taxi', 9], ['suv', 'g63', 10], ['pickup', 'pickup', 6], ['van', 'van', 7], ['scooter', 'scooter', 6], ['triporteur', 'triporteur', 3]];
const CELL = 32, key = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 2048 + Math.floor(z / CELL) + 512;

export class ParkedCars {
  readonly cars: ParkedCar[] = [];
  private grid = new Map<number, ParkedCar[]>();
  private constructor(private city: OujdaCity) {}

  static async load(world: OujdaWorld, city: OujdaCity, lowEnd: boolean): Promise<ParkedCars> {
    const models = await loadParkedModels(), self = new ParkedCars(city);
    const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
    const total = MIX.reduce((a, m) => a + m[2], 0), rows: Float32Array[][] = MIX.map(() => []), c = new THREE.Color();
    const hit = { x: 0, z: 0, vx: 0, vz: 0, hit: false, normalX: 0, normalZ: 0, impact: 0 };
    world.file.parked.forEach(([x, z, yaw], i) => {
      // half on the pavement, like everybody parks there, so the lanes stay open
      const n = world.graph.nearest(x, z, 12);
      if (n && n.dist > 0.5) { const k = (world.graph.edges[n.edge].width / 2 + 0.35) / n.dist; if (k > 1) { x = n.x + (x - n.x) * k; z = n.z + (z - n.z) * k; } }
      for (const s of [1.35, -1.35]) if (world.solids.push(x + Math.sin(yaw) * s, z + Math.cos(yaw) * s, 0.95, 0, 0, 0, hit).hit) return;
      let r = rnd(i) * total, t = 0; while (t < MIX.length - 1 && (r -= MIX[t][2]) > 0) t++;
      const brand = MIX[t][1], cols = VEHICLE_SPECS[brand].colors, color = cols[Math.floor(rnd(i + 0.5) * cols.length)], y = world.heightAt(x, z);
      if (rnd(i + 0.3) < 0.5) yaw += Math.PI;
      c.setHex(color);
      const item = new Float32Array([x, y, z, yaw, 1, c.r, c.g, c.b]), car: ParkedCar = { x, y, z, yaw, brand, color, item, kind: t, taken: false };
      rows[t].push(item); self.cars.push(car);
      const k = key(x, z), l = self.grid.get(k); if (l) l.push(car); else self.grid.set(k, [car]);
    });
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32, envMapIntensity: 1.2, side: THREE.DoubleSide, name: 'parked_paint' }), rest = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.45, side: THREE.DoubleSide, name: 'parked_rest' });
    MIX.forEach(([name], t) => {
      const m = models.get(name)!, kind = city.addKind([{ geometry: m.paint, material: paint }, { geometry: m.rest, material: rest, tint: false }], rows[t], lowEnd ? 70 : 170, lowEnd ? 24 : 110, true);
      for (const q of self.cars) if (q.kind === t) q.kind = kind + 1000;
    });
    for (const q of self.cars) q.kind -= 1000;
    return self;
  }
  /** Closest free car within r metres that passes the test. */
  nearest(x: number, z: number, r: number): ParkedCar | null {
    let best: ParkedCar | null = null, bd = r * r;
    const n = Math.ceil(r / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const c of this.grid.get(key(x + i * CELL, z + j * CELL)) ?? []) {
      if (c.taken) continue;
      const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  setTaken(c: ParkedCar, taken: boolean) { c.taken = taken; c.item[4] = taken ? 0 : 1; this.city.refreshKind(c.kind); }
}
