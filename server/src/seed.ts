import { q } from './db.js';
import { guessCategory } from './categories.js';

/** Deterministic pseudo-random so the demo account looks the same every time. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const RECURRING: [number, string, number, 'income' | 'expense'][] = [
  [1, 'Salary — Acme Technologies', 85000, 'income'],
  [1, 'Rent — Flat 302', 22000, 'expense'],
  [3, 'Netflix', 649, 'expense'],
  [5, 'BESCOM Electricity', 1860, 'expense'],
  [5, 'HDFC Personal Loan EMI', 8500, 'expense'],
  [8, 'Spotify', 119, 'expense'],
  [10, 'Airtel Postpaid', 999, 'expense'],
  [18, 'YouTube Premium', 149, 'expense'],
  [21, 'Cult.fit membership', 1499, 'expense'],
  [24, 'ChatGPT Plus subscription', 1950, 'expense'],
];

const VARIABLE: [string, number, number, number][] = [
  // description, min, max, times per month
  ['Swiggy', 280, 780, 6],
  ['Zomato', 300, 900, 4],
  ['Starbucks Coffee', 320, 620, 2],
  ['BigBasket', 900, 2600, 2],
  ['DMart', 1800, 3400, 2],
  ['Blinkit', 300, 1200, 3],
  ['Uber', 180, 520, 5],
  ['Indian Oil Petrol', 1500, 2200, 1],
  ['Amazon', 600, 3200, 2],
  ['Myntra', 1200, 3600, 1],
  ['BookMyShow', 450, 950, 1],
  ['Apollo Pharmacy', 250, 900, 1],
];

export async function seedDemo(userId: string, today = new Date()) {
  const rand = rng(42);
  const profile = {
    name: 'Aarav',
    ageRange: '25-34',
    employment: 'employed',
    occupation: 'Product designer',
    currency: 'INR',
    plannedExpenses: { housing: 22000, groceries: 9000, transport: 4000, bills: 3500, shopping: 6000, entertainment: 2500, subscriptions: 3000, health: 2000, dining: 5000, other: 1500 },
    savings: { current: 145000 },
    debt: { total: 210000, monthlyRepayment: 8500 },
    commitments: [{ label: 'SIP — index fund', amount: 5000 }],
    goals: ['build_savings', 'reduce_spending', 'major_purchase'],
    challenges: ['spending_more', 'difficulty_saving'],
    monthlyBudget: 60000,
    onboarding: { completed: true, mode: 'manual', sections: { personal: 'done', income: 'done', expenses: 'done', savings: 'done', goals: 'done', statement: 'done' } },
    notifications: { budget: true, goals: true, limits: true, summary: true, daily: false },
  };
  await q('insert into profiles(user_id,data) values($1,$2) on conflict (user_id) do update set data=$2', [userId, JSON.stringify(profile)]);
  await q(`insert into incomes(user_id,label,source,amount,frequency,is_primary) values
    ($1,'Acme Technologies','salary',85000,'monthly',true),
    ($1,'Freelance design','freelance',12000,'irregular',false)`, [userId]);
  await q(`insert into budgets(user_id,category,monthly_limit) values
    ($1,'dining',5000),($1,'shopping',6000),($1,'groceries',9000),($1,'entertainment',2500),($1,'transport',4000)`, [userId]);
  await q(`insert into goals(user_id,name,emoji,target,saved,monthly_contribution,deadline) values
    ($1,'Emergency fund','🛟',300000,145000,10000,$2),
    ($1,'Goa trip with friends','🏖️',40000,31500,5000,$3),
    ($1,'New MacBook','💻',150000,42000,8000,null)`, [
    userId,
    new Date(today.getFullYear() + 1, 5, 30).toISOString().slice(0, 10),
    new Date(today.getFullYear() + 1, 1, 14).toISOString().slice(0, 10),
  ]);

  const rows: [string, string, number, string, string][] = [];
  for (let back = 2; back >= 0; back--) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const y = first.getFullYear();
    const m = first.getMonth();
    const lastDay = back === 0 ? today.getDate() : new Date(y, m + 1, 0).getDate();
    const date = (d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
    for (const [day, desc, amt, type] of RECURRING) {
      if (day > lastDay) continue;
      rows.push([date(day), desc, amt, type, guessCategory(desc, type)]);
    }
    if (back === 1 && 15 <= lastDay) rows.push([date(15), 'Upwork — freelance invoice', 12000, 'income', 'freelance']);
    // The current month runs a little hot on dining & shopping so Nemo has something real to say.
    const heat = back === 0 ? 1.35 : 1;
    for (const [desc, min, max, times] of VARIABLE) {
      for (let i = 0; i < times; i++) {
        const day = 1 + Math.floor(rand() * (new Date(y, m + 1, 0).getDate() - 1));
        if (day > lastDay) continue;
        const hot = ['Swiggy', 'Zomato', 'Amazon', 'Myntra'].includes(desc) ? heat : 1;
        const amt = Math.round((min + rand() * (max - min)) * hot);
        rows.push([date(day), desc, amt, 'expense', guessCategory(desc, 'expense')]);
      }
    }
  }
  // Batch insert.
  const values: unknown[] = [];
  const ph = rows.map((r, i) => {
    values.push(userId, ...r);
    const b = i * 6;
    return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},'statement')`;
  });
  await q(`insert into transactions(user_id,date,description,amount,type,category,source) values ${ph.join(',')}`, values);

  const conv = await q<{ id: string }>(
    `insert into conversations(user_id,title,summary,updated_at) values($1,'Saving for the Goa trip',$2, now() - interval '3 days') returning id`,
    [userId, '"Saving for the Goa trip": user asked how to reach the Goa goal sooner; Nemo suggested moving ₹5,000 on payday and pausing one subscription.'],
  );
  await q(
    `insert into messages(conversation_id,role,content,meta,created_at) values
     ($1,'user','How can I hit my Goa trip goal faster?',null, now() - interval '3 days'),
     ($1,'assistant',$2,$3, now() - interval '3 days' + interval '5 seconds')`,
    [
      conv[0].id,
      "You're at **₹31,500 of ₹40,000** — only ₹8,500 to go. If you move ₹5,000 to the goal on payday, you'll be there in under two months. Pausing ChatGPT Plus (₹1,950) for a month would close the gap even faster.",
      JSON.stringify({ mood: 'proud', cards: [], suggestions: [], grounded: ['goals & budgets'] }),
    ],
  );
}
