import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../api/queryKeys';
import { useAuth } from '../../helpers/AuthContent';
import { fetchReporting, freshnessTimeLabel } from './reporting';
import { GlobalLeaderboardPanel } from './GlobalLeaderboardPanel';
import type { Freshness, GlobalLeaderboard } from '../../api/types';
import type { ReportingError } from './reporting';

const PAGE_SIZE = 20;

// Public page; the server recomputes the ranking when its snapshot is over 30s old.
const Leaderboard = () => {
  const { token } = useAuth();
  const [page, setPage] = useState(0);
  const leaderboard = useQuery<{ rows: GlobalLeaderboard['entries']; hasNext: boolean; freshness: Freshness | null }, ReportingError>({
    queryKey: [...queryKeys.stats(), 'leaderboard', page],
    queryFn: async ({ signal }) => {
      // One extra row tells whether there is a next page.
      const result = await fetchReporting<GlobalLeaderboard>(
        `/v0/global/leaderboard?limit=${PAGE_SIZE + 1}&offset=${page * PAGE_SIZE}`,
        token,
        signal,
        'Log in to see the leaderboard',
        'Failed to fetch the leaderboard',
      );
      const rows = Array.isArray(result?.entries) ? result.entries : [];
      return { rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE, freshness: result?.freshness || null };
    },
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  });

  return (
    <div className='min-w-0 space-y-6'>
      <GlobalLeaderboardPanel
        globalLeaderboard={leaderboard.data?.rows ?? null}
        leaderboardPage={page}
        canPageLeaderboardForward={Boolean(leaderboard.data?.hasNext) && !leaderboard.isError}
        leaderboardLoading={leaderboard.isPending}
        leaderboardError={leaderboard.error?.message ?? null}
        leaderboardLoginRequired={Boolean(leaderboard.error?.loginRequired)}
        leaderboardFreshnessLabel={freshnessTimeLabel(leaderboard.data?.freshness)}
        onPage={setPage}
      />
    </div>
  );
};

export default Leaderboard;
