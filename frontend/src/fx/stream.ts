/**
 * Canvas renderer for the AUTO-MOD STREAM panel. Rows rush upward at a speed proportional to
 * throughput; flagged SIGNAL rows pin in place (normal traffic flows underneath) until the player
 * quarantines them or they slip through.
 */
import type { Signal } from '../game/types';

export interface StreamView {
  clearRate: number;
  signals: Signal[];
  frozen: boolean;
  act: number;
  autoblock: boolean;
  baseId: number;
}

const ROW = 44;
const GAP = 8;

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

export class StreamRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private offset = 0;
  private time = 0;
  private slots = new Map<number, number>();
  private colors = { raised: '', border: '', text: '', muted: '', quarantine: '', delete: '', info: '', approve: '' };
  private theme = '';

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  detach(): void {
    this.canvas = null;
    this.ctx = null;
  }

  resize(): void {
    const c = this.canvas;
    if (!c) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = c.clientWidth;
    this.h = c.clientHeight;
    c.width = Math.max(1, Math.round(this.w * this.dpr));
    c.height = Math.max(1, Math.round(this.h * this.dpr));
  }

  private refreshColors(): void {
    const theme = document.documentElement.dataset.theme ?? 'night';
    if (theme === this.theme) return;
    this.theme = theme;
    this.colors = {
      raised: cssVar('--qz-bg-raised'),
      border: cssVar('--qz-border-subtle'),
      text: cssVar('--qz-text-secondary'),
      muted: cssVar('--qz-text-muted'),
      quarantine: cssVar('--qz-accent-quarantine'),
      delete: cssVar('--qz-accent-delete'),
      info: cssVar('--qz-accent-info'),
      approve: cssVar('--qz-accent-approve'),
    };
  }

  get rows(): number {
    return Math.max(1, Math.floor((this.h + GAP) / ROW));
  }

  /** Which signal (if any) sits under a point in CSS pixels. */
  hitTest(_x: number, y: number): number | null {
    const slot = Math.floor(y / ROW);
    for (const [id, s] of this.slots) if (s === slot) return id;
    return null;
  }

  /** Centre of a signal row in canvas-local CSS pixels (for particle bursts). */
  slotCenter(id: number): { x: number; y: number } | null {
    const s = this.slots.get(id);
    if (s === undefined) return null;
    return { x: this.w / 2, y: s * ROW + (ROW - GAP) / 2 };
  }

  private assignSlots(signals: Signal[]): void {
    const live = new Set(signals.map((s) => s.id));
    for (const id of this.slots.keys()) if (!live.has(id)) this.slots.delete(id);
    const n = this.rows;
    const used = new Set(this.slots.values());
    for (const sig of signals) {
      if (this.slots.has(sig.id)) continue;
      let slot = (sig.id * 3 + sig.lane) % n;
      for (let k = 0; k < n && used.has(slot); k++) slot = (slot + 1) % n;
      if (used.has(slot)) continue;
      used.add(slot);
      this.slots.set(sig.id, slot);
    }
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx!;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  render(dt: number, view: StreamView): void {
    const ctx = this.ctx;
    if (!ctx || this.w === 0) return;
    this.refreshColors();
    this.time += dt;
    const c = this.colors;
    const speed = view.clearRate > 0 ? Math.min(720, 26 + view.clearRate * 2.4) * (view.frozen ? 0.2 : 1) : 0;
    this.offset += speed * dt;
    this.assignSlots(view.signals);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const n = this.rows;
    const first = Math.floor(this.offset / ROW);
    const frac = this.offset - first * ROW;
    const pinned = new Set(this.slots.values());
    const glitch = view.act >= 3;

    ctx.font = '600 11px "JetBrains Mono Variable", ui-monospace, monospace';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= n; i++) {
      const k = first + i;
      const y = i * ROW - frac;
      const slotUnder = Math.round(y / ROW);
      if (pinned.has(slotUnder) && Math.abs(y - slotUnder * ROW) < ROW * 0.5) continue;
      const r = hash(k);
      const jitter = glitch && hash(k + Math.floor(this.time * 6)) > 0.93 ? (hash(k * 7) - 0.5) * 18 : 0;
      const x = jitter;
      const h = ROW - GAP;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = c.raised;
      this.roundRect(x, y, this.w, h, 10);
      ctx.fill();
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;

      const hue = Math.floor(r * 360);
      ctx.fillStyle = glitch ? `hsl(${hue % 30 + 345} 55% 45%)` : `hsl(${hue} 45% 48%)`;
      ctx.beginPath();
      ctx.arc(x + 20, y + h / 2, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.text;
      ctx.globalAlpha = 0.55;
      this.roundRect(x + 38, y + h / 2 - 7, 60 + r * 70, 4, 2);
      ctx.fill();
      ctx.globalAlpha = 0.3;
      this.roundRect(x + 38, y + h / 2 + 3, 36 + hash(k + 1) * 50, 4, 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      const spam = view.autoblock && r < 0.42;
      if (spam) {
        ctx.fillStyle = c.delete;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x + 36, y + h / 2 - 0.5, Math.min(150, this.w - 120), 1.5);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = spam ? c.delete : c.muted;
      ctx.textAlign = 'right';
      ctx.fillText(spam ? 'BLOCKED' : `#${view.baseId + (k % 9000)}`, x + this.w - 12, y + h / 2 + 1);
      ctx.textAlign = 'left';
    }

    // Pinned SIGNAL rows on top.
    for (const sig of view.signals) {
      const slot = this.slots.get(sig.id);
      if (slot === undefined) continue;
      const y = slot * ROW;
      const h = ROW - GAP;
      const urgency = 1 - sig.ttl / sig.ttlMax;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * (6 + urgency * 10));
      ctx.save();
      ctx.shadowColor = c.quarantine;
      ctx.shadowBlur = 12 + pulse * 10;
      ctx.fillStyle = c.raised;
      this.roundRect(1, y, this.w - 2, h, 10);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = c.quarantine;
      ctx.lineWidth = 1.5;
      this.roundRect(1, y, this.w - 2, h, 10);
      ctx.stroke();

      ctx.fillStyle = c.quarantine;
      ctx.beginPath();
      ctx.arc(20, y + h / 2, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.text;
      ctx.globalAlpha = 0.7;
      ctx.fillText(sig.label, 38, y + h / 2 + 1);
      ctx.globalAlpha = 1;

      const pillW = 62;
      ctx.globalAlpha = 0.22 + pulse * 0.2;
      ctx.fillStyle = c.quarantine;
      this.roundRect(this.w - pillW - 10, y + h / 2 - 10, pillW, 20, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.quarantine;
      ctx.textAlign = 'center';
      ctx.fillText('SIGNAL', this.w - pillW / 2 - 10, y + h / 2 + 1);
      ctx.textAlign = 'left';

      ctx.fillStyle = urgency > 0.7 ? c.delete : c.quarantine;
      ctx.fillRect(8, y + h - 3, (this.w - 16) * (sig.ttl / sig.ttlMax), 2);
    }
  }
}
