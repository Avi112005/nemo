import { z } from 'zod';
import { EXPENSE_CATEGORIES } from './categories.js';

/**
 * Every value a client can save passes through here.
 *
 * SQL: values are only ever bound parameters, never part of the query text, so there is
 * nothing to escape. HTML is deliberately not escaped on the way in either: "M&S <3" is a
 * fine thing to save, and the app draws text, not HTML. If an HTML page or email is ever
 * added, escape there, at the point of output.
 */

/** Drops what never belongs in text: control characters, broken emoji halves, and marks that reverse how text reads. */
export const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]|\p{Surrogate}/gu, '');

/** One line of text. */
export const line = (max: number) =>
  z
    .string()
    .transform((s) => clean(s).replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));
/** Text that may span lines. */
export const prose = (max: number) =>
  z
    .string()
    .transform((s) => clean(s).trim())
    .pipe(z.string().min(1).max(max));

export const isRealDate = (s: string) => {
  if (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s); // 31 Feb rolls over, so it won't match
};
export const date = z.string().refine(isRealDate, 'Pick a real date');

export const isUuid = (s: string) => z.string().uuid().safeParse(s).success;

export const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AED'] as const;
export const currencyOr = (c: unknown) => ((CURRENCIES as readonly unknown[]).includes(c) ? (c as (typeof CURRENCIES)[number]) : 'INR');

const money = z.number().min(0).max(1e11);
const key = line(40); // small option keys such as "employed" or "build_savings"
const sectionStatus = z.enum(['done', 'partial', 'skipped']);

/** The whole profile, field by field. Anything not listed here is dropped, not saved. */
export const profilePatch = z.object({
  name: line(60).optional(),
  ageRange: key.nullish(),
  employment: key.nullish(),
  occupation: line(80).nullish(),
  currency: z.enum(CURRENCIES).optional(),
  language: z.enum(['auto', 'en', 'hinglish']).optional(),
  plannedExpenses: z.partialRecord(z.enum(EXPENSE_CATEGORIES), money).optional(),
  savings: z.object({ current: money.nullish() }).optional(),
  debt: z.object({ total: money.nullish(), monthlyRepayment: money.nullish() }).optional(),
  commitments: z.array(z.object({ label: line(60), amount: money })).max(30).optional(),
  goals: z.array(key).max(20).optional(),
  challenges: z.array(key).max(20).optional(),
  monthlyBudget: z.number().positive().max(1e11).nullish(),
  onboarding: z
    .object({
      completed: z.boolean().optional(),
      mode: z.enum(['manual', 'voice']).optional(),
      sections: z.partialRecord(z.enum(['personal', 'income', 'expenses', 'savings', 'goals', 'statement']), sectionStatus).optional(),
    })
    .optional(),
  notifications: z.partialRecord(z.enum(['budget', 'goals', 'limits', 'summary', 'daily']), z.boolean()).optional(),
});

/** Filters on the transactions list. */
export const txQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  category: key.optional(),
  type: z.enum(['income', 'expense']).optional(),
  q: line(100).optional(),
  limit: z.coerce.number().int().min(1).transform((n) => Math.min(n, 500)).default(200),
});

/** Makes % and _ match themselves in a LIKE pattern. */
export const likeLiteral = (s: string) => s.replace(/[\\%_]/g, '\\$&');
