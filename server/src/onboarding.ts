import { chatJson, llmEnabled } from './llm.js';

/**
 * Voice onboarding: the user answers a whole section in their own words
 * ("rent is 20k, groceries maybe 8 thousand, Netflix and Spotify…") and we turn
 * it into structured fields they then confirm on screen.
 */

export const SECTION_SCHEMAS: Record<string, string> = {
  personal: `{"name": string|null, "ageRange": "18-24"|"25-34"|"35-44"|"45-54"|"55+"|null, "employment": "employed"|"self_employed"|"student"|"freelancer"|"unemployed"|"retired"|null, "occupation": string|null}`,
  income: `{"amount": number|null (primary income per pay period), "frequency": "weekly"|"biweekly"|"monthly"|"annually"|null, "source": "salary"|"freelance"|"business"|"investment"|"other_income"|null, "label": string|null (employer or source name), "additional": [{"label": string, "amount": number, "frequency": "monthly"|"irregular"|"weekly"|"annually", "source": "freelance"|"business"|"investment"|"other_income"}]}`,
  expenses: `{"housing": number|null, "groceries": number|null, "dining": number|null, "transport": number|null, "bills": number|null, "shopping": number|null, "entertainment": number|null, "subscriptions": number|null, "health": number|null, "other": number|null}  (monthly amounts)`,
  savings: `{"current": number|null (current savings), "debtTotal": number|null, "monthlyRepayment": number|null, "commitments": [{"label": string, "amount": number}] (other regular monthly commitments like SIPs, insurance, family support)}`,
  goals: `{"goals": array of "build_savings"|"reduce_spending"|"manage_expenses"|"reduce_debt"|"major_purchase"|"wellness", "challenges": array of "difficulty_saving"|"spending_more"|"allocate_paycheck"|"managing_expenses"|"no_plan"}`,
};

export async function parseSection(section: string, transcript: string, currency = 'INR') {
  const schema = SECTION_SCHEMAS[section];
  if (!schema) throw new Error('unknown section');
  if (!llmEnabled()) return fallbackParse(section, transcript);
  const sys = `Extract structured data from a person's spoken answer during financial onboarding. Currency is ${currency}. The answer may be in English, Hindi or Hinglish ("kiraya 20 hazaar", "assi hazaar salary", "khane pe 8k") — understand all of them, but write any text fields (names, labels) in English or Roman script. Convert spoken numbers to plain numbers ("20k" = 20000, "1.2 lakh" = 120000, "eight thousand" = 8000, "bees hazaar" = 20000). Only fill what the person actually said; use null otherwise. Return JSON matching: ${schema}`;
  return chatJson(sys, transcript, { fast: true, maxTokens: 800 });
}

export function spokenNumber(s: string): number | null {
  const m = s.toLowerCase().replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|hajar|lakh|lakhs|lac|l|crore|cr|million|m)?\b/);
  if (!m) return null;
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, hajar: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, l: 1e5, crore: 1e7, cr: 1e7, million: 1e6, m: 1e6 };
  return Math.round(Number(m[1]) * (m[2] ? mult[m[2]] : 1));
}

function after(t: string, words: RegExp) {
  const m = t.match(new RegExp(`(?:${words.source})[^\\d]{0,25}(\\d[\\d,.]*\\s*(?:k|thousand|hazaar|hazar|lakhs?|lac|crore|million)?)`, 'i'));
  return m ? spokenNumber(m[1]) : null;
}

function fallbackParse(section: string, t: string): any {
  switch (section) {
    case 'personal': {
      const name = t.match(/(?:my name is|i am|i'm|this is)\s+([A-Z][a-z]+)/i)?.[1] ?? null;
      const age = Number(t.match(/(\d{2})\s*(?:years|yrs|year old)/i)?.[1]);
      const ageRange = !age ? null : age < 25 ? '18-24' : age < 35 ? '25-34' : age < 45 ? '35-44' : age < 55 ? '45-54' : '55+';
      const employment = /student/i.test(t) ? 'student' : /freelanc/i.test(t) ? 'freelancer' : /own business|self.?employ/i.test(t) ? 'self_employed' : /retired/i.test(t) ? 'retired' : /unemploy|looking for/i.test(t) ? 'unemployed' : /work|job|employ/i.test(t) ? 'employed' : null;
      const occupation = t.match(/(?:work as an?|i'm an?|i am an?)\s+([a-z ]{3,30}?)(?:\.|,| at | and|$)/i)?.[1]?.trim() ?? null;
      return { name: name ? name[0].toUpperCase() + name.slice(1) : null, ageRange, employment, occupation };
    }
    case 'income':
      return {
        amount: spokenNumber(t),
        frequency: /week/i.test(t) ? (/two|every other|bi/i.test(t) ? 'biweekly' : 'weekly') : /year|annual|per annum|lpa/i.test(t) ? 'annually' : 'monthly',
        source: /freelanc/i.test(t) ? 'freelance' : /business/i.test(t) ? 'business' : 'salary',
        label: null,
        additional: [],
      };
    case 'expenses':
      return {
        housing: after(t, /rent|housing|emi on house|kiraya|kiraaya/),
        groceries: after(t, /groceries|grocery|ration|sabzi/),
        dining: after(t, /eating out|food delivery|dining|swiggy|zomato|khana|khane/),
        transport: after(t, /transport|travel|commute|fuel|petrol|cab/),
        bills: after(t, /bills|utilities|electricity|phone/),
        shopping: after(t, /shopping|clothes/),
        entertainment: after(t, /entertainment|movies|fun/),
        subscriptions: after(t, /subscriptions?|netflix|ott/),
        health: after(t, /health|medical|gym|medicine/),
        other: after(t, /other|misc/),
      };
    case 'savings':
      return {
        current: after(t, /saved|savings|have/),
        debtTotal: after(t, /debt|loan|owe/),
        monthlyRepayment: after(t, /emi|repay|installment|per month/),
        commitments: [],
      };
    case 'goals': {
      const goals: string[] = [];
      if (/save|saving|emergency/i.test(t)) goals.push('build_savings');
      if (/spend less|reduce spending|cut/i.test(t)) goals.push('reduce_spending');
      if (/debt|loan/i.test(t)) goals.push('reduce_debt');
      if (/buy|car|house|trip|laptop|wedding|purchase/i.test(t)) goals.push('major_purchase');
      if (/manage|track|budget/i.test(t)) goals.push('manage_expenses');
      const challenges: string[] = [];
      if (/can't save|hard to save|difficult.*sav/i.test(t)) challenges.push('difficulty_saving');
      if (/overspend|spend more|more than (i )?plan/i.test(t)) challenges.push('spending_more');
      if (/no plan|don't have a plan/i.test(t)) challenges.push('no_plan');
      return { goals, challenges };
    }
  }
  return {};
}
