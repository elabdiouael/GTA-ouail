import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export interface LoadedCharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
  modelScale: number;
  sourceUrl: string;
}

export interface LoadedVehicleAsset {
  scene: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  size: THREE.Vector3;
  sourceUrl: string;
}

export interface CharacterMaterialOptions {
  castShadow: boolean;
  tintHex?: number;
  tintStrength?: number;
  darkenFactor?: number;
  metallicArmor?: boolean;
}

export interface CharacterBoneMap {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  leftFoot: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
  rightFoot: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  leftHand: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  rightForeArm: THREE.Bone | null;
  rightHand: THREE.Bone | null;
}

let textureCard: THREE.WebGLRenderer | null = null;
/** Lets models bring compressed (KTX2) textures; call before the first model is loaded. */
export const allowCompressedTextures = (renderer: THREE.WebGLRenderer) => { textureCard = renderer; };
let sharedLoader: GLTFLoader | null = null;
const gltfCache = new Map<string, Promise<GLTF | null>>();

function getGltfLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  if (textureCard) loader.setKTX2Loader(new KTX2Loader().setTranscoderPath('/basis/').detectSupport(textureCard));
  sharedLoader = loader;
  return loader;
}

function isValidGlbBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, true) === 0x46546c67;
}

export function loadGlbCached(url: string): Promise<GLTF | null> {
  const existing = gltfCache.get(url);
  if (existing) return existing;

  const task = (async (): Promise<GLTF | null> => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html')) return null;

      const buffer = await response.arrayBuffer();
      if (!isValidGlbBuffer(buffer)) return null;

      const loader = getGltfLoader();
      const gltf = await loader.parseAsync(buffer, '');
      return gltf;
    } catch {
      return null;
    }
  })();

  gltfCache.set(url, task);
  return task;
}

export function stripClipRootMotionXZ(clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  return clips.map((clip) => {
    const clean = clip.clone();
    for (const track of clean.tracks) {
      if (!/hips|pelvis/i.test(track.name) || !track.name.endsWith('.position')) {
        continue;
      }
      const vals = track.values;
      if (vals.length < 3) continue;
      const baseX = vals[0];
      const baseZ = vals[2];
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = baseX;
        vals[i + 2] = baseZ;
      }
    }
    return clean;
  });
}

export function enhanceCharacterMaterials(
  root: THREE.Object3D,
  options: CharacterMaterialOptions
) {
  const tintColor = options.tintHex !== undefined ? new THREE.Color(options.tintHex) : null;
  const tintStrength = options.tintStrength ?? 0.45;
  const darkenFactor = options.darkenFactor ?? 0.85;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    obj.castShadow = options.castShadow;
    obj.receiveShadow = true;
    obj.frustumCulled = false;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const objName = obj.name.toLowerCase();

    const clonedMats = srcMats.map((rawMat) => {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) return rawMat;
      const mat = rawMat.clone();

      const matName = `${mat.name} ${objName}`.toLowerCase();
      const isVisor = /visor|goggle|glass|lens/.test(matName);
      const isSkin = /skin|head|face|neck|hand|ear|lip/.test(matName) && !/vanguard/.test(matName);
      const isEye = /eye|cornea|iris/.test(matName);
      const isHair = /hair|beard|brow|lash/.test(matName);

      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 8;
      }
      if (mat.normalMap) mat.normalMap.anisotropy = 8;
      if (mat.roughnessMap) mat.roughnessMap.anisotropy = 8;

      if (isVisor) {
        mat.color.setHex(0x060b14);
        mat.roughness = 0.06;
        mat.metalness = 0.94;
        mat.envMapIntensity = 1.9;
      } else if (isEye) {
        mat.roughness = 0.08;
        mat.metalness = 0.15;
        mat.envMapIntensity = 1.4;
      } else if (isSkin) {
        mat.roughness = Math.max(0.5, Math.min(0.68, mat.roughness || 0.56));
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.72;
      } else if (isHair) {
        mat.roughness = Math.max(0.62, mat.roughness || 0.7);
        mat.metalness = Math.min(0.06, mat.metalness);
        mat.envMapIntensity = 0.72;
        if (mat.alphaMap || mat.transparent) {
          mat.alphaTest = Math.max(mat.alphaTest, 0.35);
          mat.side = THREE.DoubleSide;
        }
      } else {
        // Real cloth/tactical matte finish — kills bright plastic/cartoon sheen
        mat.roughness = options.metallicArmor ? 0.44 : Math.max(0.58, Math.min(0.88, mat.roughness || 0.72));
        mat.metalness = options.metallicArmor ? 0.34 : Math.min(0.18, mat.metalness);
        mat.envMapIntensity = 0.78;
        if (darkenFactor < 1) {
          mat.color.multiplyScalar(darkenFactor);
        }
        if (tintColor) {
          mat.color.lerp(tintColor, tintStrength);
        }
      }

      mat.needsUpdate = true;
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });
}

export async function instantiateCharacterGlb(
  urls: string | string[],
  targetHeight = 1.78,
  options: CharacterMaterialOptions = { castShadow: true },
  facingOffsetY = 0
): Promise<LoadedCharacterAsset | null> {
  const candidates = Array.isArray(urls) ? urls : [urls];
  let gltf: GLTF | null = null;
  let sourceUrl = '';

  for (const url of candidates) {
    const loaded = await loadGlbCached(url);
    if (loaded) {
      gltf = loaded;
      sourceUrl = url;
      break;
    }
  }
  if (!gltf) return null;

  const cloned = SkeletonUtils.clone(gltf.scene) as THREE.Group;
  enhanceCharacterMaterials(cloned, options);

  const wrapper = new THREE.Group();
  wrapper.add(cloned);

  cloned.rotation.y = facingOffsetY;
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(cloned);
  const size = new THREE.Vector3();
  box.getSize(size);

  const rawHeight = size.y > 0.25 && size.y < 300 ? size.y : targetHeight;
  const modelScale = targetHeight / rawHeight;
  cloned.scale.multiplyScalar(modelScale);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(cloned);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  cloned.position.x -= center.x;
  cloned.position.z -= center.z;
  cloned.position.y -= scaledBox.min.y;

  wrapper.updateMatrixWorld(true);

  return {
    scene: wrapper,
    animations: stripClipRootMotionXZ(gltf.animations || []),
    height: targetHeight,
    modelScale,
    sourceUrl,
  };
}

export async function instantiateVehicleGlb(
  urls: string | string[],
  targetLength: number,
  paintHex: number,
  castShadow = true,
  facingOffsetY = Math.PI
): Promise<LoadedVehicleAsset | null> {
  const candidates = Array.isArray(urls) ? urls : [urls];
  let gltf: GLTF | null = null;
  let sourceUrl = '';

  for (const url of candidates) {
    const loaded = await loadGlbCached(url);
    if (loaded) {
      gltf = loaded;
      sourceUrl = url;
      break;
    }
  }
  if (!gltf) return null;

  const cloned = gltf.scene.clone(true);
  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];

  const bodyPaintTemplate = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.52,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
  });

  const automotiveGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1524,
    metalness: 0.15,
    roughness: 0.04,
    transparent: true, // not `transmission`: that makes three.js draw the whole city twice
    opacity: 0.62,
    clearcoat: 1.0,
    envMapIntensity: 1.85,
  });

  const carbonTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0x12161f,
    metalness: 0.38,
    roughness: 0.34,
    clearcoat: 0.65,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.2,
  });

  const machinedAlloyMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee9,
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.45,
  });

  const rubberTireMat = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    metalness: 0.04,
    roughness: 0.88,
    envMapIntensity: 0.45,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.35,
    roughness: 0.28,
  });

  cloned.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    // Hide embedded baked shadow planes inside GLB (our engine handles dynamic ground shadows)
    const objName = obj.name.toLowerCase();
    if (/shadow|ground|plane/.test(objName)) {
      obj.visible = false;
      return;
    }

    obj.castShadow = castShadow;
    obj.receiveShadow = true;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const upgraded = srcMats.map((rawMat) => {
      const mName = `${rawMat.name} ${objName}`.toLowerCase();

      if (/(^|[_.\s-])(body|paint|carpaint|chassis|shell|exterior)([_.\s-]|$)/.test(mName) && !/under|shadow|light|glass/.test(mName)) {
        const pMat = bodyPaintTemplate.clone();
        paintMaterials.push(pMat);
        return pMat;
      }
      if (/glass|window|windshield|windscreen/.test(mName)) {
        return automotiveGlassMat;
      }
      if (/tire|tyre|rubber/.test(mName)) {
        return rubberTireMat;
      }
      if (/caliper|brake_pad/.test(mName)) {
        return caliperMat;
      }
      if (/rim|alloy|chrome|exhaust|disc|metal/.test(mName) && !/dark|black/.test(mName)) {
        return machinedAlloyMat;
      }
      if (/trim|carbon|grille|grill|diffuser|vent|plastic/.test(mName)) {
        return carbonTrimMat;
      }

      if (rawMat instanceof THREE.MeshStandardMaterial) {
        const mat = rawMat.clone();
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 8;
        }
        mat.envMapIntensity = 1.2;
        mat.needsUpdate = true;
        return mat;
      }
      return rawMat;
    });

    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
  });

  const wrapper = new THREE.Group();
  wrapper.add(cloned);

  cloned.rotation.y = facingOffsetY;
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(cloned);
  const rawSize = new THREE.Vector3();
  box.getSize(rawSize);

  const currentLen = Math.max(rawSize.z, 0.5);
  const scale = targetLength / currentLen;
  cloned.scale.multiplyScalar(scale);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(cloned);
  const center = new THREE.Vector3();
  const finalSize = new THREE.Vector3();
  scaledBox.getCenter(center);
  scaledBox.getSize(finalSize);

  cloned.position.x -= center.x;
  cloned.position.z -= center.z;
  cloned.position.y -= scaledBox.min.y;
  wrapper.updateMatrixWorld(true);

  // Auto-detect wheel nodes and re-parent them into clean wrapper-aligned steer/spin pivots
  const wheelNodes: THREE.Object3D[] = [];
  const seenWheelSet = new Set<THREE.Object3D>();
  cloned.traverse((obj) => {
    const n = obj.name.toLowerCase();
    if (!/^wheel[_.-]?(fl|fr|rl|rr|front|rear|lf|rf|lr|lb|rb|\d)/i.test(n)) return;
    let ancestor = obj.parent;
    while (ancestor) {
      if (seenWheelSet.has(ancestor)) return;
      ancestor = ancestor.parent;
    }
    seenWheelSet.add(obj);
    wheelNodes.push(obj);
  });

  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  for (const wNode of wheelNodes) {
    const wBox = new THREE.Box3().setFromObject(wNode);
    const wCenter = new THREE.Vector3();
    wBox.getCenter(wCenter);
    wrapper.worldToLocal(wCenter);

    const steerPivot = new THREE.Group();
    steerPivot.position.copy(wCenter);
    wrapper.add(steerPivot);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);
    spinGroup.attach(wNode);

    wheels.push(spinGroup);
    // In wrapper space +Z is car forward; wheels ahead of center Z are front steering wheels
    if (wCenter.z > 0.25) {
      frontSteerPivots.push(steerPivot);
    }
  }

  return {
    scene: wrapper,
    paintMaterials,
    wheels,
    frontSteerPivots,
    size: finalSize,
    sourceUrl,
  };
}

function normalizeBoneKey(name: string): string {
  return name
    .replace(/^mixamorig\d*:?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

export function retargetClipsToSkeleton(
  sourceClips: THREE.AnimationClip[],
  targetRoot: THREE.Object3D
): THREE.AnimationClip[] {
  const targetBoneByKey = new Map<string, string>();
  targetRoot.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      targetBoneByKey.set(normalizeBoneKey(obj.name), obj.name);
    }
  });

  if (targetBoneByKey.size === 0) return [];

  const result: THREE.AnimationClip[] = [];
  for (const clip of sourceClips) {
    if (/t-?pose/i.test(clip.name)) continue;

    const mappedTracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx <= 0) continue;

      const nodePath = track.name.slice(0, dotIdx);
      const prop = track.name.slice(dotIdx + 1);
      if (prop !== 'quaternion') continue;

      const boneShort = nodePath.split('/').pop() || nodePath;
      const targetBone = targetBoneByKey.get(normalizeBoneKey(boneShort));
      if (!targetBone) continue;

      const clonedTrack = track.clone();
      clonedTrack.name = `${targetBone}.${prop}`;
      mappedTracks.push(clonedTrack);
    }

    if (mappedTracks.length > 0) {
      result.push(new THREE.AnimationClip(clip.name, clip.duration, mappedTracks));
    }
  }
  return result;
}

export function findCharacterBones(root: THREE.Object3D): CharacterBoneMap {
  const bones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      bones.push(obj);
    }
  });

  const pick = (patterns: RegExp[]): THREE.Bone | null => {
    for (const rx of patterns) {
      const hit = bones.find((b) => rx.test(b.name));
      if (hit) return hit;
    }
    return null;
  };

  return {
    hips: pick([/hips$/i, /pelvis/i, /root.*hip/i]),
    spine: pick([/spine$/i, /spine_01/i, /spine\.001/i]),
    spine1: pick([/spine1$/i, /spine_02/i, /spine\.002/i, /chest/i]),
    spine2: pick([/spine2$/i, /spine_03/i, /spine\.003/i, /upper.*chest/i]),
    neck: pick([/neck/i]),
    head: pick([/head$/i, /head_01/i]),
    leftUpLeg: pick([/leftupleg/i, /thigh[_.]?l$/i, /l[_.]?thigh/i, /upleg[_.]?l/i]),
    leftLeg: pick([/leftleg$/i, /calf[_.]?l$/i, /shin[_.]?l$/i, /l[_.]?calf/i, /leg[_.]?l/i]),
    leftFoot: pick([/leftfoot$/i, /foot[_.]?l$/i, /l[_.]?foot/i]),
    rightUpLeg: pick([/rightupleg/i, /thigh[_.]?r$/i, /r[_.]?thigh/i, /upleg[_.]?r/i]),
    rightLeg: pick([/rightleg$/i, /calf[_.]?r$/i, /shin[_.]?r$/i, /r[_.]?calf/i, /leg[_.]?r/i]),
    rightFoot: pick([/rightfoot$/i, /foot[_.]?r$/i, /r[_.]?foot/i]),
    leftArm: pick([/leftarm$/i, /upperarm[_.]?l/i, /upper_arm[_.]?l/i, /l[_.]?upperarm/i]),
    leftForeArm: pick([/leftforearm$/i, /lowerarm[_.]?l/i, /forearm[_.]?l/i, /l[_.]?forearm/i]),
    leftHand: pick([/lefthand$/i, /hand[_.]?l$/i, /l[_.]?hand/i]),
    rightArm: pick([/rightarm$/i, /upperarm[_.]?r$/i, /upper_arm[_.]?r/i, /r[_.]?upperarm/i]),
    rightForeArm: pick([/rightforearm$/i, /lowerarm[_.]?r$/i, /forearm[_.]?r$/i, /r[_.]?forearm/i]),
    rightHand: pick([/righthand$/i, /hand[_.]?r$/i, /r[_.]?hand/i]),
  };
}