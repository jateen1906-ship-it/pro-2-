/**
 * QUEUE ZERO simulation. Pure TypeScript, no DOM: the same engine runs in the browser at a fixed
 * 60 Hz step and inside Vitest, where scripted moderators play whole shifts to validate pacing.
 */
import {
  ACT2_AT,
  ACT2_GRACE,
  ACT3_AT,
  BOSS_AT,
  CLOCK_SCALE,
  paceOf,
  COMBO_WINDOW,
  ESCAPE_FOCUS,
  ESCAPE_SIGNAL,
  ESCAPE_UNSEEN,
  FINE_MULT,
  FIREWALL_DOWN_INTEGRITY_DRAIN,
  FIREWALL_DRAIN_PER_NODE,
  FIREWALL_REGEN,
  FIREWALL_UP_AT,
  FREEZE_DURATION,
  FREEZE_RECHARGE,
  FREEZE_SLOW,
  GRID,
  HAZARD,
  INFECT_TIME,
  INTEGRITY_REGEN,
  MAX_SIGNALS,
  MIN_DECISION_GAP,
  MIN_POSTS_BETWEEN_MIMICS,
  NODE_COUNT,
  OUTBREAK_INTERVAL,
  OVERTIME_DRAIN,
  PAY_DECISION,
  PURGE_TIME,
  SHADOW_TRAVEL,
  SHIFT_END,
  SIGNAL_TTL,
  SPREAD_INTERVAL,
  STORY_AT,
  TOTAL_POSTS,
} from './balance';
import { generatePost, generateStoryPost, snippet } from './content';
import { actProgress, comboMultiplier, computeDerived, difficulty, lerp, pacingRemaining } from './economy';
import { hashString, Rng, deriveSeed } from './rng';
import { ENDINGS, ESCAPE_NOTES, FAKE_NOTES, MEMOS, STORY_NOTES } from './story';
import {
  HARDENING,
  PATCH_AMOUNT,
  PURGE_DAEMON,
  RESTORE_AMOUNT,
  SELF_REPAIR,
  SHRED_BURST,
  SHRED_COOLDOWN,
  TRAP_REARM,
  UPGRADES,
  emptyUpgrades,
  upgradeCap,
} from './upgrades';
import type {
  Act,
  Block,
  BossState,
  Derived,
  EndingId,
  GameEvent,
  GameState,
  LogTone,
  Memo,
  Mode,
  NodeState,
  Note,
  PostKind,
  Signal,
  StoryKey,
  UpgradeId,
  Verdict,
} from './types';

export interface NewGameOptions {
  mode: Mode;
  seed: number;
  daily?: number | null;
  runId?: string | null;
  runToken?: string | null;
  /** Show the welcome memo (first shift). */
  intro?: boolean;
  now?: number;
}

const STORY_KEYS: StoryKey[] = ['e1', 'e2', 'e3'];

export function newGameState(opts: NewGameOptions): GameState {
  const blocks: Block[] = Array.from({ length: 10 }, () => ({ caught: 0, escaped: 0, minIntegrity: 100, firewallDown: false }));
  const state: GameState = {
    v: 1,
    mode: opts.mode,
    seed: opts.seed >>> 0,
    rng: { content: deriveSeed(opts.seed, 'content'), sim: deriveSeed(opts.seed, 'sim') },
    run: { id: opts.runId ?? null, token: opts.runToken ?? null, daily: opts.daily ?? null, startedAt: opts.now ?? Date.now() },
    phase: 'playing',
    act: 1,
    t: 0,
    clock: 0,
    remaining: TOTAL_POSTS,
    cleared: 0,
    funds: 0,
    earned: 0,
    streak: 0,
    bestStreak: 0,
    comboTimer: 0,
    decisions: 0,
    correct: 0,
    mistakes: 0,
    integrity: 100,
    caught: 0,
    escaped: 0,
    upgrades: emptyUpgrades(),
    focus: null,
    focusAge: 0,
    nextPostId: 40_000 + (hashString(`${opts.seed}:ids`) % 9000),
    sinceMimic: 0,
    signals: [],
    nextSignalId: 1,
    mimicAcc: 0,
    graceT: 0,
    traps: { armed: 0, rearm: 0 },
    freeze: { charges: 0, active: 0, recharge: FREEZE_RECHARGE },
    shred: { cooldown: 0 },
    story: { keys: 0, marks: 0, pending: [], done: [] },
    boss: null,
    endless: opts.mode === 'endless' ? { nextStorm: 60_000, stormEnd: 0 } : null,
    overtime: false,
    swap: { on: false, t: 12 },
    shadow: { active: false, progress: 0, cooldown: 14 },
    noteT: 20,
    autoLogT: 3,
    stats: {
      rate: 0,
      peakRate: 0,
      peakClock: 0,
      rateHist: [],
      secAcc: 0,
      secCleared: 0,
      blocks,
      manualCleared: 0,
      autoCleared: 0,
      shredded: 0,
      purged: 0,
      freezes: 0,
      shreds: 0,
      falsePositives: 0,
      firewallDowns: 0,
      restores: 0,
      splits: [],
      endT: null,
      endClock: null,
    },
    log: [],
    notes: [],
    nextId: 1,
    memo: null,
    seenMemos: [],
    ending: null,
    lastVerdict: null,
    lastDecisionT: -1,
    checkpoint: null,
  };
  if (opts.intro && opts.mode !== 'speedrun' && opts.mode !== 'endless') {
    state.memo = MEMOS.intro;
    state.seenMemos.push('intro');
  }
  return state;
}

export interface DecisionResult {
  correct: boolean;
  kind: PostKind;
  verdict: Verdict;
  batch: number;
  pay: number;
}

type Listener = (event: GameEvent) => void;

export class Game {
  s: GameState;
  d: Derived;
  /** Incremented on every discrete state change; the UI store uses it to know when to re-render. */
  version = 0;
  private sim: Rng;
  private listeners = new Set<Listener>();
  private frameCleared = 0;
  private memoT = 0;

  constructor(state: GameState) {
    this.s = state;
    this.sim = new Rng(state.rng.sim);
    this.d = computeDerived(state);
    if (!state.focus && state.phase === 'playing' && state.act !== 4) this.nextFocus();
  }

  static create(opts: NewGameOptions): Game {
    return new Game(newGameState(opts));
  }

  // ── Events ───────────────────────────────────────────────────────────────
  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: GameEvent): void {
    for (const l of this.listeners) l(event);
  }

  private bump(): void {
    this.version++;
  }

  // ── Persistence ─────────────────────────────────────────────────────────
  snapshot(): GameState {
    this.s.rng.sim = this.sim.state;
    return this.s;
  }

  serialize(): string {
    return JSON.stringify(this.snapshot());
  }

  private saveCheckpoint(): void {
    const copy: GameState = { ...this.snapshot(), checkpoint: null };
    this.s.checkpoint = JSON.stringify(copy);
  }

  get blocking(): boolean {
    return this.s.memo !== null && this.s.mode !== 'speedrun';
  }

  get canAct(): boolean {
    return this.s.phase === 'playing' && !this.blocking;
  }

  // ── Main loop ───────────────────────────────────────────────────────────
  tick(dt: number): void {
    const s = this.s;
    if (s.phase !== 'playing') return;
    if (s.memo) {
      if (s.mode !== 'speedrun') return;
      this.memoT += dt;
      if (this.memoT > 2.5) this.dismissMemo();
    }

    const d = (this.d = computeDerived(s));
    const slow = s.freeze.active > 0 ? FREEZE_SLOW : 1;
    const u = s.upgrades;
    s.t += dt;
    s.clock += dt * CLOCK_SCALE * paceOf(s.mode);
    s.focusAge += dt;

    if (!s.overtime && s.clock >= SHIFT_END && s.mode !== 'endless') {
      s.overtime = true;
      this.log('SYSTEM', '06:00 AM · overtime · integrity degrading', 'warning');
      this.showMemo(MEMOS.overtime);
      this.emit({ type: 'overtime' });
    }

    if (s.streak > 0) {
      s.comboTimer -= dt;
      if (s.comboTimer <= 0) {
        s.streak = 0;
        s.comboTimer = 0;
        this.bump();
      }
    }

    // Abilities
    if (s.freeze.active > 0) {
      s.freeze.active -= dt;
      if (s.freeze.active <= 0) {
        s.freeze.active = 0;
        this.emit({ type: 'freeze', on: false });
        this.bump();
      }
    }
    if (s.freeze.charges < u.freeze) {
      s.freeze.recharge -= dt;
      if (s.freeze.recharge <= 0) {
        s.freeze.charges++;
        s.freeze.recharge = FREEZE_RECHARGE;
        this.bump();
      }
    } else s.freeze.recharge = FREEZE_RECHARGE;
    if (s.shred.cooldown > 0) {
      s.shred.cooldown = Math.max(0, s.shred.cooldown - dt);
      if (s.shred.cooldown === 0) this.bump();
    }
    if (s.traps.armed < u.traps) {
      s.traps.rearm -= dt;
      if (s.traps.rearm <= 0) {
        s.traps.armed++;
        s.traps.rearm = TRAP_REARM[u.traps] ?? 10;
        this.bump();
      }
    } else s.traps.rearm = TRAP_REARM[u.traps] ?? 10;

    // Automation
    if (d.clearRate > 0) this.clear(d.clearRate * dt, 'auto');
    if (s.phase !== 'playing') return;

    // Auto-stream mimics
    if (s.graceT > 0) s.graceT = Math.max(0, s.graceT - dt);
    s.mimicAcc += d.mimicRate * slow * dt;
    while (s.mimicAcc >= 1) {
      s.mimicAcc -= 1;
      this.streamMimic();
    }
    if (s.signals.length > 0) {
      let expired: Signal[] | null = null;
      for (const sig of s.signals) {
        sig.ttl -= dt * slow;
        if (sig.ttl <= 0) (expired ??= []).push(sig);
      }
      if (expired) {
        s.signals = s.signals.filter((x) => x.ttl > 0);
        for (const sig of expired) this.escape('signal', ESCAPE_SIGNAL, sig.label);
      }
      while (s.traps.armed > 0 && s.signals.length > 0) {
        const [first, ...rest] = s.signals;
        s.signals = rest;
        if (first) this.trapCatch(first.label);
      }
    }

    if (s.boss) this.bossTick(dt, slow);
    this.corruptionTick(dt);

    // Integrity
    s.integrity = Math.min(100, s.integrity + (INTEGRITY_REGEN + (SELF_REPAIR[u.selfrepair] ?? 0)) * dt);
    if (s.overtime) s.integrity -= OVERTIME_DRAIN * dt;
    const block = this.block();
    if (s.integrity < block.minIntegrity) block.minIntegrity = s.integrity;
    if (s.integrity <= 0) {
      s.integrity = 0;
      this.breach();
      return;
    }

    // Notifications expire
    if (s.notes.length > 0) {
      let changed = false;
      for (const n of s.notes) {
        n.ttl -= dt;
        if (n.ttl <= 0) changed = true;
      }
      if (changed) {
        s.notes = s.notes.filter((n) => n.ttl > 0);
        this.bump();
      }
    }

    s.autoLogT -= dt;
    if (s.autoLogT <= 0) {
      this.autoLog();
      s.autoLogT = 2.2 + this.sim.next() * 1.6;
    }

    this.rateStats(dt);
  }

  private rateStats(dt: number): void {
    const st = this.s.stats;
    const inst = this.frameCleared / dt;
    this.frameCleared = 0;
    st.rate += (inst - st.rate) * (1 - Math.exp(-dt / 1.5));
    st.secAcc += dt;
    st.secCleared += inst * dt;
    if (st.secAcc >= 1) {
      st.rateHist.push(st.secCleared / st.secAcc);
      if (st.rateHist.length > 120) st.rateHist.shift();
      st.secAcc = 0;
      st.secCleared = 0;
    }
    if (this.s.t > 5 && st.rate > st.peakRate) {
      st.peakRate = st.rate;
      st.peakClock = this.s.clock;
    }
  }

  // ── Clearing & progression ──────────────────────────────────────────────
  private block(): Block {
    const st = this.s.stats;
    const index = Math.floor(this.s.cleared / 10_000);
    while (st.blocks.length <= index && st.blocks.length < 40) {
      st.blocks.push({ caught: 0, escaped: 0, minIntegrity: this.s.integrity, firewallDown: false });
    }
    return st.blocks[Math.min(index, st.blocks.length - 1)] as Block;
  }

  private clear(amount: number, source: 'auto' | 'manual' | 'shred' | 'purge'): void {
    const s = this.s;
    if (s.mode !== 'endless') amount = Math.min(amount, s.remaining);
    if (amount <= 0) return;
    s.remaining = Math.max(0, s.remaining - amount);
    s.cleared += amount;
    if (source !== 'manual') {
      const pay = amount * this.d.payAuto;
      s.funds += pay;
      s.earned += pay;
    }
    const st = s.stats;
    if (source === 'auto') st.autoCleared += amount;
    else if (source === 'manual') st.manualCleared += amount;
    else if (source === 'shred') st.shredded += amount;
    else st.purged += amount;
    if (source === 'auto' || source === 'manual') this.frameCleared += amount;
    this.checkProgress();
  }

  private checkProgress(): void {
    const s = this.s;
    const r = pacingRemaining(s);
    if (s.mode !== 'endless') {
      for (const key of STORY_KEYS) {
        if (r <= STORY_AT[key] && !s.story.done.includes(key) && !s.story.pending.includes(key)) s.story.pending.push(key);
      }
    }
    if (s.act === 1 && r <= ACT2_AT) this.enterAct(2);
    else if (s.act === 2 && r <= ACT3_AT) this.enterAct(3);
    else if (s.act === 3 && r <= BOSS_AT && s.mode !== 'endless') this.enterAct(4);

    if (s.endless) {
      if (s.act === 3 && s.cleared >= s.endless.nextStorm) {
        s.endless.stormEnd = s.cleared + 4000;
        s.endless.nextStorm = s.cleared + 25_000;
        this.enterAct(4);
      } else if (s.act === 4 && s.cleared >= s.endless.stormEnd) {
        s.act = 3;
        s.boss = null;
        this.log('SYSTEM', 'purge storm passed', 'approve');
        this.nextFocus();
        this.emit({ type: 'act', act: 3 });
        this.bump();
      }
    }
    if (s.mode !== 'endless' && s.remaining <= 0 && s.phase === 'playing') this.finish();
  }

  private enterAct(act: Act): void {
    const s = this.s;
    s.act = act;
    s.stats.splits.push(s.t);
    if (act === 2) {
      if (s.upgrades.scanner < 1) s.upgrades.scanner = 1;
      s.graceT = ACT2_GRACE;
      this.log('SYSTEM', 'anomalies detected · scanner v1 online', 'warning');
      this.showMemo(MEMOS.act2);
    } else if (act === 3) {
      this.log('SYSTEM', 'integrity alert · the network is fighting back', 'delete');
      this.showMemo(MEMOS.act3);
    } else if (act === 4) {
      s.boss = this.newBoss(s.upgrades.integrityPlus > 0 ? 6 : 3);
      s.focus = null;
      s.swap.on = false;
      s.shadow.active = false;
      this.log('PURGE', 'protocol engaged · hold the firewall', 'delete');
      this.showMemo(s.endless ? MEMOS.storm : MEMOS.boss);
    }
    this.saveCheckpoint();
    this.emit({ type: 'act', act });
    this.bump();
  }

  private finish(): void {
    const s = this.s;
    s.phase = 'final';
    s.stats.endT = s.t;
    s.stats.endClock = s.clock;
    s.stats.splits.push(s.t);
    s.focus = null;
    s.signals = [];
    s.memo = null;
    s.shadow.active = false;
    s.swap.on = false;
    this.log('SYSTEM', 'queue empty · something is still typing', 'muted');
    this.emit({ type: 'final' });
    this.bump();
  }

  private breach(): void {
    const s = this.s;
    s.phase = 'breach';
    s.stats.endT = s.t;
    s.stats.endClock = s.clock;
    s.memo = null;
    s.shadow.active = false;
    this.emit({ type: 'breach' });
    this.bump();
  }

  availableEndings(): Record<EndingId, boolean> {
    return { 1: true, 2: this.s.story.keys >= 3, 3: this.s.story.marks >= 3 };
  }

  chooseEnding(id: EndingId): boolean {
    const s = this.s;
    if (s.phase !== 'final' || !this.availableEndings()[id]) return false;
    s.ending = id;
    s.phase = 'ended';
    this.log('ENDING', ENDINGS[id].name, 'muted');
    this.emit({ type: 'ending', id });
    this.bump();
    return true;
  }

  /** Breach recovery: roll back to the start of the current act. Time keeps running. */
  restoreCheckpoint(): boolean {
    const s = this.s;
    if (s.phase !== 'breach' || !s.checkpoint) return false;
    const restored = JSON.parse(s.checkpoint) as GameState;
    restored.checkpoint = s.checkpoint;
    restored.t = s.t;
    restored.clock = s.clock;
    restored.overtime = s.overtime;
    restored.integrity = Math.max(60, restored.integrity);
    restored.phase = 'playing';
    restored.stats.restores = s.stats.restores + 1;
    restored.stats.splits = s.stats.splits.slice(0, restored.stats.splits.length);
    restored.memo = MEMOS.restored;
    restored.run = s.run;
    this.s = restored;
    this.sim = new Rng(restored.rng.sim ^ hashString(`restore:${restored.stats.restores}`));
    this.d = computeDerived(restored);
    if (!restored.focus && restored.act !== 4) this.nextFocus();
    this.bump();
    return true;
  }

  /** Endless shifts and abandoned runs end here (no ending). */
  clockOut(): void {
    const s = this.s;
    if (s.phase === 'ended') return;
    s.stats.endT ??= s.t;
    s.stats.endClock ??= s.clock;
    s.phase = 'ended';
    this.bump();
  }

  // ── Memos, log, notifications ───────────────────────────────────────────
  private showMemo(memo: Memo): void {
    this.s.memo = memo;
    this.memoT = 0;
    if (!this.s.seenMemos.includes(memo.id)) this.s.seenMemos.push(memo.id);
    this.emit({ type: 'memo' });
    this.bump();
  }

  dismissMemo(): void {
    if (!this.s.memo) return;
    this.s.memo = null;
    this.bump();
  }

  private log(tag: string, msg: string, tone: LogTone): void {
    const s = this.s;
    s.log = [{ id: s.nextId++, clock: s.clock, tag, msg, tone }, ...s.log].slice(0, 40);
    this.bump();
  }

  private note(title: string, body: string, opts: { fake?: boolean; tone?: Note['tone']; ttl?: number } = {}): void {
    const s = this.s;
    const note: Note = { id: s.nextId++, title, body, fake: opts.fake ?? false, ttl: opts.ttl ?? 6, tone: opts.tone ?? 'murmur' };
    s.notes = [...s.notes, note].slice(-3);
    this.emit({ type: 'note', fake: note.fake });
    this.bump();
  }

  clickNote(id: number): void {
    const s = this.s;
    const note = s.notes.find((n) => n.id === id);
    if (!note) return;
    s.notes = s.notes.filter((n) => n.id !== id);
    if (note.fake && s.phase === 'playing') {
      s.integrity = Math.max(0.5, s.integrity - 3);
      this.log('FAKE', 'it was not an update · integrity −3%', 'delete');
      this.note('thank you for clicking.', 'we live here now.', { tone: 'danger' });
    }
    this.bump();
  }

  dismissNote(id: number): void {
    this.s.notes = this.s.notes.filter((n) => n.id !== id);
    this.bump();
  }

  private autoLog(): void {
    const s = this.s;
    const r = this.sim;
    if (s.act === 4 || (s.act === 3 && r.chance(0.35))) {
      this.log('MIMIC', `“let us out” ×${100 + r.int(400)}`, 'quarantine');
    } else if (s.upgrades.autoblock > 0 && r.chance(0.5)) {
      this.log('AUTO-BLOCK', `“${snippet(r, 'spam')}” ×${2 + r.int(30)}`, 'delete');
    } else if (s.upgrades.interns > 0) {
      this.log(`INTERN #${1 + r.int(s.upgrades.interns)}`, `approved “${snippet(r, 'clean')}”`, 'approve');
    }
  }

  // ── Priority Review (manual moderation) ─────────────────────────────────
  private nextFocus(): void {
    const s = this.s;
    if (s.act === 4 || s.phase !== 'playing') {
      s.focus = null;
      return;
    }
    const id = s.nextPostId++;
    // One RNG per post index: the Daily Shift serves everyone the same sequence of posts.
    const rng = new Rng(hashString(`${s.seed}:post:${id}`));
    const ctx = {
      id,
      clock: s.clock,
      difficulty: difficulty(s),
      scanner: s.upgrades.scanner,
      lastVerdict: s.lastVerdict?.verdict ?? null,
    };
    const story = s.story.pending[0];
    if (story && s.sinceMimic >= 2) {
      s.story.pending = s.story.pending.slice(1);
      s.focus = generateStoryPost(rng, story, ctx);
      s.sinceMimic = 0;
    } else {
      let kind: PostKind;
      if (s.act >= 2 && s.sinceMimic >= MIN_POSTS_BETWEEN_MIMICS && rng.next() < this.d.focusMimicChance) kind = 'mimic';
      else kind = rng.next() < 0.45 ? 'spam' : 'clean';
      s.focus = generatePost(rng, kind, ctx);
      s.sinceMimic = kind === 'mimic' ? 0 : s.sinceMimic + 1;
    }
    s.focusAge = 0;
    this.bump();
  }

  decide(verdict: Verdict, forced = false): DecisionResult | null {
    const s = this.s;
    const post = s.focus;
    if (!post || s.phase !== 'playing' || (this.blocking && !forced)) return null;
    if (!forced && s.t - s.lastDecisionT < MIN_DECISION_GAP) return null;
    s.lastDecisionT = s.t;
    const d = (this.d = computeDerived(s));

    if (post.story) return this.resolveStory(post.story, verdict, post.kind);

    const expected: Verdict = post.kind === 'clean' ? 'approve' : post.kind === 'spam' ? 'delete' : 'quarantine';
    const correct = verdict === expected;
    s.decisions++;
    let batch = 1;
    let pay: number;
    const block = this.block();

    if (correct) {
      s.correct++;
      const before = comboMultiplier(s.streak);
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      s.comboTimer = COMBO_WINDOW;
      const mult = comboMultiplier(s.streak);
      if (mult > before) {
        this.emit({ type: 'combo', mult });
        if (mult >= 3) this.log('COMBO', `×${mult} — keep going`, 'warning');
      }
      if (post.kind === 'mimic') {
        s.caught++;
        block.caught++;
        pay = d.bounty;
        this.log('QUARANTINE', `caught “${post.handle.slice(1)}” in review`, 'quarantine');
        this.emit({ type: 'caught', source: 'focus', specimen: post.specimen, tells: post.tells });
      } else {
        batch = d.batch;
        pay = PAY_DECISION * mult * HAZARD[s.act] + (batch - 1) * d.payAuto;
      }
      s.funds += pay;
      s.earned += pay;
    } else {
      s.mistakes++;
      s.streak = 0;
      s.comboTimer = 0;
      if (post.kind === 'mimic') {
        this.escape('focus', ESCAPE_FOCUS, post.handle.slice(1));
      } else if (verdict === 'quarantine') {
        s.stats.falsePositives++;
        this.log('FALSE +', `quarantined a human · ${post.handle}`, 'warning');
      }
      const fine = Math.min(s.funds, d.payManual * FINE_MULT * 0.5);
      s.funds -= fine;
      pay = -fine;
    }

    this.clear(batch, 'manual');
    s.lastVerdict = { verdict, kind: post.kind, t: s.t };
    this.emit({ type: 'decision', verdict, correct, kind: post.kind, batch, forced });
    if (s.phase === 'playing') this.nextFocus();
    this.bump();
    return { correct, kind: post.kind, verdict, batch, pay };
  }

  private resolveStory(key: StoryKey, verdict: Verdict, kind: PostKind): DecisionResult {
    const s = this.s;
    s.story.done.push(key);
    let pay = 0;
    if (verdict === 'quarantine') {
      s.story.keys++;
      s.caught++;
      this.block().caught++;
      pay = this.d.bounty * 2;
      s.funds += pay;
      s.earned += pay;
      this.log('QUARANTINE', `caught “user_4471” · fragment ${s.story.keys}/3`, 'quarantine');
      const n = STORY_NOTES.quarantine(s.story.keys);
      this.note(n.title, n.body, { tone: 'system', ttl: 7 });
      this.emit({ type: 'caught', source: 'focus', specimen: `story:${key}` });
    } else if (verdict === 'approve') {
      s.story.marks++;
      this.escape('story', ESCAPE_FOCUS, 'user_4471', false);
      this.log('APPROVED', `user_4471 · gate mark ${s.story.marks}`, 'quarantine');
      const n = STORY_NOTES.approve(s.story.marks);
      this.note(n.title, n.body, { ttl: 7 });
    } else {
      this.escape('story', ESCAPE_FOCUS, 'user_4471', false);
      this.log('DELETED', 'user_4471 · it will be back', 'delete');
      const n = STORY_NOTES.delete();
      this.note(n.title, n.body, { ttl: 7 });
    }
    this.emit({ type: 'story', key, verdict });
    this.emit({ type: 'decision', verdict, correct: verdict === 'quarantine', kind, batch: 1, forced: false });
    s.lastVerdict = { verdict, kind, t: s.t };
    this.clear(1, 'manual');
    if (s.phase === 'playing') this.nextFocus();
    this.bump();
    return { correct: verdict === 'quarantine', kind, verdict, batch: 1, pay };
  }

  // ── Mimics in the auto-mod stream ───────────────────────────────────────
  private streamMimic(): void {
    const s = this.s;
    const r = this.sim;
    if (r.next() < this.d.detection) {
      const label = `user_${1000 + r.int(8999)}`;
      if (s.traps.armed > 0) {
        this.trapCatch(label);
        return;
      }
      const sig: Signal = { id: s.nextSignalId++, lane: r.int(this.d.lanes), ttl: SIGNAL_TTL, ttlMax: SIGNAL_TTL, label };
      s.signals = [...s.signals, sig];
      if (s.signals.length > MAX_SIGNALS) {
        const [oldest, ...rest] = s.signals;
        s.signals = rest;
        if (oldest) this.escape('signal', ESCAPE_SIGNAL, oldest.label);
      }
      this.log('SCANNER', `signal in lane ${sig.lane + 1}`, 'quarantine');
      this.emit({ type: 'signal', id: sig.id });
    } else {
      this.escape('unseen', ESCAPE_UNSEEN, '???');
    }
    this.bump();
  }

  private trapCatch(label: string): void {
    const s = this.s;
    s.traps.armed--;
    s.caught++;
    this.block().caught++;
    const pay = this.d.bounty * 0.6;
    s.funds += pay;
    s.earned += pay;
    this.log('TRAP', `auto-caught “${label}”`, 'quarantine');
    this.emit({ type: 'caught', source: 'trap' });
    this.bump();
  }

  quarantineSignal(id?: number): boolean {
    const s = this.s;
    if (!this.canAct || s.signals.length === 0) return false;
    const index = id === undefined ? 0 : s.signals.findIndex((x) => x.id === id);
    const sig = s.signals[index];
    if (!sig) return false;
    s.signals = s.signals.filter((x) => x.id !== sig.id);
    s.caught++;
    this.block().caught++;
    const pay = this.d.bounty;
    s.funds += pay;
    s.earned += pay;
    this.log('QUARANTINE', `caught “${sig.label}”`, 'quarantine');
    this.emit({ type: 'caught', source: 'signal' });
    this.bump();
    return true;
  }

  private escape(source: 'focus' | 'signal' | 'unseen' | 'story', damage: number, label: string, announce = true): void {
    const s = this.s;
    s.escaped++;
    this.block().escaped++;
    s.integrity = Math.max(0, s.integrity - damage);
    if (announce) {
      this.log('ESCAPED', source === 'unseen' ? `${label} slipped past auto-mod · integrity −${damage}%` : `let one through · integrity −${damage}%`, 'delete');
      if (s.escaped === 1 || this.sim.chance(0.3)) {
        const n = s.escaped === 1 ? ESCAPE_NOTES[0] : this.sim.pick(ESCAPE_NOTES);
        this.note(n.title, n.body);
      }
    }
    this.emit({ type: 'escaped', source });
    this.bump();
  }

  // ── Upgrades & abilities ────────────────────────────────────────────────
  buy(id: UpgradeId): boolean {
    const s = this.s;
    const def = UPGRADES[id];
    const level = s.upgrades[id];
    if (!this.canAct || !def.unlocked(s) || level >= upgradeCap(id, s)) return false;
    const cost = def.cost(level, s);
    if (s.funds + 1e-9 < cost) {
      this.emit({ type: 'denied' });
      return false;
    }
    s.funds = Math.max(0, s.funds - cost);
    s.upgrades[id] = level + 1;
    this.d = computeDerived(s);

    switch (id) {
      case 'freeze':
        s.freeze.charges++;
        break;
      case 'traps':
        s.traps.armed++;
        s.traps.rearm = TRAP_REARM[s.upgrades.traps] ?? 10;
        break;
      case 'restore':
        s.integrity = Math.min(100, s.integrity + RESTORE_AMOUNT);
        break;
      case 'firewallPatch':
        if (s.boss) {
          s.boss.firewall = Math.min(100, s.boss.firewall + PATCH_AMOUNT);
          if (s.boss.down && s.boss.firewall >= FIREWALL_UP_AT) this.firewallUp();
        }
        break;
      case 'warden':
        if (s.upgrades.warden === 4) {
          s.story.marks++;
          this.log('WARDEN-4', 'online · it agrees with them', 'quarantine');
          const n = STORY_NOTES.warden4();
          this.note(n.title, n.body, { ttl: 7 });
        }
        break;
      case 'warden5': {
        s.story.marks++;
        this.log('WARDEN-5', 'installed · free of charge', 'quarantine');
        const n = STORY_NOTES.warden5();
        this.note(n.title, n.body, { tone: 'danger', ttl: 7 });
        break;
      }
      case 'integrityPlus': {
        s.integrity = 100;
        s.story.marks++;
        if (s.boss) this.corruptRandom(3);
        this.log('INTEGRITY+', 'integrity 100% · thank you for accepting', 'quarantine');
        const n = STORY_NOTES.integrityPlus();
        this.note(n.title, n.body, { tone: 'danger', ttl: 7 });
        break;
      }
      default:
        break;
    }
    if (!def.infected && id !== 'warden') this.log('PURCHASE', `${def.name}${def.consumable ? '' : ` · LV ${s.upgrades[id]}`}`, 'approve');
    this.emit({ type: 'purchase', id });
    this.bump();
    return true;
  }

  activateFreeze(): boolean {
    const s = this.s;
    if (!this.canAct || s.freeze.charges <= 0 || s.freeze.active > 0) return false;
    s.freeze.charges--;
    s.freeze.active = FREEZE_DURATION;
    s.stats.freezes++;
    this.log('FREEZE', 'stream at 20% speed', 'info');
    this.emit({ type: 'freeze', on: true });
    this.bump();
    return true;
  }

  activateShredder(): boolean {
    const s = this.s;
    const level = s.upgrades.shredder;
    if (!this.canAct || level < 1 || s.shred.cooldown > 0) return false;
    if (s.boss?.down) return false; // gated by the firewall
    const d = this.d;
    const burst = Math.round((SHRED_BURST[level] ?? 850) * d.lanes * (s.boss ? 0.3 : 1));
    s.shred.cooldown = SHRED_COOLDOWN[level] ?? 15;
    s.stats.shreds++;
    // Shredding without looking: any mimic in the burst gets the scanner's attention or walks out.
    if (s.act >= 2) {
      const mimics = Math.floor(burst * 0.0005 + this.sim.next());
      for (let i = 0; i < mimics; i++) this.streamMimic();
    }
    this.log('SHRED', `${burst.toLocaleString('en-US')} posts shredded`, 'delete');
    this.emit({ type: 'shred', amount: burst });
    this.clear(burst, 'shred');
    this.bump();
    return true;
  }

  // ── Purge Protocol (boss) ───────────────────────────────────────────────
  private newBoss(corrupted: number): BossState {
    const boss: BossState = {
      nodes: Array.from({ length: NODE_COUNT }, () => 0 as NodeState),
      timers: Array.from({ length: NODE_COUNT }, () => 0),
      firewall: 100,
      spreadT: 3,
      outbreakT: OUTBREAK_INTERVAL,
      daemonT: PURGE_DAEMON[this.s.upgrades.purgeDaemon] ?? 0,
      cursor: 12,
      down: false,
    };
    const picks = this.sim.sample([...Array(NODE_COUNT).keys()], corrupted);
    for (const i of picks) boss.nodes[i] = 2;
    return boss;
  }

  private corruptRandom(count: number): void {
    const b = this.s.boss;
    if (!b) return;
    const healthy = [...b.nodes.keys()].filter((i) => b.nodes[i] === 0);
    for (const i of this.sim.sample(healthy, count)) b.nodes[i] = 2;
  }

  private neighbours(i: number): number[] {
    const x = i % GRID;
    const y = Math.floor(i / GRID);
    const out: number[] = [];
    if (x > 0) out.push(i - 1);
    if (x < GRID - 1) out.push(i + 1);
    if (y > 0) out.push(i - GRID);
    if (y < GRID - 1) out.push(i + GRID);
    return out;
  }

  private bossTick(dt: number, slow: number): void {
    const s = this.s;
    const b = s.boss;
    if (!b) return;
    const sdt = dt * slow;
    for (let i = 0; i < NODE_COUNT; i++) {
      const state = b.nodes[i];
      if (state === 1 || state === 3) {
        b.timers[i] = (b.timers[i] ?? 0) - sdt;
        if ((b.timers[i] ?? 0) <= 0) {
          if (state === 1) {
            b.nodes[i] = 2;
            this.log('BREACH', `cluster N-${String(i + 1).padStart(2, '0')} corrupted`, 'delete');
            this.emit({ type: 'node', index: i, state: 2 });
          } else {
            b.nodes[i] = 0;
            const bonus = Math.round(8 + this.d.autoRate * 0.06);
            this.log('PURGE', `N-${String(i + 1).padStart(2, '0')} restored · +${bonus} cleared`, 'approve');
            this.emit({ type: 'purge', index: i, bonus });
            this.clear(bonus, 'purge');
            if (!s.boss) return;
          }
          this.bump();
        }
      }
    }

    const p = s.endless ? 0.5 : actProgress(s);
    b.spreadT -= sdt;
    if (b.spreadT <= 0) {
      this.spread(b);
      if (p > 0.5 && this.sim.chance(p - 0.35)) this.spread(b);
      b.spreadT = lerp(SPREAD_INTERVAL[0], SPREAD_INTERVAL[1], p) / (s.upgrades.warden5 ? 1.35 : 1);
    }
    b.outbreakT -= sdt;
    if (b.outbreakT <= 0) {
      b.outbreakT = OUTBREAK_INTERVAL * this.sim.range(0.7, 1.3);
      const healthy = [...b.nodes.keys()].filter((i) => b.nodes[i] === 0);
      if (healthy.length > 4) {
        const i = this.sim.pick(healthy);
        b.nodes[i] = 2;
        this.log('BREACH', `outbreak at N-${String(i + 1).padStart(2, '0')}`, 'delete');
        this.emit({ type: 'node', index: i, state: 2 });
        this.bump();
      }
    }

    const daemon = PURGE_DAEMON[s.upgrades.purgeDaemon] ?? 0;
    if (daemon > 0) {
      b.daemonT -= dt;
      if (b.daemonT <= 0) {
        b.daemonT = daemon;
        const corrupted = [...b.nodes.keys()].filter((i) => b.nodes[i] === 2);
        if (corrupted.length > 0) this.purgeNode(this.sim.pick(corrupted), true);
      }
    }

    let corruptedCount = 0;
    for (const n of b.nodes) if (n === 2) corruptedCount++;
    const regen = FIREWALL_REGEN + (HARDENING[s.upgrades.hardening] ?? 0);
    b.firewall = Math.min(100, Math.max(0, b.firewall + (regen - FIREWALL_DRAIN_PER_NODE * corruptedCount) * dt));
    if (!b.down && b.firewall <= 0) {
      b.down = true;
      s.stats.firewallDowns++;
      this.block().firewallDown = true;
      this.log('FIREWALL', 'down · posts are not clearing', 'delete');
      this.emit({ type: 'firewall', down: true });
      this.bump();
    } else if (b.down && b.firewall >= FIREWALL_UP_AT) this.firewallUp();
    if (b.down) s.integrity -= FIREWALL_DOWN_INTEGRITY_DRAIN * dt;
  }

  private firewallUp(): void {
    const b = this.s.boss;
    if (!b) return;
    b.down = false;
    this.log('FIREWALL', 'holding again', 'approve');
    this.emit({ type: 'firewall', down: false });
    this.bump();
  }

  private spread(b: BossState): void {
    const corrupted = [...b.nodes.keys()].filter((i) => b.nodes[i] === 2);
    const r = this.sim;
    if (corrupted.length === 0) {
      const healthy = [...b.nodes.keys()].filter((i) => b.nodes[i] === 0);
      if (healthy.length > 0) this.infect(b, r.pick(healthy));
      return;
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const origin = r.pick(corrupted);
      const targets = this.neighbours(origin).filter((n) => b.nodes[n] === 0);
      if (targets.length > 0) {
        this.infect(b, r.pick(targets));
        return;
      }
    }
  }

  private infect(b: BossState, i: number): void {
    b.nodes[i] = 1;
    b.timers[i] = INFECT_TIME;
    this.emit({ type: 'node', index: i, state: 1 });
    this.bump();
  }

  purgeNode(index: number, auto = false): boolean {
    const s = this.s;
    const b = s.boss;
    if (!b || (!auto && !this.canAct)) return false;
    const state = b.nodes[index];
    if (state === 2) {
      b.nodes[index] = 3;
      b.timers[index] = PURGE_TIME;
      this.emit({ type: 'node', index, state: 3 });
    } else if (state === 1) {
      b.nodes[index] = 0;
      b.timers[index] = 0;
      this.clear(25, 'purge');
      this.emit({ type: 'purge', index, bonus: 25 });
    } else return false;
    this.bump();
    return true;
  }

  moveCursor(dx: number, dy: number): void {
    const b = this.s.boss;
    if (!b) return;
    const x = Math.min(GRID - 1, Math.max(0, (b.cursor % GRID) + dx));
    const y = Math.min(GRID - 1, Math.max(0, Math.floor(b.cursor / GRID) + dy));
    b.cursor = y * GRID + x;
    this.bump();
  }

  purgeAtCursor(): boolean {
    const b = this.s.boss;
    return b ? this.purgeNode(b.cursor) : false;
  }

  // ── Corruption side-effects ─────────────────────────────────────────────
  private corruptionTick(dt: number): void {
    const s = this.s;
    const d = this.d;
    const r = this.sim;

    if (d.tier >= 2 && s.act !== 4 && s.focus) {
      s.swap.t -= dt;
      if (s.swap.t <= 0) {
        s.swap.on = !s.swap.on;
        s.swap.t = s.swap.on ? 5 + r.next() * 4 : Math.max(8, 26 - d.tier * 4) + r.next() * 8;
        this.emit({ type: 'swap', on: s.swap.on });
        this.bump();
      }
    } else if (s.swap.on) {
      s.swap.on = false;
      this.bump();
    }

    if (d.tier >= 2) {
      s.noteT -= dt;
      if (s.noteT <= 0) {
        const n = r.pick(FAKE_NOTES);
        this.note(n.title, n.body, { fake: true, tone: 'system', ttl: 9 });
        s.noteT = 16 + r.next() * 14 - d.tier * 2;
      }
    }

    if (d.tier >= 3 && s.focus) {
      const sh = s.shadow;
      if (!sh.active) {
        sh.cooldown -= dt;
        if (sh.cooldown <= 0) {
          sh.active = true;
          sh.progress = 0;
          this.emit({ type: 'shadow', phase: 'spawn' });
          this.bump();
        }
      } else {
        sh.progress += dt / SHADOW_TRAVEL;
        if (sh.progress >= 1) {
          sh.active = false;
          sh.cooldown = 18 + r.next() * 14;
          this.log('SHADOW', 'something clicked approve for you', 'delete');
          this.emit({ type: 'shadow', phase: 'click' });
          this.decide('approve', true);
          this.bump();
        }
      }
    } else if (s.shadow.active) {
      s.shadow.active = false;
      this.bump();
    }
  }

  shooShadow(): void {
    const s = this.s;
    if (!s.shadow.active) return;
    s.shadow.active = false;
    s.shadow.cooldown = 22 + this.sim.next() * 12;
    const pay = this.d.bounty * 0.25;
    s.funds += pay;
    s.earned += pay;
    this.log('SHADOW', 'second cursor repelled', 'approve');
    this.emit({ type: 'shadow', phase: 'shoo' });
    this.bump();
  }
}
