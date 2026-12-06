import { BREACH_TEXT } from '../game/story';
import { abandonRun, clockOut, restoreBackup } from '../session';
import { shallowEqual, useGame } from '../store/store';
import { formatDuration } from '../game/report';

export function Breach() {
  const v = useGame((s) => ({ mode: s.mode, cleared: Math.floor(s.cleared), remaining: Math.ceil(s.remaining), hasCheckpoint: s.checkpoint !== null, restores: s.stats.restores, t: s.t }), shallowEqual);
  const endless = v.mode === 'endless';
  return (
    <div className="qz-breach" role="alert">
      <div>
        <h1>{BREACH_TEXT.title}</h1>
        {BREACH_TEXT.lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
        <p className="qz-mono" style={{ marginTop: '1.2rem' }}>
          {endless ? `${v.cleared.toLocaleString('en-US')} cleared` : `${v.remaining.toLocaleString('en-US')} posts left`} · {formatDuration(v.t)} on shift
          {v.restores > 0 ? ` · ${v.restores} restore${v.restores === 1 ? '' : 's'}` : ''}
        </p>
        <div className="qz-breach__actions">
          {!endless && v.hasCheckpoint && (
            <button className="qz-btn qz-btn--solid" onClick={restoreBackup} autoFocus>
              Restore backup
            </button>
          )}
          <button className="qz-btn" onClick={clockOut}>
            {endless ? 'Submit shift report' : 'Clock out'}
          </button>
          <button className="qz-btn qz-btn--ghost" onClick={abandonRun}>
            Back to title
          </button>
        </div>
        {!endless && v.hasCheckpoint && <p style={{ marginTop: '1rem', fontSize: '0.8125rem' }}>Restoring rolls the queue back to the start of this phase. The clock does not roll back.</p>}
      </div>
    </div>
  );
}
