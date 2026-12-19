import { describe, expect, it } from 'vitest';
import { BETS, SYMBOLS, payout, randomSymbol, returnToPlayer } from './logic';

describe('Neon Slots maths', () => {
  it('keeps a small house edge', () => {
    expect(returnToPlayer()).toBeGreaterThan(0.88);
    expect(returnToPlayer()).toBeLessThan(0.96);
  });

  it('pays the table', () => {
    expect(payout(['seven', 'seven', 'seven'])).toBe(20);
    expect(payout(['cherry', 'lemon', 'cherry'])).toBe(2);
    expect(payout(['bell', 'bell', 'gem'])).toBe(1);
    expect(payout(['bell', 'gem', 'bell'])).toBe(0);
  });

  it('never wins more than the server allows in one change', () => {
    const best = Math.max(...Object.values(SYMBOLS).map((s) => s.three));
    expect(Math.max(...BETS) * (best - 1)).toBeLessThanOrEqual(100);
  });

  it('draws by weight', () => {
    expect(randomSymbol(() => 0)).toBe('cherry');
    expect(randomSymbol(() => 0.999)).toBe('seven');
  });
});
