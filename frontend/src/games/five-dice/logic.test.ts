import { describe, expect, it } from 'vitest';
import { STAKES, bestScore, rollDie } from './logic';

describe('Five Dice scoring', () => {
  it.each([
    [[6, 6, 6, 6, 6], 'Five of a kind', 50],
    [[2, 3, 4, 5, 6], 'Large straight', 40],
    [[1, 2, 3, 4, 4], 'Small straight', 30],
    [[2, 2, 3, 3, 3], 'Full house', 25],
    [[6, 6, 6, 6, 1], 'Four of a kind', 25],
    [[6, 6, 6, 5, 4], 'Three of a kind', 27],
    [[1, 1, 3, 5, 6], 'Chance', 16],
  ])('%j scores %s', (dice, label, points) => {
    expect(bestScore(dice)).toEqual({ label, points });
  });

  it('keeps the pot within one server change', () => {
    expect(2 * Math.max(...STAKES)).toBeLessThanOrEqual(100);
  });

  it('rolls 1 to 6', () => {
    expect(rollDie(() => 0)).toBe(1);
    expect(rollDie(() => 0.9999)).toBe(6);
  });
});
