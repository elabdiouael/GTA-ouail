# Project: GTA-ouail
_llm_extractor v3.0 · 2026-12-31 17:24 · 18 files · ~8,481 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** React 19, Express, Three.js, Tailwind, TypeScript, Vite
**Files:** ts 25, tsx 8, py 7, json 4, js 4, md 3, bash 2, html 1, yaml 1, css 1
**Manifests:**
- `package.json` — scripts: dev=`vite --port=3000 --host=0.0.0.0` | build=`vite build` | preview=`vite preview` | clean=`rm -rf dist server.js` | lint=`tsc --noEmit` · deps: @google/genai@2.4.0, @tailwindcss/vite@4.3.3, @types/three@0.188.0, @vitejs/plugin-react@6.1.1, dotenv@17.2.3, express@4.21.2, lucide-react@0.546.0, react@19.0.1, react-dom@19.0.1, three@0.188.0, vite@8.3.0 · devDeps: @types/node, @types/react, @types/react-dom, autoprefixer, esbuild, tailwindcss, tsx, typescript, @types/express

## Structure
```
GTA-ouail/
  .github/workflows/
    ai-context-map.yml
  public/draco/ (1 files omitted)
  scripts/ (2 files omitted)
  src/
    components/
      CityMap.tsx [sig]
      GameHud.tsx [sig]
      GraphicsDrawer.tsx [sig]
      MinimapRadar.tsx [sig]
      StatusModal.tsx [sig]
      TitleScreen.tsx [sig]
    game/
      oujda/
        polygonColliders.ts [sig]
        oujda.test.ts [omitted]
        oujdaCity.ts [omitted]
        oujdaWorld.ts [omitted]
        roadGraph.ts [omitted]
      vehicleModels.ts [sig]
      … +18 files omitted
    App.tsx [sig]
    index.css
    main.tsx
  tools/
    characters/ (1 files omitted)
    oujda/
      build.sh
      compress.mjs
      fetch_overture.py [sig]
      build_city.py [omitted]
      build_layout.py [omitted]
      build_props.py [omitted]
      facades.py [omitted]
    vehicles/ (1 files omitted)
    README.md
  index.html
  vite.config.ts [sig]
  … +7 files omitted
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
  cityProgress: 0,
  gps: null,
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

### src/components/CityMap.tsx · signatures only
```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { HudSnapshot } from '../game/types';
import { MAP_BOUNDS, MapView, drawMap, drawRoute, routeColor } from '../game/mapDraw';
import { oujda } from '../game/oujda/oujdaWorld';
import { DISTRICTS } from '../game/worldData';

interface CityMapProps {
  hud: HudSnapshot;
  onSetWaypoint: (p: { x: number; z: number } | null) => void;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function CityMap({ hud, onSetWaypoint }: CityMapProps) { … }
        {hud.gps?.custom && (
          <button type="button" onClick={() => onSetWaypoint(null)} className="px-3 py-1.5 border border-white/20 font-semibold hover:bg-white/10 cursor-pointer">
            Clear destination
          </button>
        )}
      </div>
    </div>
  );
}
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
import { MAP_BOUNDS, baseMap, drawRoute, routeColor } from '../game/mapDraw';

interface MinimapRadarProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

export function MinimapRadar({ hud, onOpenMap }: MinimapRadarProps) { … }
```

### src/components/StatusModal.tsx · signatures only
```tsx
import { CityMap } from './CityMap';
import { oujda } from '../game/oujda/oujdaWorld';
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
  onSetWaypoint: (p: { x: number; z: number } | null) => void;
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
  onSetWaypoint,
  onStartMission,
  onSelectTimeOfDay,
  onDeliverVehicle,
}: StatusModalProps) { … }
```

### src/components/TitleScreen.tsx · signatures only
```tsx
import { useState } from 'react';
import { TimeOfDay } from '../game/types';

interface TitleScreenProps {
  timeOfDay: TimeOfDay;
  cityProgress: number;
  onStart: (where: 'oujda' | 'solaris') => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
}

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function TitleScreen({ timeOfDay, cityProgress, onStart, onSelectTimeOfDay }: TitleScreenProps) { … }
```

### src/game/vehicleModels.ts · signatures only
```ts
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VehicleBrand, VehicleKind } from './types';
import { instantiateVehicleGlb } from './glbAssets';

export interface LampHandle { emissiveIntensity: number }
export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverSeat: THREE.Group;
  passengerSeat: THREE.Group;
  driverDoorPivot?: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  paintMat: THREE.MeshPhysicalMaterial;
  headlightMat: LampHandle;
  brakeLightMat: LampHandle;
  reverseLightMat: LampHandle;
  blinkerLeftMat?: LampHandle;
  blinkerRightMat?: LampHandle;
  sirenRedMat?: LampHandle;
  sirenBlueMat?: LampHandle;
  headlightBeams: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  setDoorOpen: (openRatio: number) => void;
  dispose: () => void;
}
interface VehicleTextureBag { contactShadowMap: THREE.Texture }

export interface VehicleSpec {
  name: string; kind: VehicleKind;
  halfW: number; halfL: number; wheel: number;
  seat: [number, number, number];
  mass: number; maxSpeed: number; accel: number; handling: number;
  colors: number[];
}
const CIVIL = [0xe9ebee, 0xd7dade, 0xa9adb3, 0x6f757d, 0x2c3036, 0x15171b, 0x7a1420, 0x24406e, 0x5f7f9c, 0x8a7a62, 0x3f5a48, 0xc9bda6];
const V = (name: string, kind: VehicleKind, W: number, L: number, wheel: number, seat: [number, number, number], mass: number, maxSpeed: number, accel: number, handling: number, colors = CIVIL): VehicleSpec => ( … );
export const VEHICLE_SPECS: Record<VehicleBrand, VehicleSpec> = {
  petit_taxi: V('Petit Taxi Oujda', 'taxi', 1.66, 3.8, 0.285, [0.34, 0.5, 0.1], 1050, 46, 20, 3.3, [0xb8141c]),
  grand_taxi: V('Grand Taxi 240', 'taxi', 1.79, 4.72, 0.325, [0.38, 0.5, 0.08], 1500, 47, 16, 2.7, [0xe9e4d4, 0xf0eee6, 0xd9cfae]),
  sedan: V('Berline', 'sedan', 1.8, 4.55, 0.32, [0.38, 0.48, 0.05], 1450, 55, 22, 2.9),
  hatch: V('Citadine', 'sedan', 1.74, 3.95, 0.3, [0.36, 0.5, 0.08], 1120, 50, 21, 3.2),
  g63: V('G63', 'suv', 1.92, 4.6, 0.4, [0.42, 0.82, 0.3], 2500, 56, 24, 2.6, [0x15171b, 0x2c3036, 0xe9ebee, 0x3f5a48, 0x6f757d]),
  pickup: V('Pickup 4x4', 'pickup', 1.88, 5.2, 0.39, [0.4, 0.78, 0.28], 2050, 50, 20, 2.6, [0xe9ebee, 0xa9adb3, 0x7a1420, 0x24406e, 0x2c3036]),
  van: V('Fourgonnette', 'van', 1.92, 4.95, 0.335, [0.42, 0.84, 0.98], 1900, 44, 15, 2.4, [0xf2f3f4, 0xe4e6e8, 0x3d5f8f, 0xc9bda6]),
  minibus: V('Transport Rural', 'van', 2.02, 5.9, 0.35, [0.46, 0.9, 1.42], 2700, 42, 13, 2.1, [0xf2f3f4, 0xe9ebee, 0x9fb7cc]),
  bus: V('Toubis Oujda', 'bus', 2.5, 11.6, 0.48, [0.7, 1.14, 4.55], 11000, 32, 9, 1.5, [0x1f6f4a, 0x23508f, 0xa82024]),
  truck: V('Camion', 'truck', 2.1, 6.6, 0.42, [0.52, 1.22, 2.3], 6200, 34, 10, 1.8, [0x2f6f9f, 0xa03a24, 0xd9a514, 0x3f6a48]),
  scooter: V('Mobylette', 'moto', 0.72, 1.85, 0.24, [0, 0.62, -0.28], 140, 30, 15, 3.9, [0xa01818, 0x1d4f8f, 0x1c1d20, 0xdadada]),
  triporteur: V('Triporteur', 'moto', 1.28, 3.0, 0.28, [0, 0.66, 0.12], 520, 21, 9, 2.6, [0x1d5fa8, 0xa8201c, 0x2f7a3c]),
  porsche: V('Porsche 911 GT3 RS', 'hypercar', 1.88, 4.52, 0.345, [0.36, 0.28, -0.06], 1450, 66, 29, 3.35, [0xdce3eb, 0xf2c21a, 0x2f7a3c]),
  lamborghini: V('Lamborghini Revuelto', 'hypercar', 2.03, 4.8, 0.345, [0.4, 0.2, 0], 1700, 72, 32, 3.05, [0xf08a10, 0x7fae1c, 0xf2f3f4]),
  bugatti: V('Bugatti Chiron', 'hypercar', 2.04, 4.56, 0.36, [0.38, 0.24, 0], 1950, 78, 35, 3.0, [0x0e54c4]),
  ferrari: V('Ferrari 458', 'hypercar', 1.94, 4.53, 0.34, [0.38, 0.24, -0.1], 1550, 71, 31, 3.15, [0xd9141e]),
  charger_police: V('Sûreté Nationale', 'police', 1.9, 4.9, 0.36, [0.4, 0.5, 0.05], 1950, 62, 28, 2.85, [0xf2f4f6]),
  swat_suv: V('Unité Spéciale', 'swat', 2.24, 5.7, 0.5, [0.48, 1.16, 0.42], 4200, 58, 26, 2.6, [0x141a24]),
  h160_heli: V('Airbus H160', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 62, 20, 2.35, [0x121c2e]),
  police_heli: V('Air One', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 65, 24, 2.5, [0x0f172a]),
};
const FILE: Partial<Record<VehicleBrand, string>> = { g63: 'suv' };

const LAMPS = ['headlight', 'brake', 'reverse', 'blinker_l', 'blinker_r', 'siren_red', 'siren_blue', 'sign'];
type Part = 'paint' | 'glass' | 'solid' | 'lamp';
interface Baked { body: Partial<Record<Part, THREE.BufferGeometry>>; wheels: { geo: THREE.BufferGeometry; x: number; y: number; z: number; front: boolean }[]; door?: { parts: Partial<Record<Part, THREE.BufferGeometry>>; x: number; z: number }; hole?: THREE.BufferGeometry }

class Soup {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = []; i: number[] = [];
  add(m: THREE.Mesh, name: string, lampSide: boolean) { … }
  build(dx = 0, dy = 0, dz = 0) { … }
  box() { … }
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<Baked>>();
function loadBaked(file: string): Promise<Baked> { … }
export const preloadVehicles = (brands: VehicleBrand[]) => Promise.allSettled(brands.filter((b) => VEHICLE_SPECS[b].kind !== 'helicopter' && b !== 'ferrari').map((b) => loadBaked(FILE[b] ?? b)));

export async function loadParkedModels(): Promise<Map<string, { … }>> {
  const { scene } = await loader.loadAsync('/models/vehicles/parked.glb'); scene.updateMatrixWorld(true);
  const out = new Map<string, { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry }>();
  scene.traverse((o) => { … });
  return out;
}

let shared: { solid: THREE.MeshStandardMaterial; glass: THREE.MeshPhysicalMaterial; beam: THREE.MeshBasicMaterial; cone: THREE.BufferGeometry; plane: THREE.BufferGeometry } | null = null;
function beamTexture() { … }
function sharedKit() { … }
export const setHeadlightBeams = (k: number) => { … };
function lampMaterial() { … }

function extrudeSideProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.08
): THREE.ExtrudeGeometry { … }

function buildPoliceLightbar(
  yTop: number,
  zPos: number,
  width: number,
  darkTrimMat: THREE.Material,
  sirenRedMat: THREE.MeshStandardMaterial,
  sirenBlueMat: THREE.MeshStandardMaterial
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

export function createVehicleRig(brand: VehicleBrand, colorHex: number, textures: VehicleTextureBag, castShadow = true): VehicleRig { … }
```

### src/game/oujda/polygonColliders.ts · signatures only
```ts
const CELL = 24;
const key = (i: number, j: number) => ( … ) * 8192 + (j + 4096);

export interface PushResult { x: number; z: number; vx: number; vz: number; hit: boolean; normalX: number; normalZ: number; impact: number }

export class PolygonColliders {
  readonly polys: { h: number; p: Float32Array; x0: number; z0: number; x1: number; z1: number }[] = [];
  private grid = new Map<number, number[]>();

  add(src: number[]) { … }
  near(x: number, z: number): number[] { … }

  private static inside(p: Float32Array, x: number, z: number) { … }
  heightAt(x: number, z: number): number { … }

  push(x: number, z: number, r: number, y: number, vx: number, vz: number, out: PushResult): PushResult { … }

  raycast(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number { … }
}
```

### tools/README.md
```md
# Asset pipelines

The game ships the finished files in `public/`; these scripts are only needed to rebuild them.
They need Python 3.11+ with `bpy` (Blender as a module), `numpy`, `shapely`, `pyarrow`, `requests`, `Pillow`, plus Node with `@gltf-transform/*`, `draco3dgltf` and `sharp`.

| What | Script | Output |
|---|---|---|
| Oujda: download map data | `oujda/fetch_overture.py <theme> <type> <xmin,ymin,xmax,ymax> <work>/oujda_<n>.parquet` | parquet extracts |
| Oujda: streets, blocks, landmarks, facades, Blender bake | `oujda/build.sh <python> <work dir> <node dir>` | `public/world/oujda/` |
| People (19 characters, shared animation clips) | `characters/build_characters.py <makehuman data> <mocap dir> <out>` | `public/models/people/` |
| Cars, vans, buses, bikes | `vehicles/build_vehicles.py <out> [names]` | `public/models/vehicles/` |

`n` for `fetch_overture.py`: `b` buildings, `r` road segments, `lu` land use, `l` land, `w` water, `i` infrastructure, `p` places.
The bridge between Solaris and Oujda, the coast, shop signs and building facades are invented; street layout, street names, building footprints and landmark positions come from the map data.

URL switches: `?autostart=1`, `?city=solaris`, `?quality=low|high`.

Tests: `npx tsx --test src/game/physics.test.ts src/game/oujda/oujda.test.ts`
```

### tools/oujda/build.sh
```bash
#!/bin/sh
set -e
here=$(cd "$(dirname "$0")" && pwd); out="$here/../../public/world/oujda"; PY=$1; W=$2; N=$3; mkdir -p "$out"
[ "$4" = fast ] || { "$PY" "$here/build_layout.py" "$W" "$out"; "$PY" "$here/facades.py" "$out"; }
"$PY" "$here/build_city.py" "$W"; "$PY" "$here/build_props.py" "$W"
cp "$here/compress.mjs" "$N/"
for f in city detail props; do (cd "$N" && node compress.mjs "$W/${f}_raw.glb" "$W/$f.glb"); gzip -9 -c "$W/$f.glb" > "$out/$f.bin"; done
"$PY" -c "import json,sys; c=json.load(open('$out/city.json')); c['solids']=json.load(open('$W/extra_colliders.json')); json.dump(c,open('$out/city.json','w'),separators=(',',':'),ensure_ascii=False)"
```

### tools/oujda/compress.mjs
```js
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, quantize, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const [, , input, output] = process.argv;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(input);
const opts = { encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 16, quantizeColor: 8, quantizeWeight: 8, quantizationVolume: 'mesh' };
await doc.transform(weld(), meshopt(opts));
await io.write(output, doc);
```

### tools/oujda/fetch_overture.py · signatures only
```py
import requests,io,re,sys,json,concurrent.futures as cf
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
B="https://overturemaps-us-west-2.s3.amazonaws.com/"; REL="release/2026-12-16.0/"
S=requests.Session(); S.mount("https://",requests.adapters.HTTPAdapter(pool_maxsize=64,max_retries=4))
class R(io.RawIOBase):
    def __init__(s,k,size): s.k=k;s.n=size;s.p=0;s.cache={}
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):
        ...
    def read(s,n=-1):
        ...
    def readinto(s,b):
        ...
def ls(theme,typ):
    ...
def fetch(theme,typ,bb,cols=None):
    ...
if __name__=="__main__":
    bb=[float(x) for x in sys.argv[3].split(",")]; t=fetch(sys.argv[1],sys.argv[2],bb)
    print(t.num_rows); print(t.schema.names); pq.write_table(t,sys.argv[4])
```
## Not included
- omitted (budget): 38 files — see `[omitted]` in Structure
- too large: public/draco/draco_decoder.js (702 KB), public/world/oujda/city.json (951 KB), src/game/gameEngine.ts (174 KB)
