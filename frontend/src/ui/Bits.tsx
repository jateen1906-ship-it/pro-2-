/** Small presentational building blocks. */
import { memo, useEffect, useRef, useState } from 'react';
import { onFrame } from '../store/loop';
import { futureStamp, pointer, resolveTokens } from './format';

export function MurmurMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="qz-mark" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 17c3-6 6-9 9-9s6 3 9 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7 17c1.6-3 3.2-4.5 5-4.5S15.4 14 17 17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
      <circle cx="12" cy="18.5" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="qz-kbd">{children}</kbd>;
}

/** Avatar whose pupils track the cursor — updated from the frame loop, no React renders. */
export const EyesAvatar = memo(function EyesAvatar() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    return onFrame(() => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const a = Math.atan2(pointer.y - cy, pointer.x - cx);
      const dist = Math.min(3.5, Math.hypot(pointer.x - cx, pointer.y - cy) / 40);
      const t = `translate(${(Math.cos(a) * dist).toFixed(2)}px, ${(Math.sin(a) * dist).toFixed(2)}px)`;
      for (const pupil of el.querySelectorAll<HTMLElement>('i')) pupil.style.transform = t;
    });
  }, []);
  return (
    <div className="qz-avatar qz-avatar--eyes" data-tell="eyes" ref={ref}>
      <div className="qz-avatar__eyes">
        <span className="qz-eye"><i /></span>
        <span className="qz-eye"><i /></span>
      </div>
    </div>
  );
});

export function Avatar({ initials, hue, eyes }: { initials: string; hue: number; eyes: boolean }) {
  if (eyes) return <EyesAvatar />;
  return (
    <div className="qz-avatar" style={{ '--hue': hue } as React.CSSProperties} aria-hidden="true">
      {initials}
    </div>
  );
}

/** Text that silently rewrites itself while the player reads it (the shifting-text tell). */
export function MorphText({ from, to, streak, delay = 1.6 }: { from: string; to: string; streak: number; delay?: number }) {
  const [text, setText] = useState(() => resolveTokens(from, streak));
  useEffect(() => {
    const target = resolveTokens(to, streak);
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const start = setTimeout(function step() {
      i++;
      const base = resolveTokens(from, streak);
      const cut = Math.round((i / 18) * Math.max(base.length, target.length));
      setText(target.slice(0, cut) + base.slice(cut));
      if (i < 18) timer = setTimeout(step, 55);
    }, delay * 1000);
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
    };
  }, [from, to, streak, delay]);
  return <span data-tell="shifting-text">{text}</span>;
}

/** Text with live tokens (local time, cursor position…) refreshed four times a second. */
export function LiveText({ text, streak, tell }: { text: string; streak: number; tell?: string }) {
  const [, force] = useState(0);
  const dynamic = text.includes('{');
  useEffect(() => {
    if (!dynamic) return;
    const id = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [dynamic]);
  const out = resolveTokens(text, streak);
  return tell ? <span data-tell={tell}>{out}</span> : <>{out}</>;
}

/** A timestamp a few seconds in the player's own future. */
export function FutureTime({ offset }: { offset: number }) {
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <span data-tell="future-time">{futureStamp(offset)}</span>;
}

export function Icon({ name, size = 18 }: { name: 'gear' | 'pause' | 'sound' | 'mute' | 'close' | 'shield' | 'bell' | 'cursor'; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'gear':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...p}>
          <path d="M8 5v14M16 5v14" />
        </svg>
      );
    case 'sound':
      return (
        <svg {...p}>
          <path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
        </svg>
      );
    case 'mute':
      return (
        <svg {...p}>
          <path d="M11 5 6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6" />
        </svg>
      );
    case 'close':
      return (
        <svg {...p}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...p}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...p}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
      );
    case 'cursor':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 2l16 10-7 1.5L9.5 21z" fill="#0b0d12" stroke="#a78bfa" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
  }
}
