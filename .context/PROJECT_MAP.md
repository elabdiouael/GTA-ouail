# Project: GTA-ouail
_llm_extractor v3.0 · 2026-12-31 16:14 · 17 files · ~8,622 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** React 19, Express, Three.js, Tailwind, TypeScript, Vite
**Files:** ts 13, tsx 7, json 4, js 2, bash 1, md 1, html 1, yaml 1, css 1
**Manifests:**
- `package.json` — scripts: dev=`vite --port=3000 --host=0.0.0.0` | build=`vite build` | preview=`vite preview` | clean=`rm -rf dist server.js` | lint=`tsc --noEmit` · deps: @google/genai@2.4.0, @tailwindcss/vite@4.3.3, @types/three@0.188.0, @vitejs/plugin-react@6.1.1, dotenv@17.2.3, express@4.21.2, lucide-react@0.546.0, react@19.0.1, react-dom@19.0.1, three@0.188.0, vite@8.3.0 · devDeps: @types/node, @types/react, @types/react-dom, autoprefixer, esbuild, tailwindcss, tsx, typescript, @types/express

## Structure
```
GTA-ouail/
  .github/workflows/
    ai-context-map.yml
  scripts/
    download-assets.mjs [sig]
    download-characters.mjs [sig]
  src/
    components/
      GameHud.tsx [sig]
      GraphicsDrawer.tsx [sig]
      MinimapRadar.tsx [sig]
      StatusModal.tsx [sig]
      TitleScreen.tsx [sig]
    game/
      types.ts
      vehicleModels.ts [sig]
      … +10 files omitted
    App.tsx [sig]
    index.css
    main.tsx
  .env.example
  AGENTS.md
  index.html
  vite.config.ts [sig]
  metadata.json [omitted]
  package.json [omitted]
  tsconfig.json [omitted]
  vercel.json [omitted]
```

## Files

### .env.example
```bash
GEMINI_API_KEY="***"

APP_URL="MY_APP_URL"
```

### AGENTS.md
```md
<!-- >>> AI_CONTEXT_MAP_RULE >>> -->
# Gta-main — Navigation & Context Rule

A lightweight, auto-updated map of this repository is maintained at `.context/PROJECT_MAP.md` (stack overview, API endpoints, frontend routes, data models, directory tree, and function signatures).

## Mandatory Workflow
1. **Read the map first:** Before running broad searches (`grep`, `find_by_name`, or listing directories) to locate files, endpoints, or symbols, read `.context/PROJECT_MAP.md`.
2. **Surgical file reads:** Use the map to identify the exact target files, then open ONLY those files. Do not read unrelated files.
3. **Trust disk over map:** `.context/PROJECT_MAP.md` refreshes automatically before commits (and in CI if enabled). If a file was modified during the current session, always trust the actual file on disk.
4. **Stay lean:** Do not regenerate full codebase dumps or commit secrets/credentials. Only update `.context/PROJECT_MAP.md` manually if major files/endpoints were added and no hook/CI ran.
<!-- <<< AI_CONTEXT_MAP_RULE <<< -->
```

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

### scripts/download-assets.mjs · signatures only
```js
import fs from 'node:fs';
import path from 'node:path';

const ASSETS = [
  {
    dest: 'public/models/vehicles/ferrari.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/ferrari.glb',
    note: 'Studio-grade Ferrari 458 Italia GLB (interior, brake calipers, multi-spoke rims, glass)',
  },
  {
    dest: 'public/models/characters/protagonist.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
    note: 'Rigged tactical character with Idle, Walk, Run animations (re-shaded dark obsidian)',
  },
  {
    dest: 'public/models/characters/civilian.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb',
    note: 'Realistic modern streetwear human character (auto-retargeted Walk/Run)',
  },
];

async function downloadGlb(url, destRel) { … }

async function main() { … }

main().catch((err) => { … });
```

### scripts/download-characters.mjs · signatures only
```js
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public/models/characters');

const MODELS = [
  {
    file: 'protagonist.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
    note: 'Realistic rigged tactical human with Idle, Walk, Run clips',
  },
  {
    file: 'civilian.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb',
    note: 'Realistic rigged civilian character (borrows Walk/Run clips automatically)',
  },
];

async function downloadFile(url, dest) { … }

async function main() { … }

main().catch((err) => { … });
```

### src/App.tsx · signatures only
```tsx
import { useEffect, useRef, useState } from 'react';
import { Gta7GameEngine } from './game/gameEngine';
import { REALISTIC_GRAPHICS_DEFAULTS } from './game/realismPipeline';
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
  graphics: { ...REALISTIC_GRAPHICS_DEFAULTS },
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

### src/components/GameHud.tsx · signatures only
```tsx
import { useEffect, useState } from 'react';
import { Crosshair, Gamepad2, Pause, Phone, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { GraphicsSettings, HudSnapshot, WeaponId } from '../game/types';
import { MinimapRadar } from './MinimapRadar';
import { GraphicsDrawer } from './GraphicsDrawer';

interface GameHudProps {
  hud: HudSnapshot;
  graphicsOpen: boolean;
  onToggleGraphics: () => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onPause: () => void;
  onOpenMechanic: () => void;
  onToggleMute: () => void;
  onCycleTime: () => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onCycleCamera: () => void;
  onCycleRadio: () => void;
  onToggleMouseAim: () => void;
  onSetSensitivity: (value: number) => void;
  onTriggerAction: (
    action: 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs',
    active?: boolean
  ) => void;
  onVirtualMove: (x: number, y: number) => void;
}

const WEAPON_OPTIONS: { id: WeaponId; key: string; label: string }[] = [
  { id: 'unarmed', key: '1', label: 'Combo' },
  { id: 'pistol', key: '2', label: 'Pistol' },
  { id: 'carbine', key: '3', label: 'Carbine' },
  { id: 'shotgun', key: '4', label: 'Shotgun' },
];

export function GameHud({
  hud,
  graphicsOpen,
  onToggleGraphics,
  onUpdateGraphics,
  onPause,
  onOpenMechanic,
  onToggleMute,
  onCycleTime,
  onSelectWeapon,
  onCycleCamera,
  onCycleRadio,
  onToggleMouseAim,
  onSetSensitivity,
  onTriggerAction,
  onVirtualMove,
}: GameHudProps) { … }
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

### src/game/types.ts
```ts
export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type TimeOfDay = 'golden' | 'noon' | 'sunset' | 'night';

export type WeaponId = 'unarmed' | 'pistol' | 'carbine' | 'shotgun';

export type VehicleKind =
  | 'hypercar'
  | 'muscle'
  | 'suv'
  | 'sedan'
  | 'taxi'
  | 'police'
  | 'swat'
  | 'helicopter';

export type VehicleBrand =
  | 'lamborghini'
  | 'ferrari'
  | 'porsche'
  | 'g63'
  | 'bugatti'
  | 'charger_police'
  | 'swat_suv'
  | 'petit_taxi'
  | 'sedan'
  | 'h160_heli'
  | 'police_heli';

export type LocomotionState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'crouch'
  | 'crouch_walk'
  | 'slide'
  | 'vault'
  | 'jump'
  | 'fall'
  | 'land'
  | 'roll'
  | 'swim'
  | 'melee'
  | 'knockdown'
  | 'driving';

export interface GraphicsSettings {
  bloom: boolean;
  volumetricLight: boolean;
  interiorMapping: boolean;
  planarReflections: boolean;
  wetRoad: boolean;
  dof: boolean;
  motionBlur: boolean;
  exposure: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  kind: 'building' | 'prop' | 'wall' | 'water_edge';
}

export interface BuildingSpec {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  style: 'skyscraper' | 'artdeco' | 'residential' | 'warehouse' | 'landmark' | 'tower';
  colorHex: number;
  accentHex: number;
  district: string;
}

export interface StuntRampSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  heading: number;
  name: string;
}

export interface CustomsGarageSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number;
}

export interface VehicleSpawnSpec {
  id: string;
  name: string;
  kind: VehicleKind;
  brand: VehicleBrand;
  x: number;
  z: number;
  heading: number;
  colorHex: number;
  maxSpeed: number;
  accel: number;
  handling: number;
}

export interface DistrictInfo {
  id: string;
  name: string;
  subtitle: string;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
}

export interface MissionDef {
  id: string;
  title: string;
  objective: string;
  type: 'race' | 'heist' | 'stunt' | 'recon';
  checkpoints: { x: number; y: number; z: number; radius: number }[];
  reward: number;
  wantedOnStart: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind:
    | 'vehicle'
    | 'police'
    | 'police_heli'
    | 'swat'
    | 'mission'
    | 'helicopter'
    | 'ped'
    | 'ramp'
    | 'customs'
    | 'roadblock';
  heading?: number;
  visionCone?: boolean;
}

export interface DeliverableVehicleSpec {
  id: string;
  name: string;
  brand: VehicleBrand;
  kind: VehicleKind;
  price: number;
  colorHex: number;
  maxSpeed: number;
  accel: number;
  handling: number;
  tag: string;
}

export interface HudSnapshot {
  gameState: GameState;
  timeOfDay: TimeOfDay;
  clockText: string;
  district: string;
  health: number;
  maxHealth: number;
  armor: number;
  stamina: number;
  cash: number;
  wantedStars: number;
  wantedFlashing: boolean;
  wantedCooldownRatio: number;
  policeEvading: boolean;
  policeDispatchText: string | null;
  bustedProgress: number;
  weapon: WeaponId;
  ammo: number;
  maxAmmo: number;
  crouching: boolean;
  locomotion: LocomotionState;
  inVehicle: boolean;
  vehicleName: string;
  vehicleKind: VehicleKind | null;
  speedKmh: number;
  rpmRatio: number;
  altitudeM: number;
  gear: string;
  nitroRatio: number;
  vehicleHealth: number;
  sirenActive: boolean;
  headlightsHigh: boolean;
  interactPrompt: string | null;
  customsPrompt: string | null;
  missionTitle: string | null;
  missionObjective: string | null;
  missionDistanceM: number | null;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerTone: 'gold' | 'red' | 'cyan';
  muted: boolean;
  radioStation: string;
  cameraMode: 'chase' | 'cinematic' | 'hood';
  mouseAimLocked: boolean;
  mouseSensitivity: number;
  aimTargetZone: 'none' | 'body' | 'head';
  aimTargetHp: number | null;
  hitFeedback: { zone: 'body' | 'head'; damage: number; seq: number } | null;
  graphics: GraphicsSettings;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  blips: MinimapBlip[];
  stats: {
    topSpeedKmh: number;
    distanceKm: number;
    missionsCleared: number;
    bestStuntM: number;
    maxWanted: number;
  };
}

export interface HumanoidPose {
  pelvisX?: number;
  pelvisY: number;
  pelvisPitch: number;
  pelvisRoll: number;
  pelvisYaw: number;
  spinePitch: number;
  spineRoll?: number;
  spineYaw: number;
  headYaw: number;
  headPitch: number;
  leftHipX: number;
  leftHipZ: number;
  leftKneeX: number;
  leftAnkleX: number;
  rightHipX: number;
  rightHipZ: number;
  rightKneeX: number;
  rightAnkleX: number;
  leftShoulderX: number;
  leftShoulderZ: number;
  leftElbowX: number;
  rightShoulderX: number;
  rightShoulderZ: number;
  rightElbowX: number;
  bodyScaleX: number;
  bodyScaleY: number;
}
```

### src/game/vehicleModels.ts · signatures only
```ts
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

function getSharedWheelGeos() { … }

function resolveArchetype(brand: VehicleBrand): ArchetypeConfig { … }

function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry { … }

function createDriverDoorAssembly(
  cfg: ArchetypeConfig,
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  castShadow: boolean
): THREE.Group { … }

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
): THREE.Group { … }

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
): THREE.Group { … }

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
  const setSh = (m: THREE.Mesh) => { … };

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
): VehicleRig { … }
```
## Not included
- omitted (budget): 14 files — see `[omitted]` in Structure
- too large: src/game/gameEngine.ts (154 KB)
