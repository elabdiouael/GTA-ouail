# Project: Gta-main
_llm_extractor v3.0 · 2026-12-30 11:29 · 11 files · ~5,200 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** React 19, Express, Three.js, Tailwind, TypeScript, Vite
**Files:** ts 12, tsx 7, json 4, bash 1, md 1, html 1, yaml 1, css 1
**Manifests:**
- `package.json` — scripts: dev=`vite --port=3000 --host=0.0.0.0` | build=`vite build` | preview=`vite preview` | clean=`rm -rf dist server.js` | lint=`tsc --noEmit` · deps: @google/genai@2.4.0, @tailwindcss/vite@4.3.3, @types/three@0.188.0, @vitejs/plugin-react@6.1.1, dotenv@17.2.3, express@4.21.2, lucide-react@0.546.0, react@19.0.1, react-dom@19.0.1, three@0.188.0, vite@8.3.0 · devDeps: @types/node, @types/react, @types/react-dom, autoprefixer, esbuild, tailwindcss, tsx, typescript, @types/express

## Structure
```
Gta-main/
  .github/workflows/
    ai-context-map.yml
  src/
    components/
      GraphicsDrawer.tsx [sig]
      MinimapRadar.tsx [sig]
      StatusModal.tsx [sig]
      TitleScreen.tsx [sig]
      GameHud.tsx [omitted]
    game/
      vehicleModels.ts [sig]
      … +10 files omitted
    App.tsx [sig]
    index.css
    main.tsx
  index.html
  vite.config.ts [sig]
  … +6 files omitted
```

## Files

### index.html
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <title>GTA VII: Solaris</title>
    <meta name="description" content="An expansive 3D open-world action sandbox set across six coastal districts of Solaris Bay, featuring articulated procedural character animations, drivable supercars and helicopters, dynamic day/night cycles, AI traffic, and police pursuits." />
    <meta property="og:title" content="GTA VII: Solaris" />
    <meta property="og:description" content="Explore the six coastal districts of Solaris Bay in 3D with ultra-fluid procedural animations, supercars, helicopters, and dynamic police chases." />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,700;1,800&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  </head>
  <body data-state="title" class="bg-[#0b0e14] text-white overflow-hidden select-none">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

### vite.config.ts · signatures only
```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => { … });
```

### .github/workflows/ai-context-map.yml
```yaml
name: Update AI Context Map

on:
  push:
    paths-ignore:
      - '.context/PROJECT_MAP.md'

permissions:
  contents: write

jobs:
  update-map:
    runs-on: ubuntu-latest
    if: "!contains(github.event.head_commit.message, '[skip ci]')"
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - name: Regenerate .context/PROJECT_MAP.md
        run: |
          if [ ! -f "scripts/llm_extractor.py" ]; then exit 0; fi
          mkdir -p .context
          python - "skeleton" "15000" "scripts/llm_extractor.py" << 'PYEOF'
          import re, subprocess, sys
          from pathlib import Path

          mode, max_tokens, excl = sys.argv[1], sys.argv[2], sys.argv[3]
          out = Path(".context/PROJECT_MAP.md")
          tmp = Path(".context/PROJECT_MAP.tmp.md")
          cmd = [sys.executable, "scripts/llm_extractor.py", ".", "-m", mode, "-t", max_tokens, "-o", str(tmp)]
          if excl:
              cmd += ["--exclude", excl]
          try:
              res = subprocess.run(cmd)
              if res.returncode == 0 and tmp.is_file():
                  strip_ts = lambda s: re.sub(r"^_llm_extractor .*_$", "", s, count=1, flags=re.M)
                  new_txt = tmp.read_text(encoding="utf-8", errors="ignore")
                  old_txt = out.read_text(encoding="utf-8", errors="ignore") if out.is_file() else ""
                  if strip_ts(new_txt) != strip_ts(old_txt):
                      out.write_text(new_txt, encoding="utf-8", newline="\n")
          finally:
              tmp.unlink(missing_ok=True)
          PYEOF
      - name: Commit updated map
        run: |
          if [ -n "$(git status --porcelain .context/PROJECT_MAP.md)" ]; then
            git config user.name "github-actions[bot]"
            git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
            git add .context/PROJECT_MAP.md
            git commit -m "chore(ai): update PROJECT_MAP.md [skip ci]"
            git push
          fi
```

### src/App.tsx · signatures only
```tsx
import { useEffect, useRef, useState } from 'react';
import { Gta7GameEngine } from './game/gameEngine';
import { HudSnapshot } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';

const INITIAL_HUD: HudSnapshot = {
  gameState: 'title',
  timeOfDay: 'golden',
  clockText: '17:20',
  district: 'Downtown Solaris',
  health: 100,
  maxHealth: 100,
  armor: 100,
  stamina: 100,
  cash: 15000,
  wantedStars: 0,
  wantedFlashing: false,
  wantedCooldownRatio: 0,
  policeEvading: false,
  policeDispatchText: null,
  bustedProgress: 0,
  weapon: 'pistol',
  ammo: 96,
  maxAmmo: 120,
  crouching: false,
  locomotion: 'idle',
  inVehicle: false,
  vehicleName: '',
  vehicleKind: null,
  speedKmh: 0,
  rpmRatio: 0,
  altitudeM: 0,
  gear: 'N',
  nitroRatio: 1,
  vehicleHealth: 100,
  sirenActive: false,
  headlightsHigh: false,
  interactPrompt: null,
  customsPrompt: null,
  missionTitle: 'Solaris Midnight Sprint',
  missionObjective: 'Race through all 5 coastal boulevard checkpoints (1/5)',
  missionDistanceM: 116,
  bannerText: null,
  bannerSubtext: null,
  bannerTone: 'gold',
  muted: false,
  radioStation: 'Radio Off',
  cameraMode: 'chase',
  mouseAimLocked: false,
  mouseSensitivity: 1.0,
  aimTargetZone: 'none',
  aimTargetHp: null,
  hitFeedback: null,
  graphics: {
    bloom: true,
    volumetricLight: true,
    interiorMapping: true,
    planarReflections: true,
    wetRoad: true,
    dof: true,
    motionBlur: true,
    exposure: 1.15,
  },
  playerX: 0,
  playerZ: 28,
  playerHeading: Math.PI,
  blips: [],
  stats: {
    topSpeedKmh: 0,
    distanceKm: 0,
    missionsCleared: 0,
    bestStuntM: 0,
    maxWanted: 0,
  },
};

export default function App() { … }
```

### src/index.css
```css
@import "tailwindcss";

@layer base {
  html,
  body,
  #root {
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background-color: #0b0e14;
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
}

.font-display {
  font-family: 'Barlow Condensed', sans-serif;
}

.font-mono-hud {
  font-family: 'JetBrains Mono', monospace;
  font-variant-numeric: tabular-nums;
}

.hud-text-stroke {
  text-shadow:
    0 2px 6px rgba(0, 0, 0, 0.85),
    0 1px 2px rgba(0, 0, 0, 0.95);
}

.hud-num-stroke {
  -webkit-text-stroke: 1.5px rgba(8, 11, 18, 0.82);
  paint-order: stroke fill;
  text-shadow: 0 3px 10px rgba(0, 0, 0, 0.75);
}
```

### src/main.tsx
```tsx
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
```

### src/components/GraphicsDrawer.tsx · signatures only
```tsx
import { Sliders, X } from 'lucide-react';
import { GraphicsSettings } from '../game/types';

interface GraphicsDrawerProps {
  open: boolean;
  graphics: GraphicsSettings;
  mouseSensitivity: number;
  mouseAimLocked: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<GraphicsSettings>) => void;
  onSetSensitivity: (value: number) => void;
  onToggleMouseAim: () => void;
}

const TOGGLES: { key: keyof Omit<GraphicsSettings, 'exposure'>; label: string; desc: string }[] = [
  { key: 'interiorMapping', label: '3D Interior Mapping', desc: 'Parallax virtual rooms inside skyscrapers' },
  { key: 'wetRoad', label: 'Wet Roughness Puddles', desc: 'Mirror-smooth puddle specular map' },
  { key: 'planarReflections', label: 'Planar Reflections', desc: 'Real-time mirror pools & wet boulevard' },
  { key: 'volumetricLight', label: 'Volumetric Light', desc: 'Sun god rays, chandeliers & beams' },
  { key: 'bloom', label: 'Unreal Emissive Bloom', desc: 'LED headlights, neon & chandeliers' },
  { key: 'dof', label: 'Cinema Depth of Field', desc: 'Optical background bokeh focus' },
  { key: 'motionBlur', label: 'Speed Motion Blur', desc: 'Radial velocity blur while racing' },
];

export function GraphicsDrawer({
  open,
  graphics,
  mouseSensitivity,
  mouseAimLocked,
  onClose,
  onUpdate,
  onSetSensitivity,
  onToggleMouseAim,
}: GraphicsDrawerProps) { … }
```

### src/components/MinimapRadar.tsx · signatures only
```tsx
import { useEffect, useRef } from 'react';
import { HudSnapshot } from '../game/types';

interface MinimapRadarProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

const NS_ROADS = [-352, -264, -88, 0, 88, 176, 264];
const EW_ROADS = [-176, -88, 0, 88, 176, 264];

export function MinimapRadar({ hud, onOpenMap }: MinimapRadarProps) { … }
```

### src/components/StatusModal.tsx · signatures only
```tsx
import { useEffect, useState } from 'react';
import { Car, Compass, Keyboard } from 'lucide-react';
import { DELIVERABLE_VEHICLES, DISTRICTS, MISSIONS } from '../game/worldData';
import { HudSnapshot, TimeOfDay } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  initialTab?: 'gps' | 'mechanic' | 'controls';
  onResume: () => void;
  onRespawn: () => void;
  onReturnTitle: () => void;
  onTeleport: (districtId: string) => void;
  onStartMission: (missionIdx: number) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onDeliverVehicle: (specId: string) => void;
}

const TIME_OPTS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function StatusModal({
  hud,
  initialTab,
  onResume,
  onRespawn,
  onReturnTitle,
  onTeleport,
  onStartMission,
  onSelectTimeOfDay,
  onDeliverVehicle,
}: StatusModalProps) { … }
```

### src/components/TitleScreen.tsx · signatures only
```tsx
import { TimeOfDay } from '../game/types';

interface TitleScreenProps {
  timeOfDay: TimeOfDay;
  onStart: () => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
}

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function TitleScreen({ timeOfDay, onStart, onSelectTimeOfDay }: TitleScreenProps) { … }
```

### src/game/vehicleModels.ts · signatures only
```ts
import * as THREE from 'three';
import { VehicleBrand } from './types';
import { ProceduralTextureSet } from './textures';
import { createVolumetricBeamMaterial } from './shaders';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverSeat: THREE.Group;
  passengerSeat: THREE.Group;
  frontSteerPivots: THREE.Group[];
  wheels: THREE.Object3D[];
  paintMat: THREE.MeshPhysicalMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  blinkerLeftMat?: THREE.MeshStandardMaterial;
  blinkerRightMat?: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  searchlightCone?: THREE.Mesh;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  contactShadow: THREE.Mesh;
}

interface LoftStation {
  z: number;
  wBot: number;
  wLow: number;
  wMid: number;
  wShoulder: number;
  wHood: number;
  yBot: number;
  yLow: number;
  yMid: number;
  yShoulder: number;
  yHood: number;
  yCenter: number;
}

let sharedTireMat: THREE.MeshStandardMaterial | null = null;
let sharedGlassMat: THREE.MeshPhysicalMaterial | null = null;
let sharedEngineGlassMat: THREE.MeshPhysicalMaterial | null = null;
let sharedChromeMat: THREE.MeshStandardMaterial | null = null;
let sharedTitaniumMat: THREE.MeshStandardMaterial | null = null;
let sharedBrakeDiscMat: THREE.MeshStandardMaterial | null = null;
let sharedDarkTrimMat: THREE.MeshStandardMaterial | null = null;
let sharedInteriorMat: THREE.MeshStandardMaterial | null = null;
let sharedBeamMat: THREE.ShaderMaterial | null = null;

function initSharedMaterials() { … }

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number { … }

function buildLoftedSurface(
  controlStations: LoftStation[],
  subdivisionsPerSpan = 3,
  capBulgeRear = 0.05,
  capBulgeFront = 0.06
): THREE.BufferGeometry { … }

function buildExtrudedSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize = 0.11,
  bevelThickness = 0.14
): THREE.BufferGeometry { … }

function buildWheelAssembly(
  radius: number,
  width: number,
  rimColorHex: number,
  caliperColorHex: number,
  sideSign: number,
  castShadow: boolean
): { spinGroup: THREE.Group; caliperGroup: THREE.Group } {
  const spinGroup = new THREE.Group();
  const hw = width * 0.5;
  const rimR = radius * 0.69;

  const tirePts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.96, -hw * 0.92),
    new THREE.Vector2(radius * 0.87, -hw),
    new THREE.Vector2(radius * 0.97, -hw * 0.94),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.97, hw * 0.94),
    new THREE.Vector2(radius * 0.87, hw),
    new THREE.Vector2(rimR * 0.96, hw * 0.92),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, 24);
  tireGeo.rotateZ(-Math.PI * 0.5);
  const tire = new THREE.Mesh(tireGeo, sharedTireMat!);
  tire.castShadow = castShadow;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColorHex,
    roughness: 0.14,
    metalness: 0.94,
  });

  const lipGeo = new THREE.TorusGeometry(rimR, radius * 0.048, 10, 24);
  lipGeo.rotateY(Math.PI * 0.5);
  const lipOut = new THREE.Mesh(lipGeo, rimMat);
  lipOut.position.x = sideSign * (hw * 0.88);
  const lipIn = lipOut.clone();
  lipIn.position.x = -sideSign * (hw * 0.88);
  spinGroup.add(lipOut, lipIn);

  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, width * 0.84, 20, 1, true);
  barrelGeo.rotateZ(Math.PI * 0.5);
  const barrel = new THREE.Mesh(barrelGeo, sharedDarkTrimMat!);
  spinGroup.add(barrel);

  const spokeLen = rimR * 0.94;
  const spokeGeo = new THREE.BoxGeometry(0.026, spokeLen, 0.036);
  const dishOffset = sideSign * (hw * 0.52);
  const spokeTilt = -sideSign * 0.24;

  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    for (const pair of [-0.14, 0.14]) {
      const a = baseAngle + pair;
      const spokeWrap = new THREE.Group();
      spokeWrap.rotation.x = a;
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(dishOffset, spokeLen * 0.5, 0);
      sp.rotation.z = spokeTilt;
      spokeWrap.add(sp);
      spinGroup.add(spokeWrap);
    }
  }

  const hubGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.19, width * 0.45, 14);
  hubGeo.rotateZ(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = sideSign * (hw * 0.28);
  spinGroup.add(hub);

  const nutGeo = new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, width * 0.55, 6);
  nutGeo.rotateZ(Math.PI * 0.5);
  const nut = new THREE.Mesh(nutGeo, sharedChromeMat!);
  nut.position.x = sideSign * (hw * 0.34);
  spinGroup.add(nut);

  const discGeo = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.04, 20);
  discGeo.rotateZ(Math.PI * 0.5);
  const disc = new THREE.Mesh(discGeo, sharedBrakeDiscMat!);
  disc.position.x = -sideSign * 0.02;
  spinGroup.add(disc);

  const caliperGroup = new THREE.Group();
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColorHex,
    roughness: 0.22,
    metalness: 0.55,
  });
  const caliper = new THREE.Mesh(
    new THREE.TorusGeometry(rimR * 0.64, radius * 0.11, 8, 12, Math.PI * 0.42),
    caliperMat
  );
  caliper.rotation.y = Math.PI * 0.5;
  caliper.rotation.z = -Math.PI * 0.21;
  caliper.position.set(sideSign * 0.03, 0.02, 0);
  caliperGroup.add(caliper);

  return { spinGroup, caliperGroup };
}

function addCockpitInterior(
  bodyGroup: THREE.Group,
  seatZ: number,
  floorY: number,
  cabinW: number,
  accentHex: number,
  seatScale = 1.0
) { … }

function addMidEngineBay(
  bodyGroup: THREE.Group,
  zCenter: number,
  yBase: number,
  plenumColorHex: number,
  carbonMat: THREE.Material
) { … }

function addMirrorsAndPlate(
  bodyGroup: THREE.Group,
  mirrorX: number,
  mirrorY: number,
  mirrorZ: number,
  plateY: number,
  plateZ: number,
  paintMat: THREE.Material,
  carbonMat: THREE.Material,
  licensePlateMap: THREE.Texture
) { … }

function addWheelArchFlares(
  bodyGroup: THREE.Group,
  trackX: number,
  axleFrontZ: number,
  axleRearZ: number,
  wheelR: number,
  flareMat: THREE.Material
) { … }

export function createVehicleRig(
  brand: VehicleBrand,
  colorHex: number,
  textures: ProceduralTextureSet,
  castShadow = true
): VehicleRig { … }
```
## Not included
- omitted (budget): 17 files — see `[omitted]` in Structure
