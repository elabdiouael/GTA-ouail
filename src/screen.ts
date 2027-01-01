/** Phone and tablet helpers: touch detection, full screen, landscape. */
import { useEffect, useState } from 'react';

type WebkitDocument = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };
const doc = document as WebkitDocument;

/** Safari on iPhone has no full screen for pages; there it only works from the home screen icon. */
export const canFullscreen = () => Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
export const isFullscreen = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
/** started from the home screen icon, so there is no browser bar to begin with */
export const isInstalled = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Must be called from a tap. Landscape can only be held while in full screen. */
export async function enterFullscreen() {
  const el = document.documentElement as WebkitElement;
  try {
    if (!isFullscreen()) { if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' }); else el.webkitRequestFullscreen?.(); }
  } catch { /* refused: the game simply stays in the page */ }
  try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* not supported here */ }
}
export function toggleFullscreen() {
  if (!isFullscreen()) { void enterFullscreen(); return; }
  if (doc.exitFullscreen) doc.exitFullscreen().catch(() => {}); else doc.webkitExitFullscreen?.();
}

function useLive(read: () => boolean, events: [EventTarget, string][]) {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const on = () => setValue(read());
    on(); events.forEach(([t, e]) => t.addEventListener(e, on));
    return () => events.forEach(([t, e]) => t.removeEventListener(e, on));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}
export const useFullscreen = () => useLive(isFullscreen, [[document, 'fullscreenchange'], [document, 'webkitfullscreenchange']]);
export const usePortrait = () => useLive(() => window.innerHeight > window.innerWidth, [[window, 'resize'], [window, 'orientationchange']]);

/** True on phones and tablets, and from the first finger on the screen of anything else. */
export function useTouch() {
  const [touch, setTouch] = useState(() => matchMedia('(pointer: coarse)').matches);
  useEffect(() => {
    if (touch) return;
    const on = (e: PointerEvent) => { if (e.pointerType === 'touch') setTouch(true); };
    window.addEventListener('pointerdown', on);
    return () => window.removeEventListener('pointerdown', on);
  }, [touch]);
  return touch;
}
