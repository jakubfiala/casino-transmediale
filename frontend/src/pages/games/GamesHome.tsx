import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../helpers/AuthContent';
import { isStaff } from '../../helpers/isStaff';
import Icon from '../../components/ui/Icon';
import Switch from '../../components/ui/Switch';
import { toast } from '../../components/ui/Toast';
import { games } from '../../games/registry';
import { formatNumber } from '../../utils/format';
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
    <div className='flex items-center gap-3 uppercase'>
      <span aria-hidden='true'>Happy hour</span>
      <Switch checked={on} onChange={() => toggle.mutate()} disabled={toggle.isPending} label='Happy hour' />
    </div>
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
    <>
      <header className='sticky top-0 z-nav bg-strip text-on-strip'>
        <div className='mx-auto flex min-h-16 max-w-content flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6 lg:px-8'>
          <h1 className='text-[1.25rem] uppercase leading-none tracking-[0.02em] sm:text-[1.5rem]'>Casino Transmediale</h1>
          <div className='ml-auto flex flex-wrap items-center gap-x-6 gap-y-2'>
            {isStaff(usertype, moderatorStatus) && settings.data && <HappyHourSwitch on={happyHour} />}
            {me.data && (
              <p className='flex items-center gap-1.5'>
                <span className='sr-only'>Balance:</span>
                <span className='leading-none' aria-hidden='true'>◘</span>
                <span className='font-num text-body-sm leading-none'>{formatNumber(me.data.balance)}</span>
              </p>
            )}
            <button type='button' className='inline-flex min-h-11 items-center gap-2 px-3 uppercase transition-colors hover:bg-on-strip/15' onClick={logout}>
              <Icon name='logout' />
              Sign out
            </button>
          </div>
        </div>
        <p className='bg-msg py-0.5 text-body-sm uppercase text-on-msg'>
          <span className='mx-auto block max-w-content px-4 sm:px-6 lg:px-8'>Welcome{me.data && `, ${me.data.displayName}`}. Pick a game.</span>
        </p>
      </header>

      <main className='mx-auto max-w-content px-4 py-8 sm:px-6 lg:px-8'>
        <div className='mb-6 flex flex-wrap items-center justify-between gap-4'>
          <h2 className='page-title'>Games</h2>
          {happyHour && <p className='bg-accent px-3 py-1 uppercase text-on-accent'>★ Happy hour ★</p>}
        </div>

        <ul className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3'>
          {visible.map((game, k) => (
            <li key={game.id}>
              <Link to={`/games/${game.id}`} className='panel group flex h-full flex-col transition-colors hover:border-accent focus-visible:border-accent'>
                <h3 className='strip group-hover:bg-accent group-hover:text-on-accent group-focus-visible:bg-accent group-focus-visible:text-on-accent'>
                  <span><span aria-hidden='true'>{k + 1}) </span>{game.name}</span>
                </h3>
                {/* Screened over strip blue, so every cover is blue and white until it is picked. */}
                <div className='aspect-[4/3] bg-strip'>
                  {game.cover && <img src={game.cover} alt='' className='h-full w-full object-cover mix-blend-screen grayscale group-hover:mix-blend-normal group-hover:grayscale-0 group-focus-visible:mix-blend-normal group-focus-visible:grayscale-0' />}
                </div>
                <div className='p-4'>
                  <p className='line-clamp-2 text-fg-secondary'>{game.description}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p className='panel panel-pad text-center text-fg-muted'>No games right now.</p>}
      </main>
    </>
  );
};

export default GamesHome;
