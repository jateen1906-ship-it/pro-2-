import { ACT2_AT, ACT3_AT, FREEZE_DURATION } from './balance';
import type { GameState, UpgradeId, UpgradeTab } from './types';

// ── Effect tables (index = level) ───────────────────────────────────────────
export const MACRO_EXTRA = [0, 1, 2, 4, 8, 16, 32] as const;
export const AUTOBLOCK_RATE = [0, 0.8, 2, 5, 12, 30] as const;
export const INTERN_RATE = 1.2;
export const INTERN_MAX = 30;
export const LANES = [1, 2, 3, 4] as const;
export const SHRED_BURST = [0, 120, 260, 480, 850] as const;
export const SHRED_COOLDOWN = [0, 30, 25, 20, 15] as const;
export const WARDEN_MULT = [1, 1.5, 2.2, 3.2, 10] as const;
export const SCAN_BASE = [0, 0.5, 0.68, 0.8, 0.88, 0.94] as const;
export const SCAN_CAPACITY = [0, 40, 70, 95, 130, 180] as const;
export const TRAP_REARM = [0, 25, 20, 16, 13, 10] as const;
export const SELF_REPAIR = [0, 0.06, 0.12, 0.2] as const;
export const HARDENING = [0, 1.5, 3, 4.5] as const;
export const PURGE_DAEMON = [0, 12, 9, 6] as const;
export const RESTORE_AMOUNT = 15;
export const PATCH_AMOUNT = 25;

export interface UpgradeDef {
  id: UpgradeId;
  code: string;
  name: string;
  tab: UpgradeTab;
  /** Max level; consumables use Infinity and their "level" counts purchases. */
  max: number;
  /** Highest level purchasable in the current act (defaults to max). Keeps Act I from snowballing. */
  cap?: (s: GameState) => number;
  consumable?: boolean;
  infected?: boolean;
  cost: (level: number, s: GameState) => number;
  unlocked: (s: GameState) => boolean;
  /** Shown instead of a price while locked. Return null to hide the item entirely until it unlocks. */
  lockedLabel: (s: GameState) => string | null;
  desc: (level: number, s: GameState) => string;
  levelLabel: (level: number, s: GameState) => string;
}

const table = (values: readonly number[]) => (level: number) => values[level] ?? Infinity;
const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (n: number) => `${Math.round(n * 100)}%`;
const lv = (level: number, max: number) => (level >= max ? `LV ${level}` : `LV ${level} → ${level + 1}`);

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  macros: {
    id: 'macros',
    code: 'KM',
    name: 'Keyboard Macros',
    tab: 'throughput',
    max: 6,
    cap: (s) => (s.act === 1 ? 4 : 6),
    cost: table([0.6, 3, 12, 45, 160, 600]),
    unlocked: () => true,
    lockedLabel: () => 'SOON',
    desc: (l) =>
      l >= 6
        ? `Each keypress also clears +${MACRO_EXTRA[6]} matching posts.`
        : `Each keypress also clears +${MACRO_EXTRA[l + 1]} matching posts.`,
    levelLabel: (l) => lv(l, 6),
  },
  autoblock: {
    id: 'autoblock',
    code: 'AB',
    name: 'Keyword Auto-Blocker',
    tab: 'throughput',
    max: 5,
    cap: (s) => (s.act === 1 ? 4 : 5),
    cost: table([2, 8, 30, 110, 400]),
    unlocked: (s) => s.cleared >= 25,
    lockedLabel: () => 'SOON',
    desc: (l) => `Auto-deletes ${AUTOBLOCK_RATE[Math.min(5, l + (l >= 5 ? 0 : 1))]} obvious spam posts a second.`,
    levelLabel: (l) => lv(l, 5),
  },
  interns: {
    id: 'interns',
    code: 'AI',
    name: 'AI Intern Bots',
    tab: 'throughput',
    max: INTERN_MAX,
    cap: (s) => (s.act === 1 ? 12 : s.act === 2 ? 24 : INTERN_MAX),
    cost: (l) => 4 * Math.pow(1.15, l),
    unlocked: (s) => s.cleared >= 120,
    lockedLabel: () => 'SOON',
    desc: (l) =>
      l >= INTERN_MAX
        ? `${INTERN_MAX} interns on shift. None of them can see them.`
        : `Hire intern #${l + 1}: ${INTERN_RATE} posts/s. Cannot see them.`,
    levelLabel: (l) => (l >= INTERN_MAX ? `×${l}` : `×${l} → ×${l + 1}`),
  },
  lanes: {
    id: 'lanes',
    code: 'MQ',
    name: 'Multi-Queue Split Screen',
    tab: 'throughput',
    max: 3,
    cap: (s) => (s.act === 1 ? 1 : s.act === 2 ? 2 : 3),
    cost: table([35, 500, 3600]),
    unlocked: (s) => s.remaining <= 96_000,
    lockedLabel: () => '96,000',
    desc: (l) =>
      l >= 3 ? `${LANES[3]} lanes. Every automation runs ×${LANES[3]}.` : `${LANES[l]} lane${l ? 's' : ''} become ${LANES[l + 1]}. Automation ×${LANES[l + 1]}.`,
    levelLabel: (l) => lv(l, 3),
  },
  shredder: {
    id: 'shredder',
    code: 'SS',
    name: 'Swipe Shredder',
    tab: 'throughput',
    max: 4,
    cap: (s) => (s.act === 1 ? 2 : 4),
    cost: table([30, 180, 800, 2800]),
    unlocked: (s) => s.remaining <= 97_000,
    lockedLabel: () => '97,000',
    desc: (l) => {
      const n = Math.min(4, l >= 4 ? 4 : l + 1);
      return `Swipe the stream (or R) to shred ${SHRED_BURST[n]}× lanes posts. ${SHRED_COOLDOWN[n]}s cooldown.`;
    },
    levelLabel: (l) => lv(l, 4),
  },
  warden: {
    id: 'warden',
    code: 'W',
    name: 'WARDEN Auto-Moderator',
    tab: 'throughput',
    max: 4,
    cost: table([260, 950, 3200, 2400]),
    unlocked: (s) => s.remaining <= 92_000 && (s.upgrades.warden < 3 || s.story.done.includes('e2')),
    lockedLabel: (s) => (s.upgrades.warden >= 3 ? 'PENDING' : '92,000'),
    desc: (l) => {
      if (l === 3) return '×10 automation. Recommended by Leadership.';
      if (l >= 4) return 'WARDEN-4 is running. It agrees with them.';
      return `All automation ×${WARDEN_MULT[l + 1]}. Approved vendor.`;
    },
    levelLabel: (l) => (l === 3 ? 'LV 3 → 4' : lv(l, 4)),
  },
  scanner: {
    id: 'scanner',
    code: 'SC',
    name: 'Anomaly Scanner',
    tab: 'detection',
    max: 5,
    cost: table([0, 180, 700, 2200, 6000]),
    unlocked: (s) => s.remaining <= ACT2_AT || s.act >= 2,
    lockedLabel: () => 'PHASE 2',
    desc: (l) =>
      l >= 5
        ? `Pings mimics in the stream. ${pct(SCAN_BASE[5])} detection up to ${SCAN_CAPACITY[5]} posts/s.`
        : `Pings mimics in the stream. ${pct(SCAN_BASE[l])} → ${pct(SCAN_BASE[l + 1] ?? 1)} detection, ${SCAN_CAPACITY[l + 1]} posts/s capacity.`,
    levelLabel: (l) => lv(l, 5),
  },
  freeze: {
    id: 'freeze',
    code: 'FZ',
    name: 'Slow-Mo Freeze',
    tab: 'detection',
    max: 3,
    cost: table([70, 320, 1300]),
    unlocked: (s) => s.act >= 2,
    lockedLabel: () => 'PHASE 2',
    desc: () => `F: the stream runs at 20% speed for ${FREEZE_DURATION}s.`,
    levelLabel: (l) => (l >= 3 ? '3 CHARGES' : '+1 CHARGE'),
  },
  traps: {
    id: 'traps',
    code: 'QT',
    name: 'Quarantine Traps',
    tab: 'detection',
    max: 5,
    cost: table([140, 450, 1200, 3000, 7000]),
    unlocked: (s) => s.act >= 2,
    lockedLabel: () => 'PHASE 2',
    desc: (l) =>
      l >= 5
        ? `${l} traps armed · rearm every ${TRAP_REARM[l]}s.`
        : `Auto-catch the next flagged mimic. ${l + 1} trap${l ? 's' : ''}, rearms every ${TRAP_REARM[l + 1]}s.`,
    levelLabel: (l) => lv(l, 5),
  },
  lens: {
    id: 'lens',
    code: 'LD',
    name: 'Lie Detector Lens',
    tab: 'detection',
    max: 1,
    cost: table([1500]),
    unlocked: (s) => s.remaining <= 45_000,
    lockedLabel: () => '45,000',
    desc: () => 'Wrong details shimmer after 2s of reading.',
    levelLabel: (l) => (l ? 'INSTALLED' : 'LV 0 → 1'),
  },
  restore: {
    id: 'restore',
    code: 'BR',
    name: 'Backup Restore',
    tab: 'systems',
    max: Infinity,
    consumable: true,
    cost: (l) => 90 * Math.pow(1.6, l),
    unlocked: (s) => s.act >= 2,
    lockedLabel: () => 'PHASE 2',
    desc: () => `Roll back the damage: +${RESTORE_AMOUNT}% integrity.`,
    levelLabel: () => 'ACTIVE',
  },
  selfrepair: {
    id: 'selfrepair',
    code: 'SR',
    name: 'Self-Repair Daemon',
    tab: 'systems',
    max: 3,
    cost: table([400, 1600, 5200]),
    unlocked: (s) => s.act >= 2,
    lockedLabel: () => 'PHASE 2',
    desc: (l) => `Integrity regenerates +${SELF_REPAIR[Math.min(3, l + (l >= 3 ? 0 : 1))]}%/s.`,
    levelLabel: (l) => lv(l, 3),
  },
  hardening: {
    id: 'hardening',
    code: 'FH',
    name: 'Firewall Hardening',
    tab: 'systems',
    max: 3,
    cost: table([2200, 6500, 15000]),
    unlocked: (s) => s.remaining <= ACT3_AT,
    lockedLabel: () => '30,000',
    desc: (l) => `Firewall regenerates +${HARDENING[Math.min(3, l + (l >= 3 ? 0 : 1))]}%/s faster.`,
    levelLabel: (l) => lv(l, 3),
  },
  firewallPatch: {
    id: 'firewallPatch',
    code: 'FP',
    name: 'Firewall Patch',
    tab: 'systems',
    max: Infinity,
    consumable: true,
    cost: (l) => 4800 * Math.pow(1.25, l),
    unlocked: (s) => s.act === 4,
    lockedLabel: () => '10,000',
    desc: () => `Instantly restores ${PATCH_AMOUNT}% firewall.`,
    levelLabel: () => 'ACTIVE',
  },
  purgeDaemon: {
    id: 'purgeDaemon',
    code: 'PD',
    name: 'Purge Daemon',
    tab: 'systems',
    max: 3,
    cost: table([3200, 7800, 16000]),
    unlocked: (s) => s.remaining <= ACT3_AT,
    lockedLabel: () => '30,000',
    desc: (l) => `Auto-purges one corrupted cluster every ${PURGE_DAEMON[Math.min(3, l + (l >= 3 ? 0 : 1))]}s.`,
    levelLabel: (l) => lv(l, 3),
  },
  warden5: {
    id: 'warden5',
    code: 'W5',
    name: 'FREE · WARDEN-5',
    tab: 'systems',
    max: 1,
    infected: true,
    cost: () => 0,
    unlocked: (s) => s.remaining <= 25_000,
    lockedLabel: () => null,
    desc: (l) => (l ? 'thank you. we will take it from here.' : 'no cost. no catch. let us help you.'),
    levelLabel: (l) => (l ? 'TRUSTED' : 'TRUST US'),
  },
  integrityPlus: {
    id: 'integrityPlus',
    code: 'I+',
    name: 'FREE · Integrity+',
    tab: 'systems',
    max: 1,
    infected: true,
    cost: () => 0,
    unlocked: (s) => s.remaining <= 18_000,
    lockedLabel: () => null,
    desc: (l) => (l ? 'you are whole again. you are welcome.' : 'restore 100% integrity. we insist.'),
    levelLabel: (l) => (l ? 'ACCEPTED' : 'FREE'),
  },
};

export const UPGRADE_ORDER: Record<UpgradeTab, UpgradeId[]> = {
  throughput: ['macros', 'autoblock', 'interns', 'lanes', 'shredder', 'warden'],
  detection: ['scanner', 'freeze', 'traps', 'lens'],
  systems: ['warden5', 'integrityPlus', 'firewallPatch', 'purgeDaemon', 'hardening', 'selfrepair', 'restore'],
};

export function emptyUpgrades(): Record<UpgradeId, number> {
  const out = {} as Record<UpgradeId, number>;
  for (const id of Object.keys(UPGRADES) as UpgradeId[]) out[id] = 0;
  return out;
}

export function upgradeCost(id: UpgradeId, s: GameState): number {
  const def = UPGRADES[id];
  return def.cost(s.upgrades[id], s);
}

export type UpgradeStatus = 'available' | 'locked' | 'owned' | 'infected' | 'hidden';

export function upgradeCap(id: UpgradeId, s: GameState): number {
  const def = UPGRADES[id];
  return Math.min(def.max, def.cap ? def.cap(s) : def.max);
}

export function upgradeStatus(id: UpgradeId, s: GameState): UpgradeStatus {
  const def = UPGRADES[id];
  const level = s.upgrades[id];
  if (!def.unlocked(s)) return def.lockedLabel(s) === null ? 'hidden' : 'locked';
  if (level >= def.max) return 'owned';
  if (level >= upgradeCap(id, s)) return 'locked';
  if (def.infected) return 'infected';
  return 'available';
}

/** Label for a locked item: either its unlock threshold or the phase that raises its level cap. */
export function lockedLabel(id: UpgradeId, s: GameState): string {
  const def = UPGRADES[id];
  if (!def.unlocked(s)) return def.lockedLabel(s) ?? 'LOCKED';
  return s.act === 1 ? 'PHASE 2' : 'PHASE 3';
}

export function tabUnlocked(tab: UpgradeTab, s: GameState): boolean {
  if (tab === 'throughput') return true;
  return s.act >= 2;
}

export const fmtCount = fmtInt;
