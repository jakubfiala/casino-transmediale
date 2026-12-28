import { useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../helpers/AuthContent';
import { isStaff } from '../../helpers/isStaff';
import useFrontendConfig from '../../hooks/useFrontendConfig';
import { reviewCountsQuery, totalPendingReviewCount } from '../../api/adminReviewCountsApi';
import type { AuthContextValue } from '../../helpers/AuthContent';

export interface NavItem {
  to: string;
  label: string;
  icon: string;
  exact?: boolean;
  shortLabel?: string;
  badge?: number;
}

type ReviewCountInput = Pick<AuthContextValue, 'isLoggedIn' | 'usertype' | 'moderatorStatus' | 'token' | 'changePasswordNeeded'>;

// The review page polls the counts itself; elsewhere the nav does. Both read the same cached query.
const usePendingReviewCount = ({ isLoggedIn, usertype, moderatorStatus, token, changePasswordNeeded }: ReviewCountInput) => {
  const location = useLocation();
  const canReview = isLoggedIn && isStaff(usertype, moderatorStatus) && !changePasswordNeeded;
  const reviewPageOwnsCounts = location.pathname === '/admin' || location.pathname.startsWith('/admin/markets');
  const query = useQuery(reviewCountsQuery(token, canReview && !reviewPageOwnsCounts));
  return canReview && token && !query.isError ? totalPendingReviewCount(query.data) : 0;
};

/**
 * Navigation model shared by the desktop sidebar and the mobile bar.
 * primary: main destinations; admin: governance tools; mobileTabs: the ≤5 bottom-bar slots.
 */
const useNavigation = () => {
  const auth = useAuth();
  const { isLoggedIn, token, usertype, moderatorStatus, changePasswordNeeded } = auth;
  const { frontendConfig } = useFrontendConfig();
  const pendingReviewCount = usePendingReviewCount({ isLoggedIn, usertype, moderatorStatus, token, changePasswordNeeded });

  const isModeratorMode = frontendConfig?.game?.mode === 'moderator';
  const isActiveModerator = usertype === 'MODERATOR' && moderatorStatus === 'active';
  const isSuspendedModerator = usertype === 'MODERATOR' && moderatorStatus === 'suspended';
  const isAdmin = usertype === 'ADMIN';
  const canCreateMarket =
    isLoggedIn && !isAdmin && !changePasswordNeeded && !isSuspendedModerator && (!isModeratorMode || isActiveModerator);

  const home: NavItem = { to: '/', label: 'Home', icon: 'home', exact: true };
  const markets: NavItem = { to: '/markets', label: 'Markets', icon: 'markets' };
  const polls: NavItem = { to: '/polls', label: 'Polls', icon: 'poll' };
  const stats: NavItem = { to: '/stats', label: isAdmin ? 'System stats' : 'Stats', shortLabel: isAdmin ? 'Stats' : undefined, icon: 'stats' };
  const leaderboard: NavItem = { to: '/leaderboard', label: 'Leaderboard', icon: 'trophy' };
  const about: NavItem = { to: '/about', label: 'About', icon: 'info' };
  const create: NavItem = { to: '/create', label: 'Create', icon: 'plus' };
  const profile: NavItem = { to: '/profile', label: 'Profile', icon: 'user' };
  const tags: NavItem = { to: '/tags', label: 'Tags', icon: 'tag' };
  const notifications: NavItem = { to: '/notifications', label: 'Notifications', icon: 'bell' };

  if (isLoggedIn && changePasswordNeeded) {
    const changePassword: NavItem = { to: '/changepassword', label: 'Change password', icon: 'lock' };
    return { ...auth, primary: [changePassword], admin: [], mobileTabs: [changePassword], canCreateMarket: false, pendingReviewCount };
  }

  const review: NavItem = { to: '/admin/markets/review', label: 'Review markets', shortLabel: 'Reviews', icon: 'shield', badge: pendingReviewCount };
  const cms: NavItem = { to: '/admin/cms', label: 'CMS', icon: 'settings' };

  if (isAdmin) {
    const admin: NavItem[] = [review, { to: '/admin/users', label: 'User governance', shortLabel: 'Users', icon: 'users' }, cms];
    return {
      ...auth,
      primary: [markets, leaderboard, stats, tags, about],
      admin,
      mobileTabs: [admin[0], markets, stats],
      canCreateMarket,
      pendingReviewCount,
    };
  }

  if (!isLoggedIn) {
    return { ...auth, primary: [home, markets, leaderboard, about], admin: [], mobileTabs: [home, markets, leaderboard], canCreateMarket, pendingReviewCount };
  }

  const primary = [home, markets, ...(canCreateMarket ? [create] : []), leaderboard, ...(isActiveModerator ? [stats, tags] : []), profile, about];
  const admin: NavItem[] = isActiveModerator ? [review, cms, { to: '/profile?tab=Markets', label: 'My market reviews', icon: 'shield' }] : [];
  const mobileTabs = [home, markets, ...(canCreateMarket ? [create] : [leaderboard]), profile];
  return { ...auth, primary, admin, mobileTabs, canCreateMarket, pendingReviewCount };
};

export default useNavigation;
