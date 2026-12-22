/**
 * Holding a frame button or key. A tap moves exactly one frame. After a short wait a hold repeats, and speeds up
 * gently from 8 to 24 frames per second over two seconds: slow enough to stop on the right frame.
 */
const DELAY_SEC = 0.3, BASE_FPS = 8, MAX_FPS = 24, RAMP_SEC = 2;

export function holdRate(heldSec: number): number {
  const t = heldSec - DELAY_SEC;
  return t < 0 ? 0 : Math.min(MAX_FPS, BASE_FPS + ((MAX_FPS - BASE_FPS) * t) / RAMP_SEC);
}

/** Starts a hold. `ready` says whether the last frame is on screen yet: a hold waits for it, so no frame goes unseen. */
export function startHold(step: () => void, ready: () => boolean): () => void {
  step();
  const t0 = performance.now();
  let last = t0, due = 0, raf = 0;
  const tick = (now: number) => {
    due = Math.min(1, due + holdRate((now - t0) / 1000) * ((now - last) / 1000));
    last = now;
    if (due >= 1 && ready()) { due = 0; step(); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
