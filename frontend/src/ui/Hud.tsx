/** Top bar, the big counter, stat tiles and the moderation log. */
import { memo, useEffect, useRef } from 'react';
import { COMBO_WINDOW, TOTAL_POSTS } from '../game/balance';
import { ACT_LABEL } from './labels';
import { onFrame } from '../store/loop';
import { shallowEqual, store, useGame, useSettings } from '../store/store';
import { updateSettings } from '../session';
import { Icon, MurmurMark } from './Bits';
import { fmtInt, formatClock, logTime, money, padded, rate } from './format';

export function TopBar({ onPause }: { onPause: () => void }) {
  const settings = useSettings();
  const v = useGame((s, d) => ({ clock: Math.floor(s.clock / 60), overtime: s.overtime, tier: d.tier, act: s.act, mode: s.mode, daily: s.run.daily, proj: d.projectedClock === null ? null : Math.floor(d.projectedClock / 60) }), shallowEqual);
  const status = v.tier >= 3 ? { label: 'CRITICAL', tone: 'delete' } : v.tier >= 1 || v.act >= 2 ? { label: 'DEGRADED', tone: 'warning' } : { label: 'ONLINE', tone: 'approve' };
  const muted = settings.master === 0;
  const modeLabel = v.mode === 'daily' && v.daily !== null ? `daily shift #${v.daily}` : v.mode === 'story' ? 'night shift' : v.mode;
  return (
    <header className="qz-topbar qz-panel" data-glitch>
      <div className="qz-topbar__brand">
        <MurmurMark />
        <b>SIEVE</b>
        <span>Trust &amp; Safety Console · v4.1 · {modeLabel}</span>
      </div>
      <div className={`qz-topbar__clock${v.overtime ? ' is-overtime' : ''}`}>
        <span>{v.overtime ? 'OVERTIME' : 'SHIFT ENDS 6:00 AM'}</span>
        <b>{formatClock(v.clock * 60)}</b>
        {v.proj !== null && v.mode !== 'endless' && <span>ETA {formatClock(v.proj * 60)}</span>}
      </div>
      <div className="qz-topbar__right">
        <span className={`qz-status tone-${status.tone}`}>{status.label}</span>
        <button className="qz-icon-btn" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => updateSettings({ master: muted ? 0.8 : 0 })}>
          <Icon name={muted ? 'mute' : 'sound'} />
        </button>
        <button className="qz-icon-btn" aria-label="Pause" onClick={onPause}>
          <Icon name="pause" />
        </button>
        <button className="qz-icon-btn" aria-label="Settings" onClick={() => store.setUi({ settingsOpen: true })}>
          <Icon name="gear" />
        </button>
      </div>
    </header>
  );
}

/** The 100,000 counter. Written straight to the DOM every frame: zero React renders. */
export const Counter = memo(function Counter({ compact = false }: { compact?: boolean }) {
  const valueRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const phase = useGame((s, d) => ({ act: s.act, mode: s.mode, remaining: Math.ceil(s.remaining / 1000), clear: Math.round(d.clearRate), keys: s.story.keys, marks: s.story.marks }), shallowEqual);

  useEffect(() => {
    let last = '';
    let lastFill = -1;
    return onFrame(() => {
      const g = store.game;
      if (!g) return;
      const endless = g.s.mode === 'endless';
      const text = endless ? fmtInt(g.s.cleared) : padded(g.s.remaining);
      if (text !== last && valueRef.current) {
        valueRef.current.textContent = text;
        last = text;
      }
      const p = endless ? (g.s.cleared % 25_000) / 25_000 : 1 - g.s.remaining / TOTAL_POSTS;
      const q = Math.round(p * 1000) / 1000;
      if (q !== lastFill && fillRef.current) {
        fillRef.current.style.transform = `scaleX(${q})`;
        lastFill = q;
      }
    });
  }, []);

  const label = ACT_LABEL[phase.act];
  return (
    <div className="qz-counter">
      <span className="qz-caps">{phase.mode === 'endless' ? 'Posts cleared · endless' : 'Flagged posts remaining'}</span>
      <span className="qz-counter__value" ref={valueRef} aria-live="off">
        100,000
      </span>
      <div className="qz-counter__bar" aria-hidden="true">
        <div className="qz-counter__fill" ref={fillRef} style={{ transform: 'scaleX(0)' }} />
        {phase.mode !== 'endless' && (
          <div className="qz-counter__marks">
            <i style={{ left: '5%' }} title="Phase 2 · 95,000" />
            <i style={{ left: '70%' }} title="Phase 3 · 30,000" />
            <i className="is-boss" style={{ left: '90%' }} title="Purge protocol · 10,000" />
          </div>
        )}
      </div>
      {!compact && (
        <div className="qz-counter__phase">
          <b className={`tone-${label.tone}`}>{label.name}</b>
          <span>{label.desc}</span>
          {phase.act >= 2 && <span>root keys {phase.keys}/3 · gate marks {phase.marks}/3</span>}
        </div>
      )}
    </div>
  );
});

interface TileProps {
  label: string;
  value: string;
  sub: string;
  tone?: string;
  bad?: boolean;
  bump?: boolean;
  /** 0..1 fill of the thin meter under the value. */
  meter?: number;
}

function Tile({ label, value, sub, tone, bad, bump, meter }: TileProps) {
  return (
    <div className={`qz-tile${bad ? ' is-bad' : ''}${bump ? ' is-bump' : ''}${tone ? ` tone-${tone}` : ''}`} data-glitch>
      <span className="qz-caps">{label}</span>
      <span className="qz-tile__value">{value}</span>
      <span className="qz-tile__sub">{sub}</span>
      {meter !== undefined && (
        <span className="qz-tile__meter" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, meter))})` }} />
        </span>
      )}
    </div>
  );
}

export function StatTiles() {
  const v = useGame(
    (s, d) => ({
      act: s.act,
      rate: Math.round(d.clearRate * 10) / 10,
      auto: Math.round(d.autoRate),
      mult: d.comboMult,
      streak: s.streak,
      combo: Math.round((s.comboTimer / COMBO_WINDOW) * 50) / 50,
      funds: Math.floor(s.funds * 100) / 100,
      payAuto: Math.round(d.payAuto * d.autoRate * 100) / 100,
      acc: s.decisions > 0 ? Math.round((s.correct / s.decisions) * 1000) / 10 : 100,
      mistakes: s.mistakes,
      integrity: Math.round(s.integrity),
      firewall: s.boss ? Math.round(s.boss.firewall) : 0,
      down: s.boss?.down ?? false,
      keys: s.story.keys,
      healthy: d.healthyNodes,
      escaped: s.escaped,
      caught: s.caught,
    }),
    shallowEqual,
  );
  const integrityTile = <Tile label="Integrity" value={`${v.integrity}%`} sub={`${v.caught} caught · ${v.escaped} escaped`} tone={v.integrity < 35 ? 'delete' : v.integrity < 65 ? 'warning' : undefined} bad={v.integrity < 50} meter={v.integrity / 100} />;
  if (v.act === 4) {
    return (
      <div className="qz-tiles">
        <Tile label="Rate" value={`${rate(v.rate)}/s`} sub={`${v.healthy}/25 nodes healthy`} bad={v.healthy < 15} />
        <Tile label="Firewall" value={v.down ? 'DOWN' : `${v.firewall}%`} sub={v.down ? 'posts are not clearing' : 'holding'} tone={v.down ? 'delete' : 'warning'} bad={v.down} meter={v.firewall / 100} />
        <Tile label="Root keys" value={`${v.keys}/3`} sub={v.keys >= 3 ? 'plug can be pulled' : 'quarantine what speaks'} tone="quarantine" />
        {integrityTile}
      </div>
    );
  }
  return (
    <div className="qz-tiles">
      <Tile label="Rate" value={`${rate(v.rate)}/s`} sub={v.auto > 0 ? `${fmtInt(v.auto)}/s automated` : 'all manual'} tone="info" />
      <Tile label="Combo" value={`×${v.mult}`} sub={v.streak > 0 ? `${v.streak} streak` : 'no streak'} tone={v.mult >= 3 ? 'warning' : 'info'} bump={v.mult > 1} meter={v.combo} />
      <Tile label="Funds" value={money(v.funds)} sub={v.payAuto > 0 ? `+${money(v.payAuto)}/s` : 'per decision'} tone="approve" />
      {v.act >= 2 ? integrityTile : <Tile label="Accuracy" value={`${v.acc.toFixed(1)}%`} sub={v.mistakes > 0 ? `${v.mistakes} mistake${v.mistakes === 1 ? '' : 's'}` : 'flawless'} bad={v.acc < 90} />}
    </div>
  );
}

export function LogBar() {
  const lines = useGame((s) => s.log.slice(-4), (a, b) => a.length === b.length && a[a.length - 1]?.id === b[b.length - 1]?.id);
  const act = useGame((s) => s.act);
  return (
    <footer className="qz-logbar qz-panel" data-glitch>
      <span className="qz-caps">Log</span>
      <div className="qz-logbar__lines" role="log" aria-live="off">
        {lines.length === 0 && <span className="qz-log qz-log--idle">SIEVE ready · awaiting first verdict_</span>}
        {[...lines].reverse().map((l) => (
          <span key={l.id} className={`qz-log tone-${l.tone}`}>
            <time>{logTime(l.clock)}</time>
            <b>{l.tag}</b>
            {l.msg}
          </span>
        ))}
      </div>
      <span className="qz-policy">{act === 1 ? 'Policy 7.2 · weird ≠ harmful' : act === 2 ? 'Policy 9.1 · if it knows you, quarantine it' : act === 3 ? 'Policy ∅ · trust nothing on screen' : 'Purge protocol · hold the firewall'}</span>
    </footer>
  );
}
