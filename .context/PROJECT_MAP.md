# Project: GTA-ouail
_llm_extractor v3.0 · 2027-01-02 12:58 · 11 files · ~11,400 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** React 19, Express, Three.js, Tailwind, TypeScript, Vite
**Files:** ts 63, py 31, js 11, tsx 11, json 6, md 5, bash 2, html 1, yaml 1, css 1
**Manifests:**
- `package.json` — scripts: dev=`vite --port=3000 --host=0.0.0.0` | build=`vite build` | preview=`vite preview` | clean=`rm -rf dist server.js` | lint=`tsc --noEmit` · deps: @google/genai@2.4.0, @tailwindcss/vite@4.3.3, @types/three@0.188.0, @vitejs/plugin-react@6.1.1, dotenv@17.2.3, express@4.21.2, lucide-react@0.546.0, n8ao@2.1.2, postprocessing@6.39.7, react@19.0.1, react-dom@19.0.1, three@0.188.0, vite@8.3.0 · devDeps: @types/express, @types/node, @types/react, @types/react-dom, autoprefixer, esbuild, tailwindcss, tsx, typescript

## Structure
```
GTA-ouail/
  .github/workflows/
    ai-context-map.yml
  public/
    assets/vehicles/
      README.md
    basis/ (1 files omitted)
    draco/ (1 files omitted)
    models/people/ (1 files omitted)
    world/oujda/ (2 files omitted)
  scripts/ (2 files omitted)
  src/
    components/
      TitleScreen.tsx [sig]
      … +8 files omitted
    game/
      oujda/ (16 files omitted)
      vehicleModels.ts [sig]
      … +44 files omitted
    App.tsx [sig]
    index.css
    main.tsx
    screen.ts [omitted]
  tools/
    characters/ (7 files omitted)
    oujda/
      facade_models.py [sig]
      … +25 files omitted
    people/ (1 files omitted)
    vehicles/ (4 files omitted)
    README.md
    pack.mjs [omitted]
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
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <meta name="theme-color" content="#0b0e14" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Oujda VII" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="icon" type="image/png" href="/icons/192.png" />
    <link rel="apple-touch-icon" href="/icons/180.png" />
    <title>GTA VII: Oujda</title>
    <meta name="description" content="Oujda, Morocco, as an open world: the real streets and buildings of the city, its medina, gardens and markets, with people, cars, helicopters, police and missions." />
    <meta property="og:title" content="GTA VII: Oujda" />
    <meta property="og:description" content="Oujda, Morocco, as an open world: the real streets and buildings of the city, its medina, gardens and markets, with people, cars, helicopters, police and missions." />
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

const ownCars = () => { … };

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

### public/assets/vehicles/README.md
```md
# Your own car models

Drop a `.glb` here with the name of the car it replaces, then build again (or restart `npm run dev`). If a file is missing the game keeps its own model.

`petit_taxi.glb` `grand_taxi.glb` `sedan.glb` `hatch.glb` `s600.glb` `phantom.glb` `g63.glb` `pickup.glb` `van.glb` `porsche.glb` `lamborghini.glb` `ferrari.glb` `bugatti.glb` `charger_police.glb` `swat_suv.glb`

- Front towards **+Z**, metres, Y up. The length is fitted to the car it replaces.
- 30,000 to 60,000 triangles, textures 1K or 2K, under 5 MB. Draco, Meshopt and KTX2 are all read.
- Wheels as separate nodes: `wheel_fl` `wheel_fr` `wheel_rl` `wheel_rr`.
- Material names the game recognises: `paint` (takes the colour of the car), `glass`, `tire`, `rim`, `trim`. Anything else keeps its own textures.
- The doors of these models do not open.
- Only use models whose licence allows it (CC0 or CC BY) and add their author to `CREDITS.md`.
```

### src/App.tsx · signatures only
```tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gta7GameEngine } from './game/gameEngine';
import { REALISTIC_GRAPHICS_DEFAULTS } from './game/realismPipeline';
import { HudSnapshot } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { NoWebGl, hasWebGl } from './components/NoWebGl';
import { RotateHint } from './components/RotateHint';
import { TouchAction } from './components/TouchControls';
import { usePortrait, useTouch } from './screen';
import { StatusModal } from './components/StatusModal';

const INITIAL_HUD: HudSnapshot = {
  gameState: 'title',
  timeOfDay: 'golden',
  clockText: '17:20',
  district: 'Oujda',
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
  missionTitle: 'Rallye Oujda',
  missionObjective: '',
  missionDistanceM: null,
  bannerText: null,
  bannerSubtext: null,
  bannerTone: 'gold',
  muted: false,
  radioStation: 'Radio Off',
  cameraMode: 'eyes',
  reloading: false,
  aiming: false,
  aimHeld: false,
  aimBlocked: false,
  inCover: false,
  canCover: false,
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

@custom-variant short (@media (max-height: 520px));

html, body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
body { position: fixed; inset: 0; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
button { touch-action: manipulation; }
canvas { touch-action: none; }

.safe-pad {
  padding-top: max(var(--pad, 0px), env(safe-area-inset-top));
  padding-right: max(var(--pad, 0px), env(safe-area-inset-right));
  padding-bottom: max(var(--pad, 0px), env(safe-area-inset-bottom));
  padding-left: max(var(--pad, 0px), env(safe-area-inset-left));
}

.touch-pad {
  --u: clamp(44px, 14.5vmin, 76px);
  --r: max(16px, env(safe-area-inset-right));
  --b: max(16px, env(safe-area-inset-bottom));
  position: fixed; inset: 0; z-index: 0;
}
.touch-stick {
  position: absolute; left: calc(max(20px, env(safe-area-inset-left)) + var(--u) * 1.25); top: auto; bottom: calc(var(--b) - var(--u) * 0.2);
  width: calc(var(--u) * 2.1); height: calc(var(--u) * 2.1); translate: -50% 0;
  display: grid; place-items: center; border-radius: 50%; pointer-events: none; opacity: 0.55;
  background: rgba(11, 14, 20, 0.28); border: 2px solid rgba(255, 255, 255, 0.35);
}
.touch-stick[data-on='1'] { translate: -50% -50%; opacity: 1; }
.touch-stick[data-run='1'] { border-color: #f59e0b; }
.touch-stick > div { width: 46%; height: 46%; border-radius: 50%; background: rgba(255, 255, 255, 0.72); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45); }
.reticle { --s: 12px; position: absolute; left: 0; top: 0; }
.reticle > * { position: absolute; background: currentColor; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55); transition: opacity 0.15s; }
.reticle > i { width: 3px; height: 3px; left: -1.5px; top: -1.5px; border-radius: 50%; }
.reticle > b { opacity: 0; }
.reticle[data-full='1'] > b { opacity: 1; }
.reticle > b:nth-of-type(1), .reticle > b:nth-of-type(2) { width: 2px; height: 8px; left: -1px; }
.reticle > b:nth-of-type(3), .reticle > b:nth-of-type(4) { width: 8px; height: 2px; top: -1px; }
.reticle > b:nth-of-type(1) { bottom: var(--s); } .reticle > b:nth-of-type(2) { top: var(--s); }
.reticle > b:nth-of-type(3) { right: var(--s); } .reticle > b:nth-of-type(4) { left: var(--s); }
.reticle[data-ring='1']::before { content: ''; position: absolute; width: calc(var(--s) * 2); height: calc(var(--s) * 2); left: calc(var(--s) * -1); top: calc(var(--s) * -1); border: 1.5px solid currentColor; border-radius: 50%; opacity: 0.55; }
.reticle[data-ring='1'] > b { display: none; }
.reticle-hit { position: absolute; width: 30px; height: 30px; left: -15px; top: -15px; fill: none; filter: drop-shadow(0 0 1px #000); animation: reticle-hit 0.3s ease-out both; }
.reticle-blocked { position: absolute; width: 16px; height: 16px; left: -8px; top: -8px; }
@keyframes reticle-hit { from { transform: scale(1.5); opacity: 1; } 60% { transform: scale(1); opacity: 1; } to { opacity: 0.2; } }
@media (prefers-reduced-motion: reduce) { .reticle-hit { animation: none; } }
.touch-btn {
  position: absolute; pointer-events: auto; touch-action: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
  border-radius: calc(var(--u) * 0.75); color: #fff; background: rgba(11, 14, 20, 0.5); border: 1.5px solid rgba(255, 255, 255, 0.4);
  font: 700 clamp(9px, 2.7vmin, 12px) / 1 'Barlow Condensed', sans-serif; letter-spacing: 0.04em; text-transform: uppercase; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
}
.touch-btn svg { width: 40%; max-width: 30px; height: auto; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8)); }
.touch-red { background: rgba(185, 28, 28, 0.62); }
.touch-green { background: rgba(4, 120, 87, 0.62); }
.touch-blue { background: rgba(3, 105, 161, 0.62); }
.touch-amber { background: rgba(217, 119, 6, 0.82); }
.touch-btn[data-on='1'] { border-color: #38bdf8; color: #7dd3fc; }
.touch-btn[data-down='1'] { background: rgba(255, 255, 255, 0.85); color: #0b0e14; text-shadow: none; }
```

### src/main.tsx
```tsx
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
```

### src/components/TitleScreen.tsx · signatures only
```tsx
import { useState } from 'react';
import { Maximize } from 'lucide-react';
import { canFullscreen, enterFullscreen, isInstalled } from '../screen';
import { TimeOfDay } from '../game/types';

interface TitleScreenProps {
  timeOfDay: TimeOfDay;
  cityProgress: number;
  onStart: () => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  touch: boolean;
}

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function TitleScreen({ timeOfDay, cityProgress, onStart, onSelectTimeOfDay, touch }: TitleScreenProps) { … }
```

### src/game/vehicleModels.ts · signatures only
```ts
import * as THREE from 'three';
import { carDecals, decalMaterial, plateBoxes } from './vehicleDecals';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VehicleBrand, VehicleKind } from './types';
import { instantiateVehicleGlb } from './glbAssets';
import { freeze } from './frame';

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
  doorHandle: () => [number, number, number] | null;
  setDetail: (near: boolean, shadow: boolean) => void;
  setInside: (on: boolean) => void;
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
  s600: V('Mercedes S600', 'sedan', 1.89, 5.21, 0.345, [0.4, 0.5, 0.06], 2190, 64, 25, 2.8, [0x3a3f45, 0x15171b, 0x8d9298, 0x1f2c44, 0x5a1a20]),
  phantom: V('Rolls Phantom', 'sedan', 1.99, 5.83, 0.395, [0.42, 0.6, 0.06], 2560, 62, 23, 2.4, [0x1b1d22, 0x24324e, 0x4a1420, 0xe9ebee]),
  g63: V('G63', 'suv', 1.92, 4.6, 0.4, [0.42, 0.82, 0.3], 2500, 56, 24, 2.6, [0x15171b, 0x2c3036, 0xe9ebee, 0x3f5a48, 0x6f757d]),
  pickup: V('Pickup 4x4', 'pickup', 1.88, 5.2, 0.39, [0.4, 0.78, 0.28], 2050, 50, 20, 2.6, [0xe9ebee, 0xa9adb3, 0x7a1420, 0x24406e, 0x2c3036]),
  van: V('Fourgonnette', 'van', 1.92, 4.95, 0.335, [0.42, 0.84, 0.98], 1900, 44, 15, 2.4, [0xf2f3f4, 0xe4e6e8, 0x3d5f8f, 0xc9bda6]),
  minibus: V('Transport Rural', 'van', 2.02, 5.9, 0.35, [0.46, 0.9, 1.42], 2700, 42, 13, 2.1, [0xf2f3f4, 0xe9ebee, 0x9fb7cc]),
  bus: V('Toubis Oujda', 'bus', 2.5, 11.6, 0.48, [0.7, 1.14, 4.55], 11000, 32, 9, 1.5, [0x1f6f4a, 0x23508f, 0xa82024]),
  truck: V('Camion', 'truck', 2.1, 6.6, 0.42, [0.52, 1.22, 2.3], 6200, 34, 10, 1.8, [0x2f6f9f, 0xa03a24, 0xd9a514, 0x3f6a48]),
  scooter: V('Mobylette', 'moto', 0.72, 1.85, 0.24, [0, 0.62, -0.28], 140, 30, 15, 3.9, [0xa01818, 0x1d4f8f, 0x1c1d20, 0xdadada]),
  triporteur: V('Triporteur', 'moto', 1.28, 3.0, 0.28, [0, 0.66, 0.12], 520, 21, 9, 2.6, [0x1d5fa8, 0xa8201c, 0x2f7a3c]),
  porsche: V('Porsche 911 GT3 RS', 'hypercar', 1.88, 4.52, 0.345, [0.36, 0.28, -0.06], 1450, 66, 29, 3.35, [0xdce3eb, 0xf2c21a, 0x2f7a3c]),
  lamborghini: V('Concept GT', 'hypercar', 2.24, 4.38, 0.384, [0.37, 0.24, 0], 1700, 72, 32, 3.05, [0xf08a10, 0x7fae1c, 0xf2f3f4]),
  bugatti: V('Bugatti Chiron', 'hypercar', 2.04, 4.56, 0.36, [0.38, 0.24, 0], 1950, 78, 35, 3.0, [0x0e54c4]),
  ferrari: V('Ferrari 458', 'hypercar', 1.94, 4.53, 0.34, [0.38, 0.24, -0.1], 1550, 71, 31, 3.15, [0xd9141e]),
  charger_police: V('Sûreté Nationale', 'police', 1.77, 4.45, 0.315, [0.38, 0.5, 0.06], 1950, 62, 28, 2.85, [0xf2f4f6]),
  swat_suv: V('Unité Spéciale', 'swat', 2.24, 5.7, 0.5, [0.48, 1.16, 0.42], 4200, 58, 26, 2.6, [0x141a24]),
  h160_heli: V('Airbus H160', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 62, 20, 2.35, [0x121c2e]),
  police_heli: V('Air One', 'helicopter', 2.8, 7, 0, [0.42, 1.0, 0.95], 3200, 65, 24, 2.5, [0x0f172a]),
};
declare const __OWN_CARS__: Record<string, string> | undefined;
const OWN: Record<string, string> = typeof __OWN_CARS__ === 'undefined' ? {} : __OWN_CARS__;
const LITE: Partial<Record<VehicleBrand, string>> = { lamborghini: 'lamborghini_lite' };
const fileOf = (b: VehicleBrand) => ( … ) || FILE[b] || b;
const FILE: Partial<Record<VehicleBrand, string>> = { g63: 'suv' };

const LAMPS = ['headlight', 'brake', 'reverse', 'blinker_l', 'blinker_r', 'siren_red', 'siren_blue', 'sign'];
type Part = 'paint' | 'glass' | 'solid' | 'lamp';
interface Baked { body: Partial<Record<Part, THREE.BufferGeometry>>; wheels: { geo: THREE.BufferGeometry; x: number; y: number; z: number; front: boolean }[]; door?: { parts: Partial<Record<Part, THREE.BufferGeometry>>; x: number; z: number }; hole?: THREE.BufferGeometry; far?: THREE.BufferGeometry; decals?: THREE.BufferGeometry; cabin?: THREE.BufferGeometry }

class Soup {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = []; i: number[] = [];
  add(m: THREE.Mesh, name: string, lampSide: boolean) { … }
  build(dx = 0, dy = 0, dz = 0) { … }
  box() { … }
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<Baked>>();
function farModel(nodes: Map<string, Record<string, Soup>>, b: Baked): THREE.BufferGeometry { … }
function loadBaked(file: string): Promise<Baked> { … }
export const preloadVehicles = (brands: VehicleBrand[]) => Promise.allSettled(brands.filter((b) => VEHICLE_SPECS[b].kind !== 'helicopter' && b !== 'ferrari' && !OWN[b]).map((b) => loadBaked(fileOf(b))));

export async function loadParkedModels(): Promise<Map<string, { … }>> {
  const { scene } = await loader.loadAsync('/models/vehicles/parked.glb'); scene.updateMatrixWorld(true);
  const out = new Map<string, { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry }>();
  scene.traverse((o) => { … });
  return out;
}

let shared: { solid: THREE.MeshStandardMaterial; glass: THREE.MeshPhysicalMaterial; beam: THREE.MeshBasicMaterial; cone: THREE.BufferGeometry; plane: THREE.BufferGeometry; under: THREE.Texture } | null = null;
function beamTexture() { … }
function underCar() { … }
function sharedKit() { … }
let insideShared: { glass: THREE.Material; solid: THREE.MeshStandardMaterial; box: THREE.Box3; cab: { value: THREE.Vector4 }; tall: { value: number }; edge: { value: THREE.Vector4 }; inv: { value: THREE.Matrix4 }; paint: (from: THREE.MeshPhysicalMaterial) => THREE.Material } | null = null;
function insideKit() { … }
function windscreenEdge(body: THREE.Object3D, glass: THREE.Material, seat: number, out: THREE.Vector4) { … }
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

let liteCars = false;
export const setVehicleQuality = (lite: boolean) => { … };

export function createVehicleRig(brand: VehicleBrand, colorHex: number, textures: VehicleTextureBag, castShadow = true): VehicleRig { … }
```

### tools/README.md
```md
# Asset pipelines

The game ships the finished files in `public/`; these scripts are only needed to rebuild them.
They need Python 3.11+ with `bpy` (Blender as a module), `numpy`, `shapely`, `pyarrow`, `requests`, `Pillow`, plus Node with `@gltf-transform/*`, `draco3dgltf` and `sharp`.

| What | Script | Output |
|---|---|---|
| Oujda: download map data | `oujda/fetch_overture.py <theme> <type> <xmin,ymin,xmax,ymax> <work>/oujda_<n>.parquet` | parquet extracts |
| Oujda: streets, blocks, stadium, landmarks, facades modelled and baked in Blender | `oujda/build.sh <python> <work dir> <node dir> <scan pictures dir> [fast]` | `public/world/oujda/` |
| Oujda: gardens, squares, cemeteries | `oujda/gardens.py` (planned in `build_layout.py`), `oujda/green.py` (built in `build_city.py`) | part of `city.bin`, `detail.bin`, `plants.bin` |
| Oujda: windows, doors and shop fronts as real geometry near the player | `oujda/kit.py <work dir>`, from the same models as the facade sheets | `public/world/oujda/kit.bin`, `facades.bin` |
| Oujda: shops and homes to walk into, with baked light | `oujda/goods.py`, `oujda/rooms.py` (parts in `roomkit.py`), `oujda/pack_rooms.py`; `oujda/place_rooms.py` decides which door leads where and has to run after every `build_city.py` | `goods*.webp`, `rooms.bin`, `rooms.json`, `places.bin` |
| Oujda: half-size texture sheets for phones and weak computers | `oujda/half.py <public/world/oujda>` (part of `build.sh`) | `public/world/oujda/*_half.webp` |
| Oujda: trees and bushes from scanned plants | `oujda/leaf_sheet.py`, `oujda/bark.py`, then `oujda/build_props.py` and `oujda/compress.mjs` (gzip the result to `props.bin`) | `public/world/oujda/props.bin` |
| Oujda: scanned street furniture (café tables, cabinets, dustbins, crates, air conditioners) | `oujda/scans.mjs <poly haven models dir> <out.glb>` | `public/world/oujda/scans.glb` |
| Oujda: lawn and bare earth from photographs | `oujda/ground.py`, then `oujda/half.py` | `public/world/oujda/material_*.webp` |
| Photographed skies | `env/sky.py <dir> <out>` | `public/world/env/*.webp` |
| View from the driver's seat, weapons in the hands | `vehicles/build_cockpit.py`, `people/build_guns.py`, then `pack.mjs` | `public/models/vehicles/cockpit.glb`, `public/models/weapons/guns.glb` |
| Light panoramas | `oujda/environments.py <work>/env <out>` | `public/world/env/` |
| People: 35 Rocketbox avatars to one skeleton with fingers and face bones, 3 levels of detail each, 2K atlases | `characters/build_people.py` (see its header), then `characters/textures.mjs` for the WebP sizes of each quality class and `oujda/compress.mjs` | `public/models/people/<name>.glb`, `<name>_{c,n}<size>.webp` |
| People: 89 motion capture clips with fingers | `characters/build_clips.py` (see its header; the armed stance is taken over from the existing `clips.bin`) | `public/models/people/clips.bin` |
| People: blows, kicks, rolls and getting up from the CMU motion capture database | `characters/build_actions.py` (uses `bvh.py`), then `characters/build_clips.py ... pack` | the `act_*` clips of `public/models/people/clips.bin` |
| Light copy of a detailed car | `vehicles/lite.mjs in.glb out.glb 0.07` | `public/models/vehicles/ferrari_lite.glb` |
| Concept GT (body, cabin, door, wheels) from the Khronos Car Concept model | `vehicles/build_concept.py <CarConcept.gltf> <out.glb> [.35]`, then `pack.mjs`; `.35` makes the light copy | `public/models/vehicles/lamborghini.glb`, `lamborghini_lite.glb` |
| Your own car models | drop `<name>.glb` in, see `public/assets/vehicles/README.md` | `public/assets/vehicles/` |
| Oujda: washing lines on the balconies | `oujda/laundry.mjs` | `public/world/oujda/laundry.json` |
| Cars, vans, buses, bikes | `vehicles/build_vehicles.py <out> [names]` | `public/models/vehicles/` |

`n` for `fetch_overture.py`: `b` buildings, `r` road segments, `lu` land use, `l` land, `w` water, `i` infrastructure, `p` places. A second extract in `<work>/ext/` is merged by id (the quarter around the Stade d'Honneur).
`oujda/stadium.py` holds the Stade d'Honneur, measured from aerial photographs; missing streets of houses are filled in along the real street grid.
Shop signs and building facades are invented; street layout, street names, building footprints and landmark positions come from the map data.

URL switches: `?autostart=1`, `?quality=software|mini|low|medium|high` (otherwise the choice in the settings panel, otherwise by graphics card, see `src/game/quality.ts`).

Tests: `npx tsx --test src/game/physics.test.ts src/game/oujda/oujda.test.ts src/game/peopleDetail.test.ts src/game/quality.test.ts src/game/frame.test.ts src/game/vehicleDecals.test.ts src/game/action.test.ts src/game/eyes.test.ts src/game/carDynamics.test.ts src/game/ragdoll.test.ts src/game/brawl.test.ts`

Where the game logic for movement lives: `src/game/carDynamics.ts` (tyres, gearbox, suspension), `src/game/ragdoll.ts` (falling bodies), `src/game/brawl.ts` (fist fights), `src/game/officer.ts` (police on foot), `src/game/peopleRig.ts` (turns all of that into a pose).
```

### tools/oujda/facade_models.py · signatures only
```py
"""Models every Oujda facade sheet in 3D and bakes it (Cycles) -> <out>/<sheet>_{color,normal,mask}.png

  python facade_models.py <work dir> <realistic pictures dir> <out dir> [sheet ...]
Upper-floor sheets are 3 bays x 3 storeys (9.6 x 9.3 m), street-level sheets 3 units x 1 storey (9.6 x 4 m).
color = albedo x ambient occlusion ; normal = tangent normal ; mask = R tintable wall, G glass 1 / lit sign .5, B depth
"""
import sys, math, os, random, pickle, zlib
import bpy, numpy as np, shapely
from shapely.geometry import Polygon, box
from shapely import affinity
from PIL import Image, ImageDraw, ImageFont, ImageFilter
WORK, PICS, OUT = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
W, B, F = 9.6, 3.2, 3.1; RES = 1024; ZLO, ZHI = -.8, .3
UPPER = ["resid", "deco", "moor", "modern", "medina", "glass", "office", "side", "riad"]; STREET = ["shopA", "shopB", "shopC", "shopD", "shopE", "doors", "medinaG", "arcade"]; EXTRA = {"railing": 1.0, "clock": 9.6, "seats": .8}
M = dict(wall=((250, 250, 250), None, 1, "t"), wall2=((228, 226, 222), None, 1, "t"), trim=((246, 240, 228), "plaster", 2, ""), stone=((206, 184, 150), "stone_blocks", 1.4, ""), smooth=((214, 198, 172), "sandstone", 2, ""),
  white=((236, 234, 228), None, 1, ""), alu=((150, 154, 158), None, 1, ""), dark=((44, 44, 46), None, 1, ""), iron=((30, 30, 32), None, 1, ""), glass=((46, 58, 66), None, 1, "g"), glassl=((92, 108, 116), None, 1, "g"), curtain=((222, 206, 178), "fabric", .7, "g"), curtain2=((176, 112, 82), "fabric", .7, "g"),
  green=((38, 92, 74), "wood", 1, ""), blue=((44, 88, 132), "wood", 1, ""), brown=((112, 68, 40), "wood", 1, ""), wood=((138, 92, 56), "dark_wood", 1.2, ""), door=((98, 60, 36), "wood_planks", 1.2, ""), brass=((196, 148, 62), "brass", 1, ""), rust=((142, 96, 70), "rusty_metal", 1.5, ""), steel=((166, 170, 172), "corrugated_metal", 1.2, ""),
  black=((14, 14, 15), None, 1, ""), pot=((176, 92, 58), None, 1, ""), leaf=((64, 104, 46), "hedge", .8, ""), bloom=((206, 54, 112), "hedge", .6, ""), conc=((176, 170, 160), "concrete", 2, ""), pipe=((190, 186, 178), None, 1, ""), light=((255, 236, 196), None, 1, "g"), floor=((150, 134, 112), "terrazzo", 1, "g"), seat=((24, 118, 74), None, 1, ""))
ZEL = {}
rng = random.Random(7)
class G:
    def __init__(s): s.m = {}
    def add(s, mat, vs, fs):
        ...
g = G()
def bx(m, x0, x1, y0, y1, z0, z1):
    ...
def bev(m, x0, x1, y0, y1, z0, z1, b=.02):
    """box with a chamfered front"""
    ...
def flat(m, P, z):
    ...
def sides(m, P, z0, z1):
    ...
def ext(m, P, z0, z1): flat(m, P, z1); sides(m, P, z0, z1)
def cyl(m, cx, cy, r, z0, z1, n=20): ext(m, Polygon([(cx + r * math.cos(6.2832 * i / n), cy + r * math.sin(6.2832 * i / n)) for i in range(n)]), z0, z1)
def shape(cx, y0, w, h, k="rect"):
    ...
def grown(P, d): return P.buffer(d, join_style="mitre", mitre_limit=2)
HOLES = []
def hole(P, depth, m="wall"): HOLES.append(P); sides(m, P, -depth, 0)
def bars(P, z, step=.12, m="iron", rail=True, r=.011):
    ...
def frame(P, z, col="white", nx=2, ny=1, t=.055, cur=None, gl="glass"):
    """glazed frame filling the opening P at depth z"""
    ...
def louvre(m, x0, x1, y0, y1, z=.012, t=.05, n=None):
    ...
def sill(cx, w, y, m="trim", d=.12): bev(m, cx - w / 2 - .1, cx + w / 2 + .1, y - .09, y, -.02, d, .015)
def surround(P, t, m="trim", d=.05, base=True):
    ...
def plants(cx, w, y, z=.10, bloom=True):
    ...
def ac(x, y):
    ...
def pipe(x, y0, y1, r=.05, m="pipe"):
    ...
def course(y, h=.16, d=.09, m="trim", steps=2):
    ...
def zell(x0, x1, y0, y1, z=.012, s=1.0, kind="zellige"): bx(f"{kind}@{s}", x0, x1, y0, y1, 0, z)
def finish(H, back=None):
    ...

def bays():
    ...
def resid():
    ...
def deco():
    ...
def moor():
    ...
def riad():
    ...
def modern():
    ...
def medina():
    ...
def glass():
    ...
def office():
    ...
def side():
    ...

AR = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
SHOPS = [("Boulangerie El Baraka", "مخبزة البركة", (150, 40, 32)), ("Café Ziri", "مقهى زيري", (34, 66, 52)), ("Pharmacie Al Amal", "صيدلية الأمل", (20, 110, 74)), ("Téléboutique Oriental", "هواتف الشرق", (24, 70, 140)), ("Épicerie Lazaret", "مواد غذائية", (182, 116, 30)), ("Coiffure Salon", "صالون الحلاقة", (60, 34, 66)),
  ("Tissus Andalous", "الأثواب الأندلسية", (120, 26, 60)), ("Snack Angad", "سناك أنكاد", (190, 62, 28)), ("Librairie El Massira", "مكتبة المسيرة", (30, 58, 104)), ("Bijouterie Oujda", "مجوهرات وجدة", (48, 40, 32)), ("Pâtisserie Karane", "حلويات كران", (168, 92, 40)), ("Quincaillerie", "عقاقير", (66, 72, 78)),
  ("Épices du Souk", "عطارة السوق", (156, 72, 28)), ("Babouches & Cuir", "بلغة وجلد", (104, 62, 34)), ("Chaussures Sport", "أحذية رياضية", (26, 34, 48))]
def sign(fr, ar, c, ink=(250, 240, 214), style="board", w=1200, h=280):
    """board: framed; letters: on a plain ground; neon: glowing; stack: Arabic above French"""
    ...
C3 = lambda c, k=1.0: "#%d,%d,%d" % tuple(int(max(0, min(255, v * k))) for v in c)
def shelf(x0, x1, y, z, m="wood", d=.28): bx(m, x0, x1, y - .03, y, z - d, z + .02)
def rows(x0, x1, y0, y1, n, z, m="wood"):
    ...
def pottery(x0, x1, y0, y1, z):
    ...
def crates(x0, x1):
    """fruit in boxes, tipped towards the street"""
    ...
def sacks(x0, x1):
    ...
def lantern(x, y, z=.12):
    ...
ROOMS = ["bakery", "cafe", "pharmacy", "phones", "grocery", "barber", "fabrics", "snack", "library", "jeweller", "pastry", "hardware", "spices", "slippers", "shoes"]
PANES, GAPS = [], {}
c3 = lambda *c: "#%d,%d,%d" % c
def board(i, x0, x1, y0, y1, z=.14, c=None, ink=(250, 240, 214), style="board", frame=None, t=.03):
    ...
def opening(P, m="wall2", d=.12): HOLES.append(P); sides(m, P, -d, 0); q = P.bounds; bx("conc", q[0], q[2], 0, .165, -.14, -.008)
def pane(x0, x1, y0, y1, z=-.06, fm="alu", t=.045, nx=1, ny=1):
    """shop window: frame, and clear glass that only the near model shows"""
    ...
def base(x0, x1, h, m, z=.0, top="trim"): bx(m, x0, x1, 0, h, -.14, z + .02); bx(top, x0, x1, h, h + .04, -.16, z + .06)
def doorframe(a, b, h, m="alu", t=.05, leaf=None):
    """the door itself stands open, folded inwards"""
    ...
def lampwall(x, y): bx("iron", x - .012, x + .012, y + .1, y + .14, 0, .2); cyl("iron", x, y + .02, .09, .1, .2, 10); bx("light", x - .05, x + .05, y - .02, y + .02, .1, .2)
def spot(x, y, z=.3): bx("iron", x - .012, x + .012, y, y + .03, 0, z); bx("iron", x - .06, x + .06, y - .04, y + .03, z - .08, z); bx("light", x - .05, x + .05, y - .05, y - .04, z - .07, z - .01)
def tiles(x0, x1, y0, y1, c, s=.16, z=.02):
    ...
def f_bakery(i, x):
    ...
def f_cafe(i, x):
    ...
def f_pharmacy(i, x):
    ...
def f_phones(i, x):
    ...
def f_grocery(i, x):
    ...
def f_barber(i, x):
    ...
def f_fabrics(i, x):
    ...
def f_snack(i, x):
    ...
def f_library(i, x):
    ...
def f_jeweller(i, x):
    ...
def f_pastry(i, x):
    ...
def f_hardware(i, x):
    ...
def f_spices(i, x):
    ...
def f_slippers(i, x):
    ...
def f_shoes(i, x):
    ...
FRONTS = [f_bakery, f_cafe, f_pharmacy, f_phones, f_grocery, f_barber, f_fabrics, f_snack, f_library, f_jeweller, f_pastry, f_hardware, f_spices, f_slippers, f_shoes]
def shop(k):
    ...
def leafdoor(P, m, z=-.18, stud=False):
    ...
def doors():
    ...
def medinaG():
    ...
def arcade():
    ...
def railing():
    ...
def clock():
    ...
def seats():
    ...
SHEETS = {**{n: (globals()[n], 9.3) for n in UPPER}, **{f"shop{c}": ((lambda k: lambda: shop(k))(i), 4.0) for i, c in enumerate("ABCDE")}, "doors": (doors, 4.0), "medinaG": (medinaG, 4.0), "arcade": (arcade, 4.0), **{n: (globals()[n], h) for n, h in EXTRA.items()}}

lin = lambda c: tuple(((v / 255 + .055) / 1.055) ** 2.4 if v / 255 > .04045 else v / 255 / 12.92 for v in c) + (1,)
def image(key):
    """scan brightness normalised to a mean of one"""
    ...
def material(name, mode):
    ...
def rooms_behind(sc, name):
    """the lit interiors stand behind the openings while the front is photographed"""
    ...
def bake(name):
    ...
if __name__ == "__main__":
    for n in sys.argv[4:] or SHEETS: bake(n)
```
## Not included
- omitted (budget): 121 files — see `[omitted]` in Structure
- too large: public/draco/draco_decoder.js (702 KB), public/world/oujda/city.json (3896 KB), src/game/gameEngine.ts (253 KB)
