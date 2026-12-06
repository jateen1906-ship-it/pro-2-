/**
 * Build-time image pipeline (run with `npm run optimize:images`).
 *  - design/source/*.png (Figma AI background plates, 1536×864) → public/bg/{name}-{1280,1920}.{webp,avif}
 *  - favicon.svg → PWA icons + apple-touch-icon
 *  - office-night plate + title lockup → public/og-default.jpg (1200×630 social card)
 * Outputs are committed so CI and Docker builds need no native image toolchain.
 */
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, '..', 'design', 'source');
const pub = join(root, 'public');
await mkdir(join(pub, 'bg'), { recursive: true });
await mkdir(join(pub, 'icons'), { recursive: true });

for (const file of (await readdir(src)).filter((f) => f.endsWith('.png'))) {
  const name = parse(file).name;
  for (const width of [1280, 1920]) {
    const base = sharp(join(src, file)).resize({ width, withoutEnlargement: false, kernel: 'lanczos3' });
    await base.clone().webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(join(pub, 'bg', `${name}-${width}.webp`));
    await base.clone().avif({ quality: 52, effort: 6 }).toFile(join(pub, 'bg', `${name}-${width}.avif`));
  }
  console.log('bg', name);
}

const svg = await readFile(join(pub, 'favicon.svg'));
for (const [out, size, pad] of [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
  ['maskable-512.png', 512, 0.18],
]) {
  const inner = Math.round(size * (1 - pad * 2));
  const icon = await sharp(svg, { density: 512 }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#07090D' } })
    .composite([{ input: icon, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(join(pub, 'icons', out));
}
console.log('icons');

const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#07090D" stop-opacity="0.92"/><stop offset="0.75" stop-color="#07090D" stop-opacity="0.35"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  <text x="72" y="150" font-family="Arial, sans-serif" font-weight="700" font-size="24" letter-spacing="4" fill="#5CF2B5">MURMUR TRUST &amp; SAFETY · NIGHT SHIFT</text>
  <text x="68" y="300" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="128" fill="#E8ECF5">QUEUE <tspan fill="#5CF2B5">ZERO</tspan></text>
  <text x="72" y="380" font-family="Arial, sans-serif" font-size="34" fill="#8D97AF">100,000 flagged posts. 6 hours. Some of them aren't human.</text>
  <text x="72" y="540" font-family="Courier New, monospace" font-weight="700" font-size="30" fill="#A78BFA">▮ play free in your browser</text>
</svg>`);
await sharp(join(src, 'office-night.png'))
  .resize(1200, 630, { fit: 'cover' })
  .modulate({ brightness: 0.7 })
  .composite([{ input: overlay }])
  .jpeg({ quality: 84, mozjpeg: true })
  .toFile(join(pub, 'og-default.jpg'));
console.log('og card');
