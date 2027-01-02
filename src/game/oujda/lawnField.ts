/** Real blades of grass around the player on every mown lawn and football pitch. */
import * as THREE from 'three';
import type { OujdaWorld } from './oujdaWorld';

const RADIUS = 26, CELL = 0.19, MAX = 30000;

export class LawnField {
  readonly mesh: THREE.InstancedMesh;
  private time = { value: 0 };
  private cx = 1e9; private cz = 1e9;

  constructor(private world: OujdaWorld, sun: { value: THREE.Vector3 }) {
    const pos: number[] = [], tip: number[] = [], idx: number[] = [], BLADES = 7;
    for (let b = 0; b < BLADES; b++) {
      const a = b * 2.4, r = 0.03 + 0.055 * ((b * 0.618) % 1), x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.0065, t = a * 1.7 + 0.6, h = 0.62 + 0.38 * ((b * 0.37) % 1), lx = Math.cos(a) * 0.05, lz = Math.sin(a) * 0.05, n = pos.length / 3;
      const ux = Math.cos(t) * w, uz = Math.sin(t) * w;
      pos.push(x - ux, 0, z - uz, x + ux, 0, z + uz, x - ux * 0.75 + lx * 0.35, h * 0.55, z - uz * 0.75 + lz * 0.35, x + ux * 0.75 + lx * 0.35, h * 0.55, z + uz * 0.75 + lz * 0.35, x + lx, h, z + lz);
      tip.push(0, 0, 0.55, 0.55, 1); idx.push(n, n + 1, n + 3, n, n + 3, n + 2, n + 2, n + 3, n + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide, name: 'oujda_lawn' });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time; s.uniforms.uSun = sun;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tip; uniform float uTime; varying float vTip;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 o = instanceMatrix[3].xyz; vTip = tip; float g = sin(uTime * 1.7 + o.x * 0.35 + o.z * 0.22) * 0.5 + sin(uTime * 3.9 + o.x * 1.3) * 0.2; transformed.xz += vec2(0.10, 0.06) * g * tip * tip; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip; uniform vec3 uSun;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.42, 1.25, vTip);')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float back = pow(max(dot(normalize(-vViewPosition), -normalize((viewMatrix * vec4(uSun, 0.0)).xyz)), 0.0), 3.0); totalEmissiveRadiance += diffuseColor.rgb * back * vTip * 0.35 * max(uSun.y, 0.0); }');
    };
    this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.raycast = () => {};
  }

  update(x: number, z: number, time: number) {
    this.time.value = time;
    if (Math.hypot(x - this.cx, z - this.cz) < 3) return;
    this.cx = x; this.cz = z;
    // most of the city has no lawn: look before planting
    let any = false;
    for (let i = -RADIUS; i <= RADIUS && !any; i += 4) for (let j = -RADIUS; j <= RADIUS; j += 4) if (this.world.isLawn(x + i, z + j)) { any = true; break; }
    this.mesh.visible = any;
    if (!any) { this.mesh.count = 0; return; }
    const mat = this.mesh.instanceMatrix.array as Float32Array, col = this.mesh.instanceColor!.array as Float32Array;
    const n = Math.ceil(RADIUS / CELL), ci = Math.round(x / CELL), cj = Math.round(z / CELL);
    let k = 0;
    for (let ring = 0; ring <= n && k < MAX; ring++) {
      const keep = ring * CELL < 7 ? 1 : Math.max(0.12, 1 - (ring * CELL - 7) / 17);
      for (let side = 0; side < 4 && k < MAX; side++) for (let s = -ring; s < Math.max(1, ring) && k < MAX; s++) {
        const i = ci + (side === 0 ? s : side === 1 ? ring : side === 2 ? -s : -ring), j = cj + (side === 0 ? -ring : side === 1 ? s : side === 2 ? ring : -s);
        let h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; h -= Math.floor(h);
        if (h > keep) continue;
        let q = Math.sin(i * 269.5 + j * 183.3) * 43758.5453; q -= Math.floor(q);
        const px = (i + h * 0.9) * CELL, pz = (j + q * 0.9) * CELL;
        if (!this.world.isLawn(px, pz)) continue;
        const a = q * 6.283, sc = 1 + (1 - keep) * 1.2, hh = 0.05 + 0.05 * h * h + (q > 0.95 ? 0.05 : 0), c = Math.cos(a) * sc, sn = Math.sin(a) * sc, o = k * 16;
        mat[o] = c; mat[o + 1] = 0; mat[o + 2] = -sn; mat[o + 3] = 0; mat[o + 4] = 0; mat[o + 5] = hh; mat[o + 6] = 0; mat[o + 7] = 0; mat[o + 8] = sn; mat[o + 9] = 0; mat[o + 10] = c; mat[o + 11] = 0;
        mat[o + 12] = px; mat[o + 13] = 0.125; mat[o + 14] = pz; mat[o + 15] = 1;
        const v = 0.75 + 0.5 * h, dry = q > 0.86 ? 1 : 0.25 * q; col[k * 3] = (0.105 + 0.16 * dry) * v; col[k * 3 + 1] = (0.165 + 0.05 * dry) * v; col[k * 3 + 2] = (0.042 + 0.05 * dry) * v; k++;
      }
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
