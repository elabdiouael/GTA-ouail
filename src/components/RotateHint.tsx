import { RotateCw } from 'lucide-react';
import { canFullscreen, enterFullscreen } from '../screen';

/** Shown over the game when a phone is held upright. */
export function RotateHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div data-testid="rotate-hint" className="fixed inset-0 z-40 bg-[#0b0e14]/95 flex flex-col items-center justify-center gap-5 p-8 text-center">
      <RotateCw className="w-14 h-14 text-amber-400" aria-hidden="true" />
      <div>
        <div className="font-display text-3xl font-extrabold tracking-wide uppercase text-white">Turn your phone sideways</div>
        <p className="mt-2 text-sm text-slate-300">The game is made for a wide screen. If it does not turn, switch off rotation lock.</p>
      </div>
      {canFullscreen() && (
        <button type="button" onClick={() => void enterFullscreen()} className="px-7 py-3 bg-amber-500 active:bg-amber-400 text-[#0b0e14] font-display text-xl font-extrabold tracking-wider uppercase">
          Go full screen
        </button>
      )}
      <button type="button" onClick={onDismiss} className="px-4 py-3 text-sm font-semibold text-slate-300 underline underline-offset-4">
        Play upright
      </button>
    </div>
  );
}
