import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../helpers/AuthContent';
import { isStaff } from '../../api/staffTagsApi';
import { toast } from '../../components/ui/Toast';
import { games } from '../../games/registry';
import { formatCoins } from '../../games/sdk';
import { ME_KEY, fetchPlayer, setHappyHour, settingsKey, settingsQuery } from './gamesApi';

const HappyHourSwitch = ({ on }: { on: boolean }) => {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => setHappyHour(!on, token),
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
      toast(settings.happyHour ? 'Happy hour is on.' : 'Happy hour is off.');
    },
    onError: (error) => toast(error.message, { tone: 'error' }),
  });
  return (
    <label className='flex items-center gap-3 font-semibold'>
      Happy hour
      <button type='button' role='switch' aria-checked={on} className='casino-switch' disabled={toggle.isPending} onClick={() => toggle.mutate()}>
        <span className='sr-only'>Happy hour</span>
      </button>
    </label>
  );
};

// The game floor for signed-in players.
const GamesHome = () => {
  const { token, usertype, moderatorStatus, logout } = useAuth();
  const settings = useQuery(settingsQuery);
  const me = useQuery({ queryKey: ME_KEY, queryFn: () => fetchPlayer(token) });
  const happyHour = Boolean(settings.data?.happyHour);
  const visible = games.filter((game) => !game.happyHour || happyHour);

  return (
    <div className='mx-auto max-w-7xl px-6 py-8'>
      <header className='mb-10 flex flex-wrap items-center justify-between gap-6'>
        <div>
          <h1 className='text-4xl font-extrabold tracking-tight'>Casino Transmediale</h1>
          {me.data && (
            <p className='mt-1 text-lg text-[color:var(--casino-muted)]'>
              {me.data.displayName} · <span className='font-bold text-[color:var(--casino-gold)]'>{formatCoins(me.data.balance)}</span>
            </p>
          )}
        </div>
        <div className='flex flex-wrap items-center gap-6'>
          {isStaff(usertype, moderatorStatus) && settings.data && <HappyHourSwitch on={happyHour} />}
          <button type='button' className='casino-btn' onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      {happyHour && <p className='mb-6 text-center text-xl font-bold text-[color:var(--casino-pink)]'>★ Happy hour! ★</p>}

      <ul className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
        {visible.map((game) => (
          <li key={game.id}>
            <Link to={`/games/${game.id}`} className='casino-card h-full'>
              {game.cover ? <img src={game.cover} alt='' /> : <div className='aspect-[4/3] bg-[color:var(--casino-line)]' />}
              <div className='space-y-1 p-4'>
                <h2 className='text-xl font-bold'>{game.name}</h2>
                <p className='casino-clamp-2 text-[color:var(--casino-muted)]'>{game.description}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p className='text-center text-[color:var(--casino-muted)]'>No games right now.</p>}
    </div>
  );
};

export default GamesHome;
