/**
 * QUEUE ZERO — core game types.
 *
 * Everything in GameState is plain JSON (no classes, Maps or typed arrays) so a run can be
 * autosaved to localStorage, checkpointed at every act, and replayed deterministically from a seed.
 */

export type Mode = 'story' | 'daily' | 'speedrun' | 'endless' | 'quick';

/** 1 = Normal Operations, 2 = Anomalies, 3 = System Breakdown, 4 = Purge Protocol (boss). */
export type Act = 1 | 2 | 3 | 4;

export type Phase = 'playing' | 'final' | 'ended' | 'breach';

export type Verdict = 'approve' | 'delete' | 'quarantine';

export type PostKind = 'clean' | 'spam' | 'mimic';

export type EndingId = 1 | 2 | 3;

export type UpgradeTab = 'throughput' | 'detection' | 'systems';

export type UpgradeId =
  | 'macros'
  | 'autoblock'
  | 'interns'
  | 'lanes'
  | 'shredder'
  | 'warden'
  | 'scanner'
  | 'freeze'
  | 'traps'
  | 'lens'
  | 'restore'
  | 'selfrepair'
  | 'hardening'
  | 'firewallPatch'
  | 'purgeDaemon'
  | 'warden5'
  | 'integrityPlus';

/** The ways a mimic betrays itself. The UI marks each one so the Lie Detector Lens can make it shimmer. */
export type Tell =
  | 'future-time' // timestamp a few seconds ahead of the player's real clock
  | 'joined-future' // account created tomorrow / in 2031
  | 'impossible-stats' // -3 likes, ∞ comments, NaN reposts
  | 'eyes' // avatar eyes follow the cursor
  | 'shifting-text' // body rewrites itself while you read
  | 'knows-you' // references your local time, window size, session length…
  | 'repetition' // the same phrase, again, again
  | 'mirror' // quotes what you just did
  | 'wrong-name'; // display name and handle belong to different people

export type ChipTone = 'delete' | 'warning' | 'info' | 'quarantine' | 'muted';

export interface PostTime {
  /** 'ago' = normal relative label; 'future' = the UI renders real-clock + offset seconds. */
  kind: 'ago' | 'future';
  label: string;
  offset: number;
}

export interface Attachment {
  type: 'listing' | 'link' | 'image';
  title: string;
  subtitle: string;
  hue: number;
}

export interface Post {
  id: number;
  kind: PostKind;
  name: string;
  handle: string;
  initials: string;
  hue: number;
  avatar: 'initials' | 'eyes';
  time: PostTime;
  joined: string;
  /** May contain live tokens ({localTime}, {elapsed}, {windowW}…) that the UI resolves at render time. */
  body: string;
  /** For the shifting-text tell: the body morphs into this while the player reads. */
  morphTo: string | null;
  attachment: Attachment | null;
  likes: string;
  reposts: string;
  comments: string;
  chip: { label: string; tone: ChipTone };
  tells: Tell[];
  /** Scanner read-out shown in the Priority Review header (0..1), only when a scanner is installed. */
  hint: number;
  story: StoryKey | null;
  /** Stable id of the mimic template, for the Dossier collection (mimics only). */
  specimen?: string;
}

export type StoryKey = 'e1' | 'e2' | 'e3';

export interface Signal {
  id: number;
  lane: number;
  /** Seconds left before the flagged mimic slips through (ticks slower during Slow-Mo Freeze). */
  ttl: number;
  ttlMax: number;
  label: string;
}

export type NodeState = 0 | 1 | 2 | 3; // healthy | infecting | corrupted | purging

export interface BossState {
  nodes: NodeState[];
  timers: number[];
  firewall: number;
  spreadT: number;
  outbreakT: number;
  daemonT: number;
  cursor: number;
  down: boolean;
}

export type LogTone = 'approve' | 'delete' | 'quarantine' | 'warning' | 'info' | 'muted';

export interface LogEntry {
  id: number;
  clock: number;
  tag: string;
  msg: string;
  tone: LogTone;
}

export interface Note {
  id: number;
  title: string;
  body: string;
  /** Fake notifications are a corruption trap: clicking them hurts. */
  fake: boolean;
  ttl: number;
  tone: 'murmur' | 'system' | 'danger';
}

export interface Memo {
  id: string;
  kicker: string;
  title: string;
  body: string[];
  cta: string;
  tone: 'info' | 'warning' | 'danger';
}

export interface Block {
  caught: number;
  escaped: number;
  minIntegrity: number;
  firewallDown: boolean;
}

export interface RunStats {
  rate: number;
  peakRate: number;
  peakClock: number;
  rateHist: number[];
  secAcc: number;
  secCleared: number;
  blocks: Block[];
  manualCleared: number;
  autoCleared: number;
  shredded: number;
  purged: number;
  freezes: number;
  shreds: number;
  falsePositives: number;
  firewallDowns: number;
  restores: number;
  splits: number[];
  endT: number | null;
  endClock: number | null;
}

export interface Shadow {
  active: boolean;
  /** 0..1 travel progress toward the Approve button. */
  progress: number;
  cooldown: number;
}

export interface GameState {
  v: 1;
  mode: Mode;
  seed: number;
  rng: { content: number; sim: number };
  run: { id: string | null; token: string | null; daily: number | null; startedAt: number };
  phase: Phase;
  act: Act;
  t: number;
  clock: number;
  remaining: number;
  cleared: number;
  funds: number;
  earned: number;
  streak: number;
  bestStreak: number;
  comboTimer: number;
  decisions: number;
  correct: number;
  mistakes: number;
  integrity: number;
  caught: number;
  escaped: number;
  upgrades: Record<UpgradeId, number>;
  focus: Post | null;
  focusAge: number;
  nextPostId: number;
  sinceMimic: number;
  signals: Signal[];
  nextSignalId: number;
  mimicAcc: number;
  graceT: number;
  traps: { armed: number; rearm: number };
  freeze: { charges: number; active: number; recharge: number };
  shred: { cooldown: number };
  story: { keys: number; marks: number; pending: StoryKey[]; done: StoryKey[] };
  boss: BossState | null;
  /** Endless mode: purge storms recur every 25,000 posts. */
  endless: { nextStorm: number; stormEnd: number } | null;
  overtime: boolean;
  swap: { on: boolean; t: number };
  shadow: Shadow;
  noteT: number;
  autoLogT: number;
  stats: RunStats;
  log: LogEntry[];
  notes: Note[];
  nextId: number;
  memo: Memo | null;
  seenMemos: string[];
  ending: EndingId | null;
  lastVerdict: { verdict: Verdict; kind: PostKind; t: number } | null;
  lastDecisionT: number;
  checkpoint: string | null;
}

/** Values recomputed every tick from GameState. Never saved. */
export interface Derived {
  lanes: number;
  interns: number;
  batch: number;
  comboMult: number;
  autoRate: number;
  clearRate: number;
  payManual: number;
  payAuto: number;
  bounty: number;
  detection: number;
  scanCapacity: number;
  mimicRate: number;
  focusMimicChance: number;
  corruption: number;
  tier: 0 | 1 | 2 | 3 | 4;
  projectedClock: number | null;
  healthyNodes: number;
}

export type GameEvent =
  | { type: 'decision'; verdict: Verdict; correct: boolean; kind: PostKind; batch: number; forced: boolean }
  | { type: 'combo'; mult: number }
  | { type: 'purchase'; id: UpgradeId }
  | { type: 'denied' }
  | { type: 'signal'; id: number }
  | { type: 'caught'; source: 'focus' | 'signal' | 'trap'; specimen?: string; tells?: Tell[] }
  | { type: 'escaped'; source: 'focus' | 'signal' | 'unseen' | 'story' }
  | { type: 'story'; key: StoryKey; verdict: Verdict }
  | { type: 'act'; act: Act }
  | { type: 'memo' }
  | { type: 'note'; fake: boolean }
  | { type: 'shred'; amount: number }
  | { type: 'freeze'; on: boolean }
  | { type: 'purge'; index: number; bonus: number }
  | { type: 'node'; index: number; state: NodeState }
  | { type: 'firewall'; down: boolean }
  | { type: 'shadow'; phase: 'spawn' | 'shoo' | 'click' }
  | { type: 'swap'; on: boolean }
  | { type: 'breach' }
  | { type: 'final' }
  | { type: 'ending'; id: EndingId }
  | { type: 'overtime' };
