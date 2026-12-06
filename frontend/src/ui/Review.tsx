/** The Priority Review: one post at a time, three verdicts, stamp + exit animations. */
import { useEffect, useRef, useState } from 'react';
import type { Post, Verdict } from '../game/types';
import { game, shallowEqual, store, useGame, useMeta, useSettings } from '../store/store';
import { Kbd } from './Bits';
import { PostCard } from './PostCard';

const STAMP: Record<Verdict, { label: string; tone: string }> = {
  approve: { label: 'APPROVED', tone: 'approve' },
  delete: { label: 'DELETED', tone: 'delete' },
  quarantine: { label: 'QUARANTINED', tone: 'quarantine' },
};

export function decide(verdict: Verdict): void {
  const g = game();
  if (!g) return;
  g.decide(verdict);
  pressed(verdict);
}

/** Visual key-press feedback on the on-screen button (keyboard players see it too). */
function pressed(verdict: Verdict): void {
  for (const el of document.querySelectorAll<HTMLElement>(`.qz-act-${verdict}`)) {
    el.classList.add('is-pressed');
    setTimeout(() => el.classList.remove('is-pressed'), 110);
  }
}

export function ActionBar({ mobile = false }: { mobile?: boolean }) {
  const { swap, canAct, act } = useGame((s) => ({ swap: s.swap.on, canAct: s.phase === 'playing' && !(s.memo && s.mode !== 'speedrun'), act: s.act }), shallowEqual);
  const [flicker, setFlicker] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setFlicker(true);
    const id = setTimeout(() => setFlicker(false), 800);
    return () => clearTimeout(id);
  }, [swap]);

  const cls = [mobile ? 'qz-mobile__actions' : 'qz-actions'];
  if (swap) cls.push('is-swapped');
  if (flicker) cls.push('is-swapping');
  const disabled = !canAct || act === 4;
  return (
    <div className={cls.join(' ')} role="group" aria-label="Verdict">
      <button className="qz-btn qz-act-approve tone-approve" disabled={disabled} onClick={() => decide('approve')} data-glitch>
        {!mobile && <Kbd>A</Kbd>} Approve
      </button>
      <button className="qz-btn qz-act-delete tone-delete" disabled={disabled} onClick={() => decide('delete')} data-glitch>
        {!mobile && <Kbd>D</Kbd>} Delete
      </button>
      <button className="qz-btn qz-act-quarantine tone-quarantine" disabled={disabled} onClick={() => decide('quarantine')} data-glitch>
        {!mobile && <Kbd>␣</Kbd>} Quarantine
      </button>
    </div>
  );
}

interface Leaving {
  post: Post;
  verdict: Verdict;
  key: number;
}

export function PriorityReview({ mobile = false }: { mobile?: boolean }) {
  const settings = useSettings();
  const meta = useMeta();
  const v = useGame(
    (s) => ({
      focus: s.focus,
      streak: s.streak,
      lens: s.upgrades.lens > 0,
      read: s.focusAge > 2,
      scanner: s.upgrades.scanner,
      decisions: s.decisions,
      last: s.lastVerdict,
      signals: s.signals.length,
    }),
    shallowEqual,
  );
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const prev = useRef<Post | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const before = prev.current;
    prev.current = v.focus;
    if (!before || before === v.focus || before.id === v.focus?.id || !v.last) return;
    if (store.settings.reduceMotion) return;
    const key = ++seq.current;
    setLeaving({ post: before, verdict: v.last.verdict, key });
    const id = setTimeout(() => setLeaving((l) => (l?.key === key ? null : l)), 380);
    return () => clearTimeout(id);
  }, [v.focus, v.last]);

  const post = v.focus;
  const hintPct = post && v.scanner > 0 ? Math.round(post.hint * 100) : null;
  const tutorial = meta !== null && !meta.tutorialDone && v.decisions < 4 && post !== null;

  return (
    <section className="qz-review" aria-live="polite">
      {!mobile && (
        <div className="qz-review__head">
          <span className="qz-caps">Priority review</span>
          <span>·</span>
          <span>{post ? `#${post.id.toString().padStart(6, '0')}` : '—'}</span>
          {hintPct !== null && (
            <>
              <span>·</span>
              <span className={hintPct >= 50 ? 'is-hot' : undefined}>scanner {hintPct}% anomaly</span>
            </>
          )}
          {v.signals > 0 && (
            <>
              <span>·</span>
              <span className="is-hot">{v.signals} signal{v.signals === 1 ? '' : 's'} in stream</span>
            </>
          )}
        </div>
      )}
      <div className="qz-review__stage">
        {leaving && (
          <PostCard key={`out-${leaving.post.id}`} post={leaving.post} streak={v.streak} lens={false} read={false} assist={false} out={leaving.verdict} stamp={STAMP[leaving.verdict]} compact={mobile} />
        )}
        {post && <PostCard key={post.id} post={post} streak={v.streak} lens={v.lens} read={v.read} assist={settings.assistTells} out={null} stamp={null} compact={mobile} />}
      </div>
      {!mobile && (
        <div style={{ position: 'relative' }}>
          {tutorial && <div className="qz-tutorial">{tutorialText(post)}</div>}
          <ActionBar />
        </div>
      )}
      {!mobile && (
        <div className="qz-review__hint">
          Normal posts → <kbd>A</kbd> · spam &amp; scams → <kbd>D</kbd> · anything that isn&rsquo;t human → <kbd>SPACE</kbd>
        </div>
      )}
    </section>
  );
}

function tutorialText(post: Post | null): string {
  if (!post) return '';
  if (post.kind === 'spam') return 'Scam link. Delete it → D';
  if (post.kind === 'mimic') return 'Something is off. Quarantine → SPACE';
  return 'Weird, but human. Approve → A';
}
