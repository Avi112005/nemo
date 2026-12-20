import { extractText, getDocumentProxy, renderPageAsImage } from 'unpdf';
import { chatJson } from './llm.js';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES, INCOME_CATEGORIES, guessCategory, isValidCategory } from './categories.js';
import { clean, isRealDate } from './validate.js';

export interface ParsedTx {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  confidence: 'high' | 'low';
  include: boolean;
  duplicate?: boolean; // already recorded, so left out unless the user says otherwise
}

export interface ParsedStatement {
  bank: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  currency: string | null;
  transactions: ParsedTx[];
  balanceCheck: { ok: boolean; expected: number; got: number } | null;
  method: 'ai' | 'rules';
}

export class StatementError extends Error {
  constructor(
    public code: 'not_pdf' | 'password' | 'scanned' | 'no_transactions' | 'too_large' | 'corrupt',
    message: string,
  ) {
    super(message);
  }
}

const MAX_BYTES = 10 * 1024 * 1024;

export async function readPdf(buf: Uint8Array) {
  if (buf.byteLength > MAX_BYTES) throw new StatementError('too_large', 'That file is over 10 MB. Try exporting just the latest month.');
  if (!(buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46))
    throw new StatementError('not_pdf', "That doesn't look like a PDF. Download your statement as a PDF from your bank's app or net banking.");
  let pdf;
  try {
    pdf = await getDocumentProxy(buf.slice());
  } catch (e: any) {
    if (e?.name === 'PasswordException' || /password/i.test(e?.message))
      throw new StatementError('password', 'This statement is password-protected. Open it once, save a copy without a password, and upload that.');
    throw new StatementError('corrupt', "We couldn't open this PDF — it may be damaged. Try downloading it again.");
  }
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = (text as string[]).map(clean); // a PDF is untrusted input too
  const chars = pages.join('').replace(/\s/g, '').length;
  if (chars < 80)
    throw new StatementError('scanned', 'This PDF looks like a scanned image, so there is no text to read. Use the digital statement from your bank, or add details manually.');

  let preview: string | null = null;
  try {
    const img = await renderPageAsImage(buf.slice(), 1, { canvasImport: () => import('@napi-rs/canvas'), scale: 0.8 });
    preview = `data:image/png;base64,${Buffer.from(img).toString('base64')}`;
  } catch (e) {
    console.warn('[statement] preview render failed', (e as Error).message);
  }
  return { pages, totalPages, preview };
}

// ---------------------------------------------------------------- date / number helpers

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

export function parseDate(s: string): string | null {
  s = s.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) return ymd(year(m[3]), +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3,4})[A-Za-z]*[\s\-,]*(\d{2,4})$/);
  if (m && MONTHS[m[2].toLowerCase()]) return ymd(year(m[3]), MONTHS[m[2].toLowerCase()], +m[1]);
  m = s.match(/^([A-Za-z]{3,4})[A-Za-z]*\s(\d{1,2}),?\s(\d{4})$/);
  if (m && MONTHS[m[1].toLowerCase()]) return ymd(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}
const year = (y: string) => (y.length === 2 ? 2000 + +y : +y);
function ymd(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const s = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isRealDate(s) ? s : null;
}
const num = (s: string) => Number(s.replace(/[,\s₹$£€]/g, ''));

// ---------------------------------------------------------------- rule parser

const DATE_RE = /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-][A-Za-z]{3,9}[\s\-,]*\d{2,4})\b/;
const AMT_RE = /-?[\d,]+\.\d{2}(?:\s?(?:Cr|Dr|CR|DR))?/g;

/**
 * Generic, bank-agnostic parser: finds lines that start with a date and end with
 * amounts. When a running balance is present, the direction of each transaction
 * is inferred from the balance delta, which is far more reliable than column
 * positions in extracted PDF text.
 */
export function ruleParse(pages: string[]): Omit<ParsedStatement, 'balanceCheck' | 'method'> {
  const lines = pages.join('\n').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim());
  const txs: ParsedTx[] = [];
  let opening: number | null = null;
  let closing: number | null = null;
  let prevBal: number | null = null;
  for (const line of lines) {
    const ob = line.match(/opening balance[:\s]*(?:₹|rs\.?|inr)?\s*([\d,]+\.\d{2})/i);
    if (ob) {
      opening = num(ob[1]);
      prevBal = opening;
      continue;
    }
    const cb = line.match(/closing balance[:\s]*(?:₹|rs\.?|inr)?\s*([\d,]+\.\d{2})/i);
    if (cb) closing = num(cb[1]);
    const dm = line.match(DATE_RE);
    if (!dm) continue;
    const date = parseDate(dm[1]);
    if (!date) continue;
    const amounts = line.match(AMT_RE);
    if (!amounts?.length) continue;
    let rest = line.slice(dm[0].length);
    // Strip a second (value) date if present.
    rest = rest.replace(DATE_RE, '').trim();
    const firstAmtIdx = rest.search(/-?[\d,]+\.\d{2}/);
    let description = (firstAmtIdx > 0 ? rest.slice(0, firstAmtIdx) : rest).replace(/\s+/g, ' ').trim();
    description = description.replace(/\b(?:ref|chq)\s*no\.?\s*\S+$/i, '').trim() || 'Transaction';

    let amount: number;
    let type: 'income' | 'expense';
    const crdr = amounts[0].match(/(cr|dr)$/i);
    if (amounts.length >= 2) {
      const bal = num(amounts[amounts.length - 1].replace(/(cr|dr)$/i, ''));
      const amt = Math.abs(num(amounts[amounts.length - 2].replace(/(cr|dr)$/i, '')));
      if (prevBal != null) {
        type = bal >= prevBal ? 'income' : 'expense';
        amount = Math.abs(bal - prevBal) > 0.001 ? Math.round(Math.abs(bal - prevBal) * 100) / 100 : amt;
      } else {
        type = crdr?.[1].toLowerCase() === 'cr' ? 'income' : guessDirection(description);
        amount = amt;
      }
      prevBal = bal;
    } else {
      const raw = amounts[0];
      amount = Math.abs(num(raw.replace(/(cr|dr)$/i, '')));
      type = /cr$/i.test(raw) ? 'income' : /dr$/i.test(raw) || raw.startsWith('-') ? 'expense' : guessDirection(description);
    }
    if (!amount) continue;
    txs.push({
      id: `p${txs.length}`,
      date,
      description: tidy(description),
      amount,
      type,
      category: guessCategory(description, type),
      confidence: guessCategory(description, type).startsWith('other') ? 'low' : 'high',
      include: true,
    });
  }
  if (closing == null && prevBal != null && txs.length) closing = prevBal;
  const dates = txs.map((t) => t.date).sort();
  const bankM = pages[0]?.match(/([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?\s(?:Bank|BANK))/);
  return {
    bank: bankM?.[1] ?? null,
    periodStart: dates[0] ?? null,
    periodEnd: dates[dates.length - 1] ?? null,
    openingBalance: opening,
    closingBalance: closing,
    currency: /₹|INR|Rs\.?/i.test(pages[0] ?? '') ? 'INR' : null,
    transactions: txs,
  };
}

function guessDirection(desc: string): 'income' | 'expense' {
  return /salary|credit|refund|interest|neft cr|imps cr|received|deposit|cashback/i.test(desc) ? 'income' : 'expense';
}

function tidy(desc: string) {
  // "UPI/SWIGGY/9839/ref" → "Swiggy"-ish readable descriptions.
  const ACRONYMS = new Set(['HDFC', 'SBI', 'ICICI', 'EMI', 'PVR', 'ATM', 'LIC', 'IRCTC', 'BESCOM', 'KFC', 'IOCL', 'HPCL', 'BPCL', 'DTH', 'SIP', 'USA', 'UK']);
  let d = desc
    .replace(/^(UPI|POS|NEFT|IMPS|ACH|ECS|NACH|ATM|BIL|MMT)[\/\-\s:]+/i, '')
    .replace(/^(CR|DR)[\-\s]+/i, '')
    .replace(/[\/_|]+/g, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\b(order|ref|txn|acct|inv|chq)\s*(no\.?)?\s*#?\s*\d+\b/gi, ' ')
    .replace(/\s\d{5,}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  d = d
    .split(' ')
    .map((w) => (w.length >= 3 && w === w.toUpperCase() && /[A-Z]/.test(w) && !ACRONYMS.has(w) ? w[0] + w.slice(1).toLowerCase() : w))
    .join(' ')
    .replace(/\s?-\s?(salary)/i, ' · Salary');
  return (d || desc).slice(0, 80);
}

// ---------------------------------------------------------------- AI parser

const AI_SYSTEM = `You extract transactions from bank statement text. Return strict JSON:
{"bank": string|null, "currency": "INR"|"USD"|"GBP"|"EUR"|null, "openingBalance": number|null, "closingBalance": number|null,
 "transactions": [{"date":"YYYY-MM-DD","description":"short readable merchant/payee, e.g. 'Swiggy' or 'Salary — Acme Corp'","amount": positive number,"type":"income"|"expense","category": one of ${JSON.stringify([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])}}]}
Rules: include every transaction row exactly once; never invent rows; amounts are positive; type from debit/credit columns or balance change; skip opening/closing balance rows and totals. Categories: rent→housing, food delivery/restaurants→dining, supermarkets→groceries, cabs/fuel/metro→transport, electricity/phone/internet→bills, streaming/software→subscriptions, EMI/loan→debt, salary→salary.`;

/** The most one upload may cost, in ~10k-character units. Roughly a year of statements. */
const MAX_AI_UNITS = 12;

/** Chunk by pages (~9k chars each) so long statements work within context. */
function chunkPages(pages: string[]) {
  const chunks: string[] = [];
  let cur = '';
  for (const p of pages) {
    if ((cur + p).length > 9000 && cur) {
      chunks.push(cur);
      cur = '';
    }
    cur += `\n--- page ---\n${p}`;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function aiParse(chunks: string[]): Promise<Omit<ParsedStatement, 'balanceCheck' | 'method'>> {
  const results = await Promise.all(chunks.map((c) => chatJson(AI_SYSTEM, c, { maxTokens: 8000 })));
  const first = results[0] ?? {};
  const txs: ParsedTx[] = [];
  for (const r of results)
    for (const t of r.transactions ?? []) {
      const date = parseDate(String(t.date));
      const amount = Math.abs(Number(t.amount));
      if (!date || !amount) continue;
      const type = t.type === 'income' ? 'income' : 'expense';
      const category = isValidCategory(t.category, type) ? t.category : guessCategory(t.description, type);
      txs.push({ id: `p${txs.length}`, date, description: clean(String(t.description ?? '')).trim().slice(0, 80) || 'Transaction', amount, type, category, confidence: category.startsWith('other') ? 'low' : 'high', include: true });
    }
  const dates = txs.map((t) => t.date).sort();
  return {
    bank: typeof first.bank === 'string' ? clean(first.bank).trim().slice(0, 60) || null : null,
    currency: first.currency ?? null,
    openingBalance: numOrNull(first.openingBalance),
    closingBalance: numOrNull(results[results.length - 1]?.closingBalance),
    periodStart: dates[0] ?? null,
    periodEnd: dates[dates.length - 1] ?? null,
    transactions: txs,
  };
}

/** `mayUseAi` is asked only when the rules weren't enough, with what the AI pass would cost. */
export async function parseStatement(pages: string[], mayUseAi: (units: number) => Promise<boolean>): Promise<ParsedStatement> {
  const rules = ruleParse(pages);
  let parsed = rules;
  let method: 'ai' | 'rules' = 'rules';
  const rulesCheck = check(rules);
  // Rules first: if they reconcile against the printed balances, they're exact.
  // Otherwise ask the model, and keep whichever reconciles better.
  const chunks = rulesCheck?.ok && rules.transactions.length >= 3 ? [] : chunkPages(pages);
  // Counted by size, not by chunk: one crafted page can hold a book's worth of text.
  const units = chunks.reduce((s, c) => s + Math.ceil(c.length / 10_000), 0);
  if (units && units <= MAX_AI_UNITS && (await mayUseAi(units))) {
    try {
      const ai = await aiParse(chunks);
      const aiCheck = check(ai);
      if (ai.transactions.length && (aiCheck?.ok || !rulesCheck?.ok || ai.transactions.length > rules.transactions.length)) {
        parsed = { ...ai, openingBalance: ai.openingBalance ?? rules.openingBalance, closingBalance: ai.closingBalance ?? rules.closingBalance };
        method = 'ai';
      }
    } catch (e) {
      console.warn('[statement] AI parse failed, using rules', (e as Error).message);
    }
  }
  if (!parsed.transactions.length)
    throw new StatementError('no_transactions', "We read the document but couldn't find any transactions in it. Is this the transaction statement (not a summary page)?");
  return { ...parsed, balanceCheck: check(parsed), method };
}

function check(p: Omit<ParsedStatement, 'balanceCheck' | 'method'>) {
  if (p.openingBalance == null || p.closingBalance == null) return null;
  const net = p.transactions.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
  const expected = Math.round((p.closingBalance - p.openingBalance) * 100) / 100;
  const got = Math.round(net * 100) / 100;
  return { ok: Math.abs(expected - got) < 1, expected, got };
}

/**
 * Flags rows the user already has, matching on date, direction and amount. Descriptions
 * are ignored: the same payment reads differently when typed by hand or parsed by the AI.
 * Each recorded row cancels one statement row, so two real ₹300 orders in a day both survive.
 */
export function markDuplicates(txs: ParsedTx[], existing: { date: string; amount: number; type: string }[]): ParsedTx[] {
  const key = (t: { date: string; amount: number; type: string }) => `${t.date}|${t.type}|${Math.round(t.amount * 100)}`;
  const have = new Map<string, number>();
  for (const t of existing) have.set(key(t), (have.get(key(t)) ?? 0) + 1);
  return txs.map((t) => {
    const n = have.get(key(t)) ?? 0;
    if (!n) return t;
    have.set(key(t), n - 1);
    return { ...t, duplicate: true, include: false };
  });
}

export function summarise(txs: Pick<ParsedTx, 'amount' | 'type' | 'category' | 'description' | 'include'>[]) {
  const inc = txs.filter((t) => t.include && t.type === 'income');
  const exp = txs.filter((t) => t.include && t.type === 'expense');
  const byCat = new Map<string, number>();
  for (const t of exp) byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
  const salary = inc.filter((t) => t.category === 'salary').sort((a, b) => b.amount - a.amount)[0];
  return {
    income: Math.round(inc.reduce((s, t) => s + t.amount, 0)),
    expenses: Math.round(exp.reduce((s, t) => s + t.amount, 0)),
    count: txs.filter((t) => t.include).length,
    topCategories: [...byCat.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, amount]) => ({ category, label: CATEGORY_LABEL[category] ?? category, amount: Math.round(amount) })),
    subscriptions: exp.filter((t) => t.category === 'subscriptions').length,
    detectedSalary: salary ? { amount: salary.amount, description: salary.description } : null,
  };
}
