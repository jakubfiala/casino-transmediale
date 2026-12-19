import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import { useAuth } from '../../helpers/AuthContent';
import Dialog from '../../components/ui/Dialog';
import { findGame } from '../../games/registry';
import type { GameApi, GameApiError, Player, PlayerSlot } from '../../games/sdk';
import { ME_KEY, changeBalance, fetchPlayer, settingsQuery, signInPlayer } from './gamesApi';

interface Opponent extends Player {
  token: string;
}

const OpponentSignIn = ({ open, onDone }: { open: boolean; onDone: (opponent: Opponent | null) => void }) => {
  const { token } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);

  const close = (opponent: Opponent | null) => {
    setUsername('');
    setPassword('');
    setError('');
    onDone(opponent);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await signInPlayer(token, username.trim(), password);
      close({ slot: 2, displayName: result.displayName, balance: result.balance, token: result.token });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => close(null)} title='Add player 2' description='Player 2 signs in with their own card details. You stay signed in.' size='sm' initialFocusRef={usernameRef}>
      <form onSubmit={submit} className='space-y-4'>
        <div>
          <label htmlFor='p2-username' className='field-label'>Username</label>
          <input ref={usernameRef} id='p2-username' className='input' autoComplete='off' autoCapitalize='none' spellCheck='false' value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div>
          <label htmlFor='p2-password' className='field-label'>Password</label>
          <input id='p2-password' type='password' className='input' autoComplete='off' value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p role='alert' className='rounded-sm bg-no-subtle px-3 py-2 text-body-sm text-no'>{error}</p>}
        <button type='submit' className='btn btn-primary btn-lg w-full' disabled={busy || !username || !password}>
          {busy ? 'Signing in…' : 'Sign in player 2'}
        </button>
      </form>
    </Dialog>
  );
};

const GameCrashed = () => (
  <div className='grid min-h-dvh place-items-center p-8 text-center'>
    <div className='space-y-4'>
      <p className='text-2xl font-bold'>This game crashed.</p>
      <Link to='/games' className='casino-btn'>Back to the games</Link>
    </div>
  </div>
);

// Full-page frame around one game: provides its GameApi and an always-visible Home button.
const GamePage = () => {
  const { gameId } = useParams();
  const game = findGame(gameId);
  const { token } = useAuth();
  const settings = useQuery(settingsQuery);
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ME_KEY, queryFn: () => fetchPlayer(token) });
  const [opponent, setOpponent] = useState<Opponent | null>(null);
  const [asking, setAsking] = useState<((opponent: Player | null) => void) | null>(null);

  // Shared with the game grid, so it shows the new balance on the way back.
  const setBalance = useCallback(
    (balance: number) => queryClient.setQueryData<typeof me.data>(ME_KEY, (data) => (data ? { ...data, balance } : data)),
    [queryClient],
  );
  const opponentToken = opponent?.token;

  const change = useCallback(
    async (slot: PlayerSlot, amount: number) => {
      if (!game) throw new Error('No game');
      if (slot === 2 && !opponentToken) throw Object.assign(new Error('Player 2 is not signed in.'), { reason: 'NO_OPPONENT' }) as GameApiError;
      const result = await changeBalance(token, game.id, amount, slot === 2 ? opponentToken : undefined);
      if (slot === 1) setBalance(result.balance);
      else setOpponent((current) => (current ? { ...current, balance: result.balance } : current));
      return result.balance;
    },
    [game, token, opponentToken, setBalance],
  );

  const refresh = useCallback(async () => {
    const [mine, theirs] = await Promise.all([fetchPlayer(token), opponentToken ? fetchPlayer(token, opponentToken) : null]);
    setBalance(mine.balance);
    if (theirs) setOpponent((current) => (current ? { ...current, balance: theirs.balance } : current));
  }, [token, opponentToken, setBalance]);

  const addOpponent = useCallback(() => new Promise<Player | null>((resolve) => setAsking(() => resolve)), []);

  const api: GameApi | null = useMemo(
    () =>
      game && me.data
        ? {
            gameId: game.id,
            player: { slot: 1, displayName: me.data.displayName, balance: me.data.balance },
            opponent: opponent ? { slot: 2, displayName: opponent.displayName, balance: opponent.balance } : null,
            maxChange: me.data.maxChange,
            change,
            refresh,
            addOpponent,
            removeOpponent: () => setOpponent(null),
          }
        : null,
    [game, me.data, opponent, change, refresh, addOpponent],
  );

  if (!game || (game.happyHour && settings.data && !settings.data.happyHour)) return <Navigate replace to='/games' />;

  const { Component } = game;
  return (
    <div className='relative min-h-dvh'>
      <Link to='/games' className='casino-btn fixed left-4 top-4 z-50 min-h-11 px-4 shadow-lg' aria-label='Home: back to all games'>
        <svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
          <path d='M3 11l9-8 9 8' />
          <path d='M5 9.5V20h14V9.5' />
        </svg>
        Home
      </Link>
      {me.isError && <p className='p-20 text-center'>{me.error.message}</p>}
      {api && (
        <ErrorBoundary FallbackComponent={GameCrashed}>
          <Suspense fallback={<p className='grid min-h-dvh place-items-center text-[color:var(--casino-muted)]'>Loading {game.name}…</p>}>
            <Component api={api} />
          </Suspense>
        </ErrorBoundary>
      )}
      <OpponentSignIn
        open={Boolean(asking)}
        onDone={(signedIn) => {
          if (signedIn) setOpponent(signedIn);
          asking?.(signedIn ? { slot: 2, displayName: signedIn.displayName, balance: signedIn.balance } : null);
          setAsking(null);
        }}
      />
    </div>
  );
};

export default GamePage;
