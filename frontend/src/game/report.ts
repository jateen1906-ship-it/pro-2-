import { ENDINGS } from './story';
import type { Block, EndingId, GameState, Mode } from './types';

export type BlockColor = 'clean' | 'caught' | 'escaped' | 'breach' | 'empty';

export interface ShiftReport {
  mode: Mode;
  daily: number | null;
  result: 'cleared' | 'breach' | 'endless';
  seconds: number;
  clockEnd: number;
  caught: number;
  escaped: number;
  mimics: number;
  accuracy: number;
  mistakes: number;
  decisions: number;
  peakRate: number;
  peakClock: number;
  ending: EndingId | null;
  endingName: string | null;
  cleared: number;
  remaining: number;
  blocks: BlockColor[];
  restores: number;
  bestStreak: number;
  overtime: boolean;
  splits: number[];
  keys: number;
  marks: number;
}

export function blockColor(b: Block | undefined, reached: boolean): BlockColor {
  if (!b || !reached) return 'empty';
  if (b.escaped > 0 && b.escaped > b.caught * 0.5) return 'escaped';
  if (b.minIntegrity < 35 || b.firewallDown) return 'breach';
  if (b.caught > 0) return 'caught';
  return 'clean';
}

export function buildReport(s: GameState): ShiftReport {
  const endless = s.mode === 'endless';
  const result: ShiftReport['result'] = endless ? 'endless' : s.ending !== null || s.phase === 'final' ? 'cleared' : 'breach';
  const blocksAll = s.stats.blocks;
  let blocks: BlockColor[];
  if (endless) {
    const reachedCount = Math.min(blocksAll.length, Math.floor(s.cleared / 10_000) + 1);
    const start = Math.max(0, reachedCount - 10);
    blocks = blocksAll.slice(start, reachedCount).map((b) => blockColor(b, true));
    while (blocks.length < 10) blocks.push('empty');
  } else {
    blocks = Array.from({ length: 10 }, (_, i) => blockColor(blocksAll[i], s.cleared > i * 10_000));
  }
  const decisions = s.decisions;
  return {
    mode: s.mode,
    daily: s.run.daily,
    result,
    seconds: s.stats.endT ?? s.t,
    clockEnd: s.stats.endClock ?? s.clock,
    caught: s.caught,
    escaped: s.escaped,
    mimics: s.caught + s.escaped,
    accuracy: decisions > 0 ? s.correct / decisions : 1,
    mistakes: s.mistakes,
    decisions,
    peakRate: s.stats.peakRate,
    peakClock: s.stats.peakClock,
    ending: s.ending,
    endingName: s.ending ? ENDINGS[s.ending].name : null,
    cleared: Math.floor(s.cleared),
    remaining: Math.ceil(s.remaining),
    blocks,
    restores: s.stats.restores,
    bestStreak: s.bestStreak,
    overtime: s.overtime,
    splits: s.stats.splits,
    keys: s.story.keys,
    marks: s.story.marks,
  };
}

export function formatDuration(seconds: number, style: 'long' | 'short' = 'long'): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (style === 'short') {
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
    return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
  }
  return h > 0 ? `${h}h ${m}m ${String(sec).padStart(2, '0')}s` : `${m}m ${String(sec).padStart(2, '0')}s`;
}

const EMOJI: Record<BlockColor, string> = { clean: '🟩', caught: '🟪', escaped: '🟥', breach: '🟧', empty: '⬛' };

export function blockEmoji(blocks: BlockColor[]): string {
  return blocks.map((b) => EMOJI[b]).join('');
}

export function modeName(mode: Mode, daily: number | null): string {
  if (mode === 'daily' && daily !== null) return `daily shift #${daily}`;
  return { story: 'night shift', daily: 'daily shift', speedrun: 'speedrun', endless: 'endless', quick: 'quick shift' }[mode];
}

/** Spoiler-free, Wordle-style result for comments and Discord. */
export function shareText(r: ShiftReport, url: string, streak = 0): string {
  const title = `QUEUE ZERO · ${modeName(r.mode, r.daily)}${r.mode === 'daily' && streak > 1 ? ` · 🔥${streak}` : ''}`;
  const pct = `${(r.accuracy * 100).toFixed(1)}%`;
  let line: string;
  if (r.result === 'endless') line = `${r.cleared.toLocaleString('en-US')} cleared · ${formatDuration(r.seconds, 'short')} · ${r.caught}/${r.mimics} mimics`;
  else if (r.result === 'breach') line = `BREACH at ${r.remaining.toLocaleString('en-US')} · ${r.caught}/${r.mimics} mimics · ${pct}`;
  else line = `${formatDuration(r.seconds, 'short')} · ${r.caught}/${r.mimics} mimics · ${pct}`;
  const tail = r.ending ? `ending ${r.ending}/3` : r.result === 'breach' ? 'system lost' : 'still on shift';
  const challenge = r.result === 'breach' ? ' ·' : r.result === 'endless' ? '\nbeat my count →' : '\nbeat my time →';
  return `${title}\n${line}\n${blockEmoji(r.blocks)}\n${tail}${challenge} ${url}`;
}
