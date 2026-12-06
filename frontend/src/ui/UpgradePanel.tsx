/** Upgrade tree: THROUGHPUT / DETECTION / SYSTEMS. */
import { memo, useEffect, useRef } from 'react';
import { UPGRADE_ORDER, UPGRADES, lockedLabel, tabUnlocked, upgradeCap, upgradeCost, upgradeStatus } from '../game/upgrades';
import type { UpgradeId, UpgradeTab } from '../game/types';
import { onFrame } from '../store/loop';
import { game, store, useGame, useUi } from '../store/store';
import { money, price } from './format';

const TABS: UpgradeTab[] = ['throughput', 'detection', 'systems'];

interface Row {
  id: UpgradeId;
  status: ReturnType<typeof upgradeStatus>;
  level: number;
  cap: number;
  cost: number;
  affordable: boolean;
  desc: string;
  levelLabel: string;
  locked: string;
}

function rowsEqual(a: Row[], b: Row[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.id !== y.id || x.status !== y.status || x.level !== y.level || x.affordable !== y.affordable || x.cost !== y.cost || x.desc !== y.desc || x.locked !== y.locked) return false;
  }
  return true;
}

/** Funds label, written per-frame without React. */
const Funds = memo(function Funds() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let last = '';
    return onFrame(() => {
      const g = store.game;
      if (!g || !ref.current) return;
      const t = money(g.s.funds);
      if (t !== last) {
        ref.current.textContent = t;
        last = t;
      }
    });
  }, []);
  return <span className="qz-upgrades__funds" ref={ref} />;
});

export function UpgradePanel() {
  const tab = useUi((u) => u.upgradeTab);
  const unlocked = useGame((s) => `${tabUnlocked('detection', s) ? 1 : 0}${tabUnlocked('systems', s) ? 1 : 0}`);
  const rows = useGame((s) => {
    const out: Row[] = [];
    for (const id of UPGRADE_ORDER[tab]) {
      const status = upgradeStatus(id, s);
      if (status === 'hidden') continue;
      const def = UPGRADES[id];
      const level = s.upgrades[id];
      const cost = upgradeCost(id, s);
      out.push({
        id,
        status,
        level,
        cap: upgradeCap(id, s),
        cost,
        affordable: (status === 'available' || status === 'infected') && s.funds >= cost,
        desc: def.desc(level, s),
        levelLabel: def.levelLabel(level, s),
        locked: status === 'locked' ? lockedLabel(id, s) : '',
      });
    }
    return out;
  }, rowsEqual);
  // Tabs light a dot when something there is affordable.
  const dots = useGame((s) =>
    TABS.map((t) => (tabUnlocked(t, s) && UPGRADE_ORDER[t].some((id) => {
      const st = upgradeStatus(id, s);
      return (st === 'available' || st === 'infected') && s.funds >= upgradeCost(id, s);
    }) ? 1 : 0)).join(''),
  );

  return (
    <section className="qz-upgrades qz-panel" aria-label="Upgrades" data-glitch>
      <div className="qz-panel__head">
        <span className="qz-caps">Upgrades</span>
        <Funds />
      </div>
      <div className="qz-tabs" role="tablist">
        {TABS.map((t, i) => {
          const open = t === 'throughput' || unlocked[i - 1] === '1';
          return (
            <button key={t} className="qz-tab" role="tab" aria-selected={tab === t} disabled={!open} onClick={() => store.setUi({ upgradeTab: t })}>
              {t}
              {dots[i] === '1' && tab !== t && <span className="dot" />}
            </button>
          );
        })}
      </div>
      <div className="qz-upgrades__list">
        {rows.map((r, i) => (
          <UpgradeRow key={r.id} row={r} hotkey={i + 1} />
        ))}
      </div>
    </section>
  );
}

const UpgradeRow = memo(function UpgradeRow({ row, hotkey }: { row: Row; hotkey: number }) {
  const def = UPGRADES[row.id];
  const cls = ['qz-up', `is-${row.status}`];
  if (row.affordable) cls.push('is-affordable');
  const max = Number.isFinite(def.max) ? def.max : 0;
  const disabled = row.status === 'locked' || row.status === 'owned';
  return (
    <button className={cls.join(' ')} disabled={disabled} onClick={() => game()?.buy(row.id)} aria-label={`${def.name}, ${row.levelLabel}`}>
      <span className="qz-up__code">{def.code}</span>
      <span>
        <span className="qz-up__name">{def.name}</span>
        <span className="qz-up__desc" style={{ display: 'block' }}>
          {row.desc}
        </span>
        {max > 0 && max <= 8 && (
          <span className="qz-up__pips" aria-hidden="true">
            {Array.from({ length: max }, (_, i) => (
              <i key={i} className={i < row.level ? 'on' : undefined} style={i >= row.cap ? { opacity: 0.35 } : undefined} />
            ))}
          </span>
        )}
        {row.status === 'infected' && <span className="qz-up__warn">⚠ signature mismatch · vendor unknown</span>}
      </span>
      <span className="qz-up__right">
        <span className="qz-up__price">{row.status === 'owned' ? 'MAX' : row.status === 'locked' ? row.locked : price(row.cost)}</span>
        <span className="qz-up__lv">{hotkey <= 9 ? `[${hotkey}] ` : ''}{row.levelLabel}</span>
      </span>
    </button>
  );
});

export function buyByIndex(index: number): void {
  const g = game();
  if (!g) return;
  const tab = store.ui.upgradeTab;
  const visible = UPGRADE_ORDER[tab].filter((id) => upgradeStatus(id, g.s) !== 'hidden');
  const id = visible[index];
  if (id) g.buy(id);
}
