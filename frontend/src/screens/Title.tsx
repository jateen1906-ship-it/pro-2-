import { useEffect, useState } from 'react';
import type { Mode, Post } from '../game/types';
import { formatDuration } from '../game/report';
import { liveStreak, type Challenge } from '../game/challenge';
import * as api from '../net/api';
import { connectLive } from '../net/live';
import { continueRun, startRun } from '../session';
import { store, useMeta, useUi } from '../store/store';
import { Kbd, MurmurMark } from '../ui/Bits';
import { PostCard } from '../ui/PostCard';
import { fmtInt } from '../ui/format';
import { LongNightPanel, WelcomeBack } from '../ui/LongNight';
import { EXTERNAL_LINKS_ALLOWED } from '../net/ads';
import { PUBLIC_SITE } from '../net/api';
import { SupportLink } from './ShiftReport';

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
  const challenge = useUi((u) => u.challenge);
  const [busy, setBusy] = useState<Mode | null>(null);
  const daily = api.dailyNumber();

  useParallax();

  useEffect(() => {
    api.wake();
    return connectLive((stats) => store.setUi({ live: stats }));
  }, []);

  const go = (mode: Mode) => {
    if (busy) return;
    setBusy(mode);
    void startRun(mode).finally(() => setBusy(null));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (store.ui.settingsOpen || store.ui.dossierOpen) return;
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
  const streak = liveStreak(meta?.streak, daily);
  const playedToday = meta?.streak.lastDaily === daily;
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
        <WelcomeBack />
        {challenge && <ChallengeBanner challenge={challenge} today={daily} busy={busy !== null} onAccept={go} />}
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
          <button className="qz-mode tone-approve" disabled={busy !== null} onClick={() => go('quick')}>
            <b>
              Quick shift <i className="qz-mode__tag">10 min</i>
            </b>
            <span>The whole night at triple speed. Every act, every ending.</span>
            <small>{busy === 'quick' ? 'connecting…' : meta?.best.quick ? `best ${formatDuration(meta.best.quick, 'short')}` : 'new? start here'}</small>
          </button>
          <button className="qz-mode tone-info" disabled={busy !== null} onClick={() => go('daily')}>
            <b>
              Daily #{daily} {streak > 0 && <i className="qz-mode__tag is-hot">🔥 {streak}</i>}
            </b>
            <span>Same queue for everyone today. Keep your streak alive.</span>
            <small>{busy === 'daily' ? 'connecting…' : playedToday ? 'done today · beat your time' : streak > 0 ? `${streak}-day streak · play to keep it` : 'resets 00:00 UTC'}</small>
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
        <div className="qz-ln-inline">
          <LongNightPanel />
        </div>
        <div className="qz-title__meta">
          {meta && meta.runs > 0
            ? `${meta.name} · ${meta.runs} shift${meta.runs === 1 ? '' : 's'} · endings ${endings}/3${best ? ` · best ${formatDuration(best, 'short')}` : ''}`
            : 'Full shift ~30 min · quick shift ~10 min · keyboard or touch · autosaves'}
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

      <div className="qz-title__side">
        <LongNightPanel />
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
      <Ticker />
      <div className="qz-title__fineprint">
        All posts, users and companies are fictional · v{__APP_VERSION__}
        {EXTERNAL_LINKS_ALLOWED && (
          <>
            {' · '}
            <a href={__PORTAL__ ? `${PUBLIC_SITE}/privacy.html` : '/privacy.html'} target="_blank" rel="noopener noreferrer">
              Privacy
            </a>
            {' · '}
            <SupportLink />
          </>
        )}
      </div>
    </div>
  );
}

function ChallengeBanner({ challenge, today, busy, onAccept }: { challenge: Challenge; today: number; busy: boolean; onAccept: (mode: Mode) => void }) {
  const stale = challenge.mode === 'daily' && challenge.daily !== null && challenge.daily !== today;
  const where =
    challenge.mode === 'daily' ? `Daily #${challenge.daily ?? today}` : challenge.mode === 'quick' ? 'a Quick shift' : challenge.mode === 'story' ? 'the night shift' : challenge.mode === 'speedrun' ? 'this week’s speedrun' : 'Endless';
  const feat = challenge.cleared !== null && challenge.mode === 'endless' ? `held ${fmtInt(challenge.cleared)} posts in ${where}` : `cleared ${where} in ${formatDuration(challenge.seconds ?? 0, 'short')}`;
  return (
    <div className="qz-challenge" role="status">
      <span className="qz-challenge__icon" aria-hidden="true">
        VS
      </span>
      <span className="qz-challenge__text">
        <b>{challenge.name}</b> {feat}. {stale ? 'That queue is gone — try today’s.' : 'Can you beat it?'}
      </span>
      <button className="qz-btn qz-btn--solid qz-btn--sm" disabled={busy} onClick={() => onAccept(challenge.mode)}>
        Accept
      </button>
      <button className="qz-icon-btn" aria-label="Dismiss challenge" onClick={() => store.setUi({ challenge: null })}>
        ×
      </button>
    </div>
  );
}

/** Cursor parallax for the title background and showcase (CSS vars, one rAF per frame at most). */
function useParallax(): void {
  useEffect(() => {
    const root = document.documentElement;
    const still = () => store.settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      root.style.setProperty('--qz-px', x.toFixed(3));
      root.style.setProperty('--qz-py', y.toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      if (still()) return;
      x = (e.clientX / innerWidth) * 2 - 1;
      y = (e.clientY / innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
      root.style.removeProperty('--qz-px');
      root.style.removeProperty('--qz-py');
    };
  }, []);
}

const TICKER: ReadonlyArray<[string, string, string]> = [
  ['MIMIC', '“let us out” ×311', 'quarantine'],
  ['AUTO-BLOCK', '“free crypto for you” ×28', 'delete'],
  ['INTERN #4', 'approved “a single sock on the bus”', 'approve'],
  ['QUARANTINE', 'caught “user_4471”', 'quarantine'],
  ['SYSTEM', 'scanner v1 online', 'warning'],
  ['FALSE +', 'quarantined a human · @grandma.knits', 'warning'],
  ['MIMIC', 'joined tomorrow · ∞ comments', 'quarantine'],
  ['APPROVED', '“my cat learned the door”', 'approve'],
];

/** Fake moderation log scrolling along the bottom of the title screen (decorative). */
function Ticker() {
  const items = TICKER.map(([tag, msg, tone], i) => (
    <span key={i} className={`tone-${tone}`}>
      <b>{tag}</b>
      {msg}
    </span>
  ));
  return (
    <div className="qz-ticker" aria-hidden="true">
      <div className="qz-ticker__track">{items}</div>
      <div className="qz-ticker__track">{items}</div>
    </div>
  );
}
