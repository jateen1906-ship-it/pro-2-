import { lazy, Suspense, useEffect, useRef } from 'react';
import { background } from './fx/background';
import { startFxLoop } from './fx/bridge';
import { particles } from './fx/particles';
import { portalLoaded } from './net/portal';
import { bootstrap } from './session';
import { onFrame, startLoop } from './store/loop';
import { useUi } from './store/store';
import { GameScreen } from './screens/Game';
import { Title } from './screens/Title';
import { SettingsModal } from './screens/Settings';
import { Fps, Toast } from './ui/Overlays';
import { ItchNudge } from './ui/ItchNudge';
import { Dossier } from './ui/LongNight';

// End-of-run screens are split out of the critical path.
const Ending = lazy(() => import('./screens/Ending').then((m) => ({ default: m.Ending })));
const ShiftReport = lazy(() => import('./screens/ShiftReport').then((m) => ({ default: m.ShiftReport })));

export function App() {
  const screen = useUi((u) => u.screen);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const booted = useRef(false);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const bg = bgRef.current;
    const fx = fxRef.current;
    if (bg && !background.attach(bg)) {
      // No WebGL2: static CSS plates, resolved against the build's base path (portal builds are relative).
      const base = import.meta.env.BASE_URL;
      const plate = (name: string) => `image-set(url('${base}bg/${name}-1280.avif') type('image/avif'), url('${base}bg/${name}-1280.webp') type('image/webp'))`;
      document.documentElement.style.setProperty('--qz-bg-night', plate('office-night'));
      document.documentElement.style.setProperty('--qz-bg-breach', plate('office-breach'));
      bg.classList.add('qz-bg-fallback');
    }
    if (fx) particles.attach(fx);
    const onResize = () => {
      background.resize();
      if (fx) particles.resize(fx);
    };
    window.addEventListener('resize', onResize);
    bootstrap();
    // The shell lives for the whole page lifetime (StrictMode re-runs effects, hence the guard), so no teardown.
    startLoop();
    startFxLoop();
    onFrame((dt) => background.render(dt));
    background.preload('murmuration');
    portalLoaded();
    // Warm the lazy chunks once the title is idle.
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() => {
      void import('./screens/Ending');
      void import('./screens/ShiftReport');
    });
  }, []);

  // Screen-scoped motion (title parallax, wipe) keys off this attribute.
  useEffect(() => {
    document.documentElement.dataset.screen = screen;
  }, [screen]);

  return (
    <>
      <canvas className="qz-bg" ref={bgRef} aria-hidden="true" />
      <div className="qz-shade" aria-hidden="true" />
      <div className="qz-app">
        {screen === 'boot' && <div className="qz-boot">SIEVE · connecting…</div>}
        {screen === 'title' && <Title />}
        {screen === 'game' && <GameScreen />}
        <Suspense fallback={<div className="qz-boot">compiling report…</div>}>
          {screen === 'ending' && <Ending />}
          {screen === 'report' && <ShiftReport />}
        </Suspense>
      </div>
      <canvas className="qz-fx" ref={fxRef} aria-hidden="true" />
      <div className="qz-crt" aria-hidden="true" />
      <div className="qz-wipe" key={screen} aria-hidden="true" />
      <SettingsModal />
      <Toast />
      <ItchNudge />
      <Dossier />
      <Fps />
    </>
  );
}
