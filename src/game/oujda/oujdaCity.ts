/** Renders the Blender-baked Oujda: streamed tiles, facade texture array, trees, street lights, signals. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OujdaWorld, fetchBin } from './oujdaWorld';
import { createCityDepthMaterial, createCityMaterial, loadCityTextures } from './cityMaterial';
import { LawnField } from './lawnField';

const TILE = 264;

/** 1024 px layers need about half a gigabyte of video memory; laptops with shared memory get 512. */
function textureSize(renderer: THREE.WebGLRenderer): number {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return /nvidia|geforce|rtx|radeon rx|apple m|arc\(tm\) a|swiftshader/i.test(name) ? 1024 : 512;
}

interface Kind { parts: THREE.InstancedMesh[]; items: Map<number, Float32Array[]>; radius: number; max: number }

export class OujdaCity {
  readonly group = new THREE.Group();
  readonly night = { value: 0 };
  /** direction towards the sun, for the relief shadows */
  readonly sun = { value: new THREE.Vector3(0.4, 0.8, 0.4) };
  private lawn: LawnField | null = null;
  readyDetail = false;
  /** [x, y, z, yaw] of every bench, for people who want to sit */
  benches: number[][] = [];
  private tiles: { mesh: THREE.Object3D; x: number; z: number; detail: boolean }[] = [];
  private kinds: Kind[] = [];
  private lastX = 1e9; private lastZ = 1e9;
  private heads: { x: number; y: number; z: number; yaw: number; node: number; dx: number; dz: number }[] = [];
  private bulbs: THREE.InstancedMesh | null = null;
  private lampGlow: THREE.MeshBasicMaterial;
  private lightMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 0.05 });
  private leafMat: THREE.MeshStandardMaterial | null = null;

  constructor(readonly world: OujdaWorld, private lowEnd: boolean) {
    this.group.name = 'oujda';
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,190,110,.75)'); gr.addColorStop(0.4, 'rgba(255,170,90,.28)'); gr.addColorStop(1, 'rgba(255,150,70,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.lampGlow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true, polygonOffset: true, polygonOffsetFactor: -4 });
  }

  static async load(world: OujdaWorld, renderer: THREE.WebGLRenderer, lowEnd: boolean, onProgress?: (f: number) => void, base = '/world/oujda/'): Promise<OujdaCity> {
    const city = new OujdaCity(world, lowEnd);
    let done = 0; const step = <T,>(p: Promise<T>) => p.then((v) => { onProgress?.(++done / 4); return v; });
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const glb = (n: string) => fetchBin(base + n).then((b) => loader.parseAsync(b, ''));
    const detail = lowEnd ? null : fetchBin(base + 'detail.bin');
    const [core, props, tex] = await Promise.all([step(glb('city.bin')), step(glb('props.bin')), step(loadCityTextures(base, aniso, lowEnd ? 256 : textureSize(renderer)))]);
    const mat = createCityMaterial(tex, { night: city.night, sun: city.sun }, !lowEnd), depth = lowEnd ? undefined : createCityDepthMaterial(tex);
    city.addTiles(core.scene, mat, false);
    city.buildProps(props.scene);
    if (!lowEnd) { city.lawn = new LawnField(world, city.sun); city.group.add(city.lawn.mesh); }
    onProgress?.(1);
    detail?.then((b) => loader.parseAsync(b, '')).then((d) => { city.addTiles(d.scene, mat, true, depth); city.readyDetail = true; city.lastX = 1e9; }).catch((e) => console.warn('Oujda detail tiles skipped', e));
    return city;
  }

  private addTiles(src: THREE.Object3D, mat: THREE.Material, detail: boolean, depth?: THREE.Material) {
    const list: THREE.Mesh[] = [];
    src.traverse((o) => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
    src.updateMatrixWorld(true);
    for (const m of list) {
      const [, i, j] = (m.name || m.parent?.name || '').split('_').map(Number);
      m.applyMatrix4(m.parent?.matrixWorld ?? new THREE.Matrix4());
      m.material = mat; m.castShadow = i !== 99; if (depth) m.customDepthMaterial = depth; m.receiveShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix(); m.raycast = () => {};
      this.group.add(m); m.updateMatrixWorld(true);
      if (i !== 99) { this.tiles.push({ mesh: m, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, detail }); m.visible = false; }
    }
  }

  /** Registers an instanced kind; every item is [x, y, z, yaw, scale, r, g, b]. */
  addKind(meshes: { geometry: THREE.BufferGeometry; material: THREE.Material; shadow?: boolean; tint?: boolean }[], items: (number[] | Float32Array)[], radius: number, max: number, colour = false): number {
    const map = new Map<number, Float32Array[]>();
    for (const it of items) { const k = (Math.floor(it[0] / 64) + 512) * 1024 + Math.floor(it[2] / 64) + 512, l = map.get(k), v = it instanceof Float32Array ? it : new Float32Array(it); if (l) l.push(v); else map.set(k, [v]); }
    const parts = meshes.map(({ geometry, material, shadow, tint }) => {
      const im = new THREE.InstancedMesh(geometry, material, max);
      im.count = 0; im.frustumCulled = false; im.castShadow = shadow !== false && !this.lowEnd; im.receiveShadow = true; im.raycast = () => {};
      if (colour && tint !== false) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      this.group.add(im);
      return im;
    });
    this.lastX = 1e9;
    return this.kinds.push({ parts, items: map, radius, max }) - 1;
  }

  private buildProps(src: THREE.Object3D) {
    const f = this.world.file, H = (x: number, z: number) => this.world.heightAt(x, z);
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
    const get = (name: string) => {
      const out: { geometry: THREE.BufferGeometry; material: THREE.Material; shadow?: boolean }[] = [];
      const root = src.getObjectByName(name);
      src.updateMatrixWorld(true);
      root?.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const n = (m.material as THREE.Material).name, geometry = m.geometry.clone();
        for (const k of ['position', 'normal']) {             // unpack quantised attributes before baking the node transform
          const a = geometry.getAttribute(k), v = new Float32Array(a.count * 3);
          for (let i = 0; i < a.count; i++) { v[i * 3] = a.getX(i); v[i * 3 + 1] = a.getY(i); v[i * 3 + 2] = a.getZ(i); }
          geometry.setAttribute(k, new THREE.BufferAttribute(v, 3));
        }
        geometry.applyMatrix4(m.matrixWorld);
        let material: THREE.Material = solid;
        if (n === 'light') material = this.lightMat;
        if (n === 'leaf') {
          if (!this.leafMat) { this.leafMat = new THREE.MeshStandardMaterial({ map: (m.material as THREE.MeshStandardMaterial).map, vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.72 });
            if (this.leafMat.map) this.leafMat.map.anisotropy = 4;
            // branches between the camera and the player dissolve instead of filling the screen
            this.leafMat.onBeforeCompile = (sh) => {
              sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
              float near = length(vViewPosition);
              if (near < 4.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > smoothstep(1.2, 4.0, near)) discard;`)
                // sun shining through the leaves
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
              #if NUM_DIR_LIGHTS > 0
              { float thru = pow(saturate(dot(normalize(vViewPosition), -directionalLights[0].direction)), 2.0); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.9, 1.0, 0.35) * directionalLights[0].color * (0.05 + 0.16 * thru); }
              #endif`);
            };
          }
          material = this.leafMat;
        }
        out.push({ geometry, material });
      });
      return out;
    };
    const rnd = (i: number) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
    const max = this.lowEnd ? 90 : 420, r = this.lowEnd ? 110 : 270;
    ['ficus', 'palm', 'olive'].forEach((n, t) => this.addKind(get(n), f.trees.filter((q) => q[2] === t).map((q, i) => { const v = 0.85 + rnd(i) * 0.3; return [q[0], H(q[0], q[1]), q[1], rnd(i + 9) * 6.28, q[3], v, v, v * 0.95]; }), r, max, true));
    const lamps = f.lamps.map(([x, z, h]) => [x, H(x, z), z, -h, 1]);
    for (let z = 300; z < 645; z += 24) for (const s of [1, -1]) lamps.push([s * 8.7, H(s * 8.7, z), z, s > 0 ? Math.PI : 0, 1]);
    this.addKind(get('lamp'), lamps, this.lowEnd ? 90 : 210, this.lowEnd ? 60 : 260);
    const pool = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(1.8, 0.09, 0);
    this.addKind([{ geometry: pool, material: this.lampGlow, shadow: false }], lamps, 190, 220);
    this.addKind(get('stop'), f.stops.map(([x, z]) => { const e = this.world.graph.nearest(x, z, 40); return [x, H(x, z), z, e ? Math.atan2(e.x - x, e.z - z) : 0, 1]; }), 220, 8);
    // benches along parks, market carts around the souks, bins on back streets
    const carts: number[][] = [], bins: number[][] = [], benches: number[][] = [];
    f.lamps.forEach(([x, z], i) => {
      const e = this.world.graph.nearest(x, z, 20); if (!e) return;
      const dx = (x - e.x) / (e.dist || 1), dz = (z - e.z) / (e.dist || 1), px = x + dz * 6 + dx * 1.2, pz = z - dx * 6 + dz * 1.2;
      if (this.world.surfaceAt(px, pz) !== 'pavement' || this.world.solids.heightAt(px, pz) || this.world.solids.heightAt(px + dx, pz + dz)) return;
      const p = this.world.nearestPlace(x, z), souk = /Souk|Médina|Abdelwahab|Jeddah/.test(p.name) && Math.hypot(p.x - x, p.z - z) < 330, yaw = Math.atan2(-dx, -dz), it = [px, H(px, pz), pz, yaw, 1];
      if (souk && rnd(i) < 0.6) carts.push(it); else if (rnd(i + 3) < 0.10) bins.push(it); else if (rnd(i + 5) < 0.14) benches.push(it);
    });
    this.benches = benches;
    this.addKind(get('cart'), carts, 150, 60); this.addKind(get('bin'), bins, 140, 50); this.addKind(get('bench'), benches, 140, 60);
    // signal heads: one per approach
    const p = { x: 0, z: 0, dx: 0, dz: 0 };
    for (const n of this.world.graph.signals) this.world.graph.edges.forEach((e, id) => {
      for (const d of [id * 2, id * 2 + 1]) {
        if (this.world.graph.end(d) !== n || (e.oneway && d & 1)) continue;
        this.world.graph.sample(d, Math.max(0, e.len - Math.min(9, e.len * 0.4)), e.width / 2 + 0.7, p);
        this.heads.push({ x: p.x, y: H(p.x, p.z), z: p.z, yaw: Math.atan2(-p.dx, -p.dz), node: n, dx: p.dx, dz: p.dz });
      }
    });
    this.addKind(get('signal'), this.heads.map((h) => [h.x, h.y, h.z, h.yaw, 1]), 200, 60);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), Math.max(1, this.heads.length));
    this.bulbs.frustumCulled = false; this.bulbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.heads.length * 3), 3);
    this.group.add(this.bulbs);
  }

  setNight(k: number) { this.night.value = k; this.lampGlow.opacity = k * 0.8; this.lightMat.emissiveIntensity = 0.05 + k * 3; }

  update(x: number, z: number, time: number) {
    const near = z > -200;
    this.group.visible = near;
    if (!near) return;
    if (this.bulbs) {
      const m = new THREE.Matrix4(), c = new THREE.Color();
      this.heads.forEach((h, i) => {
        const s = this.world.graph.signal(h.node, h.dx, h.dz, time), k = s === 'red' ? 2 : s === 'amber' ? 1 : 0;
        m.makeTranslation(h.x + Math.sin(h.yaw) * 0.26, h.y + 2.55 + k * 0.3, h.z + Math.cos(h.yaw) * 0.26);
        this.bulbs!.setMatrixAt(i, m); this.bulbs!.setColorAt(i, c.setHex(k === 2 ? 0xff2814 : k === 1 ? 0xffa010 : 0x20ff70));
      });
      this.bulbs.instanceMatrix.needsUpdate = true; this.bulbs.instanceColor!.needsUpdate = true;
    }
    this.lawn?.update(x, z, time);
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 18) return;
    this.lastX = x; this.lastZ = z;
    for (const t of this.tiles) { const d = Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) - TILE / 2; t.mesh.visible = d < (t.detail ? 170 : this.lowEnd ? 520 : 1500); }
    for (const k of this.kinds) this.fill(k, x, z);
  }
  /** Rebuilds one instanced kind after an item changed (scale 0 = hidden). */
  refreshKind(id: number) { if (this.lastX < 1e8) this.fill(this.kinds[id], this.lastX, this.lastZ); }

  private fill(k: Kind, x: number, z: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Color();
    const found: { d: number; it: Float32Array }[] = [], n = Math.ceil(k.radius / 64), ci = Math.floor(x / 64), cj = Math.floor(z / 64);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const it of k.items.get((ci + i + 512) * 1024 + cj + j + 512) ?? []) { const d = (it[0] - x) ** 2 + (it[2] - z) ** 2; if (it[4] > 0 && d < k.radius * k.radius) found.push({ d, it }); }
    if (found.length > k.max) { found.sort((a, b) => a.d - b.d); found.length = k.max; }
    found.forEach(({ it }, i) => {
      m.compose(P.set(it[0], it[1], it[2]), q.setFromAxisAngle(up, it[3]), S.setScalar(it[4]));
      for (const p of k.parts) { p.setMatrixAt(i, m); if (p.instanceColor && it.length > 5) p.setColorAt(i, c.setRGB(it[5], it[6], it[7])); }
    });
    for (const p of k.parts) { p.count = found.length; p.instanceMatrix.needsUpdate = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; }
  }

  dispose() {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((q) => q.dispose()); } });
    this.group.removeFromParent();
  }
}
