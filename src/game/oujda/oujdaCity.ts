/** Renders the Blender-baked Oujda: streamed tiles, facade texture array, trees, street lights, signals. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OujdaWorld, fetchBin } from './oujdaWorld';
import { createCityDepthMaterial, createCityMaterial, loadCityTextures, setCityDetail } from './cityMaterial';
import { FacadeKit, readFacades } from './facadeKit';
import { laundryModels } from './laundry';
import { ShopSigns } from './shopSigns';
import { Interiors, InteriorView } from './interiors';
import { LawnField } from './lawnField';
import { PlantField, readPlants } from './plantField';
import { Wires } from './wires';
import { fountainParts } from './fountains';
import { ownDepth } from '../frame';
import type { Quality } from '../quality';

const TILE = 264;
/** by the number in city.json */
const TREES = ['ficus', 'palm', 'olive', 'cypress', 'pine', 'fanpalm', 'orange', 'cube', 'euca'];

interface Kind { parts: THREE.InstancedMesh[]; items: Map<number, Float32Array[]>; radius: number; max: number; from: number }

/** Without post-processing the canvas itself is multisampled: thin cut-out bars can fade instead of breaking up. */
const smooth = (m: THREE.Material, on: boolean) => { m.alphaToCoverage = on; return m; };

export class OujdaCity {
  readonly group = new THREE.Group();
  readonly night = { value: 0 };
  /** direction towards the sun, for the relief shadows */
  readonly sun = { value: new THREE.Vector3(0.4, 0.8, 0.4) };
  private lawn: LawnField | null = null; private plants: PlantField | null = null; private wires: Wires | null = null; private water: THREE.MeshBasicMaterial | null = null;
  private clock = { value: 0 };
  /** leaves dissolve between these distances from the lens: far enough to see over a shoulder, hardly at all through one's own eyes */
  readonly clear = { value: new THREE.Vector2(0.2, 0.7) };
  private near = { value: new THREE.Vector4(0, 0, 0, 0) };
  kit: FacadeKit | null = null; private signs: ShopSigns | null = null; inside: InteriorView | null = null;
  private holes: THREE.Material | null = null; private plain: THREE.Material | null = null; private holeDepth: THREE.Material | null = null;
  private materials: THREE.Material[] = [];
  /** draws only depth, first: walls behind other walls are then skipped */
  private first = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, name: 'oujda_depth_first' });
  readyDetail = false;
  /** [x, y, z, yaw] of every bench, for people who want to sit */
  benches: number[][] = [];
  private tiles: { mesh: THREE.Object3D; x: number; z: number; detail: boolean; roof: boolean; half: number; first: boolean; cut?: boolean }[] = [];
  private kinds: Kind[] = [];
  private lastX = 1e9; private lastZ = 1e9; private signalsAt = -9;
  private heads: { x: number; y: number; z: number; yaw: number; node: number; dx: number; dz: number }[] = [];
  private bulbs: THREE.InstancedMesh | null = null;
  private lampGlow: THREE.MeshBasicMaterial;
  private lightMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 0.05 });
  private leafMat: THREE.MeshStandardMaterial | null = null;

  constructor(readonly world: OujdaWorld, private q: Quality) {
    this.group.name = 'oujda'; this.group.matrixAutoUpdate = false;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,190,110,.75)'); gr.addColorStop(0.4, 'rgba(255,170,90,.28)'); gr.addColorStop(1, 'rgba(255,150,70,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.lampGlow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true, polygonOffset: true, polygonOffsetFactor: -4 });
  }

  static async load(world: OujdaWorld, renderer: THREE.WebGLRenderer, q: Quality, onProgress?: (f: number) => void, base = '/world/oujda/'): Promise<OujdaCity> {
    const city = new OujdaCity(world, q), lowEnd = q.tier === 'software';
    let done = 0; const step = <T,>(p: Promise<T>) => p.then((v) => { onProgress?.(++done / 4); return v; });
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), aniso = Math.min(q.anisotropy, renderer.capabilities.getMaxAnisotropy());
    const glb = (n: string) => fetchBin(base + n).then((b) => loader.parseAsync(b, ''));
    const detail = lowEnd ? null : fetchBin(base + 'detail.bin');
    const [core, props, tex] = await Promise.all([step(glb('city.bin')), step(glb('props.bin')), step(loadCityTextures(base, aniso, q.layers))]);
    const light = { night: city.night, sun: city.sun, near: city.near }, mat = createCityMaterial(tex, light, q.relief, q.lite), cut = smooth(createCityMaterial(tex, light, q.relief, q.lite, 'cut'), !q.post), depth = lowEnd ? undefined : createCityDepthMaterial(tex);
    city.materials = [mat, cut]; city.addTiles(core.scene, mat, false);
    if (q.kit) {
      const pic = new THREE.TextureLoader().loadAsync(base + (q.layers > 512 ? 'goods.webp' : 'goods_half.webp')).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; });
      const [kit, walls, rooms, places, info, goods] = await Promise.all([glb('kit.bin'), fetchBin(base + 'facades.bin'), glb('rooms.bin'), fetchBin(base + 'places.bin'), fetch(base + 'rooms.json').then((r) => r.json()), pic]), km = createCityMaterial(tex, light, q.relief, q.lite, 'kit');
      city.plain = mat; city.holes = createCityMaterial(tex, light, q.relief, q.lite, 'holes'); city.holeDepth = createCityDepthMaterial(tex, city.near); city.materials.push(city.holes, km);
      city.kit = new FacadeKit(readFacades(walls), kit.scene, km, city.near.value, q.kit, q.rooms); city.group.add(city.kit.group);
      city.signs = new ShopSigns(city.kit.facades, q.lite ? 110 : 190, q.lite ? 90 : 220, q.lite, q.anisotropy, city.night); city.group.add(city.signs.mesh);
      world.interiors = new Interiors(city.kit.facades, places, info);
      city.inside = new InteriorView(world.interiors, rooms.scene, kit.scene, km, tex, goods, city.night, q.lite, q.rooms); city.group.add(city.inside.group);
    }
    city.buildProps(props.scene, q.props > 110 ? readPlants(await fetchBin(base + 'plants.bin')) : null);
    if (q.lawn) { city.lawn = new LawnField(world, city.sun); city.group.add(city.lawn.mesh); }
    onProgress?.(1);
    if (!lowEnd && q.tier !== 'mini') void city.addScans(loader, base).catch((e) => console.warn('street furniture skipped', e));
    detail?.then((b) => loader.parseAsync(b, '')).then(async (d) => {
      const washing: number[][] = await fetch(base + 'laundry.json').then((r) => r.json()).catch(() => []), models = laundryModels();
      models.forEach((m, k) => city.addKind(m, washing.filter((_, i) => i % 3 === k).map(([x, y, z, yaw]) => [x, y, z, yaw, 1]), q.props * 0.8, q.lite ? 24 : 60));
      city.addTiles(d.scene, mat, true, cut, depth); city.readyDetail = true; city.lastX = 1e9; }).catch((e) => console.warn('Oujda detail tiles skipped', e));
    if (!lowEnd) city.roofs = () => { city.roofs = null; void glb('roofs.bin').then((d) => { city.addTiles(d.scene, mat, true, undefined, undefined, true); city.lastX = 1e9; }).catch((e) => console.warn('roofs skipped', e)); };
    return city;
  }

  private addTiles(src: THREE.Object3D, mat: THREE.Material, detail: boolean, cut?: THREE.Material, depth?: THREE.Material, roof = false) {
    const list: THREE.Mesh[] = [];
    src.traverse((o) => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
    src.updateMatrixWorld(true);
    const size = detail ? TILE / 2 : TILE, add = (m: THREE.Mesh, i: number, j: number, fine: boolean) => {
      m.matrixAutoUpdate = false; m.raycast = () => {}; this.group.add(m); m.updateMatrixWorld(true);
      if (i !== 99) { this.tiles.push({ mesh: m, x: (i + 0.5) * size, z: (j + 0.5) * size, half: size / 2, detail: fine, roof, first: m.material === this.first }); m.visible = false; }
    };
    for (const m of list) {
      const [, i, j] = (m.name || m.parent?.name || '').split('_').map(Number);
      m.applyMatrix4(m.parent?.matrixWorld ?? new THREE.Matrix4()); m.updateMatrix();
      m.material = mat; m.castShadow = i !== 99; m.receiveShadow = true;
      if (cut && m.geometry.index) {                             // the few parts with holes get a mesh of their own
        const ix = m.geometry.index, lay = m.geometry.getAttribute('uv1'), solid: number[] = [], holes: number[] = [];
        for (let k = 0; k < ix.count; k += 3) { const a = ix.getX(k), l = Math.floor(lay.getX(a) * 64); (l === 17 || l === 19 || l === 21 || l === 22 ? holes : solid).push(a, ix.getX(k + 1), ix.getX(k + 2)); }
        if (holes.length) {
          const g = new THREE.BufferGeometry(); for (const n in m.geometry.attributes) g.setAttribute(n, m.geometry.attributes[n]); g.setIndex(holes); g.boundingSphere = m.geometry.boundingSphere; g.boundingBox = m.geometry.boundingBox;
          const h = new THREE.Mesh(g, cut); h.name = `${m.name}_cut`; h.applyMatrix4(m.matrix); h.castShadow = true; h.receiveShadow = true; if (depth) h.customDepthMaterial = depth; add(h, i, j, true);
          m.geometry.setIndex(solid);
        }
      }
      add(m, i, j, detail);
      // phones sort out hidden walls by themselves
      if (!detail && i !== 99 && !matchMedia('(pointer: coarse)').matches) { const f = new THREE.Mesh(m.geometry, this.first); f.applyMatrix4(m.matrix); f.renderOrder = -50; add(f, i, j, false); }
    }
  }

  private twins = new Map<THREE.Material, THREE.Material>();
  /** A material that is used with and without instance colours changes shader at every switch, several times a frame; the tinted copy avoids that. */
  private tinted(m: THREE.Material) {
    if (/^parked/.test(m.name)) return m;
    let t = this.twins.get(m); if (!t) { t = m.clone(); t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey; this.twins.set(m, t); }
    return t;
  }

  /** Registers an instanced kind; every item is [x, y, z, yaw, scale, r, g, b]. Closer than `from` it is left out: a finer one stands there. */
  addKind(meshes: { geometry: THREE.BufferGeometry; material: THREE.Material; shadow?: boolean; tint?: boolean }[], items: (number[] | Float32Array)[], radius: number, max: number, colour = false, from = 0): number {
    const map = new Map<number, Float32Array[]>();
    for (const it of items) { const k = (Math.floor(it[0] / 64) + 512) * 1024 + Math.floor(it[2] / 64) + 512, l = map.get(k), v = it instanceof Float32Array ? it : new Float32Array(it); if (l) l.push(v); else map.set(k, [v]); }
    const parts = meshes.map(({ geometry, material, shadow, tint }) => {
      const im = new THREE.InstancedMesh(geometry, colour && tint !== false ? this.tinted(material) : material, max);
      im.count = 0; im.frustumCulled = false; im.castShadow = shadow !== false && this.q.shadow > 0; im.receiveShadow = true; im.raycast = () => {};
      if (colour && tint !== false) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      im.matrixAutoUpdate = false; ownDepth(im); this.group.add(im);
      return im;
    });
    this.lastX = 1e9;
    return this.kinds.push({ parts, items: map, radius, max, from }) - 1;
  }

  private buildProps(src: THREE.Object3D, plants: ReturnType<typeof readPlants> | null) {
    const f = this.world.file, H = (x: number, z: number) => this.world.heightAt(x, z);
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
    // paint that has stood in the street for years: uneven, dusty towards the ground, chipped in places
    solid.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vOwn; float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float soft(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float big = soft(vOwn * vec3(3.0, 1.4, 3.0)), fine = soft(vOwn * 26.0), dust = smoothstep(0.9, 0.0, vOwn.y) * (0.35 + 0.65 * big), worn = smoothstep(0.66, 0.74, soft(vOwn * 11.0) * 0.6 + fine * 0.4);
        diffuseColor.rgb *= 0.74 + 0.36 * big + 0.14 * (fine - 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.25, 0.19), dust * 0.45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23, 0.15, 0.10), worn * 0.5);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - 0.25 * big + 0.2 * dust + 0.15 * worn, 0.3, 1.0);');
    }; solid.customProgramCacheKey = () => 'oujda_solid_v2';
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
        if (n === 'bark') { const own = m.material as THREE.MeshStandardMaterial; own.vertexColors = true; own.roughness = 0.95; own.metalness = 0; own.normalScale.setScalar(1.4); if (own.map) own.map.anisotropy = 4; material = own; }
        if (n === 'leaf') {
          if (!this.leafMat) { this.leafMat = new THREE.MeshStandardMaterial({ map: (m.material as THREE.MeshStandardMaterial).map, vertexColors: true, alphaTest: 0.33, side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.55, alphaToCoverage: !this.q.post && this.q.tier !== 'software' });
            if (this.leafMat.map) this.leafMat.map.anisotropy = 4;
            // branches between the camera and the player dissolve instead of filling the screen
            this.leafMat.onBeforeCompile = (sh) => {
              sh.uniforms.uTime = this.clock; sh.uniforms.uClear = this.clear;
              // the crown stirs in the wind, more so further from the trunk
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
              #ifdef USE_INSTANCING
              { vec3 o = instanceMatrix[3].xyz; float t = uTime, k = min(1.0, position.y * 0.3) * 0.045; float g = sin(t * 0.9 + o.x * 0.05 + o.z * 0.04) * 0.6 + 0.4;
                transformed += k * g * vec3(sin(t * 2.1 + position.y * 1.7 + o.x), 0.6 * sin(t * 2.9 + position.x * 2.3 + position.z * 1.9 + o.z), cos(t * 1.8 + position.x * 1.3 + o.z)); }
              #endif`);
              sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
              float near = length(vViewPosition);
              if (near < uClear.y) {
                float keep = smoothstep(uClear.x, uClear.y, near);
                #ifdef ALPHA_TO_COVERAGE
                diffuseColor.a *= keep; if (keep < 0.05) discard;
                #else
                if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > keep) discard;
                #endif
              }`).replace('#include <common>', '#include <common>\nuniform vec2 uClear;')
                // both sides of a leaf card carry the normal of the crown
                .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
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
    const r = this.q.props, max = Math.round(r * 1.5);
    // the finest trees stand where the player can walk up to them
    const close = { high: 78, medium: 52, low: 28, mini: 0, software: 0 }[this.q.tier];
    TREES.forEach((n, t) => {
      const items = f.trees.filter((q) => q[2] === t).map((q, i) => { const v = 0.85 + rnd(i) * 0.3; const c = /palm/.test(n) ? [0.56, 0.68, 0.44] : [1, 1, n === 'olive' ? 1.1 : 0.95]; return [q[0], H(q[0], q[1]), q[1], n === 'cube' ? 0 : rnd(i + 9) * 6.28, q[3], v * c[0], v * c[1], v * c[2]]; });
      if (!items.length) return;
      if (close) this.addKind(get(`${n}_near`), items, close, 70, true);
      this.addKind(get(n), items, r, max, true, close);
    });
    // street lights: masts on the avenues, arms on the concrete posts, lanterns in the gardens and on the walls of the old town
    const lamps = f.lamps.map(([x, z, h, k = 0]) => [x, H(x, z), z, k < 2 ? h - Math.PI / 2 : h, 1, k]), of = (k: number) => lamps.filter((l) => l[5] === k);
    this.addKind(get('lamp'), of(0), r * 0.9, 110); this.addKind(get('armlamp'), of(1).map((l) => [l[0], l[1], l[2], l[3] + Math.PI / 2, 1]), r * 0.55, 90); this.addKind(get('gardenlamp'), of(2), r * 0.6, 70); this.addKind(get('walllamp'), of(3), r * 0.4, 60);
    if (f.poles) { this.addKind(get('pole'), f.poles.map(([x, z, h]) => [x, H(x, z), z, -h, 1]), r * 0.8, 120); this.wires = new Wires(f, H, Math.min(190, r * 0.75)); this.group.add(this.wires.lines); }
    const pool = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(1.8, 0.09, 0), glow = (l: number[], s: number) => [l[0], l[1], l[2], l[5] === 3 ? l[3] - Math.PI / 2 : l[3], s];
    this.addKind([{ geometry: pool, material: this.lampGlow, shadow: false }], lamps.map((l) => glow(l, [1.15, 1, 0.6, 0.5][l[5]])), r * 0.7, Math.round(r * 0.8));
    // gardens and squares
    const some = (name: string, items: number[][] | undefined, reach: number, most: number, lift = 0) => { if (items?.length) this.addKind(get(name), items.map(([x, z, h]) => [x, H(x, z) + lift, z, h, 1]), reach, most); };
    some('parkbench', f.benches, r * 0.5, 70); some('playground', f.play, r, 4); some('kiosk', f.kiosks, r, 6);
    ['loco', 'coach', 'tankwagon', 'goodswagon'].forEach((n, k) => some(n, f.trains?.filter((t) => t[3] === k), 340, 40, 0.04));
    if (f.fountains?.length) {
      const w = fountainParts(this.clock); this.water = w.water;
      this.addKind(w.pool, f.fountains.map(([x, z, q]) => [x, H(x, z) + 0.66, z, 0, q - 0.06]), r * 0.7, 12); this.addKind(w.falls, f.fountains.map(([x, z, q]) => [x, H(x, z), z, 0, Math.min(1.5, q / 3)]), r * 0.5, 8);
    }
    this.addAircon();
    if (plants) { this.plants = new PlantField(this.world, plants, get, { high: 64, medium: 50, low: 34, mini: 26, software: 20 }[this.q.tier], this.q.tier === 'high'); this.group.add(this.plants.group); }
    this.addKind(get('stop'), f.stops.map(([x, z]) => { const e = this.world.graph.nearest(x, z, 40); return [x, H(x, z), z, e ? Math.atan2(e.x - x, e.z - z) : 0, 1]; }), 220, 8);
    // market carts around the souks, bins on back streets
    const carts: number[][] = [], bins: number[][] = [];
    f.lamps.forEach(([x, z, , k = 0], i) => {
      if (k > 1) return; const e = this.world.graph.nearest(x, z, 20); if (!e) return;
      const dx = (x - e.x) / (e.dist || 1), dz = (z - e.z) / (e.dist || 1), px = x + dz * 6 + dx * 1.2, pz = z - dx * 6 + dz * 1.2;
      if (this.world.surfaceAt(px, pz) !== 'pavement' || this.world.solids.heightAt(px, pz) || this.world.solids.heightAt(px + dx, pz + dz)) return;
      const p = this.world.nearestPlace(x, z), souk = /Souk|Médina|Abdelwahab|Jeddah/.test(p.name) && Math.hypot(p.x - x, p.z - z) < 330, yaw = Math.atan2(-dx, -dz), it = [px, H(px, pz), pz, yaw, 1];
      if (souk && rnd(i) < 0.6) carts.push(it); else if (rnd(i + 3) < 0.10) bins.push(it);
    });
    this.benches = (f.benches ?? []).map(([x, z, h]) => [x, H(x, z), z, h]); this.bush = get('bush');
    // the dark patch where a thing meets the ground; with ambient occlusion it comes by itself
    if (!this.q.ao) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g2 = c.getContext('2d')!, gr = g2.createRadialGradient(32, 32, 3, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.35, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
      const spot = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), under = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, name: 'oujda_contact' });
      const dark = (x: number, z: number, size: number) => [x, H(x, z) + 0.035, z, 0, size];
      this.addKind([{ geometry: spot, material: under, shadow: false }], [...f.trees.map((t) => dark(t[0], t[1], TREES[t[2]] === 'cypress' ? 3 : 1.7)), ...(f.benches ?? []).map((b) => dark(b[0], b[1], 2.3)), ...(f.poles ?? []).map((q) => dark(q[0], q[1], 0.9)), ...lamps.filter((l) => l[5] < 3).map((l) => dark(l[0], l[2], 0.8)), ...carts.map((q) => dark(q[0], q[2], 2.6)), ...bins.map((q) => dark(q[0], q[2], 1.8))], Math.min(70, r * 0.5), 180);
    }
    this.addKind(get('cart'), carts, 150, 60); this.addKind(get('bin'), bins, 140, 50);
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

  private bush: { geometry: THREE.BufferGeometry; material: THREE.Material; shadow?: boolean }[] = [];
  /** Scanned things along the walls and kerbs: café tables, electricity cabinets, dustbins, crates. Arrives after the city itself. */
  async addScans(loader: GLTFLoader, base: string) {
    const { scene } = await loader.loadAsync(base + 'scans.glb'); scene.updateMatrixWorld(true);
    const take = (name: string, pick = /./, drop = /^$/) => {
      const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
      scene.getObjectByName(name)!.traverse((o) => {
        const m = o as THREE.Mesh, label = `${m.name} ${m.parent?.name}`; if (!m.isMesh || !pick.test(label) || drop.test(label)) return;
        const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) { const a = m.geometry.getAttribute(k), v = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) v[i * n + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(v, n)); }
        g.setIndex(Array.from(m.geometry.index!.array)); g.applyMatrix4(m.matrixWorld); const mat = m.material as THREE.MeshStandardMaterial, t = mat.map?.matrix; mat.forceSinglePass = true; if (t && mat.map!.matrixAutoUpdate) mat.map!.updateMatrix(); by.set(mat, [...(by.get(mat) ?? []), g]);
      });
      const out = [...by].map(([material, l]) => ({ geometry: mergeGeometries(l)!, material })), box = new THREE.Box3(); for (const q of out) { q.geometry.computeBoundingBox(); box.union(q.geometry.boundingBox!); }
      const c = box.getCenter(new THREE.Vector3()); for (const q of out) { q.geometry.translate(-c.x, -box.min.y, -c.z); q.geometry.computeBoundingSphere(); } return out;
    };
    const f = this.world.file, w = this.world, rnd = (i: number) => { const v = Math.sin(i * 78.233) * 43758.5453; return v - Math.floor(v); };
    const S: Record<'cafe' | 'board' | 'plant' | 'box1' | 'box2' | 'can' | 'bag' | 'crate' | 'hydrant' | 'pot', number[][]> = { pot: [], cafe: [], board: [], plant: [], box1: [], box2: [], can: [], bag: [], crate: [], hydrant: [] };
    f.lamps.forEach(([lx, lz, , kind = 0], i) => {
      const e = w.graph.nearest(lx, lz, 20); if (!e || kind === 2) return; const old = kind === 3, x = old ? e.x : lx, z = old ? e.z : lz, dx = (lx - e.x) / (e.dist || 1), dz = (lz - e.z) / (e.dist || 1), yaw = Math.atan2(-dx, -dz);
      /** `along` the street from the lamp, `deep` metres in front of the wall; yaw turns the front (z) to the street */
      const put = (l: number[][], along: number, deep: number, turn = 0, lift = 0) => {
        const ax = x + dz * along, az = z - dx * along; let s = 0.3; while (s < 5 && !w.solids.heightAt(ax + dx * s, az + dz * s)) s += 0.2; if (s >= 5 || s < deep + 0.9) return false;
        const px = ax + dx * (s - deep), pz = az + dz * (s - deep); if (!old && w.surfaceAt(px, pz) !== 'pavement') return false; l.push([px, w.heightAt(px, pz) + lift, pz, yaw + turn, 1]); return true;
      };
      // lanes of the old town: pots, crates and rubbish along the walls, nothing that blocks the way
      if (old) { const k = rnd(i); if (k < 0.3) for (let j = 0; j < 1 + rnd(i + 1) * 3; j++) put(S.pot, 2 + j * 0.9, 0.3, rnd(i + j) * 6); else if (k < 0.55) for (let j = 0; j < 2; j++) for (let u = 0; u <= rnd(i + j * 7) * 3; u++) put(S.crate, 2 + j * 0.62, 0.3, rnd(i + j + u * 5) * 0.16, u * 0.245); else if (k < 0.65) { put(S.can, 3, 0.32, rnd(i + 2)); put(S.bag, 3.7, 0.3, 1); } return; }
      const k = rnd(i), souk = /Souk|Médina|Abdelwahab|Jeddah/.test(w.nearestPlace(x, z).name);
      if (k < 0.16) { let n = 0; for (const a of [-7.5, -10, -12.5]) if (put(S.cafe, a, 0.75, Math.PI / 2)) n++; if (n) { put(S.board, -5.6, 0.9, 0.3); for (const a of [-6.2, -14]) put(S.plant, a, 0.45); } }
      else if (k < 0.22) put(S.box1, -4, 0.3); else if (k < 0.28) put(S.box2, -5, 0.3);
      else if (k < 0.36) { if (put(S.can, 4, 0.42, rnd(i + 2) * 0.6)) for (let j = 0; j < 1 + rnd(i + 4) * 3; j++) put(S.bag, 5 + j * 0.55, 0.4 + rnd(i + j) * 0.3, j * 2.1); }
      else if (k < 0.44) for (let j = 0; j < 2; j++) put(S.plant, -6 - j * 1.3, 0.4);
      else if (souk || k > 0.95) for (let j = 0; j < 3; j++) { const at = -5 - j * 0.62; for (let u = 0; u <= rnd(i + j * 7) * 3; u++) put(S.crate, at, 0.42, rnd(i + j + u * 5) * 0.16, u * 0.245); }
      if (k > 0.5 && k < 0.53) { const hx = x + dz * 3 + dx * 0.25, hz = z - dx * 3 + dz * 0.25; if (w.surfaceAt(hx, hz) === 'pavement') S.hydrant.push([hx, w.heightAt(hx, hz), hz, yaw, 1]); }
    });
    for (let i = 1; i < S.plant.length; i += 3) S.pot.push(S.plant[i]); S.plant = S.plant.filter((_, i) => i % 3 !== 1);
    const far = Math.min(120, this.q.props * 0.55), n = 64, small = far * 0.6;
    this.addKind(take('outdoor_table_chair_set_01'), S.cafe, far, n); this.addKind(take('standing_chalkboard_01'), S.board, small, 24); this.addKind(take('planter_box_01'), S.plant, far, n); this.addKind(this.bush, S.plant, far, n);
    this.addKind(take('utility_box_01'), S.box1, far, 24); this.addKind(take('utility_box_02'), S.box2, far, 24); this.addKind(take('metal_trash_can', /./, /rust/), S.can, far, 24); this.addKind(take('trashbag'), S.bag, small, 48); this.addKind(take('plastic_crate_02'), S.crate, small, 120); this.addKind(take('fire_hydrant', /./, /aged/), S.hydrant, small, 12);
    this.addKind(take('planter_box_03'), S.pot, far, 40); this.addKind(this.bush, S.pot.map((p) => [p[0], p[1] + 0.55, p[2], p[3], 0.9]), far, 40); 
    if (this.airconId >= 0) { const near = Math.min(far * 0.8, this.q.detail * 0.26); this.addKind(take('exterior_aircon_unit'), (f.ac ?? []).map((a) => [...a, 1]), near, 40); this.kinds[this.airconId].from = near; }
  }

  private airconId = -1;
  /** Air conditioners on the walls as plain boxes with a fan; the scanned unit takes their place close by. */
  private addAircon() {
    const box = new THREE.BoxGeometry(0.86, 0.6, 0.3).translate(0, 0.3, 0).toNonIndexed(), fan = new THREE.CircleGeometry(0.22, 10).translate(-0.14, 0.3, 0.155).toNonIndexed(), paint = (g: THREE.BufferGeometry, v: number) => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(v), 3)); return g; };
    this.airconId = this.addKind([{ geometry: mergeGeometries([paint(box, 0.72), paint(fan, 0.06)])!, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, name: 'oujda_aircon' }), shadow: false }], (this.world.file.ac ?? []).map((a) => [...a, 1]), Math.min(110, this.q.props * 0.6), 160);
  }

  /** A weaker class while playing: draws less far; textures stay as they were loaded. */
  setQuality(q: Quality) {
    this.q = q; this.lastX = 1e9; if (this.lawn) this.lawn.mesh.visible = q.lawn;
    for (const m of this.materials) setCityDetail(m, q.relief, q.lite);
    if (!q.post) for (const m of [...this.materials, this.leafMat]) if (m && ('CITY_CUT' in (m.defines ?? {}) || m === this.leafMat) && !m.alphaToCoverage) { m.alphaToCoverage = true; m.needsUpdate = true; }
  }

  setNight(k: number) { this.night.value = k; this.lampGlow.opacity = k * 0.8; this.lightMat.emissiveIntensity = 0.05 + k * 3; this.water?.color.setHex(0xdfeef2).multiplyScalar(1 - 0.72 * k); }

  /** Only the blocks around the player use the shader that opens the windows: 'discard' costs early depth testing. */
  private stepAt = 0;
  private cutHoles(x: number, z: number) {
    const r = this.near.value.z + 4;
    for (const t of this.tiles) {
      if (t.detail) continue;
      const m = t.mesh as THREE.Mesh, open = r > 4 && Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) < TILE / 2 + r + 20;
      if (t.first) t.cut = open; else { m.material = open ? this.holes! : this.plain!; m.customDepthMaterial = open ? this.holeDepth! : undefined; }
    }
    this.lastX = 1e9;
  }

  /** What stands on the roofs, fetched when somebody first looks down on them (or right away on faster machines) */
  private roofs: (() => void) | null = null; private above = true;
  /** `high`: seen from a helicopter, where nobody can look into a window */
  update(x: number, z: number, time: number, high = false, above = true) {
    above ||= this.q.tier === 'high' || this.q.tier === 'medium'; if (above) void this.roofs?.(); if (above !== this.above) { this.above = above; this.lastX = 1e9; }
    this.inside?.update(x, z, Math.min(0.1, Math.max(0, time - this.stepAt)), high); this.stepAt = time;
    if (this.bulbs && Math.abs(time - this.signalsAt) > 0.2) {
      this.signalsAt = time; const m = new THREE.Matrix4(), c = new THREE.Color();
      this.heads.forEach((h, i) => {
        const s = this.world.graph.signal(h.node, h.dx, h.dz, time), k = s === 'red' ? 2 : s === 'amber' ? 1 : 0;
        m.makeTranslation(h.x + Math.sin(h.yaw) * 0.26, h.y + 2.55 + k * 0.3, h.z + Math.cos(h.yaw) * 0.26);
        this.bulbs!.setMatrixAt(i, m); this.bulbs!.setColorAt(i, c.setHex(k === 2 ? 0xff2814 : k === 1 ? 0xffa010 : 0x20ff70));
      });
      this.bulbs.instanceMatrix.needsUpdate = true; this.bulbs.instanceColor!.needsUpdate = true;
    }
    this.clock.value = time % 4000; this.lawn?.update(x, z, time); this.plants?.update(x, z, high); this.wires?.update(x, z);
    this.signs?.update(x, z);
    if (this.kit?.update(x, z, high)) this.cutHoles(x, z);
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 18) return;
    this.lastX = x; this.lastZ = z;
    for (const t of this.tiles) { const d = Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) - t.half; t.mesh.visible = !t.cut && (!t.roof || above) && d < (t.detail ? this.q.detail : t.first ? (this.q.lite ? 110 : 320) : this.q.blocks); }
    for (const k of this.kinds) this.fill(k, x, z);
  }
  /** Rebuilds one instanced kind after an item changed (scale 0 = hidden). */
  refreshKind(id: number) { if (this.lastX < 1e8) this.fill(this.kinds[id], this.lastX, this.lastZ); }

  private fill(k: Kind, x: number, z: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Color();
    const found: { d: number; it: Float32Array }[] = [], n = Math.ceil(k.radius / 64), ci = Math.floor(x / 64), cj = Math.floor(z / 64);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const it of k.items.get((ci + i + 512) * 1024 + cj + j + 512) ?? []) { const d = (it[0] - x) ** 2 + (it[2] - z) ** 2; if (it[4] > 0 && d < k.radius * k.radius && d >= k.from * k.from) found.push({ d, it }); }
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
