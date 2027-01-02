import * as THREE from 'three';
import { TimeOfDay } from './types';

/**
 * Generates a high-dynamic-range procedural Sky + Studio Reflection Environment Map (IBL)
 * via PMREMGenerator so metallic clearcoat supercars, chrome rims, glass cabins, and wet
 * asphalt puddles genuinely mirror the golden-hour / noon / sunset / midnight sky!
 */
export function buildHDRIEnvironment(
  renderer: THREE.WebGLRenderer,
  tod: TimeOfDay
): THREE.Texture {
  const envScene = new THREE.Scene();

  const palette =
    tod === 'golden'
      ? { top: 0x1a569e, mid: 0x5c96cc, horizon: 0xffc680, ground: 0x3b2f2a, sun: 0xfff5d6, sunPos: [20, 12, -32] }
      : tod === 'noon'
      ? { top: 0x1970cf, mid: 0x7bc2f5, horizon: 0xdff2ff, ground: 0x5a5c60, sun: 0xffffff, sunPos: [10, 38, -14] }
      : tod === 'sunset'
      ? { top: 0x261e61, mid: 0x94487e, horizon: 0xff805c, ground: 0x2d1e29, sun: 0xffbe88, sunPos: [-22, 8, -34] }
      : { top: 0x071024, mid: 0x13284d, horizon: 0x254473, ground: 0x0c111d, sun: 0x99c4ff, sunPos: [-16, 22, -26] };

  const domeGeo = new THREE.SphereGeometry(50, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(palette.top) },
      uMid: { value: new THREE.Color(palette.mid) },
      uHorizon: { value: new THREE.Color(palette.horizon) },
      uGround: { value: new THREE.Color(palette.ground) },
      uSunCol: { value: new THREE.Color(palette.sun) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunCol;
      varying vec3 vPos;

      float envHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float envNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(envHash(i), envHash(i + vec2(1.0, 0.0)), f.x),
          mix(envHash(i + vec2(0.0, 1.0)), envHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        float y = vPos.y;
        vec3 col = y >= 0.0
          ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.26, y)), uTop, smoothstep(0.24, 0.85, y))
          : mix(uHorizon * 0.58, uGround, smoothstep(0.0, 0.38, -y));

        // Layered cloud bands in HDRI dome give car clearcoat hoods & wet puddles organic sky reflections!
        if (y > 0.04) {
          vec2 cuv = vPos.xz / (y + 0.24) * 1.4;
          float c = envNoise(cuv) * 0.6 + envNoise(cuv * 2.4 + vec2(4.2, 1.7)) * 0.4;
          float cloudMask = smoothstep(0.46, 0.78, c) * smoothstep(0.04, 0.2, y) * smoothstep(0.95, 0.35, y);
          col = mix(col, mix(uHorizon, uSunCol, 0.55) * 1.4, cloudMask * 0.62);
        }

        // Sharp horizon specular rim band (iconic automotive studio/sunset reflection line across car doors!)
        float horizonRim = exp(-abs(y) * 14.0);
        col += uHorizon * horizonRim * 0.45;

        gl_FragColor = vec4(col * 1.5, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // High-intensity HDRI sun disc for pinpoint clearcoat specular glints on sculpted curves
  const sunPanel = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 12, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.sun).multiplyScalar(5.0) })
  );
  sunPanel.position.set(palette.sunPos[0], palette.sunPos[1], palette.sunPos[2]);
  envScene.add(sunPanel);

  // Subtle architectural light strip accents in IBL (gives realistic city reflections along car flanks)
  const stripColor = tod === 'night' ? 0x38bdf8 : 0xffe2a8;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.6),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(stripColor).multiplyScalar(tod === 'night' ? 2.6 : 1.75),
        side: THREE.DoubleSide,
      })
    );
    strip.position.set(Math.cos(a) * 32, 4.2, Math.sin(a) * 32);
    strip.lookAt(0, 4.2, 0);
    envScene.add(strip);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(envScene, 0.025).texture;
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * Volumetric Sun God-Ray & Chandelier Light-Shaft Shader Material
 * Uses soft Fresnel edge falloff and smooth vertical dissipation for photorealistic light cones.
 */
export function createVolumetricBeamMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float edge = pow(abs(dot(vNormalView, vViewDir)), 1.65);
        float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float alpha = edge * verticalFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Custom Speed Motion Blur & Cinematic Filmic Vignette Post-Processing Shader
 * Blurs radially from screen center proportionally to driving velocity + subtle optical vignette.
 */
export const MotionBlurSpeedShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0.0 },
    uVignette: { value: 0.22 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uBlurStrength;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec4 col = texture2D(tDiffuse, vUv);
      if (uBlurStrength > 0.001) {
        vec2 stepUv = dir * uBlurStrength * dist * 0.045;
        col = col * 0.36
          + texture2D(tDiffuse, vUv - stepUv * 1.0) * 0.24
          + texture2D(tDiffuse, vUv - stepUv * 2.0) * 0.18
          + texture2D(tDiffuse, vUv - stepUv * 3.0) * 0.13
          + texture2D(tDiffuse, vUv - stepUv * 4.0) * 0.09;
      }

      // Subtle cinema lens vignette
      float vig = smoothstep(0.45, 1.08, dist);
      col.rgb *= (1.0 - vig * uVignette);
      gl_FragColor = col;
    }
  `,
};
