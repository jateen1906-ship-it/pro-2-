/** AUTO-MOD STREAM: canvas feed of automated clears with clickable SIGNAL rows + abilities. */
import { useEffect, useRef } from 'react';
import { StreamRenderer } from '../fx/stream';
import { onFrame } from '../store/loop';
import { game, shallowEqual, store, useGame } from '../store/store';
import { Kbd } from './Bits';
import { fmtInt } from './format';

export function StreamPanel() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const v = useGame((s, d) => ({ lanes: d.lanes, interns: d.interns, auto: Math.round(d.autoRate), signals: s.signals.length, detection: Math.round(d.detection * 100), cap: Math.round(d.scanCapacity), act: s.act }), shallowEqual);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const r = new StreamRenderer();
    r.attach(canvas);
    const ro = new ResizeObserver(() => r.resize());
    ro.observe(host);
    const off = onFrame((dt) => {
      const g = store.game;
      if (!g) return;
      const s = g.s;
      r.render(store.ui.screen === 'game' && s.phase === 'playing' && !store.ui.paused ? dt : 0, {
        clearRate: g.d.autoRate > 0 ? g.d.clearRate : 0,
        signals: s.signals,
        frozen: s.freeze.active > 0,
        act: s.act,
        autoblock: s.upgrades.autoblock > 0,
        baseId: 400_000 + (s.nextPostId % 100_000),
      });
    });
    const onDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const id = r.hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (id !== null) game()?.quarantineSignal(id);
    };
    canvas.addEventListener('pointerdown', onDown);
    return () => {
      off();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      r.detach();
    };
  }, []);

  const overload = v.act >= 2 && v.auto > v.cap && v.cap > 0;
  return (
    <section className="qz-stream qz-panel" aria-label="Auto-mod stream" data-glitch>
      <div className="qz-panel__head">
        <span className="qz-caps">Auto-mod stream</span>
        <span className="qz-mono">
          {v.lanes} lane{v.lanes === 1 ? '' : 's'} · {v.interns} intern{v.interns === 1 ? '' : 's'}
        </span>
      </div>
      <div className="qz-stream__canvas" ref={hostRef}>
        <canvas ref={canvasRef} aria-hidden="true" />
      </div>
      <div className="qz-stream__foot">
        <span>{v.auto > 0 ? `${fmtInt(v.auto)} posts/s` : 'no automation yet'}</span>
        {v.act >= 2 && (
          <span className={overload ? 'is-overload' : undefined}>
            {v.signals > 0 ? `${v.signals} SIGNAL · ` : ''}scan {v.detection}%{overload ? ' · OVERLOAD' : ''}
          </span>
        )}
      </div>
      <Abilities />
    </section>
  );
}

export function Abilities() {
  const v = useGame(
    (s) => ({
      freezeLv: s.upgrades.freeze,
      charges: s.freeze.charges,
      active: Math.ceil(s.freeze.active),
      recharge: Math.round(s.freeze.recharge),
      shredLv: s.upgrades.shredder,
      shredCd: Math.ceil(s.shred.cooldown),
      trapsLv: s.upgrades.traps,
      armed: s.traps.armed,
      rearm: Math.ceil(s.traps.rearm),
      signals: s.signals.length,
      down: s.boss?.down ?? false,
    }),
    shallowEqual,
  );
  return (
    <div className="qz-abilities">
      <button
        className={`qz-ability tone-quarantine${v.signals > 0 ? ' is-ready' : ''}`}
        disabled={v.signals === 0}
        onClick={() => game()?.quarantineSignal()}
        aria-label="Quarantine oldest signal (Q)"
      >
        <b>Signal</b>
        <span>
          <Kbd>Q</Kbd> {v.signals}
        </span>
      </button>
      <button
        className={`qz-ability tone-info${v.freezeLv > 0 && v.charges > 0 && v.active === 0 ? ' is-ready' : ''}`}
        disabled={v.freezeLv === 0 || v.charges === 0 || v.active > 0}
        onClick={() => game()?.activateFreeze()}
        aria-label="Slow-mo freeze (F)"
      >
        <b>Freeze</b>
        <span>{v.freezeLv === 0 ? 'locked' : v.active > 0 ? `${v.active}s` : `F · ${v.charges}×`}</span>
      </button>
      <button
        className={`qz-ability tone-delete${v.shredLv > 0 && v.shredCd === 0 && !v.down ? ' is-ready' : ''}`}
        disabled={v.shredLv === 0 || v.shredCd > 0 || v.down}
        onClick={() => game()?.activateShredder()}
        aria-label="Mass shredder (R)"
      >
        <b>Shred</b>
        <span>{v.shredLv === 0 ? 'locked' : v.shredCd > 0 ? `${v.shredCd}s` : 'R · ready'}</span>
        {v.trapsLv > 0 && <i style={{ transform: `scaleX(${v.armed > 0 ? 1 : 0.15})` }} title={`${v.armed} trap(s) armed`} />}
      </button>
    </div>
  );
}
