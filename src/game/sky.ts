/** Everything above and around the city: sky dome, sun, sky light, and the light pillar that marks a mission target. */
import * as THREE from 'three';
import type { SkyUniforms } from './environment';
import { createVolumetricBeamMaterial } from './shaders';
import { TimeOfDay } from './types';

export interface Sky {
  beaconGroup: THREE.Group;
  beaconRing: THREE.Mesh;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyMesh: THREE.Mesh;
  skyUniforms: SkyUniforms;
  applyTimeOfDay: (tod: TimeOfDay, scene: THREE.Scene) => void;
}

export function buildSky(scene: THREE.Scene, isSoftwareGl: boolean): Sky {
  // sky dome: a photograph once it has loaded, painted clouds until then
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x13427a) },
    midColor: { value: new THREE.Color(0x3b7cb8) },
    horizonColor: { value: new THREE.Color(0xf7b97e) },
    bottomColor: { value: new THREE.Color(0xd99b66) },
    sunDir: { value: new THREE.Vector3(0.55, 0.34, -0.76).normalize() },
    sunColor: { value: new THREE.Color(0xfff1cc) },
    uPhoto: { value: null as THREE.Texture | null }, uHas: { value: 0 }, uTurn: { value: 0 }, uHaze: { value: new THREE.Color() }, uExposure: { value: 1 }, uDisc: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor, uHaze; uniform sampler2D uPhoto; uniform float uHas, uTurn, uExposure, uDisc;
      varying vec3 vLocalDir;
      // the photograph is already developed: undo the tone curve that follows, so it ends up on screen as it was taken
      vec3 undevelop(vec3 c) {
        vec3 y = mat3(0.643038, 0.059269, 0.005962, 0.311187, 0.931436, 0.063929, 0.045775, 0.009295, 0.930118) * min(c, 0.965);
        vec3 a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, k = -(0.000090537 + 0.238081 * y), v = (-b + sqrt(max(b * b - 4.0 * a * k, 0.0))) / (2.0 * a);
        return max(mat3(1.764741, -0.147028, -0.036337, -0.675778, 1.160251, -0.162436, -0.088963, -0.013223, 1.198773) * v, 0.0) * 0.6 / uExposure;
      }

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 6; i++) {
          v += a * skyNoise(p);
          p = p * 2.08 + vec2(13.7, 7.3);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = dir.y;
        if (uHas > 0.5) {
          vec2 at = vec2(fract(uTurn - atan(dir.x, dir.z) / 6.2831853), clamp(asin(clamp(h, -1.0, 1.0)) / 1.5707963, 0.004, 0.998));
          vec3 sky = mix(uHaze, undevelop(texture2D(uPhoto, at).rgb), smoothstep(-0.01, 0.13, h)); float d = max(dot(dir, sunDir), 0.0);
          gl_FragColor = vec4(sky + sunColor * uDisc * (smoothstep(0.99985, 0.99995, d) * 14.0 + pow(d, 900.0) * 1.5), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        vec3 col;
        if (h >= 0.0) {
          vec3 lower = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(lower, topColor, smoothstep(0.22, 0.78, h));
        } else {
          col = mix(horizonColor, bottomColor, pow(min(-h * 3.0, 1.0), 0.6));
        }

        float sunDot = max(dot(dir, normalize(sunDir)), 0.0);

        if (h > 0.025) {
          vec2 cloudUv = dir.xz / (h + 0.16) * 0.95;
          float n = skyFbm(cloudUv + 0.55 * vec2(skyFbm(cloudUv * 1.3), skyFbm(cloudUv * 1.3 + 7.1)));
          float cloudDensity = smoothstep(0.47, 0.76, n) * smoothstep(0.025, 0.14, h) * smoothstep(0.92, 0.28, h);
          vec3 cloudShadow = mix(midColor * 0.62, horizonColor * 0.78, 0.45);
          vec3 cloudLit = mix(horizonColor * 1.15, sunColor * 1.28, pow(sunDot, 2.2) * 0.75 + 0.25);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.48, 0.78, n + sunDot * 0.18));
          col = mix(col, cloudCol, cloudDensity * 0.72);
        }

        float sunGlow = pow(sunDot, 10.0) * 0.14;
        float sunHalo = pow(sunDot, 90.0) * 0.34;
        float sunDisc = smoothstep(0.9990, 0.9996, sunDot) * 9.0;
        col += sunColor * (sunGlow + sunHalo + sunDisc);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1950, 28, 18), skyMat);
  scene.add(skyMesh);

  // sun and sky light
  const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x6b5848, 0.82);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.35);
  sunLight.position.set(160, 145, 95);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 420;
    const d = 120;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.035;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  // mission target
  const beaconGroup = new THREE.Group();
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 95, 20, 1, true), createVolumetricBeamMaterial(0xfbbf24, 0.26));
  pillar.position.y = 47.5;
  const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.42, 8, 28), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  beaconRing.rotation.x = Math.PI * 0.5;
  beaconRing.position.y = 1.2;
  beaconGroup.add(pillar, beaconRing);
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  const applyTimeOfDay = (tod: TimeOfDay, targetScene: THREE.Scene) => {
    if (tod === 'golden') {
      skyUniforms.topColor.value.setHex(0x164a8a);
      skyUniforms.midColor.value.setHex(0x4b87c4);
      skyUniforms.horizonColor.value.setHex(0xf6bd85);
      skyUniforms.bottomColor.value.setHex(0xd49c72);
      skyUniforms.sunDir.value.set(160, 134, -180).normalize();
      skyUniforms.sunColor.value.setHex(0xfff0c4);
      targetScene.fog = new THREE.FogExp2(0xecc29c, 0.00105);
      sunLight.color.setHex(0xffe3c0);
      sunLight.intensity = 4.6;
      sunLight.position.set(160, 134, -180);
      hemiLight.color.setHex(0xf0e9da);
      hemiLight.groundColor.setHex(0xd0ac86);           // sunlit streets light the shaded walls
      hemiLight.intensity = 1.55;
    } else if (tod === 'noon') {
      skyUniforms.topColor.value.setHex(0x1264c4);
      skyUniforms.midColor.value.setHex(0x5ea8e8);
      skyUniforms.horizonColor.value.setHex(0xbde2fa);
      skyUniforms.bottomColor.value.setHex(0x8ec1e6);
      skyUniforms.sunDir.value.set(150, 245, -169).normalize();
      skyUniforms.sunColor.value.setHex(0xffffff);
      targetScene.fog = new THREE.FogExp2(0xb6dcf5, 0.0008);
      sunLight.color.setHex(0xfff8eb);
      sunLight.intensity = 3.5;
      sunLight.position.set(150, 245, -169);
      hemiLight.color.setHex(0xeeeee6);
      hemiLight.groundColor.setHex(0xc4ae92);
      hemiLight.intensity = 1.35;
    } else if (tod === 'sunset') {
      skyUniforms.topColor.value.setHex(0x22365f);
      skyUniforms.midColor.value.setHex(0x7a6a86);
      skyUniforms.horizonColor.value.setHex(0xf3a271);
      skyUniforms.bottomColor.value.setHex(0xb07a62);
      skyUniforms.sunDir.value.set(-160, 26, -190).normalize();
      skyUniforms.sunColor.value.setHex(0xffb580);
      targetScene.fog = new THREE.FogExp2(0xd9a07e, 0.0011);
      sunLight.color.setHex(0xffc493);
      sunLight.intensity = 2.7;
      sunLight.position.set(-160, 58, -190);
      hemiLight.color.setHex(0xb4a8d0);
      hemiLight.groundColor.setHex(0x4a3240);
      hemiLight.intensity = 0.5;
    } else {
      skyUniforms.topColor.value.setHex(0x040814);
      skyUniforms.midColor.value.setHex(0x0d1b36);
      skyUniforms.horizonColor.value.setHex(0x1a3154);
      skyUniforms.bottomColor.value.setHex(0x091121);
      skyUniforms.sunDir.value.set(-140, 69, -163).normalize();
      skyUniforms.sunColor.value.setHex(0xb8d4ff);
      targetScene.fog = new THREE.FogExp2(0x12223d, 0.00145);
      sunLight.color.setHex(0x88b2f2);
      sunLight.intensity = 0.55;
      sunLight.position.set(-140, 90, -163);
      hemiLight.color.setHex(0x8f8a92);
      hemiLight.groundColor.setHex(0x6a5138);
      hemiLight.intensity = 0.8;
    }
  };

  applyTimeOfDay('golden', scene);
  return { beaconGroup, beaconRing, sunLight, hemiLight, skyMesh, skyUniforms, applyTimeOfDay };
}
