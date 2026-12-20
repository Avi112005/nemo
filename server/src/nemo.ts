import { chat, type ChatMsg, type ToolDef } from './llm.js';
import { computeSnapshot, fmt, isMonth, monthKey, toMonthly, type Snapshot, type UserData } from './finance.js';
import { CATEGORY_LABEL, DISCRETIONARY, EXPENSE_CATEGORIES } from './categories.js';
import { clean } from './validate.js';

export type Mood = 'happy' | 'proud' | 'concerned' | 'thinking' | 'neutral' | 'excited';
export interface Card {
  type: 'overview' | 'categories' | 'transactions' | 'subscriptions' | 'goals' | 'afford' | 'savings_plan' | 'commitments';
  data: any;
}
export interface NemoReply {
  text: string;
  mood: Mood;
  cards: Card[];
  suggestions: string[];
  grounded: string[]; // which data sources were used — shown as "Based on …" chips
  lang: 'en' | 'hi'; // 'hi' = Hinglish/Hindi reply, so the app picks the right voice
}

export type LanguagePref = 'auto' | 'en' | 'hinglish';
export const languagePref = (p: { language?: unknown }): LanguagePref => (p.language === 'en' || p.language === 'hinglish' ? p.language : 'auto');

/** Common Hindi/Hinglish words people use about money — enough to tell the language apart. */
const HINGLISH = /[\u0900-\u097F]|\b(kitna|kitne|kitni|kya|kaise|kahan|kidhar|mera|meri|mere|maine|mujhe|hai|hain|tha|thi|kharch|kharcha|paisa|paise|bacha|bachat|bachaun|mahine|mahina|sakta|sakti|lena|lu|loon|khana|khane|zyada|kam|karna|karu|batao|bata|yaar|abhi|aur|nahi|nahin)\b/i;
export const looksHinglish = (s: string) => (s.match(new RegExp(HINGLISH.source, 'gi'))?.length ?? 0) >= 2 || /[\u0900-\u097F]/.test(s);

// ---------------------------------------------------------------- tools

const monthParam = {
  type: 'string',
  description: 'Month as YYYY-MM. Omit for the default month (current month, or the latest month with data).',
};

const TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'get_overview',
      description:
        'Income (stated in profile and actually received), spending, money left this month, budget, daily allowance, commitments, savings and planned surplus. Use for "how much do I have left", "am I spending more than I earn", general check-ins.',
      parameters: { type: 'object', properties: { month: monthParam } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_by_category',
      description: 'Spending per category for a month, with budgets and share of total. Use for "where does my money go".',
      parameters: { type: 'object', properties: { month: monthParam } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_transactions',
      description: 'Search recorded transactions by category, text, type and month. Returns the matching list and total.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: [...EXPENSE_CATEGORIES, 'salary', 'freelance', 'other_income'] },
          search: { type: 'string', description: 'Text to match in the description, e.g. "swiggy"' },
          type: { type: 'string', enum: ['income', 'expense'] },
          month: monthParam,
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_subscriptions',
      description: 'Recurring subscriptions detected in transactions, with their monthly cost.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_goals_and_budgets',
      description: 'Savings goals with progress, and category budgets with what has been spent against them.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_affordability',
      description: 'Check whether a specific purchase or extra spend fits this month. Requires an amount. Always pass the item when the user names one.',
      parameters: {
        type: 'object',
        properties: { amount: { type: 'number' }, item: { type: 'string', description: 'Short name of the thing, e.g. "headphones", "Goa flight"' } },
        required: ['amount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_savings_plan',
      description:
        'Paycheck allocation recommendation (needs/wants/savings) built from the user income, fixed costs and debt. Use for "how much should I save".',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_commitments',
      description: 'Biggest fixed financial commitments: housing, loan repayments, debts, bills and other regular commitments.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

function runTool(name: string, args: any, data: UserData, today: Date): { result: any; card?: Card; source: string } {
  if (args?.month != null && !isMonth(args.month)) return { result: { error: 'month must be YYYY-MM' }, source: '' };
  const snap = computeSnapshot(data, args?.month, today);
  const c = snap.currency;
  switch (name) {
    case 'get_overview': {
      const result = {
        month: snap.monthLabel,
        currency: c,
        incomeStatedMonthly: snap.income.stated,
        incomeReceivedThisMonth: snap.income.actual,
        incomeStillExpectedThisMonth_estimate: snap.income.pending,
        incomeUsedForLeft: snap.income.forMonth,
        incomeBasisForLeft: snap.income.basis,
        spentThisMonth: snap.spent.actual,
        previousMonthSpent: snap.spent.previousMonth,
        projectedSpendEndOfMonth_estimate: snap.spent.projected,
        leftThisMonth: snap.leftThisMonth,
        budget: snap.budget,
        daysLeft: snap.daysLeft,
        commitments: snap.commitments,
        savings: snap.savings,
        plannedSurplus_estimate: snap.plan.surplus,
        transactionsRecorded: snap.txCount,
      };
      return { result, card: { type: 'overview', data: pickOverview(snap) }, source: `${snap.monthLabel} transactions` };
    }
    case 'get_spending_by_category': {
      const cats = snap.spent.byCategory.filter((x) => x.actual > 0 || x.budget);
      return {
        result: { month: snap.monthLabel, total: snap.spent.actual, categories: cats },
        card: { type: 'categories', data: { month: snap.monthLabel, total: snap.spent.actual, currency: c, categories: cats.slice(0, 6) } },
        source: `${snap.monthLabel} spending`,
      };
    }
    case 'find_transactions': {
      let list = data.txs;
      if (args.month) list = list.filter((t) => monthKey(t.date) === args.month);
      if (args.category) list = list.filter((t) => t.category === args.category);
      if (args.type) list = list.filter((t) => t.type === args.type);
      if (args.search) {
        const s = String(args.search).toLowerCase();
        list = list.filter((t) => t.description.toLowerCase().includes(s));
      }
      const total = list.reduce((s, t) => s + (t.type === 'expense' ? t.amount : 0), 0);
      const top = list.slice(0, Math.min(Number(args.limit) || 8, 15));
      return {
        result: { count: list.length, totalSpent: Math.round(total), transactions: top },
        card: {
          type: 'transactions',
          data: { title: args.category ? CATEGORY_LABEL[args.category] : args.search ?? 'Transactions', currency: c, total, count: list.length, items: top.slice(0, 5) },
        },
        source: 'your transactions',
      };
    }
    case 'get_subscriptions': {
      const s = snap.subscriptions;
      return {
        result: { monthlyTotal: s.monthly, items: s.items },
        card: { type: 'subscriptions', data: { currency: c, monthly: s.monthly, items: s.items.slice(0, 6) } },
        source: 'recurring payments',
      };
    }
    case 'get_goals_and_budgets': {
      const budgets = snap.spent.byCategory.filter((x) => x.budget);
      return {
        result: { goals: data.goals, budgets, overallBudget: snap.budget },
        card: { type: 'goals', data: { currency: c, goals: data.goals, budgets: budgets.slice(0, 4) } },
        source: 'goals & budgets',
      };
    }
    case 'check_affordability': {
      const amount = Math.abs(Number(args.amount) || 0);
      const base = snap.budget.left ?? snap.leftThisMonth;
      const after = base != null ? base - amount : null;
      const dailyAfter = after != null && snap.daysLeft > 0 ? Math.max(0, after) / snap.daysLeft : null;
      const cushion = (snap.budget.total ?? snap.income.forMonth) * 0.12;
      const verdict = after == null ? 'unknown' : after < 0 ? 'no' : after < cushion ? 'tight' : 'yes';
      const result = { amount, item: args.item, availableBefore: base, availableAfter: after, dailyAllowanceAfter: dailyAfter, daysLeft: snap.daysLeft, verdict, basis: snap.budget.left != null ? 'budget left' : 'income minus spending' };
      return { result, card: { type: 'afford', data: { ...result, currency: c } }, source: snap.budget.left != null ? 'your budget' : 'income & spending' };
    }
    case 'get_savings_plan': {
      const plan = savingsPlan(snap);
      return { result: plan, card: { type: 'savings_plan', data: { ...plan, currency: c } }, source: 'income & fixed costs' };
    }
    case 'get_commitments': {
      const housing = snap.spent.byCategory.find((x) => x.category === 'housing')?.actual || Number(snap.plan.plannedExpenses.housing) || 0;
      const bills = snap.spent.byCategory.find((x) => x.category === 'bills')?.actual || Number(snap.plan.plannedExpenses.bills) || 0;
      const loans = monthlyDebt(snap);
      const items = [
        { label: 'Housing', amount: housing },
        { label: 'Loan repayments', amount: loans },
        { label: 'Bills & utilities', amount: bills },
        { label: 'Subscriptions', amount: snap.subscriptions.monthly },
        ...snap.commitments.items,
      ]
        .filter((x) => x.amount > 0)
        .sort((a, b) => b.amount - a.amount);
      const result = { items, totalMonthly: items.reduce((s, x) => s + x.amount, 0), debtOutstanding: snap.commitments.debtTotal, incomeStated: snap.income.stated };
      return { result, card: { type: 'commitments', data: { ...result, currency: c } }, source: 'profile & transactions' };
    }
  }
  return { result: { error: 'unknown tool' }, source: '' };
}

function pickOverview(s: Snapshot) {
  return {
    month: s.monthLabel,
    currency: s.currency,
    left: s.leftThisMonth,
    leftBasis: s.income.basis,
    income: s.income.forMonth,
    spent: s.spent.actual,
    budget: s.budget.total,
    budgetLeft: s.budget.left,
    dailyAllowance: s.budget.dailyAllowance,
    daysLeft: s.daysLeft,
  };
}

/** Loan repayments: what the user told us, else the EMIs seen in their transactions. */
const monthlyDebt = (s: Snapshot) => s.commitments.debtRepayment || s.spent.byCategory.find((x) => x.category === 'debt')?.actual || 0;

export function savingsPlan(s: Snapshot) {
  const income = s.income.stated || s.income.actual;
  if (!income) return { available: false as const };
  const pe = s.plan.plannedExpenses;
  // Plan first (stable through the month), recorded spending where nothing was planned.
  const actualOr = (cat: string) => (pe[cat] != null ? Number(pe[cat]) : s.spent.byCategory.find((x) => x.category === cat)?.actual || 0);
  const needs = ['housing', 'groceries', 'transport', 'bills', 'health', 'education'].reduce((a, c) => a + actualOr(c), 0) + monthlyDebt(s);
  const wants = [...DISCRETIONARY].reduce((a, c) => a + actualOr(c), 0) + actualOr('other');
  // 50/30/20 guideline, but never recommend saving more than what's realistically free.
  const free = Math.max(0, income - needs - wants);
  const recommended = Math.round(Math.max(income * 0.1, Math.min(income * 0.2, free + wants * 0.2)));
  return {
    available: true as const,
    income,
    needs: Math.round(needs),
    wants: Math.round(wants),
    currentlyFree: Math.round(free),
    recommendedSaving: recommended,
    recommendedPct: Math.round((recommended / income) * 100),
    guideline: { needs: Math.round(income * 0.5), wants: Math.round(income * 0.3), savings: Math.round(income * 0.2) },
  };
}

// ---------------------------------------------------------------- prompt

function profileBrief(data: UserData) {
  const p = data.profile;
  const c = p.currency ?? 'INR';
  const incomes = data.incomes.map((i) => `${i.label} (${i.source}) ${fmt(i.amount, c)} ${i.frequency === 'irregular' ? 'on and off (not counted as monthly income)' : `${i.frequency} ≈ ${fmt(toMonthly(i.amount, i.frequency), c)}/mo`}`);
  return [
    `Name: ${p.name ?? 'unknown'}; age range: ${p.ageRange ?? 'unknown'}; employment: ${p.employment ?? 'unknown'}${p.occupation ? ` (${p.occupation})` : ''}.`,
    `Currency: ${c}.`,
    `Income streams: ${incomes.length ? incomes.join('; ') : 'none recorded'}.`,
    `Monthly expense estimates from onboarding: ${JSON.stringify(p.plannedExpenses ?? {})}.`,
    `Savings: ${p.savings?.current != null ? fmt(p.savings.current, c) : 'unknown'}; debt outstanding: ${p.debt?.total != null ? fmt(p.debt.total, c) : 'unknown'}; monthly debt repayment: ${p.debt?.monthlyRepayment != null ? fmt(p.debt.monthlyRepayment, c) : 'unknown'}.`,
    `Goals: ${(p.goals ?? []).join(', ') || 'none stated'}. Challenges: ${(p.challenges ?? []).join(', ') || 'none stated'}.`,
    `Savings goals: ${data.goals.map((g) => `${g.name} ${fmt(g.saved, c)}/${fmt(g.target, c)}`).join('; ') || 'none'}.`,
  ].join('\n');
}

function languageRule(pref: LanguagePref) {
  const hinglish = `natural, casual Hinglish written in Roman script — the way friends text in India (e.g. "Is mahine tumne dining pe **₹6,857** kharch kiye, budget se thoda zyada."). The WHOLE reply — every sentence, bullet, next step and follow-up question — stays in Hinglish; never switch to full English sentences midway. Address the user as "tum" (never "aap"), consistently. Keep money words like budget, EMI, savings, goal, subscription in English. Never use Devanagari unless the user wrote in Devanagari.`;
  if (pref === 'hinglish') return `- LANGUAGE: always reply in ${hinglish}`;
  if (pref === 'en') return '- LANGUAGE: always reply in English, even if the user writes in Hindi.';
  return `- LANGUAGE: mirror the user's latest message. If it is Hindi or Hinglish (Hindi words in Roman or Devanagari script), reply in ${hinglish} Otherwise reply in English.`;
}

function systemPrompt(data: UserData, memory: string[], today: Date) {
  const snap = computeSnapshot(data, undefined, today);
  const pref = languagePref(data.profile);
  return `You are Nemo, a warm, sharp personal finance companion inside the Nemo app. You are a small mint-green character; you speak like a smart friend who is good with money — plain words, short sentences, no lectures, no hype.

Today is ${today.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. The default month for questions is ${snap.monthLabel}${snap.isCurrentMonth ? ' (current month)' : ' (latest month with data)'}. Available months with transactions: ${snap.months.join(', ') || 'none'}.

USER PROFILE (from onboarding):
${profileBrief(data)}

${memory.length ? `EARLIER CONVERSATIONS (for continuity, mention only if relevant):\n${memory.map((m) => `- ${m}`).join('\n')}\n` : ''}
RULES:
- ALWAYS call a tool before stating any figure. Never invent, guess or round away numbers that tools did not return. If data is missing, say what is missing and how to add it in the app (e.g. "add your salary in Money → Income" or "upload a statement").
- Say clearly when a figure is an estimate (from onboarding answers or a projection) versus actual (recorded transactions).
- Use the user's currency with symbols (e.g. ₹12,400). Round to whole units.
- Be specific and personal: name categories, merchants, amounts. Never give generic motivational filler.
- If the question is ambiguous (e.g. "can I afford it?" with no amount), ask ONE short clarifying question instead of guessing.
- Keep answers short: 1–4 sentences, optionally up to 4 bullet points (start lines with "- ") — never more than 4, even for breakdowns: show the top 3–4 and sum the rest as "others". The card under your answer shows the full detail. Use **bold** for the key number only. Write ratios as plain words ("₹2,471 over"), not "1.41×".
- End with one concrete next step when useful.
- You are not a licensed financial adviser; don't recommend specific stocks or investment products.
- When you check affordability of a non-essential purchase (gadgets, clothes, outings, treats) and the verdict is tight or no — or the user sounds unsure — you may suggest sleeping on it for a day. The app shows a "Sleep on it" button under the card that reminds them later and shows what skipping it would do for their savings goal. Mention it in one short line, in the same language as the rest of your reply (e.g. "Ek raat soch lo — neeche **Sleep on it** dabao." or "Not sure? Tap **Sleep on it** below and I’ll ask you tomorrow.").
${languageRule(pref)}
- At the very end add three hidden lines exactly in this format:
[[mood:<happy|proud|concerned|thinking|neutral|excited>]]
[[suggest:<short follow-up question 1>|<short follow-up question 2>]]
[[lang:<en|hi>]]
Pick mood from the user's situation (concerned when overspending, proud when goals are going well, happy otherwise). Write the follow-up questions in the same language as your reply. lang is hi when your reply is Hinglish or Hindi, else en.`;
}

// ---------------------------------------------------------------- run

export async function askNemo(
  data: UserData,
  history: { role: 'user' | 'assistant'; content: string }[],
  memory: string[],
  today: Date,
  useAi: boolean,
): Promise<NemoReply> {
  if (!useAi) return fallbackAnswer(data, history[history.length - 1]?.content ?? '', today);

  const messages: ChatMsg[] = [{ role: 'system', content: systemPrompt(data, memory, today) }, ...history.slice(-16)];
  const cards: Card[] = [];
  const grounded = new Set<string>();
  try {
    for (let round = 0; round < 5; round++) {
      const msg = await chat({ messages, tools: TOOLS, maxTokens: 1400 });
      if (msg.tool_calls?.length) {
        messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
        for (const call of msg.tool_calls) {
          let args: any = {};
          try {
            args = JSON.parse(call.function.arguments || '{}');
          } catch {}
          const out = runTool(call.function.name, args, data, today);
          if (out.card && !cards.some((c) => c.type === out.card!.type)) cards.push(out.card);
          if (out.source) grounded.add(out.source);
          messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(out.result) });
        }
        continue;
      }
      return { ...parseTail(msg.content ?? ''), cards: cards.slice(0, 2), grounded: [...grounded] };
    }
    throw new Error('too many tool rounds');
  } catch (e) {
    console.error('[nemo] llm failed, using fallback', (e as Error).message);
    return fallbackAnswer(data, history[history.length - 1]?.content ?? '', today);
  }
}

function parseTail(reply: string): Pick<NemoReply, 'text' | 'mood' | 'suggestions' | 'lang'> {
  const raw = clean(reply);
  let mood: Mood = 'happy';
  let suggestions: string[] = [];
  const moodM = raw.match(/\[\[mood:\s*(\w+)\s*\]\]/i);
  if (moodM && ['happy', 'proud', 'concerned', 'thinking', 'neutral', 'excited'].includes(moodM[1].toLowerCase())) mood = moodM[1].toLowerCase() as Mood;
  const sugM = raw.match(/\[\[suggest:\s*([^\]]+)\]\]/i);
  if (sugM) suggestions = sugM[1].split('|').map((s) => s.trim()).filter(Boolean).slice(0, 3);
  const text = raw.replace(/\[\[(mood|suggest|lang):[^\]]*\]\]/gi, '').trim();
  const langM = raw.match(/\[\[lang:\s*(\w+)\s*\]\]/i);
  const lang = langM ? (langM[1].toLowerCase() === 'hi' ? 'hi' : 'en') : looksHinglish(text) ? 'hi' : 'en';
  return { text, mood, suggestions, lang };
}

// ---------------------------------------------------------------- fallback (no LLM)

/**
 * Deterministic answers for the core questions, built from the same tools. Used
 * when no LLM key is configured or the provider fails — Nemo never goes dark.
 */
export function fallbackAnswer(data: UserData, question: string, today: Date): NemoReply {
  return { ...fallbackCore(data, question, today), lang: 'en' };
}

/** "can I afford new headphones for 4999" → "new headphones" (best effort, for the card label). */
function itemFrom(q: string) {
  const patterns = [
    // "afford new headphones for 4999"
    /(?:afford|buy|purchase|get)\s+(?:an?\s+|the\s+|some\s+)?([a-z][a-z\s-]{1,30}?)(?=\s+(?:for|worth|at|of|costing|that|which)\b|\s*(?:₹|rs|\d|\?|$))/i,
    // "afford a 15k phone", "buy a ₹2,000 jacket"
    /(?:₹|rs\.?\s?)?\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|lakh)?\s+(?!ke\b|ka\b|ki\b|rupees?\b|rs\b|per\b|a\b|more\b)([a-z][a-z\s-]{1,24}?)(?=\s*(?:\?|$|\s+(?:this|now|right|today)\b))/i,
    // Hinglish: "4999 ke headphones le sakta hoon?"
    /\d[\d,]*\s*(?:k|hazaar)?\s+(?:ke|ka|ki|wala|wale)\s+([a-z][a-z\s-]{1,24}?)\s+(?:le|lena|lu|loon|kharid|khareed)/i,
  ];
  for (const p of patterns) {
    const item = q.match(p)?.[1]?.trim();
    if (item && !/^(a|an|the|it|this|that|something|more|to|spend)$/i.test(item)) return item;
  }
  return undefined;
}

function fallbackCore(data: UserData, question: string, today: Date): Omit<NemoReply, 'lang'> {
  const s = computeSnapshot(data, undefined, today);
  const c = s.currency;
  const ql = question.toLowerCase();
  const use = (name: string, args: any = {}) => runTool(name, args, data, today);
  const noData = s.txCount === 0 && !s.income.stated;
  if (noData) {
    return {
      text: "I don't have enough to go on yet — there's no income or spending recorded. Add your income in **Money → Income**, or upload a bank statement, and I'll give you real numbers.",
      mood: 'thinking',
      cards: [],
      suggestions: ['How do I upload a statement?'],
      grounded: [],
    };
  }
  // "4999 ke headphones" must not read as 4999k — the multiplier has to be a whole word.
  const amountM = ql.match(/(?:₹|rs\.?|\$|£|€)?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|hazaar|hazar|lakh|lac)?\b/);
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, lakh: 1e5, lac: 1e5 };
  const amount = amountM ? Number(amountM[1].replace(/,/g, '')) * (amountM[2] ? mult[amountM[2]] : 1) : null;

  if (/afford|buy|spend\b.{0,20}\bmore|purchase|le sakt|lena|khareed/.test(ql)) {
    if (!amount) {
      const o = use('get_overview');
      return {
        text: `Sure — how much is it? Right now you have **${fmt(s.budget.left ?? s.leftThisMonth ?? 0, c)}** ${s.budget.left != null ? 'left in your budget' : 'left after spending'} for ${s.monthLabel.split(' ')[0]}. Tell me the amount and I'll check it properly.`,
        mood: 'thinking',
        cards: o.card ? [o.card] : [],
        suggestions: ['Can I afford ₹5,000 more?', 'Where can I cut back?'],
        grounded: [o.source],
      };
    }
    const a = use('check_affordability', { amount, item: itemFrom(question) });
    const r = a.result;
    const text =
      r.verdict === 'no'
        ? `Honestly, not this month. ${fmt(amount, c)} would put you **${fmt(-r.availableAfter, c)} over** your ${r.basis}. Waiting until next payday, or trimming dining and shopping first, would make it work.`
        : r.verdict === 'tight'
          ? `You can, but it's tight — you'd have **${fmt(r.availableAfter, c)}** left for ${r.daysLeft} days. I'd hold off unless it's important.`
          : `Yes — after ${fmt(amount, c)} you'd still have **${fmt(r.availableAfter, c)}** left${r.dailyAllowanceAfter ? `, about ${fmt(r.dailyAllowanceAfter, c)} a day for the rest of the month` : ''}.`;
    return { text, mood: r.verdict === 'yes' ? 'happy' : 'concerned', cards: a.card ? [a.card] : [], suggestions: ['How much should I save this month?'], grounded: [a.source] };
  }
  // "How much did I spend on dining last month?" — one category, optionally last month.
  const CAT_WORDS: [string, RegExp][] = [
    ['dining', /dining|eating out|food|swiggy|zomato|restaurant|khana|khane/],
    ['groceries', /grocer|ration|sabzi|blinkit|zepto|bigbasket/],
    ['transport', /transport|uber|\bola\b|\bcabs?\b|fuel|petrol|\bmetro\b|commute/],
    ['shopping', /shopping|clothes|amazon|myntra|flipkart/],
    ['entertainment', /entertainment|movies?|concert|games?/],
    ['bills', /bills?|electricity|utilit|recharge|wifi|internet/],
    ['health', /health|medical|medicine|doctor|gym|pharmacy/],
    ['housing', /\brent\b|housing|kiraya/],
  ];
  const catHit = /spen[dt]|kharch|cost|paid|pay/.test(ql) ? CAT_WORDS.find(([, re]) => re.test(ql)) : undefined;
  if (catHit) {
    const [category] = catHit;
    const lastMonth = /last month|previous month|pichle mahine/.test(ql);
    const month = lastMonth ? s.months.filter((m) => m < s.month).sort().pop() : s.month;
    const ms = computeSnapshot(data, month, today);
    const row = ms.spent.byCategory.find((x) => x.category === category);
    const t = use('find_transactions', { category, month: ms.month });
    const label = CATEGORY_LABEL[category] ?? category;
    const mName = ms.monthLabel.split(' ')[0];
    const spent = row?.actual ?? 0;
    return {
      text: spent
        ? `You spent **${fmt(spent, c)}** on ${label.toLowerCase()} in ${mName}${row?.budget ? ` — ${spent > row.budget ? `${fmt(spent - row.budget, c)} over` : `${fmt(row.budget - spent, c)} under`} your ${fmt(row.budget, c)} budget` : ''}.`
        : `I don’t see any ${label.toLowerCase()} spending recorded in ${mName}.`,
      mood: row?.budget && spent > row.budget ? 'concerned' : 'neutral',
      cards: t.card ? [t.card] : [],
      suggestions: ['Where am I spending most of my money?', 'How can I reduce my monthly expenses?'],
      grounded: [t.source],
    };
  }
  if (/subscription|netflix|spotify|recurring/.test(ql)) {
    const sub = use('get_subscriptions');
    const items = s.subscriptions.items;
    const text = items.length
      ? `You're paying for **${items.length} subscriptions**, about **${fmt(s.subscriptions.monthly, c)} a month**. The biggest is ${items[0].name} at ${fmt(items[0].amount, c)}. Cancelling one you rarely use is the easiest win this month.`
      : "I don't see any subscriptions in your recorded transactions yet.";
    return { text, mood: 'neutral', cards: sub.card ? [sub.card] : [], suggestions: ['How can I reduce my monthly expenses?'], grounded: [sub.source] };
  }
  if (/where|most|biggest expense|spending most|breakdown|categor|kahan|kidhar|sabse zyada/.test(ql) && !/commit/.test(ql)) {
    const cat = use('get_spending_by_category');
    const top = s.spent.byCategory.filter((x) => x.actual > 0).slice(0, 3);
    const text = top.length
      ? `In ${s.monthLabel.split(' ')[0]} your money went mostly to **${top[0].label}** (${fmt(top[0].actual, c)}, ${Math.round(top[0].share * 100)}%)${top[1] ? `, then ${top[1].label} (${fmt(top[1].actual, c)})` : ''}${top[2] ? ` and ${top[2].label} (${fmt(top[2].actual, c)})` : ''}.`
      : 'No spending recorded for this month yet.';
    return { text, mood: 'neutral', cards: cat.card ? [cat.card] : [], suggestions: ['How can I reduce my monthly expenses?', 'How much am I spending on subscriptions?'], grounded: [cat.source] };
  }
  if (/save|saving|paycheck|salary.*(allocat|split)|bachat|bachaun|bachana/.test(ql)) {
    const sp = use('get_savings_plan');
    const p = sp.result;
    if (!p.available) return { text: "I need your income first — add it in **Money → Income** and I'll work out a saving plan.", mood: 'thinking', cards: [], suggestions: [], grounded: [] };
    return {
      text: `From a ${fmt(p.income, c)} paycheck, I'd aim to save **${fmt(p.recommendedSaving, c)} (${p.recommendedPct}%)** each month. Your essentials take about ${fmt(p.needs, c)} and extras about ${fmt(p.wants, c)}. Move the savings out on payday so it never feels spendable.`,
      mood: 'happy',
      cards: sp.card ? [sp.card] : [],
      suggestions: ['How can I reduce my monthly expenses?'],
      grounded: [sp.source],
    };
  }
  if (/reduce|cut|lower|trim|kam kar|kam kaise/.test(ql)) {
    const cat = use('get_spending_by_category');
    const disc = s.spent.byCategory.filter((x) => DISCRETIONARY.has(x.category) && x.actual > 0);
    const lines = disc.slice(0, 3).map((d) => `- ${d.label}: ${fmt(d.actual, c)} → trimming 25% saves ~${fmt(d.actual * 0.25, c)}`);
    return {
      text: disc.length
        ? `The quickest wins are in your flexible spending:\n${lines.join('\n')}\nStart with the first one this week.`
        : 'Most of your spending is on essentials, so the best lever is renegotiating bills or reviewing subscriptions.',
      mood: 'thinking',
      cards: cat.card ? [cat.card] : [],
      suggestions: ['How much am I spending on subscriptions?'],
      grounded: [cat.source],
    };
  }
  if (/commit|debt|loan|\bemis?\b|fixed|karz|\bkist/.test(ql)) {
    const cm = use('get_commitments');
    const it = cm.result.items;
    return {
      text: it.length
        ? `Your biggest commitments are ${it.slice(0, 3).map((x: any) => `${x.label} (${fmt(x.amount, c)})`).join(', ')} — about **${fmt(cm.result.totalMonthly, c)} a month** in total.`
        : "I don't see fixed commitments yet. Add rent or loan repayments in your profile and I'll track them.",
      mood: 'neutral',
      cards: cm.card ? [cm.card] : [],
      suggestions: ['How much should I save from my paycheck?'],
      grounded: [cm.source],
    };
  }
  // Default: overview — "how much is left", "spending more than I earn", greetings.
  const o = use('get_overview');
  const over = s.leftThisMonth != null && s.leftThisMonth < 0;
  const text =
    s.leftThisMonth == null
      ? `You've spent **${fmt(s.spent.actual, c)}** in ${s.monthLabel.split(' ')[0]}. Add your income and I can tell you what's left.`
      : over
        ? `You've spent **${fmt(s.spent.actual, c)}** this month — that's ${fmt(-s.leftThisMonth, c)} more than your ${s.income.basis === 'actual' ? 'recorded' : 'expected'} income of ${fmt(s.income.forMonth, c)}. Let's look at where to pull back.`
        : `You have **${fmt(s.leftThisMonth, c)}** left in ${s.monthLabel.split(' ')[0]} after ${fmt(s.spent.actual, c)} of spending${s.income.basis === 'estimate' ? ` (counting ${fmt(s.income.pending, c)} of regular income that isn't recorded yet)` : ''}.${s.budget.dailyAllowance ? ` That's about ${fmt(s.budget.dailyAllowance, c)} a day for the next ${s.daysLeft} days.` : ''}`;
  return {
    text,
    mood: over ? 'concerned' : 'happy',
    cards: o.card ? [o.card] : [],
    suggestions: ['Where am I spending most of my money?', 'Can I afford to spend more this month?'],
    grounded: [o.source],
  };
}

/** One-line memory of a conversation, used to give Nemo continuity across chats. */
export function conversationMemoryLine(title: string, lastUser: string, lastAssistant: string) {
  return `"${title}": user asked "${lastUser.slice(0, 120)}"; Nemo said "${lastAssistant.replace(/\s+/g, ' ').slice(0, 160)}"`;
}
