import { Platform, type TextStyle } from 'react-native';

/**
 * Nemo design tokens.
 * Palette is lifted from the character itself: warm paper background, Nemo's
 * mint body, the sunshine sparkle, the blush. Coral is reserved for "over".
 */
export const C = {
  paper: '#FBF6EE',
  paper2: '#F4ECDF',
  card: '#FFFFFF',
  line: '#EBE2D3',
  lineSoft: '#F1EADF',

  ink: '#14211F',
  ink2: '#56625F',
  ink3: '#929B97',
  inkInverse: '#FFFDF8',

  mint: '#4FD8C4',
  mintDeep: '#17A592',
  mintInk: '#0B5E55',
  mintTint: '#DDF5EF',
  mintWash: '#EEFAF6',

  sun: '#FFC53D',
  sunTint: '#FFF1CC',
  coral: '#F2675A',
  coralTint: '#FDE5E1',
  blush: '#FF9DA3',
  plum: '#5E4B8B',
  plumTint: '#ECE7F6',

  night: '#0F2A27', // dark hero surfaces
  night2: '#163632',
} as const;

/** Category colours: harmonious, distinguishable, never neon. */
export const CAT: Record<string, { color: string; tint: string; icon: string; label: string }> = {
  housing: { color: '#3B7DD8', tint: '#E3EDFB', icon: 'home', label: 'Housing' },
  groceries: { color: '#1E8A57', tint: '#E0F4EA', icon: 'basket', label: 'Groceries' },
  dining: { color: '#F59A4A', tint: '#FDEBDC', icon: 'bowl', label: 'Food & dining' },
  transport: { color: '#7A62D8', tint: '#ECE7FB', icon: 'car', label: 'Transport' },
  bills: { color: '#C98E0E', tint: '#FBF0D3', icon: 'bolt', label: 'Bills & utilities' },
  shopping: { color: '#E0578E', tint: '#FBE3EC', icon: 'bag', label: 'Shopping' },
  entertainment: { color: '#9A4FC9', tint: '#F2E6F9', icon: 'ticket', label: 'Entertainment' },
  subscriptions: { color: '#1F9FB5', tint: '#DDF2F6', icon: 'repeat', label: 'Subscriptions' },
  health: { color: '#E2574C', tint: '#FCE4E1', icon: 'heart', label: 'Health' },
  education: { color: '#4C6FBF', tint: '#E5EAF7', icon: 'book', label: 'Education' },
  debt: { color: '#8C6A4F', tint: '#F1E9E2', icon: 'bank', label: 'Loan & EMI' },
  other: { color: '#7D8783', tint: '#ECEFEE', icon: 'dots', label: 'Other' },
  salary: { color: '#17A592', tint: '#DDF5EF', icon: 'briefcase', label: 'Salary' },
  freelance: { color: '#2F8F7F', tint: '#DDF0EC', icon: 'laptop', label: 'Freelance' },
  business: { color: '#3F7F6A', tint: '#E0EFE9', icon: 'store', label: 'Business' },
  investment: { color: '#5A8F3F', tint: '#E6F1DF', icon: 'chart', label: 'Investments' },
  gift: { color: '#D16BA5', tint: '#F8E4EF', icon: 'gift', label: 'Gift' },
  refund: { color: '#4C9BB5', tint: '#E2F0F5', icon: 'undo', label: 'Refund' },
  other_income: { color: '#17A592', tint: '#DDF5EF', icon: 'plus', label: 'Other income' },
};
export const EXPENSE_CATS = ['housing', 'groceries', 'dining', 'transport', 'bills', 'shopping', 'entertainment', 'subscriptions', 'health', 'education', 'debt', 'other'];
export const INCOME_CATS = ['salary', 'freelance', 'business', 'investment', 'gift', 'refund', 'other_income'];
export const cat = (k: string) => CAT[k] ?? CAT.other;

export const F = {
  display: 'Fraunces_600SemiBold',
  displayBold: 'Fraunces_700Bold',
  displayItalic: 'Fraunces_500Medium_Italic',
  body: 'PlusJakartaSans_500Medium',
  regular: 'PlusJakartaSans_400Regular',
  semi: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
};

export const R = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, pill: 999 };
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, page: 20 };

const num: TextStyle = { fontVariant: ['tabular-nums'] };
export const T = {
  hero: { fontFamily: F.display, fontSize: 48, lineHeight: 54, letterSpacing: -1.5, color: C.ink, ...num } as TextStyle,
  h1: { fontFamily: F.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.8, color: C.ink } as TextStyle,
  h2: { fontFamily: F.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.4, color: C.ink } as TextStyle,
  h3: { fontFamily: F.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: C.ink } as TextStyle,
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink } as TextStyle,
  bodySm: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.ink2 } as TextStyle,
  label: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, letterSpacing: 0.2, color: C.ink2 } as TextStyle,
  eyebrow: { fontFamily: F.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase', color: C.ink3 } as TextStyle,
  money: { fontFamily: F.bold, fontSize: 15, color: C.ink, ...num } as TextStyle,
  moneyLg: { fontFamily: F.display, fontSize: 26, letterSpacing: -0.5, color: C.ink, ...num } as TextStyle,
};

export const shadow = (level: 1 | 2 | 3 = 1) =>
  Platform.select({
    web: { boxShadow: ['0 1px 2px rgba(60,40,10,0.05), 0 4px 14px rgba(60,40,10,0.05)', '0 2px 6px rgba(60,40,10,0.06), 0 10px 30px rgba(60,40,10,0.08)', '0 8px 40px rgba(20,33,31,0.18)'][level - 1] } as any,
    default: {
      shadowColor: '#3C280A',
      shadowOpacity: [0.06, 0.09, 0.18][level - 1],
      shadowRadius: [10, 20, 30][level - 1],
      shadowOffset: { width: 0, height: [3, 8, 14][level - 1] },
      elevation: [2, 5, 10][level - 1],
    },
  });
