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
    if (bg && !background.attach(bg)) bg.classList.add('qz-bg-fallback');
    if (fx) particles.attach(fx);
    const onResize = () => {
      background.resize();
      if (fx) particles.resize(fx);
    };
    window.addEventListener('resize', onResize);
    bootstrap();
    const stopLoop = startLoop();
    const stopFx = startFxLoop();
    const stopBg = onFrame((dt) => background.render(dt));
    background.preload('murmuration');
    portalLoaded();
    // Warm the lazy chunks once the title is idle.
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() => {
      void import('./screens/Ending');
      void import('./screens/ShiftReport');
    });
    // The shell lives for the whole page lifetime (and StrictMode re-runs effects), so no teardown.
    void stopLoop;
    void stopFx;
    void stopBg;
  }, []);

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
      <SettingsModal />
      <Toast />
      <Fps />
    </>
  );
}
