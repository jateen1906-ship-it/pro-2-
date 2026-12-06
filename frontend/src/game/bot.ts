/**
 * Scripted moderators used by the economy simulation tests (and handy for balancing by hand:
 * `npm run sim`). They play through the real engine with human-like reaction times and error rates.
 */
import { Game } from './engine';
import { Rng } from './rng';
import { UPGRADES, upgradeCap, upgradeCost, AUTOBLOCK_RATE, INTERN_RATE, LANES, MACRO_EXTRA, WARDEN_MULT } from './upgrades';
import type { EndingId, Mode, UpgradeId, Verdict } from './types';

export interface BotProfile {
  name: string;
  /** Seconds per manual decision in Act I and later acts. */
  think: [number, number];
  /** Probability of getting a clean/spam post right. */
  accuracy: number;
  /** Probability of recognising a mimic in Priority Review (before difficulty). */
  mimicEye: number;
  /** Probability of reacting to a stream SIGNAL in time, and the reaction delay range. */
  signalCatch: number;
  reaction: [number, number];
  /** Buys detection/defence upgrades (false = throughput only). */
  careful: boolean;
  /** Seconds between purge clicks in the boss fight. */
  purgeEvery: number;
  ending: 'best' | EndingId;
  story: Verdict;
}

export const PROFILES: Record<'competent' | 'casual' | 'greedy' | 'expert', BotProfile> = {
  competent: { name: 'competent', think: [0.85, 1.2], accuracy: 0.95, mimicEye: 0.9, signalCatch: 0.9, reaction: [1.2, 3.2], careful: true, purgeEvery: 0.7, ending: 'best', story: 'quarantine' },
  casual: { name: 'casual', think: [1.3, 1.8], accuracy: 0.9, mimicEye: 0.78, signalCatch: 0.75, reaction: [1.8, 4.5], careful: true, purgeEvery: 1.1, ending: 1, story: 'approve' },
  greedy: { name: 'greedy', think: [0.85, 1.2], accuracy: 0.95, mimicEye: 0.9, signalCatch: 0.9, reaction: [1.2, 3.2], careful: false, purgeEvery: 0.7, ending: 'best', story: 'approve' },
  expert: { name: 'expert', think: [0.55, 0.8], accuracy: 0.98, mimicEye: 0.96, signalCatch: 0.97, reaction: [0.8, 2], careful: true, purgeEvery: 0.45, ending: 'best', story: 'quarantine' },
};

export interface SimResult {
  profile: string;
  finished: boolean;
  phase: string;
  minutes: number;
  clockEnd: number;
  caught: number;
  escaped: number;
  accuracy: number;
  integrityMin: number;
  restores: number;
  ending: EndingId | null;
  actMinutes: number[];
  peakRate: number;
  purchases: Partial<Record<UpgradeId, number>>;
}

const THROUGHPUT: UpgradeId[] = ['macros', 'autoblock', 'interns', 'lanes', 'warden', 'shredder'];

/** Rough posts/s gained per dollar for a throughput purchase — the bot's greedy heuristic. */
function valueOf(game: Game, id: UpgradeId, think: number): number {
  const s = game.s;
  const u = s.upgrades;
  const cost = Math.max(0.01, upgradeCost(id, s));
  const lanes = LANES[u.lanes] ?? 4;
  const mult = WARDEN_MULT[u.warden] ?? 10;
  const base = (AUTOBLOCK_RATE[u.autoblock] ?? 30) + u.interns * INTERN_RATE;
  let gain = 0;
  switch (id) {
    case 'macros': gain = ((MACRO_EXTRA[u.macros + 1] ?? 0) - (MACRO_EXTRA[u.macros] ?? 0)) / think; break;
    case 'autoblock': gain = ((AUTOBLOCK_RATE[u.autoblock + 1] ?? 0) - (AUTOBLOCK_RATE[u.autoblock] ?? 0)) * lanes * mult; break;
    case 'interns': gain = INTERN_RATE * lanes * mult; break;
    case 'lanes': gain = base * mult * ((LANES[u.lanes + 1] ?? lanes) - lanes); break;
    case 'warden': gain = base * lanes * ((WARDEN_MULT[u.warden + 1] ?? mult) - mult); break;
    case 'shredder': gain = 4; break;
  }
  return gain / cost;
}

export function runBot(profile: BotProfile, opts: { seed: number; mode?: Mode; dt?: number; maxMinutes?: number } ): SimResult {
  const game = Game.create({ mode: opts.mode ?? 'story', seed: opts.seed, intro: true });
  const rng = new Rng(opts.seed ^ 0x5eed);
  const dt = opts.dt ?? 1 / 30;
  const maxT = (opts.maxMinutes ?? 90) * 60;
  const purchases: Partial<Record<UpgradeId, number>> = {};
  const actStart: number[] = [0];
  let nextDecision = 0;
  let nextShop = 0;
  let nextPurge = 0;
  let memoAt = -1;
  let integrityMin = 100;
  const reactions = new Map<number, number>();
  let lastAct = 1;

  const buy = (id: UpgradeId): boolean => {
    if (game.buy(id)) {
      purchases[id] = (purchases[id] ?? 0) + 1;
      return true;
    }
    return false;
  };

  const affordable = (id: UpgradeId) => {
    const s = game.s;
    const def = UPGRADES[id];
    return def.unlocked(s) && s.upgrades[id] < upgradeCap(id, s) && s.funds >= upgradeCost(id, s);
  };

  while (game.s.phase === 'playing' && game.s.t < maxT) {
    const s = game.s;
    const t = s.t;

    if (s.memo) {
      if (memoAt < 0) memoAt = t;
      // Memos pause the sim clock, so use a wall-clock-free counter.
      memoAt += dt;
      if (memoAt - t > 3) {
        game.dismissMemo();
        memoAt = -1;
      }
      continue;
    }

    if (s.act !== lastAct) {
      actStart.push(t);
      lastAct = s.act;
    }
    const think = s.act === 1 ? profile.think[0] : profile.think[1];

    // Priority Review
    if (s.focus && t >= nextDecision) {
      const post = s.focus;
      let verdict: Verdict;
      if (post.story) verdict = profile.story;
      else if (post.kind === 'mimic') {
        const lens = s.upgrades.lens ? 0.08 : 0;
        const difficultyPenalty = 0.18 * Math.min(1, (95_000 - s.remaining) / 85_000);
        verdict = rng.chance(profile.mimicEye - difficultyPenalty + lens) ? 'quarantine' : rng.chance(0.5) ? 'approve' : 'delete';
      } else {
        const right: Verdict = post.kind === 'clean' ? 'approve' : 'delete';
        const wrong: Verdict = post.kind === 'clean' ? 'delete' : 'approve';
        verdict = rng.chance(profile.accuracy) ? right : wrong;
      }
      game.decide(verdict);
      nextDecision = t + think * rng.range(0.8, 1.25) + (post.kind === 'mimic' ? 0.6 : 0);
    }

    // Stream signals
    for (const sig of s.signals) {
      if (!reactions.has(sig.id)) reactions.set(sig.id, rng.chance(profile.signalCatch) ? t + rng.range(profile.reaction[0], profile.reaction[1]) : Infinity);
      if (t >= (reactions.get(sig.id) ?? Infinity)) {
        game.quarantineSignal(sig.id);
        break;
      }
    }

    // Abilities
    if (s.upgrades.shredder > 0 && s.shred.cooldown <= 0 && !(s.boss?.down ?? false)) game.activateShredder();
    if (s.freeze.charges > 0 && (s.signals.length >= 3 || (s.boss && s.boss.nodes.filter((n) => n === 2).length >= 6))) game.activateFreeze();

    // Boss
    if (s.boss && t >= nextPurge) {
      const b = s.boss;
      let target = b.nodes.findIndex((n) => n === 1);
      if (target < 0) target = b.nodes.findIndex((n) => n === 2);
      if (target >= 0) game.purgeNode(target);
      nextPurge = t + profile.purgeEvery * rng.range(0.8, 1.3);
    }

    // Shopping
    if (t >= nextShop) {
      nextShop = t + 0.5;
      const d = game.d;
      if (profile.careful) {
        if (s.boss && s.boss.firewall < 35 && affordable('firewallPatch')) buy('firewallPatch');
        if (s.integrity < 55 && affordable('restore')) buy('restore');
        if (s.act >= 2) {
          if (d.detection < 0.72 && affordable('scanner')) buy('scanner');
          if (s.upgrades.traps < (s.act >= 3 ? 5 : 3) && affordable('traps')) buy('traps');
          if (s.upgrades.selfrepair < 2 && affordable('selfrepair')) buy('selfrepair');
          if (s.upgrades.freeze < 2 && affordable('freeze')) buy('freeze');
          if (affordable('lens')) buy('lens');
        }
        if (s.act >= 3) {
          if (affordable('purgeDaemon')) buy('purgeDaemon');
          if (affordable('hardening')) buy('hardening');
        }
      } else if (s.integrity < 30 && affordable('restore')) buy('restore');
      if (!profile.careful) {
        if (affordable('warden5')) buy('warden5');
        if (affordable('integrityPlus')) buy('integrityPlus');
      }
      // Throughput: buy the best posts/s-per-dollar option we can afford, keeping a reserve once defences matter.
      const reserve = profile.careful && s.act >= 2 ? 0.25 : 0;
      const options = THROUGHPUT.filter((id) => {
        if (!affordable(id)) return false;
        if (id === 'warden' && s.upgrades.warden === 3 && profile.careful) return false; // careful bots refuse WARDEN-4
        if (profile.careful && s.act >= 2 && d.autoRate > d.scanCapacity * 1.15 && id !== 'macros' && id !== 'shredder') return false;
        return s.funds - upgradeCost(id, s) >= s.funds * reserve;
      });
      options.sort((a, b) => valueOf(game, b, think) - valueOf(game, a, think));
      const best = options[0];
      if (best) buy(best);
    }

    game.tick(dt);
    integrityMin = Math.min(integrityMin, s.integrity);

    if ((game.s.phase as string) === 'breach') {
      if (!game.restoreCheckpoint()) break;
    }
  }

  const s = game.s;
  let ending: EndingId | null = null;
  if (s.phase === 'final') {
    const available = game.availableEndings();
    ending = profile.ending === 'best' ? (available[2] ? 2 : available[3] ? 3 : 1) : available[profile.ending] ? profile.ending : 1;
    game.chooseEnding(ending);
  }
  const splits = [...s.stats.splits];
  const endT = s.stats.endT ?? s.t;
  const bounds = [0, ...splits.slice(0, 3), endT];
  const actMinutes = bounds.slice(1).map((v, i) => +((v - (bounds[i] ?? 0)) / 60).toFixed(1));
  return {
    profile: profile.name,
    finished: s.phase === 'ended',
    phase: s.phase,
    minutes: +(endT / 60).toFixed(1),
    clockEnd: s.stats.endClock ?? s.clock,
    caught: s.caught,
    escaped: s.escaped,
    accuracy: s.decisions ? +(s.correct / s.decisions).toFixed(3) : 1,
    integrityMin: +integrityMin.toFixed(1),
    restores: s.stats.restores,
    ending,
    actMinutes,
    peakRate: Math.round(s.stats.peakRate),
    purchases,
  };
}
