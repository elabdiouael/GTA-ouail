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

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Gta7GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [graphicsOpen, setGraphicsOpen] = useState(false);
  const [failed, setFailed] = useState(() => !hasWebGl());
  const [lost, setLost] = useState(false);
  const [upright, setUpright] = useState(false);
  const touch = useTouch(), portrait = usePortrait();
  // the same functions on every render, so the on-screen controls never redraw under a thumb
  const thumbs = useMemo(() => ({
    move: (x: number, y: number) => engineRef.current?.setVirtualMove(x, y),
    look: (dx: number, dy: number) => engineRef.current?.setVirtualLook(dx, dy),
    action: (a: TouchAction, on?: boolean) => engineRef.current?.triggerVirtualAction(a, on),
    camera: () => engineRef.current?.cycleCamera(),
    radio: () => engineRef.current?.cycleRadio(),
  }), []);
  const [modalTab, setModalTab] = useState<'gps' | 'mechanic' | 'controls'>('gps');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyG' && document.body.dataset.state === 'playing') {
        setGraphicsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || failed) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    let engine: Gta7GameEngine;
    try {
      engine = new Gta7GameEngine(container, setHud, autostart);
    } catch (e) {
      console.error('the 3D engine could not start', e);
      setFailed(true);
      return;
    }
    engineRef.current = engine;
    const canvas = container.querySelector('canvas'), onLost = (e: Event) => { e.preventDefault(); engine.pauseGame(); setLost(true); };   // the phone took the graphics memory back
    canvas?.addEventListener('webglcontextlost', onLost);
    if (import.meta.env.DEV) (window as unknown as { __game: Gta7GameEngine }).__game = engine; // for automated checks

    return () => {
      canvas?.removeEventListener('webglcontextlost', onLost);
      engine.dispose();
      engineRef.current = null;
    };
  }, [failed]);

  if (failed) return <NoWebGl />;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        className="fixed inset-0 w-full h-full"
      />

      {hud.gameState === 'title' && (
        <TitleScreen
          timeOfDay={hud.timeOfDay}
          cityProgress={hud.cityProgress}
          onStart={(where) => engineRef.current?.startGame(where)}
          onSelectTimeOfDay={(tod) => engineRef.current?.setTimeOfDay(tod)}
          touch={touch}
        />
      )}

      {hud.gameState === 'playing' && (
        <GameHud
          hud={hud}
          graphicsOpen={graphicsOpen}
          onToggleGraphics={() => setGraphicsOpen((prev) => !prev)}
          onUpdateGraphics={(patch) => engineRef.current?.updateGraphics(patch)}
          onPause={() => {
            setModalTab('gps');
            engineRef.current?.pauseGame();
          }}
          onOpenMechanic={() => {
            setModalTab('mechanic');
            engineRef.current?.pauseGame();
          }}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onCycleTime={() => engineRef.current?.cycleTimeOfDay()}
          onSelectWeapon={(w) => engineRef.current?.selectWeapon(w)}
          onCycleCamera={thumbs.camera}
          onCycleRadio={thumbs.radio}
          onToggleMouseAim={() => engineRef.current?.toggleMouseAimLock()}
          onSetSensitivity={(val) => engineRef.current?.setMouseSensitivity(val)}
          onTriggerAction={thumbs.action}
          onVirtualMove={thumbs.move}
          onVirtualLook={thumbs.look}
          touch={touch}
        />
      )}

      {(hud.gameState === 'paused' || hud.gameState === 'gameover') && (
        <StatusModal
          hud={hud}
          initialTab={modalTab}
          onResume={() => engineRef.current?.resumeGame()}
          onRespawn={() => engineRef.current?.respawnPlayer()}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
          onTeleport={(districtId) => engineRef.current?.teleportToDistrict(districtId)}
          onSetWaypoint={(p) => engineRef.current?.setWaypoint(p)}
          onStartMission={(idx) => engineRef.current?.startMissionByIndex(idx)}
          onSelectTimeOfDay={(tod) => engineRef.current?.setTimeOfDay(tod)}
          onDeliverVehicle={(specId) => engineRef.current?.deliverVehicle(specId)}
          touch={touch}
        />
      )}

      {touch && portrait && !upright && <RotateHint onDismiss={() => setUpright(true)} />}
      {lost && (
        <div role="alertdialog" aria-label="Graphics stopped" className="fixed inset-0 z-50 bg-[#0b0e14] flex flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="max-w-sm text-sm text-slate-200">Your device took back the graphics memory. Close other tabs and apps, then start again.</p>
          <button type="button" onClick={() => window.location.reload()} className="px-7 py-3 bg-amber-500 active:bg-amber-400 text-[#0b0e14] font-display text-xl font-extrabold tracking-wider uppercase">Restart the game</button>
        </div>
      )}
    </div>
  );
}