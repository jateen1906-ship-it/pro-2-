/** Global keyboard controls for the game screen. */
import { useEffect, useSyncExternalStore } from 'react';
import { tabUnlocked } from '../game/upgrades';
import type { UpgradeTab } from '../game/types';
import { updateSettings } from '../session';
import { game, store } from '../store/store';
import { decide } from './Review';
import { buyByIndex } from './UpgradePanel';

const TABS: UpgradeTab[] = ['throughput', 'detection', 'systems'];

function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function useGameKeys(togglePause: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const g = game();
      if (!g || store.ui.screen !== 'game') return;
      const s = g.s;
      const key = e.key.toLowerCase();

      if (key === 'escape') {
        e.preventDefault();
        if (store.ui.settingsOpen) store.setUi({ settingsOpen: false });
        else togglePause();
        return;
      }
      if (key === 'm') {
        updateSettings({ master: store.settings.master === 0 ? 0.8 : 0 });
        return;
      }
      if (store.ui.paused || store.ui.settingsOpen) return;

      if (s.memo) {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          if (!e.repeat) g.dismissMemo();
        }
        return;
      }
      if (s.phase !== 'playing') return;
      if (e.repeat && (key === 'a' || key === 'd' || key === ' ')) return;

      if (s.boss) {
        switch (key) {
          case 'arrowleft': case 'h': e.preventDefault(); g.moveCursor(-1, 0); return;
          case 'arrowright': case 'l': e.preventDefault(); g.moveCursor(1, 0); return;
          case 'arrowup': case 'k': e.preventDefault(); g.moveCursor(0, -1); return;
          case 'arrowdown': case 'j': e.preventDefault(); g.moveCursor(0, 1); return;
          case ' ': case 'enter': e.preventDefault(); g.purgeAtCursor(); return;
        }
      }

      switch (key) {
        case 'a': case 'arrowleft': decide('approve'); break;
        case 'd': case 'arrowright': decide('delete'); break;
        case ' ': case 'arrowdown': e.preventDefault(); decide('quarantine'); break;
        case 'q': g.quarantineSignal(); break;
        case 'f': g.activateFreeze(); break;
        case 'r': g.activateShredder(); break;
        case 's': if (s.shadow.active) g.shooShadow(); break;
        case 'tab': {
          e.preventDefault();
          const open = TABS.filter((t) => tabUnlocked(t, s));
          const i = open.indexOf(store.ui.upgradeTab);
          const next = open[(i + (e.shiftKey ? open.length - 1 : 1)) % open.length];
          if (next) store.setUi({ upgradeTab: next });
          break;
        }
        default:
          if (/^[1-9]$/.test(key)) buyByIndex(Number(key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause]);
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
