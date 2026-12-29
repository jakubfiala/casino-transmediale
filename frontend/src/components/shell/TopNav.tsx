import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { unreadCountQuery } from '../../api/notificationsApi';
import { privateProfileQuery } from '../../api/userQueries';
import Icon from '../ui/Icon';
import BrandMark from './BrandMark';
import ThemeSwitcher from './ThemeSwitcher';
import LoginModalButton from '../modals/login/LoginModalClick';
import useNavigation from './useNavigation';
import useUserCredit from '../utils/userFinanceTools/FetchUserCredit';
import { formatNumber } from '../../utils/format';
import type { NavItem } from './useNavigation';

type RouteLocation = ReturnType<typeof useLocation>;

export const isActivePath = (item: Pick<NavItem, 'to' | 'exact'>, location: Pick<RouteLocation, 'pathname' | 'search'>) => {
  if (item.to.includes('?')) return `${location.pathname}${location.search}` === item.to;
  if (item.exact) return location.pathname === item.to;
  return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
};

const BAR_LINKS = new Set(['/markets', '/leaderboard', '/stats', '/tags', '/polls', '/notifications']);

const BalancePill = ({ username, className = '' }: { username: string | null | undefined; className?: string }) => {
  const { userCredit, loading } = useUserCredit(username);
  const known = !loading && userCredit !== null && userCredit !== undefined;
  return (
    <Link
      to='/profile'
      className={`items-center gap-1.5 px-2 py-1 text-on-strip hover:underline ${className}`}
      aria-label={known ? `Balance: ${userCredit} credits` : 'Your balance'}
    >
      <span className='text-body leading-none' aria-hidden='true'>◘</span>
      {known ? <span className='font-num text-[0.8125rem] leading-none'>{formatNumber(userCredit)}</span> : <span className='h-4 w-10 animate-pulse bg-on-strip/30' aria-hidden='true' />}
    </Link>
  );
};

const SearchPill = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const urlQuery = new URLSearchParams(location.search).get('q') || '';
  const [value, setValue] = useState(urlQuery);

  useEffect(() => setValue(urlQuery), [urlQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Inside a topic the search stays scoped to it; anywhere else it searches every market.
  const searchBase = location.pathname.startsWith('/markets/topic/') ? location.pathname : '/markets';
  const go = (q: string, replace = false) => {
    const target = q.trim() ? `${searchBase}?q=${encodeURIComponent(q.trim())}` : searchBase;
    navigate(target, { replace });
  };

  return (
    <form
      role='search'
      className='relative hidden max-w-[560px] flex-1 md:block'
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
    >
      <label htmlFor='global-search' className='sr-only'>Search markets</label>
      <Icon name='search' size={18} className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted' />
      <input
        ref={inputRef}
        id='global-search'
        type='search'
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          // On the markets page results follow the typing; elsewhere Enter takes you there.
          if (location.pathname === searchBase) go(e.target.value, true);
        }}
        placeholder='Search markets'
        autoComplete='off'
        className='h-10 w-full border border-on-strip/40 bg-canvas pl-10 pr-12 text-body-sm text-fg placeholder:text-fg-muted transition-colors focus:border-accent focus:outline-none'
      />
      <kbd className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 border border-border-strong px-1.5 font-sans text-micro text-fg-muted' aria-hidden='true'>/</kbd>
    </form>
  );
};

const MenuLink = ({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) => (
  <li>
    <Link to={item.to} onClick={onNavigate} className='flex h-11 items-center gap-3 rounded-md px-3 text-body-sm text-fg hover:bg-surface-2'>
      <Icon name={item.icon} size={18} className='text-fg-muted' />
      <span className='flex-1'>{item.label}</span>
      {item.badge ? <span className='chip chip-accent tabular' aria-label={`${item.badge} pending`}>{item.badge > 99 ? '99+' : item.badge}</span> : null}
    </Link>
  </li>
);

// Up to two initials ("Lucky Duck" -> "LD"); Array.from keeps emoji and accented letters whole.
export const initialsFor = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase() || '?';

// Account and overflow menu: profile, governance tools, theme, sign out. On phones it also carries
// the destinations that are not in the bottom bar, and on tablets the ones the top bar hides.
const AccountMenu = () => {
  const nav = useNavigation();
  const { isLoggedIn, username, token, usertype, primary, admin, mobileTabs, logout, changePasswordNeeded, pendingReviewCount } = nav;
  // Same cache entry the auth provider fills on login; the username stands in until it arrives.
  const { data: profile } = useQuery({ ...privateProfileQuery(username, token), enabled: Boolean(isLoggedIn && username && token) });
  const displayName = profile?.displayname || username || '';
  const initials = initialsFor(displayName);
  const emoji = profile?.personalEmoji;
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const tabPaths = new Set(mobileTabs.map((t) => t.to));
  const phoneOnly = primary.filter((item) => !tabPaths.has(item.to) && item.to !== '/profile');
  // Between the phone tab bar and the desktop bar links, the menu carries the bar destinations.
  const tabletOnly = primary.filter((item) => BAR_LINKS.has(item.to) || item.to === '/');
  const close = () => setOpen(false);
  const isAdmin = usertype === 'ADMIN';

  return (
    <div className='relative'>
      <button
        ref={buttonRef}
        type='button'
        onClick={() => setOpen((o) => !o)}
        aria-controls='account-panel'
        aria-expanded={open}
        aria-label={isLoggedIn ? `Account menu for ${displayName}` : 'Menu'}
        className={`relative inline-flex h-10 min-w-10 items-center justify-center text-body-sm uppercase text-on-strip transition-colors hover:bg-on-strip/15 ${
          isLoggedIn && !emoji ? 'border border-on-strip/50' : ''
        }`}
      >
        {isLoggedIn ? (emoji ? <span className='text-[1.75rem] leading-none'>{emoji}</span> : initials) : <Icon name='menu' size={20} />}
        {pendingReviewCount > 0 && <span className='absolute right-0 top-0 h-2.5 w-2.5 bg-accent' aria-hidden='true' />}
      </button>
      {open && (
        <div
          id='account-panel'
          ref={panelRef}
          className='absolute right-0 top-[calc(100%+8px)] z-popover w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border-subtle bg-surface-1 p-2 shadow-overlay'
        >
          {isLoggedIn && (
            <div className='flex items-center gap-3 border-b border-border-subtle px-3 pb-3 pt-2'>
              <span className={`inline-flex h-10 w-10 items-center justify-center uppercase ${emoji ? 'text-[1.75rem]' : 'bg-accent text-body-sm text-on-accent'}`} aria-hidden='true'>
                {emoji || initials}
              </span>
              <div className='min-w-0'>
                <p className='username truncate text-body-sm text-fg'>{displayName}</p>
                <p className='truncate text-caption text-fg-muted'>Login: <span className='font-mono'>{username}</span></p>
                <p className='text-caption text-fg-muted'>{isAdmin ? 'Administrator' : usertype === 'MODERATOR' ? 'Moderator' : 'Member'}</p>
              </div>
            </div>
          )}
          <ul className='py-1'>
            {isLoggedIn && !isAdmin && !changePasswordNeeded && <MenuLink item={{ to: '/profile', label: 'Profile', icon: 'user' }} onNavigate={close} />}
            {admin.length > 0 && <MenuLink item={{ to: '/admin', label: 'Admin dashboard', icon: 'layers' }} onNavigate={close} />}
            {admin.map((item) => <MenuLink key={item.to} item={item} onNavigate={close} />)}
            {isLoggedIn && !changePasswordNeeded && <MenuLink item={{ to: '/changepassword', label: 'Change password', icon: 'lock' }} onNavigate={close} />}
          </ul>
          {phoneOnly.length > 0 && (
            <ul className='border-t border-border-subtle py-1 md:hidden'>
              {phoneOnly.map((item) => <MenuLink key={item.to} item={item} onNavigate={close} />)}
            </ul>
          )}
          {tabletOnly.length > 0 && (
            <ul className='hidden border-t border-border-subtle py-1 md:block lg:hidden'>
              {tabletOnly.map((item) => <MenuLink key={item.to} item={item} onNavigate={close} />)}
            </ul>
          )}
          <div className='border-t border-border-subtle px-3 py-3'>
            <p className='mb-2 text-caption font-medium text-fg-muted'>Theme</p>
            <ThemeSwitcher />
          </div>
          <div className='border-t border-border-subtle px-1 pt-2'>
            {isLoggedIn ? (
              <button type='button' onClick={logout} className='flex h-11 w-full items-center gap-3 rounded-md px-2 text-body-sm text-fg hover:bg-surface-2'>
                <Icon name='logout' size={18} className='text-fg-muted' />
                Log out
              </button>
            ) : (
              <LoginModalButton className='btn btn-primary w-full' />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// Bell linking to /notifications, with the unread count as a badge.
const NotificationBell = ({ username, token }: { username?: string | null; token?: string | null }) => {
  const location = useLocation();
  const { data } = useQuery(unreadCountQuery(username, token));
  const count = data?.count || 0;
  const active = location.pathname === '/notifications';
  return (
    <Link
      to='/notifications'
      aria-current={active ? 'page' : undefined}
      aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
      className={`relative inline-flex h-10 w-10 items-center justify-center transition-colors ${active ? 'bg-accent text-on-accent' : 'text-on-strip hover:bg-on-strip/15'}`}
    >
      <Icon name='bell' size={22} />
      {count > 0 && (
        <span className='absolute -right-0.5 top-0 inline-flex h-5 min-w-5 items-center justify-center bg-[rgb(var(--ring-hand))] px-1 text-micro tabular text-white' aria-hidden='true'>
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
};

// The grey message line under the top bar, as on a terminal: a greeting, or how to get in.
const MessageLine = ({ username, token, isLoggedIn }: { username?: string | null; token?: string | null; isLoggedIn: boolean }) => {
  const { data: profile } = useQuery({ ...privateProfileQuery(username, token), enabled: Boolean(isLoggedIn && username && token) });
  const name = profile?.displayname || '';
  return (
    <p className='truncate bg-msg px-4 py-0.5 text-body-sm uppercase text-on-msg sm:px-6 lg:px-8'>
      {isLoggedIn ? `Welcome back${name ? `, ${name}` : ''}. Pick a market.` : 'Place your bets. Scan your card or log in to trade.'}
    </p>
  );
};

const TopNav = () => {
  const { primary, isLoggedIn, username, token, usertype, canCreateMarket, changePasswordNeeded } = useNavigation();
  const location = useLocation();
  const links = primary.filter((item) => BAR_LINKS.has(item.to));
  const showBalance = isLoggedIn && usertype !== 'ADMIN' && !changePasswordNeeded;

  return (
    <header className='sticky top-0 z-nav bg-strip text-on-strip'>
      <div className='mx-auto flex h-14 max-w-content items-center gap-3 px-4 sm:h-16 sm:px-6 lg:gap-6 lg:px-8'>
        <BrandMark />
        <SearchPill />
        <nav aria-label='Primary' className='ml-auto hidden items-center gap-1 lg:flex'>
          {links.map((item, k) => {
            const active = isActivePath(item, location);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`px-2.5 py-1.5 text-body transition-colors ${active ? 'bg-accent text-on-accent' : 'text-on-strip hover:bg-on-strip/15'}`}
              >
                <span aria-hidden='true'>{k + 1}) </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className='ml-auto flex items-center gap-1 sm:gap-2 lg:ml-0'>
          {showBalance && <BalancePill username={username} className='inline-flex' />}
          {canCreateMarket && (
            <Link to='/create' className='hidden h-9 items-center gap-1.5 bg-accent px-3 text-body-sm text-on-accent transition-colors hover:bg-accent-hover sm:inline-flex'>
              <Icon name='plus' size={16} strokeWidth={2.25} />
              Create
            </Link>
          )}
          {!isLoggedIn && <LoginModalButton className='hidden h-9 items-center gap-1.5 bg-accent px-3 text-body-sm text-on-accent hover:bg-accent-hover sm:inline-flex' />}
          {isLoggedIn && !changePasswordNeeded && <NotificationBell username={username} token={token} />}
          <AccountMenu />
        </div>
      </div>
      <MessageLine username={username} token={token} isLoggedIn={isLoggedIn} />
    </header>
  );
};

export const BottomTabs = () => {
  const { mobileTabs, canCreateMarket, isLoggedIn } = useNavigation();
  const location = useLocation();
  const tabs = mobileTabs.slice(0, 5);
  return (
    <nav aria-label='Primary' className='fixed inset-x-0 bottom-0 z-nav border-t border-border-subtle bg-canvas pb-safe md:hidden'>
      <ul className='flex'>
        {tabs.map((item) => {
          const active = isActivePath(item, location);
          const primaryAction = item.to === '/create' && canCreateMarket;
          return (
            <li key={item.to} className='min-w-0 flex-1'>
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-16 flex-col items-center justify-center gap-1 text-caption ${active ? 'text-accent-fg' : 'text-fg-muted'}`}
              >
                {primaryAction ? (
                  <span className='inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent text-on-accent' aria-hidden='true'>
                    <Icon name='plus' size={20} strokeWidth={2.25} />
                  </span>
                ) : (
                  <Icon name={item.icon} size={22} />
                )}
                <span className={primaryAction ? 'sr-only' : 'max-w-full truncate px-1'} aria-hidden={item.shortLabel ? 'true' : undefined}>
                  {item.shortLabel || item.label}
                </span>
                {item.shortLabel && <span className='sr-only'>{item.label}</span>}
                {item.badge ? <span className='absolute right-[24%] top-2.5 h-2 w-2 rounded-full bg-accent' aria-label={`${item.badge} pending`} /> : null}
              </Link>
            </li>
          );
        })}
        {!isLoggedIn && (
          <li className='min-w-0 flex-1'>
            <LoginModalButton className='flex h-16 w-full flex-col items-center justify-center gap-1 text-micro font-medium text-fg-muted [&>svg]:h-[22px] [&>svg]:w-[22px]' />
          </li>
        )}
      </ul>
    </nav>
  );
};

export default TopNav;
