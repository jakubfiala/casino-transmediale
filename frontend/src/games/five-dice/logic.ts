// Scoring for Five Dice: each turn's final dice score their single best combination.

export const STAKES = [5, 10, 25, 50] as const;
export const ROUNDS = 3;
export const ROLLS_PER_TURN = 3;

export const rollDie = (random = Math.random) => 1 + Math.floor(random() * 6);

export interface Score {
  label: string;
  points: number;
}

const sum = (dice: number[]) => dice.reduce((a, b) => a + b, 0);

const longestRun = (dice: number[]) => {
  const faces = new Set(dice);
  let best = 0;
  for (let start = 1; start <= 6; start++) {
    let n = 0;
    while (faces.has(start + n)) n++;
    best = Math.max(best, n);
  }
  return best;
};

export const bestScore = (dice: number[]): Score => {
  const counts = [1, 2, 3, 4, 5, 6].map((face) => dice.filter((d) => d === face).length).sort((a, b) => b - a);
  const run = longestRun(dice);
  const options: Score[] = [];
  if (counts[0] === 5) options.push({ label: 'Five of a kind', points: 50 });
  if (run >= 5) options.push({ label: 'Large straight', points: 40 });
  if (run >= 4) options.push({ label: 'Small straight', points: 30 });
  if (counts[0] === 3 && counts[1] === 2) options.push({ label: 'Full house', points: 25 });
  if (counts[0] >= 4) options.push({ label: 'Four of a kind', points: sum(dice) });
  if (counts[0] >= 3) options.push({ label: 'Three of a kind', points: sum(dice) });
  // Chance last, so a named combination wins a tie.
  options.push({ label: 'Chance', points: sum(dice) });
  return options.reduce((best, option) => (option.points > best.points ? option : best));
};
