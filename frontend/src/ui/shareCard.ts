/**
 * "It knew my name": a shareable portrait card (1080×1350, the feed size for TikTok, Instagram and X)
 * of a mimic post from the player's Dossier, rendered with their own resolved details. Shared with
 * the Web Share API where files are supported, otherwise downloaded with the caption copied.
 */
import { EXTERNAL_LINKS_ALLOWED } from '../net/ads';
import { SITE_URL } from '../net/api';
import { ITCH_PAGE, itchPage } from '../net/portal';
import { track } from '../net/telemetry';
import { resolveTokens } from './format';

const W = 1080;
const H = 1350;

export const canShareCards = (): boolean => EXTERNAL_LINKS_ALLOWED;

function gameUrl(): string {
  return __PORTAL__ ? (itchPage() ?? ITCH_PAGE) : SITE_URL;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = '#121722';
  ctx.strokeStyle = '#3a4258';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const dx of [-r * 0.36, r * 0.36]) {
    ctx.fillStyle = '#f4f4f6';
    ctx.beginPath();
    ctx.arc(x + dx, y, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#07090d';
    ctx.beginPath();
    ctx.arc(x + dx + r * 0.05, y + r * 0.04, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
}

async function render(body: string, family: string, player: string): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  await document.fonts.ready;

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b0f17');
  g.addColorStop(1, '#07090d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

  ctx.fillStyle = '#ff5470';
  ctx.font = '700 30px "JetBrains Mono Variable", monospace';
  ctx.fillText('● QUARANTINED · ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), 80, 120);

  ctx.fillStyle = '#e8ecf5';
  ctx.font = '700 64px "Space Grotesk Variable", sans-serif';
  ctx.fillText('This post knew', 80, 230);
  ctx.fillText('things about me.', 80, 305);

  // The post card
  const top = 380;
  const cardH = 600;
  ctx.fillStyle = '#0e1219';
  ctx.strokeStyle = 'rgba(167,139,250,0.75)';
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(167,139,250,0.45)';
  ctx.shadowBlur = 60;
  ctx.beginPath();
  ctx.roundRect(70, top, W - 140, cardH, 24);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();

  eyes(ctx, 160, top + 100, 52);
  ctx.fillStyle = '#e8ecf5';
  ctx.font = '700 36px "Inter Variable", sans-serif';
  ctx.fillText('user_unknown', 240, top + 90);
  ctx.fillStyle = '#545e77';
  ctx.font = '500 26px "JetBrains Mono Variable", monospace';
  ctx.fillText('joined tomorrow · in 3s', 240, top + 132);

  ctx.fillStyle = '#e8ecf5';
  ctx.font = '500 44px "Inter Variable", sans-serif';
  const lines = wrap(ctx, body, W - 260).slice(0, 7);
  lines.forEach((l, i) => ctx.fillText(l, 120, top + 230 + i * 60));

  ctx.fillStyle = '#a78bfa';
  ctx.font = '700 26px "JetBrains Mono Variable", monospace';
  ctx.fillText(`MIMIC · ${family.toUpperCase()}`, 120, top + cardH - 50);

  // Footer
  ctx.fillStyle = '#8d97af';
  ctx.font = '500 30px "Inter Variable", sans-serif';
  ctx.fillText(`Filed by ${player} in`, 80, 1110);
  ctx.fillStyle = '#e8ecf5';
  ctx.font = '700 78px "Space Grotesk Variable", sans-serif';
  ctx.fillText('QUEUE', 80, 1195);
  ctx.fillStyle = '#5cf2b5';
  ctx.fillText('ZERO', 80 + ctx.measureText('QUEUE ').width, 1195);
  ctx.fillStyle = '#8d97af';
  ctx.font = '500 28px "JetBrains Mono Variable", monospace';
  ctx.fillText(`free in your browser · ${gameUrl().replace(/^https?:\/\//, '')}`, 80, 1260);

  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Share (or download) a card for a filed specimen. Returns what happened, for the UI's toast. */
export async function shareSpecimen(text: string, family: string, player: string): Promise<'shared' | 'downloaded' | 'failed'> {
  const body = resolveTokens(text, 0);
  const blob = await render(body, family, player);
  if (!blob) return 'failed';
  const url = gameUrl();
  const caption = `A post in QUEUE ZERO said: “${body}” It knew. Play free: ${url}`;
  const file = new File([blob], 'queue-zero-mimic.png', { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: caption, title: 'QUEUE ZERO' });
      track('share', { kind: 'specimen', via: 'native' });
      return 'shared';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'failed';
    /* unsupported: fall back to a download */
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'queue-zero-mimic.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  try {
    await navigator.clipboard.writeText(caption);
  } catch {
    /* clipboard can be blocked in iframes */
  }
  track('share', { kind: 'specimen', via: 'download' });
  return 'downloaded';
}
