/** Notifications, memos, the shadow cursor, toasts and the FPS meter. */
import { useEffect, useRef, useState } from 'react';
import { fps, onFrame } from '../store/loop';
import { game, shallowEqual, store, useGame, useSettings, useUi } from '../store/store';
import { Icon, Kbd, MurmurMark } from './Bits';

export function Notifications() {
  const notes = useGame((s) => s.notes, (a, b) => a.length === b.length && a.every((n, i) => n.id === b[i]?.id));
  if (notes.length === 0) return null;
  return (
    <div className="qz-notes" aria-live="polite">
      {notes.map((n) => (
        <button
          key={n.id}
          className={`qz-note${n.tone === 'danger' ? ' is-danger' : ''}`}
          onClick={() => game()?.clickNote(n.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            game()?.dismissNote(n.id);
          }}
        >
          <span className="qz-note__icon">{n.tone === 'murmur' ? <MurmurMark size={18} /> : <Icon name={n.tone === 'danger' ? 'shield' : 'bell'} size={16} />}</span>
          <span>
            <span className="qz-note__app" style={{ display: 'block' }}>
              {n.tone === 'murmur' ? 'MURMUR' : n.tone === 'danger' ? 'SIEVE · SECURITY' : 'SIEVE · SYSTEM'}
            </span>
            <span className="qz-note__title" style={{ display: 'block' }}>
              {n.title}
            </span>
            <span className="qz-note__body" style={{ display: 'block' }}>
              {n.body}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export function MemoModal() {
  const memo = useGame((s) => s.memo);
  const mode = useGame((s) => s.mode);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (memo) btn.current?.focus();
  }, [memo]);
  if (!memo) return null;
  return (
    <div className="qz-modal-scrim" role="dialog" aria-modal="true" aria-labelledby="qz-memo-title">
      <div className={`qz-modal qz-memo tone-${memo.tone}`}>
        <div className="qz-caps qz-memo__kicker">{memo.kicker}</div>
        <h2 className="qz-memo__title" id="qz-memo-title">
          {memo.title}
        </h2>
        {memo.body.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        <div className="qz-memo__foot">
          <span className="qz-caps">{mode === 'speedrun' ? 'auto-dismissing · speedrun' : 'Press Enter'}</span>
          <button ref={btn} className="qz-btn qz-btn--solid" onClick={() => game()?.dismissMemo()}>
            {memo.cta} <Kbd>↵</Kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

/** The second cursor that drifts toward Approve. Positioned from the frame loop. */
export function ShadowCursor() {
  const active = useGame((s) => s.shadow.active);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!active) return;
    const start = { x: innerWidth * (0.2 + Math.random() * 0.6), y: innerHeight * 0.92 };
    return onFrame(() => {
      const g = store.game;
      const el = ref.current;
      if (!g || !el) return;
      const target = document.querySelector('.qz-act-approve')?.getBoundingClientRect();
      const tx = target ? target.left + target.width / 2 : innerWidth / 2;
      const ty = target ? target.top + target.height / 2 : innerHeight * 0.7;
      const p = g.s.shadow.progress;
      const e = p * p * (3 - 2 * p);
      const wobble = Math.sin(p * 18) * 14 * (1 - p);
      el.style.transform = `translate(${start.x + (tx - start.x) * e + wobble}px, ${start.y + (ty - start.y) * e}px)`;
    });
  }, [active]);
  if (!active) return null;
  return (
    <button ref={ref} className="qz-shadow-cursor" aria-label="Second cursor — click to repel" onPointerDown={() => game()?.shooShadow()}>
      <Icon name="cursor" size={30} />
    </button>
  );
}

export function Toast() {
  const toast = useUi((u) => u.toast);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => store.setUi({ toast: null }), 2200);
    return () => clearTimeout(id);
  }, [toast]);
  return toast ? (
    <div className="qz-toast" role="status">
      {toast}
    </div>
  ) : null;
}

export function toast(msg: string): void {
  store.setUi({ toast: msg });
}

export function Fps() {
  const settings = useSettings();
  const [v, setV] = useState(60);
  useEffect(() => {
    if (!settings.showFps) return;
    const id = setInterval(() => setV(fps), 500);
    return () => clearInterval(id);
  }, [settings.showFps]);
  return settings.showFps ? <div className="qz-fps">{v} fps</div> : null;
}

export function PauseModal({ onResume, onQuit }: { onResume: () => void; onQuit: () => void }) {
  const v = useGame((s) => ({ act: s.act, remaining: Math.ceil(s.remaining) }), shallowEqual);
  return (
    <div className="qz-modal-scrim" role="dialog" aria-modal="true">
      <div className="qz-modal qz-memo">
        <div className="qz-caps qz-memo__kicker">Break room</div>
        <h2 className="qz-memo__title">Shift paused.</h2>
        <p>
          The queue waits. Phase {Math.min(3, v.act)}, {v.remaining.toLocaleString('en-US')} posts left. Your progress autosaves — you can close the tab and continue later.
        </p>
        <div className="qz-memo__foot">
          <button className="qz-btn qz-btn--ghost" onClick={onQuit}>
            Save &amp; quit
          </button>
          <button className="qz-btn qz-btn--solid" onClick={onResume} autoFocus>
            Resume <Kbd>Esc</Kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
