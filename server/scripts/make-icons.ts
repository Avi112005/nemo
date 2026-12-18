/**
 * Renders Nemo (same geometry as the in-app SVG character) into the app icon,
 * Android adaptive icon layers, splash image and favicon.
 * Usage: npx tsx scripts/make-icons.ts ../app/assets/images
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? '../app/assets/images';

const nemo = (opts: { sparkle?: boolean } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <defs>
    <radialGradient id="b" cx="38%" cy="28%" r="78%"><stop offset="0" stop-color="#B4F5EA"/><stop offset="0.38" stop-color="#6FE0CE"/><stop offset="0.78" stop-color="#3CCAB4"/><stop offset="1" stop-color="#25B29D"/></radialGradient>
    <linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5BD9C5"/><stop offset="1" stop-color="#2DBBA6"/></linearGradient>
    <radialGradient id="k" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FF8E99" stop-opacity="0.95"/><stop offset="1" stop-color="#FF8E99" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse cx="80" cy="174" rx="15" ry="10" fill="url(#l)"/>
  <ellipse cx="120" cy="174" rx="15" ry="10" fill="url(#l)"/>
  <path d="M 42 124 L 29 145" stroke="url(#l)" stroke-width="19" stroke-linecap="round"/>
  <path d="M 158 124 L 178 104" stroke="url(#l)" stroke-width="19" stroke-linecap="round"/>
  <ellipse cx="100" cy="110" rx="70" ry="64" fill="url(#b)"/>
  <path d="M 52 70 Q 70 46 104 44" stroke="#fff" stroke-opacity="0.55" stroke-width="9" stroke-linecap="round" fill="none"/>
  <ellipse cx="66" cy="66" rx="9" ry="5" fill="#fff" opacity="0.75" transform="rotate(-35 66 66)"/>
  <ellipse cx="57" cy="124" rx="15" ry="9.5" fill="url(#k)" opacity="0.8"/>
  <ellipse cx="143" cy="124" rx="15" ry="9.5" fill="url(#k)" opacity="0.8"/>
  <path d="M 66 80.5 Q 76 75.5 85 81" stroke="#2B4A45" stroke-width="4" stroke-linecap="round" fill="none"/>
  <path d="M 134 80.5 Q 124 75.5 115 81" stroke="#2B4A45" stroke-width="4" stroke-linecap="round" fill="none"/>
  <ellipse cx="76" cy="104" rx="11.5" ry="13.5" fill="#22171A"/>
  <ellipse cx="124" cy="104" rx="11.5" ry="13.5" fill="#22171A"/>
  <circle cx="72.5" cy="99" r="4" fill="#fff"/><circle cx="80" cy="108.5" r="1.8" fill="#fff"/>
  <circle cx="120.5" cy="99" r="4" fill="#fff"/><circle cx="128" cy="108.5" r="1.8" fill="#fff"/>
  <path d="M 88 128 Q 100 134 112 128 Q 100 141 88 128 Z" fill="#5B2330" stroke="#3A1C22" stroke-width="4" stroke-linejoin="round"/>
  ${opts.sparkle ? `<g stroke="#FFC53D" stroke-width="6" stroke-linecap="round"><path d="M 160 30 L 165 16"/><path d="M 172 42 L 186 32"/><path d="M 176 58 L 191 57"/></g>` : ''}
</svg>`;

async function render(file: string, size: number, opts: { bg?: string; scale: number; dy?: number; sparkle?: boolean; round?: boolean }) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, size, size);
    // soft sun glow behind Nemo, echoing the in-app backdrop
    const g = ctx.createRadialGradient(size * 0.72, size * 0.26, 0, size * 0.72, size * 0.26, size * 0.5);
    g.addColorStop(0, 'rgba(255,197,61,0.28)');
    g.addColorStop(1, 'rgba(255,197,61,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const img = await loadImage(Buffer.from(nemo({ sparkle: opts.sparkle })));
  const d = size * opts.scale;
  ctx.drawImage(img, (size - d) / 2, (size - d) / 2 + (opts.dy ?? 0) * size, d, d);
  writeFileSync(join(out, file), canvas.toBuffer('image/png'));
  console.log('wrote', file);
}

await render('icon.png', 1024, { bg: '#FBF6EE', scale: 0.82, dy: 0.01, sparkle: true });
await render('android-icon-foreground.png', 512, { scale: 0.6, dy: 0.01 });
await render('splash-icon.png', 512, { scale: 1, sparkle: true });
await render('favicon.png', 96, { bg: '#FBF6EE', scale: 0.95 });
{
  // flat cream background layer + white monochrome silhouette
  const c = createCanvas(512, 512);
  const x = c.getContext('2d');
  x.fillStyle = '#FBF6EE';
  x.fillRect(0, 0, 512, 512);
  writeFileSync(join(out, 'android-icon-background.png'), c.toBuffer('image/png'));
  const m = createCanvas(512, 512);
  const y = m.getContext('2d');
  y.fillStyle = '#000';
  y.beginPath();
  y.ellipse(256, 266, 128, 117, 0, 0, Math.PI * 2);
  y.fill();
  writeFileSync(join(out, 'android-icon-monochrome.png'), m.toBuffer('image/png'));
}
