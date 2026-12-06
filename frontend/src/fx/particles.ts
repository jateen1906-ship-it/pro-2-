/**
 * Confetti & debris particle system. Structure-of-arrays in typed arrays, fixed pool,
 * swap-remove on death, draws batched by colour — thousands of particles with zero GC churn.
 */
const MAX = 3000;

export interface Burst {
  count: number;
  colors: number[];
  speed?: [number, number];
  angle?: number;
  spread?: number;
  gravity?: number;
  life?: [number, number];
  size?: [number, number];
  drag?: number;
}

export class Particles {
  private x = new Float32Array(MAX);
  private y = new Float32Array(MAX);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private rot = new Float32Array(MAX);
  private vr = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private color = new Uint8Array(MAX);
  private count = 0;
  private ctx: CanvasRenderingContext2D | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  /** 0..1 multiplier from settings (reduced motion → fewer particles). */
  density = 1;
  palette: string[] = ['#5cf2b5', '#ff5470', '#a78bfa', '#ffb547', '#5cc8ff', '#e8ecf5'];

  attach(canvas: HTMLCanvasElement): void {
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.resize(canvas);
  }

  resize(canvas: HTMLCanvasElement): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    canvas.width = Math.round(this.w * this.dpr);
    canvas.height = Math.round(this.h * this.dpr);
  }

  get active(): number {
    return this.count;
  }

  emit(px: number, py: number, b: Burst): void {
    const n = Math.min(Math.round(b.count * this.density), MAX - this.count);
    const [s0, s1] = b.speed ?? [120, 520];
    const [l0, l1] = b.life ?? [0.6, 1.3];
    const [z0, z1] = b.size ?? [3, 7];
    const angle = b.angle ?? -Math.PI / 2;
    const spread = b.spread ?? Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const i = this.count++;
      const a = angle + (Math.random() - 0.5) * spread;
      const sp = s0 + Math.random() * (s1 - s0);
      this.x[i] = px;
      this.y[i] = py;
      this.vx[i] = Math.cos(a) * sp;
      this.vy[i] = Math.sin(a) * sp;
      this.maxLife[i] = this.life[i] = l0 + Math.random() * (l1 - l0);
      this.size[i] = z0 + Math.random() * (z1 - z0);
      this.rot[i] = Math.random() * Math.PI;
      this.vr[i] = (Math.random() - 0.5) * 18;
      this.grav[i] = b.gravity ?? 900;
      this.drag[i] = b.drag ?? 1.6;
      this.color[i] = b.colors[k % b.colors.length] ?? 0;
    }
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.count;
        this.x[i] = this.x[last];
        this.y[i] = this.y[last];
        this.vx[i] = this.vx[last];
        this.vy[i] = this.vy[last];
        this.life[i] = this.life[last];
        this.maxLife[i] = this.maxLife[last];
        this.size[i] = this.size[last];
        this.rot[i] = this.rot[last];
        this.vr[i] = this.vr[last];
        this.grav[i] = this.grav[last];
        this.drag[i] = this.drag[last];
        this.color[i] = this.color[last];
        continue;
      }
      const damp = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= damp;
      this.vy[i] = this.vy[i] * damp + this.grav[i] * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.rot[i] += this.vr[i] * dt;
      i++;
    }
  }

  draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.count === 0) return;
    for (let c = 0; c < this.palette.length; c++) {
      ctx.fillStyle = this.palette[c] as string;
      for (let i = 0; i < this.count; i++) {
        if (this.color[i] !== c) continue;
        const t = this.life[i] / this.maxLife[i];
        ctx.globalAlpha = t < 0.3 ? t / 0.3 : 1;
        const s = this.size[i];
        // Fake a 3D flip by squashing width with the rotation instead of a full transform.
        const w = s * Math.abs(Math.cos(this.rot[i])) + 0.6;
        ctx.fillRect(this.x[i] - w / 2, this.y[i] - s / 4, w, s / 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.count = 0;
  }
}

export const particles = new Particles();

/** Palette indices. */
export const C = { approve: 0, delete: 1, quarantine: 2, warning: 3, info: 4, white: 5 } as const;
