import { queryOptions } from '@tanstack/react-query';
import { authenticatedApiRequest } from './httpClient';
import { queryKeys } from './queryKeys';
import type { ChartPoint } from '../components/charts/ProbabilityChart';

export interface BoardAnswer {
  marketId: number;
  label: string;
  probability: number;
  history: ChartPoint[];
}

export interface BoardItem {
  targetType: 'market' | 'group';
  targetId: number;
  title: string;
  yesLabel?: string;
  noLabel?: string;
  closesAt: string;
  isResolved: boolean;
  resolutionResult?: string;
  volume: number;
  traders: number;
  answers: BoardAnswer[];
}

// Every market with a tag, for admins and active moderators.
export const tagBoardQuery = (slug: string, token: string | null | undefined, live: boolean) => queryOptions({
  queryKey: queryKeys.tagBoard(slug),
  queryFn: () => authenticatedApiRequest<BoardItem[]>(`/v0/market-tags/${encodeURIComponent(slug)}/board`, {
    authToken: token,
    fallbackMessage: 'Unable to load the markets.',
    reasonMessages: { AUTHORIZATION_DENIED: 'Only admins and active moderators can use this page.' },
  }),
  enabled: Boolean(slug && token),
  refetchInterval: live ? 5000 : false,
  refetchIntervalInBackground: live,
});
