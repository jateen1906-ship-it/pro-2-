import { useEffect, useState } from 'react';
import { ENDINGS } from '../game/story';
import { showReport } from '../session';
import { useGame } from '../store/store';

export function Ending() {
  const id = useGame((s) => s.ending) ?? 1;
  const e = ENDINGS[id];
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 1200 + e.lines.length * 900);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') showReport();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [e.lines.length]);

  return (
    <div className={`qz-ending${id === 2 ? ' is-dark' : ''}`}>
      <div>
        <div className="qz-caps" style={{ marginBottom: '1rem' }}>
          Ending {id}/3 · {e.name}
        </div>
        <h1 className="qz-ending__title">{e.title}</h1>
        {e.lines.map((l, i) => (
          <p key={l} className="qz-ending__line" style={{ animationDelay: `${0.6 + i * 0.9}s` }}>
            {l}
          </p>
        ))}
        <button className="qz-btn qz-btn--solid" style={{ marginTop: '2rem', opacity: ready ? 1 : 0, transition: 'opacity 0.6s' }} onClick={showReport}>
          View shift report
        </button>
      </div>
    </div>
  );
}
