/**
 * Translates game events into sound, confetti, screen shake and shader flashes.
 * Keeps all presentation side-effects out of the engine.
 */
import type { Game } from '../game/engine';
import type { GameEvent } from '../game/types';
import { onFrame } from '../store/loop';
import { store } from '../store/store';
import { audio } from './audio';
import { background } from './background';
import { C, particles } from './particles';

function rectOf(selector: string): DOMRect | null {
  const el = document.querySelector(selector);
  return el ? el.getBoundingClientRect() : null;
}

function center(selector: string): { x: number; y: number } | null {
  const r = rectOf(selector);
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

export function shake(): void {
  const s = store.settings;
  if (!s.screenShake || s.reduceMotion) return;
  const root = document.querySelector('.qz-app');
  if (!root) return;
  root.classList.remove('qz-shake');
  void (root as HTMLElement).offsetWidth;
  root.classList.add('qz-shake');
}

const VERDICT_COLOR = { approve: C.approve, delete: C.delete, quarantine: C.quarantine } as const;

function onEvent(e: GameEvent): void {
  switch (e.type) {
    case 'decision': {
      audio.play('key');
      const at = center('.qz-review__stage') ?? { x: innerWidth / 2, y: innerHeight / 2 };
      if (e.correct) {
        audio.play(e.verdict, { pitch: 0.96 + Math.random() * 0.08 });
        particles.emit(at.x, at.y, {
          count: Math.min(90, 16 + e.batch * 2),
          colors: [VERDICT_COLOR[e.verdict], C.white, VERDICT_COLOR[e.verdict]],
          speed: [180, 640],
          angle: e.verdict === 'approve' ? 0 : e.verdict === 'delete' ? Math.PI : -Math.PI / 2,
          spread: e.verdict === 'quarantine' ? Math.PI * 2 : Math.PI * 0.9,
        });
      } else {
        audio.play('error');
        shake();
      }
      break;
    }
    case 'combo':
      audio.play('combo', { pitch: 1 + e.mult * 0.06 });
      break;
    case 'purchase': {
      audio.play('purchase');
      const at = center('.qz-upgrades__funds');
      if (at) particles.emit(at.x, at.y, { count: 18, colors: [C.approve, C.warning], speed: [80, 260], life: [0.4, 0.8], gravity: 400 });
      break;
    }
    case 'denied':
      audio.play('denied');
      break;
    case 'signal':
      audio.play('signal', { pan: -0.5 });
      break;
    case 'caught': {
      audio.play('caught', { pitch: e.source === 'trap' ? 0.8 : 1, pan: e.source === 'focus' ? 0 : -0.5 });
      const at = e.source === 'focus' ? center('.qz-review__stage') : center('.qz-stream__canvas');
      if (at) particles.emit(at.x, at.y, { count: 40, colors: [C.quarantine, C.white], speed: [120, 420], gravity: -60, drag: 2.4 });
      break;
    }
    case 'escaped':
      audio.play('escape');
      background.flash = e.source === 'unseen' ? 0.35 : 0.7;
      if (e.source !== 'unseen') shake();
      break;
    case 'act':
      audio.play('act');
      shake();
      background.flash = 0.8;
      break;
    case 'memo':
    case 'note':
      audio.play('note');
      break;
    case 'shred': {
      audio.play('shred');
      const r = rectOf('.qz-stream__canvas');
      if (r) {
        for (let i = 0; i < 6; i++) {
          particles.emit(r.left + r.width * Math.random(), r.top + (r.height * i) / 6, {
            count: 45,
            colors: [C.delete, C.white, C.warning, C.approve],
            speed: [250, 900],
            angle: 0,
            spread: Math.PI * 0.8,
            size: [3, 9],
          });
        }
      }
      shake();
      break;
    }
    case 'freeze':
      audio.play('freeze');
      break;
    case 'purge': {
      audio.play('purge', { pitch: 0.9 + Math.random() * 0.2 });
      const at = center(`[data-node="${e.index}"]`);
      if (at) particles.emit(at.x, at.y, { count: 26, colors: [C.approve, C.white], speed: [100, 380] });
      break;
    }
    case 'node':
      if (e.state === 1) audio.play('infect');
      if (e.state === 2) background.flash = Math.max(background.flash, 0.25);
      break;
    case 'firewall':
      if (e.down) {
        audio.play('alarm');
        background.flash = 1;
        shake();
      }
      break;
    case 'shadow':
      if (e.phase === 'spawn') audio.play('whisper');
      if (e.phase === 'click') shake();
      break;
    case 'swap':
      if (e.on) audio.play('whisper');
      break;
    case 'breach':
      audio.play('escape');
      background.flash = 1;
      break;
    case 'overtime':
      audio.play('alarm');
      break;
    case 'story':
      audio.play(e.verdict === 'quarantine' ? 'caught' : 'whisper');
      break;
    case 'final':
    case 'ending':
      break;
  }
}

/** Ambient per-frame effects: stream confetti, drone intensity, random UI glitches, focus whispers. */
function frameFx(dt: number): void {
  const g = store.game;
  const playing = g !== null && store.ui.screen === 'game' && g.s.phase === 'playing' && !g.s.memo;
  particles.update(dt);
  particles.draw();
  if (!g) return;

  background.corruption = store.settings.reduceFlashing ? Math.min(0.2, g.d.corruption) : g.d.corruption;
  background.freeze += ((g.s.freeze.active > 0 ? 1 : 0) - background.freeze) * Math.min(1, dt * 6);

  if (!playing) return;
  const rate = g.d.clearRate;
  if (rate > 0 && Math.random() < Math.min(0.9, rate * dt * 0.35)) {
    const r = rectOf('.qz-stream__canvas');
    if (r) particles.emit(r.right - 8, r.top + Math.random() * r.height, { count: 2 + Math.floor(rate / 60), colors: [C.approve, C.delete, C.info], speed: [120, 420], angle: 0, spread: 1.2, life: [0.4, 0.9], size: [2, 5] });
  }

  glitchT -= dt;
  if (glitchT <= 0) {
    glitchT = 2 + Math.random() * (9 - g.d.tier * 1.6);
    if (g.d.tier >= 1 && !store.settings.reduceFlashing) {
      const nodes = document.querySelectorAll<HTMLElement>('[data-glitch]');
      const el = nodes[Math.floor(Math.random() * nodes.length)];
      if (el) {
        el.classList.add('is-glitch');
        setTimeout(() => el.classList.remove('is-glitch'), 460);
      }
    }
  }

  droneT -= dt;
  if (droneT <= 0) {
    droneT = 1;
    audio.setIntensity(g.s.act, g.d.corruption);
  }
}

let glitchT = 4;
let droneT = 0;
let lastFocus = -1;

export function attachFx(game: Game): () => void {
  const off = game.on((e) => {
    onEvent(e);
  });
  const offFocus = game.on((e) => {
    if (e.type === 'decision') {
      const f = game.s.focus;
      if (f && f.kind === 'mimic' && f.id !== lastFocus && Math.random() < 0.35) audio.play('whisper');
      lastFocus = f?.id ?? -1;
    }
  });
  return () => {
    off();
    offFocus();
  };
}

export function startFxLoop(): () => void {
  return onFrame(frameFx);
}
