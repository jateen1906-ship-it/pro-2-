/**
 * WebGL2 background: the Figma-generated office plates (night / breach / murmuration) rendered
 * through a single fragment shader — slow parallax, scanlines, film grain, vignette, and
 * corruption-driven chromatic aberration and glitch bands. Runs at reduced resolution and
 * ~30 fps; falls back to a CSS background image when WebGL2 is unavailable.
 */
const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
uniform vec2 uRes;
uniform vec2 uSizeA;
uniform vec2 uSizeB;
uniform float uTime;
uniform float uCorrupt;
uniform float uFlash;
uniform float uFreeze;
uniform vec2 uMouse;
uniform float uDim;
uniform float uMotion;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec2 cover(vec2 uv, vec2 size) {
  float rs = uRes.x / uRes.y;
  float ri = size.x / size.y;
  vec2 scale = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
  return (uv - 0.5) * scale * 0.94 + 0.5;
}

vec3 sampleRgb(sampler2D tex, vec2 uv, float ca) {
  return vec3(texture(tex, uv + vec2(ca, 0.0)).r, texture(tex, uv).g, texture(tex, uv - vec2(ca, 0.0)).b);
}

void main() {
  vec2 uv = vUv;
  vec2 drift = ((uMouse - 0.5) * 0.014 + vec2(sin(uTime * 0.05), cos(uTime * 0.041)) * 0.004) * uMotion;
  float row = floor(uv.y * 48.0);
  float band = step(1.0 - uCorrupt * 0.12, hash(vec2(row, floor(uTime * 9.0))));
  float shift = band * (hash(vec2(uTime, row)) - 0.5) * 0.08 * uCorrupt * uMotion;
  float ca = (0.0012 + uCorrupt * uCorrupt * 0.009) * uMotion;

  vec3 a = sampleRgb(uA, cover(uv + drift + vec2(shift, 0.0), uSizeA), ca);
  vec3 b = sampleRgb(uB, cover(uv + drift + vec2(shift, 0.0), uSizeB), ca);
  vec3 col = mix(a, b, uMix);

  // Rain on the window: thin bright streaks drifting down.
  float streak = step(0.9985, hash(vec2(floor(uv.x * 320.0), floor(uv.y * 6.0 - uTime * 1.6)))) * 0.25 * uMotion;
  col += streak * vec3(0.55, 0.65, 0.8);

  float scan = 0.94 + 0.06 * sin(uv.y * uRes.y * 1.4 + uTime * 2.0);
  float grain = (hash(uv * uRes + fract(uTime) * 91.0) - 0.5) * (0.06 + uCorrupt * 0.05);
  col = col * scan + grain;

  float vig = smoothstep(1.15, 0.25, length((uv - 0.5) * vec2(1.25, 1.0)));
  col *= mix(0.35, 1.0, vig) * uDim;

  col = mix(col, col * vec3(0.55, 0.85, 1.25), uFreeze * 0.6);
  col += uFlash * vec3(0.45, 0.04, 0.08);
  outColor = vec4(col, 1.0);
}`;

export type Plate = 'night' | 'breach' | 'murmuration';

const PLATE_FILES: Record<Plate, string> = {
  night: 'bg/office-night',
  breach: 'bg/office-breach',
  murmuration: 'bg/murmuration',
};

function pickSource(base: string): string {
  const big = window.innerWidth * Math.min(2, window.devicePixelRatio || 1) > 1400;
  return `${import.meta.env.BASE_URL}${base}-${big ? '1920' : '1280'}.webp`;
}

export class Background {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private textures = new Map<Plate, { tex: WebGLTexture; w: number; h: number }>();
  private loading = new Set<Plate>();
  private plateA: Plate = 'night';
  private plateB: Plate = 'night';
  private current: Plate = 'night';
  private mix = 0;
  private time = 0;
  private skip = false;
  private mouse = { x: 0.5, y: 0.5 };
  corruption = 0;
  flash = 0;
  freeze = 0;
  dim = 0.62;
  motion = 1;
  supported = false;

  attach(canvas: HTMLCanvasElement): boolean {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) return false;
    const program = this.compile(gl);
    if (!program) return false;
    this.gl = gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);
    for (const name of ['uA', 'uB', 'uMix', 'uRes', 'uSizeA', 'uSizeB', 'uTime', 'uCorrupt', 'uFlash', 'uFreeze', 'uMouse', 'uDim', 'uMotion']) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(this.uniforms.uA ?? null, 0);
    gl.uniform1i(this.uniforms.uB ?? null, 1);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.supported = false;
    });
    window.addEventListener('pointermove', (e) => {
      this.mouse.x = e.clientX / window.innerWidth;
      this.mouse.y = e.clientY / window.innerHeight;
    }, { passive: true });
    this.resize();
    this.supported = true;
    void this.load('night');
    return true;
  }

  private compile(gl: WebGL2RenderingContext): WebGLProgram | null {
    const make = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('[qz] shader', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = make(gl.VERTEX_SHADER, VERT);
    const fs = make(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return p;
  }

  resize(): void {
    if (!this.canvas || !this.gl) return;
    const scale = 0.6 * Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(320, Math.round(window.innerWidth * scale));
    this.canvas.height = Math.max(180, Math.round(window.innerHeight * scale));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  async load(plate: Plate): Promise<void> {
    if (!this.gl || this.textures.has(plate) || this.loading.has(plate)) return;
    this.loading.add(plate);
    try {
      const res = await fetch(pickSource(PLATE_FILES[plate]));
      const bitmap = await createImageBitmap(await res.blob());
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      this.textures.set(plate, { tex, w: bitmap.width, h: bitmap.height });
      bitmap.close();
    } catch (err) {
      console.warn('[qz] background', plate, err);
    } finally {
      this.loading.delete(plate);
    }
  }

  /** Cross-fade to a plate (preloads it first). */
  show(plate: Plate): void {
    if (plate === this.current) return;
    this.current = plate;
    void this.load(plate).then(() => {
      if (this.current !== plate || !this.textures.has(plate)) return;
      this.plateA = this.mix >= 0.5 ? this.plateB : this.plateA;
      this.plateB = plate;
      this.mix = 0;
    });
  }

  preload(plate: Plate): void {
    void this.load(plate);
  }

  render(dt: number): void {
    const gl = this.gl;
    if (!gl || !this.supported) return;
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / 1.6);
    // ~30 fps is plenty for a background plate.
    this.skip = !this.skip;
    if (this.skip && this.flash <= 0) return;
    const a = this.textures.get(this.plateA) ?? this.textures.get(this.plateB);
    const b = this.textures.get(this.plateB) ?? a;
    if (!a || !b) return;
    const u = this.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, a.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, b.tex);
    gl.uniform1f(u.uMix ?? null, this.mix);
    gl.uniform2f(u.uRes ?? null, this.canvas!.width, this.canvas!.height);
    gl.uniform2f(u.uSizeA ?? null, a.w, a.h);
    gl.uniform2f(u.uSizeB ?? null, b.w, b.h);
    gl.uniform1f(u.uTime ?? null, this.time);
    gl.uniform1f(u.uCorrupt ?? null, this.corruption);
    gl.uniform1f(u.uFlash ?? null, this.flash);
    gl.uniform1f(u.uFreeze ?? null, this.freeze);
    gl.uniform2f(u.uMouse ?? null, this.mouse.x, this.mouse.y);
    gl.uniform1f(u.uDim ?? null, this.dim);
    gl.uniform1f(u.uMotion ?? null, this.motion);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export const background = new Background();
