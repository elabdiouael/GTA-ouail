/** True when the browser can draw 3D at all. */
export function hasWebGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

const STEPS: [string, string][] = [
  ['1', 'F Chrome, 7ell chrome://settings/system'],
  ['2', 'Ch3el "Use graphics acceleration when available"'],
  ['3', 'Wrek 3la Relaunch, mn b3d rje3 l had la page'],
];

/** Shown in place of a black page when WebGL is switched off or missing. */
export function NoWebGl() {
  return (
    <main className="fixed inset-0 flex items-center justify-center bg-[#0b0e14] p-6 text-white select-text">
      <div className="w-full max-w-lg">
        <h1 className="text-3xl font-bold">WebGL tafi f had l browser</h1>
        <p className="mt-3 text-base leading-relaxed text-white/75">L game 3D w khasso WebGL bach y-rsem. Ch3lo hakka:</p>
        <ol className="mt-6 space-y-3">
          {STEPS.map(([n, text]) => (
            <li key={n} className="flex gap-3 text-base leading-relaxed">
              <span className="w-5 shrink-0 font-bold text-amber-400">{n}</span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm leading-relaxed text-white/60">Mazal ma-khdamch? 7ell chrome://gpu w chuf star dyal WebGL, wla jerreb Edge wla Firefox.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-7 min-h-11 rounded-md bg-amber-400 px-5 font-semibold text-black hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400">
          3awed jerreb
        </button>
      </div>
    </main>
  );
}
