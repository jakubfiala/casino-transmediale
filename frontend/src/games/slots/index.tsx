import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { formatCoins } from '../sdk';
import type { GameApiError, GameProps } from '../sdk';
import { BETS, SYMBOLS, SYMBOL_NAMES, payout, randomSymbol } from './logic';
import type { Symbol } from './logic';
import winSound from './win.wav';
import './slots.css';

const STRIP_LENGTH = 24;
const SPIN_MS = [1100, 1500, 1900];

interface Reel {
  strip: Symbol[];
  spinId: number;
}

const startReels = (): Reel[] => [0, 1, 2].map(() => ({ strip: [randomSymbol()], spinId: 0 }));

const Glyph = ({ symbol }: { symbol: Symbol }) => (
  <span className={symbol === 'seven' ? 'slots-seven' : undefined}>{SYMBOLS[symbol].glyph}</span>
);

const Slots = ({ api }: GameProps) => {
  const [bet, setBet] = useState<number>(BETS[0]);
  const [reels, setReels] = useState<Reel[]>(startReels);
  const [spinning, setSpinning] = useState(false);
  // While the reels turn, show the balance before the outcome so it doesn't give the result away.
  const [shownBalance, setShownBalance] = useState<number | null>(null);
  const [message, setMessage] = useState('Pick a bet and pull.');
  const [lastWin, setLastWin] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);

  const balance = shownBalance ?? api.player.balance;

  const spin = useCallback(async () => {
    if (spinning) return;
    if (api.player.balance < bet) {
      setMessage('Not enough money for that bet.');
      return;
    }
    const result = [randomSymbol(), randomSymbol(), randomSymbol()];
    const multiple = payout(result);
    const net = bet * (multiple - 1);
    setSpinning(true);
    setLastWin(0);
    setMessage('Spinning…');
    const before = api.player.balance;
    try {
      // Settle first: if the server refuses, the reels don't move.
      if (net !== 0) await api.change(1, net);
    } catch (err) {
      setSpinning(false);
      setMessage((err as GameApiError).message);
      return;
    }
    setShownBalance(before - bet);
    setReels((current) =>
      current.map((reel, i) => ({
        strip: [reel.strip[reel.strip.length - 1], ...Array.from({ length: STRIP_LENGTH - 2 }, () => randomSymbol()), result[i]],
        spinId: reel.spinId + 1,
      })),
    );
    window.setTimeout(() => {
      setSpinning(false);
      setShownBalance(null);
      const won = bet * multiple;
      setLastWin(won);
      if (multiple >= 2) {
        setMessage(`You win ${formatCoins(won)}!`);
        audio.current?.play().catch(() => {});
      } else {
        setMessage(multiple === 1 ? 'Bet back.' : 'No luck. Again?');
      }
    }, SPIN_MS[2] + 100);
  }, [api, bet, spinning]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        spin();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spin]);

  return (
    <div className='slots'>
      <audio ref={audio} src={winSound} preload='auto' />
      <div className='slots-cabinet'>
        <h1 className='slots-title'>Neon Slots</h1>
        <div className='slots-window' aria-live='polite' aria-label={spinning ? 'Reels spinning' : `Reels: ${reels.map((r) => r.strip[r.strip.length - 1]).join(', ')}`}>
          {reels.map((reel, i) => (
            <div key={i} className='slots-reel'>
              <div
                key={reel.spinId}
                className={reel.spinId ? 'slots-strip slots-strip-spin' : 'slots-strip'}
                style={{ '--end': `calc(-${reel.strip.length - 1} * var(--cell))`, '--dur': `${SPIN_MS[i]}ms` } as CSSProperties}
              >
                {reel.strip.map((symbol, j) => (
                  <div key={j} className='slots-cell'>
                    <Glyph symbol={symbol} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className='slots-payline' aria-hidden='true' />
        </div>

        <p className={lastWin > bet ? 'slots-message slots-message-win' : 'slots-message'} role='status'>
          {message}
        </p>

        <div className='slots-controls'>
          <div className='slots-meter'>
            <span>Balance</span>
            <strong>{formatCoins(balance)}</strong>
          </div>
          <fieldset className='slots-bets'>
            <legend>Bet</legend>
            {BETS.map((amount) => (
              <button key={amount} type='button' aria-pressed={bet === amount} disabled={spinning} onClick={() => setBet(amount)}>
                {amount}
              </button>
            ))}
          </fieldset>
          <button type='button' className='slots-spin' onClick={spin} disabled={spinning || api.player.balance < bet}>
            {spinning ? '…' : 'Spin'}
          </button>
        </div>
      </div>

      <section className='slots-paytable' aria-labelledby='paytable'>
        <h2 id='paytable'>Pays (× bet)</h2>
        <ul>
          {[...SYMBOL_NAMES].reverse().map((s) => (
            <li key={s}>
              <span>
                <Glyph symbol={s} />
                <Glyph symbol={s} />
                <Glyph symbol={s} />
              </span>
              <strong>{SYMBOLS[s].three}×</strong>
            </li>
          ))}
          <li>
            <span>Any two 🍒</span>
            <strong>2×</strong>
          </li>
          <li>
            <span>Pair on reels 1–2</span>
            <strong>bet back</strong>
          </li>
        </ul>
      </section>
    </div>
  );
};

export default Slots;
