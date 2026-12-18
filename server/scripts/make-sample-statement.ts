import { writeFileSync } from 'node:fs';
import { generateSamplePdf } from '../src/sample.js';

const month = process.argv[2] ?? '2026-11';
const out = process.argv[3] ?? `sample-statement-${month}.pdf`;
writeFileSync(out, await generateSamplePdf(month));
console.log(`wrote ${out}`);
