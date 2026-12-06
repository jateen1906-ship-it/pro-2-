/**
 * Fixed-timestep main loop: the simulation always advances in 1/60 s steps (deterministic and
 * frame-rate independent), rendering hooks run once per animation frame, React is notified at ~30 Hz.
 */
import { AUTOSAVE_EVERY, SIM_DT } from '../game/balance';
import { store } from './store';

type FrameCallback = (dt: number, now: number) => void;

const frameCallbacks = new Set<FrameCallback>();
let raf = 0;
let last = 0;
let acc = 0;
let notifyAcc = 0;
let saveAcc = 0;
let lastVersion = -1;
let saver: (() => void) | null = null;
let fpsFrames = 0;
let fpsAcc = 0;
export let fps = 60;

/** Register a per-frame callback (canvas renderers, direct DOM writes). Returns an unsubscribe. */
export function onFrame(cb: FrameCallback): () => void {
  frameCallbacks.add(cb);
  return () => frameCallbacks.delete(cb);
}

export function setSaver(fn: () => void): void {
  saver = fn;
}

function frame(now: number): void {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const g = store.game;
  const running = g !== null && store.ui.screen === 'game' && !store.ui.paused && !store.ui.settingsOpen;

  if (running && g) {
    acc += dt;
    let steps = 0;
    while (acc >= SIM_DT && steps < 15) {
      g.tick(SIM_DT);
      acc -= SIM_DT;
      steps++;
    }
    if (steps >= 15) acc = 0;
    saveAcc += dt;
    if (saveAcc >= AUTOSAVE_EVERY) {
      saveAcc = 0;
      saver?.();
    }
  }

  for (const cb of frameCallbacks) cb(dt, now);

  notifyAcc += dt;
  const version = g?.version ?? -1;
  if (version !== lastVersion || (running && notifyAcc >= 1 / 30)) {
    notifyAcc = 0;
    lastVersion = version;
    store.notify();
  }

  fpsFrames++;
  fpsAcc += dt;
  if (fpsAcc >= 0.5) {
    fps = Math.round(fpsFrames / fpsAcc);
    fpsFrames = 0;
    fpsAcc = 0;
  }

  raf = requestAnimationFrame(frame);
}

export function startLoop(): () => void {
  last = performance.now();
  raf = requestAnimationFrame(frame);
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') saver?.();
    last = performance.now();
    acc = 0;
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onVisibility);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onVisibility);
  };
}
