import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { createPuffMaterial } from './puffMaterial';
import { disposeEnvironments, hangSky, loadEnvironment } from './environment';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  GameState,
  GarageSpec,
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
  syncRealismGraphicsState,
} from './realismPipeline';
import {
  DELIVERABLE_VEHICLES,
  MISSIONS,
  OUJDA_SPAWN,
  garages,
  getDistrictAt,
  groundHeightAt,
} from './worldData';
import {
  WantedState,
  addWantedHeat,
  dropWantedStar,
  computeCarjackOutcome,
  computeHumanoidPose,
  computePolicePursuitSteering,
  CircleCollisionResult,
  resolveVehicleOBBCollision,
  shouldPoliceExitVehicle,
  stepPlayerLocomotion,
  stepVehicleRigidDrive,
  stepWantedSystem,
} from './physics';
import { createProceduralTextures } from './textures';
import { FRAME_GAP, View, freeze, loadFit, nextRatio, saveFit, updateVisibleMatrices } from './frame';
import { Cover, CoverWorld, Edge, Peek, coverPoint, findCover, peekFrom, slideCover } from './cover';
import { Body, Cab, DURATION, IN, V3, doorStep, draggedOut, getIn, getOut, mirrored, openDoor, pullOut, turnTo, wayToDoor } from './carScene';
import { BodyTarget, CarTarget, GUNS, Ray, hitCar, pickTarget, scatter, spreadOf, trace } from './combat';
import { BARS, Cockpit } from './cockpit';
import { Activity, CoverStance, Eyes, HumanoidMotionContext, HumanoidRig, createHumanoidRig, preloadPeople, setPeopleQuality } from './peopleRig';
import { QUALITY, Quality, detectQuality } from './quality';
import { VEHICLE_SPECS, VehicleRig, createVehicleRig, preloadVehicles, setHeadlightBeams, setVehicleQuality } from './vehicleModels';
import { RoadGraph, Route } from './oujda/roadGraph';
import { loadOujdaWorld, oujda, setOujda } from './oujda/oujdaWorld';
import { NEWS, TRADE } from './oujda/trade';
import { OujdaCity } from './oujda/oujdaCity';
import { Track, advanceTrack, cornerSpeed, pickNext, trackAt, trackPoint, turnAngle } from './cityLife';
import { GpsNavigator } from './gps';
import { RouteGuide } from './routeGuide';
import { ParkedCar, ParkedCars } from './parkedCars';
import { clearFraction, collideCar, collideWorld, limitX, limitZ } from './worldCollision';
import { buildSky } from './sky';
import { SoundEngine } from './audio';

interface VehicleEntity {
  /** in front of the camera, or close enough to throw a shadow there */
  seen: boolean;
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

type EntryPhase = 'approach' | 'open' | 'drag' | 'threat' | 'enter' | 'exit';
interface VehicleEntrySequence {
  vehicle: VehicleEntity;
  phase: EntryPhase;
  timer: number;
  duration: number;
  /** seconds since the scene began, and how far off its mark the player was then */
  total: number; slipX: number; slipZ: number; slipA: number;
  carjackHandled: boolean;
  victim: HumanoidRig | null;
  thrown: boolean;
  /** the stick was let go since the button was pressed, so pushing it again means "never mind" */
  free: boolean;
}
const sceneOf = (vehicle: VehicleEntity, phase: EntryPhase): VehicleEntrySequence => ({ vehicle, phase, timer: 0, duration: 1, total: 0, slipX: 0, slipZ: 0, slipA: 0, carjackHandled: false, victim: null, thrown: false, free: false });
const smooth01 = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };

interface ClosingDoorState {
  vehicle: VehicleEntity;
  timer: number;
  duration: number;
}

interface PedEntity {
  seen: boolean;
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
  /** somebody who keeps a shop or sits at home */
  post?: { id: number; x: number; z: number; heading: number; sit: boolean } | null;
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

const STORAGE_KEY = 'gta7_oujda_save_v1', OLD_STORAGE_KEY = 'gta7_solaris_save_v1';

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
const _v4 = new THREE.Vector3();
const _step = { x: 0, z: 0 }, _spot = { x: 0, z: 0 };
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

const _gp = { x: 0, z: 0, dx: 0, dz: 0 };
const _gp2 = { x: 0, z: 0, dx: 0, dz: 0 };
const NEUTRAL_POSE = computeHumanoidPose({ locomotion: 'idle', stridePhase: 0, speedNorm: 0, turnRate: 0, breathTime: 0, aiming: false, recoil: 0, meleeProgress: 0, rollProgress: 0, landCompression: 0, verticalVelocity: 0 });
const _eye = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _eyeQ = new THREE.Quaternion(), _eyeQ2 = new THREE.Quaternion(), _eyeE = new THREE.Euler();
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
  private gpu = '';
  private sound = new SoundEngine();

  private frameId = 0;
  private disposed = false;
  private pixelRatio = 1;
  private maxPixelRatio = 1;
  private pace = { last: 0, sum: 0, n: 0, good: 0, bad: 0, capped: false, before: 0, skip: 60 };
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitTimer = 0;
  private hitstopTimer = 0;

  private gameState: GameState = 'title';
  private timeOfDay: TimeOfDay = 'golden';
  private worldClockMinutes = 17 * 60 + 20;
  private cameraMode: 'eyes' | 'chase' | 'cinematic' = 'eyes';
  private graphics: GraphicsSettings = { ...REALISTIC_GRAPHICS_DEFAULTS };
  private envTexture: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bokehPass: BokehPass | null = null;
  private motionBlurPass: ShaderPass | null = null;

  private playerRig: HumanoidRig;
  private px = OUJDA_SPAWN.x;
  private py = 0;
  private pz = OUJDA_SPAWN.z;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = 0;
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

  private camYaw = 0;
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
  private hitFeedback: { zone: 'body' | 'head'; damage: number; seq: number; down?: boolean } | null = null;
  private hitFeedbackTimer = 0;
  private hitSeq = 0;

  private world: ReturnType<typeof buildSky>;
  private textures: ReturnType<typeof createProceduralTextures>;
  private vehicles: VehicleEntity[] = [];
  private peds: PedEntity[] = [];
  private roads = new RoadGraph();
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
  // aiming: how far the sights are up (0..1), what they rest on, and how steady the gun is
  private aimK = 0; private aimWas = false; private aimFocus = 0; private bloom = 0; private kickP = 0; private kickY = 0; private shoulder = 1; private footTime = 0;
  private readonly aimPoint = new THREE.Vector3(); private aimBlocked = false; private aimYaw = 0; private aimPitch = 0;
  private readonly aimSnap = { yaw: 0, pitch: 0, left: 0 };
  private pClip: Record<WeaponId, number> = { unarmed: 0, pistol: GUNS.pistol.clip, carbine: GUNS.carbine.clip, shotgun: GUNS.shotgun.clip };
  private reloading = 0; private aimLatch = 0;
  private reticle: HTMLElement | null = null; private reticleSpread = -1;
  // cover
  private cover: Cover | null = null; private coverCar: VehicleEntity | null = null; private coverNear: Cover | null = null; private coverAway = 0;
  private peek: Peek = 'none'; private peekK = 0; private readonly peekStep = { x: 0, z: 0 }; private blind = 0;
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

    const found = detectQuality(); this.quality = found.quality; this.qualityFixed = found.fixed; this.gpu = found.gpu;
    // start where the last visit ended up instead of finding out again
    const fit = found.fixed ? null : loadFit(this.gpu), order = ['mini', 'low', 'medium', 'high'];
    if (fit && order.indexOf(fit.tier) >= 0 && order.indexOf(fit.tier) < order.indexOf(this.quality.tier)) this.quality = QUALITY[fit.tier as 'mini'];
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
    if (fit) this.pixelRatio = this.maxPixelRatio * Math.max(this.quality.minRatio, Math.min(1, fit.ratio));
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
    this.scene.matrixWorldAutoUpdate = false; this.scene.matrixAutoUpdate = false;   // see updateVisibleMatrices

    this.envTexture = buildHDRIEnvironment(this.renderer, this.timeOfDay);
    this.scene.environment = this.envTexture;
    void this.applyPanorama(this.timeOfDay);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.3, 2400);

    this.textures = createProceduralTextures(this.renderer);
    this.world = buildSky(this.scene, this.isSoftwareGl); this.hangSky();
    applySceneRealismPass(this.scene, this.world.sunLight, this.quality);
    this.sunOffset.copy(this.world.sunLight.position).setLength(240);
    this.scene.add(this.guide.mesh);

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

    syncRealismGraphicsState(this.renderer, this.graphics, this.bloomPass, this.bokehPass);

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

    const tracerGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 6), 3));
    this.tracerLine = new THREE.LineSegments(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
    );
    this.tracerLine.visible = false; this.tracerLine.frustumCulled = false;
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
    if (autostart) this.startGame();
    else this.emitHud();

    this.lastTime = performance.now();
    this.tick();
  }

  /** Streams the city in behind the title screen. */
  private async loadCity() {
    const report = (f: number) => { this.cityProgress = f; if (this.gameState === 'title') this.emitHud(); };
    try {
      const world = await loadOujdaWorld(); report(0.2);
      if (this.disposed) return;
      const city = await OujdaCity.load(world, this.renderer, this.quality, (f) => report(0.2 + 0.65 * f));
      const parked = await ParkedCars.load(world, city, this.quality.parked); report(0.92);
      if (this.disposed) { city.dispose(); return; }
      this.roads = world.graph; this.city = city; this.parked = parked;
      setOujda(world);
      for (const m of MISSIONS) for (const c of m.checkpoints) { const n = c.y > 0 ? null : world.graph.nearest(c.x, c.z, 300); if (n) { c.x = n.x; c.z = n.z; } }
      this.showroom();
      this.setTimeOfDay(this.timeOfDay);
      this.scene.add(city.group);
      if (this.gameState === 'title') { this.px = OUJDA_SPAWN.x; this.pz = OUJDA_SPAWN.z; this.py = groundHeightAt(this.px, this.pz); this.managePopulation(0, true); await this.warmUp(); if (this.disposed) return; }
      report(1);
      if (this.startWhenReady) this.startGame();
    } catch (e) {
      console.warn('Oujda could not be loaded', e);
      this.startWhenReady = false; report(-1); this.emitHud();
    }
  }

  /** Prepares every shader and the streets around the start while the loading bar is still up; otherwise the first steps in town stutter. */
  private async warmUp() {
    if (this.isSoftwareGl) return;
    try { await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, 6000))]); } catch { /* compiled when first seen instead */ }
    if (this.disposed || this.gameState !== 'title') return;
    const eye = new THREE.PerspectiveCamera(75, 16 / 9, 0.3, 2400), sun = this.world.sunLight, R = this.renderer, size = R.getDrawingBufferSize(new THREE.Vector2()), ratio = R.getPixelRatio();
    sun.target.position.set(this.px, 0, this.pz); sun.position.set(this.px + this.sunOffset.x, this.sunOffset.y, this.pz + this.sunOffset.z);
    this.city?.update(this.px, this.pz, this.elapsed); R.setViewport(0, 0, 64 / ratio, 36 / ratio);
    for (let i = 0; i < 4; i++) {
      eye.position.set(this.px, this.py + 2, this.pz); eye.rotation.y = (i * Math.PI) / 2; eye.updateMatrixWorld();
      for (const q of [...this.vehicles, ...this.peds]) q.rig.root.visible = true;
      updateVisibleMatrices(this.scene); R.shadowMap.needsUpdate = this.quality.shadow > 0 && i === 0; R.render(this.scene, eye);
    }
    R.setViewport(0, 0, size.x / ratio, size.y / ratio);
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
      const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(OLD_STORAGE_KEY);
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
      seen: true, halfW: spec.halfW, halfL: spec.halfL, mass: spec.mass, maxSpeed: o.maxSpeed ?? spec.maxSpeed, accel: o.accel ?? spec.accel, handling: o.handling ?? spec.handling,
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
      v.driverRig.setSeatedPose(0, true, BARS[v.brand]); v.rig.driverSeat.add(v.driverRig.root);
    }
    v.hasDriver = true; v.occupantsInCar = 1;
  }

  private spawnVehicles() {
    const roles = ['pursuer', 'flanker', 'interceptor'] as const;
    // two patrols drive around as part of the traffic, the others come when there is trouble
    for (let i = 0; i < 6; i++) {
      const swat = i > 3, v = this.addVehicle(swat
        ? { id: `police_swat_${i - 3}`, brand: 'swat_suv', name: 'SWAT Tactical G-Unit', color: 0x111620, maxSpeed: 58, accel: 26, handling: 2.7, x: 60 + i * 9, z: -600, heading: 0 }
        : { id: `police_patrol_${i + 1}`, brand: 'charger_police', name: 'Dodge Charger Police', color: 0x0f172a, maxSpeed: 62, accel: 28, handling: 2.85, x: 60 + i * 9, z: -600, heading: 0 });
      this.populatePoliceOccupants(v); v.policeRole = swat ? 'interceptor' : roles[i % 3]; v.pooled = i < 2;
      this.vehicles.push(v);
    }
    // everyday traffic: a pool of very different vehicles that is recycled around the player
    const mix: VehicleBrand[] = ['petit_taxi', 'hatch', 's600', 'scooter', 'grand_taxi', 'petit_taxi', 'van', 'hatch', 'g63', 'sedan', 'bus', 'petit_taxi', 'triporteur', 'hatch', 'pickup', 'grand_taxi', 'sedan', 'minibus', 'petit_taxi', 'scooter', 'truck', 'hatch', 'grand_taxi', 'petit_taxi', 'phantom', 'porsche', 'scooter', 'van', 'hatch', 'g63', 'triporteur', 'petit_taxi'];
    mix.slice(0, this.quality.traffic).forEach((brand, i) => {
      const v = this.addVehicle({ id: `traffic_${i}`, brand, x: 0, z: -600 - i * 8, heading: 0, traffic: true, pooled: true });
      this.seatDriver(v); this.vehicles.push(v);
    });
  }

  private spawnPoliceHelicopter() {
    const v = this.addVehicle({ id: 'scpd_air_one', name: 'Police Air One', brand: 'police_heli', x: 0, z: -500, heading: 0, shadow: false });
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
      track: null, side: 0, stayTimer: 0, stuckTime: 0, handsUpTimer: 0, cowerTimer: 0, baseActivity: 'none', seen: true,
    };
    this.peds.push(ped);
    return ped;
  }

  private spawnPedestrians() {
    const n = this.quality.peds;
    for (let i = 0; i < n; i++) this.addPed(createHumanoidRig({}, this.textures.contactShadowMap, true), `ped_${i}`, 0, -700, 0);
    for (let i = 0; i < 3; i++) { const rig = this.createLawOfficerRig(false, i); rig.setWeapon('pistol'); this.addPed(rig, `officer_${i}`, 0, -700, 0, { police: true }); }
  }

  /** Waits for the city when it is still downloading; tries again when that failed. */
  public startGame() {
    this.sound.unlock();
    if (!oujda || !this.city) {
      if (this.cityProgress < 0) { this.cityProgress = 0; void this.loadCity(); }
      this.startWhenReady = true; this.emitHud(); return;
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
    this.placePlayer(OUJDA_SPAWN.x, OUJDA_SPAWN.z);
    this.startMissionByIndex(0);
    this.showBanner('OUJDA', this.touch ? 'Place du 16 Août · Tap the map for GPS' : 'Place du 16 Août · WASD Move · [E] Drive · Click the radar for GPS', 'gold', 3.8);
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
    const back = oujda?.places.find((p) => p.name.startsWith(busted ? 'Place du 16' : 'Hôpital')) ?? OUJDA_SPAWN;
    this.placePlayer(back.x, back.z);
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
      this.showBanner('BUSTED · RELEASED ON BAIL', '-1,000 DH Bail Fee · Préfecture de Police', 'red', 3.4);
    } else {
      this.showBanner('HÔPITAL EL FARABI', 'Respawned · Full Health & Armor Restored', 'cyan', 3.0);
    }
    this.emitHud();
  }

  public deliverVehicle(specId: string): boolean {
    const spec = DELIVERABLE_VEHICLES.find((d) => d.id === specId);
    if (!spec) return false;
    if (this.pCash < spec.price) {
      this.resumeGame();
      this.showBanner('INSUFFICIENT FUNDS', `Need ${spec.price.toLocaleString()} DH for ${spec.name}`, 'red', 2.6);
      return false;
    }

    this.pCash -= spec.price;
    this.saveProgress();

    const baseX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const baseZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const baseH = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    const clean = this.hitWorld(limitX(baseX + Math.sin(baseH) * 8.5), limitZ(baseZ + Math.cos(baseH) * 8.5), 2.4);
    const newV = this.addVehicle({ id: `delivered_${Date.now()}`, brand: spec.brand, name: spec.name, color: spec.colorHex, x: clean.x, z: clean.z, heading: baseH, maxSpeed: spec.maxSpeed, accel: spec.accel, handling: spec.handling });
    this.vehicles.push(newV);

    this.resumeGame();
    this.sound.playChime('mission');
    this.showBanner('GARAGE DELIVERY', `${spec.name} Delivered Ahead (-${spec.price.toLocaleString()} DH)`, 'cyan', 3.2);
    this.emitHud();
    return true;
  }

  public triggerVirtualAction(
    action: 'cover' | 'reload' | 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs' | 'aim',
    active = true
  ) {
    this.sound.unlock();
    if (action === 'enter' && active) this.interact();
    else if (action === 'cover') { if (active) this.toggleCover(); }
    else if (action === 'reload') { if (active) this.reload(); }
    else if (action === 'attack') this.mouseDown = this.virtualFire = active;
    else if (action === 'aim') {                                 // hold it, or tap it to stay in the sights
      const now = performance.now();
      if (active) { this.aimLatch = this.rightMouseDown ? -1 : now; this.rightMouseDown = true; }
      else if (this.aimLatch < 0 || now - this.aimLatch > 240) this.rightMouseDown = false;
    }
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
    const k = 0.0062 * this.mouseSensitivity * (1 - 0.5 * this.aimK) * (this.virtualFire ? 0.75 : 1) * (this.aimTargetZone !== 'none' && !this.activeVehicle ? 0.6 : 1);   // the sights drag a little across people
    this.camYaw -= dx * k;
    this.camPitch = this.tilt(this.camPitch + dy * k * 0.72);
    this.sinceLook = 0;
  }

  private tilt(p: number) { if (this.cameraMode === 'eyes') return this.activeVehicle ? Math.max(-0.7, Math.min(0.95, p)) : Math.max(-1.3, Math.min(1.3, p)); return this.activeVehicle ? Math.max(-0.52, Math.min(0.72, p)) : Math.max(-0.95, Math.min(1.05, p)); }

  private readonly _people: (BodyTarget & { threat: boolean })[] = []; private readonly _cars: CarTarget[] = [];
  /** Everybody and every car as targets, in the order of `peds` and `vehicles`. */
  private targets() {
    const P = this._people, C = this._cars; P.length = this.peds.length; C.length = this.vehicles.length;
    this.peds.forEach((p, i) => { const t = (P[i] ??= { x: 0, y: 0, z: 0, tall: 1, threat: false }); t.x = p.x; t.y = p.y; t.z = p.z; t.tall = p.cowerTimer > 0 ? 0.62 : 1; t.out = p.koTimer > 0; t.threat = p.isPolice && this.wanted.stars > 0; });
    this.vehicles.forEach((v, i) => { const t = (C[i] ??= { x: 0, y: 0, z: 0, heading: 0, halfW: 1, halfL: 2, top: 1.45 }); t.x = v.x; t.y = v.y; t.z = v.z; t.heading = v.heading; t.halfW = v.halfW; t.halfL = v.halfL; t.top = this.carTop(v); t.out = v === this.activeVehicle; });
  }
  private carTop(v: VehicleEntity) { return v.kind === 'helicopter' ? 2.6 : VEHICLE_SPECS[v.brand].seat[1] > 0.75 ? 2.15 : 1.43; }

  /** Raising the gun settles on somebody who is nearly in the sights; thumbs also get help staying on them. The mouse is left alone after the first nudge. */
  private assistAim(dt: number) {
    const sn = this.aimSnap, up = this.rightMouseDown && !this.aimWas, active = this.pWeapon !== 'unarmed' && (this.rightMouseDown || (this.touch && this.virtualFire));
    this.aimWas = this.rightMouseDown;
    if (!active) { sn.left = 0; return; }
    const eye = this.camera.position, look = (cone: number, reach: number) => { this.targets(); return pickTarget(eye, this.camYaw, this.camPitch, this._people, cone, reach, (i) => { const q = this._people[i]; return clearFraction(eye.x, eye.y, eye.z, q.x, q.y + 1.3 * q.tall, q.z) >= 1; }); };
    if (up) { const t = look(this.touch ? 0.34 : 0.075, 60); if (t) { sn.yaw = t.yaw; sn.pitch = t.pitch; sn.left = 0.16; } }
    if (sn.left > 0) { const k = Math.min(1, dt / sn.left), y = sn.yaw * k, p = sn.pitch * k; this.camYaw += y; this.camPitch = this.tilt(this.camPitch + p); sn.yaw -= y; sn.pitch -= p; sn.left -= dt; return; }
    if (!this.touch || this.sinceLook < 0.06) return;
    const t = look(this.virtualFire ? 0.22 : 0.15, 50); if (!t) return;
    const k = 1 - Math.exp(-(this.virtualFire ? 8 : 5) * dt); this.camYaw += t.yaw * k; this.camPitch = this.tilt(this.camPitch + t.pitch * k * 0.8);
  }

  // ------------------------------------------------------------------ cover
  private readonly coverWorld: CoverWorld = {
    edges: (x, z, r) => {
      const out: Edge[] = [], near = (ax: number, az: number, bx: number, bz: number, top: number, car: number) => {
        const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(x - ax - ex * t, z - az - ez * t) <= r) out.push({ ax, az, bx, bz, top, car });
      };
      if (oujda) for (const id of oujda.solids.near(x, z)) { const { p, h } = oujda.solids.polys[id]; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) near(p[j], p[j + 1], p[i], p[i + 1], h - this.py, -1); }
      this.vehicles.forEach((v, i) => {
        if (v.kind === 'helicopter' || v.halfW < 0.7 || Math.abs(v.speed) > 0.8 || Math.abs(v.y - this.py) > 1 || Math.hypot(v.x - x, v.z - z) > v.halfL + r + 1) return;
        const s = Math.sin(v.heading), c = Math.cos(v.heading), q = (a: number, b: number): [number, number] => [v.x + c * a * v.halfW + s * b * v.halfL, v.z - s * a * v.halfW + c * b * v.halfL], k = [q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)], top = this.carTop(v);
        for (let n = 0; n < 4; n++) near(...k[n], ...k[(n + 1) % 4], top, i);
      });
      return out;
    },
    free: (x, z) => {
      if (this.hitWorld(x, z, 0.24, 0, 0, this.py).hit) return false;
      for (const v of this.vehicles) { const dx = x - v.x, dz = z - v.z; if (Math.abs(dx) + Math.abs(dz) > 12 || v.kind === 'helicopter' || Math.abs(v.y - this.py) > 2) continue; const s = Math.sin(v.heading), c = Math.cos(v.heading); if (Math.abs(dx * c - dz * s) < v.halfW + 0.2 && Math.abs(dx * s + dz * c) < v.halfL + 0.2) return false; }
      return true;
    },
  };
  /** Presses against the nearest wall or car, or lets go of it. */
  public toggleCover() {
    if (this.gameState !== 'playing' || this.activeVehicle || this.vehicleEntry) return;
    if (this.cover) { this.leaveCover(); return; }
    const m = Math.hypot(this.pvx, this.pvz), dx = m > 1 ? this.pvx / m : Math.sin(this.camYaw), dz = m > 1 ? this.pvz / m : Math.cos(this.camYaw), c = findCover(this.coverWorld, this.px, this.pz, dx, dz, m > 4 ? 3.4 : 2.5);
    if (!c) return;
    this.cover = c; this.coverCar = c.car >= 0 ? this.vehicles[c.car] : null; this.coverAway = 0; this.peekK = 0; this.peek = 'none'; this.pCrouching = false; this.pRollTimer = this.pSlideTimer = 0; this.sound.playFootstep('asphalt');
    this.emitHud();
  }
  private leaveCover() { if (!this.cover) return; this.cover = null; this.coverCar = null; this.peek = 'none'; this.peekK = 0; this.blind = 0; this.emitHud(); }

  /** A frame behind cover. Returns false when the player lets go. */
  private stepCover(dt: number, moveX: number, moveZ: number, moveMag: number, fire: boolean): boolean {
    const c = this.cover!, car = this.coverCar;
    if (this.justPressed.has('Space') || this.justPressed.has('KeyC') || (car && (Math.abs(car.speed) > 0.8 || car.hasDriver && !car.parkedCar && Math.hypot(car.vx, car.vz) > 0.8))) { this.leaveCover(); return false; }
    const camX = Math.sin(this.camYaw), camZ = Math.cos(this.camYaw), armed = this.pWeapon !== 'unarmed', aim = armed && this.rightMouseDown, away = moveX * c.nx + moveZ * c.nz, slide = moveX * c.tx + moveZ * c.tz;
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.coverAway = moveMag > 0.3 && away > 0.62 && !aim ? this.coverAway + dt * (running ? 3 : 1) : 0;
    if (this.coverAway > 0.2) { this.leaveCover(); return false; }
    // ---- along the wall
    let moved = 0; const mayMove = moveMag > 0.2 && Math.abs(slide) > 0.35 && this.peekK < 0.3, v = mayMove ? Math.sign(slide) * Math.min(1, moveMag) * (c.low ? 1.9 : 2.3) * (running ? 1.35 : 1) : 0;
    moved = slideCover(this.coverWorld, c, v * dt); if (moved === 0 && !mayMove && Math.abs(camX * c.tx + camZ * c.tz) > 0.3) c.side = camX * c.tx + camZ * c.tz > 0 ? 1 : -1;
    // ---- out to shoot and back again
    const way = peekFrom(c, camX, camZ, _step), popped = aim || (fire && armed && way === 'none');
    if (popped) { this.peek = way; this.peekStep.x = _step.x; this.peekStep.z = _step.z; }
    this.peekK += ((popped ? 1 : 0) - this.peekK) * (1 - Math.exp(-(popped ? 15 : 11) * dt)); if (!popped && this.peekK < 0.04) { this.peekK = 0; this.peek = 'none'; }
    const wantBlind = fire && armed && !popped && (c.low || c.corner !== 0) && this.reloading <= 0; this.blind += ((wantBlind ? 1 : 0) - this.blind) * (1 - Math.exp(-(wantBlind ? 20 : 6) * dt));
    const shown = this.peekK, at = coverPoint(c, _spot), tx = at.x + this.peekStep.x * shown, tz = at.z + this.peekStep.z * shown, k = 1 - Math.exp(-14 * dt), px = this.px, pz = this.pz;
    this.px += (tx - this.px) * k; this.pz += (tz - this.pz) * k; this.py = groundHeightAt(this.px, this.pz); this.pvx = (this.px - px) / dt; this.pvz = (this.pz - pz) / dt; this.pvy = 0; this.pGrounded = true;
    // ---- which way the body faces: back to the wall, half turned to where it is going; towards the target when leaning out
    const turn = c.low ? 0.75 : 0.45, rest = Math.atan2(c.nx * Math.cos(turn) + c.tx * c.side * Math.sin(turn), c.nz * Math.cos(turn) + c.tz * c.side * Math.sin(turn));
    this.pHeading = lerpAngle(this.pHeading, shown > 0.25 ? this.aimYaw : rest, 1 - Math.exp(-16 * dt));
    const speed = Math.abs(moved) / dt, sh = Math.sin(this.pHeading), ch = Math.cos(this.pHeading), vx = mayMove ? c.tx * v : 0, vz = mayMove ? c.tz * v : 0, look = turnTo(this.pHeading, this.camYaw);
    let stance: CoverStance | null = null;
    if (shown < 0.5) {
      const d = this.camera.getWorldDirection(_v3), over = c.low && c.corner === 0; stance = { low: c.low, side: c.tx * c.side * ch - c.tz * c.side * sh > 0 ? 1 : -1, blind: this.blind > 0.06 ? { x: d.x * ch - d.z * sh, y: d.y, z: d.x * sh + d.z * ch, over } : null };
    }
    const corner = this.peek === 'corner', leftOfAim = corner ? (this.peekStep.x * Math.cos(this.aimYaw) - this.peekStep.z * Math.sin(this.aimYaw) > 0 ? 1 : -1) : 0;
    _look.headYaw = Math.max(-1.1, Math.min(1.1, look)); _look.headPitch = this.camPitch * 0.5;
    this.playerRig.setMotionContext({ locomotion: speed > 0.3 ? 'walk' : 'idle', horizSpeed: speed, forwardNorm: (vx * sh + vz * ch) / 10.2, strafeNorm: (vz * sh - vx * ch) / 5.5, turnRate: 0, accelLean: 0, aiming: shown > 0.3, crouching: c.low && corner && shown > 0.3, recoil: this.pRecoil, verticalVelocity: 0, rollProgress: 0, slideProgress: 0, vaultProgress: 0, knockdownProgress: 0, aimPitch: this.aimPitch, lean: leftOfAim * 0.2 * shown, cover: stance });
    this.playerRig.applyPose(_look, dt); _look.headYaw = 0; _look.headPitch = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz); this.playerRig.root.rotation.y = this.pHeading; this.playerRig.contactShadow.visible = true; this.pLocomotion = c.low ? 'crouch' : 'idle';
    return true;
  }
  /** How much of the player an enemy bullet can find: nothing behind cover, half when leaning out. */
  private exposed(x: number, y: number, z: number): number {
    const c = this.cover, hidden = c && this.peekK < 0.4, top = this.py + (hidden ? (c.low ? 0.55 : 1.1) : c ? 1.55 : this.pCrouching ? 0.85 : 1.2), dx = this.px - x, dy = top - y, dz = this.pz - z, d = Math.hypot(dx, dy, dz) || 1;
    if (clearFraction(x, y, z, this.px, top, this.pz) < 1) return 0;
    const r: Ray = { x, y, z, dx: dx / d, dy: dy / d, dz: dz / d }; for (const v of this.vehicles) { if (v.kind === 'helicopter' || Math.hypot(v.x - this.px, v.z - this.pz) > d + 3) continue; const t = hitCar(r, { x: v.x, y: v.y, z: v.z, heading: v.heading, halfW: v.halfW, halfL: v.halfL, top: this.carTop(v) }); if (t > 0.8 && t < d - 0.35) return 0; }
    return c ? 0.5 : 1;
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.timeOfDay = tod;
    this.world.applyTimeOfDay(tod, this.scene);
    this.sunOffset.copy(this.world.sunLight.position).setLength(240);
    this.city?.setNight(tod === 'night' ? 1 : tod === 'sunset' ? 0.55 : tod === 'golden' ? 0.12 : 0);
    setHeadlightBeams(tod === 'night' ? 1 : tod === 'sunset' ? 0.6 : 0);
    this.city?.sun.value.copy(this.sunOffset).normalize();
    if (this.city) this.scene.remove(this.city.group); // the material pass is for cars and people, the city has its own look
    const nextEnv = buildHDRIEnvironment(this.renderer, tod);
    if (this.envTexture) this.envTexture.dispose();
    this.envTexture = nextEnv;
    this.scene.environment = nextEnv;
    void this.applyPanorama(tod); this.hangSky();
    applySceneRealismPass(this.scene, this.world.sunLight, this.quality);
    syncRealismGraphicsState(this.renderer, this.graphics, this.bloomPass, this.bokehPass);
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

  private hangSky() { const tod = this.timeOfDay; void hangSky(this.world.skyUniforms, this.scene, tod, this.graphics.exposure, this.touch, () => this.timeOfDay === tod && !this.disposed); }

  public updateGraphics(patch: Partial<GraphicsSettings>) {
    this.graphics = { ...this.graphics, ...patch }; if (patch.exposure) this.hangSky();
    syncRealismGraphicsState(this.renderer, this.graphics, this.bloomPass, this.bokehPass);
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
    const p = oujda?.places[Number(districtId.slice(6))]; if (!p) return;
    this.placePlayer(p.x, p.z);
    this.resumeGame();
    this.showBanner(p.name.toUpperCase(), p.subtitle, 'gold', 2.8);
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
    this.showBanner(st.toUpperCase(), 'Car & Personal Audio', 'cyan', 2.0);
    this.emitHud();
  }

  public cycleCamera() {
    const order = ['eyes', 'chase', 'cinematic'] as const;
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.camPitch = this.tilt(this.camPitch); if (this.cameraMode !== 'eyes') { this.eyesOff(); this.snapGameplayCamera(); this.camPivot.set(this.px, this.py + 1.5, this.pz); }
    this.emitHud();
  }

  public selectWeapon(weapon: WeaponId) {
    this.pWeapon = weapon;
    this.playerRig.setWeapon(weapon); this.reloading = 0; this.bloom = 0;
    this.emitHud();
  }

  public toggleMouseAimLock(quiet = false) {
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
      if (!quiet) this.showBanner('MOUSE AIM LOCKED [J]', 'Right click Aim · [Q] Cover · [Tab] Swap shoulder', 'cyan', 2.4);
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
        this.startGame();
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
    if (code === 'KeyR') { if (this.activeVehicle) this.cycleRadio(); else this.reload(); }
    if (code === 'KeyQ') this.toggleCover();
    if (code === 'Tab') { e.preventDefault(); this.shoulder = this.shoulder > 0 ? -1 : 1; }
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
    if (!this.pointerLocked && !this.touch && !this.mouseAimLocked) this.toggleMouseAimLock(true);          // the first click takes the mouse; Esc gives it back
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
    const sens = this.mouseSensitivity * (this.activeVehicle ? 1 : this.camera.fov / 58);   // finer when zoomed in

    if (this.pointerLocked) {
      const dx = e.movementX;
      const dy = e.movementY;
      if (Math.abs(dx) + Math.abs(dy) > 1) this.sinceLook = 0;
      this.camYaw -= dx * 0.0028 * sens;
      this.camPitch = this.tilt(this.camPitch + dy * 0.0024 * sens);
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
      this.camPitch = this.tilt(this.camPitch + dy * (scale * 0.85) * sens);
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
        this.playerSirenActive ? 'POLICE SIREN & STROBES ON' : 'POLICE SIREN OFF',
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

  private findNearestGarage(maxDist: number): GarageSpec | null {
    const v = this.activeVehicle; if (!v || v.kind === 'helicopter') return null;
    return garages().find((g) => Math.hypot(v.x - g.x, v.z - g.z) <= maxDist) ?? null;
  }

  private tryUseCustomsGarage() {
    const cg = this.findNearestGarage(11.5);
    if (!cg || !this.activeVehicle) return;
    if (this.pCash < 500) {
      this.showBanner('GARAGE OUJDA', 'Need 500 DH for Full Repair & Respray', 'red', 2.2);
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
      this.showBanner('GARAGE OUJDA · HEAT CLEARED', '100% Repaired · Fresh Plates & Pearlescent Respray', 'cyan', 3.2);
    } else {
      this.showBanner('GARAGE OUJDA · REPAIRED', 'Chassis 100% · Nitro Full · Custom Metallic Paint', 'gold', 2.8);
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
    if (!this.isSoftwareGl && now - this.lastTime < FRAME_GAP) { this.frameId = requestAnimationFrame(this.tick); return; }
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // a slow device takes bigger steps (two, if one would be too big for the physics) instead of playing in slow motion
    const dt = Math.min(rawDt, 0.1), steps = dt > 0.05 ? 2 : 1;

    this.elapsed += dt;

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
        this.aimEyes(dt);
        for (let i = 0; i < steps && this.gameState === 'playing'; i++) { this.stepSimulation(dt / steps); this.justPressed.clear(); }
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
    const viewX = this.gameState === 'title' ? this.camera.position.x : focusX, viewZ = this.gameState === 'title' ? this.camera.position.z : focusZ;
    const sx = Math.round(viewX), sz = Math.round(viewZ);
    this.world.sunLight.target.position.set(sx, 0, sz);
    this.world.sunLight.position.set(sx + this.sunOffset.x, this.sunOffset.y, sz + this.sunOffset.z);
    this.world.skyMesh.position.set(viewX, 0, viewZ);
    this.city?.update(viewX, viewZ, this.elapsed, this.camera.position.y > 32, this.camera.position.y > 8);
    this.guide.update(this.gps, this.gameState !== 'title' && this.activeVehicle?.kind !== 'helicopter', this.elapsed);

    this.hideUnseen();
    updateVisibleMatrices(this.scene);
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
    this.work += performance.now() - now;

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.085) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    this.keepPace();
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private drawn = 0;
  private work = 0;
  private view = new View();

  /** People and cars behind the camera are neither posed, placed nor drawn; those close enough to throw a shadow into the picture stay. */
  private hideUnseen() {
    const c = this.camera.position, q = this.quality, near = q.shadow > 0 ? q.shadowArea : 0, title = this.gameState === 'title'; this.view.aim(this.camera);
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - c.x, v.y - c.y, v.z - c.z), mine = v === this.activeVehicle || v === this.vehicleEntry?.vehicle || v === this.closingDoorVehicle?.vehicle;
      v.seen = mine || this.view.sees(v.x, v.y + 1, v.z, v.halfL + 1 + (d < near ? 5 : 0));
      v.rig.root.visible = v.seen && (d < 330 || title);
      if (!v.seen) continue;
      v.rig.setDetail(v === this.activeVehicle || d < q.cars, d < Math.min(70, q.shadowArea));
      if (v.driverRig) v.driverRig.root.visible = d < q.drivers; if (v.passengerRig) v.passengerRig.root.visible = d < q.drivers;
    }
    for (const p of this.peds) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      p.seen = this.view.sees(p.x, p.y + 1, p.z, 1.3 + (d < q.people.shadow ? 4 : 0));
      p.rig.root.visible = p.seen && d < q.people.far;
    }
  }
  private ratioLimit(w: number, h: number) { return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(this.quality.pixels * (this.touch ? 0.74 : 1) / Math.max(1, w * h))); }

  /** Trades resolution for smoothness, twice a second when needed; when pixels are not the problem, or not enough, the whole class steps down. */
  private keepPace() {
    const now = performance.now(), ms = now - this.pace.last, p = this.pace;
    p.last = now;
    if (ms > 250 || this.gameState !== 'playing') { p.sum = p.n = this.work = 0; p.skip = 20; return; }   // tab switch, menus, the first moments after them
    if (p.skip > 0) { p.skip--; this.work = 0; return; }
    p.sum += ms;
    if (++p.n < 45 && (p.sum < 600 || p.n < 8)) return;
    const avg = p.sum / p.n, work = this.work / p.n; p.sum = p.n = this.work = 0;
    // a phone that saves battery shows 30 frames a second whatever we draw: when far fewer pixels change nothing, stop giving up quality for it
    const at30 = Math.abs(avg - 33.4) < 1.2, floor = this.maxPixelRatio * this.quality.minRatio;
    if (p.capped) { if (avg < 30 || avg > 38) p.capped = false; else return; }
    p.good = avg < 17.6 ? p.good + 1 : 0;
    if (avg > 20) {
      if (this.pixelRatio >= this.maxPixelRatio - 0.01) p.before = avg;
      const low = this.pixelRatio <= floor + 0.01;
      if (low && at30 && work < 15 && Math.abs(p.before - avg) < 1.2) { p.capped = true; p.bad = 0; this.setRatio(Math.max(floor, this.maxPixelRatio * 0.85)); return; }
      if ((low || work > 13) && avg > 23 && ++p.bad >= 2) { p.bad = 0; this.stepDown(); return; }
    } else p.bad = 0;
    const next = nextRatio({ ratio: this.pixelRatio, floor, top: this.maxPixelRatio, avg, work }, p.good >= 7);
    if (avg <= 20 && next > this.pixelRatio) p.good = 0;
    if (Math.abs(next - this.pixelRatio) < 0.015) return;
    this.setRatio(next); this.remember();
  }
  private remember() { if (!this.qualityFixed) saveFit({ gpu: this.gpu, tier: this.quality.tier, ratio: this.pixelRatio / this.maxPixelRatio }); }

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
    this.setRatio(this.maxPixelRatio); this.remember();
  }

  private updateTitleFlyover(dt: number) {
    // over Place du 16 Août and its clock tower
    const angle = this.elapsed * 0.14;
    this.camera.position.set(OUJDA_SPAWN.x + Math.sin(angle) * 105, 46 + Math.sin(angle * 1.4) * 9, OUJDA_SPAWN.z + Math.cos(angle) * 105);
    this.camera.lookAt(OUJDA_SPAWN.x, 8, OUJDA_SPAWN.z);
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
    });
    this.playerRig.applyPose(idlePose, dt);
  }

  // ------------------------------------------------------------------ people and cars
  /** The cab as the choreography sees it: seat, width, kerb height and where the door handle is right now. */
  private cabOf(v: VehicleEntity): Cab {
    const c = this._cab; c.seat = VEHICLE_SPECS[v.brand].seat; c.halfW = v.kind === 'helicopter' ? 1.05 : v.halfW; c.door = v.rig.doorHandle();
    const d = doorStep(c); c.ground = Math.max(-0.3, Math.min(0.5, groundHeightAt(v.x + Math.cos(v.heading) * d[0] + Math.sin(v.heading) * d[2], v.z - Math.sin(v.heading) * d[0] + Math.cos(v.heading) * d[2]) - v.y)); return c;
  }
  private readonly _cab: Cab = { seat: [0, 0, 0], halfW: 1, ground: 0, door: null };
  /** Car frame to world; `slip` shifts the whole body (used to melt into the scene from wherever it began). */
  private actAt(rig: HumanoidRig, v: VehicleEntity, b: Body, dt: number, scared = 0, slip = 0, slipX = 0, slipZ = 0, slipA = 0) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading), at = (q: V3): V3 => [v.x + c * q[0] + s * q[2] + slipX * slip, v.y + q[1], v.z - s * q[0] + c * q[2] + slipZ * slip];
    const hip = at(b.hip); rig.root.position.set(hip[0], groundHeightAt(hip[0], hip[2]), hip[2]); rig.contactShadow.visible = b.scale > 0.97;
    rig.act({ ...b, hip, face: v.heading + b.face + slipA * slip, feet: [at(b.feet[0]), at(b.feet[1])], hands: [b.hands[0] && at(b.hands[0]), b.hands[1] && at(b.hands[1])] }, dt, scared);
  }
  private joinScene(rig: HumanoidRig) { if (rig.root.parent !== this.scene) { this.scene.add(rig.root); rig.root.rotation.set(0, 0, 0); } rig.root.visible = true; }

  /** Drivers and passengers on their way out of a car; they join the crowd when their scene is over. */
  private actors: { rig: HumanoidRig; v: VehicleEntity; kind: 'drag' | 'yield' | 'out'; t: number; side: 1 | -1 }[] = [];
  private stepActors(dt: number) {
    if (!this.actors.length) return;
    this.actors = this.actors.filter((a) => {
      const { v, rig } = a; a.t += dt; const cab = this.cabOf(v), p = a.t / (a.kind === 'drag' ? DURATION.drag : DURATION.out), b = a.kind === 'drag' ? draggedOut(cab, p) : getOut(cab, p, a.kind === 'yield');
      this.actAt(rig, v, a.side < 0 ? mirrored(b) : b, dt, 1);
      if (p < (a.kind === 'drag' ? 2 : 1)) return true;
      this.ejectSeatRigToStreet(rig, rig.root.position.x, rig.root.position.z, rig.root.rotation.y, v.isPolice, v.isSwat, !v.isPolice);
      return false;
    });
  }
  private sendOut(v: VehicleEntity, kind: 'drag' | 'yield') {
    const go = (rig: HumanoidRig | null, k: 'drag' | 'yield' | 'out', side: 1 | -1, t: number) => { if (rig) { this.joinScene(rig); this.actors.push({ rig, v, kind: k, t, side }); } };
    go(v.driverRig, kind, 1, 0); go(v.passengerRig, 'out', -1, -0.35);
    v.driverRig = v.passengerRig = null; v.hasDriver = false; v.occupantsInCar = 0; v.speed = v.vx = v.vz = 0;
    this.wanted = addWantedHeat(this.wanted, computeCarjackOutcome({ vehicleX: v.x, vehicleZ: v.z, vehicleHeading: v.heading, hasDriver: true, isPolice: v.isPolice }).wantedHeatDelta);
  }

  private cancelVehicleEntry() {
    const seq = this.vehicleEntry;
    if (seq) { seq.vehicle.rig.setDoorOpen(0); this.vehicleEntry = null; }
    if (this.closingDoorVehicle) { this.closingDoorVehicle.vehicle.rig.setDoorOpen(0); this.closingDoorVehicle = null; }
    this.playerRig.reach[0] = this.playerRig.reach[1] = null;
  }

  private stepClosingDoor(dt: number) {
    const closing = this.closingDoorVehicle;
    if (!closing) return;
    const v = closing.vehicle; closing.timer += dt;
    const p = Math.min(1, closing.timer / Math.max(0.01, closing.duration)), k = Math.max(0, (p - 0.2) / 0.8);
    v.rig.setDoorOpen(1 - k * k);
    // from inside the left hand pulls it shut, then goes back to the wheel
    const h = this.activeVehicle === v ? v.rig.doorHandle() : null;
    this.playerRig.reach[0] = h && p < 1 ? { x: v.x + Math.cos(v.heading) * (h[0] - 0.06) + Math.sin(v.heading) * h[2], y: v.y + h[1], z: v.z - Math.sin(v.heading) * (h[0] - 0.06) + Math.cos(v.heading) * h[2], k: Math.min(1, p / 0.2), grip: 'hold' } : null;
    if (p >= 1) { v.rig.setDoorOpen(0); this.sound.playDoor('close'); this.closingDoorVehicle = null; }
  }

  private beginPhase(phase: EntryPhase, duration: number) { const q = this.vehicleEntry!; q.phase = phase; q.timer = 0; q.duration = duration; }
  /** Walk to the door, open it, deal with whoever is inside, sit down; and the way back out. */
  private stepVehicleEntrySequence(dt: number) {
    const seq = this.vehicleEntry;
    if (!seq) return;
    const v = seq.vehicle, rig = this.playerRig;
    if (v.destroyed) { this.cancelVehicleEntry(); this.joinScene(rig); rig.setWeapon(this.pWeapon); return; }
    seq.timer += dt;
    if (v.kind !== 'helicopter') { v.speed *= Math.exp(-(seq.phase === 'approach' ? 5.5 : 9) * dt); v.vx = Math.sin(v.heading) * v.speed; v.vz = Math.cos(v.heading) * v.speed; }
    const cab = this.cabOf(v), sinH = Math.sin(v.heading), cosH = Math.cos(v.heading), door = doorStep(cab);

    if (seq.phase === 'approach') {
      const rx = this.px - v.x, rz = this.pz - v.z, lx = rx * cosH - rz * sinH, lz = rx * sinH + rz * cosH, left = Math.hypot(door[0] - lx, door[2] - lz);
      const pushed = this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD') || Math.hypot(this.virtualMoveX, this.virtualMoveY) > 0.3;
      if (!pushed) seq.free = true;
      if ((seq.free && pushed) || Math.hypot(rx, rz) > 11) { this.vehicleEntry = null; return; }       // changed their mind, or the car got away
      if (left < 0.3 || seq.timer > 3.6) {
        seq.slipX = this.px - (v.x + cosH * door[0] + sinH * door[2]); seq.slipZ = this.pz - (v.z - sinH * door[0] + cosH * door[2]); if (seq.timer > 3.6) seq.slipX = seq.slipZ = 0;
        seq.slipA = turnTo(v.heading + IN, this.pHeading); this.pvx = this.pvz = 0;
        this.beginPhase('open', cab.door ? DURATION.open : 0.24); if (cab.door) this.sound.playDoor('open'); return;
      }
      const [wx, wz] = wayToDoor(lx, lz, cab.halfW, v.halfL, door), dx = wx - lx, dz = wz - lz, d = Math.hypot(dx, dz) || 1, speed = left > 2 ? 5 : 2.4 + left * 0.9, k = Math.min(1, (speed * dt) / d);
      const mx = (cosH * dx + sinH * dz) * k, mz = (-sinH * dx + cosH * dz) * k, hit = this.hitWorld(this.px + mx, this.pz + mz, 0.3, 0, 0, this.py);
      this.px = hit.x; this.pz = hit.z; this.py = groundHeightAt(this.px, this.pz); this.pvx = mx / dt; this.pvz = mz / dt;
      this.pHeading = lerpAngle(this.pHeading, left < 0.7 ? v.heading + IN : Math.atan2(mx, mz), 1 - Math.exp(-13 * dt));
      this.poseOnFoot(dt, left > 2 ? 'jog' : 'walk', speed);
      return;
    }

    const p = Math.min(1, seq.timer / Math.max(0.01, seq.duration)), slip = 1 - smooth01(seq.total / 0.3); seq.total += dt;
    const play = (b: Body) => {
      this.actAt(rig, v, b, dt, 0, slip, seq.slipX, seq.slipZ, seq.slipA); this.px = rig.root.position.x; this.pz = rig.root.position.z; this.py = rig.root.position.y; this.pHeading = rig.root.rotation.y;
    };
    if (seq.phase === 'open') {
      v.rig.setDoorOpen(smooth01((p - 0.2) / 0.8)); play(openDoor(this.cabOf(v), p));
      if (p < 1) return;
      if (!v.hasDriver || !v.driverRig) { this.beginPhase('enter', DURATION.enter); return; }
      seq.carjackHandled = true;
      const armed = this.pWeapon !== 'unarmed' && !v.isPolice;                                            // nobody argues with a gun; the police do
      if (armed) { rig.setWeapon(this.pWeapon); this.beginPhase('threat', DURATION.out + 0.35); } else this.beginPhase('drag', DURATION.drag);
      seq.victim = v.driverRig; this.sendOut(v, armed ? 'yield' : 'drag'); this.sound.playChime('melee');
      return;
    }
    if (seq.phase === 'drag') {
      const b = pullOut(cab, p), victim = seq.victim;
      if (victim) {
        // one hand on the collar, one on the arm
        const a = victim.joint('LeftArm', _v2), g = b.hold; rig.reach[1] = { x: a.x, y: a.y + 0.02, z: a.z, k: g, grip: 'hold' };
        const e = victim.joint('LeftForeArm', _v2); rig.reach[0] = { x: e.x, y: e.y + 0.05, z: e.z, k: g, grip: 'hold' };
        // and the driver tries to pry them off
        const q = rig.joint('RightHand', _v2); victim.reach[0] = p < 0.62 ? { x: q.x, y: q.y, z: q.z, k: g * 0.85, grip: 'hold' } : null;
      }
      if (p > 0.34 && !seq.thrown) { seq.thrown = true; this.camTrauma = Math.min(1, this.camTrauma + 0.22); this.sound.playChime('melee'); }
      play(b);
      if (p >= 1) { rig.reach[0] = rig.reach[1] = null; if (victim) victim.reach[0] = null; this.beginPhase('enter', DURATION.enter); }
      return;
    }
    if (seq.phase === 'threat') {
      // steps back, gun on the driver, who climbs out with both hands up
      const u = p < 0.8 ? smooth01(p / 0.3) : 1 - smooth01((p - 0.8) / 0.2), lx = door[0] + 0.85 * u, lz = door[2] - 0.5 * u, x = v.x + cosH * lx + sinH * lz, z = v.z - sinH * lx + cosH * lz, sp = Math.hypot(x - this.px, z - this.pz) / Math.max(dt, 1e-3);
      this.px = x; this.pz = z; this.py = groundHeightAt(x, z); const q = seq.victim?.root.position ?? v.rig.root.position;
      this.pHeading = lerpAngle(this.pHeading, Math.atan2(q.x - x, q.z - z), 1 - Math.exp(-14 * dt));
      this.poseOnFoot(dt, sp > 0.3 ? 'walk' : 'idle', sp, { aiming: p < 0.86, aimPitch: 0.12 * (1 - p), forwardNorm: p < 0.5 ? -0.3 : 0.3 });
      if (p >= 1) { seq.slipX = x - (v.x + cosH * door[0] + sinH * door[2]); seq.slipZ = z - (v.z - sinH * door[0] + cosH * door[2]); seq.slipA = turnTo(v.heading + IN, this.pHeading); seq.total = 0; this.beginPhase('enter', DURATION.enter); }
      return;
    }
    if (seq.phase === 'enter') {
      v.rig.setDoorOpen(1); play(getIn(cab, p));
      if (p < 1) return;
      this.activeVehicle = v; this.playerSirenActive = v.isPolice && this.wanted.stars > 0;
      v.isTraffic = false; v.pooled = false; v.track = null; v.policeRole = 'pursuer';
      this.mountPlayerIntoVehicle(v); this.vehicleEntry = null;
      this.closingDoorVehicle = { vehicle: v, timer: 0, duration: cab.door ? 0.5 : 0.1 };                // the door swings shut while driving off is already possible
      this.sound.playEngineStart(v.kind === 'hypercar' || v.kind === 'muscle');
      if (v.isPolice) this.showBanner(seq.carjackHandled ? 'OFFICER PULLED FROM CRUISER' : 'POLICE UNIT HIJACKED', this.touch ? 'Siren button: lights and sound' : 'Press [H] to Toggle Police Siren & Strobe Bar', 'red', 2.6);
      else if (seq.carjackHandled) this.showBanner('DRIVER PULLED OUT', this.touch ? `${v.name} is yours` : `${v.name.toUpperCase()} Stolen · [H] Horn`, 'gold', 2.6);
      else if (v.kind === 'helicopter') this.showBanner(v.name.toUpperCase(), this.touch ? 'Up and Down to climb · left thumb to fly' : 'Space Ascend · Shift Descend · WASD Fly', 'cyan', 3.4);
      else this.showBanner(v.name.toUpperCase(), this.touch ? '' : 'Shift Nitro · Space Drift · [H] Horn · [B] Customs', 'gold', 2.5);
      return;
    }
    // ---- out again: the door first, then the legs
    const open = Math.min(1, seq.timer / 0.3), q = Math.min(1, Math.max(0, seq.timer - 0.16) / DURATION.exit);
    v.rig.setDoorOpen(smooth01(open)); const b = getOut(this.cabOf(v), q);
    if (q < 0.25 && cab.door) { b.hands[0] = [cab.door[0] - 0.05, cab.door[1], cab.door[2]]; b.grip[0] = 'flat'; }
    play(b);
    if (q >= 1) {
      this.pvx = v.vx * 0.25; this.pvz = v.vz * 0.25; this.vehicleEntry = null; rig.setWeapon(this.pWeapon); rig.bodyScaleGroup.scale.setScalar(1);
      this.closingDoorVehicle = { vehicle: v, timer: 0, duration: 0.45 };
    }
  }

  /** One frame of the player on foot outside the normal controls. */
  private poseOnFoot(dt: number, locomotion: LocomotionState, speed: number, extra: Partial<HumanoidMotionContext> = {}) {
    const aiming = !!extra.aiming;
    this.pLocomotion = locomotion; this.pStridePhase += speed * dt * 4;
    const pose = computeHumanoidPose({ locomotion, stridePhase: this.pStridePhase, speedNorm: speed / 10.2, turnRate: 0, breathTime: this.elapsed, aiming, recoil: 0, meleeProgress: 0, rollProgress: 0, landCompression: 0, verticalVelocity: 0 });
    this.playerRig.setMotionContext({ locomotion, horizSpeed: speed, forwardNorm: 1, strafeNorm: 0, turnRate: 0, accelLean: 0, aiming, crouching: false, recoil: 0, verticalVelocity: 0, rollProgress: 0, slideProgress: 0, vaultProgress: 0, knockdownProgress: 0, ...extra });
    this.playerRig.applyPose(pose, dt);
    this.playerRig.root.position.set(this.px, this.py, this.pz); this.playerRig.root.rotation.y = this.pHeading; this.playerRig.contactShadow.visible = true;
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
    if (!this.activeVehicle && !this.vehicleEntry) this.assistAim(dt);
    if (this.keys.has('Comma')) this.camYaw += 1.9 * dt;
    if (this.keys.has('Period') || this.keys.has('KeyZ')) this.camYaw -= 1.9 * dt;

    if (this.justPressed.has('KeyE')) this.interact();

    this.stepClosingDoor(dt);
    this.stepActors(dt);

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
    }

    this.managePopulation(dt); this.stepPosts(dt);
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
    this.playerRig.setSeatedPose(v.steerAngle, true, BARS[v.brand]);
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
      v.isSwat ? 'SWAT SQUAD DEPLOYED' : 'POLICE OFFICERS ON FOOT',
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
      if (this.closingDoorVehicle) this.closingDoorVehicle = null;
      this.playerRig.reach[0] = null; this.joinScene(this.playerRig); this.activeVehicle = null; this.playerSirenActive = false;
      this.vehicleEntry = sceneOf(v, 'exit'); this.vehicleEntry.total = 1;
      return;
    }

    const near = this.findNearestVehicle(5.8);
    if (near) {
      this.leaveCover(); this.rightMouseDown = false;
      this.pCrouching = false;
      this.pRollTimer = 0;
      this.pSlideTimer = 0;
      this.pVaultTimer = 0;
      this.vehicleEntry = sceneOf(near, 'approach');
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

    const wantSprint = !(this.rightMouseDown && this.pWeapon !== 'unarmed') && !this.cover && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.pStamina > 5 && moveMag > 0.1;
    if (wantSprint && this.pCrouching) {
      this.pCrouching = false;
    }
    const walking = this.keys.has('AltLeft') || this.keys.has('AltRight');

    if (wantSprint) {
      if (this.elapsed > this.windUntil) this.pStamina = Math.max(0, this.pStamina - 20 * dt);
    } else {
      this.pStamina = Math.min(100, this.pStamina + 18 * dt);
    }

    const armed = this.pWeapon !== 'unarmed', trigger = this.mouseDown || this.keys.has('KeyF');
    if (this.reloading > 0 && (this.reloading -= dt) <= 0) this.fillClip();
    this.aimFocus = trigger && armed ? 0.8 : Math.max(0, this.aimFocus - dt);
    this.updateAim();
    if (this.cover) {
      const held = this.stepCover(dt, moveX, moveZ, moveMag, trigger);
      if (held) {
        if (trigger && this.pFireCooldown <= 0 && armed && (this.peekK > 0.75 || this.blind > 0.7)) this.performPlayerAttack();
        return;
      }
    }

    const curHorizSpeed = Math.hypot(this.pvx, this.pvz);

    if (
      this.justPressed.has('KeyC') &&
      this.pGrounded &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0 &&
      this.pVaultTimer <= 0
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

    const wantAttack = trigger;
    const aiming = armed ? this.rightMouseDown || this.aimFocus > 0 : this.rightMouseDown;

    if (
      wantAttack &&
      this.pFireCooldown <= 0 &&
      this.pRollTimer <= 0 &&
      this.pVaultTimer <= 0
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
      camYaw: armed && aiming && this.cameraMode !== 'eyes' ? this.aimYaw : this.camYaw,
      sprinting: wantSprint,
      walking,
      crouching: this.pCrouching,
      aiming,
      strafe: this.cameraMode === 'eyes',
      inWater: false,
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

    this.pvy -= 22.5 * dt;

    const prevX = this.px;
    const prevZ = this.pz;
    this.px = limitX(this.px + this.pvx * dt);
    this.pz = limitZ(this.pz + this.pvz * dt);
    this.py += this.pvy * dt;

    const col = this.hitWorld(this.px, this.pz, 0.42, this.pvx, this.pvz, this.py);
    this.px = col.x;
    this.pz = col.z;

    const groundY = groundHeightAt(this.px, this.pz);
    if (this.py <= groundY) {
      if (!this.pGrounded && this.pvy < -5) {
        this.pLandCompression = Math.min(1, Math.abs(this.pvy) / 14);
        this.sound.playFootstep(oujda?.surfaceAt(this.px, this.pz) === 'grass' ? 'sand' : 'asphalt');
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

    if (this.pGrounded && horizSpeed > 0.22 && this.pSlideTimer <= 0) {
      const strideLength = this.pCrouching ? 1.05 : 1.38 + (horizSpeed / 10.2) * 0.74;
      this.pStridePhase += (stepDist / strideLength) * Math.PI * 2;

      const stepIndex = Math.floor(this.pStridePhase / Math.PI);
      if (stepIndex !== this.pLastFootStep) {
        this.pLastFootStep = stepIndex;
        if (!this.pCrouching) {
          this.sound.playFootstep(oujda?.surfaceAt(this.px, this.pz) === 'grass' ? 'sand' : 'asphalt');
        }
      }
    }

    if (this.pMeleeTimer > 0) this.pMeleeTimer = Math.max(0, this.pMeleeTimer - dt);

    let locomotion: LocomotionState = 'idle';
    if (this.pVaultTimer > 0) locomotion = 'vault';
    else if (this.pSlideTimer > 0) locomotion = 'slide';
    else if (this.pRollTimer > 0) locomotion = 'roll';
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
      lookPitch: this.camPitch * 0.6,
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
      aimPitch: this.aimPitch,
      crouching: this.pCrouching,
      recoil: this.pRecoil,
      verticalVelocity: this.pvy,
      rollProgress,
      slideProgress,
      vaultProgress,
      knockdownProgress: 0,
    });

    this.playerRig.applyPose(pose, dt);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.contactShadow.visible = true;
    this.playerRig.contactShadow.position.y = Math.max(0.025, groundY - this.py + 0.025);
  }

  private fillClip() { const w = this.pWeapon; if (w === 'unarmed') return; this.reloading = 0; this.pAmmo[w] += this.pClip[w]; if (this.pAmmo[w] <= 0) this.pAmmo[w] = this.pMaxAmmo[w]; const n = Math.min(GUNS[w].clip, this.pAmmo[w]); this.pClip[w] = n; this.pAmmo[w] -= n; this.emitHud(); }
  private reload() { const w = this.pWeapon; if (w === 'unarmed' || this.reloading > 0 || this.activeVehicle || this.pClip[w] >= GUNS[w].clip) return; this.reloading = GUNS[w].reload; this.sound.playDoor('open'); this.emitHud(); }

  /** Where the middle of the screen really points: the first thing beyond the player, and whether the gun itself has a free line to it. */
  private updateAim() {
    const c = this.camera.position, d = this.camera.getWorldDirection(_v3);
    if (this.pWeapon === 'unarmed') { this.aimTargetZone = 'none'; this.aimTargetHp = null; this.aimBlocked = false; this.aimYaw = this.camYaw; this.aimPitch = 0; return; }
    const g = GUNS[this.pWeapon]; this.targets();
    const skip = Math.max(0.1, (this.px - c.x) * d.x + (this.pz - c.z) * d.z + 0.35), ray: Ray = { x: c.x + d.x * skip, y: c.y + d.y * skip, z: c.z + d.z * skip, dx: d.x, dy: d.y, dz: d.z };
    const wall = g.range * clearFraction(ray.x, ray.y, ray.z, ray.x + d.x * g.range, ray.y + d.y * g.range, ray.z + d.z * g.range), h = trace(ray, g.range, wall, this._people, this._cars, groundHeightAt, this.touch ? 0.1 : 0.03);
    this.aimPoint.set(ray.x + d.x * h.t, ray.y + d.y * h.t, ray.z + d.z * h.t);
    const ped = h.kind === 'person' ? this.peds[h.index] : null; this.aimTargetZone = ped ? (h.zone === 'head' ? 'head' : 'body') : 'none'; this.aimTargetHp = ped ? Math.round((ped.hp / ped.maxHp) * 100) : null;
    // the body turns to the point itself, not along the camera: otherwise the gun points past anything close
    const far = Math.max(3.5, h.t), ax = ray.x + d.x * far - this.px, az = ray.z + d.z * far - this.pz, flat = Math.hypot(ax, az), y0 = this.py + (this.pCrouching ? 1.05 : 1.45);
    this.aimYaw = Math.atan2(ax, az); this.aimPitch = Math.max(-1, Math.min(1, Math.atan2(y0 - (ray.y + d.y * far), flat)));
    const sx = this.px + Math.sin(this.aimYaw) * 0.1, sz = this.pz + Math.cos(this.aimYaw) * 0.1; this.aimBlocked = h.t > 1.2 && clearFraction(sx, y0, sz, this.aimPoint.x - d.x * 0.25, this.aimPoint.y - d.y * 0.25, this.aimPoint.z - d.z * 0.25) < 0.99;
  }
  /** The crosshair opens and closes with the real spread, every frame. */
  private drawReticle(dt: number) {
    const w = this.pWeapon, g = w === 'unarmed' ? null : GUNS[w]; this.bloom *= g ? Math.exp(-g.settle * dt) : 0; this.kickP *= Math.exp(-9 * dt); this.kickY *= Math.exp(-9 * dt);
    if (!g || this.activeVehicle) return;
    const px = Math.round(((Math.tan(this.spread(g)) / Math.tan((this.camera.fov * Math.PI) / 360)) * (this.container.clientHeight || 400)) / 2 + 3);
    if (this.reticle && !this.reticle.isConnected) this.reticle = null;
    this.reticle ??= document.getElementById('reticle'); if (!this.reticle) { this.reticleSpread = -1; return; }
    if (px !== this.reticleSpread) { this.reticleSpread = px; this.reticle.style.setProperty('--s', `${px}px`); }
  }
  private spread(g: (typeof GUNS)['pistol']) { return spreadOf(g, { aim: this.cover ? this.peekK * this.aimK : this.aimK, bloom: this.bloom, speed: Math.hypot(this.pvx, this.pvz), crouched: this.pCrouching || (!!this.cover && this.peekK > 0.5), airborne: !this.pGrounded, blind: !!this.cover && this.peekK < 0.5 }); }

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

    const weapon = this.pWeapon, g = GUNS[weapon];
    if (this.reloading > 0) return;
    if (this.pClip[weapon] <= 0) { this.reload(); return; }
    this.pClip[weapon]--; this.pFireCooldown = g.cooldown; this.pRecoil = weapon === 'shotgun' ? 1.35 : 1;
    this.playerRig.triggerMuzzleFlash(); this.sound.playGunshot(g.long);
    this.camTrauma = Math.min(1, this.camTrauma + (weapon === 'shotgun' ? 0.2 : 0.05));
    this.wanted = addWantedHeat(this.wanted, weapon === 'shotgun' ? 20 : weapon === 'carbine' ? 6 : 12);

    // from the camera through the crosshair to whatever is there, then from the gun to that point: a wall in front of the barrel stops the bullet
    const blind = !!this.cover && this.peekK < 0.5, cone = this.spread(g), y0 = this.py + (this.pCrouching ? 1.05 : 1.45) + (blind && this.cover!.low ? 0.25 : 0);
    const out = blind && !this.cover!.low ? 0.6 : 0, from = { x: this.px + (this.cover ? this.cover.tx * this.cover.corner * out : 0), y: blind && this.cover!.low ? Math.max(y0 - 0.1, this.py + this.cover!.top + 0.12) : y0, z: this.pz + (this.cover ? this.cover.tz * this.cover.corner * out : 0) };
    const gx = this.aimPoint.x - from.x, gy = this.aimPoint.y - from.y, gz = this.aimPoint.z - from.z, gl = Math.hypot(gx, gy, gz) || 1, muzzle = this.playerRig.muzzle(_v2); if (muzzle.distanceTo(_v4.set(this.px, this.py + 1.2, this.pz)) > 1.8) muzzle.set(from.x, from.y, from.z);
    const tr = this.tracerLine.geometry.attributes.position as THREE.BufferAttribute, hurt = new Map<number, { dmg: number; zone: 'head' | 'body' | 'legs'; x: number; y: number; z: number }>(), cars = new Map<number, number>();
    this.targets();
    for (let i = 0; i < g.pellets; i++) {
      const [dx, dy, dz] = scatter(gx / gl, gy / gl, gz / gl, cone, Math.random(), Math.random()), ray: Ray = { ...from, dx, dy, dz };
      const wall = g.range * clearFraction(ray.x, ray.y, ray.z, ray.x + dx * g.range, ray.y + dy * g.range, ray.z + dz * g.range), h = trace(ray, g.range, wall, this._people, this._cars, groundHeightAt, this.touch ? 0.1 : 0.03);
      const x = ray.x + dx * h.t, y = ray.y + dy * h.t, z = ray.z + dz * h.t;
      tr.setXYZ(i * 2, muzzle.x, muzzle.y, muzzle.z); tr.setXYZ(i * 2 + 1, x, y, z);
      if (h.kind === 'person') {
        const dmg = g[h.zone] * (1 - 0.45 * Math.min(1, h.t / g.range)), q = hurt.get(h.index); if (q) { q.dmg += dmg; if (h.zone === 'head') q.zone = 'head'; } else hurt.set(h.index, { dmg, zone: h.zone, x, y, z });
      } else if (h.kind === 'car') { cars.set(h.index, (cars.get(h.index) ?? 0) + g.body * 0.55); this.impact(x, y, z, -dx, -dz, 0xfbbf24, g.pellets > 1 ? 2 : 6); }
      else if (h.kind !== 'none') this.impact(x, y, z, -dx, -dz, h.kind === 'wall' ? 0xd6c7a8 : 0xa8a29e, g.pellets > 1 ? 2 : 6);
    }
    tr.needsUpdate = true; this.tracerLine.geometry.setDrawRange(0, g.pellets * 2); this.tracerLine.visible = true; this.tracerTimer = 0.05;

    hurt.forEach((q, i) => this.woundPed(this.peds[i], Math.round(q.dmg), q.zone === 'head', q.x, q.y, q.z, gx / gl, gz / gl, weapon === 'shotgun'));
    cars.forEach((dmg, i) => {
      const v = this.vehicles[i]; if (v.destroyed) return;
      v.health = Math.max(0, v.health - dmg); this.wanted = addWantedHeat(this.wanted, v.isPolice ? 30 : 12);
      if (v.health <= 0) { this.detonateVehicle(v); this.showBanner('VEHICLE DESTROYED', `${v.name.toUpperCase()} Detonated`, 'red', 2.2); }
    });
    // the sights jump and drift back most of the way; the rest has to be pulled down by hand
    const steady = (this.cover ? 0.65 : 1) * (this.pCrouching ? 0.75 : 1) * (this.touch ? 0.6 : 1), up = g.kick * steady, side = (Math.random() - 0.5) * 2 * g.side * steady;
    this.bloom = Math.min(0.06, this.bloom + g.bloom); this.kickP += up; this.kickY += side; this.camPitch = this.tilt(this.camPitch - up * 0.28);
    for (const ped of this.peds) if (Math.hypot(ped.x - this.px, ped.z - this.pz) < 40) this.scare(ped);
    if (this.pClip[weapon] <= 0) this.reload();
  }

  private impact(x: number, y: number, z: number, nx: number, nz: number, color: number, n: number) {
    for (let i = 0; i < n; i++) this.spawnParticle(x, y, z, nx * 2 + (Math.random() - 0.5) * 3, 0.8 + Math.random() * 2.2, nz * 2 + (Math.random() - 0.5) * 3, 0.1 + Math.random() * 0.1, 0.32, color);
  }
  private woundPed(ped: PedEntity, dmg: number, head: boolean, x: number, y: number, z: number, dx: number, dz: number, push: boolean) {
    if (!ped || ped.koTimer > 0) return;
    ped.hp = Math.max(0, ped.hp - dmg); ped.fleeing = true; ped.rig.triggerHitFlinch(head ? -0.55 : -0.35);
    if (push) { ped.x += dx * 0.5; ped.z += dz * 0.5; }
    this.hitstopTimer = head ? 0.04 : 0.016; this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 65 : 30);
    this.hitFeedback = { zone: head ? 'head' : 'body', damage: dmg, seq: ++this.hitSeq, down: ped.hp <= 0 }; this.hitFeedbackTimer = head || ped.hp <= 0 ? 0.7 : 0.32; this.aimTargetHp = Math.round((ped.hp / ped.maxHp) * 100);
    if (head) this.sound.playChime('checkpoint');
    for (let i = 0; i < (head ? 9 : 5); i++) this.spawnParticle(x, y, z, dx * 2 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, dz * 2 + (Math.random() - 0.5) * 3, 0.09, 0.35, 0x991b1b);
    if (ped.hp <= 0) {
      ped.koTimer = 14; ped.knockdownProgress = 0.05; this.pCash += head ? (ped.isPolice ? 750 : 300) : ped.isPolice ? 500 : 150; this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
      if (head) this.showBanner(`HEADSHOT · -${dmg}`, 'One-Tap Elimination', 'red', 1.6);
    }
    this.emitHud();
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

      v.x = limitX(v.x + v.vx * dt);
      v.z = limitZ(v.z + v.vz * dt);
      const minY = groundHeightAt(v.x, v.z);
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

      v.x = limitX(v.x + v.vx * dt);
      v.z = limitZ(v.z + v.vz * dt);

      const groundY = groundHeightAt(v.x, v.z);
      const prevGroundY = groundHeightAt(prevX, prevZ);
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
              this.showBanner(`STUNT JUMP · ${jumpDist}M`, `+${bonus.toLocaleString()} DH Airtime Bonus`, 'gold', 3.0);
              this.sound.playChime('mission');
              this.saveProgress();
            }
          }
          this.stuntAirTimer = 0;
          this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.45, Math.abs(v.vy) * 0.025));
          v.vy = 0;
        }
      }

      const col = collideCar(v);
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
    const groundAtV = groundHeightAt(v.x, v.z);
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
        this.policeDispatchText = '10-31 CITATION · POLICE PATROL UNITS RESPONDING';
      } else if (stars === 2) {
        this.policeDispatchText = '10-80 ACTIVE PURSUIT · INTERCEPTORS EN ROUTE';
      } else if (stars === 3) {
        this.policeDispatchText = 'CODE 3 TACTICAL · SWAT G-UNITS & ROADBLOCKS AUTHORIZED';
        this.showBanner('★★★ TACTICAL RESPONSE', 'Armored SWAT G-Units & Avenue Roadblocks Deployed', 'red', 3.0);
      } else if (stars === 4) {
        this.policeDispatchText = 'CODE RED · HEAVY SWAT CARBINE TEAMS DEPLOYED';
        this.showBanner('★★★★ SWAT STRIKE TEAMS', '150-HP Armored Carbine Operators Incoming', 'red', 3.0);
      } else if (stars >= 5) {
        this.policeDispatchText = 'CITYWIDE LOCKDOWN · POLICE AIR ONE HELICOPTER INBOUND';
        this.showBanner('★★★★★ FULL LOCKDOWN', 'Police Air One Searchlight Helicopter Deployed!', 'red', 3.4);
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
    return this.roads.signal(this.roads.end(t.d), dx, dz, this.elapsed);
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
    const col = collideCar(v);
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
      if (p.post || (p.isPolice && this.wanted.stars > 0 && dist < 260)) continue;
      if ((fresh || dist > 125 || p.stuckTime > 9) && placed < (fresh ? 99 : 5)) { this.placePed(p, fx, fz, fresh ? 7 : 42, fresh ? 90 : 118, fresh); placed++; }
    }
  }

  private takeParked(c: ParkedCar): VehicleEntity {
    this.parked!.setTaken(c, true);
    const v = this.addVehicle({ id: `parked_${Math.round(c.x * 10)}_${Math.round(c.z * 10)}`, brand: c.brand, color: c.color, x: c.x, z: c.z, heading: c.yaw });
    v.parkedCar = c; this.vehicles.push(v);
    return v;
  }

  // ------------------------------------------------------------------ shops and homes
  private postTimer = 0; private robTime = 0; private windUntil = 0;
  private readonly robbed = new Map<number, number>();
  private readonly _at = { x: 0, z: 0 };

  /** What the player can do with the building they stand at: open its door, buy something. */
  private placeAction(): { kind: 'door' | 'buy' | 'locked'; i: number; text: string } | null {
    const I = oujda?.interiors; if (!I || this.activeVehicle || this.vehicleEntry) return null;
    const i = I.at(this.px, this.pz), q = i < 0 ? null : I.info(i)!;
    if (q && !q.home) {
      const l = I.toLocal(i, this.px, this.pz, this._at), t = TRADE[I.room[i]], keeper = this.peds.find((p) => p.post?.id === i * 8);
      if (!keeper || keeper.koTimer > 0 || keeper.cowerTimer > 0 || keeper.handsUpTimer > 0 || Math.hypot(l.x - q.spot[0], l.z - q.spot[1]) > 1.3) return null;
      return { kind: 'buy', i, text: `[E] Buy ${t.item} · ${t.price} DH` };
    }
    const d = I.doorNear(this.px, this.pz); if (d < 0) return null;
    return I.room[d] === 255 ? { kind: 'locked', i: d, text: 'Nobody home' } : { kind: 'door', i: d, text: I.doors.get(d)?.open ? '[E] Close the door' : '[E] Open the door' };
  }

  private interact() {
    const here = this.placeAction(), I = oujda?.interiors;
    if (!here || !I || (here.kind === 'locked' && this.findNearestVehicle(5.4))) { this.handleVehicleToggle(); return; }
    if (here.kind === 'locked') { this.sound.playChime('melee'); return; }
    if (here.kind === 'door') { I.toggle(here.i); this.sound.playDoor(I.doors.get(here.i)?.open ? 'open' : 'close'); this.emitHud(); return; }
    const t = TRADE[I.room[here.i]];
    if (this.pCash < t.price) { this.showBanner('MA KAFYACH', `${t.item} costs ${t.price} DH`, 'red', 1.8); return; }
    this.pCash -= t.price; this.sound.playChime('pickup');
    if (t.heal) this.pHealth = Math.min(this.pMaxHealth, this.pHealth + t.heal);
    if (t.armor) this.pArmor = Math.min(100, this.pArmor + t.armor);
    if (t.run) { this.windUntil = this.elapsed + t.run; this.pStamina = 100; }
    if (t.lose) for (let k = 0; k < t.lose && this.wanted.stars > 0 && !this.seenByPolice(); k++) this.wanted = dropWantedStar(this.wanted);
    this.showBanner(t.say.toUpperCase(), I.room[here.i] === 8 ? NEWS[Math.floor(Math.random() * NEWS.length)] : `-${t.price} DH · ${t.item}`, 'gold', 2.4); this.emitHud();
  }
  private seenByPolice() { return this.peds.some((p) => p.isPolice && p.koTimer <= 0 && Math.hypot(p.x - this.px, p.z - this.pz) < 45 && clearFraction(p.x, p.y + 1.5, p.z, this.px, this.py + 1.3, this.pz) >= 1); }

  /** Shopkeepers stand behind the counters near the player and families sit in the houses that are open. They are borrowed from the street. */
  private stepPosts(dt: number) {
    const I = oujda?.interiors; if (!I) return;
    const i = this.activeVehicle ? -1 : I.at(this.px, this.pz), till = i >= 0 && !I.info(i)!.home ? this.peds.find((p) => p.post?.id === i * 8) : undefined;
    if (till && till.handsUpTimer > 0 && this.rightMouseDown && (this.robbed.get(i) ?? 0) < this.elapsed) {
      this.robTime += dt;
      if (this.robTime > 2.2) { const loot = 250 + Math.floor(Math.random() * 14) * 50; this.robTime = 0; this.robbed.set(i, this.elapsed + 420); this.pCash += loot; this.wanted = addWantedHeat(this.wanted, 60); this.sound.playChime('checkpoint'); this.showBanner('L KISSA KHAWYA', `+${loot} DH · Police are on the way`, 'red', 2.6); this.emitHud(); }
    } else this.robTime = 0;
    this.postTimer -= dt; if (this.postTimer > 0) return; this.postTimer = 0.3;
    const fx = this.activeVehicle?.x ?? this.px, fz = this.activeVehicle?.z ?? this.pz, want: { id: number; x: number; z: number; heading: number; sit: boolean; d: number }[] = [];
    if (!this.activeVehicle || Math.abs(this.activeVehicle.speed) < 9) for (const k of I.near) {
      const q = I.info(k); if (!q || I.depth[k] < 88 || (q.home && !I.doors.has(k))) continue;
      (q.home ? q.people : q.keeper ? [[...q.keeper, 0]] : []).forEach(([x, z, yaw, sit], n) => { I.toWorld(k, x, z, this._at); const d = Math.hypot(this._at.x - fx, this._at.z - fz); if (d < 17) want.push({ id: k * 8 + n, x: this._at.x, z: this._at.z, heading: I.heading(k, yaw), sit: !!sit, d: q.home ? d * 0.3 : d }); });
    }
    want.sort((a, b) => a.d - b.d); want.length = Math.min(want.length, Math.max(2, Math.round(this.quality.peds * 0.3)));
    const ids = new Set(want.map((w) => w.id));
    for (const p of this.peds) if (p.post && !ids.has(p.post.id) && Math.hypot(p.x - fx, p.z - fz) > 19) { p.post = null; this.placePed(p, fx, fz, 42, 118, false); }
    for (const w of want) {
      if (this.peds.some((p) => p.post?.id === w.id)) continue;
      let best: PedEntity | null = null, far = -Infinity; const shop = I.room[w.id >> 3];
      // the doctor belongs into the pharmacy, people in work clothes into the hardware shop: elsewhere only when nobody else is around
      const suits = (c: string) => (c === 'aicha' ? (shop === 2 ? 400 : -400) : c === 'rachid' || c === 'anas' ? (shop === 11 ? 400 : -400) : 0);
      for (const p of this.peds) { if (p.post || p.isPolice || p.koTimer > 0 || p.id.includes('_exit_')) continue; const d = Math.hypot(p.x - fx, p.z - fz); const k = d + suits(p.rig.cast); if (d > 12 && k > far && !(d < 90 && this.inView(p.x, p.z, p.y))) { far = k; best = p; } }
      if (!best) break;
      Object.assign(best, { x: w.x, z: w.z, heading: w.heading, post: { id: w.id, x: w.x, z: w.z, heading: w.heading, sit: w.sit }, fleeing: false, stayTimer: 0, cowerTimer: 0, handsUpTimer: 0, stuckTime: 0, koTimer: 0, knockdownProgress: 0, hp: best.maxHp, baseActivity: 'none', track: null }); best.y = groundHeightAt(w.x, w.z);
    }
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
      if (dist < minD || dist > maxD || (oujda && oujda.solids.heightAt(q.x, q.z) > 0)) continue;
      if (!anyView && dist < 95 && this.inView(q.x, q.z, groundHeightAt(q.x, q.z))) continue;
      if (idle && oujda && e.speed > 6 && oujda.surfaceAt(q.x, q.z) === 'road') continue;      // nobody chats in the middle of a crossing
      const along = Math.atan2(q.dx, q.dz), toRoad = Math.atan2(q.dz, -q.dx);
      put(q.x, q.z, along); p.side = side; p.track = { d, s, next: -1 };
      if (!idle) { p.baseActivity = act < 0.12 ? 'phone' : act < 0.22 ? 'call' : act < 0.36 && !p.isPolice ? 'carry' : 'none'; return; }
      p.stayTimer = 30 + Math.random() * 60;
      if (act < 0.5 && oujda) {                               // back against a wall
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
    return e.speed <= 6 ? (Math.random() - 0.3) * (e.width / 2 - 0.8) : e.width / 2 + 1.55 + Math.random() * 0.6;
  }

  /** Bystander reaction to gunfire, explosions or a car coming at them. */
  private scare(p: PedEntity) {
    if (p.isPolice || p.fleeing || p.cowerTimer > 0 || p.koTimer > 0) return;
    p.stayTimer = 0; p.baseActivity = 'none'; p.handsUpTimer = 0; p.track = null;
    if (p.post || Math.random() < 0.3) p.cowerTimer = 5 + Math.random() * 5; else p.fleeing = true;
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
    if (p.cowerTimer > 0) { p.cowerTimer -= dt; activity = 'cower'; if (p.cowerTimer <= 0 && distPlayer < 25 && !p.post) p.fleeing = true; }
    else if (p.handsUpTimer > 0) { p.handsUpTimer -= dt; activity = 'handsup'; want = Math.atan2(focusX - p.x, focusZ - p.z); if (p.handsUpTimer <= 0) { if (p.post) p.cowerTimer = 6; else p.fleeing = true; } }
    else if (p.fleeing) {
      speed = 5.4 + p.speed * 0.6; p.track = null;
      if (p.stuckTime <= 0) want = lerpAngle(p.heading, Math.atan2(p.x - focusX, p.z - focusZ), Math.min(1, 2.5 * dt)); else p.stuckTime = Math.max(0, p.stuckTime - dt);
      if (distPlayer > 62) p.fleeing = false;
    } else if (p.post) {
      activity = p.post.sit ? 'sit' : 'none'; if (!p.post.sit) want = distPlayer < 3.6 ? Math.atan2(focusX - p.x, focusZ - p.z) : p.post.heading;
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
    const d = p.heading - p.rig.root.rotation.y, turn = Math.max(-3, Math.min(3, Math.atan2(Math.sin(d), Math.cos(d)) / Math.max(dt, 0.004)));
    p.rig.root.position.set(p.x, p.y, p.z); p.rig.root.rotation.y = p.heading;
    if (dist > this.quality.people.far || (!p.seen && dist > 4)) { p.stridePhase += dt; return; }
    const [half, quarter] = this.quality.people.pace, every = dist > quarter ? 4 : dist > half ? 2 : 1;                         // far people animate at a lower rate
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
        this.playerRig.setSeatedPose(v.steerAngle, true, BARS[v.brand]);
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
      // people behind a windscreen move now and then, not sixty times a second
      if (v.seen && far < this.quality.drivers && (far < 9 || (this.drawn + v.halfL * 97 | 0) % 6 === 0)) { v.driverRig?.setSeatedPose(v.steerAngle, true, BARS[v.brand]); v.passengerRig?.setSeatedPose(v.steerAngle, false); }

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

        v.x = limitX(v.x + v.vx * dt);
        v.z = limitZ(v.z + v.vz * dt);

        const col = collideCar(v);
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

        v.x = limitX(v.x + v.vx * dt);
        v.z = limitZ(v.z + v.vz * dt);

        const col = collideCar(v);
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
            if (distPlayer < 38 && (this.activeVehicle ? clearFraction(ped.x, ped.y + 1.4, ped.z, focusX, this.py + 1.2, focusZ) >= 1 : Math.random() < this.exposed(ped.x, ped.y + 1.4, ped.z))) {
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
    return collideWorld(x, z, r, vx, vz, y);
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

          a.x = limitX(a.x);
          a.z = limitZ(a.z);
          b.x = limitX(b.x);
          b.z = limitZ(b.z);

          const colA = collideCar(a);
          if (colA.hit) {
            a.x = colA.x;
            a.z = colA.z;
          }
          const colB = collideCar(b);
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
      if (!this.activeVehicle && !enteringThisCar && this.coverCar !== v && this.pVaultTimer <= 0 && Math.abs(this.py - v.y) < 1.85) {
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
      const slope = v.grounded && Math.hypot(v.x - this.px, v.z - this.pz) < 160 ? -Math.atan2(groundHeightAt(v.x + fx, v.z + fz) - groundHeightAt(v.x - fx, v.z - fz), v.halfL * 1.2) : 0;
      v.rig.root.rotation.x += (Math.max(-0.5, Math.min(0.5, slope)) - v.rig.root.rotation.x) * 0.25;
      v.rig.bodyGroup.rotation.x = v.bodyPitch + damageSag;
      v.rig.bodyGroup.rotation.z = v.bodyRoll + damageSag * 0.65;
      const groundAtV = groundHeightAt(v.x, v.z);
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
      this.showBanner('PURSUIT EVADED', '+3,500 DH Clean Getaway Bonus', 'cyan', 3.0);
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
          `${this.activeMission.title} · +${reward.toLocaleString()} DH`,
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
    this.drawReticle(dt); this.lookInside(dt);
    if (this.cameraMode === 'eyes') { this.updateEyes(dt); return; }
    if (!this.activeVehicle) { this.updateFootCamera(dt); return; }
    this.footTime = 0; this.aimK = 0;
    const inCar = Boolean(this.activeVehicle);
    const isHeli = this.activeVehicle?.kind === 'helicopter';
    const speed = this.activeVehicle ? Math.abs(this.activeVehicle.speed) : Math.hypot(this.pvx, this.pvz);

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

    const k = this.mouseAimLocked ? 18 : 11;
    const alpha = 1 - Math.exp(-k * dt);
    this.camPos.x += (desiredX - this.camPos.x) * alpha;
    this.camPos.y += (desiredY - this.camPos.y) * alpha;
    this.camPos.z += (desiredZ - this.camPos.z) * alpha;
    {
      // never look through a building: pull in front of the wall
      const free = clearFraction(tx, ty + 0.3, tz, this.camPos.x, this.camPos.y, this.camPos.z);
      if (free < 1) {
        const f = Math.max(0.12, free - 0.35 / Math.max(1, Math.hypot(this.camPos.x - tx, this.camPos.z - tz)));
        this.camPos.set(tx + (this.camPos.x - tx) * f, ty + 0.3 + (this.camPos.y - ty - 0.3) * f, tz + (this.camPos.z - tz) * f);
      }
    }

    const lookForward = !inCar ? 12 : 2.5;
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

  private readonly eyes: Eyes = { yaw: 0, pitch: 0, swingX: 0, swingY: 0 }; private eyeCar = 0; private eyeYaw = 0; private eyePitch = 0; private eyeRoll = 0;
  private setNear(near: number) { if (this.camera.near !== near) { this.camera.near = near; this.camera.updateProjectionMatrix(); } }
  private clock() { const m = Math.floor(this.worldClockMinutes); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  private readonly cockpit = new Cockpit(); private insideCar: VehicleEntity | null = null; private radar: HTMLCanvasElement | null = null;
  /** The driver's car shows its inside while it is seen from the driver's seat. */
  private lookInside(dt: number) {
    const seq = this.vehicleEntry, v = this.cameraMode === 'eyes' ? this.activeVehicle ?? (seq && seq.phase !== 'approach' ? seq.vehicle : null) : null;
    if (v !== this.insideCar) {
      this.insideCar?.rig.setInside(false); this.cockpit.unmount(); this.insideCar = v;
      if (v && v.kind !== 'moto') this.cockpit.mount(v.rig.bodyGroup, VEHICLE_SPECS[v.brand]);
    }
    if (!v || !this.cockpit.ready) return;
    const c = this.camera.position, side = Math.abs((c.x - v.x) * Math.cos(v.heading) - (c.z - v.z) * Math.sin(v.heading));
    const inside = !!this.activeVehicle || side < (v.kind === 'helicopter' ? 1.05 : v.halfW) - 0.22; v.rig.setInside(inside); this.cockpit.root.visible = inside; if (this.radar && !this.radar.isConnected) this.radar = null; this.radar ??= document.querySelector<HTMLCanvasElement>('canvas[data-radar]');
    this.cockpit.update(dt, { speed: v.speed, rpm: v.rpmRatio, steer: v.steerAngle, station: this.sound.getRadioStation(), time: this.clock(), radar: this.radar });
  }
  private eyesOff() { this.lookInside(0); this.playerRig.eyes = null; this.setNear(0.3); }
  /** Before the player is posed: tells the body where the eyes look. */
  private aimEyes(dt: number) {
    if (this.cameraMode !== 'eyes') { if (this.playerRig.eyes) this.eyesOff(); return; }
    const e = this.eyes, v = this.activeVehicle, dy = turnTo(this.eyeYaw, this.camYaw), dp = this.camPitch - this.eyePitch, k = 1 - Math.exp(-10 * dt);
    this.eyeYaw = this.camYaw; this.eyePitch = this.camPitch;
    e.swingX += ((Math.abs(dy) < 0.5 ? (dy / Math.max(dt, 1e-3)) * 0.011 : 0) - e.swingX) * k; e.swingY += ((dp / Math.max(dt, 1e-3)) * 0.008 - e.swingY) * k;
    e.yaw = turnTo(v ? v.heading : this.playerRig.root.rotation.y, this.camYaw + this.kickY); e.pitch = this.camPitch - this.kickP; this.playerRig.eyes = e;
  }
  private coverTurn = 0;
  /** Through the player's own eyes, on foot, in every car scene and behind the wheel. */
  private updateEyes(dt: number) {
    const v = this.activeVehicle, seq = this.vehicleEntry, rig = this.playerRig, cam = this.camera, c = this.cover, armed = this.pWeapon !== 'unarmed', g = armed ? GUNS[this.pWeapon as 'pistol'] : null, speed = Math.hypot(this.pvx, this.pvz);
    if (!rig.eyes) this.aimEyes(dt);
    this.setNear(0.06); this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9);
    if (v) {                                                       // the head turns with the car
      const d = turnTo(this.eyeCar, v.heading); if (Math.abs(d) < 0.4) this.camYaw += d;
      if (this.sinceLook > 1.2 && Math.abs(v.speed) > 2) { const k = 1 - Math.exp(-3 * dt); this.camYaw += turnTo(this.camYaw, v.heading) * k; this.camPitch += (0.06 - this.camPitch) * k; }
      this.eyeCar = v.heading;
    } else if (seq && this.sinceLook > 0.5 && seq.phase !== 'approach') {   // look at what the hands are doing
      const car = seq.vehicle, t = seq.phase === 'enter' || seq.phase === 'exit' ? null : seq.victim ? seq.victim.joint('Head', _v2) : _v2.set(car.rig.driverSeat.position.x, 0, car.rig.driverSeat.position.z).applyAxisAngle(_up, car.heading).add(_v4.set(car.x, car.y + 1, car.z));
      const e = rig.eye(_v4), yaw = t ? Math.atan2(t.x - e.x, t.z - e.z) : seq.phase === 'enter' ? car.heading : rig.root.rotation.y, pitch = t ? Math.atan2(e.y - t.y, Math.hypot(t.x - e.x, t.z - e.z)) : 0.12, k = 1 - Math.exp(-(seq.phase === 'enter' ? 5 : 7) * dt);
      this.camYaw += turnTo(this.camYaw, yaw) * k; this.camPitch += (this.tilt(pitch * 0.85) - this.camPitch) * k; this.eyeCar = car.heading;
    }
    const aim = this.rightMouseDown && !seq && !v && g ? 1 : 0; this.aimK += (aim - this.aimK) * (1 - Math.exp(-14 * dt));
    const fov = v ? 62 + Math.min(10, Math.abs(v.speed) * 0.16) : THREE.MathUtils.lerp(68 + (speed > 6 ? 5 : 0), g ? g.fov + 9 : 60, this.aimK);
    if (Math.abs(cam.fov - fov) > 0.03) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-(aim ? 15 : 8) * dt)); cam.updateProjectionMatrix(); }
    const p = rig.eye(_eye), shake = this.camTrauma * this.camTrauma * 0.05;
    if (!v) {
      if (c?.low && this.peekK < 0.6) p.y = Math.max(p.y, Math.min(p.y + 0.4, this.py + c.top + 0.16));
      p.y = Math.max(p.y, groundHeightAt(p.x, p.z) + 0.22);
      if (!seq && !c) { const k = clearFraction(this.px, p.y, this.pz, p.x + (p.x - this.px) * 0.8, p.y, p.z + (p.z - this.pz) * 0.8); if (k < 1) { const s = Math.max(0, k * 1.8 - 0.35); p.x = this.px + (p.x - this.px) * Math.min(1, s); p.z = this.pz + (p.z - this.pz) * Math.min(1, s); } }
    }
    const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw), side = v ? 0 : (this.pvx * rx + this.pvz * rz) * 0.0035, lean = c && this.peek === 'corner' ? Math.sign(this.peekStep.x * rx + this.peekStep.z * rz) * 0.1 * this.peekK : 0;
    this.eyeRoll += ((v ? Math.max(-0.05, Math.min(0.05, v.steerAngle * Math.min(1, Math.abs(v.speed) / 20) * 0.09)) : lean + side) - this.eyeRoll) * (1 - Math.exp(-7 * dt));
    // back against a tall wall: nobody stares into the bricks, the head turns along the wall to the open side until he leans out
    let glance = 0;
    if (c && !c.low && !v) { const wall = Math.atan2(-c.nx, -c.nz), rel = turnTo(wall, this.camYaw), way = c.corner || c.side, open = Math.sign(turnTo(wall, Math.atan2(c.tx * way, c.tz * way))) || 1, to = open * 1.5 + rel * 0.25; if (Math.abs(rel) < 1.35) glance = (to - rel) * (1 - this.peekK); }
    this.coverTurn += (glance - this.coverTurn) * (1 - Math.exp(-(this.peekK > 0.05 ? 16 : 6) * dt));
    cam.position.set(p.x + (Math.random() - 0.5) * shake, p.y + (Math.random() - 0.5) * shake, p.z);
    _eyeQ.setFromEuler(_eyeE.set(-(this.camPitch - this.kickP), (v ? turnTo(v.heading, this.camYaw) : this.camYaw + this.coverTurn) + this.kickY + Math.PI, -this.eyeRoll, 'YXZ'));
    if (v) cam.quaternion.copy(rig.root.getWorldQuaternion(_eyeQ2)).multiply(_eyeQ); else cam.quaternion.copy(_eyeQ);
    this.camPos.copy(p); this.camLook.copy(p).add(cam.getWorldDirection(_v4).multiplyScalar(12)); this.camPivot.set(this.px, this.py + 1.5, this.pz); this.footTime = 1;
  }

  /** Behind the shoulder. The direction is exactly where the mouse or thumb points, without any lag; only the position is softened. */
  private updateFootCamera(dt: number) {
    const armed = this.pWeapon !== 'unarmed', g = armed ? GUNS[this.pWeapon as 'pistol'] : null, scene = this.vehicleEntry, c = this.cover, speed = Math.hypot(this.pvx, this.pvz);
    if (scene?.phase === 'enter' && this.sinceLook > 0.6) this.camYaw = lerpAngle(this.camYaw, scene.vehicle.heading, 1 - Math.exp(-3.5 * dt));
    const aim = this.rightMouseDown && !scene ? 1 : 0; this.aimK += (aim - this.aimK) * (1 - Math.exp(-15 * dt)); const k = this.aimK;
    const fov = THREE.MathUtils.lerp(58 + (speed > 7.5 ? 5 : 0), g ? g.fov : 46, k);
    if (Math.abs(this.camera.fov - fov) > 0.03) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-(aim ? 16 : 8) * dt)); this.camera.updateProjectionMatrix(); }
    // in cover the view moves to the side that is open
    let side = this.shoulder; const rx = -Math.cos(this.camYaw), rz = Math.sin(this.camYaw);
    if (c) { const way = (c.corner || c.side) * (c.tx * rx + c.tz * rz); if (Math.abs(way) > 0.25) side = way > 0 ? 1 : -1; }
    this.camSide += (side - this.camSide) * (1 - Math.exp(-7 * dt));
    const low = c ? (c.low ? (this.peek === 'over' ? 0.42 * (1 - this.peekK) : 0.42) : 0) : this.pCrouching || this.pSlideTimer > 0 ? 0.36 : 0;
    this.camDrop += (low - this.camDrop) * (1 - Math.exp(-9 * dt));
    const f = 1 - Math.exp(-(c || k > 0.5 ? 20 : 15) * dt), P = this.camPivot, ty = this.py + 1.5 - this.camDrop;
    if (Math.hypot(P.x - this.px, P.z - this.pz) > 6) P.set(this.px, ty, this.pz);
    P.x += (this.px - P.x) * f; P.z += (this.pz - P.z) * f; P.y += (ty - P.y) * (1 - Math.exp(-12 * dt));
    const yaw = this.camYaw + this.kickY, pitch = this.camPitch - this.kickP, cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = -Math.sin(pitch), dz = Math.cos(yaw) * cp;
    const wide = THREE.MathUtils.lerp(c ? 0.62 : 0.42, 0.56, k) * this.camSide, dist = THREE.MathUtils.lerp(scene ? 4 : c ? 3 : this.cameraMode === 'cinematic' ? 5 : 3.5, g?.long ? 1.55 : 1.7, k), high = THREE.MathUtils.lerp(0.3, 0.12, k);
    // first sideways to the shoulder, then back: neither step may go through a wall
    const s = Math.min(1, Math.max(0, clearFraction(P.x, P.y + high, P.z, P.x + rx * wide * 1.5, P.y + high, P.z + rz * wide * 1.5) * 1.5 - 0.25 / Math.max(0.3, Math.abs(wide)))), ox = P.x + rx * wide * s, oz = P.z + rz * wide * s, oy = P.y + high;
    let far = dist * Math.max(0.1, Math.min(1, clearFraction(ox, oy, oz, ox - dx * (dist + 0.3), oy - dy * (dist + 0.3), oz - dz * (dist + 0.3)) * ((dist + 0.3) / dist) - 0.3 / dist));
    for (let i = 0; i < 3; i++) { const floor = groundHeightAt(ox - dx * far, oz - dz * far) + 0.25; if (oy - dy * far >= floor) break; far = Math.max(0.35, dy > 0.01 ? Math.min(far, (oy - floor) / dy) : far * 0.7); }
    this.camFar += (far - this.camFar) * (far < this.camFar ? 1 - Math.exp(-30 * dt) : 1 - Math.exp(-6 * dt));
    const x = ox - dx * this.camFar, y = oy - dy * this.camFar, z = oz - dz * this.camFar;
    // just out of a car or respawned: glide over from where the camera was
    this.footTime += dt; const blend = Math.min(1, this.footTime / 0.55), e = blend >= 1 ? 1 : 1 - Math.exp(-(4 + 20 * blend) * dt);
    this.camPos.x += (x - this.camPos.x) * e; this.camPos.y += (y - this.camPos.y) * e; this.camPos.z += (z - this.camPos.z) * e;
    _v4.set(x + dx * 12, y + dy * 12, z + dz * 12); this.camLook.lerp(_v4, e);
    this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9); const shake = this.camTrauma * this.camTrauma * 0.5;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * shake, this.camPos.y + (Math.random() - 0.5) * shake, this.camPos.z); this.camera.lookAt(this.camLook);
  }
  private camSide = 1; private camDrop = 0; private camFar = 3.5; private readonly camPivot = new THREE.Vector3();

  private emitHud() {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const district = getDistrictAt(focusX, focusZ);


    let interactPrompt: string | null = null;
    if (!this.activeVehicle && !this.vehicleEntry) {
      const near = this.findNearestVehicle(5.4);
      if (near) {
        interactPrompt = near.kind === 'helicopter' ? `[E] Fly ${near.name}` : `[E] Drive ${near.name}`;
      }
      const here = this.placeAction(); if (here && (here.kind !== 'locked' || !near)) interactPrompt = here.text;
    }

    // somewhere to hide, offered when it could matter
    const wantsCover = !this.activeVehicle && !this.vehicleEntry && !this.cover && (this.wanted.stars > 0 || this.rightMouseDown || (this.touch && this.pWeapon !== 'unarmed'));
    this.coverNear = wantsCover ? findCover(this.coverWorld, this.px, this.pz, Math.sin(this.camYaw), Math.cos(this.camYaw), 2.3) : null;

    let customsPrompt: string | null = null;
    const nearCustoms = this.findNearestGarage(11.5);
    if (nearCustoms) {
      customsPrompt = `[B] ${nearCustoms.name} · Repair & Respray (500 DH)`;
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
    for (const g of garages()) blips.push({ x: g.x, z: g.z, kind: 'customs' });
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
      clockText: this.clock(),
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
      ammo: this.pClip[this.pWeapon],
      maxAmmo: this.pAmmo[this.pWeapon],
      reloading: this.reloading > 0,
      aiming: this.rightMouseDown || this.aimFocus > 0 || this.blind > 0.3,
      aimHeld: this.rightMouseDown,
      aimBlocked: this.aimBlocked && !this.cover,
      inCover: !!this.cover,
      canCover: !!this.coverNear,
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
    this.cockpit.dispose();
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