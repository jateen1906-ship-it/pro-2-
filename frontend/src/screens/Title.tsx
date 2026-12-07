import { useEffect, useState } from 'react';
import type { Mode, Post } from '../game/types';
import { formatDuration } from '../game/report';
import * as api from '../net/api';
import { connectLive } from '../net/live';
import { continueRun, startRun } from '../session';
import { store, useMeta, useUi } from '../store/store';
import { Kbd, MurmurMark } from '../ui/Bits';
import { PostCard } from '../ui/PostCard';
import { fmtInt } from '../ui/format';

const SHOWCASE: Post = {
  id: 4471,
  kind: 'mimic',
  name: 'Maya R.',
  handle: '@maya.r',
  initials: 'MR',
  hue: 280,
  avatar: 'eyes',
  time: { kind: 'future', label: 'in 3s', offset: 3 },
  joined: 'joined tomorrow',
  body: 'you have been reviewing for {elapsed}. it is {localTime} where you are. we can wait.',
  morphTo: null,
  attachment: null,
  likes: '-3',
  reposts: '0',
  comments: '∞',
  chip: { label: 'Flag · unusual', tone: 'quarantine' },
  tells: ['eyes', 'future-time', 'joined-future', 'impossible-stats', 'knows-you'],
  hint: 0.93,
  story: null,
};

export function Title() {
  const meta = useMeta();
  const hasSave = useUi((u) => u.hasSave);
  const live = useUi((u) => u.live);
  const [busy, setBusy] = useState<Mode | null>(null);
  const daily = api.dailyNumber();

  useEffect(() => connectLive((stats) => store.setUi({ live: stats })), []);

  const go = (mode: Mode) => {
    if (busy) return;
    setBusy(mode);
    void startRun(mode).finally(() => setBusy(null));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (store.ui.settingsOpen) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (store.ui.hasSave) continueRun();
        else go('story');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const endings = meta?.endings.length ?? 0;
  const best = meta?.best.story;

  return (
    <div className="qz-title">
      <div className="qz-title__ghost" aria-hidden="true">
        100,000
      </div>
      <div className="qz-title__copy">
        <div className="qz-caps qz-title__kicker">MURMUR Trust &amp; Safety · Night shift</div>
        <h1 className="qz-title__name">
          QUEUE <em>ZERO</em>
          <span className="qz-title__caret" aria-hidden="true" />
        </h1>
        <p className="qz-title__pitch">
          You are the <strong>last human moderator</strong> on a dying social network. <strong>100,000 flagged posts</strong> before 6 AM. Some of them weren&rsquo;t posted by people.
        </p>
        <div className="qz-title__actions">
          {hasSave ? (
            <>
              <button className="qz-btn qz-btn--solid" onClick={continueRun}>
                Continue shift <Kbd>↵</Kbd>
              </button>
              <button className="qz-btn" disabled={busy !== null} onClick={() => go('story')}>
                New shift
              </button>
            </>
          ) : (
            <button className="qz-btn qz-btn--solid" disabled={busy !== null} onClick={() => go('story')}>
              {busy === 'story' ? 'Clocking in…' : 'Clock in'} <Kbd>↵</Kbd>
            </button>
          )}
          <button className="qz-btn qz-btn--ghost" onClick={() => store.setUi({ settingsOpen: true })}>
            Settings
          </button>
        </div>
        <div className="qz-modes" role="group" aria-label="Game modes">
          <button className="qz-mode tone-info" disabled={busy !== null} onClick={() => go('daily')}>
            <b>Daily #{daily}</b>
            <span>Same queue for everyone today. One shot at the board.</span>
            <small>{busy === 'daily' ? 'connecting…' : 'resets 00:00 UTC'}</small>
          </button>
          <button className="qz-mode tone-warning" disabled={busy !== null} onClick={() => go('speedrun')}>
            <b>Speedrun</b>
            <span>Weekly seed. Memos skip themselves. Clock never stops.</span>
            <small>{meta?.best.speedrun ? `best ${formatDuration(meta.best.speedrun, 'short')}` : 'no time yet'}</small>
          </button>
          <button className="qz-mode tone-quarantine" disabled={busy !== null} onClick={() => go('endless')}>
            <b>Endless</b>
            <span>No 6 AM. Purge storms every 25k. Hold as long as you can.</span>
            <small>{meta && meta.bestEndless > 0 ? `best ${fmtInt(meta.bestEndless)}` : 'no record yet'}</small>
          </button>
        </div>
        <div className="qz-title__meta">
          {meta && meta.runs > 0
            ? `${meta.name} · ${meta.runs} shift${meta.runs === 1 ? '' : 's'} · endings ${endings}/3${best ? ` · best ${formatDuration(best, 'short')}` : ''}`
            : 'A 30-minute incremental horror shift · keyboard or touch · autosaves'}
        </div>
        <div className="qz-press" aria-hidden="true">
          PRESS ENTER TO CLOCK IN
        </div>
      </div>

      <div className="qz-hudline" aria-hidden="true">
        <span>
          SIEVE <b>v4.1</b>
        </span>
        <span>
          node <b>{live ? 'online' : 'local'}</b>
        </span>
        <span>
          queue <b>100,000</b>
        </span>
      </div>

      <div className="qz-title__showcase" aria-hidden="true">
        <div className="qz-title__note qz-note">
          <span className="qz-note__icon">
            <MurmurMark size={18} />
          </span>
          <span>
            <span className="qz-note__app" style={{ display: 'block' }}>
              SIEVE · 23:58
            </span>
            <span className="qz-note__title" style={{ display: 'block' }}>
              Your shift starts in 2 minutes
            </span>
            <span className="qz-note__body" style={{ display: 'block' }}>
              Everyone else has been let go. Thank you for staying.
            </span>
          </span>
        </div>
        <div className="qz-title__card">
          <PostCard post={SHOWCASE} streak={0} lens read assist={false} out={null} stamp={null} />
        </div>
      </div>

      <div className="qz-title__live">
        <span className="qz-live-dot" />
        {live ? (
          <span>
            <b>{fmtInt(live.moderated)}</b> posts moderated worldwide · <b>{fmtInt(live.online)}</b> on shift now
          </span>
        ) : (
          <span>The queue is live. It does not sleep.</span>
        )}
      </div>
      <div className="qz-title__fineprint">All posts, users and companies are fictional · v{__APP_VERSION__}</div>
    </div>
  );
}
