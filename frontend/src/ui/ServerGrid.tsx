/** PURGE PROTOCOL: the 5×5 server grid and firewall. */
import { memo } from 'react';
import type { NodeState } from '../game/types';
import { game, shallowEqual, useGame } from '../store/store';

const NODE_CLASS: Record<NodeState, string> = { 0: '', 1: ' is-infecting', 2: ' is-corrupted', 3: ' is-purging' };

const ServerIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="4" width="18" height="7" rx="2" />
    <rect x="3" y="13" width="18" height="7" rx="2" />
    <path d="M7 7.5h.01M7 16.5h.01" strokeLinecap="round" />
  </svg>
);

const Node = memo(function Node({ i, state, cursor }: { i: number; state: NodeState; cursor: boolean }) {
  return (
    <button
      className={`qz-node${NODE_CLASS[state]}${cursor ? ' is-cursor' : ''}`}
      data-node={i}
      onPointerDown={(e) => {
        e.preventDefault();
        game()?.purgeNode(i);
      }}
      aria-label={`Node ${i + 1}: ${state === 0 ? 'healthy' : state === 1 ? 'infecting' : state === 2 ? 'corrupted' : 'purging'}`}
    >
      <ServerIcon />
      <span>N-{String(i + 1).padStart(2, '0')}</span>
    </button>
  );
});

export function ServerGrid() {
  const nodes = useGame((s) => (s.boss ? s.boss.nodes.join('') : ''));
  const v = useGame((s, d) => ({ cursor: s.boss?.cursor ?? -1, firewall: Math.round(s.boss?.firewall ?? 0), down: s.boss?.down ?? false, healthy: d.healthyNodes }), shallowEqual);
  return (
    <div className="qz-grid-wrap">
      <div className={`qz-firewall${v.down ? ' is-down' : ''}`}>
        <div className="qz-firewall__label">
          <span>{v.down ? 'Firewall down — nothing is clearing' : `Firewall ${v.firewall}%`}</span>
          <span>posts only clear while it holds</span>
        </div>
        <div className="qz-firewall__bar">
          <i style={{ transform: `scaleX(${v.firewall / 100})` }} />
        </div>
      </div>
      <div className="qz-grid" role="grid" aria-label="Server grid">
        {[...nodes].map((c, i) => (
          <Node key={i} i={i} state={Number(c) as NodeState} cursor={i === v.cursor} />
        ))}
      </div>
      <div className="qz-review__hint">
        Click red nodes to purge · catch amber ones before they turn · arrows + <kbd>SPACE</kbd> · {v.healthy}/25 healthy
      </div>
    </div>
  );
}
