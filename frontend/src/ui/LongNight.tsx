/**
 * v2.0 "The Long Night": the title-screen progression panel (Clearance, Daily Directives, Dossier
 * entry point), the welcome-back memo and the Mimic Dossier overlay.
 */
import { useEffect, useMemo, useState } from 'react';
import { FAMILY_NAMES, SPECIMENS, type SpecimenFamily } from '../game/content';
import { clearance, currentDay, directivesFor, msToReset, SKINS } from '../game/progress';
import type { Meta } from '../game/save';
import type { Tell } from '../game/types';
import * as api from '../net/api';
import { dismissWelcome, setSkin } from '../session';
import { store, useMeta, useUi } from '../store/store';
import { LiveText } from './Bits';
import { canShareCards, shareSpecimen } from './shareCard';

function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function countdown(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

export function LongNightPanel() {
  const meta = useMeta();
  const now = useNow(30_000);
  if (!meta) return null;
  const today = api.dailyNumber();
  const defs = directivesFor(today);
  const day = currentDay(meta.directives, today);
  const c = clearance(meta.xp);
  const doneCount = day.done.filter(Boolean).length;
  return (
    <section className="qz-ln" aria-label="Clearance and daily directives">
      <div className="qz-ln__row">
        <div className="qz-ln__clear">
          <span className="qz-caps">Clearance {c.level}</span>
          <b>{c.title}</b>
          <span className="qz-ln__bar" role="progressbar" aria-valuemin={0} aria-valuemax={c.span} aria-valuenow={c.into} aria-label="XP to next clearance level">
            <i style={{ width: `${Math.round((c.into / c.span) * 100)}%` }} />
          </span>
        </div>
        <button className="qz-btn qz-btn--sm qz-ln__dossier" onClick={() => store.setUi({ dossierOpen: true })}>
          Dossier <b>{meta.dossier.length}/{SPECIMENS.length}</b>
        </button>
      </div>
      <div className="qz-ln__head">
        <span className="qz-caps">Directives · Day {today}</span>
        <span className="qz-ln__reset">{doneCount === 3 ? 'all filed · ' : ''}new orders in {countdown(msToReset(now))}</span>
      </div>
      <ul className="qz-ln__list">
        {defs.map((d, i) => {
          const p = day.progress[i] ?? 0;
          const done = day.done[i] === true;
          return (
            <li key={d.id} className={done ? 'is-done' : ''}>
              <span className="qz-ln__check" aria-hidden="true">{done ? '✓' : ''}</span>
              <span className="qz-ln__text">{d.text}</span>
              <span className="qz-ln__num">{d.target > 1 ? `${Math.min(p, d.target)}/${d.target}` : done ? 'done' : '—'}</span>
              <span className="qz-ln__xp">+{d.xp}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Shown on the title screen when a player returns after a day or more. */
export function WelcomeBack() {
  const days = useUi((u) => u.welcome);
  const meta = useMeta();
  if (days === null || !meta) return null;
  const line =
    days === 1
      ? 'You missed one night. The queue did not.'
      : days < 7
        ? `You were gone ${days} days. The queue grew while you slept.`
        : 'You were gone a long time. Some of them started using your name.';
  return (
    <div className="qz-welcome" role="status">
      <span className="qz-caps">Supervisor · memo</span>
      <p>
        <b>Welcome back, {meta.name}.</b> {line} Three new directives are waiting, and the Regulars have been asking about you.
      </p>
      <button className="qz-icon-btn" aria-label="Dismiss memo" onClick={dismissWelcome}>
        ×
      </button>
    </div>
  );
}

const TELL_GUIDE: ReadonlyArray<[Tell, string, string]> = [
  ['eyes', 'Eyes', 'The avatar is looking back.'],
  ['future-time', 'From the future', 'Timestamped ahead of your real clock.'],
  ['joined-future', 'Joined tomorrow', 'The account is younger than it should be.'],
  ['impossible-stats', 'Impossible numbers', '−3 likes, ∞ comments, NaN reposts.'],
  ['wrong-name', 'Wrong name', 'Display name and handle belong to different people.'],
  ['repetition', 'Loops', 'It repeats itself. It repeats itself.'],
  ['shifting-text', 'Shifts', 'The text rewrites itself while you read.'],
  ['knows-you', 'Knows you', 'Your time, your window, your cursor.'],
  ['mirror', 'Mirror', 'It talks about your last verdict.'],
];

const FAMILY_ORDER: SpecimenFamily[] = ['story', 'regular', 'knows', 'morph', 'mirror', 'repeat', 'overt', 'camo'];

export function Dossier() {
  const open = useUi((u) => u.dossierOpen);
  const meta = useMeta();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') store.setUi({ dossierOpen: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open || !meta) return null;
  return <DossierBody meta={meta} />;
}

function DossierBody({ meta }: { meta: Meta }) {
  const filed = useMemo(() => new Set(meta.dossier), [meta.dossier]);
  const c = clearance(meta.xp);
  const close = () => store.setUi({ dossierOpen: false });
  return (
    <div className="qz-dossier" role="dialog" aria-modal="true" aria-label="Mimic Dossier" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="qz-dossier__panel">
        <header className="qz-dossier__head">
          <div>
            <span className="qz-caps">SIEVE · Classified</span>
            <h2>Mimic Dossier</h2>
            <p>
              {filed.size}/{SPECIMENS.length} specimens filed · {meta.tells.length}/{TELL_GUIDE.length} tells identified · {meta.lifetimeCaught.toLocaleString('en-US')} quarantined all-time
            </p>
          </div>
          <button className="qz-icon-btn" aria-label="Close dossier" onClick={close}>
            ×
          </button>
        </header>

        <div className="qz-dossier__scroll">
          <h3 className="qz-caps">Field guide</h3>
          <div className="qz-dossier__tells">
            {TELL_GUIDE.map(([id, name, desc]) => {
              const known = meta.tells.includes(id);
              return (
                <div key={id} className={`qz-tellcard${known ? ' is-known' : ''}`}>
                  <b>{known ? name : '▒▒▒▒▒'}</b>
                  <span>{known ? desc : 'Catch a mimic carrying this tell.'}</span>
                </div>
              );
            })}
          </div>

          {FAMILY_ORDER.map((fam) => {
            const list = SPECIMENS.filter((s) => s.family === fam);
            const got = list.filter((s) => filed.has(s.id)).length;
            return (
              <section key={fam} className="qz-dossier__family">
                <h3 className="qz-caps">
                  {FAMILY_NAMES[fam]} <span>{got}/{list.length}</span>
                </h3>
                <div className="qz-dossier__grid">
                  {list.map((s, i) =>
                    filed.has(s.id) ? (
                      <article key={s.id} className={`qz-spec fam-${fam}`}>
                        <span className="qz-spec__no">#{String(i + 1).padStart(2, '0')}</span>
                        <p>
                          <LiveText text={s.text} streak={0} />
                        </p>
                        {s.after && (
                          <p className="qz-spec__after">
                            → <LiveText text={s.after} streak={0} />
                          </p>
                        )}
                        {canShareCards() && (
                          <button
                            className="qz-spec__share"
                            aria-label="Share this specimen"
                            onClick={async () => {
                              const res = await shareSpecimen(s.after ?? s.text, FAMILY_NAMES[fam], meta.name);
                              if (res === 'downloaded') store.setUi({ toast: 'Card saved · caption copied, paste it with the image' });
                            }}
                          >
                            Share ↗
                          </button>
                        )}
                      </article>
                    ) : (
                      <article key={s.id} className="qz-spec is-locked" aria-label="Unfiled specimen">
                        <span className="qz-spec__no">#{String(i + 1).padStart(2, '0')}</span>
                        <p>
                          <i />
                          <i />
                          <i />
                        </p>
                      </article>
                    ),
                  )}
                </div>
              </section>
            );
          })}

          <h3 className="qz-caps">Console skins · Clearance {c.level}</h3>
          <div className="qz-dossier__skins">
            {SKINS.map((s) => {
              const unlocked = c.level >= s.level;
              const on = meta.skin === s.id;
              return (
                <button key={s.id} className={`qz-skin${on ? ' is-on' : ''}`} disabled={!unlocked} onClick={() => setSkin(s.id)} aria-pressed={on}>
                  <i style={{ background: s.color }} />
                  <b>{s.name}</b>
                  <span>{unlocked ? (on ? 'in use' : 'use') : `clearance ${s.level}`}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
