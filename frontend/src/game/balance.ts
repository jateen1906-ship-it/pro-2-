/**
 * Every tunable number in one place. The economy simulation test (src/game/__tests__/economy.sim.test.ts)
 * plays full shifts with scripted moderators and fails CI if these values push a run outside 25–50 minutes.
 */

export const TOTAL_POSTS = 100_000;
export const ACT2_AT = 95_000;
export const ACT3_AT = 30_000;
export const BOSS_AT = 10_000;

/** In-game seconds per real second: the 00:00 → 06:00 shift lasts 45 real minutes. */
export const CLOCK_SCALE = 8;
export const SHIFT_END = 6 * 3600;

export const SIM_DT = 1 / 60;

/**
 * Quick Shift: the full story at triple pace (throughput, pay and the shift clock all scale), for a
 * ~10-minute session. Mimics arrive a little more often per second so the night stays tense.
 */
export const QUICK_PACE = 3;
export const QUICK_MIMIC_BOOST = 1.6;
export const paceOf = (mode: string): number => (mode === 'quick' ? QUICK_PACE : 1);

// ── Manual moderation ────────────────────────────────────────────────────────
export const COMBO_WINDOW = 8;
export const COMBO_CAP = 8;
/** Inputs closer together than this are ignored, so mashing cannot outrun the stamp animation. */
export const MIN_DECISION_GAP = 0.11;
export const PAY_DECISION = 0.06;
export const PAY_AUTO = 0.02;
export const FINE_MULT = 4;
/** "Hazard pay" multiplier per act: income has to keep up with late-game prices. */
export const HAZARD: Record<1 | 2 | 3 | 4, number> = { 1: 1, 2: 1.8, 3: 3.5, 4: 5 };

// ── Mimics ───────────────────────────────────────────────────────────────────
export const ESCAPE_FOCUS = 4;
export const ESCAPE_SIGNAL = 3;
export const ESCAPE_UNSEEN = 2.5;
export const SIGNAL_TTL = 7;
export const MAX_SIGNALS = 6;
export const ACT2_GRACE = 40;
export const MIN_POSTS_BETWEEN_MIMICS = 4;
export const INTEGRITY_REGEN = 0.03;
export const OVERTIME_DRAIN = 0.2;

/** Auto-stream mimic arrivals per second at the start and end of each act (before throughput pressure). */
export const STREAM_MIMIC_RATE = {
  act2: [0.025, 0.065],
  act3: [0.065, 0.085],
  boss: 0.09,
} as const;

/** Chance that the next Priority Review post is a mimic. */
export const FOCUS_MIMIC_CHANCE = {
  act2: [0.035, 0.09],
  act3: [0.1, 0.13],
} as const;

/** Story encounters with user_4471, by posts remaining. */
export const STORY_AT = { e1: 88_000, e2: 62_000, e3: 22_000 } as const;

// ── Abilities ────────────────────────────────────────────────────────────────
export const FREEZE_DURATION = 4;
export const FREEZE_SLOW = 0.2;
export const FREEZE_RECHARGE = 35;

// ── Boss: Purge Protocol ────────────────────────────────────────────────────
export const GRID = 5;
export const NODE_COUNT = GRID * GRID;
export const INFECT_TIME = 1.8;
export const PURGE_TIME = 0.45;
export const FIREWALL_DRAIN_PER_NODE = 0.8;
export const FIREWALL_REGEN = 1.6;
export const FIREWALL_UP_AT = 15;
export const FIREWALL_DOWN_INTEGRITY_DRAIN = 0.6;
/** Purge Protocol: posts only clear through healthy clusters, each capped at this many posts/s. */
export const NODE_THROUGHPUT = 1.6;
export const BOSS_RATE_FACTOR = 0.6;
/** Act III network resistance: automation runs at half speed and never above this. */
export const ACT3_RATE_CAP = 70;
export const SPREAD_INTERVAL: readonly [number, number] = [2.6, 1.3];
/** Seconds between spontaneous outbreaks (a node corrupts with no warning). */
export const OUTBREAK_INTERVAL = 8;

// ── Corruption side-effects ─────────────────────────────────────────────────
export const SHADOW_TRAVEL = 4;
export const AUTOSAVE_EVERY = 10;
