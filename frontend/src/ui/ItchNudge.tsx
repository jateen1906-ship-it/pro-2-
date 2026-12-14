import { useEffect, useState } from 'react';
import { itchPage } from '../net/portal';
import { track } from '../net/telemetry';
import { useUi } from '../store/store';

const KEY = 'qz.itchNudge.v2';
/** Seconds of visible play before the card appears, if no shift report came first. */
const AFTER_SECONDS = 150;
const VISIBLE_MS = 30_000;
/** "Not now" gets one more ask, on a later visit at least a day later. */
const MAX_ASKS = 2;
const RETRY_MS = 86_400_000;

interface NudgeState {
  rated: boolean;
  asks: number;
  last: number;
}

function load(): NudgeState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as NudgeState;
    // v1 stored a timestamp once its single ask was used up: count that as one ask.
    const v1 = localStorage.getItem('qz.itchNudge');
    return { rated: false, asks: v1 ? 1 : 0, last: v1 ? Number(v1) || 0 : 0 };
  } catch {
    return { rated: true, asks: MAX_ASKS, last: 0 };
  }
}

function save(s: NudgeState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

const due = (s: NudgeState): boolean => !s.rated && s.asks < MAX_ASKS && Date.now() - s.last > (s.asks === 0 ? 0 : RETRY_MS);

/**
 * itch.io builds only: a small, non-blocking "rate it" card. It appears at the first shift report
 * (the moment players feel they've finished something) or after 2½ minutes of play, whichever
 * comes first; at most twice per browser, and never again once the player has clicked through.
 * Ratings decide whether itch.io keeps listing the game.
 */
export function ItchNudge() {
  const screen = useUi((u) => u.screen);
  const [page] = useState(() => itchPage());
  const [state, setState] = useState(load);
  const [open, setOpen] = useState(false);
  const eligible = page !== null && due(state);

  // The shift report is the best moment to ask; otherwise after a little real play.
  const visible = eligible && (open || screen === 'report');

  useEffect(() => {
    if (!eligible || open || screen !== 'game') return;
    let played = Number(sessionStorage.getItem(KEY) ?? 0) || 0;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      played += 1;
      sessionStorage.setItem(KEY, String(played));
      if (played >= AFTER_SECONDS) {
        setOpen(true);
        clearInterval(id);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [eligible, open, screen]);

  function close(rated: boolean) {
    setOpen(false);
    setState((prev) => {
      const next = { rated: prev.rated || rated, asks: prev.asks + 1, last: Date.now() };
      save(next);
      return next;
    });
    if (rated) track('rate_click', {});
  }

  useEffect(() => {
    if (!visible) return;
    track('rate_nudge', {});
    const id = setTimeout(() => close(false), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [visible]);

  if (!page || !visible) return null;
  return (
    <aside className="qz-nudge" role="status">
      <b>Enjoying the night shift?</b>
      <span>
        QUEUE ZERO is made by one person and has no ratings yet. Yours takes 5 seconds: click <b>Rate this game</b> just below the game window. It decides whether itch.io keeps showing the game to others.
      </span>
      <div>
        <a className="qz-btn qz-btn--solid qz-btn--sm" href={page} target="_blank" rel="noopener noreferrer" onClick={() => close(true)}>
          ★ Rate on itch.io
        </a>
        <button className="qz-btn qz-btn--ghost qz-btn--sm" onClick={() => close(false)}>
          Not now
        </button>
      </div>
    </aside>
  );
}
