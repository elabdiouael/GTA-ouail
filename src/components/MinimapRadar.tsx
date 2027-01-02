import { useEffect, useRef } from 'react';
import { HudSnapshot } from '../game/types';
import { MAP_BOUNDS, baseMap, drawRoute, routeColor } from '../game/mapDraw';

interface MinimapRadarProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  /** small version for phones */
  compact?: boolean;
}

export function MinimapRadar({ hud, onOpenMap, compact = false }: MinimapRadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trailingHealthRef = useRef(hud.health);

  useEffect(() => {
    if (hud.health < trailingHealthRef.current) {
      const id = window.setTimeout(() => {
        trailingHealthRef.current = hud.health;
      }, 360);
      return () => clearTimeout(id);
    }
    trailingHealthRef.current = hud.health;
  }, [hud.health]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.56;
    const scale = hud.inVehicle ? 0.42 - Math.min(0.16, hud.speedKmh * 0.0011) : 0.62;

    // Ocean base background (tints subtly red/blue during active pursuit!)
    ctx.fillStyle = hud.wantedStars > 0 && hud.wantedFlashing ? '#17233b' : '#0e283b';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(hud.playerHeading - Math.PI);

    const toScreenX = (wx: number) => (wx - hud.playerX) * scale;
    const toScreenY = (wz: number) => (wz - hud.playerZ) * scale;

    const base = baseMap();
    ctx.drawImage(
      base.img,
      toScreenX(MAP_BOUNDS.x0),
      toScreenY(MAP_BOUNDS.z0),
      (MAP_BOUNDS.x1 - MAP_BOUNDS.x0) * scale,
      (MAP_BOUNDS.z1 - MAP_BOUNDS.z0) * scale
    );
    if (hud.gps) {
      const at = (x: number, z: number): [number, number] => [toScreenX(x), toScreenY(z)];
      drawRoute(ctx, hud.gps.route, hud.gps.from, hud.playerX, hud.playerZ, at, routeColor(hud.gps.custom), 4);
      if (hud.gps.custom) {
        const [tx, ty] = at(hud.gps.targetX, hud.gps.targetZ);
        const d = Math.max(1, Math.hypot(tx, ty) / (Math.min(w, h) * 0.44));
        ctx.fillStyle = routeColor(true);
        ctx.beginPath();
        ctx.arc(tx / d, ty / d, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    // 1. Render GTA-Style Police Vision Search Cones first (underneath blips)
    for (const blip of hud.blips) {
      if (!blip.visionCone || blip.heading === undefined) continue;
      const bx = toScreenX(blip.x);
      const by = toScreenY(blip.z);
      const coneLen = (blip.kind === 'police_heli' ? 58 : 42) * scale;
      // Forward vector in world XZ is (sin(h), cos(h)) -> canvas angle atan2(cos(h), sin(h))
      const centerAng = Math.atan2(Math.cos(blip.heading), Math.sin(blip.heading));
      const spread = blip.kind === 'police_heli' ? 0.65 : 0.48;

      ctx.fillStyle = hud.policeEvading
        ? 'rgba(56, 189, 248, 0.22)'
        : hud.wantedFlashing
        ? 'rgba(239, 68, 68, 0.26)'
        : 'rgba(59, 130, 246, 0.26)';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.arc(bx, by, coneLen, centerAng - spread, centerAng + spread);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Render World Blips
    for (const blip of hud.blips) {
      const bx = toScreenX(blip.x);
      const by = toScreenY(blip.z);
      if (blip.kind === 'mission') {
        const maxR = Math.min(w, h) * 0.44;
        const dist = Math.hypot(bx, by);
        const px = dist > maxR ? (bx / dist) * maxR : bx;
        const py = dist > maxR ? (by / dist) * maxR : by;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (blip.kind === 'police_heli') {
        ctx.fillStyle = hud.wantedFlashing ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx - 7, by);
        ctx.lineTo(bx + 7, by);
        ctx.moveTo(bx, by - 7);
        ctx.lineTo(bx, by + 7);
        ctx.stroke();
      } else if (blip.kind === 'swat' || blip.kind === 'roadblock') {
        ctx.fillStyle = hud.wantedFlashing ? '#f97316' : '#ef4444';
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
        ctx.restore();
      } else if (blip.kind === 'police') {
        ctx.fillStyle = hud.wantedFlashing ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'customs') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bx - 3.2, by - 3.2, 6.4, 6.4);
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(bx - 3.2, by - 3.2, 6.4, 6.4);
      } else if (blip.kind === 'helicopter') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(bx - 3.5, by - 3.5, 7, 7);
      } else if (blip.kind === 'ramp') {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.fillRect(bx - 2, by - 2, 4, 4);
      } else if (blip.kind === 'vehicle') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.beginPath();
        ctx.arc(bx, by, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Subtle radar inner frame border (pulses red/blue when wanted)
    ctx.strokeStyle =
      hud.wantedStars > 0
        ? hud.policeEvading
          ? 'rgba(56, 189, 248, 0.7)'
          : hud.wantedFlashing
          ? 'rgba(239, 68, 68, 0.75)'
          : 'rgba(59, 130, 246, 0.75)'
        : 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = hud.wantedStars > 0 ? 2.2 : 1.5;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    // Player Forward Directional Chevron at center (tints cyan when stealth-crouching!)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = hud.crouching ? '#38bdf8' : '#ffffff';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [
    hud.playerX,
    hud.playerZ,
    hud.playerHeading,
    hud.blips,
    hud.gps,
    hud.inVehicle,
    hud.speedKmh,
    hud.cityProgress,
    hud.wantedFlashing,
    hud.wantedStars,
    hud.policeEvading,
    hud.crouching,
  ]);

  const hpPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (trailingHealthRef.current / hud.maxHealth) * 100));
  const armorPct = Math.max(0, Math.min(100, hud.armor));
  const energyPct = Math.max(0, Math.min(100, hud.inVehicle ? hud.nitroRatio * 100 : hud.stamina));

  return (
    <div className={`pointer-events-auto flex flex-col gap-1.5 ${compact ? 'w-[150px]' : 'w-[212px] sm:w-[236px]'}`}>
      {hud.gps && hud.gps.turn !== 'arrive' && (hud.inVehicle || hud.gps.custom) && (
        <div className="flex items-center gap-2 bg-[#0b0e14]/90 px-2 py-1.5" data-testid="gps-turn">
          <svg viewBox="0 0 24 24" className="w-7 h-7 shrink-0" fill="none" stroke={routeColor(hud.gps.custom)} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {hud.gps.turn === 'straight' ? (
              <path d="M12 21V4M6 10l6-6 6 6" />
            ) : (
              <path d="M7 21v-9h12M14 6l6 6-6 6" transform={hud.gps.turn === 'left' ? 'translate(24 0) scale(-1 1)' : undefined} />
            )}
          </svg>
          <div className="min-w-0 leading-tight">
            <div className="font-mono-hud text-sm font-bold text-white">
              {hud.gps.turnInM > 950 ? `${(hud.gps.turnInM / 1000).toFixed(1)} km` : `${Math.round(hud.gps.turnInM / 10) * 10} m`}
            </div>
            <div className="text-[11px] text-slate-300 truncate">{hud.gps.street || 'Continue on the road'}</div>
          </div>
          <div className="ml-auto text-right text-[11px] leading-tight text-slate-300 shrink-0">
            <div className="font-mono-hud text-white">{(hud.gps.distanceM / 1000).toFixed(1)} km</div>
            <div>{hud.gps.etaMin} min</div>
          </div>
        </div>
      )}

      {hud.policeEvading && (
        <div className="bg-[#0b0e14]/90 border border-sky-400/50 px-2 py-1">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-wider uppercase text-sky-300 mb-0.5">
            <span>Evading SC-PD</span>
            <span className="font-mono-hud">{Math.round((1 - hud.wantedCooldownRatio) * 100)}%</span>
          </div>
          <div className="h-1 bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-150"
              style={{ width: `${Math.max(4, (1 - hud.wantedCooldownRatio) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap();
        }}
        aria-label="Open the GPS map, mechanic delivery and fast travel"
        className="relative overflow-hidden border-2 border-[#0b0e14] bg-[#0e283b] shadow-[0_6px_22px_rgba(0,0,0,0.65)] cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <canvas ref={canvasRef} data-radar="" width={236} height={140} className={`block w-full ${compact ? 'h-[89px]' : 'h-[126px] sm:h-[140px]'}`} />
        <span className="absolute top-1.5 left-2 text-[10px] font-semibold tracking-wider text-white/85 uppercase hud-text-stroke">
          N · GPS
        </span>
        {hud.crouching && !hud.inVehicle && (
          <span className="absolute top-1.5 right-2 text-[10px] font-bold tracking-wider text-sky-300 uppercase hud-text-stroke">
            Stealth
          </span>
        )}
      </button>

      {/* Classic GTA Integrated Vitality Bars flush beneath Minimap */}
      <div className="grid grid-cols-12 gap-1 bg-[#0b0e14]/90 p-1 shadow-[0_4px_14px_rgba(0,0,0,0.6)]">
        <div className="col-span-6 relative h-2.5 bg-[#1e2620] overflow-hidden" aria-label={`Health ${hud.health}%`}>
          <div
            className="absolute inset-y-0 left-0 bg-red-500/75 transition-all duration-300"
            style={{ width: `${ghostPct}%` }}
          />
          <div
            className={`absolute inset-y-0 left-0 transition-all duration-100 ${
              hpPct < 30 ? 'bg-red-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <div className="col-span-3 relative h-2.5 bg-[#16222c] overflow-hidden" aria-label={`Armor ${hud.armor}%`}>
          <div className="absolute inset-y-0 left-0 bg-sky-400 transition-all duration-100" style={{ width: `${armorPct}%` }} />
        </div>
        <div
          className="col-span-3 relative h-2.5 bg-[#292316] overflow-hidden"
          aria-label={hud.inVehicle ? 'Nitro boost' : 'Stamina'}
        >
          <div className="absolute inset-y-0 left-0 bg-amber-400 transition-all duration-100" style={{ width: `${energyPct}%` }} />
        </div>
      </div>
    </div>
  );
}
