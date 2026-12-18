/** Notebook dot-grid tile for the chat background (very faint). */
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
const S = 44; // 22pt grid at 2x
const c = createCanvas(S, S);
const x = c.getContext('2d');
x.fillStyle = 'rgba(20,33,31,0.10)';
x.beginPath();
x.arc(S / 2, S / 2, 1.6, 0, Math.PI * 2);
x.fill();
writeFileSync(process.argv[2] ?? 'dots.png', c.toBuffer('image/png'));
console.log('ok');
