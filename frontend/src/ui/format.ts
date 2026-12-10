/** Display formatting + live-token resolution shared by every component. */
import { formatClock } from '../game/content';

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const fmtInt = (n: number): string => intFmt.format(Math.max(0, Math.round(n)));

export function money(n: number): string {
  if (n < 10) return `$${n.toFixed(2)}`;
  if (n < 1000) return `$${n.toFixed(n < 100 ? 1 : 0)}`;
  if (n < 1_000_000) return `$${(n / 1000).toFixed(n < 10_000 ? 2 : 1)}k`;
  return `$${(n / 1_000_000).toFixed(2)}M`;
}

export function price(n: number): string {
  if (!Number.isFinite(n)) return '—';
  return money(n);
}

export function rate(n: number): string {
  if (n < 10) return n.toFixed(1);
  return fmtInt(n);
}

/** Counter value padded so the big number never reflows (e.g. "084,215"). */
export function padded(n: number): string {
  const v = Math.max(0, Math.ceil(n));
  return v.toLocaleString('en-US');
}

export function logTime(clock: number): string {
  const total = ((Math.floor(clock) % 86400) + 86400) % 86400;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export { formatClock };

// ── Global pointer tracking (eyes follow the cursor, "{cursorX}" tokens) ───────────────────────
export const pointer = { x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0, y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0 };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    },
    { passive: true },
  );
}

const sessionStart = Date.now();
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function device(): string {
  if (typeof navigator === 'undefined') return 'computer';
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'phone';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return 'computer';
}

function realTime(offsetSec = 0, withSeconds = false): string {
  const d = new Date(Date.now() + offsetSec * 1000);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}) });
}

/** What the Regulars remember about the player between shifts (set by the session). */
export interface PlayerMemory {
  playerName: string;
  shiftNo: string;
  daysAway: string;
  lifetimeCaught: string;
  lastOut: string;
  endingsLeft: string;
  dossierCount: string;
}

let memory: PlayerMemory = { playerName: 'night_mod', shiftNo: '1st', daysAway: 'a long time', lifetimeCaught: '0', lastOut: 'midnight', endingsLeft: 'three', dossierCount: 'none' };

export function setPlayerMemory(patch: Partial<PlayerMemory>): void {
  memory = { ...memory, ...patch };
}

/** Resolve the mimics' "knows you" tokens against the real player. */
export function resolveTokens(text: string, streak: number): string {
  if (!text.includes('{')) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    switch (key) {
      case 'localTime': return realTime();
      case 'realTimePlus3': return realTime(3, true);
      case 'elapsed': {
        const m = Math.max(1, Math.round((Date.now() - sessionStart) / 60000));
        return `${m} minute${m === 1 ? '' : 's'}`;
      }
      case 'windowW': return String(window.innerWidth);
      case 'windowH': return String(window.innerHeight);
      case 'cursorX': return String(Math.round(pointer.x));
      case 'cursorY': return String(Math.round(pointer.y));
      case 'weekday': return WEEKDAYS[new Date().getDay()] ?? 'today';
      case 'device': return device();
      case 'streak': return String(streak);
      case 'playerName':
      case 'shiftNo':
      case 'daysAway':
      case 'lifetimeCaught':
      case 'lastOut':
      case 'endingsLeft':
      case 'dossierCount':
        return memory[key];
      default: return match;
    }
  });
}

/** Future-timestamp tell: the real clock, a few seconds ahead. */
export function futureStamp(offset: number): string {
  return realTime(offset, true);
}
