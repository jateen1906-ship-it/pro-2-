import { describe, expect, it } from 'vitest';
import { ACT2_AT, BOSS_AT, MIN_DECISION_GAP, SIM_DT } from '../balance';
import { Game } from '../engine';
import type { GameEvent, Post, Verdict } from '../types';

function game(seed = 1) {
  return Game.create({ mode: 'story', seed, now: 0 });
}

function right(post: Post): Verdict {
  return post.kind === 'clean' ? 'approve' : post.kind === 'spam' ? 'delete' : 'quarantine';
}

function wrong(post: Post): Verdict {
  return post.kind === 'clean' ? 'delete' : 'approve';
}

/** Advance simulated time so the anti-mash gap never blocks scripted inputs. */
function wait(g: Game, seconds = MIN_DECISION_GAP + 0.02) {
  const steps = Math.ceil(seconds / SIM_DT);
  for (let i = 0; i < steps; i++) g.tick(SIM_DT);
}

/** Jump the queue to just above a threshold, keeping invariants. */
function jumpTo(g: Game, remaining: number) {
  g.s.cleared += g.s.remaining - remaining;
  g.s.remaining = remaining;
}

describe('a new shift', () => {
  it('starts at 100,000 with a post waiting', () => {
    const g = game();
    expect(g.s.remaining).toBe(100_000);
    expect(g.s.act).toBe(1);
    expect(g.s.focus).not.toBeNull();
    expect(g.s.phase).toBe('playing');
  });

  it('shows the welcome memo only when asked and pauses the sim while open', () => {
    const g = Game.create({ mode: 'story', seed: 1, intro: true });
    expect(g.s.memo?.id).toBe('intro');
    g.tick(1);
    expect(g.s.t).toBe(0);
    g.dismissMemo();
    g.tick(1);
    expect(g.s.t).toBe(1);
  });
});

describe('priority review', () => {
  it('pays and builds a combo for correct calls', () => {
    const g = game();
    for (let i = 0; i < 12; i++) {
      const post = g.s.focus!;
      const res = g.decide(right(post));
      expect(res?.correct).toBe(true);
      wait(g);
    }
    expect(g.s.streak).toBe(12);
    expect(g.s.funds).toBeGreaterThan(0);
    expect(g.s.remaining).toBeLessThan(100_000);
    expect(g.d.comboMult).toBeGreaterThan(1);
  });

  it('breaks the combo on a mistake', () => {
    const g = game();
    for (let i = 0; i < 5; i++) {
      g.decide(right(g.s.focus!));
      wait(g);
    }
    g.decide(wrong(g.s.focus!));
    expect(g.s.streak).toBe(0);
    expect(g.s.mistakes).toBe(1);
  });

  it('ignores inputs faster than the anti-mash gap', () => {
    const g = game();
    expect(g.decide(right(g.s.focus!))).not.toBeNull();
    expect(g.decide(right(g.s.focus!))).toBeNull();
  });

  it('macro batches clear extra posts per keypress', () => {
    const g = game();
    g.s.funds = 100;
    expect(g.buy('macros')).toBe(true);
    const before = g.s.remaining;
    let post = g.s.focus!;
    while (post.kind === 'mimic') {
      g.decide(right(post));
      wait(g);
      post = g.s.focus!;
    }
    g.decide(right(post));
    expect(before - g.s.remaining).toBeCloseTo(2, 5);
  });
});

describe('mimics', () => {
  it('counts a quarantined mimic as caught and an approved one as escaped', () => {
    const g = game(11);
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    expect(g.s.act).toBe(2);

    // Force a mimic into review.
    const mimic: Post = { ...g.s.focus!, kind: 'mimic', tells: ['eyes'], story: null };
    g.s.focus = mimic;
    wait(g);
    g.decide('quarantine');
    expect(g.s.caught).toBe(1);

    g.s.focus = { ...mimic, id: mimic.id + 1 };
    const integrity = g.s.integrity;
    wait(g);
    g.decide('approve');
    expect(g.s.escaped).toBe(1);
    expect(g.s.integrity).toBeLessThan(integrity);
  });

  it('quarantines stream signals and lets expired ones escape', () => {
    const g = game(5);
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    g.s.signals = [
      { id: 900, lane: 0, ttl: 5, ttlMax: 7, label: 'user_1' },
      { id: 901, lane: 1, ttl: 0.05, ttlMax: 7, label: 'user_2' },
    ];
    expect(g.quarantineSignal(900)).toBe(true);
    const escaped = g.s.escaped;
    wait(g, 0.2);
    expect(g.s.escaped).toBe(escaped + 1);
    expect(g.s.signals.find((x) => x.id === 901)).toBeUndefined();
  });

  it('traps catch flagged mimics automatically', () => {
    const g = game(5);
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    g.s.funds = 10_000;
    expect(g.buy('traps')).toBe(true);
    g.s.signals = [{ id: 1, lane: 0, ttl: 5, ttlMax: 7, label: 'user_9' }];
    const caught = g.s.caught;
    g.tick(SIM_DT);
    expect(g.s.caught).toBe(caught + 1);
    expect(g.s.traps.armed).toBe(0);
  });
});

describe('progression', () => {
  it('enters Act II at 95,000 with a free scanner and a checkpoint', () => {
    const g = game();
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    expect(g.s.act).toBe(2);
    expect(g.s.upgrades.scanner).toBe(1);
    expect(g.s.memo?.id).toBe('act2');
    expect(g.s.checkpoint).not.toBeNull();
    expect(events.some((e) => e.type === 'act' && e.act === 2)).toBe(true);
  });

  it('starts the purge protocol at 10,000 and clears only while the firewall holds', () => {
    const g = game();
    g.s.act = 3;
    jumpTo(g, BOSS_AT + 1);
    g.s.focus!.kind = 'spam';
    g.s.focus!.story = null;
    g.decide('delete');
    expect(g.s.act).toBe(4);
    expect(g.s.boss).not.toBeNull();
    expect(g.s.focus).toBeNull();
    g.dismissMemo();
    const boss = g.s.boss!;
    expect(boss.nodes.filter((n) => n === 2).length).toBe(3);

    const target = boss.nodes.findIndex((n) => n === 2);
    expect(g.purgeNode(target)).toBe(true);
    expect(boss.nodes[target]).toBe(3);

    boss.firewall = 0.01;
    boss.nodes.fill(2);
    g.s.upgrades.interns = 10;
    g.tick(SIM_DT);
    expect(boss.down).toBe(true);
    expect(g.d.clearRate).toBe(0);
  });

  it('reaches the final choice at zero and gates endings on keys and marks', () => {
    const g = game();
    g.s.act = 3;
    g.s.boss = null;
    jumpTo(g, 1);
    g.s.act = 4;
    g.s.focus = null;
    g.s.boss = { nodes: Array(25).fill(0), timers: Array(25).fill(0), firewall: 100, spreadT: 99, outbreakT: 99, daemonT: 0, cursor: 12, down: false };
    g.s.upgrades.interns = 10;
    for (let i = 0; i < 120 && g.s.phase === 'playing'; i++) g.tick(SIM_DT);
    expect(g.s.phase).toBe('final');
    expect(g.availableEndings()).toEqual({ 1: true, 2: false, 3: false });
    expect(g.chooseEnding(2)).toBe(false);
    g.s.story.keys = 3;
    expect(g.chooseEnding(2)).toBe(true);
    expect(g.s.phase).toBe('ended');
    expect(g.s.ending).toBe(2);
  });

  it('restores from the act checkpoint after a breach without rolling back the clock', () => {
    const g = game();
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    wait(g, 2);
    g.s.integrity = 0.001;
    g.s.overtime = true;
    g.tick(SIM_DT);
    expect(g.s.phase).toBe('breach');
    const t = g.s.t;
    expect(g.restoreCheckpoint()).toBe(true);
    expect(g.s.phase).toBe('playing');
    expect(g.s.integrity).toBeGreaterThanOrEqual(60);
    expect(g.s.t).toBe(t);
    expect(g.s.stats.restores).toBe(1);
  });
});

describe('economy', () => {
  it('refuses purchases it cannot afford and applies effects when it can', () => {
    const g = game();
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    g.s.funds = 0;
    expect(g.buy('freeze')).toBe(false);
    g.s.funds = 1_000;
    expect(g.buy('freeze')).toBe(true);
    expect(g.s.freeze.charges).toBe(1);
    expect(g.activateFreeze()).toBe(true);
    expect(g.d.detection).toBeGreaterThan(0);
  });

  it('caps levels per act so Act I cannot snowball', () => {
    const g = game();
    g.s.funds = 1e9;
    g.s.cleared = 500;
    let n = 0;
    while (g.buy('interns')) n++;
    expect(n).toBe(12);
  });

  it('makes speed costly: detection collapses when throughput exceeds scanner capacity', () => {
    const g = game();
    jumpTo(g, ACT2_AT + 1);
    g.decide(right(g.s.focus!));
    g.dismissMemo();
    g.s.graceT = 0;
    g.tick(SIM_DT);
    const slow = g.d.detection;
    g.s.upgrades.interns = 24;
    g.s.upgrades.lanes = 2;
    g.s.upgrades.autoblock = 5;
    g.tick(SIM_DT);
    expect(g.d.detection).toBeLessThan(slow * 0.6);
    expect(g.d.mimicRate).toBeGreaterThan(0);
  });
});

describe('determinism & saves', () => {
  it('replays identically from a seed with the same inputs', () => {
    const run = () => {
      const g = game(77);
      for (let i = 0; i < 400; i++) {
        if (g.s.focus) g.decide(i % 9 === 0 ? wrong(g.s.focus) : right(g.s.focus));
        if (g.s.funds > 5) g.buy('interns');
        g.tick(SIM_DT * 8);
      }
      return g.serialize();
    };
    expect(run()).toBe(run());
  });

  it('continues identically after a save/load round-trip', () => {
    const a = game(9);
    for (let i = 0; i < 200; i++) {
      if (a.s.focus) a.decide(right(a.s.focus));
      a.tick(SIM_DT * 6);
    }
    const b = new Game(JSON.parse(a.serialize()));
    for (let i = 0; i < 200; i++) {
      for (const g of [a, b]) {
        if (g.s.focus) g.decide(right(g.s.focus));
        g.tick(SIM_DT * 6);
      }
    }
    expect(b.serialize()).toBe(a.serialize());
  });
});
