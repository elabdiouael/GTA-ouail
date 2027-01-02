/** Moving water for the fountains: a rippling basin and the curtain that runs over the bowl. */
import * as THREE from 'three';

const NOISE = `float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1,0)), f.x), mix(fh(i + vec2(0,1)), fh(i + vec2(1,1)), f.x), f.y); }`;

export function fountainParts(time: { value: number }) {
  const basin = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), pool = new THREE.MeshStandardMaterial({ color: 0x3f6a6c, roughness: 0.06, metalness: 0, envMapIntensity: 1.4, name: 'oujda_pool' });
  pool.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec2 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = position.xz; vAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec2 vOn; uniform float uTime;\n${NOISE}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { float r = length(vOn); vec2 d = vOn / max(r, 0.02); float w = cos(r * 46.0 - uTime * 7.0) * smoothstep(1.0, 0.35, r) * 0.10; vec2 q = vAt.xz * 7.0; float a = fn(q + uTime), b = fn(q.yx - uTime * 0.8);
          normal = normalize((viewMatrix * vec4(normalize(vec3(d.x * w + (a - 0.5) * 0.16, 1.0, d.y * w + (b - 0.5) * 0.16)), 0.0)).xyz); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float r = length(vOn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), 0.5 * smoothstep(0.10, 0.02, abs(r - 0.36)) * fn(vAt.xz * 24.0 + uTime * 3.0)); }');
  };
  // over the rim of the bowl and up from its middle
  const P = (l: [number, number][]) => new THREE.LatheGeometry(l.map(([a, b]) => new THREE.Vector2(a, b)), 28);
  const fall = P([[1.06, 1.77], [1.12, 1.70], [1.16, 1.45], [1.18, 1.1], [1.19, 0.5]]), jet = P([[0.30, 1.80], [0.24, 2.12], [0.14, 2.36], [0.05, 2.44], [0.02, 2.40], [0.03, 1.9]]), water = new THREE.MeshBasicMaterial({ color: 0xdfeef2, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, name: 'oujda_falling_water' });
  water.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; water.userData.shader = s;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFall; varying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFall = vec2(atan(position.z, position.x), position.y); vY = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vFall; varying float vY; uniform float uTime;\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float n = fn(vec2(vFall.x * 13.0, vFall.y * 3.0 + uTime * 5.5)) * 0.6 + fn(vec2(vFall.x * 31.0, vFall.y * 7.0 + uTime * 9.0)) * 0.4; diffuseColor.a = smoothstep(0.38, 0.85, n) * 0.62; }');
  };
  return { pool: [{ geometry: basin as THREE.BufferGeometry, material: pool as THREE.Material, shadow: false }], falls: [{ geometry: fall as THREE.BufferGeometry, material: water as THREE.Material, shadow: false }, { geometry: jet as THREE.BufferGeometry, material: water as THREE.Material, shadow: false }], water };
}
