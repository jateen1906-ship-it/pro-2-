/** The shift itself: desktop three-column console or the mobile tabbed layout. */
import { useCallback, useRef } from 'react';
import { backToTitle } from '../session';
import { shallowEqual, store, useGame, useUi } from '../store/store';
import { Counter, LogBar, StatTiles, TopBar } from '../ui/Hud';
import { useGameKeys, useMedia } from '../ui/keyboard';
import { MemoModal, Notifications, PauseModal, ShadowCursor } from '../ui/Overlays';
import { ActionBar, PriorityReview } from '../ui/Review';
import { decide } from '../ui/actions';
import { ServerGrid } from '../ui/ServerGrid';
import { StreamPanel } from '../ui/StreamPanel';
import { UpgradePanel } from '../ui/UpgradePanel';
import { logTime, money } from '../ui/format';
import { MurmurMark, Icon } from '../ui/Bits';
import { Breach } from './Breach';
import { FinalChoice } from './FinalChoice';

export function GameScreen() {
  const phase = useGame((s) => s.phase);
  const paused = useUi((u) => u.paused);
  const mobile = useMedia('(max-width: 820px)');
  const togglePause = useCallback(() => store.setUi({ paused: !store.ui.paused }), []);
  useGameKeys(togglePause);

  if (phase === 'final') return <FinalChoice />;
  if (phase === 'breach') return <Breach />;

  return (
    <>
      {mobile ? <MobileGame /> : <DesktopGame onPause={togglePause} />}
      <Notifications />
      <ShadowCursor />
      <MemoModal />
      {paused && (
        <PauseModal
          onResume={togglePause}
          onQuit={() => {
            store.setUi({ paused: false });
            backToTitle();
          }}
        />
      )}
    </>
  );
}

function useShell() {
  return useGame((s, d) => ({ act: s.act, tier: d.tier, frozen: s.freeze.active > 0 }), shallowEqual);
}

function DesktopGame({ onPause }: { onPause: () => void }) {
  const v = useShell();
  return (
    <div className={`qz-game${v.frozen ? ' is-frozen' : ''}`} data-act={Math.min(3, v.act)} data-tier={v.tier}>
      <TopBar onPause={onPause} />
      <div className="qz-header">
        <Counter />
        <StatTiles />
      </div>
      <main className="qz-main">
        <StreamPanel />
        <div className="qz-center">{v.act === 4 ? <ServerGrid /> : <PriorityReview />}</div>
        <UpgradePanel />
      </main>
      <LogBar />
    </div>
  );
}

function MobileGame() {
  const v = useShell();
  const tab = useUi((u) => u.mobileTab);
  const chips = useGame((s, d) => ({ rate: Math.round(d.clearRate), mult: d.comboMult, funds: Math.floor(s.funds * 10) / 10, integrity: Math.round(s.integrity) }), shallowEqual);
  return (
    <div className={`qz-mobile${v.frozen ? ' is-frozen' : ''}`} data-act={Math.min(3, v.act)} data-tier={v.tier}>
      <div className="qz-mobile__top">
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <MurmurMark /> <b>SIEVE</b>
        </span>
        <button className="qz-icon-btn" aria-label="Pause" onClick={() => store.setUi({ paused: true })}>
          <Icon name="pause" />
        </button>
      </div>
      <Counter compact />
      <div className="qz-mobile__chips">
        <span className="qz-mchip">{chips.rate}/s</span>
        <span className="qz-mchip tone-warning">×{chips.mult}</span>
        <span className="qz-mchip tone-approve">{money(chips.funds)}</span>
        {v.act >= 2 && <span className={`qz-mchip${chips.integrity < 50 ? ' tone-delete' : ''}`}>{chips.integrity}%</span>}
      </div>
      <div className="qz-mobile__body">
        {tab === 'queue' && (v.act === 4 ? <ServerGrid /> : <SwipeReview />)}
        {tab === 'upgrades' && <UpgradePanel />}
        {tab === 'log' && (
          <>
            <StreamPanel />
            <MobileLog />
          </>
        )}
      </div>
      {tab === 'queue' && v.act !== 4 && <ActionBar mobile />}
      <nav className="qz-mobile__tabs qz-panel" role="tablist">
        {(['queue', 'upgrades', 'log', 'settings'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => (t === 'settings' ? store.setUi({ settingsOpen: true }) : store.setUi({ mobileTab: t }))}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** Swipe right = approve, left = delete, up = quarantine. */
function SwipeReview() {
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const s0 = start.current;
        start.current = null;
        if (!s0) return;
        const dx = e.clientX - s0.x;
        const dy = e.clientY - s0.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 60) return;
        if (Math.abs(dx) > Math.abs(dy)) decide(dx > 0 ? 'approve' : 'delete');
        else if (dy < 0) decide('quarantine');
      }}
      style={{ touchAction: 'pan-y' }}
    >
      <PriorityReview mobile />
      <div className="qz-mobile__swipe">
        <span>← delete</span>
        <span>↑ quarantine</span>
        <span>approve →</span>
      </div>
    </div>
  );
}

function MobileLog() {
  const lines = useGame((s) => s.log.slice(-30), (a, b) => a.length === b.length && a[a.length - 1]?.id === b[b.length - 1]?.id);
  return (
    <div className="qz-panel" style={{ marginTop: 12, padding: '0.8rem 1rem' }}>
      {[...lines].reverse().map((l) => (
        <div key={l.id} className={`qz-log tone-${l.tone}`} style={{ display: 'block', padding: '0.2rem 0', fontFamily: 'var(--qz-font-mono)', fontSize: '0.8rem' }}>
          <time>{logTime(l.clock)}</time>
          <b>{l.tag}</b>
          {l.msg}
        </div>
      ))}
    </div>
  );
}
