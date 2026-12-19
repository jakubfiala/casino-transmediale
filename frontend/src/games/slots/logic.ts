// Reel maths for Neon Slots. Every reel uses the same weighted strip; returns ≈ 92% of stakes.

export const SYMBOLS = {
  cherry: { glyph: '🍒', weight: 6, three: 8 },
  lemon: { glyph: '🍋', weight: 5, three: 10 },
  star: { glyph: '⭐', weight: 4, three: 12 },
  bell: { glyph: '🔔', weight: 3, three: 15 },
  gem: { glyph: '💎', weight: 2, three: 18 },
  seven: { glyph: '7', weight: 1, three: 20 },
} as const;

export type Symbol = keyof typeof SYMBOLS;
export const SYMBOL_NAMES = Object.keys(SYMBOLS) as Symbol[];
export const BETS = [1, 2, 5] as const;
const TOTAL_WEIGHT = SYMBOL_NAMES.reduce((sum, s) => sum + SYMBOLS[s].weight, 0);

export const randomSymbol = (random = Math.random): Symbol => {
  let roll = random() * TOTAL_WEIGHT;
  for (const s of SYMBOL_NAMES) {
    roll -= SYMBOLS[s].weight;
    if (roll < 0) return s;
  }
  return SYMBOL_NAMES[0];
};

/** What a spin returns, as a multiple of the bet (0 = lose the bet, 1 = bet back). */
export const payout = ([a, b, c]: Symbol[]): number => {
  if (a === b && b === c) return SYMBOLS[a].three;
  if ([a, b, c].filter((s) => s === 'cherry').length === 2) return 2;
  if (a === b) return 1;
  return 0;
};

/** Exact expected return per unit staked. */
export const returnToPlayer = () => {
  let total = 0;
  for (const a of SYMBOL_NAMES)
    for (const b of SYMBOL_NAMES)
      for (const c of SYMBOL_NAMES)
        total += ((SYMBOLS[a].weight * SYMBOLS[b].weight * SYMBOLS[c].weight) / TOTAL_WEIGHT ** 3) * payout([a, b, c]);
  return total;
};
