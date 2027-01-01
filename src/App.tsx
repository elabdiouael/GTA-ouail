import { useEffect, useRef, useState } from 'react';
import { Gta7GameEngine } from './game/gameEngine';
import { REALISTIC_GRAPHICS_DEFAULTS } from './game/realismPipeline';
import { HudSnapshot } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { NoWebGl, hasWebGl } from './components/NoWebGl';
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

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Gta7GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [graphicsOpen, setGraphicsOpen] = useState(false);
  const [failed, setFailed] = useState(() => !hasWebGl());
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
    if (import.meta.env.DEV) (window as unknown as { __game: Gta7GameEngine }).__game = engine; // for automated checks

    return () => {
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
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onCycleRadio={() => engineRef.current?.cycleRadio()}
          onToggleMouseAim={() => engineRef.current?.toggleMouseAimLock()}
          onSetSensitivity={(val) => engineRef.current?.setMouseSensitivity(val)}
          onTriggerAction={(action, active) => engineRef.current?.triggerVirtualAction(action, active)}
          onVirtualMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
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
        />
      )}
    </div>
  );
}