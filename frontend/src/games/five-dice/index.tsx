import { useState } from 'react';
import { formatCoins } from '../sdk';
import type { GameApiError, GameProps, Player, PlayerSlot } from '../sdk';
import { ROLLS_PER_TURN, ROUNDS, STAKES, bestScore, rollDie } from './logic';
import type { Score } from './logic';
import './five-dice.css';

type Phase = 'lobby' | 'playing' | 'done';

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

const Die = ({ value, held, rolling, onClick, disabled }: { value: number; held: boolean; rolling: boolean; onClick: () => void; disabled: boolean }) => (
  <button
    type='button'
    className={`dice-die${held ? ' dice-held' : ''}${rolling && !held ? ' dice-rolling' : ''}`}
    onClick={onClick}
    disabled={disabled}
    aria-pressed={held}
    aria-label={`${value}${held ? ', kept' : ''}`}
  >
    {Array.from({ length: 9 }, (_, i) => (
      <span key={i} className={PIPS[value].includes(i) ? 'dice-pip' : undefined} />
    ))}
  </button>
);

const FiveDice = ({ api }: GameProps) => {
  const [phase, setPhase] = useState<Phase>('lobby');
  const [stake, setStake] = useState<number>(STAKES[0]);
  const [turn, setTurn] = useState<PlayerSlot>(1);
  const [scores, setScores] = useState<Record<PlayerSlot, Score[]>>({ 1: [], 2: [] });
  const [dice, setDice] = useState<number[]>([1, 2, 3, 4, 5]);
  const [held, setHeld] = useState<boolean[]>([false, false, false, false, false]);
  const [rollsLeft, setRollsLeft] = useState(ROLLS_PER_TURN);
  const [rolling, setRolling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const players: Record<PlayerSlot, Player | null> = { 1: api.player, 2: api.opponent };
  const total = (slot: PlayerSlot) => scores[slot].reduce((sum, s) => sum + s.points, 0);
  const canAfford = api.player.balance >= stake && (api.opponent?.balance ?? 0) >= stake;

  const fail = (err: unknown) => setMessage((err as GameApiError).message);

  const addOpponent = async () => {
    setMessage('');
    await api.addOpponent();
  };

  // Both players put their stake in the pot up front; the winner takes it all at the end.
  const start = async () => {
    setBusy(true);
    setMessage('');
    try {
      await api.change(1, -stake);
      try {
        await api.change(2, -stake);
      } catch (err) {
        await api.change(1, stake);
        throw err;
      }
      setScores({ 1: [], 2: [] });
      setTurn(1);
      newTurn();
      setPhase('playing');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const newTurn = () => {
    setHeld([false, false, false, false, false]);
    setRollsLeft(ROLLS_PER_TURN);
  };

  const roll = () => {
    setRolling(true);
    setDice((current) => current.map((d, i) => (held[i] ? d : rollDie())));
    setRollsLeft((n) => n - 1);
    window.setTimeout(() => setRolling(false), 450);
  };

  const score = async () => {
    const next = { ...scores, [turn]: [...scores[turn], bestScore(dice)] };
    setScores(next);
    const roundsDone = next[1].length === ROUNDS && next[2].length === ROUNDS;
    if (!roundsDone) {
      setTurn(turn === 1 ? 2 : 1);
      newTurn();
      return;
    }
    setPhase('done');
    const [one, two] = [next[1], next[2]].map((list) => list.reduce((sum, s) => sum + s.points, 0));
    setBusy(true);
    try {
      if (one === two) {
        await api.change(1, stake);
        await api.change(2, stake);
        setMessage('A tie! Both stakes go back.');
      } else {
        const winner: PlayerSlot = one > two ? 1 : 2;
        await api.change(winner, 2 * stake);
        setMessage(`${players[winner]?.displayName} wins ${formatCoins(2 * stake)}!`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const current = bestScore(dice);
  const hasRolled = rollsLeft < ROLLS_PER_TURN;

  return (
    <div className='dice'>
      <h1 className='dice-title'>Five Dice</h1>

      <div className='dice-board'>
        {([1, 2] as PlayerSlot[]).map((slot) => {
          const player = players[slot];
          return (
            <section key={slot} className={`dice-player${phase === 'playing' && turn === slot ? ' dice-player-turn' : ''}`} aria-label={`Player ${slot}`}>
              <p className='dice-player-label'>Player {slot}</p>
              {player ? (
                <>
                  <p className='dice-player-name'>{player.displayName}</p>
                  <p className='dice-player-balance'>{formatCoins(player.balance)}</p>
                  <ol className='dice-rounds'>
                    {Array.from({ length: ROUNDS }, (_, i) => (
                      <li key={i}>
                        <span>Round {i + 1}</span>
                        <span>{scores[slot][i] ? `${scores[slot][i].label} · ${scores[slot][i].points}` : '–'}</span>
                      </li>
                    ))}
                  </ol>
                  <p className='dice-total'>Total {total(slot)}</p>
                  {slot === 2 && phase !== 'playing' && (
                    <button type='button' className='dice-link' onClick={api.removeOpponent}>
                      Change player 2
                    </button>
                  )}
                </>
              ) : (
                <button type='button' className='dice-btn dice-btn-gold' onClick={addOpponent}>
                  Add player 2
                </button>
              )}
            </section>
          );
        })}
      </div>

      {phase === 'playing' ? (
        <div className='dice-table'>
          <p className='dice-turn' aria-live='polite'>
            {players[turn]?.displayName}’s turn · round {scores[turn].length + 1} of {ROUNDS} · {rollsLeft} roll{rollsLeft === 1 ? '' : 's'} left
          </p>
          <div className='dice-row'>
            {dice.map((value, i) => (
              <Die
                key={i}
                value={value}
                held={held[i]}
                rolling={rolling}
                disabled={!hasRolled || rollsLeft === 0 || rolling}
                onClick={() => setHeld((h) => h.map((x, j) => (j === i ? !x : x)))}
              />
            ))}
          </div>
          <p className='dice-hint'>{hasRolled ? `Tap dice to keep them. Now worth: ${current.label} · ${current.points}` : 'Roll the dice to start your turn.'}</p>
          <div className='dice-actions'>
            <button type='button' className='dice-btn dice-btn-gold' onClick={roll} disabled={rollsLeft === 0 || rolling}>
              Roll
            </button>
            <button type='button' className='dice-btn' onClick={score} disabled={!hasRolled || rolling || busy}>
              Score {hasRolled ? current.points : ''}
            </button>
          </div>
        </div>
      ) : (
        <div className='dice-table'>
          {phase === 'done' && <p className='dice-result'>{message || 'Game over.'}</p>}
          <fieldset className='dice-stakes'>
            <legend>Stake per player</legend>
            {STAKES.map((amount) => (
              <button key={amount} type='button' aria-pressed={stake === amount} onClick={() => setStake(amount)}>
                {amount}
              </button>
            ))}
          </fieldset>
          <p className='dice-hint'>Both players pay {formatCoins(stake)} into the pot when the game starts; the winner takes {formatCoins(2 * stake)}. Leaving mid-game forfeits the pot.</p>
          <button type='button' className='dice-btn dice-btn-gold dice-btn-lg' onClick={start} disabled={!api.opponent || !canAfford || busy}>
            {phase === 'done' ? 'Play again' : 'Start game'}
          </button>
          {api.opponent && !canAfford && <p className='dice-hint'>Someone doesn’t have {formatCoins(stake)}. Pick a smaller stake.</p>}
        </div>
      )}
      {message && phase !== 'done' && (
        <p role='alert' className='dice-error'>
          {message}
        </p>
      )}
    </div>
  );
};

export default FiveDice;
