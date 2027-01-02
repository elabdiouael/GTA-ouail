import { memo, PointerEvent as ReactPointerEvent, ReactNode, useCallback, useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Camera, ChevronsUp, Crosshair, DoorOpen, Footprints, Megaphone, Radio, RefreshCw, RotateCcw, ShieldHalf, ShoppingBag, Target, Zap } from 'lucide-react';

export type TouchAction = 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs' | 'aim' | 'cover' | 'reload';

interface TouchControlsProps {
  mode: 'foot' | 'car' | 'heli';
  armed: boolean;
  crouching: boolean;
  police: boolean;
  /** something to get into is close by */
  /** what the yellow button does here; null = nothing to enter, open or buy */
  enter: string | null;
  /** a wall or car to hide behind is close by, or the player is behind one already */
  cover: 'none' | 'near' | 'in';
  aiming: boolean;
  lowAmmo: boolean;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onAction: (action: TouchAction, active?: boolean) => void;
  onCamera: () => void;
  onRadio: () => void;
}

const HELD: TouchAction[] = ['attack', 'aim', 'jump_drift', 'sprint_nitro'];

/** Left thumb: a stick that appears where it lands. Right thumb: turns the camera anywhere on the free screen, or presses buttons.
 *  Every finger is followed by its own pointer id, so moving, looking and shooting work together. */
export const TouchControls = memo(function TouchControls({ mode, armed, crouching, police, enter, cover, aiming, lowAmmo, onMove, onLook, onAction, onCamera, onRadio }: TouchControlsProps) {
  const ring = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  const stick = useRef({ id: -1, x0: 0, y0: 0, x: 0, y: 0, sprint: false });
  const look = useRef({ id: -1, x: 0, y: 0 });
  const pedals = useRef({ gas: false, brake: false });

  const send = useCallback(() => {
    const s = stick.current, p = pedals.current;
    if (mode === 'car') onMove(Math.sign(s.x) * Math.abs(s.x) ** 1.35, p.brake ? 1 : p.gas ? -1 : 0);   // fine corrections near the middle
    else onMove(s.x, s.y);
  }, [mode, onMove]);

  const letGo = useCallback(() => {
    const s = stick.current; s.id = -1; s.x = s.y = 0;
    if (s.sprint) { s.sprint = false; onAction('sprint_nitro', false); }
    if (ring.current && knob.current) { ring.current.style.cssText = ''; ring.current.dataset.on = ring.current.dataset.run = ''; knob.current.style.transform = ''; }
  }, [onAction]);

  // getting in or out of a car, a menu opening: nothing may stay pressed
  useEffect(() => () => {
    letGo(); look.current.id = -1; pedals.current.gas = pedals.current.brake = false;
    onMove(0, 0); HELD.forEach((a) => onAction(a, false));
  }, [mode, letGo, onMove, onAction]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const s = stick.current, box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width * 0.44 && s.id < 0) {
      s.id = e.pointerId; s.x0 = e.clientX; s.y0 = e.clientY; s.x = s.y = 0;
      const el = ring.current!; el.style.left = `${e.clientX - box.left}px`; el.style.top = `${e.clientY - box.top}px`; el.style.bottom = 'auto'; el.dataset.on = '1';
    } else if (look.current.id < 0) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ }
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = stick.current, l = look.current;
    if (e.pointerId === l.id) { onLook(e.clientX - l.x, e.clientY - l.y); l.x = e.clientX; l.y = e.clientY; return; }
    if (e.pointerId !== s.id) return;
    const el = ring.current!, R = el.offsetWidth / 2; let dx = e.clientX - s.x0, dy = e.clientY - s.y0; const d = Math.hypot(dx, dy) || 1;
    if (d > R * 1.7) {                                          // the stick follows a thumb that wanders off
      const pull = 1 - (R * 1.7) / d, box = e.currentTarget.getBoundingClientRect(); s.x0 += dx * pull; s.y0 += dy * pull; dx -= dx * pull; dy -= dy * pull;
      el.style.left = `${s.x0 - box.left}px`; el.style.top = `${s.y0 - box.top}px`;
    }
    const r = Math.hypot(dx, dy) || 1, m = Math.min(1, r / R), live = m < 0.14 ? 0 : (m - 0.14) / 0.86;
    s.x = (dx / r) * live; s.y = (dy / r) * live;
    knob.current!.style.transform = `translate(${(dx / r) * m * R}px, ${(dy / r) * m * R}px)`;
    const sprint = mode === 'foot' && r > R * 1.22;             // pushed past the ring: run
    if (sprint !== s.sprint) { s.sprint = sprint; el.dataset.run = sprint ? '1' : ''; onAction('sprint_nitro', sprint); }
    send();
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId === look.current.id) look.current.id = -1;
    if (e.pointerId === stick.current.id) { letGo(); send(); }
  };
  const pedal = (k: 'gas' | 'brake') => (on: boolean) => { pedals.current[k] = on; send(); };
  const hold = (a: TouchAction) => (on: boolean) => onAction(a, on);
  const tap = (f: () => void) => (on: boolean) => { if (on) f(); };

  return (
    <div data-testid="touch-controls" className="touch-pad" style={{ touchAction: 'none' }}>
      <div data-testid="touch-area" className="absolute inset-0 pointer-events-auto" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} />
      <div ref={ring} className="touch-stick" aria-hidden="true"><div ref={knob} /></div>

      {mode === 'foot' && (
        <>
          <Pad name={armed ? 'Fire' : 'Hit'} size={1.5} right={0} bottom={0.3} tone="red" onHold={hold('attack')} onDrag={onLook} icon={<Target />} />
          <Pad name="Jump" size={1.1} right={1.75} bottom={0} onHold={hold('jump_drift')} icon={<ChevronsUp />} />
          <Pad name={armed ? 'Aim' : 'Block'} size={1.1} right={1.65} bottom={1.25} on={aiming} onHold={hold('aim')} onDrag={onLook} icon={armed ? <Crosshair /> : <ShieldHalf />} />
          <Pad name="Roll" size={0.95} right={3.0} bottom={0} onHold={tap(() => onAction('roll'))} icon={<RotateCcw />} />
          <Pad name="Sneak" size={0.95} right={2.9} bottom={1.1} on={crouching} onHold={tap(() => onAction('crouch'))} icon={<Footprints />} />
          {cover !== 'none' && <Pad name={cover === 'in' ? 'Leave' : 'Cover'} size={1.1} right={1.5} bottom={2.5} tone="blue" on={cover === 'in'} onHold={tap(() => onAction('cover'))} icon={<ShieldHalf />} />}
          {lowAmmo && <Pad name="Reload" size={0.9} right={2.85} bottom={2.2} onHold={tap(() => onAction('reload'))} icon={<RefreshCw />} />}
          {enter && <Pad name={enter} size={1.2} right={0.1} bottom={2.0} tone="amber" onHold={tap(() => onAction('enter'))} icon={enter === 'Buy' ? <ShoppingBag /> : <DoorOpen />} />}
        </>
      )}
      {mode === 'car' && (
        <>
          <Pad name="Gas" size={1.45} tall={2.0} right={0} bottom={0} tone="green" onHold={pedal('gas')} icon={<ArrowUp />} />
          <Pad name="Brake" size={1.45} right={1.65} bottom={0} tone="red" onHold={pedal('brake')} icon={<ArrowDown />} />
          <Pad name="Drift" size={1.05} right={3.3} bottom={0} onHold={hold('jump_drift')} icon={<RotateCcw />} />
          <Pad name="Nitro" size={1.1} right={1.8} bottom={1.6} tone="blue" onHold={hold('sprint_nitro')} icon={<Zap />} />
        </>
      )}
      {mode === 'heli' && (
        <>
          <Pad name="Up" size={1.45} right={0} bottom={1.6} tone="green" onHold={hold('jump_drift')} icon={<ArrowUp />} />
          <Pad name="Down" size={1.45} right={0} bottom={0} tone="red" onHold={hold('sprint_nitro')} icon={<ArrowDown />} />
        </>
      )}
      {mode !== 'foot' && (
        <>
          <Pad name="Exit" size={0.95} right={mode === 'heli' ? 1.7 : 3.1} bottom={mode === 'heli' ? 0 : 1.25} tone="amber" onHold={tap(() => onAction('enter'))} icon={<DoorOpen />} />
          {mode === 'car' && <Pad name={police ? 'Siren' : 'Horn'} size={0.85} right={0} bottom={2.2} onHold={tap(() => onAction('horn'))} icon={<Megaphone />} />}
          <Pad name="View" size={0.85} right={mode === 'heli' ? 1.7 : 0.97} bottom={mode === 'heli' ? 1.15 : 2.8} onHold={tap(onCamera)} icon={<Camera />} />
          {mode === 'car' && <Pad name="Radio" size={0.85} right={0} bottom={3.15} onHold={tap(onRadio)} icon={<Radio />} />}
        </>
      )}
    </div>
  );
});

const TONES = { plain: '', red: 'touch-red', green: 'touch-green', blue: 'touch-blue', amber: 'touch-amber' };

/** A round button. It stays pressed until its finger lifts, even when the finger slides off; `onDrag` passes that slide on to the camera. Sizes are in thumb units (--u). */
function Pad({ name, icon, size, tall, right, bottom, tone = 'plain', on, onHold, onDrag }: {
  name: string; icon: ReactNode; size: number; tall?: number; right: number; bottom: number; tone?: keyof typeof TONES; on?: boolean;
  onHold: (down: boolean) => void; onDrag?: (dx: number, dy: number) => void;
}) {
  const finger = useRef({ id: -1, x: 0, y: 0 });
  const release = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== finger.current.id) return;
    finger.current.id = -1; e.currentTarget.dataset.down = ''; onHold(false);
  };
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={name}
      data-on={on ? '1' : ''}
      className={`touch-btn ${TONES[tone]}`}
      style={{ width: `calc(var(--u) * ${size})`, height: `calc(var(--u) * ${tall ?? size})`, right: `calc(var(--r) + var(--u) * ${right})`, bottom: `calc(var(--b) + var(--u) * ${bottom})` }}
      onPointerDown={(e) => {
        e.preventDefault(); if (finger.current.id >= 0) return;
        finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.dataset.down = '1';
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ }
        navigator.vibrate?.(8); onHold(true);
      }}
      onPointerMove={(e) => {
        const f = finger.current; if (e.pointerId !== f.id || !onDrag) return;
        onDrag(e.clientX - f.x, e.clientY - f.y); f.x = e.clientX; f.y = e.clientY;
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {icon}
      <span>{name}</span>
    </button>
  );
}
