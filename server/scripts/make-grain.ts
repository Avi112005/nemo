/** Tiny tileable paper-grain texture (very low alpha speckle) for a printed, tactile feel. */
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
const S = 180;
const c = createCanvas(S, S);
const x = c.getContext('2d');
const img = x.createImageData(S, S);
let seed = 7;
const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < S * S; i++) {
  const v = r();
  const dark = v < 0.5;
  img.data[i * 4] = dark ? 60 : 255;
  img.data[i * 4 + 1] = dark ? 40 : 250;
  img.data[i * 4 + 2] = dark ? 10 : 240;
  img.data[i * 4 + 3] = Math.round(r() * (dark ? 22 : 16));
}
x.putImageData(img, 0, 0);
writeFileSync(process.argv[2] ?? 'grain.png', c.toBuffer('image/png'));
console.log('ok');
