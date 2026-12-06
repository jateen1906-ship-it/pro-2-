/** QUEUE: 0 — the three endings. */
import { useEffect, useState } from 'react';
import { ENDINGS } from '../game/story';
import type { EndingId } from '../game/types';
import { chooseEnding } from '../session';
import { shallowEqual, useGame } from '../store/store';
import { Kbd } from '../ui/Bits';

const TONE: Record<EndingId, string> = { 1: 'approve', 2: 'delete', 3: 'quarantine' };

export function FinalChoice() {
  const v = useGame((s) => ({ keys: s.story.keys, marks: s.story.marks }), shallowEqual);
  const available: Record<EndingId, boolean> = { 1: true, 2: v.keys >= 3, 3: v.marks >= 3 };
  const [sel, setSel] = useState<EndingId>(1);
  const [typing, setTyping] = useState('');

  useEffect(() => {
    const msg = 'user_4471 is typing';
    let i = 0;
    const id = setInterval(() => {
      i = (i + 1) % (msg.length + 8);
      setTyping(msg.slice(0, Math.min(i, msg.length)) + (i > msg.length ? '.'.repeat((i - msg.length) % 4) : ''));
    }, 140);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const ids = ([1, 2, 3] as EndingId[]).filter((id) => available[id]);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSel((cur) => {
          const i = ids.indexOf(cur);
          return ids[(i + (e.key === 'ArrowDown' ? 1 : ids.length - 1)) % ids.length] ?? 1;
        });
      } else if (e.key === 'Enter') {
        chooseEnding(sel);
      } else if (/^[1-3]$/.test(e.key)) {
        const id = Number(e.key) as EndingId;
        if (available[id]) chooseEnding(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sub: Record<EndingId, string> = {
    1: ENDINGS[1].summary,
    2: available[2] ? ENDINGS[2].summary : `Requires 3 root keys · you hold ${v.keys}`,
    3: available[3] ? ENDINGS[3].summary : `Requires 3 gate marks · you hold ${v.marks}`,
  };

  return (
    <div className="qz-final">
      <div className="qz-final__inner">
        <div className="qz-caps qz-final__kicker">06:00 AM · shift complete</div>
        <div className="qz-final__queue">QUEUE: 0</div>
        <div className="qz-final__sub">Something is still typing.</div>
        <div className="qz-choices" role="listbox" aria-label="Choose an ending">
          {([1, 2, 3] as EndingId[]).map((id) => (
            <button
              key={id}
              role="option"
              className={`qz-choice tone-${TONE[id]}`}
              aria-selected={sel === id}
              disabled={!available[id]}
              onMouseEnter={() => available[id] && setSel(id)}
              onClick={() => chooseEnding(id)}
            >
              <Kbd>{id}</Kbd>
              <span>
                <b>{ENDINGS[id].choice}</b>
                <small>{sub[id]}</small>
              </span>
              <span className="state">{available[id] ? (id === 1 ? 'DEFAULT' : 'UNLOCKED') : 'LOCKED'}</span>
            </button>
          ))}
        </div>
        <div className="qz-final__keys">
          root keys {v.keys}/3 · gate marks {v.marks}/3
        </div>
      </div>
      <div className="qz-typing" aria-hidden="true">
        {typing}
      </div>
    </div>
  );
}
