/** Wordle-style Shift Report: shareable, spoiler-free, with leaderboard placement. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration, modeName, shareText, type BlockColor, type ShiftReport as Report } from '../game/report';
import { challengeUrl, judge, liveStreak } from '../game/challenge';
import * as api from '../net/api';
import { backToTitle, doubleShiftXp, report, startRun } from '../session';
import { store, useMeta, useUi } from '../store/store';
import { clearance } from '../game/progress';
import { adsEnabled, EXTERNAL_LINKS_ALLOWED, requestRewarded } from '../net/ads';
import { MurmurMark } from '../ui/Bits';
import { toast } from '../ui/actions';
import { fmtInt } from '../ui/format';
import { track } from '../net/telemetry';
import { ITCH_PAGE, itchPage } from '../net/portal';

const BLOCK_HEX: Record<BlockColor, string> = { clean: '#5cf2b5', caught: '#a78bfa', escaped: '#ff5470', breach: '#ffb547', empty: '#1c2333' };

function headline(r: Report): { title: string; value: string; tone: string; target: number; format: (n: number) => string } {
  if (r.result === 'endless') return { title: 'Endless shift', value: fmtInt(r.cleared), tone: 'info', target: r.cleared, format: fmtInt };
  if (r.result === 'breach') return { title: 'System lost at', value: fmtInt(r.remaining), tone: 'delete', target: r.remaining, format: fmtInt };
  return { title: 'Shift cleared', value: formatDuration(r.seconds), tone: 'approve', target: r.seconds, format: (n) => formatDuration(n) };
}

/** Counts the headline up from zero (ease-out, ~0.9 s); instant when motion is reduced. */
function CountUp({ target, format }: { target: number; format: (n: number) => string }) {
  const ref = useRef<HTMLElement>(null);
  // The formatter is recreated on every render; only a new target should restart the count.
  const fmt = useRef(format);
  fmt.current = format;
  useEffect(() => {
    const format = fmt.current;
    const el = ref.current;
    if (!el) return;
    const reduced = document.documentElement.dataset.reduceMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      el.textContent = format(target);
      return;
    }
    const start = performance.now();
    const duration = 900;
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      el.textContent = format(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <b ref={ref}>{format(target)}</b>;
}

function rankLine(r: Report): string {
  if (r.result === 'breach') return 'The queue won tonight.';
  if (r.escaped === 0 && r.accuracy >= 0.98) return 'Flawless. Leadership is suspicious.';
  if (r.escaped === 0) return 'Nothing got out. As far as you know.';
  if (r.escaped <= 3) return `${r.escaped} got out. They say thank you.`;
  return `${r.escaped} got out. They are already posting.`;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Renders the 1200×630 share card client-side (works offline / in portal builds). */
async function downloadCard(r: Report, name: string): Promise<void> {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  await document.fonts.ready;
  const g = ctx.createLinearGradient(0, 0, 1200, 630);
  g.addColorStop(0, '#0b0f17');
  g.addColorStop(1, '#151c2b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = 'rgba(232,236,245,0.04)';
  ctx.font = '800 300px "JetBrains Mono Variable", monospace';
  ctx.fillText('0', 860, 600);

  ctx.fillStyle = '#5cf2b5';
  ctx.font = '700 22px "Inter Variable", sans-serif';
  ctx.fillText('QUEUE ZERO · SHIFT REPORT', 72, 92);
  ctx.fillStyle = '#8d97af';
  ctx.font = '500 22px "JetBrains Mono Variable", monospace';
  const mode = modeName(r.mode, r.daily);
  ctx.fillText(`${mode} · ${name}`, 72, 128);

  const h = headline(r);
  ctx.fillStyle = '#e8ecf5';
  ctx.font = '700 56px "Space Grotesk Variable", sans-serif';
  ctx.fillText(h.title, 72, 230);
  ctx.fillStyle = { approve: '#5cf2b5', delete: '#ff5470', info: '#5cc8ff' }[h.tone] ?? '#5cf2b5';
  ctx.font = '800 96px "JetBrains Mono Variable", monospace';
  ctx.fillText(h.value, 72, 330);

  const stats = [
    ['MIMICS CAUGHT', `${r.caught}/${r.mimics}`],
    ['ACCURACY', `${(r.accuracy * 100).toFixed(1)}%`],
    ['PEAK RATE', `${fmtInt(r.peakRate)}/s`],
    ['ENDING', r.ending ? `${r.ending}/3` : '—'],
  ];
  stats.forEach(([k, v], i) => {
    const x = 72 + i * 270;
    ctx.fillStyle = '#545e77';
    ctx.font = '700 16px "Inter Variable", sans-serif';
    ctx.fillText(k ?? '', x, 400);
    ctx.fillStyle = '#e8ecf5';
    ctx.font = '700 36px "JetBrains Mono Variable", monospace';
    ctx.fillText(v ?? '', x, 445);
  });

  r.blocks.forEach((b, i) => {
    ctx.fillStyle = BLOCK_HEX[b];
    ctx.beginPath();
    ctx.roundRect(72 + i * 106, 490, 92, 72, 12);
    ctx.fill();
  });

  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `queue-zero-${r.mode}${r.daily ? `-${r.daily}` : ''}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ShiftReport() {
  const r = report();
  const meta = useMeta();
  const rank = useUi((u) => u.rank);
  const challenge = useUi((u) => u.challenge);
  const [board, setBoard] = useState<api.Leaderboard | null>(null);
  const name = meta?.name ?? 'night_mod';
  const streak = r?.mode === 'daily' && r.daily !== null ? liveStreak(meta?.streak, r.daily) : 0;
  // The API share page carries a rich preview card and redirects to the same challenge link.
  const url = r ? (rank?.shareId ? api.sharePageUrl(rank.shareId) : challengeUrl(api.SITE_URL, r, name)) : api.SITE_URL;
  const text = useMemo(() => (r ? shareText(r, url, streak) : ''), [r, url, streak]);
  const verdict = r && challenge ? judge(challenge, r) : null;
  const itch = useMemo(() => itchPage(), []);

  useEffect(() => {
    if (verdict?.won) {
      track('challenge_won', { mode: r?.mode ?? null });
      store.setUi({ challenge: null });
    }
  }, [verdict?.won, r?.mode]);

  useEffect(() => {
    if (!r || !meta || !api.API_BASE) return;
    let alive = true;
    const t = setTimeout(() => {
      api
        .leaderboard(api.boardFor(r.mode, r.daily), meta.playerId, 8)
        .then((b) => alive && setBoard(b))
        .catch(() => undefined);
    }, rank ? 0 : 1200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [r, meta, rank]);

  if (!r) {
    return (
      <div className="qz-report">
        <button className="qz-btn" onClick={backToTitle}>
          Back to title
        </button>
      </div>
    );
  }
  const h = headline(r);
  const mode = modeName(r.mode, r.daily).replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="qz-report">
      <div className="qz-report__layout">
        <article className="qz-report__card">
          <div className="qz-report__top">
            <span>
              <MurmurMark size={18} /> Shift report
            </span>
            <span>
              {mode} · {name}
            </span>
          </div>
          <div className={`qz-report__headline tone-${h.tone}`}>
            <h1>{h.title}</h1>
            <CountUp target={h.target} format={h.format} />
          </div>
          <div className="qz-report__grid">
            <div className="qz-tile">
              <span className="qz-caps">Mimics caught</span>
              <span className="qz-tile__value">
                {r.caught}/{r.mimics}
              </span>
              <span className="qz-tile__sub">{r.escaped} escaped</span>
            </div>
            <div className="qz-tile">
              <span className="qz-caps">Accuracy</span>
              <span className="qz-tile__value">{(r.accuracy * 100).toFixed(1)}%</span>
              <span className="qz-tile__sub">{fmtInt(r.decisions)} decisions</span>
            </div>
            <div className="qz-tile">
              <span className="qz-caps">Peak rate</span>
              <span className="qz-tile__value">{fmtInt(r.peakRate)}/s</span>
              <span className="qz-tile__sub">best streak {r.bestStreak}</span>
            </div>
            <div className="qz-tile">
              <span className="qz-caps">Ending</span>
              <span className="qz-tile__value">{r.ending ? `${r.ending}/3` : '—'}</span>
              <span className="qz-tile__sub">{r.endingName ?? (r.result === 'breach' ? 'system lost' : 'still on shift')}</span>
            </div>
          </div>
          <div className="qz-report__timeline">
            <span className="qz-caps">Shift timeline · 10,000 posts per block</span>
            <div className="qz-blocks">
              {r.blocks.map((b, i) => (
                <div key={i} className={`qz-block ${b}`} style={{ animationDelay: `${i * 70}ms` }} title={b} />
              ))}
            </div>
            <div className="qz-report__legend">🟩 clean · 🟪 mimics caught · 🟥 mimics escaped · 🟧 integrity critical</div>
          </div>
          {verdict && challenge && (
            <div className={`qz-report__versus ${verdict.won ? 'is-won' : 'is-lost'}`}>
              <b>VS {challenge.name}</b>
              <span>
                {verdict.won
                  ? `You beat ${challenge.name} by ${verdict.unit === 'posts' ? `${fmtInt(verdict.margin)} posts` : formatDuration(verdict.margin, 'short')}. Send it back.`
                  : verdict.margin > 0
                    ? `${challenge.name} still leads by ${verdict.unit === 'posts' ? `${fmtInt(verdict.margin)} posts` : formatDuration(verdict.margin, 'short')}.`
                    : `${challenge.name} is still ahead. The queue is waiting.`}
              </span>
            </div>
          )}
          {streak > 0 && (
            <div className="qz-report__streak">
              <b>🔥 {streak}-day streak</b>
              <span>Daily #{(r.daily ?? 0) + 1} unlocks at 00:00 UTC. Don&rsquo;t break it.</span>
            </div>
          )}
          <div className="qz-report__rank">
            {rank && rank.rank > 0 ? (
              <>
                <b>#{fmtInt(rank.rank)}</b>
                <span>
                  of {fmtInt(rank.total)} · top {Math.max(0.1, 100 - rank.percentile).toFixed(1)}% · {rankLine(r)}
                </span>
              </>
            ) : (
              <span>{rankLine(r)}</span>
            )}
          </div>
          <ProgressBlock />
          <SupportLink className="qz-support--report" />
          {__PORTAL__ && EXTERNAL_LINKS_ALLOWED && (
            <div className="qz-report__portal">
              {itch && (
                <a className="qz-btn qz-btn--solid qz-btn--sm" href={itch} target="_blank" rel="noopener noreferrer">
                  ★ Rate &amp; comment on itch.io
                </a>
              )}
              <span>
                Daily Shift, global leaderboards and friend challenges:{' '}
                <a href={api.SITE_URL} target="_blank" rel="noopener noreferrer">
                  play on the website
                </a>
              </span>
            </div>
          )}
          <div className="qz-report__actions">
            <button
              className="qz-btn qz-btn--solid qz-btn--sm"
              onClick={async () => {
                if (await copy(text)) toast('Result copied');
                track('share', { kind: 'copy' });
              }}
            >
              {verdict?.won ? 'Copy & send it back' : 'Copy result'}
            </button>
            <button
              className="qz-btn qz-btn--sm"
              onClick={() => {
                void downloadCard(r, name);
                track('share', { kind: 'card' });
              }}
            >
              Download card
            </button>
            <button
              className="qz-btn qz-btn--sm"
              onClick={async () => {
                track('share', { kind: 'link' });
                if (navigator.share) {
                  try {
                    await navigator.share({ title: 'QUEUE ZERO', text, url });
                    return;
                  } catch {
                    /* fall through to copy */
                  }
                }
                if (await copy(url)) toast('Link copied');
              }}
            >
              Share link
            </button>
            <button className="qz-btn qz-btn--sm tone-info" onClick={() => void startRun(r.mode === 'daily' ? 'quick' : r.mode)}>
              {r.mode === 'daily' ? 'Quick shift' : 'Play again'}
            </button>
            <button className="qz-btn qz-btn--ghost qz-btn--sm" onClick={backToTitle}>
              Title
            </button>
          </div>
          {board && board.entries.length > 0 && (
            <div className="qz-leaderboard">
              <span className="qz-caps">Leaderboard · {board.board}</span>
              <ol>
                {board.entries.map((e) => (
                  <li key={`${e.rank}-${e.player}`} className={e.player === meta?.playerId ? 'is-me' : undefined}>
                    <span>#{e.rank}</span>
                    <span>{e.name}</span>
                    <span>{r.mode === 'endless' ? fmtInt(e.score) : formatDuration(e.score, 'short')}</span>
                  </li>
                ))}
                {board.me && !board.entries.some((e) => e.player === board.me?.player) && (
                  <li className="is-me">
                    <span>#{board.me.rank}</span>
                    <span>{board.me.name}</span>
                    <span>{r.mode === 'endless' ? fmtInt(board.me.score) : formatDuration(board.me.score, 'short')}</span>
                  </li>
                )}
              </ol>
            </div>
          )}
        </article>
        <aside className="qz-clip" aria-label="Copy preview">
          <span className="qz-caps">What your friends see</span>
          <pre>{text}</pre>
        </aside>
      </div>
    </div>
  );
}

/** v2.0: what this shift earned towards Clearance, directives and the Dossier. */
function ProgressBlock() {
  const p = useUi((u) => u.progress);
  if (!p) return null;
  const up = p.levelAfter > p.levelBefore;
  return (
    <div className={`qz-report__progress${up ? ' is-up' : ''}`}>
      <div className="qz-report__xp">
        <b>+{fmtInt(p.xp)} XP</b>
        <span>{up ? `Clearance ${p.levelAfter} · ${clearance(store.meta?.xp ?? 0).title}` : `Clearance ${p.levelAfter}`}</span>
      </div>
      {p.directives.map((d) => (
        <div key={d} className="qz-report__line">✓ Directive filed · {d}</div>
      ))}
      {p.bonus && <div className="qz-report__line">★ All three directives done today · +100 XP</div>}
      {p.specimens.length > 0 && (
        <div className="qz-report__line">
          ◉ {p.specimens.length} new specimen{p.specimens.length === 1 ? '' : 's'} filed ·{' '}
          <button className="qz-linkbtn" onClick={() => store.setUi({ dossierOpen: true })}>
            open the Dossier
          </button>
        </div>
      )}
      {p.skins.map((s) => (
        <div key={s} className="qz-report__line">◆ Console skin unlocked · {s}</div>
      ))}
      {!p.doubled && p.xp > 0 && <RewardOffer xp={p.xp} />}
    </div>
  );
}

/** Opt-in rewarded ad: only rendered when the ad network actually has an ad ready. */
function RewardOffer({ xp }: { xp: number }) {
  const [show, setShow] = useState<(() => Promise<boolean>) | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!adsEnabled()) return;
    let alive = true;
    void requestRewarded('double-xp').then((fn) => {
      if (alive && fn) setShow(() => fn);
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!show) return null;
  return (
    <button
      className="qz-btn qz-btn--sm qz-report__reward"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const ok = await show();
        setBusy(false);
        setShow(null);
        if (ok) doubleShiftXp();
      }}
    >
      ▶ Watch a short ad · double this shift&rsquo;s XP (+{fmtInt(xp)})
    </button>
  );
}

/** Donations go through itch.io by default, so every build pays out to one place. */
export function SupportLink({ className = '' }: { className?: string }) {
  if (!EXTERNAL_LINKS_ALLOWED) return null;
  const url = import.meta.env.VITE_SUPPORT_URL ?? `${itchPage() ?? ITCH_PAGE}/purchase`;
  return (
    <a className={`qz-support ${className}`} href={url} target="_blank" rel="noopener noreferrer" onClick={() => track('support_click', {})}>
      ♥ Support the developer
    </a>
  );
}
