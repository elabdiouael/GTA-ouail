import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { createPuffMaterial } from './puffMaterial';
import { disposeEnvironments, loadEnvironment } from './environment';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CustomsGarageSpec,
  GameState,
  GraphicsSettings,
  HudSnapshot,
  LocomotionState,
  MinimapBlip,
  MissionDef,
  TimeOfDay,
  VehicleBrand,
  VehicleKind,
  WeaponId,
} from './types';
import { MotionBlurSpeedShader, buildHDRIEnvironment } from './shaders';
import {
  REALISTIC_GRAPHICS_DEFAULTS,
  applySceneRealismPass,
  applyShadowQuality,
  disposeRealismMaps,
  syncRealismGraphicsState,
} from './realismPipeline';
import {
  CUSTOMS_GARAGES,
  DELIVERABLE_VEHICLES,
  DISTRICTS,
  MISSIONS,
  OUJDA_SPAWN,
  PLAYER_SPAWN,
  STUNT_RAMPS,
  WATER_LEVEL,
  generateWorldLayout,
  getDistrictAt,
  groundHeightAt,
} from './worldData';
import {
  WantedState,
  addWantedHeat,
  computeCarjackOutcome,
  computeHumanoidPose,
  computePolicePursuitSteering,
  CircleCollisionResult,
  resolveShotHitbox,
  resolveVehicleOBBCollision,
  shouldPoliceExitVehicle,
  stepPlayerLocomotion,
  stepVehicleRigidDrive,
  stepWantedSystem,
} from './physics';
import { createProceduralTextures } from './textures';
import { Activity, HumanoidRig, VehicleTransitionPhase, createHumanoidRig, preloadPeople, setPeopleQuality } from './peopleRig';
import { QUALITY, Quality, detectQuality } from './quality';
import { VEHICLE_SPECS, VehicleRig, createVehicleRig, preloadVehicles, setHeadlightBeams, setVehicleQuality } from './vehicleModels';
import { RoadGraph, Route } from './oujda/roadGraph';
import { loadOujdaWorld, onBridge, oujda, setOujda } from './oujda/oujdaWorld';
import { OujdaCity } from './oujda/oujdaCity';
import { SolarisRoads, Track, addSolarisRoads, advanceTrack, cornerSpeed, pickNext, trackAt, trackPoint, turnAngle } from './cityLife';
import { GpsNavigator } from './gps';
import { RouteGuide } from './routeGuide';
import { ParkedCar, ParkedCars } from './parkedCars';
import { clearFraction, collideCar, collideWorld, limitX, limitZ } from './worldCollision';
import { buildOpenWorld } from './worldBuilder';
import { SoundEngine } from './audio';

interface VehicleEntity {
  id: string;
  name: string;
  kind: VehicleKind;
  brand: VehicleBrand;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  angularVel: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  bodyPitch: number;
  bodyRoll: number;
  rotorRpm: number;
  gear: number;
  rpmRatio: number;
  halfW: number;
  halfL: number;
  mass: number;
  maxSpeed: number;
  accel: number;
  handling: number;
  health: number;
  destroyed: boolean;
  isTraffic: boolean;
  isPolice: boolean;
  isSwat: boolean;
  hasDriver: boolean;
  occupantsInCar: number;
  driverRig: HumanoidRig | null;
  passengerRig: HumanoidRig | null;
  policeRole: 'pursuer' | 'flanker' | 'interceptor' | 'roadblock';
  aiTurnDir: -1 | 0 | 1;
  wheelR: number;
  /** road the driver is following */
  track: Track | null;
  /** recycled around the player */
  pooled: boolean;
  blockedTime: number;
  /** seconds left of driving around an obstacle or pushing out of a jam */
  detour: number;
  route: Route | null;
  routeTimer: number;
  parkedCar: ParkedCar | null;
  crashCooldown: number;
  stunTimer: number;
  smokeTimer: number;
  grounded: boolean;
}

interface VehicleEntrySequence {
  vehicle: VehicleEntity;
  phase: VehicleTransitionPhase;
  timer: number;
  duration: number;
  startX: number;
  startY: number;
  startZ: number;
  startHeading: number;
  carjackHandled: boolean;
  isExit: boolean;
}

interface ClosingDoorState {
  vehicle: VehicleEntity;
  timer: number;
  duration: number;
}

interface PedEntity {
  id: string;
  rig: HumanoidRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  stridePhase: number;
  isPolice: boolean;
  isSwat: boolean;
  fleeing: boolean;
  hp: number;
  maxHp: number;
  koTimer: number;
  knockdownProgress: number;
  telegraphTimer: number;
  fireCooldown: number;
  strafeSign: number;
  laserLine?: THREE.Line;
  /** sidewalk being followed; `side` is metres right of the centre line */
  track: Track | null;
  side: number;
  stayTimer: number;
  stuckTime: number;
  handsUpTimer: number;
  cowerTimer: number;
  baseActivity: Activity;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface PickupEntity {
  mesh: THREE.Mesh;
  kind: 'cash' | 'armor' | 'health';
  x: number;
  y: number;
  z: number;
  amount: number;
  active: boolean;
  life: number;
}

const STORAGE_KEY = 'gta7_solaris_save_v1';

const CUSTOMS_RESPRAY_PALETTE = [
  0xff5a00,
  0x0ea5e9,
  0xd9141e,
  0x22c55e,
  0xfacc15,
  0xf8fafc,
  0x0f172a,
  0xd97706,
];

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

const _gp = { x: 0, z: 0, dx: 0, dz: 0 };
const _gp2 = { x: 0, z: 0, dx: 0, dz: 0 };
const NEUTRAL_POSE = computeHumanoidPose({ locomotion: 'idle', stridePhase: 0, speedNorm: 0, turnRate: 0, breathTime: 0, aiming: false, recoil: 0, meleeProgress: 0, rollProgress: 0, landCompression: 0, verticalVelocity: 0 });
const _look = { ...NEUTRAL_POSE };

function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

export class Gta7GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private quality: Quality;
  /** chosen by the player: the engine may lower the resolution, never the class */
  private qualityFixed = false;
  private sound = new SoundEngine();

  private frameId = 0;
  private disposed = false;
  private pixelRatio = 1;
  private maxPixelRatio = 1;
  private pace = { last: 0, sum: 0, n: 0, good: 0, bad: 0, capped: false, before: 0 };
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitTimer = 0;
  private hitstopTimer = 0;

  private gameState: GameState = 'title';
  private timeOfDay: TimeOfDay = 'golden';
  private worldClockMinutes = 17 * 60 + 20;
  private cameraMode: 'chase' | 'cinematic' | 'hood' = 'chase';
  private graphics: GraphicsSettings = { ...REALISTIC_GRAPHICS_DEFAULTS };
  private envTexture: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bokehPass: BokehPass | null = null;
  private motionBlurPass: ShaderPass | null = null;

  private playerRig: HumanoidRig;
  private px = PLAYER_SPAWN.x;
  private py = 0;
  private pz = PLAYER_SPAWN.z;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = PLAYER_SPAWN.heading;
  private pGrounded = true;
  private pCrouching = false;
  private pLocomotion: LocomotionState = 'idle';
  private pCoyoteTimer = 0;
  private pJumpBuffer = 0;
  private pStridePhase = 0;
  private pLastFootStep = 0;
  private pLandCompression = 0;
  private pRollTimer = 0;
  private pSlideTimer = 0;
  private pVaultTimer = 0;
  private pMeleeTimer = 0;
  private pMeleeCombo = 0;
  private pRecoil = 0;
  private pFireCooldown = 0;
  private pHealth = 100;
  private pMaxHealth = 100;
  private pArmor = 100;
  private pStamina = 100;
  private pCash = 15000;
  private pWeapon: WeaponId = 'pistol';
  private pAmmo: Record<WeaponId, number> = {
    unarmed: 0,
    pistol: 96,
    carbine: 210,
    shotgun: 48,
  };
  private pMaxAmmo: Record<WeaponId, number> = {
    unarmed: 0,
    pistol: 120,
    carbine: 240,
    shotgun: 64,
  };

  private activeVehicle: VehicleEntity | null = null;
  private vehicleEntry: VehicleEntrySequence | null = null;
  private closingDoorVehicle: ClosingDoorState | null = null;
  private playerSirenActive = false;
  private headlightsHigh = false;
  private resprayColorCursor = 0;
  private nitroRatio = 1;
  private stuntAirTimer = 0;
  private stuntStartX = 0;
  private stuntStartZ = 0;

  private camYaw = PLAYER_SPAWN.heading;
  private camPitch = 0.1;
  private camPos = new THREE.Vector3(0, 12, 42);
  private camLook = new THREE.Vector3(0, 2, 0);
  private camTrauma = 0;
  private pointerLocked = false;
  private mouseAimLocked = false;
  private mouseSensitivity = 1.0;
  private mouseDragUp = 0;
  private mouseDragging = false;
  private lastMouseX = -1;
  private lastMouseY = -1;
  private aimTargetZone: 'none' | 'body' | 'head' = 'none';
  private aimTargetHp: number | null = null;
  private hitFeedback: { zone: 'body' | 'head'; damage: number; seq: number } | null = null;
  private hitFeedbackTimer = 0;
  private hitSeq = 0;

  private layout = generateWorldLayout();
  private world: ReturnType<typeof buildOpenWorld>;
  private textures: ReturnType<typeof createProceduralTextures>;
  private vehicles: VehicleEntity[] = [];
  private peds: PedEntity[] = [];
  private roads = new RoadGraph();
  private solarisRoads: SolarisRoads = addSolarisRoads(this.roads);
  private city: OujdaCity | null = null;
  private parked: ParkedCars | null = null;
  private cityProgress = 0;
  private startWhenReady = false;
  private gps = new GpsNavigator();
  private guide = new RouteGuide();
  private sunOffset = new THREE.Vector3(160, 145, 95);
  private poolTimer = 0;
  private aimedPedTimer = 0;
  private policeHeli: VehicleEntity | null = null;
  private pickups: PickupEntity[] = [];

  private wanted: WantedState = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
  private lastAnnouncedStars = 0;
  private policeDispatchTimer = 0;
  private roadblockCooldown = 0;
  private policeDispatchText: string | null = null;
  private bustedProgress = 0;

  private activeMissionIndex = 0;
  private activeMission: MissionDef | null = MISSIONS[0];
  private checkpointIndex = 0;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTone: 'gold' | 'red' | 'cyan' = 'gold';
  private bannerTimer = 0;

  private stats = {
    topSpeedKmh: 0,
    distanceKm: 0,
    missionsCleared: 0,
    bestStuntM: 0,
    maxWanted: 0,
  };

  private particleCount = 200;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private particleMesh: THREE.InstancedMesh;

  private skidMax = 220;
  private skidCursor = 0;
  private skidMesh: THREE.InstancedMesh;
  private skidEmitAccum = 0;

  private tracerLine: THREE.Line;
  private tracerTimer = 0;

  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  /** touch screen: firing with a thumb (gets a little help with aiming) and seconds since the thumb last turned the camera */
  private virtualFire = false;
  private sinceLook = 9;
  private readonly touch = window.matchMedia('(pointer: coarse)').matches;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onBlurBound: () => void;
  private onResizeBound: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void, autostart: boolean) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.loadSavedProgress();

    const found = detectQuality(); this.quality = found.quality; this.qualityFixed = found.fixed;
    console.info(`graphics: ${this.quality.tier}${found.fixed ? ' (chosen)' : ''} — ${found.gpu}`);
    this.isSoftwareGl = this.quality.tier === 'software';
    setPeopleQuality(this.quality.people); setVehicleQuality(this.quality.lite);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality.msaa && !this.quality.post,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.graphics.exposure;
    this.maxPixelRatio = this.pixelRatio = this.ratioLimit(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality.shadow > 0;
    this.renderer.shadowMap.type = this.quality.post ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.envTexture = buildHDRIEnvironment(this.renderer, this.timeOfDay);
    this.scene.environment = this.envTexture;
    void this.applyPanorama(this.timeOfDay);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.3, 2400);

    this.textures = createProceduralTextures(this.renderer);
    this.world = buildOpenWorld(this.scene, this.layout, this.textures, this.isSoftwareGl || this.quality.tier === 'low' || this.quality.tier === 'mini');
    this.world.applyGraphicsSettings(this.graphics);
    applySceneRealismPass(this.scene, this.renderer, this.world.sunLight, this.graphics, this.quality);
    this.sunOffset.copy(this.world.sunLight.position);
    this.scene.add(this.world.waterMesh, this.guide.mesh);

    if (this.quality.post) {
      this.composer = new EffectComposer(this.renderer);
      // ambient occlusion grounds every wall, kerb and shoe; it replaces the plain render pass
      const ao = new N8AOPass(this.scene, this.camera, w, h);
      Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 0.8, intensity: 3.2, gammaCorrection: false, halfRes: true });
      ao.setQualityMode('Medium');
      ao.configuration.halfRes = true;
      this.composer.addPass(ao);

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.45, 1.9);
      this.composer.addPass(this.bloomPass);

      this.bokehPass = new BokehPass(this.scene, this.camera, {
        focus: 14.0,
        aperture: 0.000032,
        maxblur: 0.0022,
      });
      this.composer.addPass(this.bokehPass);

      this.motionBlurPass = new ShaderPass(MotionBlurSpeedShader);
      this.composer.addPass(this.motionBlurPass);

      this.composer.addPass(new OutputPass());
      this.composer.addPass(new SMAAPass());
    }

    syncRealismGraphicsState(this.scene, this.renderer, this.graphics, this.bloomPass, this.bokehPass);

    this.playerRig = createHumanoidRig(
      { isProtagonist: true },
      this.textures.contactShadowMap,
      !this.isSoftwareGl
    );
    this.playerRig.setWeapon(this.pWeapon);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.scene.add(this.playerRig.root);

    this.spawnVehicles();
    this.spawnPoliceHelicopter();
    this.spawnPedestrians();

    const pGeo = new THREE.PlaneGeometry(1.15, 1.15), pMat = createPuffMaterial();
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0.3,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
    }

    const skidGeo = new THREE.PlaneGeometry(0.32, 1.45);
    skidGeo.rotateX(-Math.PI * 0.5);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090b10,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidMax);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < this.skidMax; i++) {
      _mat4.makeScale(0, 0, 0);
      this.skidMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.skidMesh);

    this.initPickupPool();

    const tracerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    this.tracerLine = new THREE.Line(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onPointerLockChangeBound = () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (this.pointerLocked) {
        this.mouseAimLocked = true;
        this.renderer.domElement.style.cursor = 'none';
        this.emitHud();
      } else if (wasLocked && this.mouseAimLocked) {
        this.mouseAimLocked = false;
        this.renderer.domElement.style.cursor = 'default';
        this.emitHud();
      }
    };
    this.onBlurBound = () => {
      this.keys.clear();
      this.justPressed.clear();
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.mouseDragging = false;
      this.mouseDragUp = 0;
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
      this.virtualFire = false;
      this.lastMouseX = -1;
      this.lastMouseY = -1;
    };
    this.onResizeBound = this.handleResize.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('resize', this.onResizeBound);
    document.addEventListener('visibilitychange', this.onVisibility);

    document.body.dataset.state = 'title';
    void preloadVehicles(Object.keys(VEHICLE_SPECS) as VehicleBrand[]);
    void preloadPeople([]);
    setHeadlightBeams(0);
    void this.loadCity();
    this.managePopulation(0, true);
    if (autostart) this.startGame(new URLSearchParams(window.location.search).get('city') === 'solaris' ? 'solaris' : 'oujda');
    else this.emitHud();

    this.lastTime = performance.now();
    this.tick();
  }

  /** Streams Oujda in behind the title screen and joins its streets to Solaris over the bridge. */
  private async loadCity() {
    const report = (f: number) => { this.cityProgress = f; if (this.gameState === 'title') this.emitHud(); };
    try {
      const world = await loadOujdaWorld(); report(0.2);
      if (this.disposed) return;
      const city = await OujdaCity.load(world, this.renderer, this.quality, (f) => report(0.2 + 0.65 * f));
      const parked = await ParkedCars.load(world, city, this.quality.parked); report(0.92);
      if (this.disposed) { city.dispose(); return; }
      const roads = addSolarisRoads(world.graph);
      world.graph.addEdge(roads.south, world.bridgeNode, [0, 288], { width: 14, speed: 17, name: 'Route de Saïdia', big: true });
      for (const t of [...this.vehicles, ...this.peds].map((q) => q.track)) if (t) { t.d += roads.firstEdge * 2; if (t.next >= 0) t.next += roads.firstEdge * 2; }
      this.roads = world.graph; this.solarisRoads = roads; this.city = city; this.parked = parked;
      setOujda(world);
      for (const m of MISSIONS) for (const c of m.checkpoints) { const n = c.z > 600 ? world.graph.nearest(c.x, c.z, 300) : null; if (n) { c.x = n.x; c.z = n.z; } }
      this.showroom();
      this.setTimeOfDay(this.timeOfDay);
      this.scene.add(city.group);
      report(1);
      if (this.gameState === 'title') { this.px = OUJDA_SPAWN.x; this.pz = OUJDA_SPAWN.z; this.py = groundHeightAt(this.px, this.pz); this.managePopulation(0, true); }
      if (this.startWhenReady) this.startGame('oujda');
    } catch (e) {
      console.warn('Oujda could not be loaded', e);
      report(-1);
      if (this.startWhenReady) this.startGame('solaris');
    }
  }

  /** A few special machines waiting around Place du 16 Aout, plus a helicopter on the nearest open ground. */
  private showroom() {
    const { x, z } = OUJDA_SPAWN;
    for (const [brand, color] of [['lamborghini', 0xf08a10], ['ferrari', 0xd9141e], ['g63', 0x15171b], ['bugatti', 0x0e54c4], ['scooter', 0xa01818], ['porsche', 0x2f7a3c]] as [VehicleBrand, number][]) {
      const c = this.parked!.nearest(x, z, 170); if (!c) break;
      this.parked!.setTaken(c, true);
      const v = this.addVehicle({ id: `special_${brand}`, brand, color, x: c.x, z: c.z, heading: c.yaw }); this.vehicles.push(v);
    }
    for (let r = 20; r < 420; r += 9) for (let a = 0; a < 6.28; a += 0.35) {
      const hx = x + Math.cos(a) * r, hz = z + Math.sin(a) * r;
      if (oujda!.surfaceAt(hx, hz) === 'road' || oujda!.solids.heightAt(hx, hz) > 0) continue;
      let clear = true;
      for (let k = 0; k < 12 && clear; k++) { const qx = hx + Math.cos(k * 0.5236) * 8, qz = hz + Math.sin(k * 0.5236) * 8; if (oujda!.solids.heightAt(qx, qz) > 0 || oujda!.surfaceAt(qx, qz) === 'road') clear = false; }
      if (clear && !oujda!.file.trees.some((t) => Math.hypot(t[0] - hx, t[1] - hz) < 8)) { this.vehicles.push(this.addVehicle({ id: 'oujda_heli', brand: 'h160_heli', x: hx, z: hz, heading: 0 })); return; }
    }
  }

  // ------------------------------------------------------------------ GPS
  /** Sends the GPS to a point picked on the map; the same call with null returns to the mission. */
  public setWaypoint(p: { x: number; z: number } | null) {
    if (p) { this.gps.clear(); this.gps.setTarget(p.x, p.z, true); this.sound.playChime('checkpoint'); }
    else this.gps.clear();
    this.updateGps(5); this.emitHud();
  }

  private updateGps(dt: number) {
    const x = this.activeVehicle ? this.activeVehicle.x : this.px, z = this.activeVehicle ? this.activeVehicle.z : this.pz, t = this.gps.target;
    if (t?.custom) {
      if (Math.hypot(t.x - x, t.z - z) < 16) { this.gps.clear(); this.showBanner('WSELTI', 'Destination reached', 'cyan', 2.2); this.sound.playChime('pickup'); }
    } else {
      const cp = this.activeMission?.checkpoints[this.checkpointIndex];
      if (cp) this.gps.setTarget(cp.x, cp.z, false); else this.gps.clear();
    }
    this.gps.update(this.roads, x, z, dt);
  }

  private loadSavedProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.cash === 'number' && Number.isFinite(parsed.cash)) {
        this.pCash = Math.max(15000, parsed.cash);
      }
      if (typeof parsed.mouseSensitivity === 'number' && Number.isFinite(parsed.mouseSensitivity)) {
        this.mouseSensitivity = Math.max(0.25, Math.min(2.5, parsed.mouseSensitivity));
      }
      if (parsed.stats) {
        this.stats.topSpeedKmh = parsed.stats.topSpeedKmh || 0;
        this.stats.missionsCleared = parsed.stats.missionsCleared || 0;
        this.stats.bestStuntM = parsed.stats.bestStuntM || 0;
        this.stats.maxWanted = parsed.stats.maxWanted || 0;
      }
    } catch {
    }
  }

  private saveProgress() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          cash: Math.round(this.pCash),
          mouseSensitivity: Number(this.mouseSensitivity.toFixed(2)),
          stats: this.stats,
        })
      );
    } catch {
    }
  }

  private initPickupPool() {
    const geo = new THREE.BoxGeometry(0.46, 0.24, 0.34);
    for (let i = 0; i < 12; i++) {
      const kind: 'cash' | 'armor' | 'health' = i % 3 === 0 ? 'armor' : i % 3 === 1 ? 'health' : 'cash';
      const col = kind === 'cash' ? 0x10b981 : kind === 'armor' ? 0x38bdf8 : 0xef4444;
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.4,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pickups.push({
        mesh,
        kind,
        x: 0,
        y: -50,
        z: 0,
        amount: kind === 'cash' ? 450 : 35,
        active: false,
        life: 0,
      });
    }
  }

  private spawnLootDrop(x: number, y: number, z: number, isPolice: boolean) {
    const slot = this.pickups.find((p) => !p.active) ?? this.pickups[0];
    slot.kind = isPolice ? (Math.random() < 0.55 ? 'armor' : 'cash') : Math.random() < 0.3 ? 'health' : 'cash';
    const col = slot.kind === 'cash' ? 0x10b981 : slot.kind === 'armor' ? 0x38bdf8 : 0xef4444;
    const mat = slot.mesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(col);
    mat.emissive.setHex(col);
    slot.x = x;
    slot.y = y + 0.32;
    slot.z = z;
    slot.amount = slot.kind === 'cash' ? (isPolice ? 650 : 320) : 35;
    slot.active = true;
    slot.life = 22;
    slot.mesh.position.set(slot.x, slot.y, slot.z);
    slot.mesh.visible = true;
  }

  private createLawOfficerRig(isSwat: boolean, seed: number): HumanoidRig {
    return createHumanoidRig({ isPolice: true, isSwat, seed }, this.textures.contactShadowMap, false);
  }

  private populatePoliceOccupants(v: VehicleEntity) {
    if (!v.driverRig) {
      v.driverRig = this.createLawOfficerRig(v.isSwat, Math.floor(Math.random() * 1000));
      v.driverRig.setSeatedPose(0);
      v.rig.driverSeat.add(v.driverRig.root);
    }
    if (!v.passengerRig) {
      v.passengerRig = this.createLawOfficerRig(v.isSwat, Math.floor(Math.random() * 1000));
      v.passengerRig.setSeatedPose(0, false);
      v.rig.passengerSeat.add(v.passengerRig.root);
    }
    v.hasDriver = true;
    v.occupantsInCar = 2;
    v.health = 100;
    v.destroyed = false;
  }

  /** Every vehicle in the game is created here; size, mass and wheel radius come from its model. */
  private addVehicle(o: { id: string; brand: VehicleBrand; x: number; z: number; heading: number; color?: number; name?: string; maxSpeed?: number; accel?: number; handling?: number; traffic?: boolean; pooled?: boolean; shadow?: boolean }): VehicleEntity {
    const spec = VEHICLE_SPECS[o.brand], y = groundHeightAt(o.x, o.z), isSwat = spec.kind === 'swat', isPolice = isSwat || spec.kind === 'police';
    const color = isPolice ? spec.colors[0] : o.color ?? spec.colors[Math.floor(Math.random() * spec.colors.length)];
    const rig = createVehicleRig(o.brand, color, this.textures, o.shadow !== false && !this.isSoftwareGl);
    rig.root.position.set(o.x, y, o.z); rig.root.rotation.y = o.heading; this.scene.add(rig.root);
    for (const b of rig.headlightBeams) b.visible = this.graphics.volumetricLight;
    return {
      id: o.id, name: o.name ?? spec.name, kind: spec.kind, brand: o.brand, rig, x: o.x, y, z: o.z, vx: 0, vy: 0, vz: 0,
      heading: o.heading, angularVel: 0, speed: 0, steerAngle: 0, wheelSpin: 0, bodyPitch: 0, bodyRoll: 0, rotorRpm: 0, gear: 1, rpmRatio: 0.22,
      halfW: spec.halfW, halfL: spec.halfL, mass: spec.mass, maxSpeed: o.maxSpeed ?? spec.maxSpeed, accel: o.accel ?? spec.accel, handling: o.handling ?? spec.handling,
      health: 100, destroyed: false, isTraffic: !!o.traffic, isPolice, isSwat, hasDriver: false, occupantsInCar: 0, driverRig: null, passengerRig: null, policeRole: 'pursuer',
      aiTurnDir: 0, wheelR: spec.wheel || 0.38, track: null, pooled: !!o.pooled, blockedTime: 0, detour: 0, route: null, routeTimer: 0, parkedCar: null,
      crashCooldown: 0, stunTimer: 0, smokeTimer: 0, grounded: true,
    };
  }

  private removeVehicle(v: VehicleEntity) {
    v.driverRig?.dispose(); v.passengerRig?.dispose(); v.rig.dispose();
    const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1);
  }

  private seatDriver(v: VehicleEntity) {
    if (!v.driverRig) {
      v.driverRig = createHumanoidRig({}, this.textures.contactShadowMap, false);
      v.driverRig.setSeatedPose(0); v.rig.driverSeat.add(v.driverRig.root);
    }
    v.hasDriver = true; v.occupantsInCar = 1;
  }

  private spawnVehicles() {
    const roles: Array<'pursuer' | 'flanker' | 'interceptor'> = ['pursuer', 'flanker', 'interceptor'];
    this.layout.vehicles.forEach((l, i) => {
      const v = this.addVehicle({ id: l.id, brand: l.brand, x: l.x, z: l.z, heading: l.heading, color: l.colorHex, name: l.name, maxSpeed: l.maxSpeed, accel: l.accel, handling: l.handling });
      if (v.isPolice) { this.populatePoliceOccupants(v); v.policeRole = v.isSwat ? 'interceptor' : roles[i % 3]; v.pooled = v.id === 'police_patrol_1' || v.id === 'police_patrol_2'; }
      this.vehicles.push(v);
    });
    // everyday traffic: a pool of very different vehicles that is recycled around the player
    const mix: VehicleBrand[] = ['petit_taxi', 'hatch', 's600', 'scooter', 'grand_taxi', 'petit_taxi', 'van', 'hatch', 'g63', 'sedan', 'bus', 'petit_taxi', 'triporteur', 'hatch', 'pickup', 'grand_taxi', 'sedan', 'minibus', 'petit_taxi', 'scooter', 'truck', 'hatch', 'grand_taxi', 'petit_taxi', 'phantom', 'porsche', 'scooter', 'van', 'hatch', 'g63', 'triporteur', 'petit_taxi'];
    mix.slice(0, this.quality.traffic).forEach((brand, i) => {
      const v = this.addVehicle({ id: `traffic_${i}`, brand, x: 0, z: -600 - i * 8, heading: 0, traffic: true, pooled: true });
      this.seatDriver(v); this.vehicles.push(v);
    });
  }

  private spawnPoliceHelicopter() {
    const v = this.addVehicle({ id: 'scpd_air_one', name: 'SC-PD Air One Chopper', brand: 'police_heli', x: 0, z: -500, heading: 0, shadow: false });
    v.y = 260; v.rotorRpm = 1; v.isPolice = true; v.hasDriver = true; v.occupantsInCar = 2; v.crashCooldown = 1.5; v.grounded = false;
    v.rig.root.visible = false;
    this.policeHeli = v;
  }

  private addPed(rig: HumanoidRig, id: string, x: number, z: number, heading: number, o: { police?: boolean; swat?: boolean; fleeing?: boolean } = {}): PedEntity {
    const y = groundHeightAt(x, z), hp = o.swat ? 150 : 100;
    rig.root.position.set(x, y, z); rig.root.rotation.set(0, heading, 0); this.scene.add(rig.root);
    let laserLine: THREE.Line | undefined;
    if (o.police) {
      laserLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 }));
      laserLine.visible = false; laserLine.frustumCulled = false; this.scene.add(laserLine);
    }
    const ped: PedEntity = {
      id, rig, x, y, z, heading, speed: rig.pace, stridePhase: Math.random() * 6, isPolice: !!o.police, isSwat: !!o.swat, fleeing: !!o.fleeing, hp, maxHp: hp,
      koTimer: 0, knockdownProgress: 0, telegraphTimer: 0, fireCooldown: o.swat ? 0.85 : 1.2, strafeSign: this.peds.length % 2 ? -1 : 1, laserLine,
      track: null, side: 0, stayTimer: 0, stuckTime: 0, handsUpTimer: 0, cowerTimer: 0, baseActivity: 'none',
    };
    this.peds.push(ped);
    return ped;
  }

  private spawnPedestrians() {
    const n = this.quality.peds;
    for (let i = 0; i < n; i++) this.addPed(createHumanoidRig({}, this.textures.contactShadowMap, true), `ped_${i}`, 0, -700, 0);
    for (let i = 0; i < 3; i++) { const rig = this.createLawOfficerRig(false, i); rig.setWeapon('pistol'); this.addPed(rig, `officer_${i}`, 0, -700, 0, { police: true }); }
  }

  /** 'oujda' waits for the city when it is still downloading. */
  public startGame(where: 'oujda' | 'solaris' = 'oujda') {
    this.sound.unlock();
    if (where === 'oujda' && !oujda) {
      if (this.cityProgress >= 0) { this.startWhenReady = true; this.emitHud(); return; }
      where = 'solaris';
    }
    this.startWhenReady = false;
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDown = false;
    if (where === 'oujda') this.placePlayer(OUJDA_SPAWN.x, OUJDA_SPAWN.z);
    else this.placePlayer(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.heading);
    this.startMissionByIndex(where === 'oujda' ? MISSIONS.findIndex((m) => m.id === 'oujda_rallye') : 0);
    this.showBanner(where === 'oujda' ? 'OUJDA' : 'SOLARIS BAY', this.touch ? (where === 'oujda' ? 'Place du 16 Août · Tap the map for GPS' : 'Tap the map for GPS') : where === 'oujda' ? 'Place du 16 Août · WASD Move · [E] Drive · Click the radar for GPS' : 'WASD Move · [Ctrl] Crouch · [C] Slide/Roll · [E] Drive', 'gold', 3.8);
    this.emitHud();
  }

  /** Moves the player (and the car they are in) to the nearest street and fills it with life. */
  private placePlayer(x: number, z: number, heading?: number) {
    this.cancelVehicleEntry();
    const n = heading === undefined ? this.roads.nearest(x, z, 200) : null;
    if (n) {
      const d = n.edge * 2, p = this.roads.sample(d, n.s, this.activeVehicle ? this.roads.lane(d) : this.roads.edges[n.edge].width / 2 + 1.6, _gp);
      const c = this.hitWorld(p.x, p.z, this.activeVehicle ? 1.2 : 0.5); x = c.x; z = c.z; heading = Math.atan2(p.dx, p.dz);
    }
    const v = this.activeVehicle;
    if (v) Object.assign(v, { x, z, y: groundHeightAt(x, z) + (v.kind === 'helicopter' ? 14 : 0.2), speed: 0, vx: 0, vz: 0, angularVel: 0, heading: heading ?? 0 });
    this.px = x; this.pz = z; this.py = v ? v.y : groundHeightAt(x, z); this.pvx = this.pvy = this.pvz = 0; this.pHeading = heading ?? 0;
    this.camYaw = this.pHeading; this.camPitch = 0.1;
    if (!v) { this.playerRig.root.position.set(x, this.py, z); this.playerRig.root.rotation.y = this.pHeading; }
    this.snapGameplayCamera();
    this.managePopulation(0, true);
  }

  /** Another app, a call, the lock screen: stop the game and the sound. */
  private onVisibility = () => { if (document.hidden) { this.pauseGame(); this.sound.suspend(); } };

  public pauseGame() {
    if (this.gameState !== 'playing') return;
    this.gameState = 'paused';
    document.body.dataset.state = 'paused';
    this.mouseAimLocked = false;
    this.renderer.domElement.style.cursor = 'default';
    document.exitPointerLock?.();
    this.keys.clear();
    this.mouseDown = this.rightMouseDown = this.virtualFire = false;
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.emitHud();
  }

  public resumeGame() {
    if (this.gameState !== 'paused') return;
    this.sound.unlock();
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.keys.clear();
    this.emitHud();
  }

  public returnToTitle() {
    this.cancelVehicleEntry();
    this.gameState = 'title';
    document.body.dataset.state = 'title';
    this.mouseAimLocked = false;
    this.renderer.domElement.style.cursor = 'default';
    document.exitPointerLock?.();
    this.keys.clear();
    this.emitHud();
  }

  public respawnPlayer(busted = false) {
    this.sound.unlock();
    this.cancelVehicleEntry();
    if (this.activeVehicle) {
      this.dismountPlayerRig();
      this.activeVehicle = null;
    }
    this.playerSirenActive = false;
    this.pCrouching = false;
    const hospital = oujda && this.pz > 600 ? oujda.places.find((p) => p.name.startsWith(busted ? 'Place du 16' : 'Hôpital')) : null;
    if (hospital) this.placePlayer(hospital.x, hospital.z); else this.placePlayer(PLAYER_SPAWN.x, PLAYER_SPAWN.z, PLAYER_SPAWN.heading);
    this.pHealth = 100;
    this.pArmor = busted ? 50 : 100;
    this.pStamina = 100;
    this.bustedProgress = 0;
    this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
    this.lastAnnouncedStars = 0;
    this.policeDispatchText = null;
    if (this.policeHeli) this.policeHeli.rig.root.visible = false;
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.snapGameplayCamera();
    if (busted) {
      this.showBanner('BUSTED · RELEASED ON BAIL', '-$1,000 SC-PD Precinct Bail Fee', 'red', 3.4);
    } else {
      this.showBanner(hospital ? 'HÔPITAL EL FARABI' : 'SOLARIS MEDICAL', 'Respawned · Full Health & Armor Restored', 'cyan', 3.0);
    }
    this.emitHud();
  }

  public deliverVehicle(specId: string): boolean {
    const spec = DELIVERABLE_VEHICLES.find((d) => d.id === specId);
    if (!spec) return false;
    if (this.pCash < spec.price) {
      this.resumeGame();
      this.showBanner('INSUFFICIENT FUNDS', `Need $${spec.price.toLocaleString()} for ${spec.name}`, 'red', 2.6);
      return false;
    }

    this.pCash -= spec.price;
    this.saveProgress();

    const baseX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const baseZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const baseH = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    const clean = this.hitWorld(limitX(baseX + Math.sin(baseH) * 8.5, baseZ), limitZ(baseZ + Math.cos(baseH) * 8.5), 2.4);
    const newV = this.addVehicle({ id: `delivered_${Date.now()}`, brand: spec.brand, name: spec.name, color: spec.colorHex, x: clean.x, z: clean.z, heading: baseH, maxSpeed: spec.maxSpeed, accel: spec.accel, handling: spec.handling });
    this.vehicles.push(newV);

    this.resumeGame();
    this.sound.playChime('mission');
    this.showBanner('SOLARIS MECHANIC DELIVERY', `${spec.name} Delivered Ahead (-$${spec.price.toLocaleString()})`, 'cyan', 3.2);
    this.emitHud();
    return true;
  }

  public triggerVirtualAction(
    action: 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs' | 'aim',
    active = true
  ) {
    this.sound.unlock();
    if (action === 'enter' && active) this.handleVehicleToggle();
    else if (action === 'attack') this.mouseDown = this.virtualFire = active;
    else if (action === 'aim') this.rightMouseDown = active;
    else if (action === 'jump_drift') {
      if (active) {
        this.justPressed.add('Space');
        this.keys.add('Space');
      } else {
        this.keys.delete('Space');
      }
    } else if (action === 'sprint_nitro') {
      if (active) this.keys.add('ShiftLeft');
      else this.keys.delete('ShiftLeft');
    } else if (action === 'crouch' && active) {
      this.pCrouching = !this.pCrouching;
    } else if (action === 'roll' && active) {
      this.justPressed.add('KeyC');
    } else if (action === 'horn' && active) {
      this.triggerHornOrSiren();
    } else if (action === 'customs' && active) {
      this.tryUseCustomsGarage();
    }
  }

  public setVirtualMove(x: number, y: number) {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  /** A thumb dragged over the screen, in CSS pixels. */
  public setVirtualLook(dx: number, dy: number) {
    if (this.gameState !== 'playing') return;
    const k = 0.0062 * this.mouseSensitivity * (this.rightMouseDown ? 0.5 : this.virtualFire ? 0.7 : 1);
    this.camYaw -= dx * k;
    this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch + dy * k * 0.72));
    this.sinceLook = 0;
  }

  /** Thumbs are not as precise as a mouse: while shooting or aiming by touch the view leans towards somebody who is nearly in the sights. */
  private assistAim(dt: number) {
    if (this.pWeapon === 'unarmed' || !(this.virtualFire || this.rightMouseDown) || this.sinceLook < 0.1) return;
    const c = this.camera.position; this.camera.getWorldDirection(_v3);
    const yaw = Math.atan2(_v3.x, _v3.z), pitch = Math.asin(Math.max(-1, Math.min(1, _v3.y)));
    let best = 0.24, turn = 0, tilt = 0;
    for (const p of this.peds) {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (p.koTimer > 0 || d > 45 || Math.hypot(p.x - this.px, p.z - this.pz) < 1) continue;
      const a = Math.atan2(dx, dz) - yaw, off = Math.atan2(Math.sin(a), Math.cos(a)), score = Math.abs(off) * (p.isPolice ? 0.6 : 1);
      if (score < best && clearFraction(c.x, c.y, c.z, p.x, p.y + 1.25, p.z) >= 1) { best = score; turn = off; tilt = Math.atan2(p.y + 1.25 - c.y, d) - pitch; }
    }
    if (best >= 0.24) return;
    const k = 1 - Math.exp(-7 * dt);
    this.camYaw += turn * k; this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch - tilt * k * 0.7));
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.timeOfDay = tod;
    this.world.applyTimeOfDay(tod, this.scene);
    this.sunOffset.copy(this.world.sunLight.position);
    this.city?.setNight(tod === 'night' ? 1 : tod === 'sunset' ? 0.55 : tod === 'golden' ? 0.12 : 0);
    setHeadlightBeams(tod === 'night' ? 1 : tod === 'sunset' ? 0.6 : 0);
    this.city?.sun.value.copy(this.sunOffset).normalize();
    if (this.city) this.scene.remove(this.city.group); // the Solaris material pass must not restyle Oujda
    const nextEnv = buildHDRIEnvironment(this.renderer, tod);
    if (this.envTexture) this.envTexture.dispose();
    this.envTexture = nextEnv;
    this.scene.environment = nextEnv;
    void this.applyPanorama(tod);
    applySceneRealismPass(this.scene, this.renderer, this.world.sunLight, this.graphics, this.quality);
    syncRealismGraphicsState(this.scene, this.renderer, this.graphics, this.bloomPass, this.bokehPass);
    if (this.city) this.scene.add(this.city.group);
    this.worldClockMinutes =
      tod === 'golden' ? 17 * 60 + 20 : tod === 'noon' ? 12 * 60 + 30 : tod === 'sunset' ? 19 * 60 + 45 : 23 * 60 + 15;
    this.emitHud();
  }

  /** Swaps the painted studio reflections for a real outdoor panorama as soon as it has loaded. */
  private async applyPanorama(tod: TimeOfDay) {
    const env = await loadEnvironment(this.renderer, tod);
    if (env && this.timeOfDay === tod && !this.disposed) this.scene.environment = env;
  }

  public updateGraphics(patch: Partial<GraphicsSettings>) {
    this.graphics = { ...this.graphics, ...patch };
    this.world.applyGraphicsSettings(this.graphics);
    syncRealismGraphicsState(this.scene, this.renderer, this.graphics, this.bloomPass, this.bokehPass);
    for (const v of this.vehicles) {
      for (const beam of v.rig.headlightBeams) {
        beam.visible = this.graphics.volumetricLight;
      }
    }
    this.emitHud();
  }

  public cycleTimeOfDay() {
    const order: TimeOfDay[] = ['golden', 'noon', 'sunset', 'night'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.setTimeOfDay(next);
  }

  public teleportToDistrict(districtId: string) {
    const place = districtId.startsWith('oujda:') && oujda ? oujda.places[Number(districtId.slice(6))] : null;
    const d = place ?? DISTRICTS.find((x) => x.id === districtId);
    if (!d) return;
    if ('spawnX' in d) this.placePlayer(d.spawnX, d.spawnZ, d.spawnHeading); else this.placePlayer(d.x, d.z);
    this.resumeGame();
    this.showBanner(d.name.toUpperCase(), d.subtitle, 'gold', 2.8);
  }

  public startMissionByIndex(index: number) {
    const m = MISSIONS[index % MISSIONS.length];
    this.activeMissionIndex = index % MISSIONS.length;
    this.activeMission = m;
    this.checkpointIndex = 0;
    if (m.wantedOnStart > 0) {
      this.wanted = addWantedHeat(this.wanted, m.wantedOnStart * 65);
    }
    this.showBanner(m.title.toUpperCase(), m.objective, 'gold', 3.4);
    this.sound.playChime('checkpoint');
    this.emitHud();
  }

  public toggleMute() {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public cycleRadio() {
    this.sound.unlock();
    const st = this.sound.cycleRadio();
    this.showBanner(st.toUpperCase(), 'Solaris Car & Personal Audio', 'cyan', 2.0);
    this.emitHud();
  }

  public cycleCamera() {
    const order: Array<'chase' | 'cinematic' | 'hood'> = ['chase', 'cinematic', 'hood'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.emitHud();
  }

  public selectWeapon(weapon: WeaponId) {
    this.pWeapon = weapon;
    this.playerRig.setWeapon(weapon);
    this.emitHud();
  }

  public toggleMouseAimLock() {
    this.mouseAimLocked = !this.mouseAimLocked;
    this.lastMouseX = -1;
    this.lastMouseY = -1;
    this.mouseDragUp = 0;

    if (this.mouseAimLocked) {
      this.renderer.domElement.style.cursor = 'none';
      try {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
      }
      this.showBanner('MOUSE AIM LOCKED [J]', '8-Way Strafe Footwork · Drag Up = Headshot', 'cyan', 2.4);
    } else {
      this.renderer.domElement.style.cursor = 'default';
      if (this.pointerLocked) {
        document.exitPointerLock?.();
      }
      this.showBanner('MOUSE AIM FREE', 'Press [J] anytime to lock mouse to screen', 'gold', 1.8);
    }
    this.emitHud();
  }

  public setMouseSensitivity(value: number) {
    this.mouseSensitivity = Math.max(0.25, Math.min(2.5, value));
    this.saveProgress();
    this.emitHud();
  }

  private showBanner(text: string, subtext: string, tone: 'gold' | 'red' | 'cyan', duration = 3.0) {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  private snapGameplayCamera() {
    const tx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const ty = this.activeVehicle ? this.activeVehicle.y + 1.8 : this.py + 1.55;
    const tz = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const dist = this.activeVehicle ? (this.activeVehicle.kind === 'helicopter' ? 14 : 8.5) : 5.4;
    this.camPos.set(tx - Math.sin(this.camYaw) * dist, ty + 2.6, tz - Math.cos(this.camYaw) * dist);
    this.camLook.set(tx, ty, tz);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private handleKeyDown(e: KeyboardEvent) {
    const code = e.code;

    if (this.gameState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame('oujda');
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.gameState === 'playing') this.pauseGame();
      else if (this.gameState === 'paused') this.resumeGame();
      return;
    }

    if (this.gameState !== 'playing') return;

    const firstPress = !this.keys.has(code);
    if (firstPress) {
      this.justPressed.add(code);
    }
    this.keys.add(code);

    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }

    if (!firstPress) return;

    if (code === 'KeyT') this.cycleTimeOfDay();
    if (code === 'KeyM') this.toggleMute();
    if (code === 'KeyR') this.cycleRadio();
    if (code === 'KeyV') this.cycleCamera();
    if (code === 'KeyJ') this.toggleMouseAimLock();
    if (code === 'Digit1') this.selectWeapon('unarmed');
    if (code === 'Digit2') this.selectWeapon('pistol');
    if (code === 'Digit3') this.selectWeapon('carbine');
    if (code === 'Digit4') this.selectWeapon('shotgun');
    if (code === 'KeyN') this.startMissionByIndex(this.activeMissionIndex + 1);
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyX') {
      if (!this.activeVehicle && !this.vehicleEntry) {
        this.pCrouching = !this.pCrouching;
        this.emitHud();
      }
    }
    if (code === 'KeyH') this.triggerHornOrSiren();
    if (code === 'KeyL') this.toggleHighBeams();
    if (code === 'KeyB') this.tryUseCustomsGarage();
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent) {
    if (this.gameState !== 'playing') return;
    this.sound.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      this.rightMouseDown = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.mouseDown = false;
      this.mouseDragging = false;
    } else if (e.button === 2) {
      this.rightMouseDown = false;
    }
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.gameState !== 'playing') return;
    const sens = this.mouseSensitivity;

    if (this.pointerLocked) {
      const dx = e.movementX;
      const dy = e.movementY;
      this.camYaw -= dx * 0.0028 * sens;
      this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch + dy * 0.0024 * sens));
      if (dy < 0) {
        this.mouseDragUp = Math.min(2.6, this.mouseDragUp + -dy * sens * 0.045);
      } else if (dy > 2) {
        this.mouseDragUp = Math.max(0, this.mouseDragUp - dy * 0.02);
      }
    } else if (this.mouseAimLocked || this.mouseDragging || this.rightMouseDown) {
      if (this.lastMouseX < 0 || this.lastMouseY < 0) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      const scale = this.mouseAimLocked ? 0.0036 : 0.0042;
      this.camYaw -= dx * scale * sens;
      this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch + dy * (scale * 0.85) * sens));
      if (dy < 0) {
        this.mouseDragUp = Math.min(2.6, this.mouseDragUp + -dy * sens * 0.045);
      } else if (dy > 2) {
        this.mouseDragUp = Math.max(0, this.mouseDragUp - dy * 0.02);
      }
    }
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.maxPixelRatio = this.ratioLimit(w, h); this.setRatio(Math.min(this.pixelRatio, this.maxPixelRatio));
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  private triggerHornOrSiren() {
    if (!this.activeVehicle) return;
    this.sound.unlock();
    const v = this.activeVehicle;
    if (v.isPolice) {
      this.playerSirenActive = !this.playerSirenActive;
      this.sound.playHorn(true);
      this.showBanner(
        this.playerSirenActive ? 'SC-PD SIREN & STROBES ON' : 'SC-PD SIREN OFF',
        this.playerSirenActive ? 'Civilian Traffic Yields Ahead' : 'Stealth Cruise Mode',
        'cyan',
        1.8
      );
    } else {
      this.sound.playHorn(false);
    }

    for (const ped of this.peds) {
      if (!ped.isPolice && ped.koTimer <= 0 && Math.hypot(ped.x - v.x, ped.z - v.z) < 22) {
        ped.fleeing = true;
      }
    }
    this.emitHud();
  }

  private toggleHighBeams() {
    if (!this.activeVehicle) return;
    this.headlightsHigh = !this.headlightsHigh;
    const scaleZ = this.headlightsHigh ? 1.85 : 1.0;
    for (const beam of this.activeVehicle.rig.headlightBeams) {
      beam.scale.set(this.headlightsHigh ? 1.3 : 1.0, this.headlightsHigh ? 1.3 : 1.0, scaleZ);
    }
    this.activeVehicle.rig.headlightMat.emissiveIntensity = this.headlightsHigh ? 3.2 : 2.1;
    this.emitHud();
  }

  private findNearestCustomsGarage(maxDist: number): CustomsGarageSpec | null {
    if (!this.activeVehicle || this.activeVehicle.kind === 'helicopter') return null;
    for (const cg of CUSTOMS_GARAGES) {
      if (Math.hypot(this.activeVehicle.x - cg.x, this.activeVehicle.z - cg.z) <= maxDist) {
        return cg;
      }
    }
    return null;
  }

  private tryUseCustomsGarage() {
    const cg = this.findNearestCustomsGarage(11.5);
    if (!cg || !this.activeVehicle) return;
    if (this.pCash < 500) {
      this.showBanner('SOLARIS CUSTOMS', 'Need $500 for Full Repair & Respray', 'red', 2.2);
      return;
    }

    this.pCash -= 500;
    this.activeVehicle.health = 100;
    this.activeVehicle.destroyed = false;
    this.nitroRatio = 1.0;

    const nextColor = CUSTOMS_RESPRAY_PALETTE[this.resprayColorCursor % CUSTOMS_RESPRAY_PALETTE.length];
    this.resprayColorCursor++;
    this.activeVehicle.rig.paintMat.color.setHex(nextColor);

    if (this.wanted.stars > 0 && (!this.wanted.spotted || this.wanted.stars <= 3)) {
      this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      if (this.policeHeli) this.policeHeli.rig.root.visible = false;
      this.showBanner('SOLARIS CUSTOMS · HEAT CLEARED', '100% Repaired · Fresh Plates & Pearlescent Respray', 'cyan', 3.2);
    } else {
      this.showBanner('SOLARIS CUSTOMS · REPAIRED', 'Chassis 100% · Nitro Full · Custom Metallic Paint', 'gold', 2.8);
    }

    this.sound.playChime('mission');
    this.saveProgress();
    this.emitHud();
  }

  private addTireSkidmarks(v: VehicleEntity) {
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const rearZ = -v.halfL * 0.58;
    const trackX = v.halfW * 0.84;

    for (const side of [-1, 1]) {
      const wx = v.x + sinH * rearZ + cosH * side * trackX;
      const wz = v.z + cosH * rearZ - sinH * side * trackX;
      const wy = groundHeightAt(wx, wz) + 0.088;

      _v1.set(wx, wy, wz);
      _euler.set(0, v.heading, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_v1, _quat, _scale);

      this.skidMesh.setMatrixAt(this.skidCursor, _mat4);
      this.skidCursor = (this.skidCursor + 1) % this.skidMax;
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colorHex: number
  ) {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particleCount;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.size = size;
    slot.life = life;
    slot.maxLife = life;
    slot.color.setHex(colorHex);
  }

  private updateParticles(dt: number) {
    let anyActive = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const smoke = p.size >= 0.55;                 // big puffs rise and swell, small bits fall
      p.vy -= smoke ? p.vy * 0.9 * dt : 4.5 * dt;
      const t = p.life / p.maxLife;
      const s = smoke ? p.size * (0.9 + (1 - t) * 2.4) * Math.min(1, t * 2.5) : p.size * (0.4 + t * 0.9);
      _v1.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_v1, _quat.identity(), _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePickups(dt: number) {
    const fx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const fz = this.activeVehicle ? this.activeVehicle.z : this.pz;

    for (const p of this.pickups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.rotation.y += dt * 2.4;
      p.mesh.position.y = p.y + Math.sin(this.elapsed * 4) * 0.08;

      if (Math.hypot(p.x - fx, p.z - fz) < 2.2) {
        p.active = false;
        p.mesh.visible = false;
        this.sound.playChime('pickup');
        if (p.kind === 'cash') {
          this.pCash += p.amount;
        } else if (p.kind === 'armor') {
          this.pArmor = Math.min(100, this.pArmor + p.amount);
        } else {
          this.pHealth = Math.min(this.pMaxHealth, this.pHealth + p.amount);
        }
        this.emitHud();
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this.elapsed += dt;
    this.world.updateWater(this.elapsed);

    if (this.gameState === 'title') {
      this.updateTitleFlyover(dt);
      this.managePopulation(dt);
      this.updateTrafficAndPeds(dt * 0.65);
      this.resolveAllVehicleCollisions(dt * 0.65);
      this.sound.updateContinuous({
        inVehicle: false,
        isHeli: false,
        speedRatio: 0,
        drifting: false,
        wantedStars: 0,
        paused: true,
        dt,
      });
    } else if (this.gameState === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepSimulation(dt);
      }
      this.updateCamera(dt);
    } else {
      this.sound.updateContinuous({
        inVehicle: false,
        isHeli: false,
        speedRatio: 0,
        drifting: false,
        wantedStars: 0,
        paused: true,
        dt,
      });
    }

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    // the sun travels with the player; whole-metre steps keep shadow edges from crawling
    const viewX = this.gameState === 'title' ? this.camera.position.x : focusX, viewZ = this.gameState === 'title' ? this.camera.position.z : focusZ, focusY = this.gameState === 'title' ? 0 : this.py;
    const sx = Math.round(viewX), sz = Math.round(viewZ);
    this.world.sunLight.target.position.set(sx, 0, sz);
    this.world.sunLight.position.set(sx + this.sunOffset.x, this.sunOffset.y, sz + this.sunOffset.z);
    this.world.skyMesh.position.set(viewX, 0, viewZ);
    this.world.group.visible = viewZ < 1300 + focusY * 6;
    this.city?.update(viewX, viewZ, this.elapsed);
    this.guide.update(this.gps, this.gameState !== 'title' && this.activeVehicle?.kind !== 'helicopter', this.elapsed);

    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.camera.position.x, v.y - this.camera.position.y, v.z - this.camera.position.z);
      v.rig.setDetail(v === this.activeVehicle || d < this.quality.cars, d < Math.min(70, this.quality.shadowArea));
    }
    // moving the shadow map with the player needs no redraw every frame: its matrix is stored together with it
    this.renderer.shadowMap.needsUpdate = this.quality.shadow > 0 && (this.drawn++ % this.quality.shadowEvery === 0);
    if (this.composer) {
      if (this.bloomPass) this.bloomPass.enabled = this.graphics.bloom;
      if (this.bokehPass) {
        this.bokehPass.enabled = this.graphics.dof && this.gameState === 'playing';
        const focusDist = this.activeVehicle ? 11.5 : 6.2;
        (this.bokehPass.uniforms as Record<string, { value: number }>)['focus'].value = focusDist;
      }
      if (this.motionBlurPass) {
        const speedNorm = this.activeVehicle
          ? Math.min(1, Math.max(0, (Math.abs(this.activeVehicle.speed) - 18) / 52))
          : 0;
        this.motionBlurPass.uniforms['uBlurStrength'].value = this.graphics.motionBlur ? speedNorm * 0.52 : 0;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.justPressed.clear();

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.085) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.keepPace();
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private drawn = 0;
  private ratioLimit(w: number, h: number) { return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(this.quality.pixels / Math.max(1, w * h))); }

  /** Trades resolution for smoothness: drops quickly below ~50 fps, climbs back slowly; when that is not enough the whole class steps down. */
  private keepPace() {
    const now = performance.now(), ms = now - this.pace.last, p = this.pace;
    p.last = now;
    if (ms > 250 || this.gameState !== 'playing') { p.sum = p.n = 0; return; }   // tab switch, menus
    p.sum += ms;
    if (++p.n < 45) return;
    const avg = p.sum / p.n; p.sum = p.n = 0;
    // a phone that saves battery shows 30 frames a second whatever we draw: when far fewer pixels change nothing, stop giving up quality for it
    const at30 = Math.abs(avg - 33.4) < 1.2;
    if (p.capped) { if (avg < 30 || avg > 38) p.capped = false; else return; }
    p.good = avg < 17.6 ? p.good + 1 : 0;
    let next = this.pixelRatio; const floor = this.maxPixelRatio * this.quality.minRatio;
    if (avg > 20) {
      if (this.pixelRatio >= this.maxPixelRatio - 0.01) p.before = avg;
      if (this.pixelRatio <= floor + 0.01 && at30 && Math.abs(p.before - avg) < 1.2) { p.capped = true; p.bad = 0; this.setRatio(Math.max(floor, this.maxPixelRatio * 0.85)); return; }
      if (this.pixelRatio <= floor + 0.01 && avg > 23 && ++p.bad >= 3) { p.bad = 0; this.stepDown(); return; }
      next = Math.max(floor, this.pixelRatio * (avg > 34 ? 0.75 : avg > 25 ? 0.86 : 0.93));
    } else { p.bad = 0; if (p.good >= 7) { next = Math.min(this.maxPixelRatio, this.pixelRatio * 1.08); p.good = 0; } }
    if (Math.abs(next - this.pixelRatio) < 0.015) return;
    this.setRatio(next);
  }
  private setRatio(r: number) { this.pixelRatio = r; this.renderer.setPixelRatio(r); this.composer?.setPixelRatio(r); }

  /** high -> medium -> low -> mini while playing. Textures stay, everything that costs time every frame shrinks. */
  private stepDown() {
    const t = this.quality.tier, next = t === 'high' ? 'medium' : t === 'medium' ? 'low' : t === 'low' ? 'mini' : null;
    if (!next || this.qualityFixed) return;
    this.quality = QUALITY[next]; console.info(`graphics: too slow, now ${next}`);
    if (!this.quality.post && this.composer) { this.composer.dispose(); this.composer = null; this.bloomPass = null; this.bokehPass = null; this.motionBlurPass = null; }
    setPeopleQuality(this.quality.people); applyShadowQuality(this.world.sunLight, this.quality); this.city?.setQuality(this.quality);
    const extra = this.peds.filter((p) => p.id.startsWith('ped_')).sort((a, b) => Math.hypot(b.x - this.px, b.z - this.pz) - Math.hypot(a.x - this.px, a.z - this.pz));
    for (const p of extra.slice(0, Math.max(0, extra.length - this.quality.peds))) { p.rig.dispose(); p.laserLine?.removeFromParent(); this.peds.splice(this.peds.indexOf(p), 1); }
    this.maxPixelRatio = this.ratioLimit(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.setRatio(this.maxPixelRatio);
  }

  private updateTitleFlyover(dt: number) {
    const angle = this.elapsed * 0.14;
    const radius = 84;
    if (oujda) {
      // over Place du 16 Aout and its clock tower
      this.camera.position.set(OUJDA_SPAWN.x + Math.sin(angle) * 105, 46 + Math.sin(angle * 1.4) * 9, OUJDA_SPAWN.z + Math.cos(angle) * 105);
      this.camera.lookAt(OUJDA_SPAWN.x, 8, OUJDA_SPAWN.z);
    } else {
      this.camera.position.set(Math.sin(angle) * radius - 14, 28 + Math.sin(angle * 1.4) * 7, Math.cos(angle) * radius + 12);
      this.camera.lookAt(-18, 10, 12);
    }
    const idlePose = computeHumanoidPose({
      locomotion: 'idle',
      stridePhase: 0,
      speedNorm: 0,
      turnRate: 0,
      breathTime: this.elapsed,
      aiming: false,
      recoil: 0,
      meleeProgress: 0,
      rollProgress: 0,
      landCompression: 0,
      verticalVelocity: 0,
    });
    this.playerRig.setMotionContext({
      locomotion: 'idle',
      horizSpeed: 0,
      forwardNorm: 0,
      strafeNorm: 0,
      turnRate: 0,
      accelLean: 0,
      aiming: false,
      crouching: false,
      recoil: 0,
      verticalVelocity: 0,
      rollProgress: 0,
      slideProgress: 0,
      vaultProgress: 0,
      knockdownProgress: 0,
      vehicleTransition: null,
    });
    this.playerRig.applyPose(idlePose, dt);
  }

  private getDriverDoorStandPoint(v: VehicleEntity): {
    x: number;
    y: number;
    z: number;
    faceCarHeading: number;
  } {
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const sideOffset = v.kind === 'helicopter' ? 2.35 : v.halfW + 0.72;
    const fwdOffset = v.kind === 'helicopter' ? 0.7 : VEHICLE_SPECS[v.brand].seat[2] - 0.15;
    const x = v.x + cosH * sideOffset + sinH * fwdOffset;
    const z = v.z - sinH * sideOffset + cosH * fwdOffset;
    const y = Math.max(groundHeightAt(x, z), v.y);
    const faceCarHeading = v.heading - Math.PI * 0.5;
    return { x, y, z, faceCarHeading };
  }

  private cancelVehicleEntry() {
    if (this.vehicleEntry) {
      this.vehicleEntry.vehicle.rig.setDoorOpen(0);
      this.vehicleEntry = null;
    }
    if (this.closingDoorVehicle) {
      this.closingDoorVehicle.vehicle.rig.setDoorOpen(0);
      this.closingDoorVehicle = null;
    }
  }

  private stepClosingDoor(dt: number) {
    const closing = this.closingDoorVehicle;
    if (!closing) return;
    closing.timer += dt;
    const p = Math.min(1, closing.timer / Math.max(0.01, closing.duration));
    closing.vehicle.rig.setDoorOpen(1 - p * p);
    if (p >= 1) {
      closing.vehicle.rig.setDoorOpen(0);
      this.sound.playDoor('close');
      this.closingDoorVehicle = null;
    }
  }

  private stepVehicleEntrySequence(dt: number) {
    const seq = this.vehicleEntry;
    if (!seq) return;
    const v = seq.vehicle;

    if (v.destroyed) {
      this.cancelVehicleEntry();
      return;
    }

    const doorPt = this.getDriverDoorStandPoint(v);
    seq.timer += dt;

    if (seq.phase === 'approach') {
      if (v.kind !== 'helicopter') {
        v.speed *= Math.exp(-5.5 * dt);
        v.vx = Math.sin(v.heading) * v.speed;
        v.vz = Math.cos(v.heading) * v.speed;
      }

      const dx = doorPt.x - this.px;
      const dz = doorPt.z - this.pz;
      const dist = Math.hypot(dx, dz);

      if (dist <= 0.36 || seq.timer >= 1.15) {
        this.px = doorPt.x;
        this.pz = doorPt.z;
        this.py = doorPt.y;
        this.pvx = 0;
        this.pvz = 0;
        seq.phase = 'open_door';
        seq.timer = 0;
        seq.duration = 0.36;
        seq.startX = this.px;
        seq.startY = this.py;
        seq.startZ = this.pz;
        seq.startHeading = this.pHeading;
        this.sound.playDoor('open');
        return;
      }

      const walkSpd = dist > 2.2 ? 5.6 : 3.6;
      const step = Math.min(dist, walkSpd * dt);
      const nx = dx / Math.max(dist, 0.0001);
      const nz = dz / Math.max(dist, 0.0001);
      this.px += nx * step;
      this.pz += nz * step;
      this.py = groundHeightAt(this.px, this.pz);
      this.pvx = nx * walkSpd;
      this.pvz = nz * walkSpd;

      const targetH = Math.atan2(nx, nz);
      this.pHeading = lerpAngle(this.pHeading, targetH, 1 - Math.exp(-14 * dt));
      this.pStridePhase += (step / 1.45) * Math.PI * 2;
      this.pLocomotion = walkSpd > 4.2 ? 'jog' : 'walk';

      const walkPose = computeHumanoidPose({
        locomotion: this.pLocomotion,
        stridePhase: this.pStridePhase,
        speedNorm: walkSpd / 10.2,
        turnRate: 0,
        breathTime: this.elapsed,
        aiming: false,
        recoil: 0,
        meleeProgress: 0,
        rollProgress: 0,
        landCompression: 0,
        verticalVelocity: 0,
      });
      this.playerRig.setMotionContext({
        locomotion: this.pLocomotion,
        horizSpeed: walkSpd,
        forwardNorm: 1,
        strafeNorm: 0,
        turnRate: 0,
        accelLean: 0,
        aiming: false,
        crouching: false,
        recoil: 0,
        verticalVelocity: 0,
        rollProgress: 0,
        slideProgress: 0,
        vaultProgress: 0,
        knockdownProgress: 0,
        vehicleTransition: { phase: 'approach', progress: Math.min(1, seq.timer / 0.8) },
      });
      this.playerRig.applyPose(walkPose, dt);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.playerRig.contactShadow.visible = true;
      return;
    }

    const p = Math.min(1, seq.timer / Math.max(0.01, seq.duration));
    const smoothP = p * p * (3 - 2 * p);

    if (seq.phase === 'open_door') {
      v.speed *= Math.exp(-8 * dt);
      v.vx = Math.sin(v.heading) * v.speed;
      v.vz = Math.cos(v.heading) * v.speed;

      this.px = doorPt.x;
      this.pz = doorPt.z;
      this.py = doorPt.y;
      this.pHeading = lerpAngle(this.pHeading, doorPt.faceCarHeading, 1 - Math.exp(-16 * dt));
      v.rig.setDoorOpen(1 - Math.pow(1 - p, 2));

      if (!seq.carjackHandled && p >= 0.45 && v.hasDriver && v.driverRig) {
        seq.carjackHandled = true;
        const jack = computeCarjackOutcome({
          vehicleX: v.x,
          vehicleZ: v.z,
          vehicleHeading: v.heading,
          hasDriver: v.hasDriver,
          isPolice: v.isPolice,
        });
        v.speed = 0;
        v.vx = 0;
        v.vz = 0;
        this.ejectSeatRigToStreet(
          v.driverRig,
          jack.ejectX,
          jack.ejectZ,
          jack.ejectHeading,
          jack.ejectedIsPolice,
          v.isSwat,
          !jack.ejectedIsPolice
        );
        v.driverRig = null;
        if (v.passengerRig) {
          const rightX = -Math.cos(v.heading);
          const rightZ = Math.sin(v.heading);
          this.ejectSeatRigToStreet(
            v.passengerRig,
            v.x + rightX * 2.35,
            v.z + rightZ * 2.35,
            v.heading - Math.PI * 0.5,
            v.isPolice,
            v.isSwat,
            !v.isPolice
          );
          v.passengerRig = null;
        }
        v.hasDriver = false;
        v.occupantsInCar = 0;
        this.sound.playChime('melee');
        if (jack.wantedHeatDelta > 0) {
          this.wanted = addWantedHeat(this.wanted, jack.wantedHeatDelta);
        }
      }

      const openPose = computeHumanoidPose({
        locomotion: 'idle',
        stridePhase: 0,
        speedNorm: 0,
        turnRate: 0,
        breathTime: this.elapsed,
        aiming: false,
        recoil: 0,
        meleeProgress: 0,
        rollProgress: 0,
        landCompression: 0,
        verticalVelocity: 0,
      });
      this.playerRig.setMotionContext({
        locomotion: 'idle',
        horizSpeed: 0,
        forwardNorm: 0,
        strafeNorm: 0,
        turnRate: 0,
        accelLean: 0,
        aiming: false,
        crouching: false,
        recoil: 0,
        verticalVelocity: 0,
        rollProgress: 0,
        slideProgress: 0,
        vaultProgress: 0,
        knockdownProgress: 0,
        vehicleTransition: { phase: 'open_door', progress: p },
      });
      this.playerRig.applyPose(openPose, dt);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;

      if (p >= 1) {
        seq.phase = 'enter';
        seq.timer = 0;
        seq.duration = 0.44;
        seq.startX = this.px;
        seq.startY = this.py;
        seq.startZ = this.pz;
        seq.startHeading = this.pHeading;
      }
      return;
    }

    if (seq.phase === 'enter') {
      v.rig.setDoorOpen(1);
      v.rig.root.updateMatrixWorld(true);
      v.rig.driverSeat.getWorldPosition(_v2);

      const seatBaseY = Math.max(v.y, _v2.y - 0.55);
      this.px = seq.startX + (_v2.x - seq.startX) * smoothP;
      this.pz = seq.startZ + (_v2.z - seq.startZ) * smoothP;
      this.py = seq.startY + (seatBaseY - seq.startY) * smoothP;
      this.pHeading = lerpAngle(seq.startHeading, v.heading, smoothP);

      const enterPose = computeHumanoidPose({
        locomotion: 'crouch',
        stridePhase: 0,
        speedNorm: 0,
        turnRate: 0,
        breathTime: this.elapsed,
        aiming: false,
        recoil: 0,
        meleeProgress: 0,
        rollProgress: 0,
        landCompression: 0,
        verticalVelocity: 0,
      });
      this.playerRig.setMotionContext({
        locomotion: 'crouch',
        horizSpeed: 0,
        forwardNorm: 0,
        strafeNorm: 0,
        turnRate: 0,
        accelLean: 0,
        aiming: false,
        crouching: false,
        recoil: 0,
        verticalVelocity: 0,
        rollProgress: 0,
        slideProgress: 0,
        vaultProgress: 0,
        knockdownProgress: 0,
        vehicleTransition: { phase: 'enter', progress: p },
      });
      this.playerRig.applyPose(enterPose, dt);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.playerRig.contactShadow.visible = p < 0.45;

      if (p >= 1) {
        this.activeVehicle = v;
        this.playerSirenActive = v.isPolice && this.wanted.stars > 0;
        v.isTraffic = false;
        v.pooled = false;
        v.track = null;
        v.policeRole = 'pursuer';
        this.mountPlayerIntoVehicle(v);
        this.camYaw = v.heading;

        seq.phase = 'close_door';
        seq.timer = 0;
        seq.duration = 0.28;

        if (v.isPolice) {
          this.showBanner(
            seq.carjackHandled ? 'OFFICER PULLED FROM CRUISER' : 'SC-PD UNIT HIJACKED',
            this.touch ? 'Siren button: lights and sound' : 'Press [H] to Toggle Police Siren & Strobe Bar',
            'red',
            2.6
          );
        } else if (seq.carjackHandled) {
          this.showBanner('DRIVER PULLED OUT', `${v.name.toUpperCase()} Stolen · [H] Horn`, 'gold', 2.6);
        } else if (v.kind === 'helicopter') {
          this.showBanner(v.name.toUpperCase(), this.touch ? 'Up and Down to climb · left thumb to fly' : 'Space Ascend · Shift Descend · WASD Fly', 'cyan', 3.4);
        } else {
          this.showBanner(v.name.toUpperCase(), this.touch ? '' : 'Shift Nitro · Space Drift · [H] Horn · [B] Customs', 'gold', 2.5);
        }
      }
      return;
    }

    if (seq.phase === 'close_door') {
      v.rig.setDoorOpen(1 - p * p);
      this.playerRig.setSeatedPose(v.steerAngle);
      if (p >= 1) {
        v.rig.setDoorOpen(0);
        this.sound.playDoor('close');
        this.sound.playEngineStart(v.kind === 'hypercar' || v.kind === 'muscle');
        this.vehicleEntry = null;
      }
      return;
    }

    if (seq.phase === 'exit_open') {
      v.speed *= Math.exp(-6 * dt);
      v.vx = Math.sin(v.heading) * v.speed;
      v.vz = Math.cos(v.heading) * v.speed;
      v.rig.setDoorOpen(1 - Math.pow(1 - p, 2));
      this.playerRig.setSeatedPose(v.steerAngle);

      if (p >= 1) {
        v.rig.root.updateMatrixWorld(true);
        v.rig.driverSeat.getWorldPosition(_v2);
        this.dismountPlayerRig();
        this.activeVehicle = null;
        this.playerSirenActive = false;

        seq.phase = 'exit_step';
        seq.timer = 0;
        seq.duration = 0.36;
        seq.startX = _v2.x;
        seq.startY = Math.max(v.y, _v2.y - 0.52);
        seq.startZ = _v2.z;
        seq.startHeading = v.heading;
      }
      return;
    }

    if (seq.phase === 'exit_step') {
      v.rig.setDoorOpen(1);
      this.px = seq.startX + (doorPt.x - seq.startX) * smoothP;
      this.pz = seq.startZ + (doorPt.z - seq.startZ) * smoothP;
      this.py = seq.startY + (doorPt.y - seq.startY) * smoothP;
      this.pHeading = lerpAngle(seq.startHeading, v.heading, smoothP);

      const exitPose = computeHumanoidPose({
        locomotion: 'idle',
        stridePhase: 0,
        speedNorm: 0,
        turnRate: 0,
        breathTime: this.elapsed,
        aiming: false,
        recoil: 0,
        meleeProgress: 0,
        rollProgress: 0,
        landCompression: 0,
        verticalVelocity: 0,
      });
      this.playerRig.setMotionContext({
        locomotion: 'idle',
        horizSpeed: 0,
        forwardNorm: 0,
        strafeNorm: 0,
        turnRate: 0,
        accelLean: 0,
        aiming: false,
        crouching: false,
        recoil: 0,
        verticalVelocity: 0,
        rollProgress: 0,
        slideProgress: 0,
        vaultProgress: 0,
        knockdownProgress: 0,
        vehicleTransition: { phase: 'exit_step', progress: p },
      });
      this.playerRig.applyPose(exitPose, dt);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.pHeading;
      this.playerRig.contactShadow.visible = p > 0.35;

      if (p >= 1) {
        this.pvx = v.vx * 0.25;
        this.pvz = v.vz * 0.25;
        this.vehicleEntry = null;
        this.closingDoorVehicle = { vehicle: v, timer: 0, duration: 0.28 };
      }
    }
  }

  private stepSimulation(dt: number) {
    this.worldClockMinutes = (this.worldClockMinutes + dt * 1.5) % (24 * 60);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      if (this.tracerTimer <= 0) this.tracerLine.visible = false;
    }

    if (this.hitFeedbackTimer > 0) {
      this.hitFeedbackTimer -= dt;
      if (this.hitFeedbackTimer <= 0) this.hitFeedback = null;
    }
    this.mouseDragUp = Math.max(0, this.mouseDragUp - dt * 3.8);

    this.sinceLook += dt;
    if (!this.activeVehicle && this.touch) this.assistAim(dt);
    if (this.keys.has('KeyQ')) this.camYaw += 1.9 * dt;
    if (this.keys.has('KeyZ')) this.camYaw -= 1.9 * dt;

    if (this.justPressed.has('KeyE')) {
      this.handleVehicleToggle();
    }

    this.stepClosingDoor(dt);

    if (this.vehicleEntry) {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
      this.stepVehicleEntrySequence(dt);
    } else if (this.activeVehicle) {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
      this.updatePlayerVehicle(dt);
    } else {
      this.updatePlayerOnFoot(dt);
      this.updateReticleTargetPreview();
    }

    this.managePopulation(dt);
    this.updatePoliceDispatchWaves(dt);
    this.updatePoliceHelicopter(dt);
    if (this.rightMouseDown && !this.activeVehicle && this.pWeapon !== 'unarmed') {
      const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
      for (const p of this.peds) {
        const dx = p.x - this.px, dz = p.z - this.pz, d = Math.hypot(dx, dz);
        if (!p.isPolice && p.koTimer <= 0 && !p.fleeing && p.cowerTimer <= 0 && d < 9 && (dx * fx + dz * fz) / (d || 1) > 0.94) { p.handsUpTimer = 1.4; p.stayTimer = 0; p.baseActivity = 'none'; }
      }
    }
    this.updateTrafficAndPeds(dt);
    this.resolveAllVehicleCollisions(dt);
    this.updatePickups(dt);
    this.updateMissions(dt);
    this.updateGps(dt);
    this.updateWantedAndBusted(dt);
    this.updateParticles(dt);

    const speedRatio = this.activeVehicle
      ? Math.min(1, Math.abs(this.activeVehicle.speed) / this.activeVehicle.maxSpeed)
      : 0;
    this.sound.updateContinuous({
      inVehicle: Boolean(this.activeVehicle),
      isHeli: this.activeVehicle?.kind === 'helicopter',
      speedRatio,
      rpmRatio: this.activeVehicle?.rpmRatio,
      drifting: Boolean(
        this.activeVehicle &&
          this.activeVehicle.kind !== 'helicopter' &&
          this.keys.has('Space') &&
          Math.abs(this.activeVehicle.speed) > 8.5
      ),
      wantedStars: this.wanted.stars,
      playerSirenActive: Boolean(this.activeVehicle?.isPolice && this.playerSirenActive),
      paused: false,
      dt,
    });
  }

  private findNearestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      // measured to the bodywork, so a bus is as easy to board as a scooter
      const rx = this.px - v.x, rz = this.pz - v.z, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
      const d = 1.4 + Math.hypot(Math.max(0, Math.abs(rx * sh + rz * ch) - v.halfL), Math.max(0, Math.abs(rx * ch - rz * sh) - v.halfW));
      if (d < bestD && Math.abs(v.y - this.py) < 4.5) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private mountPlayerIntoVehicle(v: VehicleEntity) {
    this.pCrouching = false;
    v.rig.driverSeat.add(this.playerRig.root);
    this.playerRig.root.position.set(0, 0, 0);
    this.playerRig.root.rotation.set(0, 0, 0);
    this.playerRig.root.visible = true;
    this.playerRig.setSeatedPose(v.steerAngle);
  }

  private dismountPlayerRig() {
    this.scene.add(this.playerRig.root);
    this.playerRig.root.rotation.set(0, this.pHeading, 0);
    this.playerRig.root.visible = true;
    this.playerRig.contactShadow.visible = true;
    this.playerRig.bodyScaleGroup.scale.set(1, 1, 1);
    this.playerRig.setWeapon(this.pWeapon);
  }

  private ejectSeatRigToStreet(
    seatRig: HumanoidRig,
    x: number,
    z: number,
    heading: number,
    isPolice: boolean,
    isSwat: boolean,
    fleeing: boolean
  ) {
    const clean = this.hitWorld(x, z, 0.5);
    seatRig.root.visible = true;
    seatRig.contactShadow.visible = true;
    seatRig.bodyScaleGroup.scale.set(1, 1, 1);
    seatRig.setWeapon(isSwat ? 'carbine' : isPolice ? 'pistol' : 'unarmed');
    const kind = isSwat ? 'swat_exit' : isPolice ? 'cop_exit' : 'driver_exit';
    this.addPed(seatRig, `${kind}_${Math.floor(this.elapsed * 1000)}_${this.peds.length}`, clean.x, clean.z, heading, { police: isPolice, swat: isSwat, fleeing });
  }

  private deployPoliceOfficersFromCruiser(v: VehicleEntity) {
    if (v.occupantsInCar <= 0) return;
    const leftX = Math.cos(v.heading);
    const leftZ = -Math.sin(v.heading);
    if (v.driverRig) {
      this.ejectSeatRigToStreet(
        v.driverRig,
        v.x + leftX * 2.35,
        v.z + leftZ * 2.35,
        v.heading + Math.PI * 0.5,
        true,
        v.isSwat,
        false
      );
      v.driverRig = null;
    }
    if (v.passengerRig) {
      this.ejectSeatRigToStreet(
        v.passengerRig,
        v.x - leftX * 2.35,
        v.z - leftZ * 2.35,
        v.heading - Math.PI * 0.5,
        true,
        v.isSwat,
        false
      );
      v.passengerRig = null;
    }
    v.hasDriver = false;
    v.occupantsInCar = 0;
    v.speed *= 0.12;
    v.vx *= 0.12;
    v.vz *= 0.12;
    this.showBanner(
      v.isSwat ? 'SC-PD SWAT SQUAD DEPLOYED' : 'SC-PD OFFICERS ON FOOT',
      v.isSwat ? 'Armored Carbine Operators Advancing!' : 'Officers Exited Patrol Cruiser — Engaging!',
      'red',
      2.3
    );
  }

  private handleVehicleToggle() {
    if (this.vehicleEntry) {
      if (this.vehicleEntry.phase === 'approach') {
        this.vehicleEntry = null;
      }
      return;
    }

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const airborneHeli = v.kind === 'helicopter' && v.y - groundHeightAt(v.x, v.z) > 4.5;
      const fastBail = Math.abs(v.speed) > 11.5;

      if (airborneHeli || fastBail) {
        if (airborneHeli) this.pvy = -2;
        const exitOffset = v.kind === 'helicopter' ? 3.2 : 2.35;
        this.px = v.x + Math.cos(v.heading) * exitOffset;
        this.pz = v.z - Math.sin(v.heading) * exitOffset;
        this.py = Math.max(groundHeightAt(this.px, this.pz), v.y);
        this.pHeading = v.heading;
        this.pvx = v.vx * 0.4;
        this.pvz = v.vz * 0.4;
        this.dismountPlayerRig();
        this.playerRig.root.position.set(this.px, this.py, this.pz);
        this.activeVehicle = null;
        this.playerSirenActive = false;
        v.rig.setDoorOpen(1);
        this.sound.playDoor('open');
        this.closingDoorVehicle = { vehicle: v, timer: 0, duration: 0.45 };
        return;
      }

      this.sound.playDoor('open');
      this.vehicleEntry = {
        vehicle: v,
        phase: 'exit_open',
        timer: 0,
        duration: 0.26,
        startX: v.x,
        startY: v.y,
        startZ: v.z,
        startHeading: v.heading,
        carjackHandled: false,
        isExit: true,
      };
      return;
    }

    const near = this.findNearestVehicle(5.8);
    if (near) {
      this.pCrouching = false;
      this.pRollTimer = 0;
      this.pSlideTimer = 0;
      this.pVaultTimer = 0;
      this.vehicleEntry = {
        vehicle: near,
        phase: 'approach',
        timer: 0,
        duration: 1.0,
        startX: this.px,
        startY: this.py,
        startZ: this.pz,
        startHeading: this.pHeading,
        carjackHandled: false,
        isExit: false,
      };
    }
  }

  private findVaultableCarAhead(): VehicleEntity | null {
    const fx = Math.sin(this.pHeading);
    const fz = Math.cos(this.pHeading);
    for (const v of this.vehicles) {
      if (v.kind === 'helicopter' || Math.abs(v.speed) > 4.0) continue;
      const dx = v.x - this.px;
      const dz = v.z - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < 3.4 && (dx * fx + dz * fz) / Math.max(d, 0.01) > 0.55) {
        return v;
      }
    }
    return null;
  }

  private updatePlayerOnFoot(dt: number) {
    this.playerRig.updateMuzzleFlash(dt);
    this.pRecoil = Math.max(0, this.pRecoil - dt * 6.5);
    this.pFireCooldown = Math.max(0, this.pFireCooldown - dt);
    this.pLandCompression = Math.max(0, this.pLandCompression - dt * 4.5);

    const keyFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keyRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const forwardInput = Math.abs(keyFwd) > 0.01 ? keyFwd : -this.virtualMoveY;
    const rightInput = Math.abs(keyRight) > 0.01 ? keyRight : this.virtualMoveX;

    const sinCam = Math.sin(this.camYaw);
    const cosCam = Math.cos(this.camYaw);
    let moveX = sinCam * forwardInput - cosCam * rightInput;
    let moveZ = cosCam * forwardInput + sinCam * rightInput;
    const moveMag = Math.min(1, Math.hypot(moveX, moveZ));
    if (moveMag > 0.01) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;
    }

    const wantSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.pStamina > 5 && moveMag > 0.1;
    if (wantSprint && this.pCrouching) {
      this.pCrouching = false;
    }
    const walking = this.keys.has('AltLeft') || this.keys.has('AltRight');
    const inWater = this.py < WATER_LEVEL + 0.15;

    if (wantSprint) {
      this.pStamina = Math.max(0, this.pStamina - 20 * dt);
    } else {
      this.pStamina = Math.min(100, this.pStamina + 18 * dt);
    }

    const curHorizSpeed = Math.hypot(this.pvx, this.pvz);

    if (
      this.justPressed.has('KeyC') &&
      this.pGrounded &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0 &&
      this.pVaultTimer <= 0 &&
      !inWater
    ) {
      if (wantSprint && curHorizSpeed > 6.8) {
        this.pSlideTimer = 0.54;
        this.pStamina = Math.max(0, this.pStamina - 14);
      } else {
        this.pRollTimer = 0.52;
        this.pStamina = Math.max(0, this.pStamina - 16);
      }
      this.pCrouching = false;
      this.sound.playFootstep('asphalt');
      for (let i = 0; i < 7; i++) {
        this.spawnParticle(
          this.px,
          this.py + 0.15,
          this.pz,
          (Math.random() - 0.5) * 2.8,
          1.1 + Math.random(),
          (Math.random() - 0.5) * 2.8,
          0.34,
          0.42,
          0xcbd5e1
        );
      }
    }

    if (this.pRollTimer > 0) this.pRollTimer = Math.max(0, this.pRollTimer - dt);
    if (this.pSlideTimer > 0) {
      this.pSlideTimer = Math.max(0, this.pSlideTimer - dt);
      if (Math.random() < 0.45) {
        this.spawnParticle(
          this.px,
          this.py + 0.12,
          this.pz,
          (Math.random() - 0.5) * 1.6,
          0.8 + Math.random() * 0.6,
          (Math.random() - 0.5) * 1.6,
          0.26,
          0.3,
          0xe2e8f0
        );
      }
    }
    if (this.pVaultTimer > 0) this.pVaultTimer = Math.max(0, this.pVaultTimer - dt);

    const wantAttack = this.mouseDown || this.keys.has('KeyF');
    const aiming =
      this.rightMouseDown ||
      (this.mouseAimLocked && this.pWeapon !== 'unarmed' && !wantSprint) ||
      (wantAttack && this.pWeapon !== 'unarmed');

    if (
      wantAttack &&
      this.pFireCooldown <= 0 &&
      this.pRollTimer <= 0 &&
      this.pVaultTimer <= 0 &&
      !inWater
    ) {
      this.performPlayerAttack();
    }

    const loco = stepPlayerLocomotion({
      vx: this.pvx,
      vz: this.pvz,
      heading: this.pHeading,
      moveX,
      moveZ,
      moveMag,
      camYaw: this.camYaw,
      sprinting: wantSprint,
      walking,
      crouching: this.pCrouching,
      aiming,
      inWater,
      grounded: this.pGrounded,
      rollTimer: this.pRollTimer,
      slideTimer: this.pSlideTimer,
      vaultTimer: this.pVaultTimer,
      dt,
    });

    this.pvx = loco.vx;
    this.pvz = loco.vz;
    this.pHeading = loco.heading;

    if (loco.pivoting && Math.random() < 0.4) {
      this.spawnParticle(this.px, this.py + 0.1, this.pz, 0, 0.9, 0, 0.25, 0.25, 0xcbd5e1);
    }

    if (this.pGrounded) this.pCoyoteTimer = 0.11;
    else this.pCoyoteTimer = Math.max(0, this.pCoyoteTimer - dt);

    if (this.justPressed.has('Space')) this.pJumpBuffer = 0.12;
    else this.pJumpBuffer = Math.max(0, this.pJumpBuffer - dt);

    if (
      this.pJumpBuffer > 0 &&
      this.pCoyoteTimer > 0 &&
      !inWater &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0 &&
      this.pVaultTimer <= 0
    ) {
      this.pCrouching = false;
      const vaultCar = moveMag > 0.2 ? this.findVaultableCarAhead() : null;
      if (vaultCar && vaultCar.kind !== 'suv' && vaultCar.kind !== 'swat') {
        this.pVaultTimer = 0.44;
        this.pvy = 5.4;
        this.pGrounded = false;
      } else {
        this.pvy = 8.4;
        this.pGrounded = false;
      }
      this.pJumpBuffer = 0;
      this.pCoyoteTimer = 0;
      this.sound.playFootstep('asphalt');
    }

    if (inWater) {
      this.pvy += (WATER_LEVEL - 0.55 - this.py) * 8 * dt;
      this.pvy *= Math.exp(-4 * dt);
    } else {
      this.pvy -= 22.5 * dt;
    }

    const prevX = this.px;
    const prevZ = this.pz;
    this.px = limitX(this.px + this.pvx * dt, this.pz);
    this.pz = limitZ(this.pz + this.pvz * dt);
    this.py += this.pvy * dt;

    const col = this.hitWorld(this.px, this.pz, 0.42, this.pvx, this.pvz, this.py);
    this.px = col.x;
    this.pz = col.z;

    const groundY = groundHeightAt(this.px, this.pz, this.py);
    if (this.py <= groundY && (!inWater || groundY > WATER_LEVEL)) {
      if (!this.pGrounded && this.pvy < -5) {
        this.pLandCompression = Math.min(1, Math.abs(this.pvy) / 14);
        this.sound.playFootstep(this.pz > 275 && !(oujda && this.pz > 600) && !onBridge(this.px, this.pz) ? 'sand' : 'asphalt');
      }
      this.py = groundY;
      this.pvy = 0;
      this.pGrounded = true;
    } else if (this.py > groundY + 0.15) {
      this.pGrounded = false;
    }

    const horizSpeed = loco.horizSpeed;
    const stepDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.stats.distanceKm += stepDist / 1000;

    if (inWater) {
      this.pStridePhase += (2.5 + horizSpeed * 1.1) * dt;
    } else if (this.pGrounded && horizSpeed > 0.22 && this.pSlideTimer <= 0) {
      const strideLength = this.pCrouching ? 1.05 : 1.38 + (horizSpeed / 10.2) * 0.74;
      this.pStridePhase += (stepDist / strideLength) * Math.PI * 2;

      const stepIndex = Math.floor(this.pStridePhase / Math.PI);
      if (stepIndex !== this.pLastFootStep) {
        this.pLastFootStep = stepIndex;
        if (!this.pCrouching) {
          this.sound.playFootstep(this.pz > 275 && !(oujda && this.pz > 600) && !onBridge(this.px, this.pz) ? 'sand' : 'asphalt');
        }
      }
    }

    if (this.pMeleeTimer > 0) this.pMeleeTimer = Math.max(0, this.pMeleeTimer - dt);

    let locomotion: LocomotionState = 'idle';
    if (this.pVaultTimer > 0) locomotion = 'vault';
    else if (this.pSlideTimer > 0) locomotion = 'slide';
    else if (this.pRollTimer > 0) locomotion = 'roll';
    else if (inWater) locomotion = 'swim';
    else if (!this.pGrounded) locomotion = this.pvy > 0 ? 'jump' : 'fall';
    else if (this.pMeleeTimer > 0) locomotion = 'melee';
    else if (this.pCrouching) locomotion = horizSpeed > 0.28 ? 'crouch_walk' : 'crouch';
    else if (horizSpeed > 7.4) locomotion = 'sprint';
    else if (horizSpeed > 3.3) locomotion = 'jog';
    else if (horizSpeed > 0.28) locomotion = 'walk';

    this.pLocomotion = locomotion;

    let lookYaw = this.camYaw - this.pHeading;
    while (lookYaw > Math.PI) lookYaw -= Math.PI * 2;
    while (lookYaw < -Math.PI) lookYaw += Math.PI * 2;
    if (Math.abs(lookYaw) > Math.PI * 0.65) lookYaw = 0;

    const rollProgress = this.pRollTimer > 0 ? 1 - this.pRollTimer / 0.52 : 0;
    const slideProgress = this.pSlideTimer > 0 ? 1 - this.pSlideTimer / 0.54 : 0;
    const vaultProgress = this.pVaultTimer > 0 ? 1 - this.pVaultTimer / 0.44 : 0;

    const pose = computeHumanoidPose({
      locomotion,
      stridePhase: this.pStridePhase,
      speedNorm: Math.min(1, horizSpeed / 10.2),
      forwardNorm: loco.forwardNorm,
      strafeNorm: loco.strafeNorm,
      accelLean: loco.accelLean,
      turnRate: loco.turnRate,
      breathTime: this.elapsed,
      lookYaw,
      lookPitch: -this.camPitch * 0.7,
      aiming,
      twoHandedWeapon: this.pWeapon === 'carbine' || this.pWeapon === 'shotgun',
      recoil: this.pRecoil,
      meleeProgress: 1 - this.pMeleeTimer / 0.36,
      meleeComboStep: this.pMeleeCombo,
      rollProgress,
      slideProgress,
      vaultProgress,
      landCompression: this.pLandCompression,
      verticalVelocity: this.pvy,
    });

    this.playerRig.setMotionContext({
      locomotion,
      horizSpeed,
      forwardNorm: loco.forwardNorm,
      strafeNorm: loco.strafeNorm,
      turnRate: loco.turnRate,
      accelLean: loco.accelLean,
      aiming,
      crouching: this.pCrouching,
      recoil: this.pRecoil,
      verticalVelocity: this.pvy,
      rollProgress,
      slideProgress,
      vaultProgress,
      knockdownProgress: 0,
      vehicleTransition: null,
    });

    this.playerRig.applyPose(pose, dt);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.contactShadow.visible = !inWater;
    this.playerRig.contactShadow.position.y = Math.max(0.025, groundY - this.py + 0.025);
  }

  private updateReticleTargetPreview() {
    if (this.pWeapon === 'unarmed') {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
      return;
    }
    this.camera.getWorldDirection(_v3);
    const preview = resolveShotHitbox(
      {
        rayOriginX: this.camera.position.x,
        rayOriginY: this.camera.position.y,
        rayOriginZ: this.camera.position.z,
        rayDirX: _v3.x,
        rayDirY: _v3.y,
        rayDirZ: _v3.z,
        playerX: this.px,
        playerZ: this.pz,
        dragUpVelocity: this.mouseDragUp,
        maxRange: this.pWeapon === 'shotgun' ? 32 : 76,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    if (preview.hit && preview.targetId) {
      const ped = this.peds.find((p) => p.id === preview.targetId);
      this.aimTargetZone = preview.hitZone;
      this.aimTargetHp = ped ? Math.max(0, Math.round((ped.hp / ped.maxHp) * 100)) : null;
    } else {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
    }
  }

  private detonateVehicle(v: VehicleEntity) {
    if (v.destroyed) return;
    v.destroyed = true;
    v.health = 0;
    v.hasDriver = false;
    v.occupantsInCar = 0;
    if (v.driverRig) {
      v.rig.driverSeat.remove(v.driverRig.root);
      v.driverRig = null;
    }
    if (v.passengerRig) {
      v.rig.passengerSeat.remove(v.passengerRig.root);
      v.passengerRig = null;
    }
    v.rig.paintMat.color.setHex(0x1f242d);
    v.rig.paintMat.roughness = 0.85;
    v.rig.paintMat.clearcoat = 0;
    v.vy = 5.5;
    v.grounded = false;

    this.sound.playCrash(1.0);
    this.camTrauma = Math.min(1, this.camTrauma + 0.85);
    this.wanted = addWantedHeat(this.wanted, v.isPolice ? 110 : 45);

    for (let i = 0; i < 28; i++) {
      this.spawnParticle(
        v.x + (Math.random() - 0.5) * 2.2,
        v.y + 0.8 + Math.random() * 1.4,
        v.z + (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 16,
        4 + Math.random() * 10,
        (Math.random() - 0.5) * 16,
        i % 3 === 0 ? 0.85 : 0.45,
        0.75 + Math.random() * 0.4,
        i % 3 === 0 ? 0x1e293b : i % 2 === 0 ? 0xef4444 : 0xfbbf24
      );
    }
  }

  private performPlayerAttack() {
    if (this.pWeapon === 'unarmed') {
      this.pMeleeCombo = (this.pMeleeCombo + 1) % 3;
      this.pMeleeTimer = 0.36;
      this.pFireCooldown = 0.38;
      this.sound.playChime('melee');
      const isFinisher = this.pMeleeCombo === 2;
      const dmg = isFinisher ? 40 : 25;

      const fx = Math.sin(this.pHeading);
      const fz = Math.cos(this.pHeading);
      for (const ped of this.peds) {
        if (ped.koTimer > 0) continue;
        const dx = ped.x - this.px;
        const dz = ped.z - this.pz;
        const d = Math.hypot(dx, dz);
        if (d < 2.6 && (dx * fx + dz * fz) / Math.max(d, 0.01) > 0.22) {
          ped.hp = Math.max(0, ped.hp - dmg);
          ped.fleeing = true;
          ped.rig.triggerHitFlinch(-0.42);
          if (isFinisher) {
            ped.x += fx * 0.85;
            ped.z += fz * 0.85;
          }
          this.hitstopTimer = isFinisher ? 0.055 : 0.035;
          this.camTrauma = Math.min(1, this.camTrauma + (isFinisher ? 0.32 : 0.2));
          this.hitFeedback = { zone: 'body', damage: dmg, seq: ++this.hitSeq };
          this.hitFeedbackTimer = 0.45;
          this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 80 : 35);
          if (ped.hp <= 0) {
            ped.koTimer = 14;
            ped.knockdownProgress = 0.05;
            this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
          }
          this.emitHud();
          break;
        }
      }
      return;
    }

    if (this.pAmmo[this.pWeapon] <= 0) {
      this.pAmmo[this.pWeapon] = this.pMaxAmmo[this.pWeapon];
    }
    this.pAmmo[this.pWeapon]--;

    const isShotgun = this.pWeapon === 'shotgun';
    const isCarbine = this.pWeapon === 'carbine';
    this.pFireCooldown = isCarbine ? 0.12 : isShotgun ? 0.62 : 0.28;
    this.pRecoil = isShotgun ? 1.35 : 1.0;
    this.playerRig.triggerMuzzleFlash();
    this.sound.playGunshot(isCarbine || isShotgun);
    this.camTrauma = Math.min(1, this.camTrauma + (isShotgun ? 0.28 : isCarbine ? 0.11 : 0.15));

    this.wanted = addWantedHeat(this.wanted, isShotgun ? 20 : 14);

    this.camera.getWorldDirection(_v3);
    const startX = this.px + Math.sin(this.camYaw) * 0.65;
    const startY = this.py + (this.pCrouching ? 1.05 : 1.42);
    const startZ = this.pz + Math.cos(this.camYaw) * 0.65;

    let maxRange = isShotgun ? 32 : 76;
    maxRange *= clearFraction(this.camera.position.x, this.camera.position.y, this.camera.position.z, this.camera.position.x + _v3.x * maxRange, this.camera.position.y + _v3.y * maxRange, this.camera.position.z + _v3.z * maxRange);
    const bodyDmg = isShotgun ? 65 : isCarbine ? 25 : 22;
    const headDmg = isShotgun ? 150 : 100;

    const hit = resolveShotHitbox(
      {
        rayOriginX: this.camera.position.x,
        rayOriginY: this.camera.position.y,
        rayOriginZ: this.camera.position.z,
        rayDirX: _v3.x,
        rayDirY: _v3.y,
        rayDirZ: _v3.z,
        playerX: this.px,
        playerZ: this.pz,
        dragUpVelocity: this.mouseDragUp,
        maxRange,
        baseBodyDamage: bodyDmg,
        headDamage: headDmg,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    let endX = hit.hitX;
    let endY = hit.hitY;
    let endZ = hit.hitZ;

    if (hit.hit && hit.targetId) {
      const ped = this.peds.find((p) => p.id === hit.targetId);
      if (ped && ped.koTimer <= 0) {
        const isHeadshot = hit.hitZone === 'head';
        ped.hp = Math.max(0, ped.hp - hit.damage);
        ped.fleeing = true;
        ped.rig.triggerHitFlinch(isHeadshot ? -0.55 : -0.35);
        if (isShotgun) {
          ped.x += _v3.x * 0.9;
          ped.z += _v3.z * 0.9;
        }
        this.hitstopTimer = isHeadshot ? 0.048 : 0.024;
        this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 65 : 30);

        this.hitFeedback = {
          zone: isHeadshot ? 'head' : 'body',
          damage: hit.damage,
          seq: ++this.hitSeq,
        };
        this.hitFeedbackTimer = isHeadshot ? 0.85 : 0.45;
        this.aimTargetHp = Math.round((ped.hp / ped.maxHp) * 100);

        if (isHeadshot) {
          this.sound.playChime('checkpoint');
        }

        const pCount = isHeadshot ? 14 : isShotgun ? 12 : 7;
        for (let i = 0; i < pCount; i++) {
          this.spawnParticle(
            endX,
            endY,
            endZ,
            (Math.random() - 0.5) * (isHeadshot ? 8 : 5),
            2 + Math.random() * (isHeadshot ? 5 : 3),
            (Math.random() - 0.5) * (isHeadshot ? 8 : 5),
            isHeadshot ? 0.28 : 0.2,
            isHeadshot ? 0.55 : 0.38,
            isHeadshot ? (i % 2 === 0 ? 0xef4444 : 0xfbbf24) : 0xf59e0b
          );
        }

        if (ped.hp <= 0) {
          ped.koTimer = 14;
          ped.knockdownProgress = 0.05;
          this.pCash += isHeadshot ? (ped.isPolice ? 750 : 300) : ped.isPolice ? 500 : 150;
          this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
          if (isHeadshot) {
            this.showBanner(`HEADSHOT · -${hit.damage}`, 'One-Tap Elimination', 'red', 1.6);
          }
        }
        this.emitHud();
      }
    } else {
      for (const v of this.vehicles) {
        if (v === this.activeVehicle || v.destroyed) continue;
        const toX = v.x - this.camera.position.x;
        const toY = v.y + 0.9 - this.camera.position.y;
        const toZ = v.z - this.camera.position.z;
        const proj = toX * _v3.x + toY * _v3.y + toZ * _v3.z;
        if (proj > 1 && proj < maxRange) {
          const rx = this.camera.position.x + _v3.x * proj;
          const ry = this.camera.position.y + _v3.y * proj;
          const rz = this.camera.position.z + _v3.z * proj;
          if (Math.hypot(v.x - rx, v.z - rz) < 2.2 && Math.abs(v.y + 0.9 - ry) < 1.35) {
            endX = rx;
            endY = ry;
            endZ = rz;
            const vDmg = isShotgun ? 34 : isCarbine ? 12 : 14;
            v.health = Math.max(0, v.health - vDmg);
            this.wanted = addWantedHeat(this.wanted, v.isPolice ? 55 : 22);
            for (let s = 0; s < 8; s++) {
              this.spawnParticle(
                rx,
                ry,
                rz,
                (Math.random() - 0.5) * 7,
                2 + Math.random() * 4,
                (Math.random() - 0.5) * 7,
                0.22,
                0.4,
                0xfbbf24
              );
            }
            if (v.health <= 0) {
              this.detonateVehicle(v);
              this.showBanner('VEHICLE DESTROYED', `${v.name.toUpperCase()} Detonated`, 'red', 2.2);
            }
            break;
          }
        }
      }
    }

    for (const ped of this.peds) {
      if (Math.hypot(ped.x - this.px, ped.z - this.pz) < 40) this.scare(ped);
    }

    const posArr = this.tracerLine.geometry.attributes.position as THREE.BufferAttribute;
    posArr.setXYZ(0, startX, startY, startZ);
    posArr.setXYZ(1, endX, endY, endZ);
    posArr.needsUpdate = true;
    this.tracerLine.visible = true;
    this.tracerTimer = 0.065;
  }

  private updatePlayerVehicle(dt: number) {
    const v = this.activeVehicle!;
    const keyThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keySteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const throttle = Math.abs(keyThrottle) > 0.01 ? keyThrottle : -this.virtualMoveY;
    const steerInput = Math.abs(keySteer) > 0.01 ? keySteer : this.virtualMoveX;
    const handbrake = this.keys.has('Space');
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const prevX = v.x;
    const prevZ = v.z;
    const prevGear = v.gear;

    if (v.kind === 'helicopter') {
      const ascend = (this.keys.has('Space') ? 1 : 0) - (shiftHeld ? 1 : 0);
      v.rotorRpm = Math.min(1, v.rotorRpm + dt * 0.9);
      v.rpmRatio = 0.72 + Math.abs(throttle) * 0.22;

      v.heading -= steerInput * 1.45 * dt;
      const forwardX = Math.sin(v.heading);
      const forwardZ = Math.cos(v.heading);

      const targetVx = forwardX * throttle * v.maxSpeed * 0.78;
      const targetVz = forwardZ * throttle * v.maxSpeed * 0.78;
      const airDamp = 1 - Math.exp(-2.2 * dt);
      v.vx += (targetVx - v.vx) * airDamp;
      v.vz += (targetVz - v.vz) * airDamp;

      const targetVy = ascend * 18;
      v.vy += (targetVy - v.vy) * (1 - Math.exp(-3.4 * dt));

      v.x = limitX(v.x + v.vx * dt, v.z);
      v.z = limitZ(v.z + v.vz * dt);
      const minY = Math.max(WATER_LEVEL + 0.8, groundHeightAt(v.x, v.z));
      v.y = Math.max(minY, Math.min(165, v.y + v.vy * dt));
      if (v.y <= minY + 0.05) {
        v.vy = Math.max(0, v.vy);
        v.vx *= Math.exp(-4 * dt);
        v.vz *= Math.exp(-4 * dt);
      }

      v.speed = Math.hypot(v.vx, v.vz);
      const targetPitch = throttle * 0.24;
      const targetRoll = -steerInput * 0.28;
      v.bodyPitch += (targetPitch - v.bodyPitch) * (1 - Math.exp(-5 * dt));
      v.bodyRoll += (targetRoll - v.bodyRoll) * (1 - Math.exp(-5 * dt));

      if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += (8 + v.rotorRpm * 26) * dt;
      if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += (12 + v.rotorRpm * 34) * dt;
    } else {
      const useNitro = shiftHeld && this.nitroRatio > 0.04 && throttle > 0;
      if (useNitro) {
        this.nitroRatio = Math.max(0, this.nitroRatio - 0.32 * dt);
      } else {
        this.nitroRatio = Math.min(1, this.nitroRatio + 0.14 * dt);
      }

      const kin = stepVehicleRigidDrive({
        vx: v.vx,
        vz: v.vz,
        heading: v.heading,
        angularVel: v.angularVel,
        steerAngle: v.steerAngle,
        throttle,
        steerInput,
        handbrake,
        nitro: useNitro,
        maxSpeed: v.maxSpeed,
        accel: v.accel,
        handling: v.handling,
        health: v.health,
        dt,
      });

      v.vx = kin.vx;
      v.vz = kin.vz;
      v.speed = kin.speed;
      v.heading = kin.heading;
      v.angularVel = kin.angularVel;
      v.steerAngle = kin.steerAngle;
      v.gear = kin.gear;
      v.rpmRatio = kin.rpmRatio;

      if (v.gear > prevGear && prevGear >= 1 && throttle > 0.65 && (v.kind === 'hypercar' || v.kind === 'muscle')) {
        this.sound.playBackfirePop();
        const backX = v.x - Math.sin(v.heading) * (v.halfL + 0.1);
        const backZ = v.z - Math.cos(v.heading) * (v.halfL + 0.1);
        for (let f = 0; f < 4; f++) {
          this.spawnParticle(
            backX + (Math.random() - 0.5) * 0.4,
            v.y + 0.42,
            backZ + (Math.random() - 0.5) * 0.4,
            -Math.sin(v.heading) * 6,
            0.3,
            -Math.cos(v.heading) * 6,
            0.36,
            0.16,
            f % 2 === 0 ? 0xf97316 : 0x38bdf8
          );
        }
      }

      v.x = limitX(v.x + v.vx * dt, v.z);
      v.z = limitZ(v.z + v.vz * dt);

      const groundY = groundHeightAt(v.x, v.z, v.y);
      const prevGroundY = groundHeightAt(prevX, prevZ, v.y);
      const slopeVy = (groundY - prevGroundY) / Math.max(dt, 0.001);

      if (v.grounded) {
        if (groundY < v.y - 0.8 && slopeVy < -3 && Math.abs(v.speed) > 14) {
          v.grounded = false;
          v.vy = Math.max(8.5, Math.abs(v.speed) * 0.28);
          this.stuntAirTimer = 0.01;
          this.stuntStartX = v.x;
          this.stuntStartZ = v.z;
          this.sound.playChime('checkpoint');
        } else {
          v.y = groundY;
          v.vy = 0;
        }
      } else {
        v.vy -= 21 * dt;
        v.y += v.vy * dt;
        this.stuntAirTimer += dt;
        if (v.y <= groundY) {
          v.y = groundY;
          v.grounded = true;
          if (this.stuntAirTimer > 0.75) {
            const jumpDist = Math.round(Math.hypot(v.x - this.stuntStartX, v.z - this.stuntStartZ));
            if (jumpDist >= 16) {
              const bonus = jumpDist * 85;
              this.pCash += bonus;
              if (jumpDist > this.stats.bestStuntM) this.stats.bestStuntM = jumpDist;
              this.showBanner(`STUNT JUMP · ${jumpDist}M`, `+$${bonus.toLocaleString()} Airtime Bonus`, 'gold', 3.0);
              this.sound.playChime('mission');
              this.saveProgress();
            }
          }
          this.stuntAirTimer = 0;
          this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.45, Math.abs(v.vy) * 0.025));
          v.vy = 0;
        }
      }

      const col = collideCar(this.layout.colliders, v);
      if (col.hit) {
        v.x = col.x;
        v.z = col.z;
        const vn = v.vx * col.normalX + v.vz * col.normalZ;
        if (vn < 0) {
          const tx = -col.normalZ;
          const tz = col.normalX;
          const vt = (v.vx * tx + v.vz * tz) * 0.78;
          const bouncedVn = -vn * 0.28;
          v.vx = col.normalX * bouncedVn + tx * vt;
          v.vz = col.normalZ * bouncedVn + tz * vt;
          v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          v.angularVel = Math.max(-3.5, Math.min(3.5, v.angularVel + vt * 0.04));
        }
        if (col.impactSpeed > 5.5) {
          const dmg = Math.min(22, (col.impactSpeed - 4) * 0.52);
          v.health = Math.max(10, v.health - dmg);
          v.bodyPitch = Math.max(-0.18, Math.min(0.18, v.bodyPitch + Math.min(0.12, col.impactSpeed * 0.005)));
          this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.7, col.impactSpeed * 0.022));
          this.hitstopTimer = col.impactSpeed > 18 ? 0.036 : 0;
          this.sound.playCrash(col.impactSpeed / 30);
          for (let i = 0; i < 12; i++) {
            this.spawnParticle(
              v.x - col.normalX * 1.6,
              v.y + 0.75,
              v.z - col.normalZ * 1.6,
              (Math.random() - 0.5) * 9 + col.normalX * 3,
              2.5 + Math.random() * 5,
              (Math.random() - 0.5) * 9 + col.normalZ * 3,
              0.24,
              0.48,
              i % 3 === 0 ? 0xf97316 : 0xfbbf24
            );
          }
        }
      }

      const suspAlpha = 1 - Math.exp(-8.5 * dt);
      v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * suspAlpha;
      v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * suspAlpha;
      v.wheelSpin += (v.speed / v.wheelR) * dt;

      for (const pivot of v.rig.frontSteerPivots) {
        pivot.rotation.y = -v.steerAngle;
      }
      for (const wheel of v.rig.wheels) {
        wheel.rotation.x = v.wheelSpin;
      }

      v.rig.brakeLightMat.emissiveIntensity =
        (throttle < -0.1 && v.speed > 0.5) || handbrake ? 2.6 : 0.45;
      v.rig.reverseLightMat.emissiveIntensity = v.speed < -0.45 ? 2.4 : 0.0;

      const blinkOn = Math.floor(this.elapsed * 3.6) % 2 === 0;
      if (v.rig.blinkerLeftMat) {
        v.rig.blinkerLeftMat.emissiveIntensity = steerInput < -0.35 && blinkOn ? 2.6 : 0.06;
      }
      if (v.rig.blinkerRightMat) {
        v.rig.blinkerRightMat.emissiveIntensity = steerInput > 0.35 && blinkOn ? 2.6 : 0.06;
      }

      const burnoutLaunch = throttle > 0.8 && Math.abs(v.speed) > 1 && Math.abs(v.speed) < 9 && handbrake;
      if ((kin.isDrifting || burnoutLaunch) && v.grounded) {
        this.skidEmitAccum += dt;
        if (this.skidEmitAccum >= 0.032) {
          this.skidEmitAccum = 0;
          this.addTireSkidmarks(v);
        }
        const backX = v.x - Math.sin(v.heading) * 2.1;
        const backZ = v.z - Math.cos(v.heading) * 2.1;
        this.spawnParticle(
          backX + (Math.random() - 0.5) * 1.2,
          v.y + 0.25,
          backZ + (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.5,
          1.4 + Math.random() * 1.2,
          (Math.random() - 0.5) * 1.5,
          0.65,
          0.65,
          0xdbeafe
        );
      }
      if (useNitro) {
        const backX = v.x - Math.sin(v.heading) * 2.4;
        const backZ = v.z - Math.cos(v.heading) * 2.4;
        this.spawnParticle(
          backX,
          v.y + 0.45,
          backZ,
          -Math.sin(v.heading) * 7,
          0.4,
          -Math.cos(v.heading) * 7,
          0.42,
          0.22,
          0x38bdf8
        );
      }

      if (v.health < 55) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = v.health < 28 ? 0.06 : 0.13;
          const hoodX = v.x + Math.sin(v.heading) * 1.65;
          const hoodZ = v.z + Math.cos(v.heading) * 1.65;
          this.spawnParticle(
            hoodX + (Math.random() - 0.5) * 0.55,
            v.y + 0.95,
            hoodZ + (Math.random() - 0.5) * 0.55,
            v.vx * 0.25 + (Math.random() - 0.5) * 1.1,
            2.4 + Math.random() * 1.4,
            v.vz * 0.25 + (Math.random() - 0.5) * 1.1,
            v.health < 28 ? 0.65 : 0.48,
            0.75,
            v.health < 28 ? 0x1e293b : 0x94a3b8
          );
        }
      }
    }

    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.heading;
    v.rig.bodyGroup.rotation.x = v.bodyPitch;
    v.rig.bodyGroup.rotation.z = v.bodyRoll;
    const groundAtV = groundHeightAt(v.x, v.z, v.y);
    v.rig.contactShadow.position.y = Math.max(0.03, groundAtV - v.y + 0.03);

    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;
    this.pHeading = v.heading;

    const kmh = Math.round(Math.abs(v.speed) * 3.6);
    if (kmh > this.stats.topSpeedKmh) this.stats.topSpeedKmh = kmh;
    this.stats.distanceKm += Math.hypot(v.x - prevX, v.z - prevZ) / 1000;

    if (!this.mouseDragging && !this.pointerLocked && !this.mouseAimLocked && this.sinceLook > 1.1 && Math.abs(v.speed) > 3) {
      let yawDiff = v.heading - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.camYaw += yawDiff * (1 - Math.exp(-3.2 * dt));
    }
  }

  private updatePoliceDispatchWaves(dt: number) {
    const stars = this.wanted.stars;
    if (stars <= 0) {
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      return;
    }

    if (stars > this.lastAnnouncedStars) {
      this.lastAnnouncedStars = stars;
      this.sound.playPoliceRadioDispatch();
      if (stars === 1) {
        this.policeDispatchText = '10-31 CITATION · SC-PD PATROL UNITS RESPONDING';
      } else if (stars === 2) {
        this.policeDispatchText = '10-80 ACTIVE PURSUIT · INTERCEPTORS EN ROUTE';
      } else if (stars === 3) {
        this.policeDispatchText = 'CODE 3 TACTICAL · SWAT G-UNITS & ROADBLOCKS AUTHORIZED';
        this.showBanner('★★★ TACTICAL RESPONSE', 'Armored SWAT G-Units & Avenue Roadblocks Deployed', 'red', 3.0);
      } else if (stars === 4) {
        this.policeDispatchText = 'CODE RED · HEAVY SWAT CARBINE TEAMS DEPLOYED';
        this.showBanner('★★★★ SWAT STRIKE TEAMS', '150-HP Armored Carbine Operators Incoming', 'red', 3.0);
      } else if (stars >= 5) {
        this.policeDispatchText = 'CITYWIDE LOCKDOWN · SC-PD AIR ONE HELICOPTER INBOUND';
        this.showBanner('★★★★★ FULL LOCKDOWN', 'SC-PD Air One Searchlight Helicopter Deployed!', 'red', 3.4);
      }
    } else if (!this.wanted.spotted) {
      this.policeDispatchText = 'LOSING VISUAL · STAY OUT OF POLICE SEARCH CONES';
    }

    this.policeDispatchTimer -= dt;
    this.roadblockCooldown = Math.max(0, this.roadblockCooldown - dt);
    if (this.policeDispatchTimer > 0) return;
    this.policeDispatchTimer = 2.2;

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const focusH = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    const desiredCruisers = Math.min(4, 1 + stars);
    const desiredSwat = stars >= 4 ? 2 : stars >= 3 ? 1 : 0;

    let activeCruisers = 0;
    let activeSwat = 0;
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || !v.isPolice) continue;
      const dist = Math.hypot(v.x - focusX, v.z - focusZ);
      if (v.hasDriver && !v.destroyed && dist < 185) {
        if (v.isSwat) activeSwat++;
        else activeCruisers++;
      }
    }

    for (const v of this.vehicles) {
      if (v === this.activeVehicle || !v.isPolice) continue;
      const needThis = v.isSwat ? activeSwat < desiredSwat : activeCruisers < desiredCruisers;
      if (!needThis) continue;

      const dist = Math.hypot(v.x - focusX, v.z - focusZ);
      if (!v.hasDriver || v.destroyed || dist > 195) {
        const spot = this.findRoadSpot(focusX, focusZ, 80, 155, { ahead: focusH, minWidth: v.isSwat ? 7 : 0 });
        if (!spot) continue;
        v.x = spot.x;
        v.z = spot.z;
        v.route = null;
        v.track = null;
        v.detour = 0;
        v.blockedTime = 0;
        v.y = groundHeightAt(v.x, v.z);
        v.vx = 0;
        v.vz = 0;
        v.speed = 0;
        v.angularVel = 0;
        v.stunTimer = 0;
        v.rig.paintMat.color.setHex(VEHICLE_SPECS[v.brand].colors[0]);
        v.rig.paintMat.roughness = v.isSwat ? 0.36 : 0.11;
        v.rig.paintMat.clearcoat = v.isSwat ? 0.45 : 1.0;

        if (stars >= 3 && this.activeVehicle && Math.abs(this.activeVehicle.speed) > 15 && this.roadblockCooldown <= 0) {
          v.policeRole = 'roadblock';
          v.heading = focusH + Math.PI * 0.48;
          this.roadblockCooldown = 16;
        } else {
          v.policeRole = v.isSwat ? 'interceptor' : activeCruisers % 2 === 0 ? 'pursuer' : 'flanker';
          v.heading = spot.heading;
        }

        this.populatePoliceOccupants(v);
        if (v.isSwat) activeSwat++;
        else activeCruisers++;
      }
    }
  }

  private updatePoliceHelicopter(dt: number) {
    const heli = this.policeHeli;
    if (!heli) return;

    if (this.wanted.stars < 5 || this.gameState !== 'playing') {
      heli.rig.root.visible = false;
      return;
    }

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusY = this.activeVehicle ? this.activeVehicle.y : this.py;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    if (!heli.rig.root.visible) {
      heli.x = focusX - 95;
      heli.z = focusZ - 95;
      heli.y = focusY + 42;
      heli.rig.root.visible = true;
    }

    const orbitAngle = this.elapsed * 0.42;
    const desiredX = focusX + Math.cos(orbitAngle) * 24;
    const desiredZ = focusZ + Math.sin(orbitAngle) * 24;
    const desiredY = Math.max(focusY + 33, groundHeightAt(heli.x, heli.z) + 28);

    heli.x += (desiredX - heli.x) * (1 - Math.exp(-1.5 * dt));
    heli.z += (desiredZ - heli.z) * (1 - Math.exp(-1.5 * dt));
    heli.y += (desiredY - heli.y) * (1 - Math.exp(-2.0 * dt));
    heli.heading = Math.atan2(focusX - heli.x, focusZ - heli.z);

    if (heli.rig.mainRotor) heli.rig.mainRotor.rotation.y += 32 * dt;
    if (heli.rig.tailRotor) heli.rig.tailRotor.rotation.x += 40 * dt;

    const sirenFlash = Math.floor(this.elapsed * 10) % 2 === 0;
    if (heli.rig.sirenRedMat && heli.rig.sirenBlueMat) {
      heli.rig.sirenRedMat.emissiveIntensity = sirenFlash ? 3.2 : 0.2;
      heli.rig.sirenBlueMat.emissiveIntensity = !sirenFlash ? 3.2 : 0.2;
    }

    heli.rig.root.position.set(heli.x, heli.y, heli.z);
    heli.rig.root.rotation.y = heli.heading;
    heli.rig.bodyGroup.rotation.x = 0.12;
    heli.rig.contactShadow.visible = false;

    heli.crashCooldown -= dt;
    if (heli.crashCooldown <= 0 && Math.hypot(heli.x - focusX, heli.z - focusZ) < 46) {
      heli.crashCooldown = 2.8;
      this.sound.playGunshot(true);
      this.damagePlayer(this.activeVehicle ? 5 : 8);
    }
  }

  /** Signal seen by a driver about to enter the node at the end of the track. */
  private signalFor(t: Track, dx: number, dz: number): 'green' | 'amber' | 'red' {
    const n = this.roads.end(t.d), k = n - this.solarisRoads.firstNode;
    if (k < 0 || k >= this.solarisRoads.nodeCount) return this.roads.signal(n, dx, dz, this.elapsed);
    if (this.roads.nodes[n].out.length < 3) return 'green';
    const sig = this.world.getTrafficSignalState();
    return Math.abs(dz) >= Math.abs(dx) ? sig.nsPhase : sig.ewPhase;
  }

  /** Everyday driving: lanes, bends, lights, queues, and a way round whatever is parked in the road. */
  private driveTraffic(v: VehicleEntity, dt: number, blinkFlash: boolean) {
    const g = this.roads, minW = v.halfW > 1.02 ? 8.5 : 0, onFoot = !this.activeVehicle;
    v.track ??= trackAt(g, v.x, v.z, v.heading, Math.random, minW);
    const t = v.track;
    if (!t) { v.speed = 0; v.vx = v.vz = 0; v.blockedTime += dt; return; }
    const here = trackPoint(g, t, 0, _gp), off = Math.hypot(v.x - here.x, v.z - here.z);
    if (off > 18) { v.track = null; return; }
    const along = (v.x - here.x) * here.dx + (v.z - here.z) * here.dz, facing = Math.cos(Math.atan2(here.dx, here.dz) - v.heading);
    if (!advanceTrack(g, t, v.speed * dt * Math.max(0.15, facing) + Math.max(-1.5, Math.min(1.5, along)) * Math.min(1, 2.5 * dt), Math.random, minW)) { v.track = null; v.blockedTime = 99; return; }

    const limit = g.edges[t.d >> 1].speed, fx = Math.sin(v.heading), fz = Math.cos(v.heading), len = g.edges[t.d >> 1].len;
    const aim = trackPoint(g, t, 3.2 + v.speed * 0.42 + v.halfL * 0.6, _gp, v.detour > 0 ? -2.9 : 0);
    let diff = Math.atan2(aim.x - v.x, aim.z - v.z) - v.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const bend = trackPoint(g, t, 5 + v.speed * 0.95, _gp2), bendAngle = Math.atan2(fx * bend.dz - fz * bend.dx, fx * bend.dx + fz * bend.dz);
    let target = Math.min(cornerSpeed(limit, bendAngle), cornerSpeed(limit, diff), v.maxSpeed * 0.6);

    // traffic lights: stop at the line, not in the middle of the junction
    const g0 = trackPoint(g, { d: t.d, s: len, next: -1 }, 0, _gp2);
    const line = len - t.s - (this.roads.nodes[g.end(t.d)].out.length > 2 ? g.edges[t.d >> 1].width / 2 + 3 : 2) - v.halfL;
    let waitingForLight = false;
    if (line > -1.2 && line < 34 && !(this.wanted.stars >= 3 && Math.hypot(v.x - this.px, v.z - this.pz) < 45) && this.signalFor(t, g0.dx, g0.dz) !== 'green') {
      target = Math.min(target, Math.sqrt(8 * Math.max(0, line - 0.3))); waitingForLight = line < 4;
    }
    // whoever is ahead
    let blocker: VehicleEntity | null = null, personAhead = false;
    if (v.detour > 0) { v.detour -= dt; target = Math.min(target, 4.5); }
    for (const o of this.vehicles) {
      if (o === v || o.kind === 'helicopter') continue;
      const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 26 || Math.abs(dz) > 26 || Math.abs(o.y - v.y) > 3) continue;
      const ahead = dx * fx + dz * fz, side = dx * fz - dz * fx, rel = fx * Math.sin(o.heading) + fz * Math.cos(o.heading);
      const across = Math.abs(rel) * o.halfW + Math.sqrt(1 - Math.min(1, rel * rel)) * o.halfL, gap = ahead - v.halfL - (Math.abs(rel) * o.halfL + Math.sqrt(1 - Math.min(1, rel * rel)) * o.halfW);
      if (ahead < 0 || gap > 16 || Math.abs(side) > v.halfW + across + 0.12) continue;
      if (rel < -0.5 && Math.abs(side) > 1.2) continue;                      // oncoming, in its own lane
      if (v.detour > 0 && gap > 0.8) continue;
      const allowed = Math.max(0, rel > 0 ? o.vx * fx + o.vz * fz : 0) + Math.max(0, gap - 1.8) * 1.1;
      if (allowed < target) { target = allowed; blocker = o; }
    }
    const reach = 5 + v.speed * 0.75;
    const person = (x: number, z: number) => { const dx = x - v.x, dz = z - v.z, a = dx * fx + dz * fz - v.halfL; return a > -0.4 && a < reach && Math.abs(dx * fz - dz * fx) < v.halfW + 0.55; };
    if (onFoot && person(this.px, this.pz) && Math.abs(this.py - v.y) < 2) { target = 0; personAhead = true; }
    else for (const q of this.peds) if (q.koTimer <= 0 && person(q.x, q.z)) { target = Math.min(target, 1); personAhead = true; break; }

    if (target < 0.7 && v.speed < 0.9 && !waitingForLight) {
      const before = v.blockedTime; v.blockedTime += dt;
      if (before < 2.2 && v.blockedTime >= 2.2 && Math.hypot(v.x - this.px, v.z - this.pz) < 45 && this.gameState === 'playing') this.sound.playHorn(false);
      if (v.blockedTime > 4.5 && v.detour <= 0 && !personAhead && (!blocker?.isTraffic || v.blockedTime > 9)) { v.detour = 4; v.blockedTime = 3; }
    } else v.blockedTime = Math.max(0, v.blockedTime - dt * 2);

    const prev = v.speed, up = 2.4 * Math.min(1.3, 1600 / v.mass + 0.35), down = 9;
    v.speed += Math.max(-down * dt, Math.min(up * dt, target - v.speed));
    const radius = 3.6 * Math.pow(v.halfL / 2.2, 0.75), turn = Math.max(-1, Math.min(1, diff * 2.2)) * (v.speed / radius) * 0.9;
    v.heading += Math.sign(turn) * Math.min(Math.abs(turn), Math.abs(diff) * 5) * dt;
    v.steerAngle += (Math.max(-0.6, Math.min(0.6, -diff)) - v.steerAngle) * (1 - Math.exp(-9 * dt));
    v.vx = Math.sin(v.heading) * v.speed; v.vz = Math.cos(v.heading) * v.speed;
    v.x += v.vx * dt; v.z += v.vz * dt;
    const col = collideCar(this.layout.colliders, v);
    if (col.hit) { v.x = col.x; v.z = col.z; v.speed *= Math.exp(-2.5 * dt); if (v.speed < 1.2) v.blockedTime += dt * 1.6; }

    const nextTurn = t.next >= 0 && len - t.s < 26 ? turnAngle(g, t.d, t.next) : 0;
    v.aiTurnDir = nextTurn > 0.5 || v.detour > 0.01 && nextTurn > 0 ? -1 : nextTurn < -0.5 || v.detour > 0 ? 1 : 0;
    if (v.rig.blinkerLeftMat) v.rig.blinkerLeftMat.emissiveIntensity = v.aiTurnDir > 0 && blinkFlash ? 2.4 : 0.06;
    if (v.rig.blinkerRightMat) v.rig.blinkerRightMat.emissiveIntensity = v.aiTurnDir < 0 && blinkFlash ? 2.4 : 0.06;
    const pitch = Math.max(-0.06, Math.min(0.06, (-(v.speed - prev) / Math.max(dt, 0.001)) * 0.004)), k = 1 - Math.exp(-7 * dt);
    v.bodyPitch += (pitch - v.bodyPitch) * k; v.bodyRoll += (Math.max(-0.05, Math.min(0.05, turn * v.speed * 0.006)) - v.bodyRoll) * k;
    v.y = groundHeightAt(v.x, v.z); v.wheelSpin += (v.speed / v.wheelR) * dt;
    for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
    for (const q of v.rig.frontSteerPivots) q.rotation.y = -v.steerAngle;
    v.rig.brakeLightMat.emissiveIntensity = target < prev - 0.4 || v.speed < 0.3 ? 2.4 : 0.45;
  }

  private inView(x: number, z: number, y = 1): boolean {
    this.camera.getWorldDirection(_v1);
    const dx = x - this.camera.position.x, dz = z - this.camera.position.z, d = Math.hypot(dx, dz) || 1, l = Math.hypot(_v1.x, _v1.z) || 1;
    if ((dx * _v1.x + dz * _v1.z) / (d * l) < 0.45) return false;
    return clearFraction(this.camera.position.x, this.camera.position.y, this.camera.position.z, x, y + 0.6, z) >= 1;
  }

  /** A free stretch of road between minD and maxD metres from (x, z), out of the player's sight when it is close. */
  private findRoadSpot(x: number, z: number, minD: number, maxD: number, o: { minWidth?: number; ahead?: number; anyView?: boolean } = {}): { x: number; z: number; heading: number; track: Track } | null {
    const g = this.roads, ids = g.edgesNear(x, z, maxD); if (!ids.length) return null;
    for (let k = 0; k < 30; k++) {
      const id = ids[Math.floor(Math.random() * ids.length)], e = g.edges[id];
      if (e.len < 14 || e.width < (o.minWidth ?? 0)) continue;
      const d = id * 2 + (!e.oneway && Math.random() < 0.5 ? 1 : 0), s = 5 + Math.random() * (e.len - 10), p = g.sample(d, s, g.lane(d), _gp), dist = Math.hypot(p.x - x, p.z - z);
      if (dist < minD || dist > maxD) continue;
      if (o.ahead !== undefined && k < 18 && (p.x - x) * Math.sin(o.ahead) + (p.z - z) * Math.cos(o.ahead) < dist * 0.4) continue;
      if (this.vehicles.some((v) => Math.abs(v.x - p.x) < 13 && Math.abs(v.z - p.z) < 13)) continue;
      const spot = { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz), track: { d, s, next: pickNext(g, d, Math.random, o.minWidth ?? 0) } };
      if (!o.anyView && dist < 190 && this.inView(spot.x, spot.z, groundHeightAt(spot.x, spot.z))) continue;
      return spot;
    }
    return null;
  }

  /** Keeps the street life around the player: recycles far traffic and people, and swaps kerbside cars for real ones. */
  private managePopulation(dt: number, fresh = false) {
    const fx = this.activeVehicle ? this.activeVehicle.x : this.px, fz = this.activeVehicle ? this.activeVehicle.z : this.pz;
    if (this.parked) {
      const r = this.activeVehicle ? 26 + Math.min(24, Math.abs(this.activeVehicle.speed) * 0.7) : 19;
      for (let i = 0; i < (fresh ? 30 : 2); i++) { const c = this.parked.nearest(fx, fz, r); if (!c) break; this.takeParked(c); }
    }
    this.poolTimer -= dt;
    if (this.poolTimer > 0 && !fresh) return;
    this.poolTimer = 0.25;
    let moved = 0, traffic = 0;
    for (const v of [...this.vehicles]) {
      if (v === this.activeVehicle || this.vehicleEntry?.vehicle === v || this.closingDoorVehicle?.vehicle === v) continue;
      const dist = Math.hypot(v.x - fx, v.z - fz);
      if (v.pooled) {
        if (v.isTraffic) traffic++;
        if (v.isPolice && this.wanted.stars > 0) continue;
        const gone = v.destroyed || !v.hasDriver;
        if (!fresh && !(dist > 235 || (dist > 80 && (gone || v.blockedTime > 11) && !this.inView(v.x, v.z, v.y)))) continue;
        if (gone && v.isTraffic) { this.removeVehicle(v); traffic--; continue; }
        if (moved >= (fresh ? 99 : 4)) continue;
        const spot = this.findRoadSpot(fx, fz, fresh ? 16 : 60, 215, { minWidth: v.halfW > 1.02 ? 8.5 : 0, anyView: fresh });
        if (!spot) { v.track = null; continue; }
        moved++;
        if (v.isPolice) this.populatePoliceOccupants(v);
        Object.assign(v, { x: spot.x, z: spot.z, y: groundHeightAt(spot.x, spot.z), heading: spot.heading, track: spot.track, speed: 6, vx: 0, vz: 0, angularVel: 0, blockedTime: 0, detour: 0, stunTimer: 0, health: 100, bodyPitch: 0, bodyRoll: 0 });
      } else if (v.parkedCar) {
        const c = v.parkedCar;
        if (dist > 62 && v.health >= 100 && !v.hasDriver && Math.hypot(v.x - c.x, v.z - c.z) < 0.25) { this.parked?.setTaken(c, false); this.removeVehicle(v); }
        else if (dist > 260 && !this.inView(v.x, v.z, v.y)) this.removeVehicle(v);
      } else if (v.id.startsWith('traffic_') && dist > 260) this.removeVehicle(v);
    }
    const want = this.quality.traffic;
    if (traffic < want && !fresh) {
      const brands: VehicleBrand[] = ['petit_taxi', 'hatch', 'sedan', 'grand_taxi', 'scooter', 'van', 'g63', 'pickup', 'triporteur', 'minibus', 'petit_taxi', 'hatch'];
      const v = this.addVehicle({ id: `traffic_${Date.now()}`, brand: brands[Math.floor(Math.random() * brands.length)], x: fx, z: fz + 5000, heading: 0, traffic: true, pooled: true });
      this.seatDriver(v); this.vehicles.push(v);
    }
    let placed = 0;
    for (const p of [...this.peds]) {
      const dist = Math.hypot(p.x - fx, p.z - fz);
      if (p.id.includes('_exit_')) { if (dist > 140) { p.rig.dispose(); p.rig.root.removeFromParent(); p.laserLine?.removeFromParent(); this.peds.splice(this.peds.indexOf(p), 1); } continue; }
      if (p.isPolice && this.wanted.stars > 0 && dist < 260) continue;
      if ((fresh || dist > 125 || p.stuckTime > 9) && placed < (fresh ? 99 : 5)) { this.placePed(p, fx, fz, fresh ? 7 : 42, fresh ? 90 : 118, fresh); placed++; }
    }
  }

  private takeParked(c: ParkedCar): VehicleEntity {
    this.parked!.setTaken(c, true);
    const v = this.addVehicle({ id: `parked_${Math.round(c.x * 10)}_${Math.round(c.z * 10)}`, brand: c.brand, color: c.color, x: c.x, z: c.z, heading: c.yaw });
    v.parkedCar = c; this.vehicles.push(v);
    return v;
  }

  // ------------------------------------------------------------------ people
  private talkSpot: { x: number; z: number; heading: number; group: number } | null = null;
  private talkGroups = 0;

  /** Puts somebody on a pavement near the player with something to do: walking, on the phone, chatting, sitting on a bench, leaning on a wall. */
  private placePed(p: PedEntity, fx: number, fz: number, minD: number, maxD: number, anyView: boolean) {
    const g = this.roads, ids = g.edgesNear(fx, fz, maxD);
    Object.assign(p, { fleeing: false, stayTimer: 0, cowerTimer: 0, handsUpTimer: 0, stuckTime: 0, koTimer: 0, knockdownProgress: 0, hp: p.maxHp, baseActivity: 'none', track: null });
    const put = (x: number, z: number, heading: number) => { p.x = x; p.z = z; p.y = groundHeightAt(x, z); p.heading = heading; };
    if (this.talkSpot && !p.isPolice) {
      const t = this.talkSpot; this.talkSpot = null;
      if (Math.hypot(t.x - fx, t.z - fz) < maxD) { put(t.x, t.z, t.heading); p.baseActivity = 'talk'; p.stayTimer = 60; p.rig.group = t.group; p.rig.turn = 1; return; }
    }
    const idle = !p.isPolice && Math.random() < 0.4, act = Math.random();
    if (idle && act < 0.22 && this.city) {
      const free = this.city.benches.filter((b) => { const d = Math.hypot(b[0] - fx, b[2] - fz); return d > minD && d < maxD && (anyView || !this.inView(b[0], b[2], b[1])) && !this.peds.some((q) => q !== p && Math.hypot(q.x - b[0], q.z - b[2]) < 1.2); });
      if (free.length) { const b = free[Math.floor(Math.random() * free.length)]; put(b[0] + Math.sin(b[3]) * 0.1, b[2] + Math.cos(b[3]) * 0.1, b[3]); p.y = b[1]; p.baseActivity = 'sit'; p.stayTimer = 90; return; }
    }
    for (let k = 0; k < 24 && ids.length; k++) {
      const id = ids[Math.floor(Math.random() * ids.length)], e = g.edges[id]; if (e.len < 9) continue;
      const d = id * 2 + (Math.random() < 0.5 ? 1 : 0), s = 3 + Math.random() * (e.len - 6), side = this.pedSide(id), q = g.sample(d, s, side, _gp), dist = Math.hypot(q.x - fx, q.z - fz);
      if (dist < minD || dist > maxD || (oujda && q.z > 600 && (oujda.solids.heightAt(q.x, q.z) > 0 || oujda.surfaceAt(q.x, q.z) === 'water'))) continue;
      if (!anyView && dist < 95 && this.inView(q.x, q.z, groundHeightAt(q.x, q.z))) continue;
      if (idle && oujda && e.speed > 6 && q.z > 600 && oujda.surfaceAt(q.x, q.z) === 'road') continue;      // nobody chats in the middle of a crossing
      const along = Math.atan2(q.dx, q.dz), toRoad = Math.atan2(q.dz, -q.dx);
      put(q.x, q.z, along); p.side = side; p.track = { d, s, next: -1 };
      if (!idle) { p.baseActivity = act < 0.12 ? 'phone' : act < 0.22 ? 'call' : act < 0.36 && !p.isPolice ? 'carry' : 'none'; return; }
      p.stayTimer = 30 + Math.random() * 60;
      if (act < 0.5 && oujda && q.z > 600) {                               // back against a wall
        const wx = -Math.sin(toRoad), wz = -Math.cos(toRoad);
        for (let m = 0.5; m < 6; m += 0.05) if (oujda.solids.heightAt(p.x + wx * m, p.z + wz * m) > 2.2) { put(p.x + wx * (m - 0.5), p.z + wz * (m - 0.5), toRoad); p.baseActivity = 'lean'; return; }
      }
      if (act < 0.8) { p.heading = along + Math.PI / 2; p.baseActivity = 'talk'; this.talkSpot = { x: p.x + Math.sin(p.heading) * 1.05, z: p.z + Math.cos(p.heading) * 1.05, heading: p.heading + Math.PI, group: ++this.talkGroups }; p.rig.group = this.talkGroups; p.rig.turn = 0; return; }
      p.heading = toRoad; p.baseActivity = act < 0.88 ? 'phone' : act < 0.95 ? 'call' : 'dance'; return;
    }
  }
  /** Distance of the walking line from the middle of the road. */
  private pedSide(edge: number) {
    const e = this.roads.edges[edge];
    if (edge >= this.solarisRoads.firstEdge) return e.width / 2 + 2 + Math.random() * 0.7;
    if (e.name === 'Route de Saïdia' && e.width === 14) return 7.9;
    return e.speed <= 6 ? (Math.random() - 0.3) * (e.width / 2 - 0.8) : e.width / 2 + 1.55 + Math.random() * 0.6;
  }

  /** Bystander reaction to gunfire, explosions or a car coming at them. */
  private scare(p: PedEntity) {
    if (p.isPolice || p.fleeing || p.cowerTimer > 0 || p.koTimer > 0) return;
    p.stayTimer = 0; p.baseActivity = 'none'; p.handsUpTimer = 0; p.track = null;
    if (Math.random() < 0.3) p.cowerTimer = 5 + Math.random() * 5; else p.fleeing = true;
  }

  private readonly _room = { turn: 0, pace: 1, px: 0, pz: 0 };
  /** People step aside for each other (to the right when it is head-on), slow down behind slower ones and never walk through anybody. */
  private makeWay(p: PedEntity, want: number, speed: number) {
    const r = this._room, fx = Math.sin(want), fz = Math.cos(want), reach = 1.3 + speed * 0.9; r.turn = 0; r.pace = 1; r.px = 0; r.pz = 0;
    const meet = (x: number, z: number, y: number, heading: number, moving: boolean) => {
      const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) > reach || Math.abs(dz) > reach || Math.abs(y - p.y) > 1.5) return;
      const d = Math.hypot(dx, dz) || 0.01, ahead = dx * fx + dz * fz, left = dx * fz - dz * fx;      // left > 0: the other one stands on the left
      if (d < 0.62) { r.px -= (dx / d) * (0.62 - d); r.pz -= (dz / d) * (0.62 - d); }
      if (ahead < 0.15 || d > reach || Math.abs(left) > 0.75) return;
      const near = 1 - d / reach, same = moving && Math.cos(heading - want) > 0.5;
      r.turn += (left < -0.12 ? 1 : -1) * near * (0.75 - Math.abs(left)) * 1.5;
      if (same && d < 1.3) r.pace = Math.min(r.pace, 0.72);
    };
    for (const q of this.peds) if (q !== p && q.koTimer <= 0) meet(q.x, q.z, q.y, q.heading, q.stayTimer <= 0);
    if (!this.activeVehicle) meet(this.px, this.pz, this.py, this.pHeading, Math.hypot(this.pvx, this.pvz) > 0.5);
    r.turn = Math.max(-0.9, Math.min(0.9, r.turn));
    return r;
  }

  private stepBystander(p: PedEntity, dt: number, distPlayer: number, focusX: number, focusZ: number) {
    const g = this.roads;
    let speed = 0, activity: Activity = 'none', want = p.heading;
    // jump out of the way of a fast car
    const car = this.activeVehicle;
    if (car && car.kind !== 'helicopter' && Math.abs(car.speed) > 7 && distPlayer < 17 && !p.fleeing) {
      const sg = Math.sign(car.speed), fx = Math.sin(car.heading) * sg, fz = Math.cos(car.heading) * sg, dx = p.x - car.x, dz = p.z - car.z, side = dx * fz - dz * fx;
      if (dx * fx + dz * fz > 0 && Math.abs(side) < 2.3) { p.fleeing = true; p.stayTimer = 0; p.heading = Math.atan2(fz * (side >= 0 ? 1 : -1), -fx * (side >= 0 ? 1 : -1)); p.track = null; }
    }
    if (p.cowerTimer > 0) { p.cowerTimer -= dt; activity = 'cower'; if (p.cowerTimer <= 0 && distPlayer < 25) p.fleeing = true; }
    else if (p.handsUpTimer > 0) { p.handsUpTimer -= dt; activity = 'handsup'; want = Math.atan2(focusX - p.x, focusZ - p.z); if (p.handsUpTimer <= 0) p.fleeing = true; }
    else if (p.fleeing) {
      speed = 5.4 + p.speed * 0.6; p.track = null;
      if (p.stuckTime <= 0) want = lerpAngle(p.heading, Math.atan2(p.x - focusX, p.z - focusZ), Math.min(1, 2.5 * dt)); else p.stuckTime = Math.max(0, p.stuckTime - dt);
      if (distPlayer > 62) p.fleeing = false;
    } else if (p.stayTimer > 0) {
      p.stayTimer -= dt; activity = p.baseActivity;
      if (p.stayTimer <= 0) p.baseActivity = 'none';
    } else {
      activity = p.baseActivity === 'talk' || p.baseActivity === 'sit' || p.baseActivity === 'lean' || p.baseActivity === 'dance' ? 'none' : p.baseActivity;
      if (!p.track) { p.track = trackAt(g, p.x, p.z, p.heading, Math.random); if (p.track) { const e = g.edges[p.track.d >> 1], q = g.sample(p.track.d, p.track.s, 0, _gp); p.side = this.pedSide(p.track.d >> 1); if (Math.random() < 0.5 && !e.oneway && (p.x - q.x) * -q.dz + (p.z - q.z) * q.dx < 0) { p.track.d ^= 1; p.track.s = e.len - p.track.s; } } }
      const t = p.track;
      if (t) {
        const e = g.edges[t.d >> 1], q = g.sample(t.d, t.s, p.side, _gp), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        speed = p.speed; want = Math.atan2(dx, dz);
        if (d < 2.4) t.s += p.speed * 1.35 * dt;
        p.stuckTime = d > 3.4 ? p.stuckTime + dt * 0.4 : Math.max(0, p.stuckTime - dt);
        if (d > 22) p.track = null;
        else {
          const outs = g.nodes[g.end(t.d)].out;
          if (t.next < 0) { const o = outs.filter((n) => n >> 1 !== t.d >> 1); t.next = o.length ? o[Math.floor(Math.random() * o.length)] : t.d ^ 1; }
          const ne = g.edges[t.next >> 1], cut = Math.min(e.len * 0.45, ne.width / 2 + 1.6);
          if (t.s > e.len - cut) { const side = this.pedSide(t.next >> 1); p.track = { d: t.next, s: Math.min(ne.len * 0.45, e.width / 2 + 1.6), next: -1 }; p.side = side; }
        }
      }
    }
    if (activity !== 'none' && speed === 0 && activity !== 'handsup') want = p.heading;
    const room = speed > 0 && distPlayer < 60 ? this.makeWay(p, want, speed) : null;
    if (room) { want += room.turn; speed *= room.pace; }
    p.heading = speed > 3 ? want : lerpAngle(p.heading, want, 1 - Math.exp(-6 * dt));
    if (speed > 0) {
      const bx = p.x, bz = p.z;
      p.x += Math.sin(p.heading) * speed * dt; p.z += Math.cos(p.heading) * speed * dt;
      if (room) { const k = Math.min(1, 5 * dt); p.x += room.px * k; p.z += room.pz * k; }
      const c = this.hitWorld(p.x, p.z, 0.36, 0, 0, p.y);
      if (c.hit) {
        p.x = c.x; p.z = c.z;
        if (p.fleeing) {                                                    // run along the wall
          const tx = -c.normalZ, tz = c.normalX, s = tx * Math.sin(p.heading) + tz * Math.cos(p.heading) >= 0 ? 1 : -1;
          p.heading = Math.atan2(tx * s + c.normalX * 0.25, tz * s + c.normalZ * 0.25); p.stuckTime = 0.8;
        }
      }
      p.y = groundHeightAt(p.x, p.z);
      if (p.y < -0.6) { p.x = bx; p.z = bz; p.y = groundHeightAt(bx, bz); p.heading += Math.PI; p.track = null; }
      speed = Math.min(speed, Math.hypot(p.x - bx, p.z - bz) / Math.max(dt, 1e-4) + 0.2);
    }
    p.rig.activity = activity;
    this.posePed(p, p.fleeing ? 'sprint' : speed > 0.2 ? 'walk' : 'idle', speed, dt, distPlayer);
  }

  private posePed(p: PedEntity, locomotion: LocomotionState, speed: number, dt: number, dist: number) {
    p.rig.root.visible = dist < 135;
    const d = p.heading - p.rig.root.rotation.y, turn = Math.max(-3, Math.min(3, Math.atan2(Math.sin(d), Math.cos(d)) / Math.max(dt, 0.004)));
    p.rig.root.position.set(p.x, p.y, p.z); p.rig.root.rotation.y = p.heading;
    if (dist > 135) return;
    const every = dist > 80 ? 4 : dist > 42 ? 2 : 1;                         // far people animate at a lower rate
    p.stridePhase += dt;
    this.pedFrame = (this.pedFrame + 1) % 4096;
    if (every > 1 && this.pedFrame % every !== 0) return;
    p.rig.setMotionContext({ locomotion, horizSpeed: speed, forwardNorm: 1, strafeNorm: 0, turnRate: turn, accelLean: 0, aiming: false, crouching: false, recoil: 0, verticalVelocity: 0, rollProgress: 0, slideProgress: 0, vaultProgress: 0, knockdownProgress: 0 });
    // somebody passing close by is worth a glance
    _look.headYaw = 0;
    if (dist < 5.5 && !p.fleeing && p.rig.activity !== 'talk' && p.rig.activity !== 'phone') {
      const a = Math.atan2(this.px - p.x, this.pz - p.z) - p.heading, yaw = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(yaw) < 1.5) _look.headYaw = Math.max(-0.85, Math.min(0.85, yaw));
    }
    p.rig.applyPose(_look, Math.min(0.12, p.stridePhase)); p.stridePhase = 0;
  }
  private pedFrame = 0;

  // ------------------------------------------------------------------ police routing
  /** Next point on the road towards the suspect when buildings are in the way; null = go straight for them. */
  private chaseWaypoint(v: VehicleEntity, fx: number, fz: number, dist: number, dt: number): { x: number; z: number; speed: number } | null {
    v.routeTimer -= dt;
    if (!oujda || Math.max(v.z, fz) < 300 || v.policeRole === 'roadblock' || dist < 14) { v.route = null; return null; }
    if (dist < 75 && clearFraction(v.x, v.y + 1, v.z, fx, v.y + 1, fz) >= 1) { v.route = null; return null; }
    if (!v.route || v.routeTimer <= 0) { v.routeTimer = 1.3 + Math.random() * 0.6; v.route = this.roads.route(v.x, v.z, fx, fz); }
    const p = v.route?.pts; if (!p || p.length < 4) return null;
    let best = Infinity, seg = 0, k = 0;
    for (let i = 0; i < Math.min(p.length / 2 - 1, 24); i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2] - ax, bz = p[i * 2 + 3] - az, u = Math.max(0, Math.min(1, ((v.x - ax) * bx + (v.z - az) * bz) / (bx * bx + bz * bz || 1))), d = Math.hypot(v.x - ax - bx * u, v.z - az - bz * u);
      if (d < best - 0.3) { best = d; seg = i; k = u; }
    }
    const walk = (left: number) => {
      let i = seg, u = k;
      for (; i < p.length / 2 - 1; i++, u = 0) { const l = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]), r = l * (1 - u); if (left <= r) { const w = u + left / (l || 1); return { x: p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * w, z: p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * w }; } left -= r; }
      return { x: p[p.length - 2], z: p[p.length - 1] };
    };
    const a = walk(6 + v.speed * 0.4), b = walk(14 + v.speed * 1.25), h = Math.atan2(b.x - a.x, b.z - a.z) - v.heading, bend = Math.abs(Math.atan2(Math.sin(h), Math.cos(h)));
    return { ...a, speed: bend < 0.22 ? 27 : bend < 0.5 ? 17 : bend < 0.9 ? 11 : 7.5 };
  }

  private updateTrafficAndPeds(dt: number) {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    const sirenFlash = Math.floor(this.elapsed * 9) % 2 === 0;
    const blinkFlash = Math.floor(this.elapsed * 3.6) % 2 === 0;
    const focusVx = this.activeVehicle ? this.activeVehicle.vx : this.pvx;
    const focusVz = this.activeVehicle ? this.activeVehicle.vz : this.pvz;
    const focusHeading = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    for (const v of this.vehicles) {
      if (v.crashCooldown > 0) v.crashCooldown = Math.max(0, v.crashCooldown - dt);
      if (v.stunTimer > 0) v.stunTimer = Math.max(0, v.stunTimer - dt);

      if (v === this.activeVehicle) {
        this.playerRig.setSeatedPose(v.steerAngle);
        if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat) {
          const on = this.playerSirenActive || this.wanted.stars > 0;
          v.rig.sirenRedMat.emissiveIntensity = on && sirenFlash ? 3.0 : 0.25;
          v.rig.sirenBlueMat.emissiveIntensity = on && !sirenFlash ? 3.0 : 0.25;
        }
        continue;
      }

      if (this.vehicleEntry && this.vehicleEntry.vehicle === v) {
        continue;
      }

      const far = Math.hypot(v.x - focusX, v.z - focusZ);
      v.rig.root.visible = far < 330 || this.gameState === 'title';
      if (v.driverRig) v.driverRig.root.visible = far < 60;
      if (v.passengerRig) v.passengerRig.root.visible = far < 60;

      if (v.kind === 'helicopter') {
        if (v.rig.mainRotor && v.rotorRpm > 0.01) {
          v.rotorRpm = Math.max(0, v.rotorRpm - dt * 0.25);
          v.rig.mainRotor.rotation.y += v.rotorRpm * 16 * dt;
        }
        continue;
      }

      if (v.destroyed) {
        if (!v.grounded) {
          v.vy -= 21 * dt;
          v.y += v.vy * dt;
          const gy = groundHeightAt(v.x, v.z);
          if (v.y <= gy) {
            v.y = gy;
            v.vy = 0;
            v.grounded = true;
          }
        }
        v.vx *= Math.exp(-3 * dt);
        v.vz *= Math.exp(-3 * dt);
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.11;
          this.spawnParticle(v.x, v.y + 1.0, v.z, (Math.random() - 0.5) * 0.9, 2.5, (Math.random() - 0.5) * 0.9, 0.7, 1.7, 0x2a2c30);
        }
        continue;
      }

      if (v.health < 55) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = v.health < 28 ? 0.08 : 0.16;
          const hoodX = v.x + Math.sin(v.heading) * 1.65;
          const hoodZ = v.z + Math.cos(v.heading) * 1.65;
          this.spawnParticle(
            hoodX + (Math.random() - 0.5) * 0.5,
            v.y + 0.95,
            hoodZ + (Math.random() - 0.5) * 0.5,
            v.vx * 0.2 + (Math.random() - 0.5) * 0.9,
            2.2 + Math.random() * 1.2,
            v.vz * 0.2 + (Math.random() - 0.5) * 0.9,
            v.health < 28 ? 0.6 : 0.44,
            0.7,
            v.health < 28 ? 0x1e293b : 0x94a3b8
          );
        }
      }

      const activePursuit = v.isPolice && v.hasDriver && this.wanted.stars > 0 && this.gameState === 'playing';
      if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat) {
        v.rig.sirenRedMat.emissiveIntensity = activePursuit && sirenFlash ? 3.2 : 0.25;
        v.rig.sirenBlueMat.emissiveIntensity = activePursuit && !sirenFlash ? 3.2 : 0.25;
      }
      if (v.driverRig && far < 60) v.driverRig.setSeatedPose(v.steerAngle);
      if (v.passengerRig && far < 40) v.passengerRig.setSeatedPose(v.steerAngle, false);

      const speedSq = v.vx * v.vx + v.vz * v.vz;
      if (v.stunTimer > 0 || (!v.isTraffic && !v.isPolice && (speedSq > 0.015 || Math.abs(v.angularVel) > 0.015))) {
        const kin = stepVehicleRigidDrive({
          vx: v.vx,
          vz: v.vz,
          heading: v.heading,
          angularVel: v.angularVel,
          steerAngle: v.steerAngle * 0.8,
          throttle: 0,
          steerInput: 0,
          handbrake: v.stunTimer > 0.15,
          nitro: false,
          maxSpeed: v.maxSpeed,
          accel: v.accel,
          handling: v.handling,
          dt,
        });
        v.vx = kin.vx;
        v.vz = kin.vz;
        v.speed = kin.speed;
        v.heading = kin.heading;
        v.angularVel = kin.angularVel;
        v.steerAngle = kin.steerAngle;

        v.x = limitX(v.x + v.vx * dt, v.z);
        v.z = limitZ(v.z + v.vz * dt);

        const col = collideCar(this.layout.colliders, v);
        if (col.hit) {
          v.x = col.x;
          v.z = col.z;
          const vn = v.vx * col.normalX + v.vz * col.normalZ;
          if (vn < 0) {
            v.vx -= 1.28 * vn * col.normalX;
            v.vz -= 1.28 * vn * col.normalZ;
            v.vx *= 0.8;
            v.vz *= 0.8;
            v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          }
        }

        v.y = groundHeightAt(v.x, v.z);
        v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * (1 - Math.exp(-8 * dt));
        v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * (1 - Math.exp(-8 * dt));
        v.wheelSpin += (v.speed / v.wheelR) * dt;
        for (const pivot of v.rig.frontSteerPivots) pivot.rotation.y = -v.steerAngle;
        for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
        v.rig.brakeLightMat.emissiveIntensity = v.stunTimer > 0 ? 2.4 : 0.45;
        continue;
      }

      if (activePursuit) {
        const distToSuspect = Math.hypot(focusX - v.x, focusZ - v.z);
        if (v.policeRole === 'roadblock' && distToSuspect < 19) {
          v.policeRole = 'interceptor';
        }

        const cmd = computePolicePursuitSteering({
          px: v.x,
          pz: v.z,
          pHeading: v.heading,
          targetX: focusX,
          targetZ: focusZ,
          targetVx: focusVx,
          targetVz: focusVz,
          targetHeading: focusHeading,
          role: v.policeRole,
          wantedStars: this.wanted.stars,
          maxSpeed: v.maxSpeed,
          inVehicle: Boolean(this.activeVehicle),
        });

        let desiredHeading = cmd.desiredHeading;
        let targetSpd = cmd.targetSpeed;
        let braking = cmd.braking;
        v.track = null;
        const way = this.chaseWaypoint(v, focusX, focusZ, distToSuspect, dt);
        if (way) {
          desiredHeading = Math.atan2(way.x - v.x, way.z - v.z);
          targetSpd = way.speed;
          braking = v.speed > targetSpd + 5;
        }

        const fwdX = Math.sin(v.heading);
        const fwdZ = Math.cos(v.heading);
        const rightX = Math.cos(v.heading);
        const rightZ = -Math.sin(v.heading);
        for (const other of this.vehicles) {
          if (other === v || other === this.activeVehicle || other.kind === 'helicopter') continue;
          const odx = other.x - v.x;
          const odz = other.z - v.z;
          const ahead = odx * fwdX + odz * fwdZ;
          const side = odx * rightX + odz * rightZ;
          if (ahead > 0 && ahead < 11.5 && Math.abs(side) < 3.1) {
            targetSpd = Math.min(targetSpd, Math.max(0, (ahead - 5.2) * 2.2));
            braking = braking || ahead < 8.5;
            desiredHeading += side >= 0 ? -0.45 : 0.45;
          }
        }

        let diff = desiredHeading - v.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const steerInput = v.policeRole === 'roadblock' ? 0 : Math.max(-1, Math.min(1, -diff * 1.65));

        let throttle = 0;
        let policeHandbrake = false;
        if (braking && targetSpd <= 1.5 && v.speed <= 1.8) {
          throttle = 0;
          policeHandbrake = true;
        } else if (braking || v.speed > targetSpd + 1.8) {
          throttle = v.speed > 1.6 ? -1 : 0;
          policeHandbrake = braking;
        } else if (v.speed < targetSpd - 0.8) {
          throttle = Math.min(1, (targetSpd - v.speed) / 10);
        }

        // wedged against something: back out, then try again
        v.blockedTime = Math.abs(v.speed) < 1.2 && distToSuspect > 13 && v.policeRole !== 'roadblock' ? v.blockedTime + dt : Math.max(0, v.blockedTime - dt * 3);
        if (v.blockedTime > 1.8) { v.blockedTime = 0; v.detour = 1.3; }
        const backing = v.detour > 0;
        if (backing) { v.detour -= dt; throttle = -1; policeHandbrake = false; }

        const kin = stepVehicleRigidDrive({
          vx: v.vx,
          vz: v.vz,
          heading: v.heading,
          angularVel: v.angularVel,
          steerAngle: v.steerAngle,
          throttle,
          steerInput: backing ? -steerInput : steerInput,
          handbrake: policeHandbrake,
          nitro: false,
          maxSpeed: Math.max(12, targetSpd),
          accel: v.accel * 0.94,
          handling: v.handling * 1.05,
          dt,
        });

        v.vx = kin.vx;
        v.vz = kin.vz;
        v.speed = kin.speed;
        v.heading = kin.heading;
        v.angularVel = kin.angularVel;
        v.steerAngle = kin.steerAngle;

        v.x = limitX(v.x + v.vx * dt, v.z);
        v.z = limitZ(v.z + v.vz * dt);

        const col = collideCar(this.layout.colliders, v);
        if (col.hit) {
          v.x = col.x;
          v.z = col.z;
          const vn = v.vx * col.normalX + v.vz * col.normalZ;
          if (vn < 0) {
            v.vx -= 1.25 * vn * col.normalX;
            v.vz -= 1.25 * vn * col.normalZ;
            v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          }
        }

        v.y = groundHeightAt(v.x, v.z);
        v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * (1 - Math.exp(-8 * dt));
        v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * (1 - Math.exp(-8 * dt));
        v.wheelSpin += (v.speed / v.wheelR) * dt;
        for (const pivot of v.rig.frontSteerPivots) pivot.rotation.y = -v.steerAngle;
        for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
        v.rig.brakeLightMat.emissiveIntensity = braking || throttle < -0.15 ? 2.8 : 0.45;

        const suspectSpd = Math.hypot(focusVx, focusVz);
        if (
          shouldPoliceExitVehicle({
            wantedStars: this.wanted.stars,
            occupantsInCar: v.occupantsInCar,
            distToTarget: distToSuspect,
            cruiserSpeed: v.speed,
            targetSpeed: suspectSpd,
            targetInVehicle: Boolean(this.activeVehicle),
            cruiserHealth: v.health,
            cruiserStunTimer: v.stunTimer,
          })
        ) {
          this.deployPoliceOfficersFromCruiser(v);
        }
        continue;
      }

      const isAmbientTraffic = v.isTraffic || (v.isPolice && v.hasDriver && this.wanted.stars === 0);
      if (!isAmbientTraffic) {
        v.bodyPitch *= Math.exp(-8 * dt);
        v.bodyRoll *= Math.exp(-8 * dt);
        v.rig.brakeLightMat.emissiveIntensity = 0.45;
        continue;
      }

      if (far < 420) this.driveTraffic(v, dt, blinkFlash);
    }

    for (const ped of this.peds) {
      if (ped.koTimer > 0) {
        ped.koTimer -= dt;
        ped.knockdownProgress = Math.min(1, ped.knockdownProgress + dt * 3.8);
        if (ped.laserLine) ped.laserLine.visible = false;

        const koPose = computeHumanoidPose({
          locomotion: 'knockdown',
          stridePhase: 0,
          speedNorm: 0,
          turnRate: 0,
          breathTime: this.elapsed,
          aiming: false,
          recoil: 0,
          meleeProgress: 0,
          rollProgress: 0,
          knockdownProgress: ped.knockdownProgress,
          landCompression: 0,
          verticalVelocity: 0,
        });
        ped.rig.setMotionContext({
          locomotion: 'knockdown',
          horizSpeed: 0,
          forwardNorm: 0,
          strafeNorm: 0,
          turnRate: 0,
          accelLean: 0,
          aiming: false,
          crouching: false,
          recoil: 0,
          verticalVelocity: 0,
          rollProgress: 0,
          slideProgress: 0,
          vaultProgress: 0,
          knockdownProgress: ped.knockdownProgress,
        });
        ped.rig.activity = 'none';
        ped.rig.applyPose(koPose, dt);
        ped.rig.root.position.set(ped.x, ped.y, ped.z);

        if (ped.koTimer <= 0) {
          ped.hp = ped.maxHp;
          ped.knockdownProgress = 0;
          ped.fleeing = !ped.isPolice;
          ped.track = null;
        }
        continue;
      }

      ped.rig.updateMuzzleFlash(dt);
      const distPlayer = Math.hypot(ped.x - focusX, ped.z - focusZ);

      if (ped.isPolice && this.wanted.stars >= 1 && this.gameState === 'playing') {
        const aimAngle = Math.atan2(focusX - ped.x, focusZ - ped.z);
        ped.heading = aimAngle;
        ped.rig.root.visible = true;
        ped.rig.activity = 'none';
        ped.track = null;
        let moveSpd = 0;
        let strafeVal = 0;

        const arrestOnly = this.wanted.stars === 1 && !this.activeVehicle && this.pWeapon === 'unarmed';
        const engageRange = arrestOnly ? 3.5 : ped.isSwat ? 36 : 30;

        if (distPlayer > engageRange) {
          moveSpd = ped.isSwat ? 5.6 : 5.3;
          ped.x += Math.sin(aimAngle) * moveSpd * dt;
          ped.z += Math.cos(aimAngle) * moveSpd * dt;
          ped.telegraphTimer = 0;
          if (ped.laserLine) ped.laserLine.visible = false;
        } else if (!arrestOnly) {
          if (ped.isSwat && distPlayer > 10) {
            moveSpd = 2.1;
            strafeVal = ped.strafeSign * 0.7;
            if (Math.floor(this.elapsed * 0.7) % 2 === 0) ped.strafeSign = 1;
            else ped.strafeSign = -1;
            ped.x += -Math.cos(aimAngle) * ped.strafeSign * moveSpd * dt;
            ped.z += Math.sin(aimAngle) * ped.strafeSign * moveSpd * dt;
          }

          ped.fireCooldown -= dt;
          if (ped.fireCooldown <= 0.46 && ped.fireCooldown > 0 && ped.laserLine) {
            ped.laserLine.visible = true;
            const arr = ped.laserLine.geometry.attributes.position as THREE.BufferAttribute;
            arr.setXYZ(0, ped.x, ped.y + 1.4, ped.z);
            arr.setXYZ(1, focusX, this.py + 1.15, focusZ);
            arr.needsUpdate = true;
          } else if (ped.fireCooldown <= 0) {
            if (ped.laserLine) ped.laserLine.visible = false;
            ped.fireCooldown = ped.isSwat
              ? Math.max(0.75, 1.45 - this.wanted.stars * 0.14)
              : Math.max(1.05, 2.05 - this.wanted.stars * 0.18);
            ped.rig.triggerMuzzleFlash();
            this.sound.playGunshot(ped.isSwat);
            if (distPlayer < 38 && clearFraction(ped.x, ped.y + 1.4, ped.z, focusX, this.py + 1.2, focusZ) >= 1) {
              this.damagePlayer(this.activeVehicle ? (ped.isSwat ? 6 : 4) : ped.isSwat ? 11 : 8);
            }
          }
        }

        const col = this.hitWorld(ped.x, ped.z, 0.42, 0, 0, ped.y);
        ped.x = col.x;
        ped.z = col.z;
        ped.y = groundHeightAt(ped.x, ped.z);
        ped.stridePhase += (Math.max(0.5, moveSpd) / 1.6) * Math.PI * 2 * dt;
        const copLoco: LocomotionState = moveSpd > 3 ? 'jog' : moveSpd > 0.4 ? 'walk' : 'idle';
        const copAiming = !arrestOnly && (moveSpd < 3.2 || ped.isSwat);
        const pose = computeHumanoidPose({
          locomotion: copLoco,
          stridePhase: ped.stridePhase,
          speedNorm: moveSpd / 8,
          strafeNorm: strafeVal,
          turnRate: 0,
          breathTime: this.elapsed,
          aiming: copAiming,
          twoHandedWeapon: ped.isSwat,
          recoil: 0,
          meleeProgress: 0,
          rollProgress: 0,
          landCompression: 0,
          verticalVelocity: 0,
        });
        ped.rig.setMotionContext({
          locomotion: copLoco,
          horizSpeed: moveSpd,
          forwardNorm: moveSpd > 0.1 ? 1 : 0,
          strafeNorm: strafeVal,
          turnRate: 0,
          accelLean: 0,
          aiming: copAiming,
          crouching: false,
          recoil: 0,
          verticalVelocity: 0,
          rollProgress: 0,
          slideProgress: 0,
          vaultProgress: 0,
          knockdownProgress: 0,
        });
        ped.rig.applyPose(pose, dt);
        ped.rig.root.position.set(ped.x, ped.y, ped.z);
        ped.rig.root.rotation.y = ped.heading;
        continue;
      }

      if (ped.laserLine) ped.laserLine.visible = false;

      this.stepBystander(ped, dt, distPlayer, focusX, focusZ);
    }
  }

  private hitWorld(x: number, z: number, r: number, vx = 0, vz = 0, y = 0): CircleCollisionResult {
    return collideWorld(this.layout.colliders, x, z, r, vx, vz, y);
  }

  private resolveAllVehicleCollisions(_dt: number) {
    const n = this.vehicles.length;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const a = this.vehicles[i];
        if (a.kind === 'helicopter') continue;

        for (let j = i + 1; j < n; j++) {
          const b = this.vehicles[j];
          if (b.kind === 'helicopter') continue;
          if (Math.abs(a.y - b.y) > 2.5) continue;

          const res = resolveVehicleOBBCollision(a, b);
          if (!res.hit) continue;

          a.x = limitX(a.x, a.z);
          a.z = limitZ(a.z);
          b.x = limitX(b.x, b.z);
          b.z = limitZ(b.z);

          const colA = collideCar(this.layout.colliders, a);
          if (colA.hit) {
            a.x = colA.x;
            a.z = colA.z;
          }
          const colB = collideCar(this.layout.colliders, b);
          if (colB.hit) {
            b.x = colB.x;
            b.z = colB.z;
          }

          a.speed = a.vx * Math.sin(a.heading) + a.vz * Math.cos(a.heading);
          b.speed = b.vx * Math.sin(b.heading) + b.vz * Math.cos(b.heading);

          if (pass === 0 && res.impactSpeed > 2.2) {
            const stunDur = Math.min(1.15, 0.28 + res.impactSpeed * 0.038);
            if (a !== this.activeVehicle) a.stunTimer = Math.max(a.stunTimer, stunDur);
            if (b !== this.activeVehicle) b.stunTimer = Math.max(b.stunTimer, stunDur);

            if (res.damageA > 0) a.health = Math.max(8, a.health - res.damageA);
            if (res.damageB > 0) b.health = Math.max(8, b.health - res.damageB);

            const joltMag = Math.min(0.14, res.impactSpeed * 0.0055);
            const aFwdDot = Math.sin(a.heading) * res.normalX + Math.cos(a.heading) * res.normalZ;
            const aRightDot = Math.cos(a.heading) * res.normalX - Math.sin(a.heading) * res.normalZ;
            a.bodyPitch = Math.max(-0.2, Math.min(0.2, a.bodyPitch - aFwdDot * joltMag));
            a.bodyRoll = Math.max(-0.24, Math.min(0.24, a.bodyRoll + aRightDot * joltMag * 1.4));

            const bFwdDot = Math.sin(b.heading) * -res.normalX + Math.cos(b.heading) * -res.normalZ;
            const bRightDot = Math.cos(b.heading) * -res.normalX - Math.sin(b.heading) * -res.normalZ;
            b.bodyPitch = Math.max(-0.2, Math.min(0.2, b.bodyPitch - bFwdDot * joltMag));
            b.bodyRoll = Math.max(-0.24, Math.min(0.24, b.bodyRoll + bRightDot * joltMag * 1.4));

            const sparkCount = Math.min(18, Math.max(6, Math.round(res.impactSpeed * 0.75)));
            const cy = Math.max(a.y, b.y) + 0.68;
            for (let s = 0; s < sparkCount; s++) {
              const isDebris = s % 4 === 0;
              this.spawnParticle(
                res.contactX + (Math.random() - 0.5) * 0.45,
                cy + Math.random() * 0.35,
                res.contactZ + (Math.random() - 0.5) * 0.45,
                (Math.random() - 0.5) * 11 + res.normalX * (Math.random() - 0.5) * 5,
                2.5 + Math.random() * 5.5,
                (Math.random() - 0.5) * 11 + res.normalZ * (Math.random() - 0.5) * 5,
                isDebris ? 0.34 : 0.2,
                isDebris ? 0.65 : 0.42,
                isDebris ? 0x334155 : s % 2 === 0 ? 0xfbbf24 : 0xf97316
              );
            }

            const playerInvolved = a === this.activeVehicle || b === this.activeVehicle;
            if (playerInvolved) {
              const other = a === this.activeVehicle ? b : a;
              if (a.crashCooldown <= 0 || b.crashCooldown <= 0) {
                this.sound.playCrash(Math.min(1, res.impactSpeed / 26));
                this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.68, res.impactSpeed * 0.025));
                if (res.impactSpeed > 14) {
                  this.hitstopTimer = 0.036;
                }
                if (res.impactSpeed > 6.5) {
                  this.wanted = addWantedHeat(this.wanted, other.isPolice ? 65 : 18);
                }
                a.crashCooldown = 0.52;
                b.crashCooldown = 0.52;
              }
            }
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      if (v.kind === 'helicopter') continue;

      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const vSpeedMag = Math.hypot(v.vx, v.vz);
      const exW = v.halfW + 0.55;
      const exL = v.halfL + 0.55;

      const enteringThisCar = this.vehicleEntry && this.vehicleEntry.vehicle === v;
      if (!this.activeVehicle && !enteringThisCar && this.pVaultTimer <= 0 && Math.abs(this.py - v.y) < 1.85) {
        const dx = this.px - v.x;
        const dz = this.pz - v.z;
        const localFwd = dx * sinH + dz * cosH;
        const localRight = dx * cosH - dz * sinH;
        if (Math.abs(localFwd) < exL && Math.abs(localRight) < exW) {
          const penFwd = exL - Math.abs(localFwd);
          const penRight = exW - Math.abs(localRight);
          let pushX = 0;
          let pushZ = 0;
          if (penRight < penFwd) {
            const sgn = localRight >= 0 ? 1 : -1;
            pushX = cosH * sgn * (penRight + 0.05);
            pushZ = -sinH * sgn * (penRight + 0.05);
          } else {
            const sgn = localFwd >= 0 ? 1 : -1;
            pushX = sinH * sgn * (penFwd + 0.05);
            pushZ = cosH * sgn * (penFwd + 0.05);
          }
          this.px += pushX;
          this.pz += pushZ;
          this.playerRig.root.position.set(this.px, this.py, this.pz);

          if (vSpeedMag > 4.5 && v.crashCooldown <= 0) {
            this.pvx += v.vx * 0.6 + pushX * 8;
            this.pvz += v.vz * 0.6 + pushZ * 8;
            this.pvy = Math.max(this.pvy, 3.2);
            this.damagePlayer(Math.min(22, Math.round(vSpeedMag * 1.1)));
            v.crashCooldown = 0.85;
          }
        }
      }

      if (vSpeedMag > 1.5) {
        for (const ped of this.peds) {
          if (ped.koTimer > 0) continue;
          const dx = ped.x - v.x;
          const dz = ped.z - v.z;
          const localFwd = dx * sinH + dz * cosH;
          const localRight = dx * cosH - dz * sinH;
          if (Math.abs(localFwd) < exL && Math.abs(localRight) < exW) {
            const penFwd = exL - Math.abs(localFwd);
            const penRight = exW - Math.abs(localRight);
            if (penRight < penFwd) {
              const sgn = localRight >= 0 ? 1 : -1;
              ped.x += cosH * sgn * (penRight + 0.25);
              ped.z += -sinH * sgn * (penRight + 0.25);
            } else {
              const sgn = localFwd >= 0 ? 1 : -1;
              ped.x += sinH * sgn * (penFwd + 0.25);
              ped.z += cosH * sgn * (penFwd + 0.25);
            }
            ped.rig.root.position.set(ped.x, ped.y, ped.z);
            if (vSpeedMag > 6.2) {
              ped.hp = 0;
              ped.koTimer = 14;
              ped.knockdownProgress = 0.1;
              ped.fleeing = true;
              if (v === this.activeVehicle) {
                this.sound.playCrash(0.45);
                this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 85 : 35);
                this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
              }
            } else {
              ped.fleeing = true;
            }
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      if (v.kind === 'helicopter') continue;
      const damageSag = v.health < 45 ? (45 - v.health) * 0.0012 : 0;
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.order = 'YXZ';
      v.rig.root.rotation.y = v.heading;
      const fx = Math.sin(v.heading) * v.halfL * 0.6, fz = Math.cos(v.heading) * v.halfL * 0.6;
      const slope = v.grounded && Math.hypot(v.x - this.px, v.z - this.pz) < 160 ? -Math.atan2(groundHeightAt(v.x + fx, v.z + fz, v.y) - groundHeightAt(v.x - fx, v.z - fz, v.y), v.halfL * 1.2) : 0;
      v.rig.root.rotation.x += (Math.max(-0.5, Math.min(0.5, slope)) - v.rig.root.rotation.x) * 0.25;
      v.rig.bodyGroup.rotation.x = v.bodyPitch + damageSag;
      v.rig.bodyGroup.rotation.z = v.bodyRoll + damageSag * 0.65;
      const groundAtV = groundHeightAt(v.x, v.z, v.y);
      v.rig.contactShadow.position.y = Math.max(0.03, groundAtV - v.y + 0.03);

      if (v === this.activeVehicle) {
        this.px = v.x;
        this.py = v.y;
        this.pz = v.z;
        this.pHeading = v.heading;
      }
    }
  }

  private damagePlayer(amount: number) {
    if (this.gameState !== 'playing') return;
    this.camTrauma = Math.min(1, this.camTrauma + 0.35);
    this.playerRig.triggerHitFlinch(-0.28);
    this.sound.playCrash(0.5);
    if (this.pArmor > 0) {
      const absorbed = Math.min(this.pArmor, amount * 0.7);
      this.pArmor = Math.max(0, this.pArmor - absorbed);
      this.pHealth = Math.max(0, this.pHealth - (amount - absorbed));
    } else {
      this.pHealth = Math.max(0, this.pHealth - amount);
    }

    if (this.pHealth <= 0) {
      this.cancelVehicleEntry();
      this.gameState = 'gameover';
      document.body.dataset.state = 'gameover';
      this.mouseAimLocked = false;
      this.renderer.domElement.style.cursor = 'default';
      document.exitPointerLock?.();
      this.keys.clear();
      this.saveProgress();
      this.emitHud();
    }
  }

  private updateWantedAndBusted(dt: number) {
    let minPoliceDist = 999;
    let closeArrestOfficer = false;
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const playerSpd = this.activeVehicle
      ? Math.abs(this.activeVehicle.speed)
      : Math.hypot(this.pvx, this.pvz);

    for (const v of this.vehicles) {
      if (v.isPolice && v.hasDriver && !v.destroyed && v !== this.activeVehicle) {
        const d = Math.hypot(v.x - focusX, v.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
        if (d < 6.4 && Math.abs(v.speed) < 3.5) closeArrestOfficer = true;
      }
    }
    for (const p of this.peds) {
      if (p.isPolice && p.koTimer <= 0) {
        const d = Math.hypot(p.x - focusX, p.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
        if (d < 4.4) closeArrestOfficer = true;
      }
    }
    if (this.policeHeli && this.policeHeli.rig.root.visible) {
      const hd = Math.hypot(this.policeHeli.x - focusX, this.policeHeli.z - focusZ);
      if (hd < minPoliceDist) minPoliceDist = hd;
    }

    if (this.wanted.stars > this.stats.maxWanted) {
      this.stats.maxWanted = this.wanted.stars;
    }

    if (
      this.wanted.stars > 0 &&
      closeArrestOfficer &&
      playerSpd < 2.2 &&
      this.activeVehicle?.kind !== 'helicopter' &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0
    ) {
      this.bustedProgress = Math.min(1, this.bustedProgress + dt * 0.36);
      if (this.bustedProgress >= 1) {
        this.pCash = Math.max(0, this.pCash - 1000);
        this.saveProgress();
        this.respawnPlayer(true);
        return;
      }
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - dt * 0.85);
    }

    const stealthMult = !this.activeVehicle && this.pCrouching ? 0.62 : 1.0;
    const res = stepWantedSystem(this.wanted, minPoliceDist, dt, stealthMult);
    this.wanted = res.next;
    if (res.escaped) {
      this.pCash += 3500;
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      if (this.policeHeli) this.policeHeli.rig.root.visible = false;
      this.showBanner('PURSUIT EVADED', '+$3,500 Clean Getaway Bonus', 'cyan', 3.0);
      this.sound.playChime('mission');
      this.saveProgress();
    }
  }

  private updateMissions(dt: number) {
    if (!this.activeMission) {
      this.world.beaconGroup.visible = false;
      return;
    }
    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    if (!cp) return;

    const gy = Math.max(groundHeightAt(cp.x, cp.z), cp.y);
    this.world.beaconGroup.visible = true;
    this.world.beaconGroup.position.set(cp.x, gy, cp.z);
    this.world.beaconRing.rotation.z += dt * 1.8;

    const fx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const fy = this.activeVehicle ? this.activeVehicle.y : this.py;
    const fz = this.activeVehicle ? this.activeVehicle.z : this.pz;

    const dist = Math.hypot(fx - cp.x, fz - cp.z);
    const vertOk = cp.y > 10 ? Math.abs(fy - cp.y) < 18 : true;

    if (dist < cp.radius && vertOk) {
      this.checkpointIndex++;
      if (this.checkpointIndex >= this.activeMission.checkpoints.length) {
        const reward = this.activeMission.reward;
        this.pCash += reward;
        this.stats.missionsCleared++;
        this.showBanner(
          'MISSION PASSED',
          `${this.activeMission.title} · +$${reward.toLocaleString()}`,
          'gold',
          4.2
        );
        this.sound.playChime('mission');
        this.saveProgress();

        this.activeMissionIndex = (this.activeMissionIndex + 1) % MISSIONS.length;
        this.activeMission = MISSIONS[this.activeMissionIndex];
        this.checkpointIndex = 0;
      } else {
        this.sound.playChime('checkpoint');
        this.showBanner(
          `CHECKPOINT ${this.checkpointIndex}/${this.activeMission.checkpoints.length}`,
          'Follow the golden GPS beacon',
          'gold',
          1.8
        );
      }
    }
  }

  private updateCamera(dt: number) {
    const inCar = Boolean(this.activeVehicle);
    const isHeli = this.activeVehicle?.kind === 'helicopter';
    const speed = this.activeVehicle ? Math.abs(this.activeVehicle.speed) : Math.hypot(this.pvx, this.pvz);

    if (this.vehicleEntry && (this.vehicleEntry.phase === 'enter' || this.vehicleEntry.phase === 'close_door')) {
      this.camYaw = lerpAngle(this.camYaw, this.vehicleEntry.vehicle.heading, 1 - Math.exp(-4.5 * dt));
    }

    const crouchDrop = !inCar && (this.pCrouching || this.pSlideTimer > 0) ? -0.34 : 0;
    const tx = inCar ? this.activeVehicle!.x : this.px;
    const ty = inCar ? this.activeVehicle!.y + (isHeli ? 2.6 : 1.55) : this.py + 1.52 + crouchDrop;
    const tz = inCar ? this.activeVehicle!.z : this.pz;

    const sprintFov = !inCar && speed > 7.5 ? 4.5 : 0;
    const targetFov = inCar ? 60 + Math.min(18, speed * 0.28) : this.rightMouseDown ? 44 : 58 + sprintFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    const long = inCar ? this.activeVehicle!.halfL : 0;
    let dist = inCar ? (isHeli ? 14.5 : 4.9 + long * 1.45) : this.rightMouseDown ? 1.95 : 3.7;
    let heightOff = inCar ? (isHeli ? 5.2 : 2.9 + Math.max(0, long - 2.6) * 0.55)   : this.rightMouseDown ? 0.16 : 0.34;
    if (this.cameraMode === 'cinematic') {
      dist *= 1.45;
      heightOff *= 1.35;
    } else if (this.cameraMode === 'hood' && inCar) {
      dist = 0.2;
      heightOff = isHeli ? 1.8 : 1.35;
    }

    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    let desiredX = tx - Math.sin(this.camYaw) * dist * cosP;
    let desiredZ = tz - Math.cos(this.camYaw) * dist * cosP;
    let desiredY = ty + heightOff + dist * sinP;

    if (!inCar && !this.vehicleEntry) {
      const shoulder = this.rightMouseDown ? 0.52 : 0.4;
      desiredX -= Math.cos(this.camYaw) * shoulder;             // over the right shoulder, where the gun is
      desiredZ += Math.sin(this.camYaw) * shoulder;
    }

    const groundUnderCam = groundHeightAt(desiredX, desiredZ);
    desiredY = Math.max(groundUnderCam + (inCar ? 0.9 : 0.4), desiredY);

    const k = this.cameraMode === 'hood' && inCar ? 28 : this.mouseAimLocked ? 18 : 11;
    const alpha = 1 - Math.exp(-k * dt);
    this.camPos.x += (desiredX - this.camPos.x) * alpha;
    this.camPos.y += (desiredY - this.camPos.y) * alpha;
    this.camPos.z += (desiredZ - this.camPos.z) * alpha;
    if (!(this.cameraMode === 'hood' && inCar)) {
      // never look through a building: pull in front of the wall
      const free = clearFraction(tx, ty + 0.3, tz, this.camPos.x, this.camPos.y, this.camPos.z);
      if (free < 1) {
        const f = Math.max(0.12, free - 0.35 / Math.max(1, Math.hypot(this.camPos.x - tx, this.camPos.z - tz)));
        this.camPos.set(tx + (this.camPos.x - tx) * f, ty + 0.3 + (this.camPos.y - ty - 0.3) * f, tz + (this.camPos.z - tz) * f);
      }
    }

    const lookForward = this.cameraMode === 'hood' && inCar ? 18 : !inCar ? 12 : 2.5;
    const lookX = tx + Math.sin(this.camYaw) * lookForward;
    const lookZ = tz + Math.cos(this.camYaw) * lookForward;
    const pitchTilt = !inCar ? -Math.sin(this.camPitch) * 6.5 : 0;
    const lookY = ty + (inCar ? 0.3 : 0.1 + pitchTilt);

    const lookAlpha = 1 - Math.exp(-(this.mouseAimLocked ? 22 : 14) * dt);
    this.camLook.x += (lookX - this.camLook.x) * lookAlpha;
    this.camLook.y += (lookY - this.camLook.y) * lookAlpha;
    this.camLook.z += (lookZ - this.camLook.z) * lookAlpha;

    this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9);
    const shake = this.camTrauma * this.camTrauma;
    const shakeX = (Math.random() - 0.5) * 0.85 * shake;
    const shakeY = (Math.random() - 0.5) * 0.85 * shake;

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private emitHud() {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const district = getDistrictAt(focusX, focusZ);

    const totalM = Math.floor(this.worldClockMinutes);
    const hh = String(Math.floor(totalM / 60) % 24).padStart(2, '0');
    const mm = String(totalM % 60).padStart(2, '0');

    let interactPrompt: string | null = null;
    if (!this.activeVehicle && !this.vehicleEntry) {
      const near = this.findNearestVehicle(5.4);
      if (near) {
        interactPrompt = near.kind === 'helicopter' ? `[E] Fly ${near.name}` : `[E] Drive ${near.name}`;
      }
    }

    let customsPrompt: string | null = null;
    const nearCustoms = this.findNearestCustomsGarage(11.5);
    if (nearCustoms) {
      customsPrompt = `[B] ${nearCustoms.name} · Repair & Respray ($500)`;
    }

    const blips: MinimapBlip[] = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || v.destroyed || (Math.hypot(v.x - focusX, v.z - focusZ) > 520 && v.kind !== 'helicopter') || (v.parkedCar && !v.hasDriver)) continue;
      blips.push({
        x: v.x,
        z: v.z,
        kind: v.policeRole === 'roadblock' && this.wanted.stars > 0
          ? 'roadblock'
          : v.isSwat
          ? 'swat'
          : v.isPolice
          ? 'police'
          : v.kind === 'helicopter'
          ? 'helicopter'
          : 'vehicle',
        heading: v.heading,
        visionCone: v.isPolice && v.hasDriver && this.wanted.stars > 0,
      });
    }
    if (this.policeHeli && this.policeHeli.rig.root.visible) {
      blips.push({
        x: this.policeHeli.x,
        z: this.policeHeli.z,
        kind: 'police_heli',
        heading: this.policeHeli.heading,
        visionCone: true,
      });
    }
    for (const p of this.peds) {
      if (p.isPolice && p.koTimer <= 0 && this.wanted.stars > 0) {
        blips.push({
          x: p.x,
          z: p.z,
          kind: p.isSwat ? 'swat' : 'police',
          heading: p.heading,
          visionCone: true,
        });
      }
    }
    for (const cg of CUSTOMS_GARAGES) {
      blips.push({ x: cg.x, z: cg.z, kind: 'customs' });
    }
    for (const r of STUNT_RAMPS) {
      blips.push({ x: r.x, z: r.z, kind: 'ramp' });
    }
    let missionDistanceM: number | null = null;
    if (this.activeMission && this.activeMission.checkpoints[this.checkpointIndex]) {
      const cp = this.activeMission.checkpoints[this.checkpointIndex];
      blips.push({ x: cp.x, z: cp.z, kind: 'mission' });
      missionDistanceM = this.gps.route && !this.gps.target?.custom ? Math.round(this.gps.route.length - this.gps.done) : Math.round(Math.hypot(cp.x - focusX, cp.z - focusZ));
    }

    const speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;
    const gear = !this.activeVehicle
      ? 'N'
      : this.activeVehicle.kind === 'helicopter'
      ? 'AIR'
      : this.activeVehicle.gear < 0
      ? 'R'
      : String(this.activeVehicle.gear);

    this.onHudUpdate({
      gameState: this.gameState,
      timeOfDay: this.timeOfDay,
      clockText: `${hh}:${mm}`,
      district: district.name,
      health: Math.round(this.pHealth),
      maxHealth: this.pMaxHealth,
      armor: Math.round(this.pArmor),
      stamina: Math.round(this.pStamina),
      cash: Math.round(this.pCash),
      wantedStars: this.wanted.stars,
      wantedFlashing: this.wanted.stars > 0 && (this.wanted.spotted || Math.floor(this.elapsed * 4) % 2 === 0),
      wantedCooldownRatio: this.wanted.stars > 0 ? Math.min(1, this.wanted.cooldownTimer / 22) : 0,
      policeEvading: this.wanted.stars > 0 && !this.wanted.spotted,
      policeDispatchText: this.policeDispatchText,
      bustedProgress: Number(this.bustedProgress.toFixed(2)),
      weapon: this.pWeapon,
      ammo: this.pAmmo[this.pWeapon],
      maxAmmo: this.pMaxAmmo[this.pWeapon],
      crouching: this.pCrouching,
      locomotion: this.pLocomotion,
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle ? this.activeVehicle.name : '',
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind : null,
      speedKmh,
      rpmRatio: this.activeVehicle ? Number(this.activeVehicle.rpmRatio.toFixed(2)) : 0,
      altitudeM: Math.max(0, Math.round(this.py)),
      gear,
      nitroRatio: this.nitroRatio,
      vehicleHealth: this.activeVehicle ? Math.round(this.activeVehicle.health) : 100,
      sirenActive: Boolean(this.activeVehicle?.isPolice && (this.playerSirenActive || this.wanted.stars > 0)),
      headlightsHigh: this.headlightsHigh,
      interactPrompt,
      customsPrompt,
      missionTitle: this.activeMission ? this.activeMission.title : null,
      missionObjective: this.activeMission
        ? `${this.activeMission.objective} (${this.checkpointIndex + 1}/${this.activeMission.checkpoints.length})`
        : null,
      missionDistanceM,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerTone: this.bannerTone,
      muted: this.sound.isMuted(),
      radioStation: this.sound.getRadioStation(),
      cameraMode: this.cameraMode,
      mouseAimLocked: this.mouseAimLocked,
      mouseSensitivity: this.mouseSensitivity,
      aimTargetZone: this.aimTargetZone,
      aimTargetHp: this.aimTargetHp,
      hitFeedback: this.hitFeedback ? { ...this.hitFeedback } : null,
      graphics: { ...this.graphics },
      playerX: focusX,
      playerZ: focusZ,
      playerHeading: this.camYaw,
      blips,
      cityProgress: this.cityProgress,
      gps: this.gps.snapshot(this.activeVehicle ? Math.abs(this.activeVehicle.speed) : 0),
      stats: { ...this.stats },
    });
  }

  public dispose() {
    this.disposed = true;
    disposeEnvironments();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('resize', this.onResizeBound);
    document.removeEventListener('visibilitychange', this.onVisibility);

    if (this.envTexture) this.envTexture.dispose();
    if (this.composer) this.composer.dispose();
    disposeRealismMaps();
    this.city?.dispose();
    setOujda(null);
    this.sound.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}