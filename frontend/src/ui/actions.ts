/** Imperative player actions shared by components, keyboard and touch handlers. */
import { UPGRADE_ORDER, upgradeStatus } from '../game/upgrades';
import type { Verdict } from '../game/types';
import { game, store } from '../store/store';

/** Visual key-press feedback on the on-screen button (keyboard players see it too). */
function pressed(verdict: Verdict): void {
  for (const el of document.querySelectorAll<HTMLElement>(`.qz-act-${verdict}`)) {
    el.classList.add('is-pressed');
    setTimeout(() => el.classList.remove('is-pressed'), 110);
  }
}

export function decide(verdict: Verdict): void {
  const g = game();
  if (!g) return;
  g.decide(verdict);
  pressed(verdict);
}

export function buyByIndex(index: number): void {
  const g = game();
  if (!g) return;
  const visible = UPGRADE_ORDER[store.ui.upgradeTab].filter((id) => upgradeStatus(id, g.s) !== 'hidden');
  const id = visible[index];
  if (id) g.buy(id);
}

export function toast(msg: string): void {
  store.setUi({ toast: msg });
}
