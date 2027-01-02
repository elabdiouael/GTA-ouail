import { ReactNode, useState } from 'react';
import { Crosshair, Eye, Gamepad2, Maximize, Minimize, Pause, Phone, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { GraphicsSettings, HudSnapshot, WeaponId } from '../game/types';
import { MinimapRadar } from './MinimapRadar';
import { GraphicsDrawer } from './GraphicsDrawer';
import { TouchAction, TouchControls } from './TouchControls';
import { canFullscreen, toggleFullscreen, useFullscreen } from '../screen';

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
  onTriggerAction: (action: TouchAction, active?: boolean) => void;
  onVirtualMove: (x: number, y: number) => void;
  onVirtualLook: (dx: number, dy: number) => void;
  /** played with fingers: phone layout with on-screen controls */
  touch: boolean;
}

const WEAPON_OPTIONS: { id: WeaponId; key: string; label: string }[] = [
  { id: 'unarmed', key: '1', label: 'Combo' },
  { id: 'pistol', key: '2', label: 'Pistol' },
  { id: 'carbine', key: '3', label: 'Carbine' },
  { id: 'shotgun', key: '4', label: 'Shotgun' },
];

export function GameHud(props: GameHudProps) {
  const [pad, setPad] = useState<boolean | null>(null);          // the gamepad button overrides what the device suggests
  return pad ?? props.touch ? <PhoneHud {...props} onHidePad={props.touch ? null : () => setPad(false)} /> : <DesktopHud {...props} onShowPad={() => setPad(true)} />;
}

/** Dynamic crosshair, hit markers and the health of whoever is in the sights. */
function AimCrosshair({ hud }: { hud: HudSnapshot }) {
  if (hud.inVehicle || hud.weapon === 'unarmed') return null;
  const hit = hud.hitFeedback, on = hud.aimTargetZone;
  const color = on === 'head' ? '#ef4444' : on === 'body' ? '#f97316' : '#ffffff';
  const show = hud.aiming || on !== 'none', sights = hud.aiming && hud.cameraMode === 'eyes';   // looking through the gun's own sights
  return (
    <div data-testid="aim-crosshair" className="fixed left-1/2 top-1/2 pointer-events-none">
      {/* the engine writes the real spread into --s every frame */}
      <div id="reticle" className={`reticle ${sights ? 'opacity-0' : ''}`} data-full={show ? '1' : ''} data-ring={hud.weapon === 'shotgun' ? '1' : ''} style={{ color }}>
        <i /><b /><b /><b /><b />
      </div>
      {hit && (
        <svg key={hit.seq} viewBox="0 0 28 28" className="reticle-hit" stroke={hit.down ? '#ef4444' : hit.zone === 'head' ? '#fbbf24' : '#ffffff'} strokeWidth={hit.down ? 3 : 2.2} strokeLinecap="round">
          <path d="M5 5 L10 10 M23 5 L18 10 M5 23 L10 18 M23 23 L18 18" />
        </svg>
      )}
      {hit?.zone === 'head' && <div data-testid="hit-damage-callout" key={`d${hit.seq}`} className="absolute left-7 -top-3 whitespace-nowrap font-display font-extrabold text-lg text-red-500 hud-num-stroke">{`HEAD -${hit.damage}`}</div>}
      {hud.aimBlocked && hud.aiming && <svg viewBox="0 0 20 20" className="reticle-blocked" stroke="#ef4444" strokeWidth="3" strokeLinecap="round"><path d="M4 4 L16 16 M16 4 L4 16" /></svg>}
      {hud.reloading && <div className="absolute top-6 -translate-x-1/2 text-[11px] font-bold tracking-wider uppercase text-white hud-text-stroke">Reloading</div>}
      {hud.aimTargetHp !== null && hud.aiming && (
        <div className="absolute top-5 -translate-x-1/2 w-10 bg-[#0b0e14]/70 p-[1px]">
          <div className="h-[3px]" style={{ width: `${Math.max(0, Math.min(100, hud.aimTargetHp))}%`, background: color }} />
        </div>
      )}
    </div>
  );
}

function Banner({ hud, className }: { hud: HudSnapshot; className: string }) {
  if (!hud.bannerText) return null;
  return (
    <div className={`fixed ${className} left-1/2 -translate-x-1/2 w-[90vw] max-w-md text-center pointer-events-none`}>
      <div
        className={`font-display text-2xl sm:text-4xl font-extrabold italic tracking-wider uppercase hud-num-stroke ${
          hud.bannerTone === 'red'
            ? 'text-red-400'
            : hud.bannerTone === 'cyan'
            ? 'text-sky-300'
            : 'text-amber-400'
        }`}
      >
        {hud.bannerText}
      </div>
      {hud.bannerSubtext && (
        <div className="text-xs sm:text-sm font-semibold text-white hud-text-stroke mt-0.5">
          {hud.bannerSubtext}
        </div>
      )}
    </div>
  );
}

/** GTA busted arrest warning bar */
function ArrestBar({ hud }: { hud: HudSnapshot }) {
  if (hud.bustedProgress <= 0.04) return null;
  return (
    <div className="w-60 sm:w-72 bg-[#0b0e14]/92 border border-red-500 px-3 py-2 shadow-[0_8px_24px_rgba(220,38,38,0.45)]">
      <div className="flex items-center justify-between text-[11px] font-bold tracking-wider uppercase text-red-400 mb-1">
        <span>Police Arresting!</span>
        <span>{hud.inVehicle ? 'Gas Out!' : 'Sprint / Roll!'}</span>
      </div>
      <div className="h-2 bg-slate-900 overflow-hidden">
        <div
          className="h-full bg-red-500 transition-all duration-75"
          style={{ width: `${Math.min(100, hud.bustedProgress * 100)}%` }}
        />
      </div>
    </div>
  );
}

const STAR = '12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3';
function WantedStars({ hud, className }: { hud: HudSnapshot; className: string }) {
  return (
    <div className={className} aria-label={`Wanted level ${hud.wantedStars} of 5`}>
      {[1, 2, 3, 4, 5].map((starIdx) => {
        const active = starIdx <= hud.wantedStars;
        const fill = !active ? 'rgba(11, 14, 20, 0.72)' : hud.policeEvading ? '#38bdf8' : hud.wantedFlashing ? '#ef4444' : '#f59e0b';
        return (
          <svg key={starIdx} viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5 short:!w-4 short:!h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
            <polygon points={STAR} fill={fill} stroke={active ? '#0b0e14' : 'rgba(226, 232, 240, 0.55)'} strokeWidth="1.6" />
          </svg>
        );
      })}
    </div>
  );
}

/** Compact layout for phones: map top left, status top right, both thumbs free at the bottom. */
function PhoneHud({ hud, graphicsOpen, onToggleGraphics, onUpdateGraphics, onPause, onToggleMute, onSelectWeapon, onCycleCamera, onCycleRadio, onToggleMouseAim, onSetSensitivity, onTriggerAction, onVirtualMove, onVirtualLook, onHidePad }: GameHudProps & { onHidePad: (() => void) | null }) {
  const full = useFullscreen();
  const armed = hud.weapon !== 'unarmed', police = hud.vehicleKind === 'police' || hud.vehicleKind === 'swat';
  const slot = WEAPON_OPTIONS.findIndex((w) => w.id === hud.weapon);
  return (
    <div data-testid="phone-hud" className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      {hud.health > 0 && hud.health < 30 && <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 70px rgba(220, 38, 38, 0.6)' }} />}
      <TouchControls
        mode={!hud.inVehicle ? 'foot' : hud.vehicleKind === 'helicopter' ? 'heli' : 'car'}
        armed={armed}
        crouching={hud.crouching}
        police={police}
        enter={touchVerb(hud.interactPrompt)}
        cover={hud.inCover ? 'in' : hud.canCover ? 'near' : 'none'}
        aiming={hud.aimHeld}
        lowAmmo={armed && !hud.reloading && hud.ammo <= ({ pistol: 4, carbine: 10, shotgun: 3, unarmed: 0 })[hud.weapon]}
        onMove={onVirtualMove}
        onLook={onVirtualLook}
        onAction={onTriggerAction}
        onCamera={onCycleCamera}
        onRadio={onCycleRadio}
      />

      <div className="safe-pad absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 [--pad:10px]">
        <div className="flex items-start gap-2 min-w-0">
          <MinimapRadar hud={hud} onOpenMap={onPause} compact />
          <div className="min-w-0 max-w-[190px] portrait:hidden space-y-1">
            {hud.missionTitle && (
              <div className="bg-[#0b0e14]/70 px-2 py-1 border-l-2 border-amber-500 text-[10px] leading-tight">
                <div className="font-bold tracking-wide text-amber-400 uppercase truncate">{hud.missionTitle}</div>
                {hud.missionDistanceM !== null && <div className="font-mono-hud text-white">{hud.missionDistanceM} m</div>}
              </div>
            )}
            {hud.wantedStars > 0 && hud.policeDispatchText && (
              <div className={`bg-[#0b0e14]/70 px-2 py-1 border-l-2 text-[10px] font-bold truncate ${hud.policeEvading ? 'border-sky-400 text-sky-300' : 'border-red-500 text-red-300'}`}>{hud.policeDispatchText}</div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="pointer-events-auto flex gap-1.5">
            {onHidePad && <TopButton label="Hide on-screen controls" onPress={onHidePad}><Gamepad2 className="w-5 h-5 text-emerald-400" /></TopButton>}
            {!hud.inVehicle && <TopButton label={hud.cameraMode === 'eyes' ? 'Look from behind' : 'Look through the eyes'} onPress={onCycleCamera}><Eye className={`w-5 h-5 ${hud.cameraMode === 'eyes' ? 'text-amber-400' : ''}`} /></TopButton>}
            <TopButton label={hud.muted ? 'Sound on' : 'Sound off'} onPress={onToggleMute}>{hud.muted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}</TopButton>
            <TopButton label="Settings" onPress={onToggleGraphics}><Sliders className="w-5 h-5" /></TopButton>
            {canFullscreen() && <TopButton label={full ? 'Leave full screen' : 'Full screen'} onPress={toggleFullscreen}>{full ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}</TopButton>}
            <TopButton label="Pause and map" onPress={onPause}><Pause className="w-5 h-5" /></TopButton>
          </div>
          <div className="flex items-center gap-2">
            <WantedStars hud={hud} className="flex items-center gap-0.5" />
            <span data-testid="hud-cash" className="font-display text-xl font-extrabold text-emerald-400 hud-num-stroke leading-none">{hud.cash.toLocaleString()} DH</span>
          </div>
          {!hud.inVehicle && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Next weapon"
              onClick={() => onSelectWeapon(WEAPON_OPTIONS[(slot + 1) % WEAPON_OPTIONS.length].id)}
              className="pointer-events-auto h-10 min-w-[104px] px-3 flex items-center justify-between gap-2 bg-[#0b0e14]/70 active:bg-amber-500 border border-white/25 text-xs font-bold text-white"
            >
              <span>{WEAPON_OPTIONS[slot]?.label}</span>
              <span className="font-mono-hud text-amber-300">{armed ? hud.ammo : '▸'}</span>
            </button>
          )}
        </div>
      </div>

      <AimCrosshair hud={hud} />
      <Banner hud={hud} className="top-32 short:top-[74px] px-4" />

      <div className="safe-pad absolute bottom-0 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 [--pad:10px] portrait:bottom-64">
        <ArrestBar hud={hud} />
        {hud.customsPrompt && (
          <button type="button" onClick={() => onTriggerAction('customs')} className="pointer-events-auto min-h-11 px-4 bg-[#0b0e14]/85 active:bg-sky-400 border border-sky-400 text-xs font-bold text-sky-300">
            {plain(hud.customsPrompt)}
          </button>
        )}
        {hud.interactPrompt && <div data-testid="interact-prompt" className="text-xs font-semibold text-white hud-text-stroke">{plain(hud.interactPrompt)}</div>}
        {hud.inVehicle && (
          <div data-testid="vehicle-hud" className="text-center hud-text-stroke leading-none">
            <div className="font-mono-hud text-3xl font-bold text-white">
              {hud.speedKmh}
              <span className="ml-1 text-[10px] text-slate-200">KM/H</span>
            </div>
            <div className="mt-1 text-[10px] font-semibold text-amber-300">
              {hud.vehicleName} · {hud.vehicleKind === 'helicopter' ? `${hud.altitudeM} m` : `G${hud.gear}`} · {hud.vehicleHealth}%
            </div>
          </div>
        )}
      </div>

      <GraphicsDrawer open={graphicsOpen} graphics={hud.graphics} mouseSensitivity={hud.mouseSensitivity} mouseAimLocked={hud.mouseAimLocked} onClose={onToggleGraphics} onUpdate={onUpdateGraphics} onSetSensitivity={onSetSensitivity} onToggleMouseAim={onToggleMouseAim} touch />
    </div>
  );
}

/** "[E] Drive Petit Taxi" without the key nobody has on a phone */
/** '[E] Open the door' -> 'Open': the word on the yellow touch button */
const touchVerb = (t: string | null) => (!t || !t.startsWith('[') ? null : /\] (Open|Close|Buy|Fly)\b/.exec(t)?.[1] ?? 'Get in');
const plain = (t: string) => t.replace(/^\[\w+\] /, '');

function TopButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <button type="button" tabIndex={-1} aria-label={label} onClick={onPress} className="w-11 h-11 flex items-center justify-center bg-[#0b0e14]/60 active:bg-amber-500 active:text-[#0b0e14] text-white border border-white/25">
      {children}
    </button>
  );
}

function DesktopHud({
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
  onShowPad,
}: GameHudProps & { onShowPad: () => void }) {
  const lowHp = hud.health > 0 && hud.health < 30;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 95px rgba(220, 38, 38, 0.55)',
          }}
        />
      )}

      {/* TOP ROW: Mission Strip (Top-Left) + GTA Classic Cash / Wanted / Police Dispatch / Utility (Top-Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 w-full min-w-0">
        <div className="min-w-0 flex-1 max-w-[175px] sm:max-w-sm space-y-1.5">
          {hud.missionTitle && (
            <div className="bg-[#0b0e14]/82 px-2.5 sm:px-3.5 py-1.5 sm:py-2 border-b-2 border-amber-500">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold tracking-wider text-amber-400 uppercase truncate">
                <span className="truncate">{hud.missionTitle}</span>
                {hud.missionDistanceM !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-hud text-white shrink-0">{hud.missionDistanceM}m</span>
                  </>
                )}
              </div>
              <div className="hidden sm:block text-xs text-slate-200 mt-0.5 leading-snug">
                {hud.missionObjective}
              </div>
            </div>
          )}

          {/* Live Police Tactical Scanner Ticker when Wanted */}
          {hud.wantedStars > 0 && hud.policeDispatchText && (
            <div
              data-testid="police-dispatch-ticker"
              className={`bg-[#0b0e14]/88 px-2.5 sm:px-3 py-1.5 border-l-2 ${
                hud.policeEvading ? 'border-sky-400 text-sky-300' : 'border-red-500 text-red-300'
              }`}
            >
              <div className="text-[10px] font-mono-hud font-bold tracking-wider uppercase truncate">
                {hud.policeDispatchText}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Utility Controls, Wanted Stars, Cash, District & 4-Slot Arsenal */}
        <div className="flex flex-col items-end gap-1 sm:gap-1.5 shrink-0">
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open the phone: map, GPS and mechanic"
              title="Mechanic Delivery & Map [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMechanic();
              }}
              className="h-8 px-2 flex items-center gap-1 bg-[#0b0e14]/82 hover:bg-amber-500 hover:text-[#0b0e14] text-amber-300 border border-white/15 cursor-pointer transition-colors text-[11px] font-bold uppercase"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mechanic</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle on-screen touch gamepad"
              title="On-Screen Controls"
              onClick={(e) => {
                e.currentTarget.blur();
                onShowPad();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-slate-200 border border-white/15 cursor-pointer transition-colors"
            >
              <Gamepad2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.mouseAimLocked ? 'Unlock mouse aim' : 'Lock mouse aim to screen'}
              title="Mouse Screen Lock [J]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMouseAim();
              }}
              className={`w-8 h-8 flex items-center justify-center border cursor-pointer transition-colors ${
                hud.mouseAimLocked
                  ? 'bg-sky-400 text-[#0b0e14] border-sky-300'
                  : 'bg-[#0b0e14]/82 hover:bg-[#1a2232] text-sky-300 border-white/15'
              }`}
            >
              <Crosshair className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Realism and Filmic FX settings"
              title="Controls & Realism FX [G]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGraphics();
              }}
              className={`w-8 h-8 flex items-center justify-center border cursor-pointer transition-colors ${
                graphicsOpen
                  ? 'bg-amber-500 text-[#0b0e14] border-amber-400'
                  : 'bg-[#0b0e14]/82 hover:bg-[#1a2232] text-amber-300 border-white/15'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cycle time of day"
              title="Time of Day [T]"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleTime();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-amber-300 border border-white/15 cursor-pointer transition-colors"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-slate-200 border border-white/15 cursor-pointer transition-colors"
            >
              {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game and open map"
              title="Pause / Map [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-white border border-white/15 cursor-pointer transition-colors"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          <WantedStars hud={hud} className="flex items-center gap-0.5 sm:gap-1 mt-0.5" />

          <div
            data-testid="hud-cash"
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-wide text-emerald-400 hud-num-stroke leading-none"
          >
            {hud.cash.toLocaleString()} DH
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-medium text-slate-100 hud-text-stroke">
            <span>{hud.district}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-hud text-amber-300">{hud.clockText}</span>
          </div>

          {/* 4-Slot On-Foot Arsenal */}
          {!hud.inVehicle && (
            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 mt-1 bg-[#0b0e14]/84 p-0.5 sm:p-1 border border-white/12">
              {WEAPON_OPTIONS.map((opt) => {
                const selected = hud.weapon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectWeapon(opt.id);
                    }}
                    className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      selected ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    [{opt.key}] {opt.label}
                  </button>
                );
              })}
              {hud.weapon !== 'unarmed' && (
                <span className="hidden sm:inline px-2 text-[11px] font-mono-hud text-amber-300">
                  {hud.ammo}/{hud.maxAmmo}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <AimCrosshair hud={hud} />
      <Banner hud={hud} className="top-36 sm:top-20" />

      {/* BOTTOM ROW: Minimap Radar (Left) · Busted / Customs / Interact Prompts (Center) · Speedometer & RPM (Right) */}
      <div className="flex items-end justify-between gap-4">
        <MinimapRadar hud={hud} onOpenMap={onPause} />

        <div className="mb-3 flex flex-col items-center gap-1.5">
          <ArrestBar hud={hud} />

          {/* Garage prompt */}
          {hud.customsPrompt && (
            <button
              type="button"
              onClick={() => onTriggerAction('customs')}
              className="pointer-events-auto bg-[#0b0e14]/92 hover:bg-sky-400 hover:text-[#0b0e14] border border-sky-400 px-4 py-1.5 text-xs sm:text-sm font-bold text-sky-300 shadow-[0_6px_18px_rgba(0,0,0,0.65)] cursor-pointer transition-colors"
            >
              {hud.customsPrompt}
            </button>
          )}

          {hud.canCover && (
            <div data-testid="cover-prompt" className="bg-[#0b0e14]/88 border border-sky-400/60 px-4 py-1.5 text-sm font-semibold text-white">[Q] Take cover</div>
          )}
          {hud.interactPrompt && (
            <button
              type="button"
              onClick={() => onTriggerAction('enter')}
              data-testid="interact-prompt"
              className="pointer-events-auto bg-[#0b0e14]/88 hover:bg-amber-500 hover:text-[#0b0e14] border border-amber-400/70 px-4 py-1.5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(0,0,0,0.65)] cursor-pointer transition-colors"
            >
              {hud.interactPrompt}
            </button>
          )}
        </div>

        {/* Bottom-Right Vehicle Speedometer + Live RPM Tachometer + Chassis Integrity */}
        <div className="flex flex-col items-end gap-1.5 min-w-[175px]">
          {hud.inVehicle ? (
            <div
              data-testid="vehicle-hud"
              className="bg-[#0b0e14]/86 border-b-2 border-amber-500 px-4 py-2.5 text-right shadow-[0_6px_22px_rgba(0,0,0,0.65)] min-w-[195px]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                <span className="truncate max-w-[135px]">{hud.vehicleName}</span>
                <span className="font-mono-hud text-[10px] text-slate-300">{hud.vehicleHealth}% HP</span>
              </div>

              <div className="flex items-baseline justify-end gap-2 mt-0.5">
                <span className="font-display text-5xl font-extrabold text-white font-mono-hud leading-none">
                  {hud.speedKmh}
                </span>
                <div className="flex flex-col items-start">
                  <span className="text-[10px] font-bold text-slate-300 uppercase">KM/H</span>
                  <span className="text-xs font-mono-hud font-bold text-amber-400">
                    {hud.vehicleKind === 'helicopter' ? `ALT ${hud.altitudeM}M` : `G${hud.gear}`}
                  </span>
                </div>
              </div>

              {/* Segmented Live RPM Tachometer Strip */}
              <div className="grid grid-cols-12 gap-0.5 mt-1.5" aria-label="Engine RPM">
                {Array.from({ length: 12 }).map((_, idx) => {
                  const lit = hud.rpmRatio * 12 >= idx + 1;
                  const segColor =
                    idx >= 9 ? 'bg-red-500' : idx >= 6 ? 'bg-amber-400' : 'bg-emerald-400';
                  return (
                    <div
                      key={idx}
                      className={`h-1.5 transition-colors duration-75 ${lit ? segColor : 'bg-white/10'}`}
                    />
                  );
                })}
              </div>

              <div className="pointer-events-auto flex items-center justify-end gap-2 mt-1.5 text-[11px] text-slate-300">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTriggerAction('horn');
                  }}
                  className={`cursor-pointer font-semibold ${
                    hud.sirenActive ? 'text-red-400' : 'hover:text-white'
                  }`}
                >
                  [H] {hud.vehicleKind === 'police' || hud.vehicleKind === 'swat' ? (hud.sirenActive ? 'Siren ON' : 'Siren') : 'Horn'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleCamera();
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  [V] {hud.cameraMode}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleRadio();
                  }}
                  className="hover:text-white cursor-pointer truncate max-w-[85px]"
                >
                  [R] {hud.radioStation.split('·')[0].trim()}
                </button>
              </div>
            </div>
          ) : (
            <div className="text-right text-[11px] text-slate-200/85 hud-text-stroke hidden sm:block">
              {hud.weapon === 'unarmed' ? '[LMB] Punch · [RMB] Block · [Space] Jump/Dodge' : '[Q] Cover · [RMB] Aim · [Space] Hood Vault'} · [Ctrl] Crouch · [C] Slide/Roll · [1-4] Weapons · [E] Drive · [P] Mechanic
            </div>
          )}
        </div>
      </div>

      <GraphicsDrawer
        open={graphicsOpen}
        graphics={hud.graphics}
        mouseSensitivity={hud.mouseSensitivity}
        mouseAimLocked={hud.mouseAimLocked}
        onClose={onToggleGraphics}
        onUpdate={onUpdateGraphics}
        onSetSensitivity={onSetSensitivity}
        onToggleMouseAim={onToggleMouseAim}
      />
    </div>
  );
}
