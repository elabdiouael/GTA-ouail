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

/** North-up GPS map: drag to pan, wheel or buttons to zoom, click to set the destination. */
export function CityMap({ hud, onSetWaypoint }: CityMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [view, setView] = useState({ cx: hud.playerX, cz: hud.playerZ, scale: 0.42 });
  const [size, setSize] = useState({ w: 640, h: 360 });
  const drag = useRef<{ x: number; y: number; cx: number; cz: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = canvasRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoom = useCallback((f: number, ax = 0, ay = 0) => {
    setView((v) => {
      const scale = clamp(v.scale * f, 0.09, 4);
      return { scale, cx: clamp(v.cx + ax / v.scale - ax / scale, MAP_BOUNDS.x0, MAP_BOUNDS.x1), cz: clamp(v.cz + ay / v.scale - ay / scale, MAP_BOUNDS.z0, MAP_BOUNDS.z1) };
    });
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v: MapView = { ...view, ...size };
    drawMap(c, v);
    const X = (x: number, z: number): [number, number] => [(x - v.cx) * v.scale + v.w / 2, (z - v.cz) * v.scale + v.h / 2];
    if (hud.gps) drawRoute(c, hud.gps.route, hud.gps.from, hud.playerX, hud.playerZ, X, routeColor(hud.gps.custom), 4);

    c.textAlign = 'center';
    c.lineJoin = 'round';
    const taken: [number, number, number][] = [];
    const written = new Set<string>();
    const label = (name: string, x: number, z: number, big: boolean) => {
      if (written.has(name)) return;
      const [px, py] = X(x, z);
      if (px < -60 || py < -20 || px > v.w + 60 || py > v.h + 20) return;
      c.font = `${big ? 700 : 600} ${big ? 13 : 11}px "Barlow Condensed", sans-serif`;
      const w = c.measureText(name).width / 2 + 6;
      if (taken.some(([tx, ty, tw]) => Math.abs(tx - px) < tw + w && Math.abs(ty - py) < 15)) return;
      taken.push([px, py, w]);
      written.add(name);
      c.fillStyle = '#f8fafc';
      c.beginPath();
      c.arc(px, py + 5, 2, 0, 7);
      c.fill();
      c.strokeStyle = 'rgba(8,11,18,.85)';
      c.lineWidth = 3.5;
      c.strokeText(name, px, py);
      c.fillText(name, px, py);
    };
    if (v.scale < 0.2) {
      label('OUJDA', 0, 2100, true);
      label('SOLARIS BAY', -40, 0, true);
    } else {
      oujda?.places.forEach((p) => label(p.name, p.x, p.z, true));
      DISTRICTS.forEach((d) => label(d.name, d.spawnX, d.spawnZ, true));
      if (v.scale > 0.35) oujda?.file.landmarks.forEach(([n, x, z]) => label(n, x, z, false));
    }
    if (v.scale > 1.1 && oujda) {
      const named = new Set<string>();
      for (const e of oujda.graph.edges) {
        if (!e.name || named.has(e.name) || e.len * v.scale < 70) continue;
        const i = Math.floor(e.pts.length / 4) * 2 - (e.pts.length > 4 ? 0 : 2);
        const mx = (e.pts[i] + e.pts[i + 2]) / 2;
        const mz = (e.pts[i + 1] + e.pts[i + 3]) / 2;
        const [sx, sy] = X(mx, mz);
        if (!Number.isFinite(mx) || sx < 0 || sy < 0 || sx > v.w || sy > v.h) continue;
        named.add(e.name);
        let a = Math.atan2(e.pts[i + 3] - e.pts[i + 1], e.pts[i + 2] - e.pts[i]);
        if (Math.abs(a) > Math.PI / 2) a += Math.PI;
        c.save();
        c.translate(sx, sy);
        c.rotate(a);
        c.font = '600 11px "Plus Jakarta Sans", sans-serif';
        c.strokeStyle = 'rgba(37,46,58,.9)';
        c.lineWidth = 3;
        c.fillStyle = '#e2e8f0';
        c.strokeText(e.name, 0, 4);
        c.fillText(e.name, 0, 4);
        c.restore();
      }
    }
    for (const b of hud.blips) {
      if (b.kind !== 'mission' && b.kind !== 'customs' && b.kind !== 'helicopter' && b.kind !== 'police') continue;
      const [bx, by] = X(b.x, b.z);
      c.fillStyle = b.kind === 'mission' ? '#f59e0b' : b.kind === 'police' ? '#3b82f6' : '#38bdf8';
      c.beginPath();
      c.arc(bx, by, b.kind === 'mission' ? 6 : 3.5, 0, 7);
      c.fill();
      c.strokeStyle = '#0b0e14';
      c.lineWidth = 1.5;
      c.stroke();
    }
    if (hud.gps?.custom) {
      const [tx, ty] = X(hud.gps.targetX, hud.gps.targetZ);
      c.fillStyle = routeColor(true);
      c.strokeStyle = '#0b0e14';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(tx, ty);
      c.lineTo(tx - 7, ty - 13);
      c.arc(tx, ty - 15, 7.3, Math.PI - 0.28, 0.28);
      c.closePath();
      c.fill();
      c.stroke();
    }
    const [mx, my] = X(hud.playerX, hud.playerZ);
    c.save();
    c.translate(mx, my);
    c.rotate(Math.PI - hud.playerHeading);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#0b0e14';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(7, 8);
    c.lineTo(0, 4);
    c.lineTo(-7, 8);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }, [view, size, hud]);

  const btn = 'w-11 h-11 grid place-items-center bg-[#0b0e14]/90 border border-white/20 text-white text-lg font-bold hover:bg-amber-500 hover:text-[#0b0e14] cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400';
  return (
    <div className="mb-5 short:mb-3">
      <div className="relative h-[300px] sm:h-[380px] short:!h-[max(160px,calc(100dvh-12.75rem))] border border-white/15 overflow-hidden bg-[#0e283b]">
        <canvas
          ref={canvasRef}
          data-testid="city-map"
          aria-label="Map. Click to set a GPS destination, drag to move, scroll to zoom"
          className="block w-full h-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) < 5) return;
            d.moved = true;
            setView((v) => ({ ...v, cx: clamp(d.cx - dx / v.scale, MAP_BOUNDS.x0, MAP_BOUNDS.x1), cz: clamp(d.cz - dy / v.scale, MAP_BOUNDS.z0, MAP_BOUNDS.z1) }));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved) return;
            const r = e.currentTarget.getBoundingClientRect();
            onSetWaypoint({ x: view.cx + (e.clientX - r.left - r.width / 2) / view.scale, z: view.cz + (e.clientY - r.top - r.height / 2) / view.scale });
          }}
          onPointerCancel={() => (drag.current = null)}
        />
        <div className="absolute top-2 right-2 flex flex-col gap-1">
          <button type="button" aria-label="Zoom in" className={btn} onClick={() => zoom(1.5)}>+</button>
          <button type="button" aria-label="Zoom out" className={btn} onClick={() => zoom(1 / 1.5)}>−</button>
          <button type="button" aria-label="Center on player" className={btn} onClick={() => setView((v) => ({ ...v, cx: hud.playerX, cz: hud.playerZ }))}>◎</button>
        </div>
        <span className="absolute bottom-1 right-2 text-[10px] text-slate-300/80 pointer-events-none">
          {oujda?.file.attribution}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 min-h-9 text-xs text-slate-300">
        {hud.gps ? (
          <span>
            <b className="text-white">{hud.gps.custom ? 'Your destination' : hud.missionTitle}</b> · {(hud.gps.distanceM / 1000).toFixed(1)} km · {hud.gps.etaMin} min
          </span>
        ) : (
          <span>Tap a street to set your GPS destination</span>
        )}
        {hud.gps?.custom && (
          <button type="button" onClick={() => onSetWaypoint(null)} className="px-3 py-1.5 border border-white/20 font-semibold hover:bg-white/10 cursor-pointer">
            Clear destination
          </button>
        )}
      </div>
    </div>
  );
}
