/** What the driver sees: dashboard, working instruments and a wheel that turns. One set, moved into whatever car the player drives. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { VehicleSpec } from './vehicleModels';

/** steering wheel in metres from the seat, for the hands: centre, rim radius, how far its top leans ahead, turns per steering angle */
export const WHEEL = { y: 0.315, z: 0.445, r: 0.182, tilt: 0.42, ratio: 4.3 };
/** handlebars of the two- and three-wheelers: how high and how far ahead of the seat the grips are (m) */
export const BARS: Partial<Record<string, readonly [number, number]>> = { scooter: [0.4, 0.58], triporteur: [0.36, 0.74],
  h160_heli: [0.2, 0.5], police_heli: [0.2, 0.5] };   // cyclic and collective
/** dials start and end here, clockwise from straight up */
const FROM = -2.2, TO = 2.2;
export const dialAngle = (k: number) => FROM + (TO - FROM) * Math.max(0, Math.min(1, k));
/** seat to the middle of the windscreen base differs per body: how far the dashboard is pushed ahead */
const AHEAD: Partial<Record<VehicleSpec['kind'], number>> = { hypercar: 0.02, bus: 0.05, truck: 0.03, van: 0.02 };

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function tex(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t; }
/** fine leather and moulded plastic grain */
function grain() {
  const n = 128, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 900; k++) { const x = rnd() * n, y = rnd() * n, r = 2 + rnd() * 2.6, r2 = Math.ceil(r); for (let j = -r2; j <= r2; j++) for (let i = -r2; i <= r2; i++) { const q = 1 - (i * i + j * j) / (r * r); if (q > 0) { const a = (((y + j) | 0) + n) % n * n + (((x + i) | 0) + n) % n; h[a] = Math.max(h[a], Math.sqrt(q)); } } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = (y * n + x) * 4, dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]; d[a] = 128 - dx * 70; d[a + 1] = 128 - dy * 70; d[a + 2] = 235; d[a + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(22, 22); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function drawDials(g: CanvasRenderingContext2D, top: number) {
  const W = 1024, H = 384, k = W / 0.3; g.fillStyle = '#050608'; g.fillRect(0, 0, W, H);
  for (const [side, max, step, label] of [[-1, top, top > 200 ? 40 : 20, 'km/h'], [1, 8, 1, 'x1000 tr/min']] as const) {
    const cx = W / 2 + side * 0.082 * k, cy = H / 2, R = 0.0505 * k, grd = g.createRadialGradient(cx, cy, 10, cx, cy, R); grd.addColorStop(0, '#15181d'); grd.addColorStop(1, '#07080a'); g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    const at = (a: number, r: number) => [cx + Math.sin(a) * r, cy - Math.cos(a) * r] as const;
    for (let v = 0; v <= max + 1e-6; v += step / (side < 0 ? 4 : 5)) { const a = dialAngle(v / max), big = Math.abs(v / step - Math.round(v / step)) < 1e-4, red = side > 0 && v >= 6.5; g.strokeStyle = red ? '#ff4332' : '#e9edf2'; g.lineWidth = big ? 5 : 2; g.beginPath(); g.moveTo(...at(a, R * 0.97)); g.lineTo(...at(a, R * (big ? 0.84 : 0.9))); g.stroke(); if (big) { g.fillStyle = red ? '#ff6a55' : '#f4f6f8'; g.font = '600 25px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(v)), ...at(a, R * 0.69)); } }
    g.fillStyle = '#9aa3ad'; g.font = '18px Arial'; g.fillText(label, cx, cy + R * 0.42);
  }
}

export class Cockpit {
  readonly root = new THREE.Group();
  /** loaded and sitting in a car */
  ready = false;
  private dash: THREE.Object3D | null = null; private driver: THREE.Object3D | null = null; private wheel: THREE.Object3D | null = null; private needles: THREE.Object3D[] = [];
  private readonly dials = canvas(1024, 384); private readonly mid = canvas(512, 284); private dialTex: THREE.CanvasTexture | null = null; private midTex: THREE.CanvasTexture | null = null;
  /** what the mirror shows: a small picture taken from the back of the car */
  readonly mirrorCam = new THREE.PerspectiveCamera(15, 3.9, 0.3, 150); private mirrorRt: THREE.WebGLRenderTarget | null = null; private glass: THREE.Mesh | null = null;
  private floor: THREE.Mesh | null = null; private canopy: THREE.Group | null = null;
  private top = 0; private rpm = 0.1; private clock = 0; private last = ''; private loading: Promise<void> | null = null; private readonly owned: { dispose(): void }[] = [];
  private readonly axis = new THREE.Vector3(0, Math.sin(WHEEL.tilt), -Math.cos(WHEEL.tilt)); private readonly dial = new THREE.Vector3(0, Math.sin(0.3), -Math.cos(0.3));

  private load() {
    return (this.loading ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/vehicles/cockpit.glb').then(({ scene }) => {
      const skin = grain(); this.owned.push(skin);
      scene.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return; const q = m.material as THREE.MeshStandardMaterial; m.castShadow = false; m.receiveShadow = true; this.owned.push(m.geometry, q);
        q.envMapIntensity = q.name === 'mirror' ? 1 : 0.5; q.side = THREE.DoubleSide;
        if (q.name === 'soft' || q.name === 'leather' || q.name === 'hard') { q.normalMap = skin; q.normalScale.setScalar(q.name === 'soft' ? 0.55 : 0.35); }
        if (q.name === 'gauge' || q.name === 'screen') { const t = tex(q.name === 'gauge' ? this.dials : this.mid); if (q.name === 'gauge') this.dialTex = t; else this.midTex = t; q.map = t; q.emissiveMap = t; q.emissive.setScalar(1); q.emissiveIntensity = 0.55; this.owned.push(t); }
        if (q.name === 'mirror') this.glass = m;
        if (q.name === 'needle') { q.emissive.set(0xff2a10); q.emissiveIntensity = 0.5; }
      });
      const find = (n: string) => scene.getObjectByName(n)!; this.dash = find('dash'); this.driver = find('driver'); this.wheel = find('wheel'); this.needles = [find('needle_l'), find('needle_r')]; this.root.add(scene);
      // carpet: sports cars come without a floor of their own
      const rug = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 1, normalMap: skin, name: 'carpet' }), slab = new THREE.BoxGeometry(1, 0.02, 1.75); this.owned.push(rug, slab); this.floor = new THREE.Mesh(slab, rug); this.floor.position.set(0, -0.2, 0.16); this.floor.receiveShadow = true; this.root.add(this.floor);
      // helicopters: the frame of the glass nose and the two sticks
      const frame = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.7, name: 'canopy' }), C = (this.canopy = new THREE.Group()); this.owned.push(frame);
      const tube = (r: number, ...pts: [number, number, number][]) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 12, r, 8); this.owned.push(g); C.add(new THREE.Mesh(g, frame)); };
      for (const k of [1, -1]) { tube(0.032, [k * 0.98, 0.3, 0.72], [k * 0.92, 0.8, 0.62], [k * 0.72, 1.12, 0.3]); tube(0.03, [k * 0.72, 1.12, 0.3], [k * 0.78, 1.12, -0.5]); tube(0.03, [k * 0.98, 0.3, 0.72], [k * 1.02, 0.22, 0], [k * 1.02, 0.2, -0.6]); tube(0.034, [k * 1.02, 0.2, -0.3], [k * 0.96, 0.75, -0.32], [k * 0.76, 1.12, -0.34]); }
      tube(0.026, [0, 0.42, 1.0], [0, 0.85, 0.82], [0, 1.14, 0.3]); tube(0.03, [-0.72, 1.12, 0.3], [0, 1.16, 0.33], [0.72, 1.12, 0.3]);
      const sticks = new THREE.Group(); for (const k of [1, -1]) { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(k * 0.24, -0.19, 0.5), new THREE.Vector3(k * 0.3, 0.02, 0.56), new THREE.Vector3(k * 0.335, 0.27, 0.53)]), 10, 0.019, 8); this.owned.push(g); sticks.add(new THREE.Mesh(g, frame)); } sticks.name = 'sticks'; C.add(sticks); this.root.add(C);
    }));
  }
  /** Builds itself into a car; shows up as soon as it is loaded. */
  mount(body: THREE.Object3D, spec: VehicleSpec) {
    this.ready = false; body.add(this.root); this.root.visible = false; const top = Math.max(140, Math.ceil((spec.maxSpeed * 3.6 * 1.25) / 20) * 20);
    void this.load().then(() => {
      if (this.root.parent !== body || !this.dash || !this.driver) return; const [x, y, z] = spec.seat, heli = spec.kind === 'helicopter', half = heli ? 1.05 : spec.halfW;
      this.root.position.set(0, y, z + (AHEAD[spec.kind] ?? 0)); this.driver.position.x = x; this.dash.position.y = spec.kind === 'hypercar' ? 0.045 : 0; this.dash.scale.x = Math.sign(x || 1) * (half - 0.09) / 0.72;
      if (this.floor) this.floor.scale.x = (half - 0.1) * 2;
      this.wheel!.visible = !heli; this.canopy!.visible = heli; this.canopy!.getObjectByName('sticks')!.position.x = x;
      if (top !== this.top) { this.top = top; drawDials(this.dials.getContext('2d')!, top); if (this.dialTex) this.dialTex.needsUpdate = true; }
      this.last = ''; this.ready = true;
    }).catch((e) => console.warn('cockpit failed', e));
  }
  /** Aims the mirror's camera; returns false when there is nothing to show. */
  aimMirror(x: number, y: number, z: number, heading: number, halfL: number) {
    if (!this.ready || !this.glass || this.canopy?.visible) return false;
    const c = this.mirrorCam, sh = Math.sin(heading), ch = Math.cos(heading), b = halfL * 0.8; c.position.set(x - sh * b, y + 1.35, z - ch * b); c.lookAt(x - sh * (b + 20), y + 0.35, z - ch * (b + 20)); c.updateMatrixWorld(); return true;
  }
  reflect(r: THREE.WebGLRenderer, scene: THREE.Scene) {
    if (!this.mirrorRt) {
      this.mirrorRt = new THREE.WebGLRenderTarget(384, 98, { type: THREE.HalfFloatType, samples: 0 }); this.owned.push(this.mirrorRt);
      const g = this.glass!.geometry, p = g.attributes.position, uv = new Float32Array(p.count * 2); g.computeBoundingBox(); const b = g.boundingBox!;
      for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - b.min.x) / (b.max.x - b.min.x); uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y); }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); const m = new THREE.MeshBasicMaterial({ map: this.mirrorRt.texture, color: 0xd9dde2, side: THREE.DoubleSide, name: 'reflection' }); this.owned.push(m); this.glass!.material = m;
    }
    const was = r.getRenderTarget(); r.setRenderTarget(this.mirrorRt); r.render(scene, this.mirrorCam); r.setRenderTarget(was);
  }
  unmount() { this.root.removeFromParent(); this.ready = false; }
  update(dt: number, s: { speed: number; steer: number; rpm: number; station: string; time: string; radar: HTMLCanvasElement | null }) {
    if (!this.ready || !this.wheel) return;
    this.wheel.quaternion.setFromAxisAngle(this.axis, -s.steer * WHEEL.ratio);
    this.rpm += (Math.min(0.97, 0.06 + s.rpm * 0.82) - this.rpm) * (1 - Math.exp(-9 * dt));
    this.needles[0].quaternion.setFromAxisAngle(this.dial, -dialAngle((Math.abs(s.speed) * 3.6) / this.top)); this.needles[1].quaternion.setFromAxisAngle(this.dial, -dialAngle(this.rpm));
    this.clock -= dt; if (this.clock > 0) return; this.clock = 0.2;
    const key = `${s.time}|${s.station}`; if (!s.radar && key === this.last) return; this.last = key;
    const g = this.mid.getContext('2d')!; g.fillStyle = '#0a0d12'; g.fillRect(0, 0, 512, 284);
    if (s.radar?.width) g.drawImage(s.radar, 0, 34, 512, 210);
    g.fillStyle = '#0d1117'; g.fillRect(0, 0, 512, 38); g.fillRect(0, 240, 512, 44); g.fillStyle = '#e8edf3'; g.textBaseline = 'middle'; g.font = '600 24px Arial'; g.textAlign = 'left'; g.fillText('GPS  Oujda', 16, 20); g.textAlign = 'right'; g.fillText(s.time, 496, 20); g.textAlign = 'center'; g.fillStyle = '#8fc7ff'; g.font = '22px Arial'; g.fillText(s.station.slice(0, 38), 256, 263);
    if (this.midTex) this.midTex.needsUpdate = true;
  }
  dispose() { this.unmount(); for (const o of this.owned) o.dispose(); }
}
