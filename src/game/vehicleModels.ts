import * as THREE from 'three';
import { VehicleBrand } from './types';
import { instantiateVehicleGlb } from './glbAssets';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverSeat: THREE.Group;
  passengerSeat: THREE.Group;
  driverDoorPivot?: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Group[];
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  paintMat: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  blinkerLeftMat?: THREE.MeshStandardMaterial;
  blinkerRightMat?: THREE.MeshStandardMaterial;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  setDoorOpen: (openRatio: number) => void;
}

interface VehicleTextureBag {
  contactShadowMap: THREE.Texture;
}

type Archetype = 'supercar' | 'muscle' | 'police_car' | 'suv' | 'swat' | 'taxi' | 'heli';

interface ArchetypeConfig {
  archetype: Archetype;
  length: number;
  width: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelBaseHalf: number;
  trackHalf: number;
  useFerrariGlb: boolean;
  glbScaleX: number;
  glbScaleY: number;
  seatY: number;
  seatZ: number;
  seatX: number;
  doorHingeZ: number;
  doorLength: number;
  doorHeight: number;
  doorBottomY: number;
  doorWindowH: number;
}

let sharedWheelGeos: {
  spoke: THREE.BoxGeometry;
  hub: THREE.CylinderGeometry;
  disc: THREE.CylinderGeometry;
  caliper: THREE.BoxGeometry;
  beamCone: THREE.ConeGeometry;
  shadowPlane: THREE.PlaneGeometry;
} | null = null;

function getSharedWheelGeos() {
  if (sharedWheelGeos) return sharedWheelGeos;
  const beamCone = new THREE.ConeGeometry(0.95, 11.5, 14, 1, true);
  beamCone.translate(0, -5.75, 0);
  beamCone.rotateX(-Math.PI * 0.5);

  sharedWheelGeos = {
    spoke: new THREE.BoxGeometry(0.04, 0.24, 0.036),
    hub: new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12),
    disc: new THREE.CylinderGeometry(0.22, 0.22, 0.032, 18),
    caliper: new THREE.BoxGeometry(0.075, 0.14, 0.1),
    beamCone,
    shadowPlane: new THREE.PlaneGeometry(1, 1),
  };
  return sharedWheelGeos;
}

function resolveArchetype(brand: VehicleBrand): ArchetypeConfig {
  const b = String(brand).toLowerCase();

  if (b.includes('heli') || b.includes('chopper') || b.includes('air')) {
    return {
      archetype: 'heli',
      length: 7.2,
      width: 2.3,
      wheelRadius: 0,
      wheelWidth: 0,
      wheelBaseHalf: 0,
      trackHalf: 0,
      useFerrariGlb: false,
      glbScaleX: 1,
      glbScaleY: 1,
      seatY: 1.05,
      seatZ: 0.9,
      seatX: 0.42,
      doorHingeZ: 1.1,
      doorLength: 0.9,
      doorHeight: 0.8,
      doorBottomY: 0.8,
      doorWindowH: 0.4,
    };
  }
  if (b.includes('swat') || b.includes('insurgent') || b.includes('armored')) {
    return {
      archetype: 'swat',
      length: 5.05,
      width: 2.24,
      wheelRadius: 0.46,
      wheelWidth: 0.34,
      wheelBaseHalf: 1.56,
      trackHalf: 1.04,
      useFerrariGlb: false,
      glbScaleX: 1,
      glbScaleY: 1,
      seatY: 1.02,
      seatZ: 0.18,
      seatX: 0.48,
      doorHingeZ: 0.78,
      doorLength: 1.16,
      doorHeight: 0.76,
      doorBottomY: 0.54,
      doorWindowH: 0.54,
    };
  }
  if (b.includes('suv') || b.includes('wagon') || b.includes('urus') || b.includes('range') || b.includes('g63') || b.includes('4x4')) {
    return {
      archetype: 'suv',
      length: 4.88,
      width: 2.14,
      wheelRadius: 0.44,
      wheelWidth: 0.32,
      wheelBaseHalf: 1.52,
      trackHalf: 0.99,
      useFerrariGlb: false,
      glbScaleX: 1,
      glbScaleY: 1,
      seatY: 0.98,
      seatZ: 0.15,
      seatX: 0.46,
      doorHingeZ: 0.74,
      doorLength: 1.14,
      doorHeight: 0.72,
      doorBottomY: 0.52,
      doorWindowH: 0.48,
    };
  }
  if (b.includes('taxi') || b.includes('dacia') || b.includes('peugeot') || b.includes('fiat')) {
    return {
      archetype: 'taxi',
      length: 4.05,
      width: 1.84,
      wheelRadius: 0.34,
      wheelWidth: 0.24,
      wheelBaseHalf: 1.26,
      trackHalf: 0.85,
      useFerrariGlb: false,
      glbScaleX: 1,
      glbScaleY: 1,
      seatY: 0.72,
      seatZ: 0.08,
      seatX: 0.38,
      doorHingeZ: 0.68,
      doorLength: 1.02,
      doorHeight: 0.56,
      doorBottomY: 0.38,
      doorWindowH: 0.4,
    };
  }
  if (b.includes('police') || b.includes('scpd') || b.includes('cruiser') || b.includes('interceptor')) {
    return {
      archetype: 'police_car',
      length: 4.86,
      width: 2.04,
      wheelRadius: 0.38,
      wheelWidth: 0.28,
      wheelBaseHalf: 1.46,
      trackHalf: 0.94,
      useFerrariGlb: true,
      glbScaleX: 1.0,
      glbScaleY: 1.12,
      seatY: 0.64,
      seatZ: -0.05,
      seatX: 0.41,
      doorHingeZ: 0.76,
      doorLength: 1.28,
      doorHeight: 0.54,
      doorBottomY: 0.32,
      doorWindowH: 0.32,
    };
  }
  if (b.includes('muscle') || b.includes('dodge') || b.includes('challenger') || b.includes('charger') || b.includes('mustang')) {
    return {
      archetype: 'muscle',
      length: 4.82,
      width: 2.06,
      wheelRadius: 0.39,
      wheelWidth: 0.3,
      wheelBaseHalf: 1.45,
      trackHalf: 0.95,
      useFerrariGlb: true,
      glbScaleX: 1.02,
      glbScaleY: 1.08,
      seatY: 0.62,
      seatZ: -0.08,
      seatX: 0.42,
      doorHingeZ: 0.76,
      doorLength: 1.28,
      doorHeight: 0.52,
      doorBottomY: 0.3,
      doorWindowH: 0.3,
    };
  }

  return {
    archetype: 'supercar',
    length: 4.78,
    width: 2.08,
    wheelRadius: 0.37,
    wheelWidth: 0.31,
    wheelBaseHalf: 1.44,
    trackHalf: 0.96,
    useFerrariGlb: true,
    glbScaleX: 1.0,
    glbScaleY: 1.0,
    seatY: 0.54,
    seatZ: -0.08,
    seatX: 0.41,
    doorHingeZ: 0.74,
    doorLength: 1.26,
    doorHeight: 0.48,
    doorBottomY: 0.28,
    doorWindowH: 0.26,
  };
}

function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 8,
  });

  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createDriverDoorAssembly(
  cfg: ArchetypeConfig,
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  castShadow: boolean
): THREE.Group {
  // Pivot sits right at the front A-pillar hinge on the driver side (+X)
  const pivot = new THREE.Group();
  pivot.position.set(cfg.width * 0.5 - 0.02, cfg.doorBottomY, cfg.doorHingeZ);

  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, cfg.doorHeight, cfg.doorLength),
    paintMat
  );
  panel.position.set(-0.02, cfg.doorHeight * 0.5, -cfg.doorLength * 0.5);
  panel.castShadow = castShadow;
  panel.receiveShadow = true;
  pivot.add(panel);

  // Dark inner door card trim (visible when door swings open)
  const innerCard = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, cfg.doorHeight * 0.86, cfg.doorLength * 0.92),
    trimMat
  );
  innerCard.position.set(-0.052, cfg.doorHeight * 0.5, -cfg.doorLength * 0.5);
  pivot.add(innerCard);

  // Tinted door window glass
  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, cfg.doorWindowH, cfg.doorLength * 0.82),
    glassMat
  );
  win.position.set(-0.045, cfg.doorHeight + cfg.doorWindowH * 0.44, -cfg.doorLength * 0.52);
  win.rotation.z = 0.22;
  pivot.add(win);

  // Exterior chrome door handle
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.036, 0.16), chromeMat);
  handle.position.set(0.022, cfg.doorHeight * 0.78, -cfg.doorLength * 0.78);
  pivot.add(handle);

  // Side mirror mounted near the hinge
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.12), paintMat);
  mirror.position.set(0.075, cfg.doorHeight * 0.92, -0.14);
  pivot.add(mirror);

  return pivot;
}

function createSculptedWheel(
  radius: number,
  width: number,
  side: -1 | 1,
  isFront: boolean,
  rubberMat: THREE.Material,
  alloyMat: THREE.Material,
  darkMetalMat: THREE.Material,
  caliperMat: THREE.Material,
  castShadow: boolean
): { steerPivot: THREE.Group; spinGroup: THREE.Group } {
  const g = getSharedWheelGeos();
  const steerPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerPivot.add(spinGroup);

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI * 0.5);
  const tire = new THREE.Mesh(tireGeo, rubberMat);
  tire.castShadow = castShadow;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  const rimRadius = radius * 0.68;
  const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 20);
  barrelGeo.rotateZ(Math.PI * 0.5);
  const barrel = new THREE.Mesh(barrelGeo, darkMetalMat);
  spinGroup.add(barrel);

  const lipGeo = new THREE.TorusGeometry(rimRadius * 0.96, 0.024, 8, 22);
  lipGeo.rotateY(Math.PI * 0.5);
  const lip = new THREE.Mesh(lipGeo, alloyMat);
  lip.position.x = side * (width * 0.43);
  spinGroup.add(lip);

  const spokeScale = radius / 0.37;
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(g.spoke, alloyMat);
    spoke.scale.set(1, spokeScale, 1);
    spoke.position.set(
      side * (width * 0.38),
      Math.cos(ang) * rimRadius * 0.48,
      Math.sin(ang) * rimRadius * 0.48
    );
    spoke.rotation.x = ang;
    spinGroup.add(spoke);
  }

  const hub = new THREE.Mesh(g.hub, alloyMat);
  hub.rotation.z = Math.PI * 0.5;
  hub.position.x = side * (width * 0.41);
  spinGroup.add(hub);

  const disc = new THREE.Mesh(g.disc, alloyMat);
  disc.scale.setScalar(spokeScale);
  disc.rotation.z = Math.PI * 0.5;
  disc.position.x = side * (width * 0.2);
  spinGroup.add(disc);

  const caliper = new THREE.Mesh(g.caliper, caliperMat);
  caliper.position.set(side * (width * 0.22), 0.02, isFront ? -radius * 0.36 : radius * 0.36);
  steerPivot.add(caliper);

  return { steerPivot, spinGroup };
}

function buildPoliceLightbar(
  yTop: number,
  zPos: number,
  width: number,
  darkTrimMat: THREE.Material,
  sirenRedMat: THREE.MeshStandardMaterial,
  sirenBlueMat: THREE.MeshStandardMaterial
): THREE.Group {
  const bar = new THREE.Group();
  bar.position.set(0, yTop, zPos);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.22), darkTrimMat);
  bar.add(housing);

  const redPod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.085, 0.19), sirenRedMat);
  redPod.position.set(-width * 0.26, 0.015, 0);
  const bluePod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.085, 0.19), sirenBlueMat);
  bluePod.position.set(width * 0.26, 0.015, 0);
  bar.add(redPod, bluePod);

  for (const sx of [-width * 0.38, width * 0.38]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.16), darkTrimMat);
    foot.position.set(sx, -0.045, 0);
    bar.add(foot);
  }
  return bar;
}

function buildSculptedGroundCar(
  cfg: ArchetypeConfig,
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  brakeLightMat: THREE.MeshStandardMaterial,
  reverseLightMat: THREE.MeshStandardMaterial,
  blinkerLeftMat: THREE.MeshStandardMaterial,
  blinkerRightMat: THREE.MeshStandardMaterial,
  castShadow: boolean
): THREE.Group {
  const grp = new THREE.Group();
  const halfL = cfg.length * 0.5;
  const halfW = cfg.width * 0.5;

  const setSh = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  let bodyProfile: [number, number][];
  let cabinProfile: [number, number][];
  let cabinWidthRatio = 0.88;

  if (cfg.archetype === 'swat' || cfg.archetype === 'suv') {
    const h = cfg.archetype === 'swat' ? 1.98 : 1.84;
    bodyProfile = [
      [-halfL, 0.42],
      [-halfL + 0.08, 1.18],
      [-halfL + 0.22, h],
      [0.45, h],
      [0.95, 1.24],
      [halfL - 0.16, 1.16],
      [halfL, 0.84],
      [halfL - 0.06, 0.4],
    ];
    cabinProfile = [
      [-halfL + 0.24, 1.22],
      [-halfL + 0.34, h - 0.09],
      [0.42, h - 0.09],
      [0.9, 1.22],
    ];
    cabinWidthRatio = 0.96;
  } else if (cfg.archetype === 'taxi') {
    bodyProfile = [
      [-halfL, 0.32],
      [-halfL + 0.08, 0.88],
      [-halfL + 0.32, 0.95],
      [-0.95, 1.44],
      [0.42, 1.44],
      [0.95, 0.94],
      [halfL - 0.14, 0.86],
      [halfL, 0.56],
      [halfL - 0.05, 0.3],
    ];
    cabinProfile = [
      [-halfL + 0.42, 0.97],
      [-0.92, 1.38],
      [0.38, 1.38],
      [0.92, 0.97],
    ];
    cabinWidthRatio = 0.94;
  } else {
    const roofH = cfg.archetype === 'supercar' ? 1.18 : 1.3;
    bodyProfile = [
      [-halfL, 0.26],
      [-halfL + 0.08, 0.82],
      [-1.08, 0.9],
      [-0.55, roofH],
      [0.38, roofH],
      [1.06, 0.84],
      [halfL - 0.18, 0.68],
      [halfL, 0.36],
      [halfL - 0.08, 0.2],
    ];
    cabinProfile = [
      [-1.0, 0.86],
      [-0.5, roofH - 0.04],
      [0.34, roofH - 0.04],
      [0.98, 0.84],
    ];
    cabinWidthRatio = 0.9;
  }

  const bodyGeo = extrudeSideProfile(bodyProfile, cfg.width - 0.1, 0.09, 0.09);
  grp.add(setSh(new THREE.Mesh(bodyGeo, paintMat)));

  const glassGeo = extrudeSideProfile(cabinProfile, cfg.width * cabinWidthRatio, 0.035, 0.035);
  grp.add(new THREE.Mesh(glassGeo, glassMat));

  // Front & rear dark bumpers + chrome trim bar so cars never look like flat painted blocks
  const frontBumper = setSh(
    new THREE.Mesh(new THREE.BoxGeometry(cfg.width - 0.06, 0.24, 0.22), trimMat)
  );
  frontBumper.position.set(0, 0.4, halfL - 0.04);
  const rearBumper = setSh(
    new THREE.Mesh(new THREE.BoxGeometry(cfg.width - 0.06, 0.24, 0.2), trimMat)
  );
  rearBumper.position.set(0, 0.42, -halfL + 0.04);
  grp.add(frontBumper, rearBumper);

  const underChassis = setSh(
    new THREE.Mesh(new THREE.BoxGeometry(cfg.width - 0.18, 0.16, cfg.length - 0.32), trimMat)
  );
  underChassis.position.set(0, 0.28, 0);
  grp.add(underChassis);

  const grilleY = cfg.archetype === 'swat' || cfg.archetype === 'suv' ? 0.84 : 0.58;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(cfg.width * 0.54, 0.24, 0.08), trimMat);
  grille.position.set(0, grilleY, halfL - 0.01);
  const grilleChrome = new THREE.Mesh(new THREE.BoxGeometry(cfg.width * 0.56, 0.035, 0.09), chromeMat);
  grilleChrome.position.set(0, grilleY + 0.12, halfL - 0.01);
  grp.add(grille, grilleChrome);

  // License plates (front & rear)
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
  const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.03), plateMat);
  plateF.position.set(0, 0.42, halfL + 0.07);
  const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.03), plateMat);
  plateR.position.set(0, 0.48, -halfL - 0.05);
  grp.add(plateF, plateR);

  for (const ex of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12), chromeMat);
    pipe.rotation.x = Math.PI * 0.5;
    pipe.position.set(ex, 0.28, -halfL - 0.02);
    grp.add(pipe);
  }

  // Passenger-side mirror (driver-side mirror lives on driverDoorPivot so it swings with the door!)
  const mirrorY = cfg.archetype === 'swat' || cfg.archetype === 'suv' ? 1.28 : 0.92;
  const passMir = setSh(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.12), paintMat));
  passMir.position.set(-(halfW + 0.05), mirrorY, 0.52);
  grp.add(passMir);

  const lightY = cfg.archetype === 'swat' || cfg.archetype === 'suv' ? 0.92 : 0.64;
  const tailY = cfg.archetype === 'swat' || cfg.archetype === 'suv' ? 0.96 : 0.72;
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), headlightMat);
    hl.position.set(side * (halfW - 0.32), lightY, halfL - 0.02);
    grp.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.07), brakeLightMat);
    tl.position.set(side * (halfW - 0.34), tailY, -halfL + 0.01);
    grp.add(tl);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.06), reverseLightMat);
    rev.position.set(side * (halfW - 0.62), tailY - 0.02, -halfL + 0.01);
    grp.add(rev);

    const blinkMat = side < 0 ? blinkerLeftMat : blinkerRightMat;
    const blF = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.06), blinkMat);
    blF.position.set(side * (halfW - 0.14), lightY - 0.04, halfL - 0.05);
    const blR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.06), blinkMat);
    blR.position.set(side * (halfW - 0.14), tailY - 0.03, -halfL + 0.02);
    grp.add(blF, blR);
  }

  if (cfg.archetype === 'taxi') {
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const signBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.22), trimMat);
    signBase.position.set(0, 1.49, 0.05);
    const signGlow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.16), signMat);
    signGlow.position.set(0, 1.56, 0.05);
    grp.add(signBase, signGlow);

    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, 2.35), stripeMat);
      stripe.position.set(side * (halfW - 0.01), 0.72, -0.02);
      grp.add(stripe);
    }
  } else if (cfg.archetype === 'swat') {
    const bull = setSh(new THREE.Mesh(new THREE.BoxGeometry(cfg.width * 0.86, 0.42, 0.18), trimMat));
    bull.position.set(0, 0.78, halfL + 0.12);
    grp.add(bull);

    const roofHatch = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.1, 16), trimMat));
    roofHatch.position.set(0, 2.04, -0.35);
    grp.add(roofHatch);

    for (const side of [-1, 1]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 2.3), trimMat);
      step.position.set(side * (halfW + 0.04), 0.38, 0);
      grp.add(step);
    }
  } else if (cfg.archetype === 'suv') {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.1), chromeMat);
      rail.position.set(side * (halfW * 0.72), 1.9, -0.55);
      grp.add(rail);
    }
    const spare = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 18), trimMat));
    spare.rotation.x = Math.PI * 0.5;
    spare.position.set(0, 1.05, -halfL - 0.1);
    grp.add(spare);
  }

  return grp;
}

function buildSculptedHelicopter(
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  sirenRedMat: THREE.MeshStandardMaterial | undefined,
  sirenBlueMat: THREE.MeshStandardMaterial | undefined,
  isPolice: boolean,
  castShadow: boolean
): {
  heliGroup: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
} {
  const heliGroup = new THREE.Group();
  const setSh = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  const fuseProfile: [number, number][] = [
    [-1.65, 0.95],
    [-1.2, 2.02],
    [0.55, 2.15],
    [1.65, 1.78],
    [2.38, 1.15],
    [2.1, 0.72],
    [-1.35, 0.72],
  ];
  const fuselage = setSh(new THREE.Mesh(extrudeSideProfile(fuseProfile, 1.72, 0.16, 0.16), paintMat));
  heliGroup.add(fuselage);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 16), glassMat);
  canopy.scale.set(0.92, 0.68, 1.38);
  canopy.position.set(0, 1.48, 1.18);
  heliGroup.add(canopy);

  const tailBoom = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 4.1, 14), paintMat));
  tailBoom.rotation.x = Math.PI * 0.5;
  tailBoom.position.set(0, 1.42, -3.15);
  heliGroup.add(tailBoom);

  const fin = setSh(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.18, 0.64), paintMat));
  fin.position.set(0, 1.85, -5.05);
  fin.rotation.x = -0.22;
  heliGroup.add(fin);

  const hStab = setSh(new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.36), trimMat));
  hStab.position.set(0, 1.44, -4.45);
  heliGroup.add(hStab);

  for (const side of [-1, 1]) {
    const skid = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 10), trimMat));
    skid.rotation.x = Math.PI * 0.5;
    skid.position.set(side * 1.06, 0.08, 0.15);
    heliGroup.add(skid);

    for (const sz of [-0.75, 1.05]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), chromeMat);
      strut.position.set(side * 0.85, 0.44, sz);
      strut.rotation.z = side * 0.35;
      heliGroup.add(strut);
    }
  }

  const turbine = setSh(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.55, 14), trimMat));
  turbine.rotation.x = Math.PI * 0.5;
  turbine.position.set(0, 2.28, -0.35);
  heliGroup.add(turbine);

  const searchLight = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 12), headlightMat);
  searchLight.rotation.x = Math.PI * 0.4;
  searchLight.position.set(0, 0.78, 2.22);
  heliGroup.add(searchLight);

  if (isPolice && sirenRedMat && sirenBlueMat) {
    heliGroup.add(buildPoliceLightbar(0.7, 1.55, 0.75, trimMat, sirenRedMat, sirenBlueMat));
  }

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.68, 0.1);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.52, 12), chromeMat);
  mast.position.y = -0.22;
  const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), trimMat);
  mainRotor.add(mast, rotorHub);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 4.4), trimMat);
    blade.rotation.y = (i * Math.PI) / 2;
    mainRotor.add(blade);
  }
  heliGroup.add(mainRotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.14, 2.15, -5.08);
  for (let i = 0; i < 2; i++) {
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.15, 0.09), trimMat);
    tBlade.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(tBlade);
  }
  heliGroup.add(tailRotor);

  return { heliGroup, mainRotor, tailRotor };
}

export function createVehicleRig(
  brand: VehicleBrand,
  colorHex: number,
  textures: VehicleTextureBag,
  castShadow = true
): VehicleRig {
  const g = getSharedWheelGeos();
  const cfg = resolveArchetype(brand);
  const isPolice = cfg.archetype === 'police_car' || cfg.archetype === 'swat' || String(brand).toLowerCase().includes('police');

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: cfg.archetype === 'swat' ? 0.35 : 0.54,
    roughness: cfg.archetype === 'swat' ? 0.36 : 0.16,
    clearcoat: cfg.archetype === 'swat' ? 0.4 : 1.0,
    clearcoatRoughness: cfg.archetype === 'swat' ? 0.25 : 0.04,
    envMapIntensity: 1.5,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1422,
    metalness: 0.12,
    roughness: 0.05,
    transparent: true,
    opacity: 0.62,
    clearcoat: 1.0,
    envMapIntensity: 1.75,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x131720,
    metalness: 0.36,
    roughness: 0.42,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee9,
    metalness: 0.92,
    roughness: 0.15,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    metalness: 0.05,
    roughness: 0.88,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.32,
    roughness: 0.28,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xeef6ff,
    emissiveIntensity: 2.1,
    roughness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.15,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.15,
  });

  const blinkerLeftMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.06,
    roughness: 0.2,
  });

  const blinkerRightMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.06,
    roughness: 0.2,
  });

  const sirenRedMat = isPolice
    ? new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xef4444,
        emissiveIntensity: 0.3,
        roughness: 0.12,
      })
    : undefined;

  const sirenBlueMat = isPolice
    ? new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.3,
        roughness: 0.12,
      })
    : undefined;

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(g.shadowPlane, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.scale.set(cfg.width * 1.38, cfg.length * 1.28, 1);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const driverSeat = new THREE.Group();
  driverSeat.position.set(cfg.seatX, cfg.seatY, cfg.seatZ);
  bodyGroup.add(driverSeat);

  const passengerSeat = new THREE.Group();
  passengerSeat.position.set(-cfg.seatX, cfg.seatY, cfg.seatZ);
  bodyGroup.add(passengerSeat);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d6,
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const headlightBeams: THREE.Mesh[] = [];
  if (cfg.archetype !== 'heli') {
    const bY = cfg.archetype === 'swat' || cfg.archetype === 'suv' ? 0.9 : 0.6;
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(g.beamCone, beamMat);
      beam.position.set(side * (cfg.width * 0.32), bY, cfg.length * 0.48);
      beam.rotation.x = 0.04;
      bodyGroup.add(beam);
      headlightBeams.push(beam);
    }
  }

  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  let driverDoorPivot: THREE.Group | undefined;
  let glbLoaded = false;
  let mainRotor: THREE.Object3D | undefined;
  let tailRotor: THREE.Object3D | undefined;

  const setDoorOpen = (openRatio: number) => {
    if (!driverDoorPivot) return;
    const clamped = Math.max(0, Math.min(1, openRatio));
    // Swing driver-side (+X) door outward cleanly around A-pillar hinge (+Z front -> swings out to +X)
    driverDoorPivot.rotation.y = clamped * 1.15;
    if (cfg.archetype === 'supercar') {
      // Subtle supercar butterfly/dihedral lift while swinging out
      driverDoorPivot.rotation.z = -clamped * 0.22;
    }
    // On merged-body GLBs (like Ferrari 458), keep the swing door flush-hidden when closed so bodywork stays seamless
    if (glbLoaded) {
      driverDoorPivot.visible = clamped > 0.015;
    }
  };

  if (cfg.archetype === 'heli') {
    const built = buildSculptedHelicopter(
      paintMat,
      glassMat,
      trimMat,
      chromeMat,
      headlightMat,
      sirenRedMat,
      sirenBlueMat,
      isPolice,
      castShadow
    );
    bodyGroup.add(built.heliGroup);
    mainRotor = built.mainRotor;
    tailRotor = built.tailRotor;
  } else {
    const proceduralBody = buildSculptedGroundCar(
      cfg,
      paintMat,
      glassMat,
      trimMat,
      chromeMat,
      headlightMat,
      brakeLightMat,
      reverseLightMat,
      blinkerLeftMat,
      blinkerRightMat,
      castShadow
    );
    bodyGroup.add(proceduralBody);

    // Articulated driver-side door (works on sculpted cars AND swings open on GLB cars during entry/exit)
    driverDoorPivot = createDriverDoorAssembly(cfg, paintMat, glassMat, trimMat, chromeMat, castShadow);
    bodyGroup.add(driverDoorPivot);

    const proceduralWheelGroup = new THREE.Group();
    root.add(proceduralWheelGroup);

    const wheelPositions: Array<[number, number, -1 | 1, boolean]> = [
      [-cfg.trackHalf, cfg.wheelBaseHalf, -1, true],
      [cfg.trackHalf, cfg.wheelBaseHalf, 1, true],
      [-cfg.trackHalf, -cfg.wheelBaseHalf, -1, false],
      [cfg.trackHalf, -cfg.wheelBaseHalf, 1, false],
    ];

    for (const [wx, wz, side, isFront] of wheelPositions) {
      const builtW = createSculptedWheel(
        cfg.wheelRadius,
        cfg.wheelWidth,
        side,
        isFront,
        rubberMat,
        chromeMat,
        trimMat,
        caliperMat,
        castShadow
      );
      builtW.steerPivot.position.set(wx, cfg.wheelRadius, wz);
      proceduralWheelGroup.add(builtW.steerPivot);
      wheels.push(builtW.spinGroup);
      if (isFront) {
        frontSteerPivots.push(builtW.steerPivot);
      }
    }

    if (isPolice && sirenRedMat && sirenBlueMat) {
      const barY = cfg.archetype === 'swat' ? 2.04 : 1.24;
      const barZ = cfg.archetype === 'swat' ? 0.35 : -0.18;
      bodyGroup.add(buildPoliceLightbar(barY, barZ, 1.12, trimMat, sirenRedMat, sirenBlueMat));
    }

    const brandSlug = String(brand).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const candidateUrls = cfg.useFerrariGlb
      ? [`/models/vehicles/${brandSlug}.glb`, '/models/vehicles/ferrari.glb']
      : [`/models/vehicles/${brandSlug}.glb`];

    void instantiateVehicleGlb(candidateUrls, cfg.length, colorHex, castShadow, Math.PI).then((asset) => {
      if (!asset) return;
      glbLoaded = true;

      const paintSet = new Set<THREE.Material>(asset.paintMaterials);
      asset.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => (paintSet.has(m) ? paintMat : m));
        } else if (paintSet.has(obj.material)) {
          obj.material = paintMat;
        }
      });

      asset.scene.scale.set(cfg.glbScaleX, cfg.glbScaleY, 1.0);

      // Flush-mounted rear brake & reverse glow lenses (zero floating front boxes!)
      const tlZ = -asset.size.z * 0.46;
      const halfW = asset.size.x * 0.5;
      for (const side of [-1, 1]) {
        const brakeGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 14), brakeLightMat);
        brakeGlow.rotation.x = Math.PI * 0.5;
        brakeGlow.position.set(side * (halfW * 0.68), 0.78, tlZ);
        asset.scene.add(brakeGlow);

        const revGlow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.03), reverseLightMat);
        revGlow.position.set(side * (halfW * 0.48), 0.76, tlZ);
        asset.scene.add(revGlow);
      }

      if (cfg.archetype === 'police_car') {
        const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.14), trimMat);
        pushBar.position.set(0, 0.44, asset.size.z * 0.5 + 0.02);
        asset.scene.add(pushBar);
      }

      bodyGroup.add(asset.scene);

      // Align articulated door to the real GLB body flank and hide when shut
      if (driverDoorPivot) {
        driverDoorPivot.position.set(halfW * cfg.glbScaleX - 0.04, 0.28, 0.72);
        driverDoorPivot.visible = false;
      }

      if (asset.wheels.length >= 4) {
        asset.scene.updateMatrixWorld(true);
        const glbWheelContainer = new THREE.Group();
        root.add(glbWheelContainer);

        const newWheels: THREE.Object3D[] = [];
        const newSteer: THREE.Group[] = [];

        for (const spinGroup of asset.wheels) {
          const steerPivot = spinGroup.parent as THREE.Group | null;
          if (!steerPivot) continue;
          glbWheelContainer.attach(steerPivot);
          newWheels.push(spinGroup);
          if (asset.frontSteerPivots.includes(steerPivot)) {
            newSteer.push(steerPivot);
          }
        }

        wheels.splice(0, wheels.length, ...newWheels);
        frontSteerPivots.splice(0, frontSteerPivots.length, ...newSteer);
        proceduralWheelGroup.visible = false;
      }

      proceduralBody.visible = false;
    });
  }

  return {
    root,
    bodyGroup,
    driverSeat,
    passengerSeat,
    driverDoorPivot,
    wheels,
    frontSteerPivots,
    mainRotor,
    tailRotor,
    paintMat,
    headlightMat,
    brakeLightMat,
    reverseLightMat,
    blinkerLeftMat,
    blinkerRightMat,
    sirenRedMat,
    sirenBlueMat,
    headlightBeams,
    contactShadow,
    setDoorOpen,
  };
}