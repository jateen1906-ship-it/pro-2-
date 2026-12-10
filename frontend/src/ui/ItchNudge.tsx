import { useEffect, useState } from 'react';
import { itchPage } from '../net/portal';
import { useUi } from '../store/store';

const KEY = 'qz.itchNudge';
const AFTER_SECONDS = 360;
const VISIBLE_MS = 25_000;

/**
 * itch.io builds only: one small, non-blocking "rate it" card after ~6 minutes of actual play.
 * Ratings decide itch.io's Popular lists, and players who have played six minutes are the ones
 * who rate. Shown once per browser; dismissing or clicking it never shows it again.
 */
export function ItchNudge() {
  const screen = useUi((u) => u.screen);
  const [page] = useState(() => itchPage());
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== null;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!page || done || screen !== 'game') return;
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
  }, [page, done, screen]);

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => close(), VISIBLE_MS);
    return () => clearTimeout(id);
  }, [open]);

  function close() {
    setOpen(false);
    setDone(true);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
  }

  if (!page || !open) return null;
  return (
    <aside className="qz-nudge" role="status">
      <b>Still on shift?</b>
      <span>If QUEUE ZERO got under your skin, a rating on itch.io helps other moderators find it.</span>
      <div>
        <a className="qz-btn qz-btn--solid qz-btn--sm" href={page} target="_blank" rel="noopener noreferrer" onClick={close}>
          ★ Rate on itch.io
        </a>
        <button className="qz-btn qz-btn--ghost qz-btn--sm" onClick={close}>
          Not now
        </button>
      </div>
    </aside>
  );
}
