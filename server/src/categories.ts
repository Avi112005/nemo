export const EXPENSE_CATEGORIES = [
  'housing',
  'groceries',
  'dining',
  'transport',
  'bills',
  'shopping',
  'entertainment',
  'subscriptions',
  'health',
  'education',
  'debt',
  'other',
] as const;
export const INCOME_CATEGORIES = ['salary', 'freelance', 'business', 'investment', 'gift', 'refund', 'other_income'] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<string, string> = {
  housing: 'Housing',
  groceries: 'Groceries',
  dining: 'Food & dining',
  transport: 'Transport',
  bills: 'Bills & utilities',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  subscriptions: 'Subscriptions',
  health: 'Health',
  education: 'Education',
  debt: 'Loan & EMI',
  other: 'Other',
  salary: 'Salary',
  freelance: 'Freelance',
  business: 'Business',
  investment: 'Investments',
  gift: 'Gift',
  refund: 'Refund',
  other_income: 'Other income',
};

/** Discretionary = categories a person can realistically trim this month. */
export const DISCRETIONARY = new Set(['dining', 'shopping', 'entertainment', 'subscriptions']);

const RULES: [RegExp, string][] = [
  [/rent|landlord|lease|housing|maintenance charges|society/i, 'housing'],
  [/netflix|spotify|prime video|amazon prime|hotstar|youtube premium|apple\.com|icloud|google one|chatgpt|openai|notion|adobe|disney|jiocinema|zee5|sonyliv|audible|subscription/i, 'subscriptions'],
  [/swiggy|zomato|restaurant|cafe|coffee|starbucks|domino|pizza|mcdonald|kfc|burger|dine|eatery|chai|bakery|blinkit cafe/i, 'dining'],
  [/bigbasket|blinkit|zepto|grocer|dmart|reliance fresh|supermarket|kirana|instamart|more retail|nature'?s basket|walmart|tesco|whole foods/i, 'groceries'],
  [/uber|ola|rapido|metro|irctc|railway|petrol|fuel|hpcl|bpcl|indian oil|shell|parking|fastag|toll|bus|cab|lyft/i, 'transport'],
  [/electric|bescom|tata power|adani|water|gas bill|broadband|airtel|jio|vodafone|vi postpaid|bsnl|act fibernet|internet|mobile recharge|dth|tata play|utility|bill ?pay/i, 'bills'],
  [/amazon|flipkart|myntra|ajio|nykaa|meesho|decathlon|ikea|croma|reliance digital|mall|store|shopping/i, 'shopping'],
  [/bookmyshow|pvr|inox|cinema|movie|concert|steam|playstation|xbox|gaming|event/i, 'entertainment'],
  [/pharmacy|apollo|medplus|1mg|pharmeasy|hospital|clinic|doctor|diagnostic|health|dental|insurance premium|gym|cult\.?fit/i, 'health'],
  [/school|college|tuition|course|udemy|coursera|byju|unacademy|exam fee|books?/i, 'education'],
  [/emi|loan|credit card payment|cc payment|repayment|bajaj finserv|home loan|personal loan/i, 'debt'],
];

const INCOME_RULES: [RegExp, string][] = [
  [/salary|payroll|sal cr|wages|stipend/i, 'salary'],
  [/upwork|fiverr|freelance|invoice|consulting/i, 'freelance'],
  [/dividend|interest|mutual fund|redemption|zerodha|groww/i, 'investment'],
  [/refund|reversal|cashback/i, 'refund'],
];

export function guessCategory(description: string, type: 'income' | 'expense'): string {
  const rules = type === 'income' ? INCOME_RULES : RULES;
  for (const [re, cat] of rules) if (re.test(description)) return cat;
  return type === 'income' ? 'other_income' : 'other';
}

export function isValidCategory(c: string, type: 'income' | 'expense') {
  return type === 'income'
    ? (INCOME_CATEGORIES as readonly string[]).includes(c)
    : (EXPENSE_CATEGORIES as readonly string[]).includes(c);
}
