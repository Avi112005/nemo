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

/**
 * `words` must stand alone, so "emi" doesn't match Chemist, "ola" Coca Cola or "rent"
 * Current account. `brands` are distinctive enough to match inside run-together bank
 * text like NETFLIXCOM. Digits, slashes and dots count as word edges.
 */
const rule = (words: string, brands = '') => new RegExp(`(?<![a-z])(?:${words})(?![a-z])${brands ? `|${brands}` : ''}`, 'i');

// First match wins, so specific merchants sit above general words like "store".
const RULES: [RegExp, string][] = [
  [rule('rent|landlord|lease|housing|maintenance charges|society'), 'housing'],
  [rule('subscriptions?|adobe|notion|disney|audible', 'netflix|spotify|prime video|amazon ?prime|hotstar|youtube ?premium|apple\\.com|icloud|google one|chatgpt|openai|jiocinema|zee5|sonyliv'), 'subscriptions'],
  [rule('kirana|dmart|more retail|groceries|grocery|grocers?|supermarket|tesco', 'instamart|bigbasket|blinkit(?! cafe)|zepto|reliance fresh|nature\'?s basket|walmart|whole foods'), 'groceries'],
  [rule('restaurants?|cafe|coffee|pizza|kfc|burgers?|dine|dining|eatery|chai|bakery', 'swiggy|zomato|starbucks|domino|mcdonald|uber ?eats|blinkit cafe'), 'dining'],
  [rule('ola|lyft|metro|railways?|petrol|fuel|hpcl|bpcl|iocl|shell|parking|toll|bus|cabs?|taxi|tyres?', '(?<![a-z])uber|olacabs|rapido|irctc|redbus|indian ?oil|fastag'), 'transport'],
  [rule('electric(?:ity)?|adani|water (?:bill|board|supply|tax|charges)|gas bill|jio|dth|internet|utilit(?:y|ies)|bill ?pay(?:ment)?|bsnl|vi postpaid|mobile recharge', 'bescom|tata ?power|broadband|airtel|vodafone|act fibernet|tata ?play'), 'bills'],
  [rule('pharmacy|chemists?|clinic|doctor|dental|dentist|gym|apollo|opticals?|medicals?|insurance premium', 'medplus|1mg|pharmeasy|hospital|diagnostic|health|cult\\.?fit'), 'health'],
  [rule('emis?|loans?|credit card payment|cc payment|repayment', 'bajaj finserv'), 'debt'],
  [rule('school|college|tuition|courses?|exam fees?|books?', 'udemy|coursera|byju|unacademy'), 'education'],
  [rule('pvr|inox|cinemas?|movies?|concerts?|steam|xbox|gaming|events?', 'bookmyshow|playstation'), 'entertainment'],
  [rule('ajio|croma|mall|stores?|shopping', 'amazon|flipkart|myntra|nykaa|meesho|decathlon|ikea|reliance digital'), 'shopping'],
];

const INCOME_RULES: [RegExp, string][] = [
  [rule('sal cr|wages|stipend', 'salary|payroll'), 'salary'],
  [rule('invoice|consulting', 'upwork|fiverr|freelance'), 'freelance'],
  [rule('dividend|interest|mutual fund|redemption', 'zerodha|groww'), 'investment'],
  [rule('refund|reversal', 'cashback'), 'refund'],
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
